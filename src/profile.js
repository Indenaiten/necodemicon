// Perfil del proyecto: lo que lo presenta a las personas y a la IA. Nombre y descripción (los del manifiesto), un
// lema, la web, el repositorio, la licencia, las tecnologías, enlaces, el equipo y una imagen.
// Vive en manifest/profile.yaml y la imagen en manifest/profile/avatar.<ext>: se comparte con el repositorio del manifiesto.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_WS, configDir, describe, readRaw, updateRaw } from './manifest.js';
import { NecoError, exists, git, readYaml, writeYaml } from './util.js';

const file = (root) => configDir(root, 'profile.yaml');
const imgDir = (root) => configDir(root, 'profile');
const IMAGES = { png: 'png', jpeg: 'jpg', jpg: 'jpg', webp: 'webp', gif: 'gif', 'svg+xml': 'svg' };
const MAX_IMAGE = 2 * 1024 * 1024;

const text = (v, max = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** Una dirección web o de correo; vacía si no hay. */
function link(v, what) {
  const s = text(v, 500);
  if (!s) return '';
  if (!/^(https?:\/\/[^\s]+|mailto:[^\s]+)$/i.test(s)) throw new NecoError(`${what}: «${s}» no es una dirección web (empieza por https://)`);
  return s;
}
/** La web de un remoto de git: git@github.com:org/r.git → https://github.com/org/r. */
export const webOf = (remote = '') => (/^(git@|ssh:\/\/|https?:\/\/)/.test(remote)
  ? remote.replace(/^ssh:\/\/git@/, 'https://').replace(/^git@([^:]+):/, 'https://$1/').replace(/^https?:\/\/[^@/]+@/, 'https://').replace(/\.git$/, '')
  : '');

/** Una imagen guardada como <dir>/<name>.<ext>: la del proyecto, la de un workspace… */
export function findImage(dir, name) {
  for (const ext of new Set(Object.values(IMAGES))) { const f = path.join(dir, `${name}.${ext}`); if (exists(f)) return f; }
  return null;
}
export const dropImage = (dir, name) => { for (let f = findImage(dir, name); f; f = findImage(dir, name)) fs.rmSync(f); };
/** Llega como data URL (data:image/png;base64,…) y sustituye a la anterior. */
export function saveImage(dir, name, dataUrl) {
  const m = /^data:image\/([a-z+]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl || ''));
  const ext = m && IMAGES[m[1]];
  if (!ext) throw new NecoError('La imagen tiene que ser PNG, JPG, WebP, GIF o SVG');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_IMAGE) throw new NecoError('La imagen pesa más de 2 MB: usa una más pequeña');
  dropImage(dir, name);
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${name}.${ext}`);
  fs.writeFileSync(f, buf);
  return f;
}
export const avatarFile = (root) => findImage(imgDir(root), 'avatar');

export function getProfile(root) {
  const p = readYaml(file(root), {}) || {};
  const m = readRaw(root, ROOT_WS);
  const img = avatarFile(root);
  const remote = git(root, ['config', '--get', 'remote.origin.url']).out;
  return {
    name: m.name, description: describe(m),
    tagline: p.tagline || '', website: p.website || '', repository: p.repository || webOf(remote) || '', license: p.license || '',
    stack: Array.isArray(p.stack) ? p.stack : [], links: Array.isArray(p.links) ? p.links : [], team: Array.isArray(p.team) ? p.team.filter((t) => !t.hidden) : [],
    avatar: img ? { file: path.basename(img), updated: Math.round(fs.statSync(img).mtimeMs) } : null,
    remote: remote || null,
  };
}

function member(t, i) {
  const name = text(t?.name, 80);
  if (!name) throw new NecoError(`La persona ${i + 1} del equipo necesita un nombre`);
  const github = text(t.github, 39).replace(/^@/, '');
  if (github && !/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(github)) throw new NecoError(`«${github}» no es un usuario de GitHub`);
  const email = text(t.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new NecoError(`«${email}» no es un correo`);
  // Los demás correos con los que hace commits: así no sale repetido.
  const emails = [...new Set((t.emails || []).map((e) => text(e, 120)).filter((e) => e && e !== email))].slice(0, 20);
  // Quien ha hecho commits pero no es del equipo se apunta como oculto, para que no vuelva a salir (ver team.js).
  return Object.fromEntries(Object.entries({ name, role: text(t.role, 80), github, email, emails, hidden: !!t.hidden }).filter(([, v]) => (Array.isArray(v) ? v.length : v)));
}

/** Guarda lo que llegue (los campos que no vengan se quedan como estaban). */
export function saveProfile(root, b = {}) {
  const cur = readYaml(file(root), {}) || {};
  if (b.name !== undefined || b.description !== undefined) {
    const name = b.name !== undefined ? text(b.name, 80) : undefined;
    if (name === '') throw new NecoError('El proyecto necesita un nombre');
    updateRaw(root, ROOT_WS, (m) => { if (name) m.name = name; if (b.description !== undefined) m.description = text(b.description, 400); });
  }
  const next = { ...cur };
  if (b.tagline !== undefined) next.tagline = text(b.tagline, 140);
  if (b.website !== undefined) next.website = link(b.website, 'Web');
  if (b.repository !== undefined) next.repository = link(b.repository, 'Repositorio');
  if (b.license !== undefined) next.license = text(b.license, 40);
  if (b.stack !== undefined) next.stack = [...new Set((Array.isArray(b.stack) ? b.stack : String(b.stack).split(',')).map((s) => text(s, 40)).filter(Boolean))].slice(0, 40);
  if (b.links !== undefined) next.links = (b.links || []).map((l) => ({ label: text(l.label, 60) || text(l.url, 60), url: link(l.url, 'Enlace') })).filter((l) => l.url).slice(0, 30);
  if (b.team !== undefined) next.team = (b.team || []).map(member).slice(0, 100);
  for (const k of Object.keys(next)) if (next[k] === '' || (Array.isArray(next[k]) && !next[k].length)) delete next[k];
  writeYaml(file(root), next);
  return getProfile(root);
}

export function setAvatar(root, dataUrl) { saveImage(imgDir(root), 'avatar', dataUrl); return getProfile(root).avatar; }
export const removeAvatar = (root) => dropImage(imgDir(root), 'avatar');
