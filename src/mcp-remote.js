// Acceso remoto al MCP de Necodemicon: ChatGPT, Claude, Gemini o cualquier cliente MCP, por HTTPS.
//
// Es una «puerta» HTTP aparte, en 127.0.0.1, que solo sirve el MCP y su OAuth: nunca el dashboard. Un túnel
// (Cloudflare, Tailscale Funnel, ngrok) o un proxy propio la publica en una URL https, y cada proyecto compartido
// tiene la suya:  https://<host>/p/<proyecto>/mcp
//
// Para entrar hace falta OAuth 2.1 con PKCE (lo que usan ChatGPT, Claude y Gemini) o un token personal creado en el
// dashboard (para los clientes que mandan una cabecera Authorization). Cada conexión nueva se aprueba en el
// dashboard, en este ordenador: la página pública solo enseña un código para reconocerla. Lo aprobado se revoca cuando
// se quiera. Los tokens caducan (1 h), los de refresco se renuevan en cada uso y reutilizar uno viejo revoca la
// conexión entera. Se guardan solo sus huellas SHA-256, en ~/.necodemicon/mcp/remote.json.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { necoHome } from './home.js';
import { loadManifest } from './manifest.js';
import { createSession } from './neco-mcp.js';
import { NecoError } from './util.js';

export const DEFAULT_PORT = 47290;
const ACCESS_TTL = 3600e3, CODE_TTL = 5 * 60e3, PENDING_TTL = 10 * 60e3, SESSION_TTL = 30 * 60e3;
const SCOPES = ['mcp:read', 'mcp:write'];
const MAX_CLIENTS = 300, MAX_PENDING = 40;

const now = () => Date.now();
const rand = (n = 32) => crypto.randomBytes(n).toString('base64url');
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* ---------- estado ---------- */

const file = () => path.join(necoHome(), 'mcp', 'remote.json');
const EMPTY = () => ({ version: 1, enabled: false, port: DEFAULT_PORT, publicUrl: '', projects: {}, clients: {}, grants: [], tokens: [], pending: [] });

export function readState() {
  try { return { ...EMPTY(), ...JSON.parse(fs.readFileSync(file(), 'utf8')) }; } catch { return EMPTY(); }
}
function writeState(s) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  const tmp = `${file()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file());
}
/**
 * Lee, cambia y guarda (limpiando lo caducado). → lo que devuelva fn. Si fn falla no se guarda nada, salvo que el
 * error lleve `persist` (un código gastado en un intento fallido, una conexión revocada por robo de token).
 */
function update(fn) {
  const s = readState();
  let out, failed = null;
  try { out = fn(s); } catch (e) { if (!e.persist) throw e; failed = e; }
  const t = now();
  s.pending = s.pending.filter((p) => t - p.created < PENDING_TTL || (p.status === 'approved' && p.codeExp > t));
  for (const g of s.grants) g.access = (g.access || []).filter((a) => a.exp > t);
  writeState(s);
  if (failed) throw failed;
  return out;
}

export const issuerOf = (s) => String(s.publicUrl || `http://127.0.0.1:${s.port}`).replace(/\/+$/, '');
export const mcpUrlOf = (s, slug) => `${issuerOf(s)}/p/${slug}/mcp`;
const slugOf = (s, root) => Object.entries(s.projects).find(([, p]) => samePath(p.root, root))?.[0] || null;
const effective = (s, slug, mode) => (mode === 'write' && s.projects[slug]?.mode === 'write' ? 'write' : 'read');

/* ---------- lo que se gestiona desde el dashboard ---------- */

/** Comparte un proyecto (o cambia su modo máximo). → su slug. */
export function shareProject(root, { mode = 'read' } = {}) {
  let name = root;
  try { name = loadManifest(root).name || path.basename(root); } catch { /* sin manifiesto */ }
  return update((s) => {
    let slug = slugOf(s, root);
    if (!slug) {
      const base = String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'proyecto';
      slug = base;
      for (let i = 2; s.projects[slug]; i++) slug = `${base}-${i}`;
    }
    s.projects[slug] = { root: path.resolve(root), name, mode: mode === 'write' ? 'write' : 'read', since: s.projects[slug]?.since || new Date().toISOString() };
    return slug;
  });
}

