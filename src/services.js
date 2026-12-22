// Servicios de desarrollo con Docker Compose: bases de datos, colas, observabilidad, herramientas (Penpot, AFFiNE…).
//
// Hay tres clases, y la página Servicios las enseña juntas:
//  · del catálogo: services/<nombre>.yaml en cualquier marketplace o en .necodemicon/resources/services. El manifiesto
//    root guarda la lista (`services: [postgres, penpot]`) y Necodemicon genera .necodemicon/services/compose.yaml.
//  · propios: service/<nombre>/compose.yaml en la raíz del proyecto (con su Dockerfile si hace falta), escritos a mano o
//    copiados de uno del catálogo para cambiarlos.
//  · de las apps: el compose.yaml / docker-compose.yml que ya tenga el proyecto o cualquiera de sus repositorios.
//
// Los del catálogo se instalan de tres formas:
//  · comunes: en el manifiesto. Los tiene todo el equipo, y a quien no los haya instalado le salen como pendientes.
//  · privados: solo en este ordenador (.necodemicon/private/services), sin git: nadie más los ve. Comparten proyecto de
//    compose con los comunes, así que pasar uno de privado a común (o al revés) no toca sus contenedores ni sus datos.
//  · globales: los comparten todos los proyectos de este ordenador; su lista y su compose están en ~/.necodemicon/services.
//    En las órdenes van como «global:<nombre>»; aquí dentro, GLOBAL hace de proyecto.
//
// Un servicio del catálogo es un contenedor:
//   description, image, ports: ["5432:5432"], env: {CLAVE: valor}, volumes: ["data:/ruta"], command, healthcheck,
//   connection: "postgres://…" (para el README y la IA), url (la web), login, secrets: [NOMBRE], category, download
// o varios, con `compose:` (servicios y volúmenes de compose cuyos nombres empiezan por el del servicio: penpot-…),
// `jobs:` (los que se ejecutan una vez y terminan, como una migración) y `lan: true` si debe verse desde la red local.
//
// Las contraseñas no se escriben: en env van como {{secret:NOMBRE|defecto}}, compose las lee del entorno (${NOMBRE}) y
// Necodemicon las inyecta desde los secretos al arrancar. Los puertos se abren solo en 127.0.0.1 salvo con `lan`.
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn, spawnSync } from 'node:child_process';
import YAML from 'yaml';
import { NecoError, exists, isInside, readYaml, writeText, slug } from './util.js';
import { BUILTIN_MARKETPLACE, globalMarketplaces, marketplaceDir } from './resources.js';
import { homePath, necoHome, readHomeJson, writeHomeJson } from './home.js';
import { DIR, configDir, configName, listWorkspaces, loadManifest, privateDir, readRaw, runtimeDir, updateRaw, ROOT_WS } from './manifest.js';
import { repoFolder } from './repos.js';
import { listSecrets, placeholders, secretValues, PLACEHOLDER } from './secrets.js';
import { track } from './tasks.js';

export const OWN_DIR = 'service';
/** El «proyecto» de los servicios compartidos de este ordenador. */
export const GLOBAL = 'global';
const GLOBAL_LIST = path.join('services', 'services.json');
/** «global:redis» → los de este ordenador; si no, los del proyecto. */
const scopeOf = (root, id) => (String(id).startsWith('global:') ? [GLOBAL, String(id).slice(7)] : [root, String(id)]);
const cwdOf = (root) => (root === GLOBAL ? necoHome() : root);
export const composeFile = (root) => (root === GLOBAL ? homePath('services', 'compose.yaml') : configDir(root, 'services', 'compose.yaml'));
const mineFile = (root, name) => path.join(privateDir(root, 'services'), name);
/** Los compose generados de un proyecto: el común y, si tiene servicios privados, el suyo. */
const composeFiles = (root) => [composeFile(root), ...(root !== GLOBAL && exists(mineFile(root, 'compose.yaml')) ? [mineFile(root, 'compose.yaml')] : [])];
const fileArgs = (root) => composeFiles(root).flatMap((f) => ['-f', f]);
const COMPOSE_NAMES = ['compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml'];
const posix = (p) => p.split(path.sep).join('/');

function sources(root) {
  if (root === GLOBAL) return [...globalMarketplaces().flatMap((ref) => { try { return [marketplaceDir(necoHome(), ref)]; } catch { return []; } }), BUILTIN_MARKETPLACE];
  const m = loadManifest(root, ROOT_WS);
  const dirs = [configDir(root, 'resources')];
  for (const ref of m.marketplace || []) { try { dirs.push(marketplaceDir(root, ref)); } catch { /* marketplace no disponible */ } }
  if (!dirs.includes(BUILTIN_MARKETPLACE)) dirs.push(BUILTIN_MARKETPLACE);
  return dirs;
}

