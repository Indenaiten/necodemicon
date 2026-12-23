// Servidor del dashboard. Solo escucha en este ordenador y atiende todos los proyectos a la vez:
//   /                         pantalla de proyectos          → server/hub.js      (/api/hub/…)
//   /p/<proyecto>/<ws>/…      dashboard de un proyecto       → server/project.js  (/p/<proyecto>/api/…)
//   /api/…                    lo mismo, para el proyecto desde el que se abrió Necodemicon
// `neco dashboard` lo abre para todos los proyectos; `neco start` abre otro proceso solo para un proyecto (single),
// que no enseña ni abre los demás.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { WebSocketServer } from 'ws';
import { PKG_ROOT } from './resources.js';
import { TerminalManager } from './terminal.js';
import { VERSION } from './version.js';
import { necoHome, settings } from './home.js';
import { NecoError, exists } from './util.js';
import { openUrl } from './ops.js';
import * as projects from './projects.js';
import { avatarFile } from './profile.js';
import { projectApp } from './server/project.js';
import { hubApp } from './server/hub.js';
import { MIME, json, sendFile, sendText } from './server/http.js';
import { translated } from './i18n.js';
import { stopGateway, syncGateway } from './mcp-remote.js';
import { stopQuickTunnel } from './tunnel.js';
import { recordFailure } from './health.js';

export const DEFAULT_PORT = 4666;
/** Puertos de `neco start`: el primero libre a partir de este, para que se puedan encontrar. */
export const START_PORT = 4667;
const WEB = path.join(PKG_ROOT, 'web');

const requireCjs = createRequire(import.meta.url);
// Se busca la carpeta y no `<paquete>/package.json`, que algunos paquetes no exportan.
const pkgDir = (name) => requireCjs.resolve.paths(name).map((p) => path.join(p, name)).find((d) => exists(path.join(d, 'package.json'))) || null;
// Las librerías de la interfaz (terminal y componentes) se sirven desde node_modules, sin CDN.
const VENDOR = { '/vendor/xterm/': pkgDir('@xterm/xterm'), '/vendor/xterm-fit/': pkgDir('@xterm/addon-fit'), '/vendor/htm/': pkgDir('htm') };

/** Dirección del dashboard de un proyecto. */
export const projectPath = (root) => `/p/${projects.projectId(root)}`;

/** Necodemicon que ya esté escuchando en un puerto, o null: { version, home, pid, single }. */
export async function ping(port, host = '127.0.0.1') {
  try {
    const r = await fetch(`http://${host}:${port}/api/ping`, { signal: AbortSignal.timeout(1500) });
    const d = r.ok ? await r.json() : null;
    return d?.app === 'necodemicon' ? d : null;
  } catch { return null; }
}

/**
 * `root` es opcional: sin él solo se abre la pantalla de proyectos.
 * `single`: solo ese proyecto (`neco start`); los demás ni se ven ni se abren.
 * `port`: si está ocupado y `fallback` es true, se prueban los diez siguientes y después uno libre cualquiera.
 */