/** Deja de compartir un proyecto: sus conexiones y tokens dejan de valer. */
export function unshareProject(root) {
  update((s) => {
    const slug = slugOf(s, root);
    if (!slug) return;
    delete s.projects[slug];
    s.grants = s.grants.filter((g) => g.project !== slug);
    s.tokens = s.tokens.filter((t) => t.project !== slug);
    s.pending = s.pending.filter((p) => p.project !== slug);
  });
}

/** Lo que el dashboard enseña de un proyecto. */
export function remoteInfo(root) {
  const s = readState();
  const slug = slugOf(s, root);
  const mine = (x) => slug && x.project === slug;
  return {
    enabled: s.enabled, port: s.port, publicUrl: s.publicUrl, issuer: issuerOf(s), running: gatewayRunning(),
    shared: slug ? { slug, ...s.projects[slug], url: mcpUrlOf(s, slug) } : null,
    pending: s.pending.filter((p) => mine(p) && p.status === 'pending').map(({ id, code, client_name, redirectHost, mode, created }) => ({ id, code, client: client_name, redirectHost, mode, created })),
    grants: s.grants.filter(mine).map(({ id, client_name, redirectHost, mode, created, lastUsed }) => ({ id, client: client_name, redirectHost, mode: effective(s, slug, mode), created, lastUsed })),
    tokens: s.tokens.filter(mine).map(({ id, name, mode, created, lastUsed, hint }) => ({ id, name, mode: effective(s, slug, mode), created, lastUsed, hint })),
  };
}

/** Enciende o apaga el acceso remoto y fija su puerto y su URL pública. */
export function configure({ enabled, port, publicUrl } = {}) {
  return update((s) => {
    if (enabled !== undefined) s.enabled = !!enabled;
    if (port !== undefined) {
      const n = Number(port);
      if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new NecoError('El puerto tiene que estar entre 1024 y 65535');
      s.port = n;
    }
    if (publicUrl !== undefined) {
      const u = String(publicUrl || '').trim().replace(/\/+$/, '');
      if (u) {
        let parsed;
        try { parsed = new URL(u); } catch { throw new NecoError('Esa URL no es válida'); }
        const local = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
        if (parsed.protocol !== 'https:' && !local) throw new NecoError('La URL pública tiene que ser https');
        if (parsed.pathname !== '/' || parsed.search || parsed.hash) throw new NecoError('Pon solo la dirección base, sin ruta: https://ejemplo.com');
      }
      s.publicUrl = u;
    }
    return { enabled: s.enabled, port: s.port, publicUrl: s.publicUrl };
  });
}

/** Aprueba una conexión pendiente con el modo elegido. */
export function approve(id, { mode = 'read' } = {}) {
  return update((s) => {
    const p = s.pending.find((x) => x.id === id && x.status === 'pending');
    if (!p) throw new NecoError('Esa solicitud ya no está pendiente (caduca a los 10 minutos)');
    const code = rand();
    Object.assign(p, { status: 'approved', mode: effective(s, p.project, mode), codeHash: hash(code), codeExp: now() + CODE_TTL });
    const u = new URL(p.redirect_uri);
    u.searchParams.set('code', code);
    if (p.state) u.searchParams.set('state', p.state);
    u.searchParams.set('iss', issuerOf(s));
    p.redirect = u.toString(); // la página de autorización lo recoge una vez y lo borra
    return { ok: true };
  });
}

export function reject(id) {
  return update((s) => {
    const p = s.pending.find((x) => x.id === id && x.status === 'pending');
    if (!p) throw new NecoError('Esa solicitud ya no está pendiente');
    const u = new URL(p.redirect_uri);
    u.searchParams.set('error', 'access_denied');
    if (p.state) u.searchParams.set('state', p.state);
    u.searchParams.set('iss', issuerOf(s));
    Object.assign(p, { status: 'rejected', redirect: u.toString() });
    return { ok: true };
  });
}

export const revokeGrant = (id) => update((s) => { s.grants = s.grants.filter((g) => g.id !== id); });

