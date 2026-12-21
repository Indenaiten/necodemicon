// Servicios de desarrollo (bases de datos, colas, observabilidad…) con Docker Compose.
// Catálogo: services/<nombre>.yaml en cualquier marketplace o en .necodemicon/resources/services.
//
//   description, image, ports: ["5432:5432"], env: {CLAVE: valor}, volumes: ["data:/ruta"],
//   command, healthcheck (formato compose), connection: "postgres://…" (para el README/la IA),
//   secrets: [NOMBRE] (se piden con neco secrets set; en env se usan como {{secret:NOMBRE|defecto}})
//
// El manifiesto root guarda la lista (`services: [postgres, redis]`) y Necodemicon genera
// .necodemicon/services/compose.yaml. Las contraseñas no se escriben: compose las lee del
// entorno (${NOMBRE}) y `neco service up` las inyecta desde los secretos.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import YAML from 'yaml';
import { NecoError, exists, readYaml, writeText, slug } from './util.js';
import { BUILTIN_MARKETPLACE, marketplaceDir } from './resources.js';
import { loadManifest, readRaw, updateRaw, ROOT_WS } from './manifest.js';
import { placeholders, secretValues, PLACEHOLDER } from './secrets.js';

const DIR = '.necodemicon';
export const composeFile = (root) => path.join(root, DIR, 'services', 'compose.yaml');

function sources(root) {
  const m = loadManifest(root, ROOT_WS);
  const dirs = [path.join(root, DIR, 'resources')];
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
      if (data?.image) out.set(name, { name, ...data, origin: base === BUILTIN_MARKETPLACE ? 'builtin' : path.relative(root, base) || '.' });
    }
  }
  return [...out.values()];
}
export function getService(root, name) {
  const s = serviceCatalog(root).find((x) => x.name === name);
  if (!s) throw new NecoError(`No hay ningún servicio «${name}». Disponibles: ${serviceCatalog(root).map((x) => x.name).join(', ')}`);
  return s;
}

export function projectServices(root) { return [].concat(readRaw(root, ROOT_WS).services || []).map(String); }

export function addServices(root, names) {
  for (const n of names) getService(root, n);
  updateRaw(root, ROOT_WS, (m) => { m.services = [...new Set([...(m.services || []), ...names])]; });
  return writeCompose(root);
}
export function removeService(root, name) {
  updateRaw(root, ROOT_WS, (m) => { m.services = (m.services || []).filter((x) => x !== name); });
  return writeCompose(root);
}

/** {{secret:X|def}} → ${X:-def}: compose lo resuelve del entorno que pone `neco service up`. */
const toEnvRef = (v) => String(v).replace(PLACEHOLDER, (_, n, def) => (def !== undefined ? `\${${n}:-${def}}` : `\${${n}}`));

export function composeName(root) { return `neco-${slug(readRaw(root, ROOT_WS).name || path.basename(root))}`; }

export function writeCompose(root) {
  const list = projectServices(root).map((n) => getService(root, n));
  const doc = { name: composeName(root), services: {}, volumes: {} };
  for (const s of list) {
    const svc = { image: s.image, restart: 'unless-stopped' };
    if (s.command) svc.command = s.command;
    if (s.ports?.length) svc.ports = s.ports.map((p) => (String(p).includes('127.0.0.1') ? String(p) : `127.0.0.1:${p}`));
    if (s.env) svc.environment = Object.fromEntries(Object.entries(s.env).map(([k, v]) => [k, toEnvRef(v)]));
    if (s.volumes?.length) {
      svc.volumes = s.volumes.map((v) => {
        const [src, ...rest] = String(v).split(':');
        if (/^[\w-]+$/.test(src)) { const vol = `${s.name}-${src}`; doc.volumes[vol] = {}; return [vol, ...rest].join(':'); }
        return v;
      });
    }
    if (s.healthcheck) svc.healthcheck = s.healthcheck;
    doc.services[s.name] = svc;
  }
  if (!Object.keys(doc.volumes).length) delete doc.volumes;
  const file = composeFile(root);
  writeText(file, `# Generado por Necodemicon (neco service). No contiene secretos: se leen del entorno.\n${YAML.stringify(doc)}`);
  return { file, services: list.map((s) => s.name) };
}