/** Catálogo de servicios disponibles (el primero de cada nombre gana). */
export function serviceCatalog(root) {
  const out = new Map();
  for (const base of sources(root)) {
    const d = path.join(base, 'services');
    if (!exists(d)) continue;
    for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.yaml')).sort()) {
      const name = f.slice(0, -5);
      if (out.has(name)) continue;
      const data = readYaml(path.join(d, f), null);
      if (data?.image || data?.compose?.services) out.set(name, { name, ...data, origin: base === BUILTIN_MARKETPLACE ? 'builtin' : root === GLOBAL ? base : path.relative(root, base) || '.' });
    }
  }
  return [...out.values()];
}
export function getService(root, name) {
  const s = serviceCatalog(root).find((x) => x.name === name);
  if (!s) throw new NecoError(`No hay ningún servicio «${name}». Disponibles: ${serviceCatalog(root).map((x) => x.name).join(', ')}`);
  return s;
}
/** Los contenedores de un servicio del catálogo (uno, o los de su compose). */
export const members = (s) => (s.compose?.services ? Object.keys(s.compose.services) : [s.name]);
/** Nombres de servicio → los de compose: «penpot» → penpot-frontend, penpot-backend… */
export function expand(root, names) { return names.flatMap((n) => { try { return members(getService(root, n)); } catch { return [n]; } }); }

export function projectServices(root) { return [].concat((root === GLOBAL ? readHomeJson(GLOBAL_LIST, []) : readRaw(root, ROOT_WS).services) || []).map(String); }
function readMine(root) {
  let d = null;
  if (root !== GLOBAL) { try { d = JSON.parse(fs.readFileSync(mineFile(root, 'services.json'), 'utf8')); } catch { /* todavía no tiene ninguno */ } }
  return { list: [].concat(d?.list || []).map(String), skip: [].concat(d?.skip || []).map(String) };
}
function saveMine(root, patch) { const d = { ...readMine(root), ...patch }; writeText(mineFile(root, 'services.json'), `${JSON.stringify({ list: [...new Set(d.list)], skip: [...new Set(d.skip)] }, null, 2)}\n`); }
/** Los privados: los de este ordenador que no están ya entre los comunes. */
export function privateServices(root) { const common = projectServices(root); return readMine(root).list.filter((n) => !common.includes(n)); }
/** Los comunes y los privados: todo lo que hay en este ordenador para el proyecto. */
export const myServices = (root) => [...projectServices(root), ...privateServices(root)];
function setServices(root, change) {
  if (root === GLOBAL) writeHomeJson(GLOBAL_LIST, change(projectServices(GLOBAL)));
  else updateRaw(root, ROOT_WS, (m) => { m.services = change((m.services || []).map(String)); });
}

/** Añade servicios: comunes al proyecto o, con `secret`, solo en este ordenador. Uno que ya es común sigue siéndolo. */
export function addServices(root, names, { secret = false } = {}) {
  for (const n of names) getService(root, n);
  if (secret && root !== GLOBAL) { const common = projectServices(root); saveMine(root, { list: [...readMine(root).list, ...names.filter((n) => !common.includes(n))] }); }
  else { setServices(root, (list) => [...new Set([...list, ...names])]); if (root !== GLOBAL && readMine(root).list.length) saveMine(root, { list: readMine(root).list.filter((n) => !names.includes(n)) }); }
  if (root !== GLOBAL && readMine(root).skip.some((n) => names.includes(n))) skipServices(root, names, false);
  return writeCompose(root);
}
export function removeService(root, name) {
  if (projectServices(root).includes(name)) setServices(root, (list) => list.filter((x) => x !== name));
  if (root !== GLOBAL && readMine(root).list.includes(name)) saveMine(root, { list: readMine(root).list.filter((x) => x !== name) });
  return writeCompose(root);
}
/** Pasa un servicio de privado a común o al revés. Sus contenedores y sus datos se quedan como están. */
export function shareService(root, name, shared) {
  if (!myServices(root).includes(name)) throw new NecoError(`${name} no está instalado en el proyecto`);
  if (!shared) setServices(root, (list) => list.filter((x) => x !== name));
  return addServices(root, [name], { secret: !shared });
}
/** «Este no lo necesito»: un servicio común deja de salir como pendiente en este ordenador. */
export function skipServices(root, names, on = true) {
  const { skip } = readMine(root);
  saveMine(root, { skip: on ? [...skip, ...names] : skip.filter((n) => !names.includes(n)) });
}

/** {{secret:X|def}} → ${X:-def}: compose lo resuelve del entorno que pone Necodemicon al arrancar. */
const toEnvRef = (v) => String(v).replace(PLACEHOLDER, (_, n, def) => (def !== undefined ? `\${${n}:-${def}}` : `\${${n}}`));
const envRefs = (v) => (Array.isArray(v) ? v.map(toEnvRef) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x == null ? x : toEnvRef(x)])));
const bindPort = (p, lan) => (lan || /^(127\.0\.0\.1|0\.0\.0\.0|\[::1\]):/.test(String(p)) ? String(p) : `127.0.0.1:${p}`);

export function composeName(root) { return root === GLOBAL ? 'neco-global' : `neco-${slug(readRaw(root, ROOT_WS).name || path.basename(root))}`; }