/** Crea un token personal: el valor solo se ve ahora. */
export function createToken(root, { name, mode = 'read' } = {}) {
  return update((s) => {
    const slug = slugOf(s, root);
    if (!slug) throw new NecoError('Comparte antes el proyecto');
    const token = `neco_pat_${rand()}`;
    const t = { id: rand(9), name: String(name || 'Token').trim().slice(0, 60) || 'Token', project: slug, mode: mode === 'write' ? 'write' : 'read', hash: hash(token), hint: `…${token.slice(-4)}`, created: new Date().toISOString(), lastUsed: null };
    s.tokens.push(t);
    return { id: t.id, name: t.name, mode: t.mode, token };
  });
}
export const revokeToken = (id) => update((s) => { s.tokens = s.tokens.filter((t) => t.id !== id); });

/* ---------- OAuth ---------- */

const PRETTY = { 'chatgpt.com': 'ChatGPT', 'chat.openai.com': 'ChatGPT', 'claude.ai': 'Claude', 'claude.com': 'Claude', 'gemini.google.com': 'Gemini', 'vertexaisearch.cloud.google.com': 'Gemini Enterprise' };
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const pairCode = () => { const b = crypto.randomBytes(6); return [...b].map((x) => CODE_ABC[x % CODE_ABC.length]).join('').replace(/^(...)(...)$/, '$1-$2'); };

function validRedirect(u) {
  try {
    const x = new URL(u);
    if (x.hash) return false;
    return x.protocol === 'https:' || (x.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(x.hostname));
  } catch { return false; }
}

class OAuthError extends Error {
  constructor(code, description, status = 400, { persist = false } = {}) { super(description); this.code = code; this.status = status; this.persist = persist; }
}
/** Error tras gastar el código o revocar algo: el cambio se guarda igualmente. */
const spent = (code, description) => new OAuthError(code, description, 400, { persist: true });

/** RFC 7591: un cliente se da de alta solo (ChatGPT, Claude y Gemini lo hacen así). */
function register(body) {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
  if (!uris.length || !uris.every(validRedirect)) throw new OAuthError('invalid_redirect_uri', 'redirect_uris tiene que llevar direcciones https (o http a localhost)');
  if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== 'none') throw new OAuthError('invalid_client_metadata', 'Solo se admiten clientes públicos con PKCE (token_endpoint_auth_method: none)');
  const host = new URL(uris[0]).hostname;
  const client = {
    client_id: `neco_c_${rand(18)}`, client_name: String(body.client_name || PRETTY[host] || host).slice(0, 80), redirect_uris: uris,
    created: new Date().toISOString(), lastUsed: null,
  };
  update((s) => {
    const ids = Object.keys(s.clients);
    if (ids.length >= MAX_CLIENTS) {
      // Se olvidan los dados de alta que nunca llegaron a conectarse, empezando por los más antiguos.
      const unused = ids.filter((id) => !s.grants.some((g) => g.client_id === id)).sort((a, b) => s.clients[a].created.localeCompare(s.clients[b].created));
      for (const id of unused.slice(0, ids.length - MAX_CLIENTS + 1)) delete s.clients[id];
    }
    s.clients[client.client_id] = client;
  });
  return { client_id: client.client_id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: client.client_name, redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] };
}

/** GET /oauth/authorize: comprueba la petición y la deja pendiente de aprobar en el dashboard. → { pending } */
function authorize(q) {
  return update((s) => {
    const client = s.clients[q.get('client_id') || ''];
    const redirect = q.get('redirect_uri') || '';
    // Sin cliente o con una redirección que no es suya no se redirige a ningún sitio: se avisa en la página.
    if (!client) throw new OAuthError('invalid_client', 'Cliente desconocido. Vuelve a añadir el conector en la app.');
    if (!client.redirect_uris.includes(redirect)) throw new OAuthError('invalid_request', 'La dirección de vuelta no coincide con la registrada.');
    if (q.get('response_type') !== 'code') throw new OAuthError('unsupported_response_type', 'Solo se admite response_type=code');
    if (q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(q.get('code_challenge') || '')) throw new OAuthError('invalid_request', 'Hace falta PKCE con S256');
    const shared = Object.keys(s.projects);
    let slug = null;
    const resource = q.get('resource');
    if (resource) slug = shared.find((x) => mcpUrlOf(s, x) === resource.replace(/\/+$/, '')) || null;
    else if (shared.length === 1) [slug] = shared;
    if (!slug) throw new OAuthError('invalid_target', resource ? `${resource} no es un proyecto compartido` : 'Indica el proyecto (resource)');
    if (s.pending.length >= MAX_PENDING) throw new OAuthError('temporarily_unavailable', 'Hay demasiadas solicitudes pendientes. Inténtalo dentro de unos minutos.', 503);
    const scopes = String(q.get('scope') || 'mcp:read').split(/\s+/).filter(Boolean);
    const pending = {
      id: rand(24), code: pairCode(), client_id: client.client_id, client_name: client.client_name, redirect_uri: redirect, redirectHost: new URL(redirect).host,
      state: q.get('state') || '', challenge: q.get('code_challenge'), project: slug, mode: scopes.includes('mcp:write') ? 'write' : 'read',
      created: now(), status: 'pending',
    };
    s.pending.push(pending);
    return { pending, project: s.projects[slug] };
  });
}

