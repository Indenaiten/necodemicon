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

/** Nombres y metadatos (nunca valores). El del proyecto tapa al global con el mismo nombre. */
export function listSecrets(root) {
  const out = new Map();
  for (const [scope, file] of [['global', storeFile(root, true)], ['project', root ? storeFile(root, false) : null]]) {
    if (!file) continue;
    for (const [name, s] of Object.entries(readStore(file))) out.set(name, { name, scope, updated: s.updated, description: s.description || '' });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function setSecret(root, name, value, { global = false, description } = {}) {
  if (!NAME_RE.test(name || '')) throw new NecoError(`Nombre de secreto inválido: «${name}» (letras, números y _)`);
  if (value == null || value === '') throw new NecoError('El valor está vacío');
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
  const file = storeFile(root, global);
  const data = readStore(file);
  if (!(name in data)) throw new NecoError(`No existe el secreto ${name}${global ? ' global' : ' en este proyecto'}`);
  delete data[name];
  writeStore(file, data);
}

/** Valores en claro, solo para inyectarlos en un proceso hijo. */
export function secretValues(root, names) {
  const vals = {};
  for (const [file] of [[storeFile(root, true)], [root ? storeFile(root, false) : null]]) {
    if (!file) continue;
    for (const [n, s] of Object.entries(readStore(file))) {
      if (names && !names.includes(n)) continue;
      try { vals[n] = decrypt(s.value); } catch { throw new NecoError(`No se pudo descifrar ${n} (¿cambió ~/.necodemicon/secrets/.key?)`); }
    }
  }
  return vals;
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
export function execWithSecrets(root, argv, { only, stdio = 'inherit' } = {}) {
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
    const child = spawn(win ? quoteWin(args) : args[0], win ? [] : args.slice(1), { stdio, env, shell: win, windowsHide: true });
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