export function servicesSecrets(root) {
  return [...new Set(projectServices(root).flatMap((n) => { const s = getService(root, n); return [...(s.secrets || []), ...placeholders(s.env || {})]; }))];
}

export function dockerAvailable() {
  const r = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8', windowsHide: true });
  return r.status === 0;
}

/** Ejecuta docker compose con los secretos de los servicios en el entorno. */
export function compose(root, args, { stdio = 'inherit' } = {}) {
  if (!dockerAvailable()) throw new NecoError('Docker (con compose) no está disponible. Instala Docker Desktop o Docker Engine.');
  if (!exists(composeFile(root))) writeCompose(root);
  const names = servicesSecrets(root);
  const vals = names.length ? secretValues(root, names) : {};
  const r = spawnSync('docker', ['compose', '-f', composeFile(root), ...args], { cwd: root, stdio, encoding: 'utf8', env: { ...process.env, ...vals }, windowsHide: true });
  return { ok: r.status === 0, code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

/** Como compose(), pero sin bloquear y emitiendo cada línea (descargar una imagen puede tardar minutos). */
export function composeStream(root, args, onOutput = () => {}) {
  if (!exists(composeFile(root))) writeCompose(root);
  const names = servicesSecrets(root);
  const vals = names.length ? secretValues(root, names) : {};
  return new Promise((resolve) => {
    const child = spawn('docker', ['compose', '--ansi', 'never', '--progress', 'plain', '-f', composeFile(root), ...args], { cwd: root, env: { ...process.env, ...vals }, windowsHide: true });
    for (const s of ['stdout', 'stderr']) child[s].on('data', (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => onOutput(s, l)));
    child.on('error', (e) => { onOutput('stderr', e.code === 'ENOENT' ? 'Docker no está instalado o no está en el PATH.' : e.message); resolve({ ok: false, code: 127 }); });
    child.on('close', (code) => resolve({ ok: code === 0, code }));
  });
}

/** Estado de cada servicio del proyecto (docker compose ps). */
export function servicesStatus(root) {
  const names = projectServices(root);
  const state = {};
  if (names.length && exists(composeFile(root)) && dockerAvailable()) {
    const r = spawnSync('docker', ['compose', '-f', composeFile(root), 'ps', '--all', '--format', 'json'], { cwd: root, encoding: 'utf8', windowsHide: true });
    for (const line of (r.stdout || '').split(/\r?\n/).filter(Boolean)) {
      try { for (const c of [].concat(JSON.parse(line))) state[c.Service] = { state: c.State, health: c.Health || '', status: c.Status }; } catch { /* formato distinto */ }
    }
  }
  return names.map((n) => {
    let s = {};
    try { s = getService(root, n); } catch { return { name: n, missing: true }; }
    return { name: n, description: s.description || '', image: s.image, ports: s.ports || [], connection: s.connection || '', secrets: [...new Set([...(s.secrets || []), ...placeholders(s.env || {})])], ...(state[n] || { state: 'stopped' }) };
  });
}

/** Sección para AGENTS.md: qué servicios hay y cómo conectarse (sin contraseñas). */
export function agentsSection(root) {
  let list;
  try { list = projectServices(root).map((n) => getService(root, n)); } catch { return ''; }
  if (!list.length) return '';
  return `## Servicios de desarrollo\n\nArráncalos con \`neco service up\` (Docker). Las contraseñas son secretos de Necodemicon: no las busques ni las escribas en el código; usa variables de entorno.\n\n${list.map((s) => `- **${s.name}**: ${s.description || s.image}${s.connection ? ` · \`${toEnvRef(s.connection)}\`` : ''}`).join('\n')}\n`;
}
