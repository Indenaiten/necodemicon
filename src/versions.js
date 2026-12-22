// Las versiones de una nota o de un sitio, para verlas y volver a una.
//
// Lo del equipo las tiene en el git de su carpeta (notebook/, pocket/). Lo privado no va a ningún repositorio: sus
// versiones son copias al lado, con las mismas carpetas que los ficheros:
//
//   .necodemicon/private/notebook/Ideas/Plan.md
//   .necodemicon/private/history/notebook/Ideas/Plan.md/20261222T101500123Z-edita.md
//
// No hay un remoto al que subirlas, no las ve la IA (como el resto de private/) y se borran con lo que versionan.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NecoError, exists, isInside } from './util.js';
import { privateDir } from './manifest.js';

/* ---------- lo privado: copias ---------- */
const WHAT = { antes: 'Como estaba', crea: 'Creada', edita: 'Editada', vuelve: 'Vuelta a una versión anterior' };
const NAME = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\d{3})Z-([a-z]+)\.md$/;
const KEEP = 60, WAIT = 8000;
// Lo que cambia solo, sin que nadie edite nada: no hace una versión.
const NOISE = { notebook: /^updated:.*\n/gm, pocket: /^visit(ed|s):.*\n/gm };
const pending = new Map();

function dirFor(root, file) {
  const base = privateDir(root, '.');
  if (!isInside(base, file)) throw new NecoError('Solo lo privado guarda aquí su historial');
  return path.join(base, 'history', path.relative(base, file));
}
/** Los nombres de sus versiones, de la más nueva a la más vieja. */
const names = (dir) => (exists(dir) ? fs.readdirSync(dir).filter((f) => NAME.test(f)).sort().reverse() : []);
const stamp = (t) => new Date(t).toISOString().replace(/[-:.]/g, '');
const dateOf = (name) => { const [, y, mo, d, h, mi, s, ms] = NAME.exec(name); return `${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}Z`; };
const gist = (root, file, text) => { const noise = NOISE[path.relative(privateDir(root, '.'), file).split(path.sep)[0]]; return noise ? text.replace(/^---\n[\s\S]*?\n---/, (m) => m.replace(noise, '')) : text; };

