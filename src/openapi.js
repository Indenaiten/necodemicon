// OpenAPI / Swagger: encuentra las especificaciones del proyecto (openapi.yaml, swagger.json…), las lee, las valida,
// las guarda y prueba sus peticiones contra la API (solo en este ordenador o en los servidores que declara la propia
// especificación, para no convertirse en un proxy abierto).
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { NecoError, exists, isInside } from './util.js';

const SKIP = new Set(['worktrees', 'node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', 'coverage', 'vendor', 'target', '.venv', 'venv', '__pycache__', 'runtimes', '.necodemicon', 'notebook', 'pocket', 'media', '.docusaurus']);
const NAME = /^(openapi|swagger|api|spec|.+\.(openapi|swagger))\.(ya?ml|json)$/i;
const MAX = 5 * 1024 * 1024;
const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const posix = (p) => p.split(path.sep).join('/');

function specPath(root, rel) {
  const abs = path.resolve(root, String(rel || ''));
  if (!isInside(root, abs) || !/\.(ya?ml|json)$/i.test(abs)) throw new NecoError('Esa especificación está fuera del proyecto o no es YAML ni JSON');
  return abs;
}

/** Las especificaciones del proyecto (y de sus apps): por el nombre del fichero y por su contenido. */
export function findSpecs(root) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 6 || out.length >= 200) return;
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (e.isDirectory()) { if (!SKIP.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name), depth + 1); continue; }
      if (!e.isFile() || !/\.(ya?ml|json)$/i.test(e.name)) continue;
      const abs = path.join(dir, e.name);
      // Por el nombre, o un .yaml/.json cualquiera de una carpeta api/, docs/ o spec/ que empiece como una especificación.
      if (!NAME.test(e.name) && !/(^|[\\/])(api|apis|docs|spec|specs|openapi|swagger)$/i.test(dir)) continue;
      let head = '';
      try { const fd = fs.openSync(abs, 'r'); const b = Buffer.alloc(4096); const n = fs.readSync(fd, b, 0, 4096, 0); fs.closeSync(fd); head = b.toString('utf8', 0, n); } catch { continue; }
      const v = /(?:^|[\n{,])\s*["']?(openapi|swagger)["']?\s*:\s*["']?(\d[\d.]*)/.exec(head);
      if (!v) continue;
      const title = /(?:^|[\n{,])\s*["']?title["']?\s*:\s*["']?([^"'\n,}]+)/.exec(head)?.[1]?.trim();
      out.push({ path: posix(path.relative(root, abs)), kind: v[1].toLowerCase(), version: v[2], title: title || e.name, size: fs.statSync(abs).size });
    }
  };
  walk(root, 0);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** YAML o JSON → objeto. Los errores dicen la línea. */
export function parseSpec(text, format) {
  const t = String(text || '');
  if (format === 'json' || (!format && /^\s*[{[]/.test(t))) {
    try { return { spec: JSON.parse(t), format: 'json' }; } catch (e) {
      const at = /position (\d+)/.exec(e.message)?.[1];
      const line = at ? t.slice(0, Number(at)).split('\n').length : null;
      return { spec: null, format: 'json', error: { line, message: `JSON no válido${line ? ` en la línea ${line}` : ''}: ${e.message.replace(/^.*?:\s*/, '')}` } };
    }
  }
  const doc = YAML.parseDocument(t, { prettyErrors: true, uniqueKeys: false });
  if (doc.errors.length) { const e = doc.errors[0]; return { spec: null, format: 'yaml', error: { line: e.linePos?.[0]?.line ?? null, message: `YAML no válido${e.linePos?.[0]?.line ? ` en la línea ${e.linePos[0].line}` : ''}: ${e.message.split('\n')[0]}` } }; }
  return { spec: doc.toJS({ maxAliasCount: 200 }), format: 'yaml' };
}

/** Comprobaciones que más fallan: versión, info, rutas, respuestas, $ref rotos, operationId repetidos, parámetros de ruta. */
export function validate(spec) {
  const issues = [];
  const add = (level, where, message) => issues.push({ level, path: where, message });
  if (!spec || typeof spec !== 'object') return [{ level: 'error', path: '', message: 'La especificación está vacía' }];
  const v3 = typeof spec.openapi === 'string', v2 = String(spec.swagger || '') === '2.0';
  if (!v3 && !v2) add('error', 'openapi', 'Falta «openapi: 3.x» (o «swagger: "2.0"»)');
  if (v3 && !/^3\.[01]\.\d+$/.test(spec.openapi)) add('warning', 'openapi', `Versión ${spec.openapi}: se esperan 3.0.x o 3.1.x`);
  if (!spec.info?.title) add('error', 'info.title', 'Falta el título (info.title)');
  if (!spec.info?.version) add('error', 'info.version', 'Falta la versión (info.version)');
  if (!spec.paths || typeof spec.paths !== 'object') add(v3 && spec.openapi.startsWith('3.1') ? 'warning' : 'error', 'paths', 'No hay rutas (paths)');
  const ids = new Map();
  for (const [p, item] of Object.entries(spec.paths || {})) {
    if (!p.startsWith('/')) add('error', `paths.${p}`, `La ruta «${p}» debe empezar por /`);
    const tpl = [...p.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
    for (const m of METHODS) {
      const op = item?.[m];
      if (!op) continue;
      const where = `${m.toUpperCase()} ${p}`;
      if (!op.responses || !Object.keys(op.responses).length) add('error', where, 'No tiene respuestas (responses)');
      if (op.operationId) { if (ids.has(op.operationId)) add('error', where, `operationId «${op.operationId}» repetido (también en ${ids.get(op.operationId)})`); else ids.set(op.operationId, where); }
      const params = [...(item.parameters || []), ...(op.parameters || [])].map((x) => (x?.$ref ? resolve(spec, x.$ref) : x)).filter(Boolean);
      for (const name of tpl) if (!params.some((x) => x.in === 'path' && x.name === name)) add('error', where, `Falta declarar el parámetro de ruta «${name}»`);
      for (const x of params) if (x.in === 'path' && !tpl.includes(x.name)) add('warning', where, `El parámetro de ruta «${x.name}» no aparece en la ruta`);
      if (!op.summary && !op.description) add('info', where, 'Sin resumen (summary): ayuda a entender la operación');
    }
  }
  // $ref que no llevan a ningún sitio.
  const seen = new Set();
  const walk = (node, where) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (typeof node.$ref === 'string' && node.$ref.startsWith('#/') && resolve(spec, node.$ref) === undefined) add('error', where, `$ref roto: ${node.$ref}`);
    for (const [k, v] of Object.entries(node)) walk(v, where ? `${where}.${k}` : k);
  };
  walk(spec, '');
  return issues.slice(0, 300);
}
export function resolve(spec, ref) {
  let cur = spec;
  for (const part of String(ref).replace(/^#\//, '').split('/')) { cur = cur?.[part.replace(/~1/g, '/').replace(/~0/g, '~')]; if (cur === undefined) return undefined; }
  return cur;
}

export function readSpec(root, rel) {
  const abs = specPath(root, rel);
  if (!exists(abs)) throw new NecoError(`No existe ${rel}`);
  if (fs.statSync(abs).size > MAX) throw new NecoError('La especificación pasa de 5 MB');
  const text = fs.readFileSync(abs, 'utf8');
  const r = parseSpec(text, /\.json$/i.test(abs) ? 'json' : 'yaml');
  return { path: posix(path.relative(root, abs)), text, format: r.format, spec: r.spec, error: r.error || null, issues: r.spec ? validate(r.spec) : [], modified: fs.statSync(abs).mtime.toISOString() };
}

/** Lo que se escribe en el editor, sin guardar: para la vista previa y los avisos. */
export function check(text, format) {
  const r = parseSpec(text, format);
  return { spec: r.spec, error: r.error || null, issues: r.spec ? validate(r.spec) : [] };
}

/** Guarda (solo si se puede leer: un YAML roto no pisa el fichero bueno). */
export function saveSpec(root, rel, text, { base } = {}) {
  const abs = specPath(root, rel);
  if (base && exists(abs) && fs.statSync(abs).mtime.toISOString() !== base) throw new NecoError('El fichero ha cambiado fuera de aquí desde que lo abriste');
  const r = parseSpec(text, /\.json$/i.test(abs) ? 'json' : 'yaml');
  if (r.error) throw new NecoError(`No se guarda: ${r.error.message}`);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, String(text));
  return readSpec(root, rel);
}

const STARTER = (title) => `openapi: 3.1.0
info:
  title: ${title}
  version: 0.1.0
  description: Qué hace esta API y para quién es.
servers:
  - url: http://localhost:3000
    description: En este ordenador
tags:
  - name: Salud
paths:
  /health:
    get:
      tags: [Salud]
      summary: Comprueba que la API responde
      operationId: getHealth
      responses:
        '200':
          description: Todo bien
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Health'
components:
  schemas:
    Health:
      type: object
      required: [status]
      properties:
        status:
          type: string
          example: ok
`;
export function newSpec(root, { path: rel = 'openapi.yaml', title = 'Mi API' } = {}) {
  const abs = specPath(root, rel);
  if (exists(abs)) throw new NecoError(`Ya existe ${rel}`);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, /\.json$/i.test(abs) ? `${JSON.stringify(YAML.parse(STARTER(title)), null, 2)}\n` : STARTER(String(title).replace(/[:#\n]/g, ' ')));
  return readSpec(root, rel);
}

/* ---------- probar una petición ---------- */
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|[\w-]+\.localhost|[\w.-]+\.test)$/i;
/** Hace la petición desde el servidor (el navegador no puede por CORS). Solo a este ordenador o a un servidor de la especificación. */
export async function tryRequest(root, { spec: rel, method = 'GET', url, headers = {}, body }) {
  let u;
  try { u = new URL(String(url)); } catch { throw new NecoError('La dirección no es válida'); }
  if (!/^https?:$/.test(u.protocol)) throw new NecoError('Solo http o https');
  const servers = rel ? (readSpec(root, rel).spec?.servers || []).map((s) => { try { return new URL(String(s.url).replace(/\{[^}]+\}/g, 'x')).origin; } catch { return null; } }).filter(Boolean) : [];
  if (!LOCAL.test(u.hostname) && !servers.includes(u.origin)) throw new NecoError(`Por seguridad solo se prueban APIs de este ordenador o los servidores de la especificación (${u.host} no está en «servers»)`);
  const m = String(method).toUpperCase();
  if (!METHODS.includes(m.toLowerCase())) throw new NecoError('Método no válido');
  const clean = Object.fromEntries(Object.entries(headers || {}).filter(([k, v]) => /^[\w-]+$/.test(k) && v !== '' && v != null && !/^(host|content-length|connection)$/i.test(k)).map(([k, v]) => [k, String(v)]));
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 30000);
  const start = Date.now();
  try {
    const res = await fetch(u, { method: m, headers: clean, body: m === 'GET' || m === 'HEAD' || body == null || body === '' ? undefined : String(body), redirect: 'manual', signal: ctrl.signal });
    const chunks = []; let size = 0, cut = false;
    if (res.body) for await (const c of res.body) { size += c.length; if (size > 1024 * 1024) { cut = true; break; } chunks.push(c); }
    return { status: res.status, statusText: res.statusText, ms: Date.now() - start, headers: Object.fromEntries(res.headers), body: Buffer.concat(chunks).toString('utf8'), size, cut };
  } catch (e) {
    throw new NecoError(e.name === 'AbortError' ? 'La API no contesta (30 s)' : `No se ha podido conectar con ${u.host}: ¿está arrancada?`);
  } finally { clearTimeout(t); }
}
