// Pocket: la biblioteca de sitios web del proyecto (referencias, inspiración, documentación externa, herramientas…).
// Vive en pocket/ en la raíz, con su propio git (el del proyecto no la incluye). Cada sitio es un Markdown con su
// ficha en el frontmatter y las notas en el cuerpo; las carpetas son carpetas de verdad:
//
//   pocket/diseño/dribbble.md
//   ---
//   url: https://dribbble.com
//   title: Dribbble
//   status: reference          # pending (por ver) · exploring · seen · reference
//   tags: [inspiración, ui]
//   rating: 4.5                # de 0 a 5, en medias estrellas
//   favorite: true
//   added: 2026-12-22T10:00:00.000Z
//   visited: 2026-12-22T11:00:00.000Z
//   visits: 3
//   trashed: …                 # en la papelera desde entonces
//   ---
//   Lo que me gustó y por qué volvería.
//
// Las imágenes de vista previa y los iconos se descargan solo cuando se ven y se guardan en .necodemicon/cache/pocket/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import YAML from 'yaml';
import { NecoError, exists, isInside, parseFrontmatter, readText, slug, writeText } from './util.js';
import { commit, hasRepo, initRepo } from './memory/git.js';

export const POCKET_DIR = 'pocket';
export const STATUSES = { pending: 'Por ver', exploring: 'Explorando', seen: 'Visto', reference: 'De referencia' };
const MAX_TAGS = 30;
const dirOf = (root) => path.join(root, POCKET_DIR);
const cacheDir = (root) => path.join(root, '.necodemicon', 'cache', 'pocket');
const posix = (p) => p.split(path.sep).join('/');
/** Nombre de fichero corto y legible para un sitio: «Tailwind CSS - Rapidly…» → tailwind-css-rapidly-build-modern. */
const fileBase = (title, url) => slug(String(title || '').split(/\s[-–—|·:]\s/)[0]).replace(/-{2,}/g, '-').slice(0, 50).replace(/^[-.]+|[-.]+$/g, '') || slug(host(url)).replace(/\./g, '-') || 'sitio';

const README = `# Pocket

Los sitios web guardados del proyecto. Cada uno es un Markdown con su ficha (url, title, status, tags, rating,
favorite…) en el frontmatter y las notas en el cuerpo. Las carpetas agrupan sitios. Se gestiona desde la página Pocket
del dashboard de Necodemicon, con \`neco pocket\` o con el MCP de Necodemicon.
`;

/** Crea pocket/ con su git la primera vez. */
export function ensurePocket(root) {
  const dir = dirOf(root);
  const fresh = !exists(dir);
  fs.mkdirSync(dir, { recursive: true });
  if (!exists(path.join(dir, 'README.md'))) writeText(path.join(dir, 'README.md'), README);
  if (!hasRepo(dir) && initRepo(dir, 'Pocket creado') && exists(path.join(root, '.git'))) {
    // El git del proyecto no la incluye: tiene el suyo.
    const gi = path.join(root, '.gitignore'), cur = readText(gi, '') || '', line = `/${POCKET_DIR}/`;
    if (!cur.split(/\r?\n/).includes(line)) writeText(gi, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}# pocket del proyecto, con su propio git\n${line}\n`);
  }
  return { dir, fresh };
}