export function writeCompose(root) {
  const file = composeFile(root), common = generate(root, projectServices(root), file);
  if (root === GLOBAL) return { file, services: common };
  const own = privateServices(root), priv = mineFile(root, 'compose.yaml');
  if (own.length) generate(root, own, priv); else if (exists(priv)) fs.rmSync(priv);
  return { file, private: own.length ? priv : null, services: [...common, ...own] };
}
function generate(root, names, file) {
  const list = names.map((n) => getService(root, n));
  const doc = { name: composeName(root), services: {}, volumes: {} };
  for (const s of list) {
    if (s.compose?.services) {
      const jobs = new Set(s.jobs || []);
      for (const [k, v0] of Object.entries(s.compose.services)) {
        const v = structuredClone(v0);
        if (!jobs.has(k)) v.restart ??= 'unless-stopped';
        if (v.ports) v.ports = v.ports.map((p) => bindPort(p, s.lan));
        if (v.environment) v.environment = envRefs(v.environment);
        if (v.command && typeof v.command === 'string') v.command = toEnvRef(v.command);
        doc.services[k] = v;
      }
      Object.assign(doc.volumes, s.compose.volumes || {});
      continue;
    }
    const svc = { image: s.image, restart: 'unless-stopped' };
    if (s.command) svc.command = s.command;
    if (s.ports?.length) svc.ports = s.ports.map((p) => bindPort(p, s.lan));
    if (s.env) svc.environment = envRefs(s.env);
    if (s.volumes?.length) {
      svc.volumes = s.volumes.map((v) => {
        const [src, ...rest] = String(v).split(':');
        if (/^[\w-]+$/.test(src)) { const vol = `${s.name}-${src}`; doc.volumes[vol] = {}; return [vol, ...rest].join(':'); }
        return v;
      });
    }
    if (s.healthcheck) svc.healthcheck = s.healthcheck;
    if (s.shm_size) svc.shm_size = s.shm_size;
    doc.services[s.name] = svc;
  }
  if (!Object.keys(doc.volumes).length) delete doc.volumes;
  writeText(file, `# Generado por Necodemicon (neco service). No contiene secretos: se leen del entorno.\n${YAML.stringify(doc, { aliasDuplicateObjects: false })}`);
  return list.map((s) => s.name);
}

export function servicesSecrets(root) {
  return [...new Set(myServices(root).flatMap((n) => { try { const s = getService(root, n); return [...(s.secrets || []), ...placeholders(s.env || {}), ...placeholders(s.compose || {})]; } catch { return []; } }))];
}

/* ---------- propios (service/<nombre>) y de las apps ---------- */
const findCompose = (dir) => COMPOSE_NAMES.map((n) => path.join(dir, n)).find(exists);

