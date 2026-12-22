// Secretos: viven cifrados fuera del repositorio (~/.necodemicon/secrets) y solo se entregan al
// proceso que los necesita (un MCP, un servicio, un comando) a través de `neco secrets exec`.
// La IA ve el nombre del secreto ({{secret:NOMBRE}}), nunca el valor.
//
// Ámbitos: el del proyecto (por defecto) y el global (--global), compartido entre proyectos.
// Cifrado AES-256-GCM con una clave local (~/.necodemicon/secrets/.key, 0600). Protege frente a
// commits accidentales y a que la IA lea el valor en un fichero del proyecto; no frente a un
// proceso con tu usuario que lea la clave a propósito.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { NecoError, exists, readText } from './util.js';
import { homePath } from './home.js';
import { BACKENDS, agePublicKey, backendConfig, backendOf, ensureAgeKey, setBackendConfig, sopsRecipients as recipientsOf } from './secret-backends.js';

const DIR = () => homePath('secrets');
export const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const PLACEHOLDER = /\{\{\s*secret:([A-Za-z_][A-Za-z0-9_]*)(?:\|([^}]*))?\s*\}\}/g;

function key() {
  const f = path.join(DIR(), '.key');
  if (!exists(f)) {
    fs.mkdirSync(DIR(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(f, crypto.randomBytes(32), { mode: 0o600 });
  }
  const k = fs.readFileSync(f);
  if (k.length !== 32) throw new NecoError(`Clave de secretos dañada: ${f}`);
  return k;
}

/** Identificador estable del proyecto (por su ruta): los secretos no dependen de nada versionado. */
export function projectKey(root) {
  return crypto.createHash('sha1').update(path.resolve(root).toLowerCase()).digest('hex').slice(0, 16);
}
function storeFile(root, global) { return path.join(DIR(), global || !root ? 'global.json' : `${projectKey(root)}.json`); }

function readStore(file) {
  try { return JSON.parse(readText(file, '{}')) || {}; } catch { throw new NecoError(`No se puede leer ${file}`); }
}
function writeStore(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(String(value), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
function decrypt(blob) {
  const [iv, tag, enc] = String(blob).split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

/** El almacén del proyecto si no es el de Necodemicon (SOPS, pass, Infisical, OpenBao); si no, null. */
const external = (root) => { if (!root) return null; const o = backendOf(root); return o.cfg.backend === 'necodemicon' ? null : o; };

// Los nombres de un almacén que hay que ir a preguntar (un programa o un servidor) se recuerdan un minuto: páginas
// como Servicios los consultan cada pocos segundos. Los valores no se guardan nunca.
const NAMES_TTL = 60e3;
const namesSeen = new Map();
const namesKey = (root, cfg) => `${path.resolve(root)}|${JSON.stringify(cfg)}`;
const forgetNames = (root) => { for (const k of namesSeen.keys()) if (k.startsWith(`${path.resolve(root)}|`)) namesSeen.delete(k); };
function externalNames(root, ext, strict) {
  if (!ext.b.slow) return ext.b.list(root, ext.cfg);
  const k = namesKey(root, ext.cfg), hit = namesSeen.get(k);
  if (hit && !strict && Date.now() - hit.at < NAMES_TTL) return hit.list;
  let list = [];
  try { list = ext.b.list(root, ext.cfg); } finally { namesSeen.set(k, { at: Date.now(), list }); }
  return list;
}
/** Para el servidor: pregunta los nombres con `ask` (en otro hilo) si toca, y así listSecrets no espera a nadie. */
export async function warmNames(root, ask) {
  const ext = external(root);
  if (!ext?.b.slow) return;
  const k = namesKey(root, ext.cfg), hit = namesSeen.get(k);
  if (hit && Date.now() - hit.at < NAMES_TTL) return;
  const list = await ask().catch(() => []);
  namesSeen.set(k, { at: Date.now(), list: list.filter((s) => s.backend) });
}

/** Nombres y metadatos (nunca valores). El del proyecto tapa al global con el mismo nombre. */
export function listSecrets(root, { strict = false } = {}) {
  const out = new Map();
  const ext = external(root);
  for (const [scope, file] of [['global', storeFile(root, true)], ['project', root && !ext ? storeFile(root, false) : null]]) {
    if (!file) continue;
    for (const [name, s] of Object.entries(readStore(file))) out.set(name, { name, scope, updated: s.updated, description: s.description || '' });
  }
  if (ext) {
    try { for (const s of externalNames(root, ext, strict)) out.set(s.name, { name: s.name, scope: 'project', updated: s.updated || null, description: '', backend: ext.cfg.backend }); }
    catch (e) { if (strict) throw e; }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function setSecret(root, name, value, { global = false, description } = {}) {
  if (!NAME_RE.test(name || '')) throw new NecoError(`Nombre de secreto inválido: «${name}» (letras, números y _)`);
  if (value == null || value === '') throw new NecoError('El valor está vacío');
  const ext = !global && external(root);
  if (ext) { ext.b.set(root, ext.cfg, name, value); forgetNames(root); return { name, scope: 'project', backend: ext.cfg.backend }; }
  const file = storeFile(root, global);
  const data = readStore(file);
  data[name] = { value: encrypt(value), updated: new Date().toISOString(), ...(description ?? data[name]?.description ? { description: description ?? data[name].description } : {}) };
  writeStore(file, data);
  return { name, scope: global || !root ? 'global' : 'project' };
}

/** El proyecto ha cambiado de carpeta: sus secretos se siguen encontrando. */
export function moveSecrets(from, to) {
  const a = storeFile(from, false), b = storeFile(to, false);
  if (a !== b && exists(a) && !exists(b)) fs.renameSync(a, b);
}

export function removeSecret(root, name, { global = false } = {}) {
  const ext = !global && external(root);
  if (ext) { ext.b.remove(root, ext.cfg, name); forgetNames(root); return; }
  const file = storeFile(root, global);
  const data = readStore(file);
  if (!(name in data)) throw new NecoError(`No existe el secreto ${name}${global ? ' global' : ' en este proyecto'}`);
  delete data[name];
  writeStore(file, data);
}

/** Valores en claro, solo para inyectarlos en un proceso hijo. */
export function secretValues(root, names) {
  const vals = {};
  const ext = external(root);
  for (const [file] of [[storeFile(root, true)], [root && !ext ? storeFile(root, false) : null]]) {
    if (!file) continue;
    for (const [n, s] of Object.entries(readStore(file))) {
      if (names && !names.includes(n)) continue;
      try { vals[n] = decrypt(s.value); } catch { throw new NecoError(`No se pudo descifrar ${n} (¿cambió ~/.necodemicon/secrets/.key?)`); }
    }
  }
  if (ext && (!names || names.length)) for (const [n, v] of Object.entries(ext.b.values(root, ext.cfg, names))) if (!names || names.includes(n)) vals[n] = v;
  return vals;
}

/**
 * Todos los valores, para taparlos en lo que se le enseña a una IA. Si el almacén del proyecto no responde, se siguen
 * tapando al menos los de este equipo.
 */
export function valuesToMask(root) {
  let vals = {};
  try { vals = secretValues(root); } catch { try { vals = secretValues(null); } catch { /* sin almacén */ } }
  return Object.values(vals).filter((v) => typeof v === 'string' && v.length >= 4);
}

/* ---------- dónde se guardan los del proyecto ---------- */
export { BACKENDS, backendConfig, ensureAgeKey };
/** El almacén elegido, si está listo y por qué no. */
export function backendStatus(root) {
  const cfg = backendConfig(root), b = BACKENDS[cfg.backend] || BACKENDS.necodemicon;
  const check = b.check ? b.check(root, cfg) : { ok: true, message: 'Listo' };
  return { ...cfg, name: b.name, ...check, ...(cfg.backend === 'sops' ? { publicKey: agePublicKey(), recipients: recipientsOf(root, cfg) } : {}) };
}
/**
 * Cambia el almacén del proyecto. Con `migrate`, los secretos del proyecto pasan del almacén anterior al nuevo
 * (se leen y se escriben de proceso a proceso: nunca salen de este equipo ni se enseñan).
 */
export function switchBackend(root, cfg, { migrate = false } = {}) {
  const before = backendConfig(root);
  const old = migrate ? Object.fromEntries(listSecrets(root, { strict: true }).filter((s) => s.scope === 'project').map((s) => [s.name, true])) : {};
  const oldVals = migrate && Object.keys(old).length ? secretValues(root, Object.keys(old)) : {};
  const next = BACKENDS[cfg.backend];
  if (!next) throw new NecoError(`No conozco el almacén «${cfg.backend}»`);
  for (const f of next.fields || []) if (f.required && !String(cfg[f.name] || '').trim()) throw new NecoError(`Falta «${f.label}»`);
  if (next.setup) next.setup(root, { ...cfg });
  const saved = setBackendConfig(root, cfg);
  let moved = 0;
  try {
    for (const [n, v] of Object.entries(oldVals)) { setSecret(root, n, v); moved++; }
  } catch (e) { setBackendConfig(root, before); throw new NecoError(`No se ha cambiado: ${e.message}`); }
  // Lo del almacén de Necodemicon se borra una vez copiado (si no, habría dos versiones de cada uno).
  if (migrate && before.backend === 'necodemicon' && moved) { const f = storeFile(root, false); if (exists(f)) fs.rmSync(f); }
  return { ...saved, moved };
}
export function sopsRecipients(root, change) {
  const cfg = backendConfig(root);
  if (cfg.backend !== 'sops') throw new NecoError('El proyecto no usa SOPS');
  return BACKENDS.sops.recipients(root, cfg, change);
}

/** Sustituye {{secret:NOMBRE}} (o {{secret:NOMBRE|por defecto}}) en un texto. */
export function fillSecrets(text, vals, missing = new Set()) {
  return String(text).replace(PLACEHOLDER, (_, n, def) => {
    if (n in vals) return vals[n];
    if (def !== undefined) return def;
    missing.add(n);
    return '';
  });
}
export function placeholders(value) {
  const names = new Set();
  const walk = (v) => {
    if (typeof v === 'string') for (const m of v.matchAll(PLACEHOLDER)) names.add(m[1]);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(value);
  return [...names];
}

/**
 * Ejecuta un comando con los secretos como variables de entorno (todas o --only) y con los
 * {{secret:X}} de sus argumentos sustituidos. Lo usan los MCP y los servicios generados.
 */
/** `shell: true`: argv es un único comando de shell (un script de Scripts, por ejemplo); `cwd`: dónde se lanza. */
export function execWithSecrets(root, argv, { only, stdio = 'inherit', cwd, shell = false } = {}) {
  if (!argv.length) throw new NecoError('Uso: neco secrets exec [--only A,B] -- <comando> [args…]');
  const wanted = only ? [...new Set([...only, ...placeholders(argv)])] : undefined;
  const vals = secretValues(root, wanted);
  const missing = new Set();
  const args = argv.map((a) => fillSecrets(a, vals, missing));
  if (only) for (const n of only) if (!(n in vals)) missing.add(n);
  const env = { ...process.env, ...vals };
  for (const [k, v] of Object.entries(process.env)) if (typeof v === 'string' && /\{\{\s*secret:/.test(v)) env[k] = fillSecrets(v, vals, missing);
  if (missing.size) process.stderr.write(`neco: faltan secretos: ${[...missing].join(', ')} (neco secrets set <NOMBRE>)\n`);
  return new Promise((resolve) => {
    // shell en Windows para que npx/uvx (.cmd) se encuentren; los argumentos ya van separados.
    const win = process.platform === 'win32';
    const child = shell ? spawn(args.join(' '), [], { stdio, env, cwd, shell: true, windowsHide: true })
      : spawn(win ? quoteWin(args) : args[0], win ? [] : args.slice(1), { stdio, env, cwd, shell: win, windowsHide: true });
    child.on('error', (e) => { process.stderr.write(`neco: ${e.message}\n`); resolve(127); });
    child.on('exit', (code) => resolve(code ?? 1));
  });
}
function quoteWin(args) { return args.map((a) => (/^[\w@%+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`)).join(' '); }

/* ---------- escáner: que ningún secreto llegue a un commit ---------- */

const PATTERNS = [
  ['Clave privada', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Token de GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['Token de GitLab', /\bglpat-[A-Za-z0-9_-]{20,}\b/],
  ['Clave de Anthropic', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['Clave de OpenAI', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['Clave de Google', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Token de Slack', /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
  ['Clave de Stripe', /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['URL con contraseña', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]{6,}@[^\s]+/i],
];
const ENV_FILE = /(^|[\\/])\.env(\.(?!example$|sample$|template$|dist$)[^\\/]+)?$/;

/** Busca secretos en textos: patrones conocidos y los valores exactos guardados en Necodemicon. */
export function scanText(text, file, known = {}) {
  const hits = [];
  const lines = String(text).split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const [label, re] of PATTERNS) if (re.test(line) && !/\{\{\s*secret:/.test(line)) hits.push({ file, line: i + 1, kind: label });
    for (const [name, v] of Object.entries(known)) if (v && v.length >= 6 && line.includes(v)) hits.push({ file, line: i + 1, kind: `Valor del secreto ${name}` });
  });
  return hits;
}

/** Escanea los ficheros preparados para commit (--staged) o los que se indiquen. */
export function scan(root, cwd, { staged = false, files = [] } = {}) {
  let known = {};
  try { known = secretValues(root); } catch { /* sin clave: solo patrones */ }
  const hits = [];
  let list = files;
  if (staged) {
    const r = spawnSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], { cwd, encoding: 'utf8' });
    if (r.status !== 0) throw new NecoError(`git: ${r.stderr.trim()}`);
    list = r.stdout.split('\0').filter(Boolean);
  }
  for (const f of list) {
    if (ENV_FILE.test(f)) { if (staged || exists(path.resolve(cwd, f))) hits.push({ file: f, line: 0, kind: 'Fichero .env (usa neco secrets)' }); continue; }
    let text;
    if (staged) {
      const r = spawnSync('git', ['show', `:${f}`], { cwd, encoding: 'buffer', maxBuffer: 20e6 });
      if (r.status !== 0) continue;
      if (r.stdout.includes(0)) continue; // binario
      text = r.stdout.toString('utf8');
    } else {
      const p = path.resolve(cwd, f);
      if (!exists(p) || fs.statSync(p).size > 5e6) continue;
      const buf = fs.readFileSync(p);
      if (buf.includes(0)) continue;
      text = buf.toString('utf8');
    }
    hits.push(...scanText(text, f, known));
  }
  return hits;
}

const HOOK_MARK = '# neco-secrets-scan';
/** Instala (o añade a) .git/hooks/pre-commit la comprobación de secretos. */
export function installGitHook(repoDir) {
  const r = spawnSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: repoDir, encoding: 'utf8' });
  if (r.status !== 0) throw new NecoError(`${repoDir} no es un repositorio git`);
  const hooksDir = path.resolve(repoDir, r.stdout.trim());
  const file = path.join(hooksDir, 'pre-commit');
  const cur = readText(file, '');
  if (cur.includes(HOOK_MARK)) return { file, changed: false };
  const block = `${HOOK_MARK}\nif command -v neco >/dev/null 2>&1; then neco secrets scan --staged || exit 1; fi\n`;
  fs.mkdirSync(hooksDir, { recursive: true });
  fs.writeFileSync(file, cur ? cur.replace(/\s*$/, '\n\n') + block : `#!/bin/sh\n${block}`, { mode: 0o755 });
  return { file, changed: true };
}

export const GITIGNORE_LINES = ['.env', '.env.*', '!.env.example', '!.env.sample', '!.env.template'];

/** ¿Tiene el repositorio el pre-commit de secretos de Necodemicon? (null si no es un repo git) */
export function hasGitHook(repoDir) {
  const r = spawnSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: repoDir, encoding: 'utf8' });
  if (r.status !== 0) return null;
  return readText(path.join(path.resolve(repoDir, r.stdout.trim()), 'pre-commit'), '').includes(HOOK_MARK);
}