/** Estado de una solicitud para la página que espera. El redirect se entrega una sola vez. */
function pendingStatus(id) {
  return update((s) => {
    const p = s.pending.find((x) => x.id === id);
    if (!p) return { status: 'expired' };
    if (p.redirect) { const redirect = p.redirect; delete p.redirect; if (p.status === 'rejected') s.pending = s.pending.filter((x) => x !== p); return { status: p.status, redirect }; }
    return { status: p.status === 'approved' ? 'used' : p.status };
  });
}

function issue(g) {
  const access = `neco_at_${rand()}`, refresh = `neco_rt_${rand()}`;
  g.access = [...(g.access || []), { hash: hash(access), exp: now() + ACCESS_TTL }];
  g.prevRefresh = g.refresh || null;
  g.refresh = hash(refresh);
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: g.mode === 'write' ? SCOPES.join(' ') : 'mcp:read' };
}

/** POST /oauth/token: código + PKCE, o refresco con rotación. */
function token(body) {
  return update((s) => {
    const grant = body.grant_type;
    if (grant === 'authorization_code') {
      const p = s.pending.find((x) => x.status === 'approved' && x.codeHash && same(x.codeHash, hash(body.code || '')));
      if (!p || p.codeExp < now()) throw new OAuthError('invalid_grant', 'Código no válido o caducado');
      s.pending = s.pending.filter((x) => x !== p); // un solo uso, también si el intento falla
      if (body.client_id && body.client_id !== p.client_id) throw spent('invalid_grant', 'El código es de otro cliente');
      if (body.redirect_uri && body.redirect_uri !== p.redirect_uri) throw spent('invalid_grant', 'redirect_uri no coincide');
      const challenge = crypto.createHash('sha256').update(String(body.code_verifier || '')).digest('base64url');
      if (!body.code_verifier || !same(challenge, p.challenge)) throw spent('invalid_grant', 'PKCE: code_verifier no coincide');
      if (body.resource && body.resource.replace(/\/+$/, '') !== mcpUrlOf(s, p.project)) throw spent('invalid_target', 'resource no coincide');
      if (!s.projects[p.project]) throw spent('invalid_grant', 'El proyecto ya no está compartido');
      const g = { id: rand(9), client_id: p.client_id, client_name: p.client_name, redirectHost: p.redirectHost, project: p.project, mode: p.mode, created: new Date().toISOString(), lastUsed: null };
      s.grants.push(g);
      if (s.clients[p.client_id]) s.clients[p.client_id].lastUsed = new Date().toISOString();
      return issue(g);
    }
    if (grant === 'refresh_token') {
      const h = hash(body.refresh_token || '');
      const g = s.grants.find((x) => x.refresh && same(x.refresh, h));
      if (!g) {
        // Un token de refresco ya usado: alguien tiene una copia. Se corta la conexión entera.
        const stolen = s.grants.find((x) => x.prevRefresh && same(x.prevRefresh, h));
        if (stolen) { s.grants = s.grants.filter((x) => x !== stolen); throw spent('invalid_grant', 'Token de refresco ya usado: la conexión queda revocada'); }
        throw new OAuthError('invalid_grant', 'Token de refresco no válido');
      }
      if (body.client_id && body.client_id !== g.client_id) throw new OAuthError('invalid_grant', 'El token es de otro cliente');
      if (!s.projects[g.project]) throw new OAuthError('invalid_grant', 'El proyecto ya no está compartido');
      return issue(g);
    }
    throw new OAuthError('unsupported_grant_type', 'grant_type no admitido');
  });
}