/** service/<nombre>/compose.yaml del proyecto. */
export function ownServices(root) {
  const base = path.join(root, OWN_DIR);
  if (!exists(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => {
    const dir = path.join(base, e.name), file = findCompose(dir);
    return file ? { kind: 'own', name: e.name, dir: posix(path.relative(root, dir)), file: posix(path.relative(root, file)), project: `${composeName(root)}-${slug(e.name)}`, dockerfile: exists(path.join(dir, 'Dockerfile')) } : null;
  }).filter(Boolean);
}

/** El compose del proyecto y los de sus repositorios (las apps). */
export function appComposes(root) {
  const dirs = new Map([[root, 'Proyecto']]);
  for (const ws of listWorkspaces(root)) {
    try { const m = loadManifest(root, ws); for (const r of m.repos || []) dirs.set(repoFolder(root, runtimeDir(root, m), r), r.name); } catch { /* espacio sin manifiesto */ }
  }
  const out = [];
  for (const [dir, name] of dirs) {
    const file = exists(dir) && findCompose(dir);
    if (!file) continue;
    let project = path.basename(dir).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    try { const n = YAML.parse(fs.readFileSync(file, 'utf8'))?.name; if (typeof n === 'string' && n) project = n; } catch { /* se valida al abrirlo */ }
    out.push({ kind: 'app', name, dir: posix(path.relative(root, dir)) || '.', file: posix(path.relative(root, file)), project });
  }
  return out;
}

const OWN_TEMPLATE = (name) => `# Servicio propio del proyecto: ${name}. Lo arranca Necodemicon (Servicios) o «docker compose up -d» en esta carpeta.
# Las contraseñas no van aquí: usa \${NOMBRE} y guárdalas en Secretos (neco secrets set NOMBRE); se inyectan al arrancar.
services:
  ${slug(name)}:
    image: nginx:alpine
    # build: .            # o constrúyelo con el Dockerfile de esta carpeta
    ports:
      - "127.0.0.1:8088:80"
    # environment:
    #   API_KEY: \${API_KEY}
    restart: unless-stopped
`;
const DOCKERFILE = `# Imagen del servicio. compose.yaml la construye con «build: .»
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
`;
/** Crea service/<nombre>/ vacío, con Dockerfile o copiando uno del catálogo (para cambiarlo a mano). */
export function createOwn(root, { name, from, dockerfile } = {}) {
  const n = slug(name || from || '');
  if (!n) throw new NecoError('Ponle un nombre');
  const dir = path.join(root, OWN_DIR, n);
  if (exists(dir)) throw new NecoError(`Ya existe ${OWN_DIR}/${n}`);
  let text = OWN_TEMPLATE(n);
  if (from) {
    const s = getService(root, from);
    const doc = { services: {}, volumes: {} };
    if (s.compose?.services) { for (const [k, v] of Object.entries(s.compose.services)) doc.services[k] = { ...v, ...(v.environment ? { environment: envRefs(v.environment) } : {}), ...((s.jobs || []).includes(k) ? {} : { restart: 'unless-stopped' }) }; Object.assign(doc.volumes, s.compose.volumes || {}); }
    else doc.services[n] = { image: s.image, ...(s.command ? { command: s.command } : {}), ...(s.ports ? { ports: s.ports.map((p) => bindPort(p, s.lan)) } : {}), ...(s.env ? { environment: envRefs(s.env) } : {}), ...(s.volumes ? { volumes: s.volumes.map((v) => (/^[\w-]+:/.test(v) ? `${n}-${v}` : v)) } : {}), ...(s.healthcheck ? { healthcheck: s.healthcheck } : {}), restart: 'unless-stopped' };
    if (!s.compose) for (const v of s.volumes || []) { const src = String(v).split(':')[0]; if (/^[\w-]+$/.test(src)) doc.volumes[`${n}-${src}`] = {}; }
    if (!Object.keys(doc.volumes).length) delete doc.volumes;
    text = `# Copiado del servicio «${from}» del catálogo para cambiarlo a mano. ${s.description || ''}\n${s.url ? `# Web: ${s.url}${s.login ? ` · ${s.login}` : ''}\n` : ''}${YAML.stringify(doc, { aliasDuplicateObjects: false })}`;
  }
  writeText(path.join(dir, 'compose.yaml'), text);
  if (dockerfile && !from) { writeText(path.join(dir, 'Dockerfile'), DOCKERFILE); writeText(path.join(dir, 'compose.yaml'), text.replace('    image: nginx:alpine\n    # build: .            # o constrúyelo con el Dockerfile de esta carpeta\n', '    build: .\n').replace('8088:80', '8088:3000')); }
  return ownServices(root).find((s) => s.name === n);
}
export function removeOwn(root, name) {
  const dir = path.join(root, OWN_DIR, slug(name));
  if (!isInside(path.join(root, OWN_DIR), dir) || !exists(dir)) throw new NecoError(`No existe ${OWN_DIR}/${name}`);
  fs.rmSync(dir, { recursive: true, force: true });
}

/* ---------- los ficheros (compose, Dockerfile, .env.example) ---------- */
const EDITABLE = /(^|\/)((docker-)?compose(\.[\w-]+)?\.ya?ml|Dockerfile(\.[\w-]+)?|[\w.-]+\.Dockerfile|\.env\.example|\.dockerignore)$/;
function editablePath(root, rel) {
  const abs = path.resolve(root, String(rel || ''));
  const r = posix(path.relative(root, abs));
  if (!isInside(root, abs) || !EDITABLE.test(r) || [DIR, configName(root)].some((d) => r.startsWith(`${d}/`))) throw new NecoError('Solo se editan aquí los compose.yaml, Dockerfile y .env.example del proyecto');
  return abs;
}
export function readFile(root, rel) {
  const abs = editablePath(root, rel);
  return { path: posix(path.relative(root, abs)), text: exists(abs) ? fs.readFileSync(abs, 'utf8') : '', exists: exists(abs), modified: exists(abs) ? fs.statSync(abs).mtime.toISOString() : null };
}
export function saveFile(root, rel, text, { base } = {}) {
  const abs = editablePath(root, rel);
  if (base && exists(abs) && fs.statSync(abs).mtime.toISOString() !== base) throw new NecoError('El fichero ha cambiado fuera de aquí desde que lo abriste');
  if (/\.ya?ml$/.test(abs)) { const d = YAML.parseDocument(String(text)); if (d.errors.length) throw new NecoError(`No se guarda: YAML no válido (${d.errors[0].message.split('\n')[0]})`); }
  writeText(abs, String(text));
  return readFile(root, rel);
}

/* ---------- docker ---------- */
const run = (args, { cwd, env, timeout = 20000 } = {}) => new Promise((resolve) => {
  execFile('docker', args, { cwd, env: env ? { ...process.env, ...env } : undefined, windowsHide: true, timeout, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => resolve({ ok: !err, code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: stdout || '', err: stderr || (err && !stdout ? err.message : '') }));
});
let dockerCache = { at: 0, ok: false };
/** ¿Hay Docker con compose y el motor arrancado? (se recuerda 15 s: la página pregunta a menudo) */
export async function dockerState() {
  if (Date.now() - dockerCache.at < 15000) return dockerCache.ok;
  const r = await run(['version', '--format', '{{.Server.Version}}'], { timeout: 8000 });
  dockerCache = { at: Date.now(), ok: r.ok && !!r.out.trim() };
  return dockerCache.ok;
}
export function dockerAvailable() {
  const r = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8', windowsHide: true });
  return r.status === 0;
}

/** Los globales usan los secretos globales; los de un proyecto, los suyos y los globales. */
const secretRoot = (root) => (root === GLOBAL ? null : root);
/** Los secretos que usa un compose propio o de una app: los ${NOMBRE} de su texto que estén guardados. */
function fileEnv(root, abs) {
  let text = '';
  try { text = fs.readFileSync(abs, 'utf8'); } catch { return {}; }
  const want = [...new Set([...text.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]))];
  const have = new Set(listSecrets(root).map((s) => s.name));
  const names = want.filter((n) => have.has(n));
  return names.length ? secretValues(secretRoot(root), names) : {};
}

/** El destino de una orden: «penpot» (del catálogo), «own:api» o «app:<carpeta>». */
export function target(at, id) {
  const [root, s] = scopeOf(at, id || '');
  if (s.startsWith('own:')) { const t = ownServices(root).find((x) => x.name === s.slice(4)); if (!t) throw new NecoError(`No existe ${OWN_DIR}/${s.slice(4)}`); return { ...t, args: ['-p', t.project, '-f', path.join(root, t.file)], cwd: path.join(root, t.dir), env: () => fileEnv(root, path.join(root, t.file)), names: [] }; }
  if (s.startsWith('app:')) { const t = appComposes(root).find((x) => x.dir === s.slice(4)); if (!t) throw new NecoError(`No hay compose en ${s.slice(4)}`); return { ...t, args: ['-f', path.join(root, t.file)], cwd: path.join(root, t.dir), env: () => fileEnv(root, path.join(root, t.file)), names: [] }; }
  const svc = getService(root, s);
  if (!exists(composeFile(root))) writeCompose(root);
  return { kind: 'catalog', scope: root === GLOBAL ? 'global' : projectServices(root).includes(s) ? 'project' : 'private', name: s, args: fileArgs(root), cwd: cwdOf(root), env: () => { const n = servicesSecrets(root); return n.length ? secretValues(secretRoot(root), n) : {}; }, names: members(svc) };
}

/** Ejecuta docker compose con los secretos de los servicios en el entorno. */
export function compose(root, args, { stdio = 'inherit' } = {}) {
  if (!dockerAvailable()) throw new NecoError('Docker (con compose) no está disponible. Instala Docker Desktop o Docker Engine.');
  if (!exists(composeFile(root))) writeCompose(root);
  const names = servicesSecrets(root);
  const vals = names.length ? secretValues(secretRoot(root), names) : {};
  const r = spawnSync('docker', ['compose', ...fileArgs(root), ...args], { cwd: cwdOf(root), stdio, encoding: 'utf8', env: { ...process.env, ...vals }, windowsHide: true });
  return { ok: r.status === 0, code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

function streamDocker(args, { cwd, env }, onOutput) {
  return new Promise((resolve) => {
    const child = track(spawn('docker', args, { cwd, env: { ...process.env, ...env }, windowsHide: true }));
    for (const s of ['stdout', 'stderr']) child[s].on('data', (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => onOutput(s, l)));
    child.on('error', (e) => { onOutput('stderr', e.code === 'ENOENT' ? 'Docker no está instalado o no está en el PATH.' : e.message); resolve({ ok: false, code: 127 }); });
    child.on('close', (code) => resolve({ ok: code === 0, code }));
  });
}
/** Como compose(), pero sin bloquear y emitiendo cada línea (descargar una imagen puede tardar minutos). */
export function composeStream(root, args, onOutput = () => {}) {
  if (!exists(composeFile(root))) writeCompose(root);
  const names = servicesSecrets(root);
  return streamDocker(['compose', '--ansi', 'never', '--progress', 'plain', ...fileArgs(root), ...args], { cwd: cwdOf(root), env: names.length ? secretValues(secretRoot(root), names) : {} }, onOutput);
}

/** ¿No hay en sus compose más contenedores que los de este servicio? */
export const lastOne = (t) => t.args.filter((_, i) => t.args[i - 1] === '-f').flatMap((f) => Object.keys(readYaml(f)?.services || {})).every((n) => t.names.includes(n));
const ACTIONS = { up: ['up', '-d', '--remove-orphans'], stop: ['stop'], restart: ['restart'], pull: ['pull'], build: ['build', '--pull'], down: ['down'] };
/** up | stop | restart | pull | build | down de un servicio, uno propio o el compose de una app. */
export function act(root, id, action, onOutput = () => {}) {
  const base = ACTIONS[action];
  if (!base) throw new NecoError(`Acción no válida: ${action}`);
  const t = target(root, id);
  // En el compose generado, «down» quitaría todos los servicios: para uno solo es «rm -sf» de sus contenedores. Si no hay
  // más, sí es «down», que se lleva también la red (los volúmenes se quedan).
  const catalog = t.kind === 'catalog', last = catalog && action === 'down' && lastOne(t);
  const verb = last ? base : catalog && action === 'down' ? ['rm', '-sf'] : catalog && action === 'up' ? ['up', '-d'] : base;
  return streamDocker(['compose', '--ansi', 'never', '--progress', 'plain', ...t.args, ...verb, ...(last ? [] : t.names)], { cwd: t.cwd, env: t.env() }, onOutput);
}
export async function logs(root, id, { tail = 300 } = {}) {
  const t = target(root, id);
  const r = await run(['compose', ...t.args, 'logs', '--tail', String(Math.min(5000, Number(tail) || 300)), '--no-color', '--timestamps', ...t.names], { cwd: t.cwd, env: t.env(), timeout: 30000 });
  return { log: r.out || r.err };
}
/** `docker compose config`: dice si un compose es válido (y por qué no) sin arrancar nada. */
export async function validateCompose(root, rel) {
  const abs = path.resolve(root, String(rel));
  if (!isInside(root, abs)) throw new NecoError('Fuera del proyecto');
  const r = await run(['compose', '-f', abs, 'config', '--quiet'], { cwd: path.dirname(abs), env: fileEnv(root, abs), timeout: 20000 });
  return { ok: r.ok, message: (r.err || r.out).trim().replace(/^validating .*?: /, '') };
}

/* ---------- estado ---------- */
/** Todos los contenedores de la máquina, con su proyecto y servicio de compose (una sola llamada a docker). */
export async function containers() {
  const r = await run(['ps', '-a', '--no-trunc', '--format', '{{json .}}'], { timeout: 15000 });
  if (!r.ok) return null;
  return r.out.split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).map((c) => {
    const labels = Object.fromEntries(String(c.Labels || '').split(',').map((x) => { const i = x.indexOf('='); return i > 0 ? [x.slice(0, i), x.slice(i + 1)] : null; }).filter(Boolean));
    const health = /\((healthy|unhealthy|health: starting)\)/.exec(c.Status || '')?.[1]?.replace('health: ', '') || '';
    return { id: c.ID, name: c.Names, image: c.Image, state: c.State, status: c.Status, health, ports: c.Ports || '', created: c.CreatedAt, project: labels['com.docker.compose.project'] || '', service: labels['com.docker.compose.service'] || '', size: c.Size || '' };
  });
}

/** El estado de un grupo de contenedores: en marcha si lo están todos (menos los trabajos que terminan bien). */
function summarize(list, jobs = new Set()) {
  const live = list.filter((c) => !(jobs.has(c.service) && c.state === 'exited' && /Exited \(0\)/.test(c.status)));
  if (!list.length) return { state: 'stopped', health: '' };
  const states = new Set(live.map((c) => c.state));
  const state = !live.length ? 'stopped' : states.size === 1 ? [...states][0] : live.some((c) => c.state === 'running') ? 'partial' : [...states][0];
  const health = live.some((c) => c.health === 'unhealthy') ? 'unhealthy' : live.some((c) => c.health === 'starting') ? 'starting' : live.some((c) => c.health === 'healthy') ? 'healthy' : '';
  return { state, health, running: live.filter((c) => c.state === 'running').length, total: live.length };
}

/** Estado de cada servicio del proyecto y de los globales (también síncrono, para la CLI y el MCP). */
export const allServicesStatus = (root) => [...servicesStatus(root), ...servicesStatus(GLOBAL).map((s) => ({ ...s, scope: 'global' }))];
export function servicesStatus(root) {
  const names = myServices(root), common = projectServices(root), scope = (n) => (root === GLOBAL ? 'global' : common.includes(n) ? 'project' : 'private');
  const state = {};
  if (names.length && exists(composeFile(root)) && dockerAvailable()) {
    const r = spawnSync('docker', ['compose', ...fileArgs(root), 'ps', '--all', '--format', 'json'], { cwd: cwdOf(root), encoding: 'utf8', windowsHide: true });
    for (const line of (r.stdout || '').split(/\r?\n/).filter(Boolean)) {
      try { for (const c of [].concat(JSON.parse(line))) state[c.Service] = { state: c.State, health: c.Health || '', status: c.Status }; } catch { /* formato distinto */ }
    }
  }
  return names.map((n) => {
    let s = {};
    try { s = getService(root, n); } catch { return { name: n, scope: scope(n), missing: true }; }
    const m = members(s).map((x) => state[x]).filter(Boolean);
    return { name: n, scope: scope(n), description: s.description || '', image: s.image || members(s).join(', '), ports: s.ports || [], connection: s.connection || '', secrets: [...new Set([...(s.secrets || []), ...placeholders(s.env || {})])], ...(m.length ? { state: m.every((x) => x.state === 'running') ? 'running' : m.some((x) => x.state === 'running') ? 'partial' : m[0].state, health: m[0].health } : { state: 'stopped' }) };
  });
}

/** Los puertos de este ordenador que ocupa un servicio del catálogo: «127.0.0.1:5432:5432» → 5432. */
const portOf = (p) => { const parts = String(p).replace(/\/(tcp|udp)$/, '').split(':'); return Number(parts.length >= 3 ? parts[parts.length - 2] : parts[0]); };
export const hostPorts = (s) => [...new Set((s.compose?.services ? Object.values(s.compose.services).flatMap((v) => v.ports || []) : s.ports || []).map(portOf).filter(Boolean))];
/** «0.0.0.0:5432->5432/tcp, :::5432->5432/tcp» → [5432] */
const publishedPorts = (txt) => [...String(txt || '').matchAll(/:(\d+)->/g)].map((m) => Number(m[1]));

/** Todo para la página: catálogo, los del proyecto (los tres tipos) y los globales con su estado, y si Docker está. */
export async function overview(root) {
  const docker = await dockerState();
  const all = docker ? await containers() : null;
  const byProject = (p) => (all || []).filter((c) => c.project === p);
  const project = root === GLOBAL ? null : root;
  const have = new Set(listSecrets(project).map((s) => s.name)), haveGlobal = new Set(listSecrets(null).map((s) => s.name));
  const catalog = serviceCatalog(root), globalCatalog = project ? serviceCatalog(GLOBAL) : catalog;
  const pick = ({ id, name, service, state, status, health }) => ({ id, name, service, state, status, health });
  const common = project ? projectServices(root) : [], skip = project ? readMine(root).skip : [];
  const added = (scopeRoot, list) => myServices(scopeRoot).map((n) => {
    const scope = scopeRoot === GLOBAL ? 'global' : common.includes(n) ? 'project' : 'private', id = scope === 'global' ? `global:${n}` : n;
    const s = list.find((x) => x.name === n);
    if (!s) return { kind: 'catalog', scope, id, name: n, missing: true, state: 'stopped' };
    const mem = members(s), mine = byProject(composeName(scopeRoot)).filter((c) => mem.includes(c.service));
    const secrets = [...new Set([...(s.secrets || []), ...placeholders(s.env || {}), ...placeholders(s.compose || {})])];
    return { kind: 'catalog', scope, id, name: n, description: s.description || '', category: s.category || 'Otros', image: s.image || '', members: mem.length, ports: hostPorts(s), url: s.url || '', login: s.login || '', connection: String(s.connection || '').replace(PLACEHOLDER, (_, x, def) => ((scope === 'global' ? haveGlobal : have).has(x) || def === undefined ? `\${${x}}` : def)), lan: !!s.lan, secrets, missingSecrets: secrets.filter((x) => !(scope === 'global' ? haveGlobal : have).has(x)), containers: mine.map(pick), ...missingHere(scope, n, mine), ...summarize(mine, new Set(s.jobs || [])) };
  });
  // Uno común sin contenedores en este ordenador: lo ha puesto alguien del equipo y aquí falta instalarlo.
  const missingHere = (scope, n, mine) => (!all || mine.length ? {} : { fresh: true, pending: scope === 'project' && !skip.includes(n), skipped: scope === 'project' && skip.includes(n) });
  const files = (project ? [...ownServices(root), ...appComposes(root)] : []).map((t) => {
    const mine = byProject(t.project);
    let svcNames = [], ports = [];
    try { const d = YAML.parse(fs.readFileSync(path.join(root, t.file), 'utf8')) || {}; svcNames = Object.keys(d.services || {}); ports = [...new Set(Object.values(d.services || {}).flatMap((v) => v?.ports || []).map((p) => portOf(typeof p === 'object' ? p.published : p)).filter(Boolean))]; } catch { /* se ve al editarlo */ }
    return { ...t, scope: 'project', id: `${t.kind}:${t.kind === 'own' ? t.name : t.dir}`, members: svcNames.length, ports, containers: mine.map(pick), ...summarize(mine) };
  });
  // Quién ocupa cada puerto: los servicios ya añadidos y los contenedores en marcha de la máquina.
  const used = new Map(), ours = new Set([composeName(GLOBAL), ...(project ? [composeName(root)] : [])]);
  const take = (scopeRoot, list, label) => { for (const n of myServices(scopeRoot)) { const s = list.find((x) => x.name === n); if (s) for (const p of hostPorts(s)) if (!used.has(p)) used.set(p, label(n)); } };
  if (project) take(root, catalog, (n) => n);
  take(GLOBAL, globalCatalog, (n) => `${n}, global`);
  for (const c of all || []) if (c.state === 'running' && !ours.has(c.project)) for (const p of publishedPorts(c.ports)) if (!used.has(p)) used.set(p, c.name);
  const inProject = new Set(common), mineOnly = new Set(project ? privateServices(root) : []), inGlobal = new Set(projectServices(GLOBAL));
  return {
    docker,
    project: project ? composeName(root) : '',
    services: [...(project ? added(root, catalog) : []), ...files, ...added(GLOBAL, globalCatalog)],
    catalog: catalog.map((s) => {
      const where = [inProject.has(s.name) && 'project', mineOnly.has(s.name) && 'private', inGlobal.has(s.name) && 'global'].filter(Boolean);
      return { name: s.name, description: s.description || '', image: s.image || '', ports: hostPorts(s), url: s.url || '', category: s.category || 'Otros', download: s.download || '', lan: !!s.lan, members: members(s).length, added: where.length > 0, where,
        // Uno de un marketplace del proyecto no se puede instalar para todo el equipo: los demás no lo conocen.
        global: globalCatalog.some((x) => x.name === s.name),
        conflicts: where.length ? [] : hostPorts(s).filter((p) => used.has(p)).map((p) => ({ port: p, by: used.get(p) })) };
    }),
  };
}

/* ---------- panel de Docker ---------- */
// Docker tarda un par de segundos en contar lo que ocupa cada cosa, y el panel se refresca solo: vale para un minuto.
let usage = null, lastUsage = null;
const forgetUsage = () => { usage = null; };
export async function dockerPanel() {
  if (!(await dockerState())) return { docker: false };
  if (!usage || Date.now() - usage.at > 60e3) {
    const at = Date.now();
    usage = { at, job: Promise.all([run(['system', 'df', '--format', '{{json .}}']), run(['info', '--format', '{{json .}}'], { timeout: 10000 })]) };
  }
  // Los contenedores salen enseguida; el espacio, cuando Docker termine de calcularlo.
  const list = await containers(), ready = await Promise.race([usage.job, new Promise((r) => setTimeout(() => r(null), 60))]), [df, info] = ready || lastUsage || [{ out: '' }, { out: '' }];
  if (ready) lastUsage = ready;
  let i = {};
  try { i = JSON.parse(info.out); } catch { /* sin info */ }
  return {
    docker: true, pending: !ready,
    engine: { version: i.ServerVersion || '', os: i.OperatingSystem || '', cpus: i.NCPU || 0, memory: i.MemTotal || 0, images: i.Images || 0, running: i.ContainersRunning || 0, root: i.DockerRootDir || '' },
    usage: df.out.split(/\r?\n/).filter(Boolean).map((l) => { try { const x = JSON.parse(l); return { type: x.Type, total: Number(x.TotalCount) || 0, active: Number(x.Active) || 0, size: x.Size, reclaimable: x.Reclaimable }; } catch { return null; } }).filter(Boolean),
    containers: list || [],
  };
}
const ID = /^[a-f0-9]{12,64}$/;
export function containerAction(id, action, onOutput = () => {}) {
  forgetUsage();
  if (!ID.test(String(id))) throw new NecoError('Contenedor no válido');
  const args = { start: ['start'], stop: ['stop'], restart: ['restart'], remove: ['rm', '-f'] }[action];
  if (!args) throw new NecoError(`Acción no válida: ${action}`);
  return streamDocker([...args, id], {}, onOutput);
}
/** Los contenedores en marcha, para elegir en cuál entrar: primero los del proyecto y los globales. */
export async function runningContainers(root) {
  if (!(await dockerState())) return { docker: false, containers: [] };
  const mine = root === GLOBAL ? '' : composeName(root), titles = new Map();
  for (const at of new Set([root, GLOBAL])) for (const n of myServices(at)) { try { for (const m of members(getService(at, n))) titles.set(`${composeName(at)}|${m}`, n); } catch { /* ya no está en el catálogo */ } }
  return { docker: true, containers: (await containers()).filter((c) => c.state === 'running').map(({ id, name, project, service, image, status }) => {
    const global = project === composeName(GLOBAL), own = !!mine && (project === mine || project?.startsWith(`${mine}-`));
    return { id, name, project, service, image, status, mine: global || own, scope: global ? 'global' : own ? 'project' : null, group: titles.get(`${project}|${service}`) || project || '' };
  }) };
}
/** La orden que abre una terminal dentro de un contenedor: bash si lo tiene y, si no, sh. */
export async function containerShell(id, { root = false } = {}) {
  if (!ID.test(String(id))) throw new NecoError('Contenedor no válido');
  const c = (await containers()).find((x) => x.id === id || x.id.startsWith(id) || id.startsWith(x.id));
  if (!c) throw new NecoError('Ese contenedor ya no existe');
  if (c.state !== 'running') throw new NecoError(`${c.name} está parado: arráncalo para entrar`);
  // Sin comillas dobles: así vale igual en PowerShell, bash y zsh.
  return { title: `${c.service || c.name} · contenedor`, command: `docker exec -it${root ? ' -u 0' : ''} ${c.name} sh -c 'command -v bash >/dev/null 2>&1 && exec bash || exec sh'` };
}
export async function containerLogs(id, tail = 300) {
  if (!ID.test(String(id))) throw new NecoError('Contenedor no válido');
  const r = await run(['logs', '--tail', String(Math.min(5000, Number(tail) || 300)), '--timestamps', id], { timeout: 20000 });
  return { log: [r.out, r.err].filter(Boolean).join('\n') };
}
/** Libera espacio sin tocar nada en uso: imágenes sin etiqueta, la caché de construcción o los contenedores parados. */
export function prune(what, onOutput = () => {}) {
  forgetUsage();
  const args = { images: ['image', 'prune', '-f'], build: ['builder', 'prune', '-f'], containers: ['container', 'prune', '-f'] }[what];
  if (!args) throw new NecoError('Qué limpiar: images, build o containers');
  return streamDocker(args, {}, onOutput);
}

/** Sección para AGENTS.md: qué servicios hay y cómo conectarse (sin contraseñas). */
export function agentsSection(root) {
  let list;
  try { list = projectServices(root).map((n) => getService(root, n)); } catch { return ''; }
  const own = (() => { try { return ownServices(root); } catch { return []; } })();
  if (!list.length && !own.length) return '';
  return `## Servicios de desarrollo\n\nArráncalos con \`neco service up\` o desde la página Servicios (Docker). Las contraseñas son secretos de Necodemicon: no las busques ni las escribas en el código; usa variables de entorno.\n\n${list.map((s) => `- **${s.name}**: ${s.description || s.image}${s.connection ? ` · \`${toEnvRef(s.connection)}\`` : ''}${s.url && !s.connection ? ` · ${s.url}` : ''}`).join('\n')}${own.length ? `${list.length ? '\n' : ''}${own.map((s) => `- **${s.name}** (propio): \`${s.file}\``).join('\n')}` : ''}\n`;
}
/** Los servicios comunes que faltan por instalar en este ordenador (para el aviso del menú). */
export async function pendingServices(root) {
  if (!projectServices(root).length || !(await dockerState())) return [];
  const { list: _, skip } = readMine(root), have = new Set((await containers() || []).filter((c) => c.project === composeName(root)).map((c) => c.service));
  return projectServices(root).filter((n) => { if (skip.includes(n)) return false; try { return !members(getService(root, n)).some((m) => have.has(m)); } catch { return false; } });
}