/* ---------- carpetas ---------- */
function cleanFolder(name) {
  const parts = String(name || '').split(/[\\/]+/).map((p) => p.normalize('NFC').replace(/[:*?"<>|\x00-\x1f]+/g, '').trim().replace(/^\.+/, '')).filter(Boolean);
  if (parts.length > 3) throw new NecoError('Las carpetas pueden tener como mucho tres niveles');
  return parts.map((p) => p.slice(0, 60)).join('/');
}
function folderPath(root, folder) {
  const abs = path.join(dirOf(root), cleanFolder(folder));
  if (abs !== dirOf(root) && !isInside(dirOf(root), abs)) throw new NecoError('Esa carpeta está fuera de pocket/');
  return abs;
}
function listFolders(root) {
  const out = [];
  const walk = (dir, rel, depth) => {
    if (depth > 3 || !exists(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      out.push(r); walk(path.join(dir, e.name), r, depth + 1);
    }
  };
  walk(dirOf(root), '', 1);
  return out.sort((a, b) => a.localeCompare(b, 'es'));
}

/* ---------- sitios ---------- */
const host = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return ''; } };
function fileOf(root, id) {
  const abs = path.join(dirOf(root), `${String(id || '')}.md`);
  if (!isInside(dirOf(root), abs) || !exists(abs)) throw new NecoError('Ese sitio no existe');
  return abs;
}
function readSite(root, abs) {
  const { data: d, body } = parseFrontmatter(fs.readFileSync(abs, 'utf8'));
  const id = posix(path.relative(dirOf(root), abs)).replace(/\.md$/, '');
  const folder = id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '';
  const url = String(d.url || '');
  return {
    id, folder, url, host: host(url), title: String(d.title || host(url) || id), description: body.trim(),
    status: STATUSES[d.status] ? d.status : 'pending', tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
    rating: Number(d.rating) || 0, favorite: !!d.favorite, added: d.added || null, visited: d.visited || null, visits: Number(d.visits) || 0,
    trashed: d.trashed || null, image: d.image || null, icon: d.icon || null,
  };
}
function writeSite(abs, s) {
  const data = Object.fromEntries(Object.entries({
    url: s.url, title: s.title, status: s.status, tags: s.tags?.length ? s.tags : undefined, rating: s.rating || undefined,
    favorite: s.favorite || undefined, added: s.added, visited: s.visited || undefined, visits: s.visits || undefined,
    trashed: s.trashed || undefined, image: s.image || undefined, icon: s.icon || undefined,
  }).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, `---\n${YAML.stringify(data, { lineWidth: 0 })}---\n${s.description ? `${s.description.trim()}\n` : ''}`);
}

/** Todos los sitios, las carpetas y las etiquetas con cuántos sitios tienen. */
export function listPocket(root) {
  const sites = [];
  const walk = (dir, depth) => {
    if (depth > 4 || !exists(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs, depth + 1);
      else if (e.name.endsWith('.md') && !(depth === 0 && e.name === 'README.md')) { try { sites.push(readSite(root, abs)); } catch { /* uno roto no tumba la lista */ } }
    }
  };
  walk(dirOf(root), 0);
  const tags = {};
  for (const s of sites) if (!s.trashed) for (const t of s.tags) tags[t] = (tags[t] || 0) + 1;
  return { exists: exists(dirOf(root)), git: hasRepo(dirOf(root)), dir: POCKET_DIR, statuses: STATUSES, sites, folders: listFolders(root), tags };
}

const cleanTags = (t) => [...new Set((Array.isArray(t) ? t : String(t || '').split(',')).map((x) => String(x).trim().replace(/^#/, '').slice(0, 40)).filter(Boolean))].slice(0, MAX_TAGS);
function cleanUrl(u) {
  let s = String(u || '').trim();
  if (s && !/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  let url;
  try { url = new URL(s); } catch { throw new NecoError(`«${u}» no es una dirección web`); }
  if (!/^https?:$/.test(url.protocol)) throw new NecoError('Solo se guardan direcciones http o https');
  return url.href;
}

/** Guarda un sitio nuevo o, con `id`, cambia uno (y lo mueve si cambia de carpeta). Devuelve el sitio. */
export function saveSite(root, input, id) {
  ensurePocket(root);
  const old = id ? readSite(root, fileOf(root, id)) : null;
  const url = input.url !== undefined ? cleanUrl(input.url) : old?.url;
  if (!url) throw new NecoError('Falta la dirección del sitio');
  const s = {
    ...(old || { added: new Date().toISOString(), visits: 0 }), url,
    title: String(input.title ?? old?.title ?? '').trim().slice(0, 160) || host(url),
    description: input.description !== undefined ? String(input.description).slice(0, 20000) : old?.description || '',
    status: STATUSES[input.status] ? input.status : old?.status || 'pending',
    tags: input.tags !== undefined ? cleanTags(input.tags) : old?.tags || [],
    rating: input.rating !== undefined ? Math.round(Math.min(5, Math.max(0, Number(input.rating) || 0)) * 2) / 2 : old?.rating || 0,
    favorite: input.favorite !== undefined ? !!input.favorite : !!old?.favorite,
    image: input.image !== undefined ? (input.image ? cleanUrl(input.image) : null) : old?.image || null,
    icon: input.icon !== undefined ? (input.icon ? cleanUrl(input.icon) : null) : old?.icon || null,
  };
  const folder = input.folder !== undefined ? cleanFolder(input.folder) : old?.folder || '';
  const dir = folderPath(root, folder);
  let abs = old ? fileOf(root, id) : null;
  if (!abs || path.dirname(abs) !== dir) {
    const base = fileBase(s.title, url);
    let name = `${base}.md`;
    for (let i = 2; exists(path.join(dir, name)); i++) name = `${base}-${i}.md`;
    const dest = path.join(dir, name);
    if (abs) { fs.mkdirSync(dir, { recursive: true }); fs.renameSync(abs, dest); }
    abs = dest;
  }
  writeSite(abs, s);
  commit(dirOf(root), old ? `Cambia «${s.title}»` : `Guarda «${s.title}»`);
  return readSite(root, abs);
}

/** Cambios pequeños sin tocar el resto: favorito, estado, valoración… */
export const patchSite = (root, id, patch) => saveSite(root, patch, id);

export function trashSite(root, id, back = false) {
  const abs = fileOf(root, id), s = readSite(root, abs);
  writeSite(abs, { ...s, trashed: back ? null : new Date().toISOString() });
  commit(dirOf(root), back ? `Recupera «${s.title}»` : `Manda a la papelera «${s.title}»`);
  return readSite(root, abs);
}

/** Borra para siempre (solo lo que ya está en la papelera; queda en el historial de git de pocket/). */
export function deleteSite(root, id) {
  const abs = fileOf(root, id), s = readSite(root, abs);
  if (!s.trashed) throw new NecoError('Solo se borra para siempre lo que está en la papelera');
  fs.rmSync(abs);
  commit(dirOf(root), `Borra «${s.title}»`);
}

export function emptyTrash(root) {
  const gone = listPocket(root).sites.filter((s) => s.trashed);
  for (const s of gone) fs.rmSync(fileOf(root, s.id));
  if (gone.length) commit(dirOf(root), `Vacía la papelera (${gone.length})`);
  return gone.length;
}

/** Apunta una visita (al abrirlo desde el dashboard). */
export function visitSite(root, id) {
  const abs = fileOf(root, id), s = readSite(root, abs);
  writeSite(abs, { ...s, visited: new Date().toISOString(), visits: s.visits + 1, status: s.status === 'pending' ? 'exploring' : s.status });
  return readSite(root, abs);
}

export function createFolder(root, name) {
  ensurePocket(root);
  const f = cleanFolder(name);
  if (!f) throw new NecoError('La carpeta necesita un nombre');
  const abs = folderPath(root, f);
  if (exists(abs)) throw new NecoError(`Ya hay una carpeta ${f}`);
  fs.mkdirSync(abs, { recursive: true });
  fs.writeFileSync(path.join(abs, '.gitkeep'), '');
  commit(dirOf(root), `Crea la carpeta ${f}`);
  return f;
}

export function renameFolder(root, from, to) {
  const src = folderPath(root, from), dest = folderPath(root, to);
  if (!cleanFolder(from) || !exists(src)) throw new NecoError(`No existe la carpeta ${from}`);
  if (exists(dest)) throw new NecoError(`Ya hay una carpeta ${cleanFolder(to)}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(src, dest);
  commit(dirOf(root), `Renombra la carpeta ${cleanFolder(from)} a ${cleanFolder(to)}`);
  return cleanFolder(to);
}

/** Borra una carpeta: sus sitios pasan a «Sin carpeta» (no se pierde ninguno). */
export function removeFolder(root, name) {
  const abs = folderPath(root, name);
  if (!cleanFolder(name) || !exists(abs)) throw new NecoError(`No existe la carpeta ${name}`);
  const inside = listPocket(root).sites.filter((s) => s.folder === cleanFolder(name) || s.folder.startsWith(`${cleanFolder(name)}/`));
  for (const s of inside) saveSite(root, { folder: '' }, s.id);
  fs.rmSync(abs, { recursive: true, force: true });
  commit(dirOf(root), `Borra la carpeta ${cleanFolder(name)}`);
  return inside.length;
}

/** Renombra o quita (`to` vacío) una etiqueta en todos los sitios. */
export function renameTag(root, from, to) {
  let n = 0;
  for (const s of listPocket(root).sites) {
    if (!s.tags.includes(from)) continue;
    const tags = cleanTags(s.tags.flatMap((t) => (t === from ? (to ? [to] : []) : [t])));
    writeSite(fileOf(root, s.id), { ...s, tags }); n++;
  }
  if (n) commit(dirOf(root), to ? `Renombra la etiqueta ${from} a ${to}` : `Quita la etiqueta ${from}`);
  return n;
}

/* ---------- importar y exportar ---------- */
const decode = (s) => String(s || '').replace(/&(amp|lt|gt|quot|#39|apos);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" })[e]);
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Lee los marcadores que exporta cualquier navegador (Netscape Bookmark File) o un JSON [{ url, title, … }]. */
export function parseImport(text) {
  const t = String(text || '').trim();
  if (t.startsWith('[') || t.startsWith('{')) {
    let j;
    try { j = JSON.parse(t); } catch { throw new NecoError('El JSON no es válido'); }
    const list = Array.isArray(j) ? j : j.sites || j.items || j.bookmarks || [];
    return list.filter((x) => x && (x.url || x.href)).map((x) => ({ url: x.url || x.href, title: x.title || x.name, description: x.description || x.notes || '', tags: x.tags, folder: x.folder || x.collection || '', status: x.status, rating: x.rating, favorite: x.favorite }));
  }
  if (!/<a\s[^>]*href=/i.test(t)) throw new NecoError('No se encuentra ningún enlace: usa los marcadores exportados del navegador (HTML) o un JSON');
  const out = [], stack = [];
  // Recorre <H3> (carpetas), <DL> (abre y cierra niveles) y <A> (marcadores) en orden.
  for (const m of t.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>|<dl[^>]*>|<\/dl>|<a\s([^>]*)>([\s\S]*?)<\/a>(?:\s*<dd>([^<]*))?/gi)) {
    if (m[1] !== undefined) stack.push({ name: decode(m[1]).trim(), pending: true });
    else if (/^<dl/i.test(m[0])) { const top = stack[stack.length - 1]; if (top?.pending) top.pending = false; else stack.push({ name: null }); }
    else if (/^<\/dl/i.test(m[0])) stack.pop();
    else if (m[2] !== undefined) {
      const href = /href="([^"]*)"/i.exec(m[2])?.[1], tags = /tags="([^"]*)"/i.exec(m[2])?.[1], added = /add_date="(\d+)"/i.exec(m[2])?.[1];
      if (!href || !/^https?:/i.test(href)) continue;
      const folder = stack.filter((x) => x.name && !/^(bookmarks bar|barra de marcadores|marcadores|favoritos|bookmarks menu|other bookmarks|otros marcadores)$/i.test(x.name)).map((x) => x.name).slice(-3).join('/');
      out.push({ url: decode(href), title: decode(m[3]).replace(/<[^>]+>/g, '').trim(), description: decode(m[4] || '').trim(), tags: tags ? decode(tags).split(',') : [], folder, added: added ? new Date(Number(added) * 1000).toISOString() : undefined });
    }
  }
  return out;
}

/** Importa sin duplicar: un sitio con la misma dirección que otro no se vuelve a guardar. */
export function importSites(root, text, { folder: into = '' } = {}) {
  ensurePocket(root);
  const items = parseImport(text);
  const have = new Set(listPocket(root).sites.map((s) => s.url));
  let added = 0, skipped = 0, failed = 0;
  for (const it of items.slice(0, 5000)) {
    let url;
    try { url = cleanUrl(it.url); } catch { failed++; continue; }
    if (have.has(url)) { skipped++; continue; }
    try {
      const folder = cleanFolder([into, it.folder].filter(Boolean).join('/').split('/').slice(0, 3).join('/'));
      const s = { url, title: it.title, description: it.description || '', tags: it.tags, folder, status: it.status, rating: it.rating, favorite: it.favorite };
      const dir = folderPath(root, folder);
      const base = fileBase(it.title, url);
      let name = `${base}.md`;
      for (let i = 2; exists(path.join(dir, name)); i++) name = `${base}-${i}.md`;
      writeSite(path.join(dir, name), { ...s, title: String(s.title || host(url)).slice(0, 160), status: STATUSES[s.status] ? s.status : 'pending', tags: cleanTags(s.tags), rating: Math.round(Math.min(5, Math.max(0, Number(s.rating) || 0)) * 2) / 2, added: it.added || new Date().toISOString(), visits: 0 });
      have.add(url); added++;
    } catch { failed++; }
  }
  if (added) commit(dirOf(root), `Importa ${added} sitios`);
  return { added, skipped, failed, total: items.length };
}

/** Los sitios (sin la papelera) en HTML de marcadores, que importa cualquier navegador, o en JSON. */
export function exportSites(root, format = 'html') {
  const sites = listPocket(root).sites.filter((s) => !s.trashed);
  if (format === 'json') return JSON.stringify(sites.map(({ url, title, description, folder, tags, status, rating, favorite, added }) => ({ url, title, description, folder, tags, status, rating, favorite, added })), null, 2);
  const byFolder = new Map();
  for (const s of sites) { if (!byFolder.has(s.folder)) byFolder.set(s.folder, []); byFolder.get(s.folder).push(s); }
  const link = (s) => `    <DT><A HREF="${esc(s.url)}" ADD_DATE="${Math.round(new Date(s.added || Date.now()).getTime() / 1000)}"${s.tags.length ? ` TAGS="${esc(s.tags.join(','))}"` : ''}>${esc(s.title)}</A>${s.description ? `\n    <DD>${esc(s.description.split('\n')[0])}` : ''}`;
  const blocks = [...byFolder.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([f, list]) => (f ? `    <DT><H3>${esc(f)}</H3>\n    <DL><p>\n${list.map(link).join('\n')}\n    </DL><p>` : list.map(link).join('\n')));
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Pocket</TITLE>\n<H1>Pocket</H1>\n<DL><p>\n${blocks.join('\n')}\n</DL><p>\n`;
}

/* ---------- datos de la web ---------- */
const UA = 'Mozilla/5.0 (compatible; Necodemicon Pocket)';
async function get(url, { max = 1.5e6, accept = 'text/html,application/xhtml+xml' } = {}) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept, 'accept-language': 'es,en;q=0.8' }, redirect: 'follow', signal: ctrl.signal });
    if (!res.ok) throw new NecoError(`La web contesta ${res.status}`);
    const chunks = []; let size = 0;
    for await (const c of res.body) { size += c.length; if (size > max) break; chunks.push(c); }
    return { res, buf: Buffer.concat(chunks) };
  } catch (e) { throw e instanceof NecoError ? e : new NecoError(e.name === 'AbortError' ? 'La web tarda demasiado en contestar' : 'No se ha podido abrir la web'); }
  finally { clearTimeout(t); }
}

/** Título, descripción, imagen de vista previa e icono de una web, para rellenar la ficha. */
export async function fetchMeta(url) {
  const u = cleanUrl(url);
  const { res, buf } = await get(u);
  const html = buf.toString('utf8');
  const meta = (k) => new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*>`, 'i').exec(html)?.[0].match(/content=["']([^"']*)["']/i)?.[1];
  const abs = (x) => { try { return x ? new URL(decode(x), res.url).href : null; } catch { return null; } };
  const icon = /<link[^>]+rel=["'](?:shortcut )?icon["'][^>]*>/i.exec(html)?.[0].match(/href=["']([^"']+)["']/i)?.[1];
  return {
    url: res.url || u,
    title: decode(meta('og:title') || /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    description: decode(meta('og:description') || meta('description') || '').replace(/\s+/g, ' ').trim().slice(0, 600),
    image: abs(meta('og:image') || meta('twitter:image')),
    icon: abs(icon) || new URL('/favicon.ico', res.url || u).href,
  };
}

const IMG = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'image/svg+xml': 'svg', 'image/avif': 'avif' };
/** La vista previa o el icono de un sitio, de la caché o descargado la primera vez. → ruta del fichero o null. */
export async function siteImage(root, id, kind = 'image') {
  const s = readSite(root, fileOf(root, id));
  const src = kind === 'icon' ? s.icon || (s.url && new URL('/favicon.ico', s.url).href) : s.image;
  if (!src) return null;
  const key = crypto.createHash('sha1').update(src).digest('hex').slice(0, 20);
  const dir = cacheDir(root);
  const hit = exists(dir) && fs.readdirSync(dir).find((f) => f.startsWith(`${key}.`));
  if (hit) return hit.endsWith('.none') ? null : path.join(dir, hit);
  fs.mkdirSync(dir, { recursive: true });
  try {
    const { res, buf } = await get(src, { max: kind === 'icon' ? 2e5 : 1.5e6, accept: 'image/*' });
    const ext = IMG[(res.headers.get('content-type') || '').split(';')[0].trim()];
    if (!ext || !buf.length) throw new Error('no es una imagen');
    const file = path.join(dir, `${key}.${ext}`);
    fs.writeFileSync(file, buf);
    return file;
  } catch {
    fs.writeFileSync(path.join(dir, `${key}.none`), ''); // no se vuelve a intentar a cada vista
    return null;
  }
}