/** Quién llama con este token a este proyecto. → { kind, id, name, mode } | { invalid: true } | null (sin token) */
export function authenticate(s, slug, header) {
  const m = /^Bearer\s+(\S+)$/i.exec(header || '');
  if (!m) return null;
  const h = hash(m[1]);
  for (const g of s.grants) if (g.project === slug) for (const a of g.access || []) if (a.exp > now() && same(a.hash, h)) return { kind: 'oauth', id: g.id, name: g.client_name, mode: effective(s, slug, g.mode) };
  for (const t of s.tokens) if (t.project === slug && same(t.hash, h)) return { kind: 'token', id: t.id, name: t.name, mode: effective(s, slug, t.mode) };
  return { invalid: true };
}

/* ---------- la puerta HTTP ---------- */

const CSP_PAGE = (nonce) => `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;

function page(res, status, { title, body, nonce = rand(12), script = '' }) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP_PAGE(nonce), 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Necodemicon</title>
<style>:root{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#110d18;color:#ece6f6;font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:min(460px,92vw);padding:30px 28px;border:1px solid #2e2540;border-radius:16px;background:#1a1424;box-shadow:0 24px 80px rgba(0,0,0,.55)}
h1{font-size:19px;margin:0 0 6px}.brand{color:#5ee87a;font-weight:700;letter-spacing:.04em;font-size:12.5px;text-transform:uppercase;margin-bottom:14px}
p{margin:8px 0;color:#c9bfdb}.code{font:700 34px/1 ui-monospace,Consolas,monospace;letter-spacing:.12em;text-align:center;padding:18px;margin:18px 0;border-radius:12px;background:#211a2d;border:1px dashed #42365c;color:#5ee87a}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:14px 0;font-size:14px}dt{color:#8e83a5}dd{margin:0;overflow-wrap:anywhere}
.muted{color:#8e83a5;font-size:13px}.wait{display:flex;align-items:center;gap:10px;margin-top:16px;color:#8e83a5;font-size:13.5px}
.spin{width:16px;height:16px;border-radius:50%;border:2px solid #42365c;border-top-color:#5ee87a;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(360deg)}}
.err{color:#ff7b7b}</style></head><body><main><div class="brand">Necodemicon · MCP</div>${body}</main>${script ? `<script nonce="${nonce}">${script}</script>` : ''}</body></html>`);
}

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
  res.end(data === undefined ? '' : JSON.stringify(data));
}