/** Guarda el fichero como está, si ha cambiado algo desde la última versión. */
function keep(root, file, what, when = Date.now()) {
  if (!exists(file)) return;
  const dir = dirFor(root, file), list = names(dir), text = fs.readFileSync(file, 'utf8');
  if (list.length && gist(root, file, fs.readFileSync(path.join(dir, list[0]), 'utf8')) === gist(root, file, text)) return;
  const last = list.length ? Date.parse(dateOf(list[0])) : 0;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${stamp(Math.max(when, last + 1))}-${what || (list.length ? 'edita' : 'crea')}.md`), text);
  // Las últimas, todas; de las más viejas, la última de cada día.
  const old = names(dir).slice(KEEP), days = new Set();
  for (const f of old) { const day = f.slice(0, 8); if (days.has(day)) fs.rmSync(path.join(dir, f)); else days.add(day); }
}

/** Antes de cambiar un fichero privado: guarda cómo estaba, por si se tocó desde fuera o aún no tenía historial. */
export function before(root, file) {
  if (pending.has(file) || !exists(file)) return;
  keep(root, file, names(dirFor(root, file)).length ? 'edita' : 'antes', Math.min(Date.now(), fs.statSync(file).mtimeMs));
}
/** Guarda ya una versión. */
export function now(root, file, what) {
  const cur = pending.get(file);
  if (cur) { clearTimeout(cur); pending.delete(file); }
  keep(root, file, what);
}
/** Guarda una versión unos segundos después del último cambio (y no una por tecla). */
export function soon(root, file) {
  clearTimeout(pending.get(file));
  const timer = setTimeout(() => { pending.delete(file); try { keep(root, file); } catch { /* se guardará con el próximo cambio */ } }, WAIT);
  timer.unref?.();
  pending.set(file, timer);
}
/** Las versiones de un fichero privado. */
export function list(root, file) {
  if (pending.has(file)) now(root, file); else before(root, file);
  return names(dirFor(root, file)).map((f) => ({ hash: f.slice(0, 19), date: dateOf(f), subject: WHAT[NAME.exec(f)[8]] || WHAT.edita }));
}
/** El texto de una versión. */
export function read(root, file, hash) {
  const dir = dirFor(root, file), f = /^\d{8}T\d{9}Z$/.test(String(hash)) && names(dir).find((x) => x.startsWith(`${hash}-`));
  if (!f) throw new NecoError('No se encuentra esa versión');
  return fs.readFileSync(path.join(dir, f), 'utf8');
}
/** Un fichero o una carpeta privados han cambiado de sitio: su historial va con ellos, y si pasan al equipo se borra. */
export function move(root, from, to) {
  const src = dirFor(root, from);
  if (!exists(src)) return;
  if (!isInside(privateDir(root, '.'), to)) { fs.rmSync(src, { recursive: true, force: true }); return; }
  const dest = dirFor(root, to), tmp = `${src}.${process.pid}.tmp`; // dos pasos: en Windows cambiar solo mayúsculas no renombra
  fs.renameSync(src, tmp);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (exists(dest)) { fs.cpSync(tmp, dest, { recursive: true }); fs.rmSync(tmp, { recursive: true, force: true }); } else fs.renameSync(tmp, dest);
}
/** Borra el historial de un fichero o de una carpeta. */
export const drop = (root, file) => fs.rmSync(dirFor(root, file), { recursive: true, force: true });

/* ---------- lo del equipo: git ---------- */
const HASH = /^[0-9a-f]{7,40}$/;
const git = (dir, args, input) => spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: dir, ...(input ? { input: Buffer.from(input) } : { encoding: 'utf8' }), maxBuffer: 64 * 1024 * 1024 });

/** Las versiones de un fichero en el git de su carpeta, siguiéndolo aunque cambie de nombre. `path`: cómo se llamaba. */
export function gitList(dir, rel, limit = 40) {
  const r = git(dir, ['log', `-${limit}`, '--follow', '--name-only', '--format=%x00%H%x09%aI%x09%an%x09%ae%x09%s', '--', rel]);
  if (r.status !== 0) return [];
  return r.stdout.split('\0').filter((x) => x.trim()).map((x) => { const [head, ...files] = x.split('\n').filter(Boolean), [hash, date, author, email, ...s] = head.split('\t'); return { hash, date, author, email, subject: s.join('\t'), path: files[0] || rel }; });
}
/** El texto de cada una de esas versiones, en el mismo orden y con un solo proceso (null si ya no estaba). */
export function gitTexts(dir, versions) {
  if (!versions.length) return [];
  const buf = git(dir, ['cat-file', '--batch'], versions.map((v) => `${v.hash}:${v.path}\n`).join('')).stdout, out = [];
  for (let at = 0; out.length < versions.length && at < buf.length;) {
    const end = buf.indexOf(10, at), size = /^[0-9a-f]+ blob (\d+)$/.exec(buf.subarray(at, end).toString())?.[1];
    if (size === undefined) { out.push(null); at = end + 1; continue; }
    out.push(buf.subarray(end + 1, end + 1 + Number(size)).toString('utf8'));
    at = end + 2 + Number(size);
  }
  return out;
}
/** El texto de un fichero en una versión de su git. */
export function gitRead(dir, rel, hash) {
  if (!HASH.test(String(hash))) throw new NecoError('Versión no válida');
  const v = gitList(dir, rel, 1000).find((x) => x.hash.startsWith(hash)), text = v && gitTexts(dir, [v])[0];
  if (text == null) throw new NecoError('No se encuentra esa versión');
  return text;
}
