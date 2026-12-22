// La persona que usa este ordenador: su perfil, su foto y su memoria personal, la que la IA tiene sobre ella y no sobre un
// proyecto (quién es, qué le gusta, cómo quiere que le hablen). Vive en ~/.necodemicon/me, fuera de cualquier repositorio:
// ni se comparte con el equipo ni sale por el MCP remoto. Las contraseñas están aparte y cifradas (vault.js).
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { homePath } from './home.js';
import { dropImage, findImage, saveImage } from './profile.js';
import { listWorkspaces } from './manifest.js';
import { allRepoDirs } from './repos.js';
import { NecoError, exists, git } from './util.js';

const dir = (...p) => homePath('me', ...p);
/** Avisa ('profile') cuando cambia mi perfil: el planner abierto enseña la foto nueva. */
export const changes = new EventEmitter().setMaxListeners(0);
const PRIVATE = { mode: 0o600 };
function read(file, fallback) { try { return JSON.parse(fs.readFileSync(dir(file), 'utf8')) ?? fallback; } catch { return fallback; } }
function write(file, data) {
  fs.mkdirSync(dir(), { recursive: true, mode: 0o700 });
  const tmp = dir(`${file}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), PRIVATE);
  fs.renameSync(tmp, dir(file));
}
const line = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const block = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);

/* ---------- perfil ---------- */
/** Lo que se puede contar de uno mismo. Los de `ai` se le dan a la IA. */
export const FIELDS = [
  { id: 'name', max: 80 }, { id: 'github', max: 39 }, { id: 'headline', max: 120, ai: 'A qué se dedica' },
  { id: 'about', max: 4000, long: true, ai: 'Quién es' }, { id: 'style', max: 4000, long: true, ai: 'Cómo quiere que le hables' },
  { id: 'persona', max: 4000, long: true, ai: 'Qué personalidad quiere que tengas' }, { id: 'likes', max: 4000, long: true, ai: 'Qué le gusta y qué no' },
];
const NOREPLY = /^(?:\d+\+)?([a-z\d][a-z\d-]*)@users\.noreply\.github\.com$/i;
let ghUser; // `gh` lo tiene guardado: no hace falta red
function githubUser(email) {
  const own = NOREPLY.exec(email)?.[1] || git(os.homedir(), ['config', '--global', 'github.user']).out.trim();
  if (own) return own;
  if (ghUser === undefined) { const r = spawnSync('gh', ['config', 'get', '-h', 'github.com', 'user'], { encoding: 'utf8', windowsHide: true, timeout: 5000 }); ghUser = r.status === 0 ? r.stdout.trim() : ''; }
  return ghUser;
}
export function getMe() {
  const p = read('profile.json', {}), g = (k) => git(os.homedir(), ['config', '--global', k]).out.trim();
  const identity = { name: g('user.name'), email: g('user.email') }, photo = findImage(dir(), 'photo');
  return { ...Object.fromEntries(FIELDS.map((f) => [f.id, p[f.id] || ''])), name: p.name || identity.name || os.userInfo().username, github: p.github || githubUser(identity.email) || '', git: identity,
    photo: photo ? Math.round(fs.statSync(photo).mtimeMs) : null };
}
export const photoFile = () => findImage(dir(), 'photo');
export function saveMe(patch = {}) {
  const p = read('profile.json', {});
  for (const f of FIELDS) if (patch[f.id] !== undefined) { const v = f.long ? block(patch[f.id], f.max) : line(patch[f.id], f.max); if (v) p[f.id] = v; else delete p[f.id]; }
  if (p.github) { p.github = p.github.replace(/^@/, ''); if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(p.github)) throw new NecoError(`«${p.github}» no es un usuario de GitHub`); }
  if (patch.photo === null) dropImage(dir(), 'photo'); else if (patch.photo) saveImage(dir(), 'photo', patch.photo);
  write('profile.json', p);
  changes.emit('profile');
  return getMe();
}
/** El nombre y el correo con los que git firma los commits en este ordenador. */
export function saveGitIdentity({ name, email } = {}) {
  const n = line(name, 80), e = line(email, 160);
  if (!n || !/^[^\s@]+@[^\s@]+$/.test(e)) throw new NecoError('Hacen falta un nombre y un correo');
  for (const [k, v] of [['user.name', n], ['user.email', e]]) if (!git(os.homedir(), ['config', '--global', k, v]).ok) throw new NecoError(`Git no ha podido guardar ${k}`);
  return getMe();
}

/* ---------- memoria personal ---------- */
export const KINDS = { persona: 'Quién es', gustos: 'Gustos', trato: 'Cómo tratarle', trabajo: 'Cómo trabaja', contexto: 'Contexto', otro: 'Otras cosas' };
const MAX_ITEMS = 1000;
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const load = () => { const m = read('memory.json', {}); return { items: Array.isArray(m.items) ? m.items : [], share: m.share !== false, learn: m.learn !== false }; };

/** { items, share, learn }: `share` deja que la IA la lea; `learn`, que apunte cosas por su cuenta. */
export function personalMemory() { const m = load(); return { ...m, items: m.items.slice().sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || String(b.at).localeCompare(String(a.at))), kinds: KINDS }; }
export function memorySettings(patch = {}) { const m = load(); for (const k of ['share', 'learn']) if (typeof patch[k] === 'boolean') m[k] = patch[k]; write('memory.json', m); return personalMemory(); }
export function remember({ text, kind, by = 'user', project = '' } = {}) {
  const t = block(text, 1000);
  if (!t) throw new NecoError('Escribe qué hay que recordar');
  const m = load(), k = KINDS[kind] ? kind : 'otro', hit = m.items.find((x) => fold(x.text) === fold(t));
  if (hit) { hit.kind = k === 'otro' ? hit.kind : k; hit.at = new Date().toISOString(); write('memory.json', m); return { ...hit, known: true }; }
  if (m.items.length >= MAX_ITEMS) throw new NecoError(`La memoria personal está llena (${MAX_ITEMS} apuntes): borra los que ya no valgan`);
  const it = { id: crypto.randomBytes(5).toString('hex'), text: t, kind: k, at: new Date().toISOString(), by: line(by, 40), ...(project ? { project: line(project, 80) } : {}) };
  m.items.push(it); write('memory.json', m);
  return it;
}
export function editMemory(id, patch = {}) {
  const m = load(), it = m.items.find((x) => x.id === id);
  if (!it) throw new NecoError('Ese apunte ya no está');
  if (patch.text !== undefined) { const t = block(patch.text, 1000); if (!t) throw new NecoError('Escribe qué hay que recordar'); it.text = t; }
  if (KINDS[patch.kind]) it.kind = patch.kind;
  if (typeof patch.pinned === 'boolean') { if (patch.pinned) it.pinned = true; else delete it.pinned; }
  it.at = new Date().toISOString();
  write('memory.json', m);
  return it;
}
export function forget(ids) {
  const m = load(), drop = new Set([].concat(ids)), left = m.items.filter((x) => !drop.has(x.id));
  if (left.length === m.items.length) throw new NecoError('Ese apunte ya no está');
  write('memory.json', { ...m, items: left });
  return { removed: m.items.length - left.length };
}
/** ¿Hay algo que contarle a la IA además del nombre? */
export function hasMemory() { const m = load(), p = read('profile.json', {}); return m.share && (m.items.length > 0 || FIELDS.some((f) => f.ai && p[f.id])); }
/** Lo que se le cuenta a la IA al empezar, en texto. Vacío si se ha desactivado. */
export function forAssistant() {
  const m = personalMemory(), me = getMe();
  if (!m.share) return '';
  const out = [`# La persona con la que trabajas`, '', `Se llama ${me.name}.`];
  for (const f of FIELDS) if (f.ai && me[f.id]) out.push('', `## ${f.ai}`, '', me[f.id]);
  for (const [k, title] of Object.entries(KINDS)) { const l = m.items.filter((x) => x.kind === k); if (l.length) out.push('', `## ${title}`, '', ...l.map((x) => `- [${x.id}] ${x.text.replace(/\n+/g, ' ')}`)); }
  return `${out.join('\n')}\n`;
}

/* ---------- lo que ha hecho ---------- */
/** Sus commits de las últimas semanas en unos proyectos: { days: {AAAA-MM-DD: n}, total, repos, recent }. */
export function contributions(roots, { weeks = 26, emails = [] } = {}) {
  const who = [...new Set([...emails, git(os.homedir(), ['config', '--global', 'user.email']).out.trim(), ...roots.map((r) => git(r, ['config', 'user.email']).out.trim())])].filter(Boolean);
  const days = {}, recent = [], seen = new Set(), repos = {};
  if (!who.length) return { days, total: 0, repos: [], recent };
  for (const root of roots) for (const d of new Set([root, ...(exists(root) ? allRepoDirs(root, listWorkspaces(root)) : [])].map((x) => path.resolve(x)))) {
    if (!exists(path.join(d, '.git'))) continue;
    const r = spawnSync('git', ['log', '--all', '--no-merges', '--fixed-strings', `--since=${weeks} weeks ago`, ...who.map((e) => `--author=<${e}>`), '--format=%H%x09%aI%x09%s'], { cwd: d, encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 32 << 20 });
    for (const l of (r.stdout || '').split('\n')) {
      const [hash, at, ...s] = l.split('\t');
      if (!at || seen.has(hash)) continue;
      seen.add(hash);
      const day = at.slice(0, 10), repo = path.basename(d);
      days[day] = (days[day] || 0) + 1; repos[repo] = (repos[repo] || 0) + 1;
      recent.push({ hash: hash.slice(0, 9), at, subject: s.join('\t').slice(0, 160), repo });
    }
  }
  recent.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { days, total: seen.size, repos: Object.entries(repos).map(([name, commits]) => ({ name, commits })).sort((a, b) => b.commits - a.commits), recent: recent.slice(0, 20) };
}

/* ---------- fotos de GitHub ---------- */
const missing = new Map(); // usuario → cuándo se vio que no hay foto (o que no hay red)
/** La foto pública de un usuario de GitHub, guardada una semana en ~/.necodemicon/cache/avatars. null si no se puede. */
export async function githubAvatar(user) {
  if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(String(user || ''))) return null;
  const name = user.toLowerCase(), base = homePath('cache', 'avatars'), have = findImage(base, name);
  if (have && Date.now() - fs.statSync(have).mtimeMs < 7 * 864e5) return have;
  if (Date.now() - (missing.get(name) || 0) < 10 * 60e3) return have;
  try {
    const r = await fetch(`https://github.com/${name}.png?size=160`, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'necodemicon' } });
    const type = (r.headers.get('content-type') || '').split(';')[0];
    if (!r.ok || !/^image\/(png|jpeg|gif|webp)$/.test(type)) throw new Error('sin foto');
    return saveImage(base, name, `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`);
  } catch { missing.set(name, Date.now()); return have; }
}
