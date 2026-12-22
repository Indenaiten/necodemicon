// Piezas comunes del servidor del dashboard: rutas, respuestas y ficheros.
import fs from 'node:fs';
import path from 'node:path';
import { NecoError } from '../util.js';

export const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

/** Rutas «MÉTODO /api/cosas/:id». El manejador recibe (params, body, query, res) y devuelve lo que se envía como JSON. */
export function createRouter() {
  const routes = [];
  return {
    route(method, pattern, fn) {
      const keys = [];
      const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
      routes.push({ method, re, keys, fn });
    },
    async handle(req, res, pathname, query, { quiet = false } = {}) {
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(pathname);
        if (!m) continue;
        try {
          const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
          const body = req.method === 'GET' ? {} : await readBody(req);
          const out = await r.fn(params, body, query, res);
          if (out !== undefined) json(res, 200, out);
        } catch (e) {
          if (res.headersSent) { res.end(); return true; }
          const yaml = e?.name === 'YAMLParseError', known = e instanceof NecoError || yaml;
          json(res, known ? 400 : 500, { error: yaml ? `YAML inválido en ${e.file || 'el manifiesto'} (¿conflicto de sincronización sin resolver o un error de sintaxis?): ${e.message.split('\n')[0]}` : e.message, code: yaml ? 'yaml' : e.code });
          if (!known && !quiet) console.error(e);
        }
        return true;
      }
      return false;
    },
  };
}

export function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

export function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 10e6) { reject(new NecoError('Cuerpo demasiado grande')); req.destroy(); } else chunks.push(c); });
    req.on('error', reject);
    req.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); try { resolve(text ? JSON.parse(text) : {}); } catch { reject(new NecoError('JSON inválido')); } });
  });
}

/** Respuesta en líneas JSON para procesos que tardan: devuelve la función que envía cada línea. */
export function ndjson(res) {
  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-cache' });
  return (o) => res.write(JSON.stringify(o) + '\n');
}

/** Ejecuta `fn(onOutput)` enviando cada línea; al final `{ done, ok, code, … }`. Un fallo también llega como línea. */
export async function streamRun(res, fn) {
  const send = ndjson(res);
  try {
    const r = await fn((stream, line) => send({ stream, line })) || {};
    send({ ...r, done: true, ok: r.ok !== false, code: r.code });
  } catch (e) { send({ stream: 'stderr', line: e.message }); send({ done: true, ok: false, error: e.message }); }
  res.end();
}

/** Ruta dentro de una carpeta; falla si se sale de ella. */
export function safeJoin(base, rel) {
  if (!rel) throw new NecoError('Falta path');
  const p = path.resolve(base, rel);
  if (!p.startsWith(path.resolve(base) + path.sep)) throw new NecoError('Ruta fuera del directorio permitido');
  return p;
}

/**
 * Envía un fichero. Si el navegador ya tiene esa versión, solo se lo dice (304); y puede pedir un trozo, que es lo que
 * hacen los vídeos al saltar a otro punto.
 */
export function sendFile(res, file, headers = {}) {
  let st;
  try { st = fs.statSync(file); } catch { res.writeHead(404); res.end(); return; }
  const etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`, req = res.req?.headers || {};
  const head = { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'x-content-type-options': 'nosniff', etag, 'accept-ranges': 'bytes', ...headers };
  if (req['if-none-match'] === etag) { res.writeHead(304, head); res.end(); return; }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.range || '');
  let start = 0, end = st.size - 1, status = 200;
  if (m && (m[1] || m[2]) && st.size) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else start = Math.max(0, st.size - Number(m[2]));
    if (start > end) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); res.end(); return; }
    status = 206; head['content-range'] = `bytes ${start}-${end}/${st.size}`;
  }
  res.writeHead(status, { ...head, 'content-length': Math.max(0, end - start + 1) });
  if (!st.size) { res.end(); return; }
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', () => res.destroy()).pipe(res);
  // Si se cierra a medias (otro salto en el vídeo), el fichero no se queda abierto.
  res.on('close', () => stream.destroy());
}