export function startServer({ root = null, single = false, port = 0, fallback = false, host = '127.0.0.1', open = true, allowedOrigin, quiet = false, terminals: termOpts = {} } = {}) {
  // Lo que se lanza desde aquí (terminales, sesiones, descargas) trabaja en el proyecto de su carpeta, no en el que dijera
  // la variable con la que se arrancó; y sin color forzado, que en los registros sale como basura.
  delete process.env.NECO_PROJECT;
  delete process.env.FORCE_COLOR;
  const terms = new TerminalManager(termOpts);
  const token = crypto.randomBytes(24).toString('hex');
  const homeId = root ? projects.projectId(root) : null;
  const only = single && root ? homeId : null;
  const apps = new Map();
  if (root) projects.register(root, { opened: true, name: projects.projectName(root) });

  /** Aplicación de un proyecto de la lista (o del que abrió el servidor), o null. */
  function appFor(id) {
    if (only && id !== only) return null;
    if (apps.has(id)) return apps.get(id);
    const dir = id === homeId ? path.resolve(root) : projects.findProject(id)?.path;
    if (!dir || projects.kindOf(dir) !== 'project') return null;
    const app = projectApp({ root: dir, id, terms, token, quiet });
    apps.set(id, app);
    return app;
  }

  /** Un fichero de la interfaz, en el idioma de los ajustes. */
  const page = (res, f) => { const t = translated(f, settings().lang); if (t) sendText(res, t, f, { 'cache-control': 'no-cache' }); else sendFile(res, f, { 'cache-control': 'no-cache' }); };

  const hub = hubApp({ terms, token, currentId: homeId, single: only && { id: only, root: path.resolve(root) }, quit: () => { cleanup(); process.exit(0); } });
  const localHost = (h = '') => ['127.0.0.1', 'localhost', '[::1]', host].includes(h.replace(/:\d+$/, ''));
  const projectUrl = (pathname) => /^\/p\/([^/]+)(\/.*)?$/.exec(pathname);

  // Una petición mal escrita (`//`, `/%zz`…) se contesta con un error: sin esto tumbaba el servidor, con sus terminales.
  const server = http.createServer((req, res) => {
    answer(req, res).catch((e) => {
      const bad = e instanceof URIError || e?.code === 'ERR_INVALID_URL';
      if (!bad) recordFailure(e, 'servidor');
      if (res.headersSent) res.destroy(); else json(res, bad ? 400 : 500, { error: bad ? 'Dirección no válida' : e?.message || 'Error interno' });
    });
  });
  const answer = async (req, res) => {
    const url = new URL(req.url, 'http://x');
    // Contra DNS rebinding: solo se contesta a nombres locales.
    if (!localHost(req.headers.host)) { res.writeHead(403); res.end('Host no permitido'); return; }
    if (allowedOrigin && req.headers.origin === allowedOrigin) {
      res.setHeader('access-control-allow-origin', allowedOrigin);
      res.setHeader('access-control-allow-headers', 'content-type, x-neco');
      res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    const p = projectUrl(url.pathname);
    const rest = p ? p[2] || '/' : url.pathname;
    if (p && /^\/code(\/|$)/.test(rest)) {
      const app = appFor(decodeURIComponent(p[1]));
      if (app) app.proxyCode(req, res); else { res.writeHead(404); res.end(); }
      return;
    }
    if (p && /^\/planner-app(\/|$)/.test(rest)) {
      const app = appFor(decodeURIComponent(p[1]));
      if (!app) { res.writeHead(404); res.end(); return; }
      if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-neco'] !== '1') { json(res, 403, { error: 'Falta cabecera X-Neco' }); return; }
      await app.proxyPlanner(req, res);
      return;
    }
    res.setHeader('content-security-policy', `default-src 'self'; connect-src 'self' ws://${req.headers.host}; img-src 'self' data:; style-src 'self' 'unsafe-inline'; media-src 'self'; frame-src 'self' http://127.0.0.1:* http://localhost:* https://embed.diagrams.net https://www.figma.com https://embed.figma.com https://design.penpot.app; frame-ancestors 'self'${allowedOrigin ? ` ${allowedOrigin}` : ''}`);

    if (rest.startsWith('/api/')) {
      // CSRF: los cambios exigen la cabecera X-Neco, que otra web no puede mandar sin permiso de CORS.
      if (req.method !== 'GET' && req.headers['x-neco'] !== '1') { json(res, 403, { error: 'Falta cabecera X-Neco' }); return; }
      if (!p && rest === '/api/ping') { json(res, 200, { app: 'necodemicon', version: VERSION, home: necoHome(), pid: process.pid, single: only }); return; }
      // La imagen del perfil de cada proyecto, para la lista de proyectos (sin abrir el proyecto entero).
      const avatar = !p && req.method === 'GET' && /^\/api\/hub\/avatar\/([^/]+)$/.exec(rest);
      if (avatar) {
        const entry = projects.listEntries().find((e) => projects.projectId(e.path) === decodeURIComponent(avatar[1]));
        const f = entry && avatarFile(entry.path);
        if (!f) { res.writeHead(404); res.end(); return; }
        sendFile(res, f, { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'no-cache' });
        return;
      }
      if (!p && /^\/api\/hub(\/|$)/.test(rest)) { if (!(await hub.handle(req, res, rest, url.searchParams, { quiet }))) json(res, 404, { error: 'No encontrado' }); return; }
      const id = p ? decodeURIComponent(p[1]) : homeId;
      const app = id && appFor(id);
      if (!app) { json(res, 404, { error: id ? 'Ese proyecto no está en la lista o su carpeta ya no existe' : 'No hay ningún proyecto abierto', code: 'no-project' }); return; }
      if (rest === '/api/info') projects.register(app.root, { opened: true });
      await app.request(req, res, rest, url.searchParams);
      return;
    }
    if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
    // Direcciones de versiones anteriores: /workspace/<ws>/<vista> y /p/<id>/<ws>/<vista>
    const old = /^\/workspace(?:\/[^/]+(\/.*)?)?$/.exec(url.pathname), before = /^(\/p\/[^/]+)\/(?:main|root)(\/.*)?$/.exec(url.pathname);
    if (old || before) { const view = ((old || before)[old ? 1 : 2] || '').replace(/^\/code(?=\/|$)/, '/editor'); res.writeHead(302, { location: old ? (homeId ? `/p/${homeId}${view}` : '/') : `${before[1]}${view}${url.search}` }); res.end(); return; }
    // Con un solo proyecto, la pantalla de proyectos y la de crear uno llevan a él.
    if (only && /^\/(new\/?)?$/.test(url.pathname)) { res.writeHead(302, { location: projectPath(root) }); res.end(); return; }

    for (const [prefix, dir] of Object.entries(VENDOR)) {
      if (!dir || !url.pathname.startsWith(prefix)) continue;
      const f = path.resolve(dir, path.normalize(url.pathname.slice(prefix.length)));
      if (!f.startsWith(dir + path.sep) || !exists(f) || !/\.(m?js|css)$/.test(f)) { res.writeHead(404); res.end(); return; }
      sendFile(res, f, { 'cache-control': 'max-age=3600' });
      return;
    }
    // La interfaz: un fichero de web/ o, para cualquier otra ruta, la aplicación.
    const f = path.join(WEB, path.normalize(decodeURIComponent(url.pathname)));
    if (f.startsWith(WEB + path.sep) && exists(f) && fs.statSync(f).isFile()) { page(res, f); return; }
    // Un fichero que no está es un 404, salvo que sea alguien abriendo o recargando una página: hay direcciones que
    // acaban como un fichero (…/docs/pagos.md, …/openapi/tienda.yaml) y son de la aplicación.
    if (MIME[path.extname(url.pathname).toLowerCase()] && !/text\/html/.test(req.headers.accept || '')) { res.writeHead(404); res.end(); return; }
    page(res, path.join(WEB, 'index.html'));
  };

  // Terminales por WebSocket: /api/terminal/<id>?token=… (con o sin el prefijo del proyecto).
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const deny = (code, msg) => { socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
    socket.on('error', () => socket.destroy());
    let url, id;
    try { url = new URL(req.url, 'http://x'); id = decodeURIComponent(projectUrl(url.pathname)?.[1] || ''); } catch { return deny(400, 'Bad Request'); }
    // Sin esto cualquier web abierta en el navegador podría conectarse a la shell.
    const origin = req.headers.origin;
    const trusted = localHost(req.headers.host) && (origin === `http://${req.headers.host}` || (allowedOrigin && origin === allowedOrigin));
    const p = projectUrl(url.pathname);
    const rest = p ? p[2] || '/' : url.pathname;
    if (p && rest.startsWith('/code/')) {
      const app = trusted && appFor(id);
      if (!app) return deny(403, 'Forbidden');
      return app.upgradeCode(req, socket, head);
    }
    const m = /^\/api\/terminal\/([a-f0-9]+)$/.exec(rest);
    if (!m) return deny(404, 'Not Found');
    if (!trusted) return deny(403, 'Forbidden');
    const given = Buffer.from(url.searchParams.get('token') || '');
    if (given.length !== token.length || !crypto.timingSafeEqual(given, Buffer.from(token))) return deny(401, 'Unauthorized');
    if (!terms.sessions.has(m[1])) return deny(404, 'Not Found');
    return wss.handleUpgrade(req, socket, head, (ws) => terms.attach(m[1], ws));
  });

  function cleanup() {
    terms.killAll();
    void stopGateway();
    stopQuickTunnel();
    for (const app of apps.values()) app.close();
    apps.clear();
  }
  process.once('exit', cleanup);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => { cleanup(); process.exit(0); });
  server.on('close', cleanup);
  server.terminals = terms;

  return new Promise((resolve, reject) => {
    let tries = 0;
    server.on('error', (e) => {
      if (e.code === 'EADDRINUSE' && fallback && port) { port = ++tries <= 10 ? port + 1 : 0; server.listen(port, host); }
      else reject(e.code === 'EADDRINUSE' ? new NecoError(`El puerto ${port} está ocupado por otro programa: elige otro con --port`) : e);
    });
    server.on('listening', () => {
      const addr = server.address();
      const url = `http://${host.includes(':') ? `[${host}]` : host}:${addr.port}${root ? projectPath(root) : '/'}`;
      if (!quiet) console.log(`Necodemicon → \x1b[36m${url}\x1b[0m  (Ctrl+C para salir)`);
      if (open) openUrl(url);
      // El acceso remoto al MCP vive con el dashboard: si estaba encendido, su puerta se abre con él.
      syncGateway().catch((e) => { if (!quiet) console.error(`Acceso remoto al MCP: ${e.message}`); });
      resolve({ server, url, port: addr.port });
    });
    server.listen(port, host);
  });
}