function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new OAuthError('invalid_request', 'Cuerpo demasiado grande', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
const parseForm = (text, type = '') => {
  if (/json/.test(type)) { try { return JSON.parse(text || '{}'); } catch { throw new OAuthError('invalid_request', 'JSON no válido'); } }
  return Object.fromEntries(new URLSearchParams(text));
};

/** Límite de peticiones por clave (IP o token): n por minuto. */
function limiter(n) {
  const hits = new Map();
  return (key) => {
    const t = now(), list = (hits.get(key) || []).filter((x) => t - x < 60e3);
    list.push(t);
    hits.set(key, list);
    if (hits.size > 5000) hits.clear();
    return list.length <= n;
  };
}

/**
 * El servidor HTTP de la puerta. `state` se lee en cada petición, así que los cambios del dashboard valen al momento.
 * → http.Server (sin escuchar todavía)
 */
export function createGateway({ readFresh = readState } = {}) {
  const sessions = new Map();
  const oauthLimit = limiter(30), mcpLimit = limiter(240);
  const seen = new Map(); // última vez que se apuntó lastUsed de cada credencial (para no escribir en cada llamada)
  const sweep = setInterval(() => { const t = now(); for (const [k, v] of sessions) if (t - v.last > SESSION_TTL) { v.s.close(); sessions.delete(k); } }, 60e3);
  sweep.unref();

  const server = http.createServer(async (req, res) => {
    const s = readFresh();
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { sendJson(res, 400, { error: 'Dirección no válida' }); return; }
    const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const issuer = issuerOf(s);
    // Contra DNS rebinding: solo se contesta a las direcciones de esta puerta.
    const hosts = new Set([`127.0.0.1:${s.port}`, `localhost:${s.port}`, `[::1]:${s.port}`]);
    if (s.publicUrl) hosts.add(new URL(s.publicUrl).host);
    if (!hosts.has(String(req.headers.host || '').toLowerCase())) { sendJson(res, 421, { error: 'Host no permitido' }); return; }
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-headers', 'authorization, content-type, mcp-session-id, mcp-protocol-version');
    res.setHeader('access-control-expose-headers', 'mcp-session-id, www-authenticate');
    res.setHeader('access-control-allow-methods', 'GET, POST, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    const p = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (!s.enabled) { sendJson(res, 503, { error: 'El acceso remoto de Necodemicon está apagado' }); return; }

      /* --- descubrimiento --- */
      if (p === '/.well-known/oauth-authorization-server' || p === '/.well-known/openid-configuration') {
        sendJson(res, 200, {
          issuer, authorization_endpoint: `${issuer}/oauth/authorize`, token_endpoint: `${issuer}/oauth/token`, registration_endpoint: `${issuer}/oauth/register`,
          response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['none'], scopes_supported: SCOPES, authorization_response_iss_parameter_supported: true,
        });
        return;
      }
      const prm = /^\/\.well-known\/oauth-protected-resource(?:\/p\/([^/]+)\/mcp)?$/.exec(p);
      if (prm) {
        const slug = prm[1] || (Object.keys(s.projects).length === 1 ? Object.keys(s.projects)[0] : null);
        if (!slug || !s.projects[slug]) { sendJson(res, 404, { error: 'Proyecto no compartido' }); return; }
        sendJson(res, 200, { resource: mcpUrlOf(s, slug), authorization_servers: [issuer], scopes_supported: SCOPES, bearer_methods_supported: ['header'], resource_name: `Necodemicon · ${s.projects[slug].name}` });
        return;
      }

      /* --- OAuth --- */
      if (p.startsWith('/oauth/')) {
        if (!oauthLimit(ip)) { sendJson(res, 429, { error: 'too_many_requests' }, { 'retry-after': '60' }); return; }
        if (p === '/oauth/register' && req.method === 'POST') { sendJson(res, 201, register(parseForm(await readBody(req, 64 * 1024), 'json'))); return; }
        if (p === '/oauth/token' && req.method === 'POST') { sendJson(res, 200, token(parseForm(await readBody(req, 64 * 1024), req.headers['content-type']))); return; }
        if (p === '/oauth/authorize/status' && req.method === 'GET') { sendJson(res, 200, pendingStatus(url.searchParams.get('id') || '')); return; }
        if (p === '/oauth/authorize' && req.method === 'GET') {
          let out;
          try { out = authorize(url.searchParams); } catch (e) {
            if (!(e instanceof OAuthError)) throw e;
            page(res, 400, { title: 'No se puede conectar', body: `<h1>No se puede conectar</h1><p class="err">${esc(e.message)}</p>` });
            return;
          }
          const { pending: x, project } = out;
          page(res, 200, {
            title: 'Aprueba la conexión',
            body: `<h1>${esc(x.client_name)} quiere entrar en «${esc(project.name)}»</h1>
<p>Para permitirlo, abre el dashboard de Necodemicon en tu ordenador (página <b>MCP</b> del proyecto) y aprueba la solicitud con este código:</p>
<div class="code" aria-label="Código de la solicitud">${esc(x.code)}</div>
<dl><dt>Pide</dt><dd>${x.mode === 'write' ? 'Leer y cambiar el proyecto' : 'Leer el proyecto'}</dd><dt>Vuelve a</dt><dd>${esc(x.redirectHost)}</dd></dl>
<div class="wait" id="w"><span class="spin"></span><span>Esperando la aprobación… Esta página seguirá sola.</span></div>
<p class="muted">Si no lo has pedido tú, cierra esta página: sin tu aprobación no pasa nada. La solicitud caduca a los 10 minutos.</p>`,
            script: `const id=${JSON.stringify(x.id)};const w=document.getElementById('w');
async function poll(){try{const r=await fetch('/oauth/authorize/status?id='+encodeURIComponent(id),{cache:'no-store'});const d=await r.json();
if(d.redirect){location.replace(d.redirect);return}if(d.status==='expired'||d.status==='used'){w.innerHTML='<span class="err">La solicitud ha caducado. Vuelve a conectar desde la app.</span>';return}}catch(e){}setTimeout(poll,2000)}poll();`,
          });
          return;
        }
        sendJson(res, 404, { error: 'No encontrado' });
        return;
      }

      /* --- MCP --- */
      const mm = /^\/p\/([^/]+)\/mcp$/.exec(p);
      if (mm) {
        const slug = decodeURIComponent(mm[1]);
        const project = s.projects[slug];
        const challenge = `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource/p/${slug}/mcp", scope="mcp:read"`;
        if (!project) { sendJson(res, 404, { error: 'Proyecto no compartido' }); return; }
        const who = authenticate(s, slug, req.headers.authorization);
        if (!who || who.invalid) { sendJson(res, 401, { error: who ? 'invalid_token' : 'Falta el token' }, { 'www-authenticate': who ? `${challenge}, error="invalid_token"` : challenge }); return; }
        if (!mcpLimit(`${who.kind}:${who.id}`)) { sendJson(res, 429, { error: 'Demasiadas peticiones' }, { 'retry-after': '60' }); return; }
        const t = now();
        if (t - (seen.get(who.id) || 0) > 60e3) {
          seen.set(who.id, t);
          update((x) => { const c = who.kind === 'oauth' ? x.grants.find((g) => g.id === who.id) : x.tokens.find((k) => k.id === who.id); if (c) c.lastUsed = new Date().toISOString(); });
        }
        const sid = req.headers['mcp-session-id'];
        if (req.method === 'DELETE') { if (sid && sessions.get(sid)?.who === who.id) { sessions.get(sid).s.close(); sessions.delete(sid); } res.writeHead(204); res.end(); return; }
        if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST, DELETE' }); res.end(); return; }
        let msg;
        try { msg = JSON.parse(await readBody(req)); } catch { sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON no válido' } }); return; }
        const list = [].concat(msg);
        let entry = sid && sessions.get(sid);
        // Otra credencial, otro proyecto o un modo distinto (el proyecto pasó a solo lectura): sesión nueva.
        if (entry && (entry.who !== who.id || entry.slug !== slug || entry.s.mode !== who.mode)) entry = null;
        const fresh = !entry;
        if (fresh) entry = { s: createSession({ root: project.root, mode: who.mode, via: 'remote', ip, connection: who.name }), who: who.id, slug, last: t };
        entry.last = t;
        const out = [];
        for (const m of list) { const r = await entry.s.handle(m); if (r) out.push(r); }
        const headers = {};
        // Sesión: se crea al presentarse (initialize) y se mantiene con la cabecera Mcp-Session-Id.
        if (list.some((m) => m?.method === 'initialize')) { const id = rand(18); sessions.set(id, entry); headers['mcp-session-id'] = id; } else if (fresh) entry.s.close();
        if (!out.length) { res.writeHead(202, headers); res.end(); return; }
        sendJson(res, 200, Array.isArray(msg) ? out : out[0], headers);
        return;
      }

      if (p === '/') { page(res, 200, { title: 'MCP', body: '<h1>Necodemicon</h1><p>Esta dirección sirve el MCP de los proyectos compartidos. Se conecta desde ChatGPT, Claude, Gemini o cualquier cliente MCP con la URL que da el dashboard.</p>' }); return; }
      sendJson(res, 404, { error: 'No encontrado' });
    } catch (e) {
      if (e instanceof OAuthError) { sendJson(res, e.status, { error: e.code, error_description: e.message }); return; }
      sendJson(res, 500, { error: 'server_error', error_description: e.message });
    }
  });
  server.on('close', () => { clearInterval(sweep); for (const v of sessions.values()) v.s.close(); sessions.clear(); });
  return server;
}

/* ---------- la puerta de este proceso ---------- */

let running = null;
export const gatewayRunning = () => !!running?.listening;

/** Enciende la puerta en 127.0.0.1 con el puerto guardado (o la para si el acceso está apagado). */
export async function syncGateway() {
  const s = readState();
  if (!s.enabled) { await stopGateway(); return { running: false }; }
  if (running?.listening && running.address().port === s.port) return { running: true, port: s.port };
  await stopGateway();
  const server = createGateway();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(s.port, '127.0.0.1', resolve); }).catch((e) => {
    throw new NecoError(e.code === 'EADDRINUSE' ? `El puerto ${s.port} está ocupado (¿otro dashboard con el acceso remoto encendido?)` : e.message);
  });
  running = server;
  return { running: true, port: s.port };
}

export async function stopGateway() {
  if (!running) return;
  const s = running;
  running = null;
  await new Promise((resolve) => { s.close(() => resolve()); s.closeAllConnections?.(); });
}
