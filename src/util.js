import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import crypto from 'node:crypto';

const SHIMS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'shims');

export const KINDS = ['agents', 'skills', 'rules', 'hooks', 'prompts', 'mcps', 'tools', 'components'];
export const KIND_SINGULAR = { agents: 'agent', skills: 'skill', rules: 'rule', hooks: 'hook', prompts: 'prompt', mcps: 'mcp', tools: 'tool', components: 'component' };

export function sha1(buf) { return crypto.createHash('sha1').update(buf).digest('hex'); }

export function readText(p, fallback = null) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return fallback; }
}

export function writeText(p, content) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

// Interpretar YAML es lo más caro de leer una configuración, y las mismas fichas se leen en cada petición. Se recuerda
// por su texto (así nunca se queda viejo) y se entrega una copia, porque quien la recibe la puede cambiar.
const parsed = new Map();
export function parseYaml(text) {
  let hit = parsed.get(text);
  if (hit === undefined) {
    hit = YAML.parse(text) ?? null;
    if (text.length < 64 * 1024) { parsed.set(text, hit); if (parsed.size > 600) parsed.delete(parsed.keys().next().value); }
  }
  return hit && typeof hit === 'object' ? structuredClone(hit) : hit;
}
export function readYaml(p, fallback = null) {
  const txt = readText(p);
  if (txt == null) return fallback;
  try { return parseYaml(txt) ?? fallback; }
  catch (e) { e.file = p; throw e; } // el mensaje de error dirá qué archivo falla
}

export function writeYaml(p, data) {
  writeText(p, YAML.stringify(data, { lineWidth: 0 }));
}

export function exists(p) { return fs.existsSync(p); }

/** «1 fichero», «3 ficheros». */
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** ¿Está `p` dentro de `base`? En Windows path.relative entre dos unidades devuelve una ruta absoluta, no «..». */
export function isInside(base, p) {
  const rel = path.relative(base, p);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Dónde guarda mise las versiones que instala (ver runtimes.js) y sus accesos directos, si hay alguno. */
export const miseData = () => process.env.MISE_DATA_DIR || (process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'mise') : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'mise'));
export const runtimeShims = () => { const d = path.join(miseData(), 'shims'); return exists(d) ? d : null; };

/**
 * Entorno de lo que abre Necodemicon: `neco` es siempre esta instalación, aunque no esté en el PATH, y Node, Java,
 * Python… son los que pide la carpeta en la que se trabaja (y los del sistema si no pide ninguno).
 */
export function necoEnv(extra = {}) {
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH', runtimes = runtimeShims();
  return { ...process.env, ...(runtimes && { MISE_IDIOMATIC_VERSION_FILE_ENABLE_TOOLS: 'node,java,python,go,ruby,rust,php,bun,deno,zig,terraform,opentofu' }), ...extra, [key]: [SHIMS, runtimes, process.env[key]].filter(Boolean).join(path.delimiter) };
}

/**
 * Dónde está un comando en el PATH: todas las rutas, en orden. Mirando las carpetas y no con `where`/`which`, que son
 * otro programa (en Windows, 50 ms parado cada vez).
 */
export function whichAll(cmd, env = process.env) {
  const win = process.platform === 'win32';
  const key = win ? Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH' : 'PATH';
  const names = !win ? [cmd] : [...(path.extname(cmd) ? [cmd] : []), `${cmd}.exe`, `${cmd}.cmd`, `${cmd}.bat`, `${cmd}.com`];
  const out = [];
  for (const dir of new Set((env[key] || '').split(path.delimiter).map((d) => d.replace(/^"|"$/g, '').replace(/(?<=[^:\\/])[\\/]+$/, '')))) {
    if (!dir) continue;
    for (const name of names) {
      const f = path.join(dir, name);
      try {
        const st = fs.statSync(f, { throwIfNoEntry: false });
        if (!st?.isFile()) continue;
        if (!win) fs.accessSync(f, fs.constants.X_OK);
        out.push(f);
      } catch {
        // Los alias de la tienda de Windows (winget, python) existen, pero no se dejan mirar por dentro.
        if (win && fs.lstatSync(f, { throwIfNoEntry: false })) out.push(f);
      }
    }
  }
  return out;
}
export const which = (cmd) => whichAll(cmd)[0] || null;

export function isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

export function listDir(p) {
  try { return fs.readdirSync(p, { withFileTypes: true }); } catch { return []; }
}

export function walk(dir, base = dir) {
  const out = [];
  for (const e of listDir(dir)) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

export function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  fs.cpSync(src, dst, { recursive: true });
}

export function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }

/** Parse "---\nfrontmatter\n---\nbody" markdown. */
export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text || '');
  if (!m) return { data: {}, body: text || '' };
  let data = {};
  try { data = parseYaml(m[1]) || {}; } catch { data = {}; }
  return { data, body: m[2] };
}

export function withFrontmatter(data, body) {
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  if (!Object.keys(clean).length) return body;
  return `---\n${YAML.stringify(clean, { lineWidth: 0 }).trimEnd()}\n---\n\n${body.replace(/^\s+/, '')}`;
}

export function git(cwd, args, opts = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, ...opts });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), raw: r.stdout || '', err: (r.stderr || '').trim() };
}

/** Como `git`, sin parar al resto del servidor mientras tanto. */
export function gitAsync(cwd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024, ...opts }, (e, out, err) => resolve({ ok: !e, out: String(out || '').trim(), raw: String(out || ''), err: String(err || e?.message || '').trim() }));
  });
}

/** Crea un repositorio con la rama main (git < 2.28 no admite -b). */
export function gitInit(dir) {
  if (git(dir, ['init', '-q', '-b', 'main']).ok) return true;
  if (!git(dir, ['init', '-q']).ok) return false;
  git(dir, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  return true;
}

export function slug(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

export function today() { return new Date().toISOString().slice(0, 10); }

export function tomlString(s) {
  return JSON.stringify(String(s));
}

export function tomlMultiline(s) {
  // TOML literal multi-line string; fall back to basic if it contains '''
  if (!String(s).includes("'''")) return `'''\n${s}'''`;
  return JSON.stringify(String(s));
}

export function uniqBy(arr, key) {
  const seen = new Map();
  for (const x of arr) seen.set(key(x), x);
  return [...seen.values()];
}

export class NecoError extends Error {}

// Ficheros que nunca se leen ni se escriben: pueden llevar secretos o credenciales.
export const PROTECTED = [
  /(^|\/)\.necodemicon\/private(\/|$)/, /(^|\/)\.neco(\/|$)/,
  /(^|\/)\.env($|\.(?!example$|sample$|template$))/i, /(^|\/)\.envrc$/i, /\.(pem|key|p12|pfx|keystore|jks)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.|$)/i, /(^|\/)\.(npmrc|netrc|pypirc)$/i,
  /(^|\/)\.git(\/|$)/, /(^|\/)\.necodemicon\/(secrets|logs|cache)(\/|$)/i,
];
