// Notebook: las notas del proyecto, al estilo de Notion pero en Markdown normal, para que se lean igual en Obsidian,
// en VS Code o en GitHub. Vive en notebook/ con su propio git (el del proyecto no lo incluye).
//
//   notebook/Arquitectura.md                    una página (el nombre del fichero es su título)
//   notebook/Arquitectura/Base de datos.md      sus subpáginas van en la carpeta del mismo nombre
//   notebook/Tareas.md                          una base de datos: su ficha describe columnas y vistas…
//   notebook/Tareas/Preparar la demo.md         …y cada fila es una subpágina, con sus valores en el frontmatter
//   notebook/adjuntos/                          imágenes y ficheros pegados en las páginas
//
// Las páginas privadas llevan «~/» delante en su id y se guardan en .necodemicon/private/notebook/: ni van a git, ni las
// ve el equipo, ni se enseñan a la IA (por eso hay que pedirlas con `mine`).
//
// Los enlaces entre páginas son [[Título]] (como en Obsidian): al renombrar una página se cambian en todas las demás.
// Guardar no hace un commit cada vez: se junta lo escrito y se guarda en un commit a los pocos segundos de parar.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import YAML from 'yaml';
import { NecoError, exists, isInside, parseFrontmatter, readText, writeText } from './util.js';
import { privateDir } from './manifest.js';
import { commit, hasRepo, ownRepo } from './memory/git.js';

export const NOTEBOOK_DIR = 'notebook';
export const ATTACH_DIR = 'adjuntos';
const RESERVED = new Set(['title', 'icon', 'cover', 'created', 'updated', 'order', 'database']);
export const PROP_TYPES = { text: 'Texto', number: 'Número', select: 'Selección', multi: 'Selección múltiple', date: 'Fecha', checkbox: 'Casilla', url: 'Enlace' };
const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
const MAX_UPLOAD = 50 * 1024 * 1024;
/** Donde cuelgan las páginas privadas: su «raíz» en los ids. */
export const PRIVATE = '~';
export const isPrivate = (id) => id === PRIVATE || String(id || '').startsWith(`${PRIVATE}/`);
const dirOf = (root, id) => (isPrivate(id) ? privateDir(root, NOTEBOOK_DIR) : path.join(root, NOTEBOOK_DIR));
/** El id sin la marca de privada: la ruta dentro de su carpeta. */
const inner = (id) => (isPrivate(id) ? String(id).slice(2) : String(id || ''));
const posix = (p) => p.split(path.sep).join('/');
const git = (dir, args) => spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });

const WELCOME = `---
icon: 👋
---
Este es el **notebook** del proyecto: notas, decisiones, guías, reuniones e ideas, en páginas que se anidan unas dentro de otras.

Escribe \`/\` para añadir títulos, listas, tareas, avisos, código, imágenes, subpáginas o bases de datos. Enlaza otra página con \`[[\` y su título.

- [ ] Crea una página con el botón **+** de la barra lateral
- [ ] Prueba a escribir \`/\` en una línea vacía
- [ ] Mira el **grafo** para ver cómo se enlazan las páginas
`;

/** Crea notebook/ con su git y una página de bienvenida la primera vez. */
export function ensureNotebook(root) {
  const dir = dirOf(root);
  if (!exists(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    writeText(path.join(dir, 'Bienvenida.md'), WELCOME.replace('---\n', `---\ncreated: ${new Date().toISOString()}\n`));
  }
  if (!hasRepo(dir)) ownRepo(root, NOTEBOOK_DIR, 'Notebook creado');
  return dir;
}

/* ---------- commits agrupados ---------- */
const pending = new Map();
/** Guarda en un commit lo escrito, unos segundos después del último cambio (y no uno por tecla). */
function commitSoon(root, message, id) {
  if (isPrivate(id)) return;
  const dir = dirOf(root);
  const cur = pending.get(dir);
  if (cur) clearTimeout(cur.timer);
  const msgs = new Set([...(cur?.msgs || []), message]);
  const timer = setTimeout(() => { pending.delete(dir); commit(dir, msgs.size === 1 ? [...msgs][0] : `Edita ${msgs.size} páginas`); }, 8000);
  timer.unref?.();
  pending.set(dir, { timer, msgs });
}
/** Lo pendiente, ya (antes de renombrar, mover, borrar o leer el historial). */
export function flush(root, message) {
  const dir = dirOf(root), cur = pending.get(dir);
  if (cur) { clearTimeout(cur.timer); pending.delete(dir); }
  commit(dir, message || (cur ? (cur.msgs.size === 1 ? [...cur.msgs][0] : `Edita ${cur.msgs.size} páginas`) : 'Actualiza el notebook'));
}

/** Guarda ya lo que se ha hecho con una página. El título de una privada no sale en el historial del equipo. */
const done = (root, id, message) => flush(root, isPrivate(id) ? undefined : message);

/* ---------- rutas ---------- */
/** Título → nombre de fichero válido en Windows, macOS y Linux (sin / \ : * ? " < > |). */
export function cleanTitle(t) {
  const s = String(t || '').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 120);
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) return `${s}_`;
  return s;
}
function fileOf(root, id) {
  const abs = path.join(dirOf(root, id), `${inner(id)}.md`);
  if (!isInside(dirOf(root, id), abs)) throw new NecoError('Esa página está fuera del notebook');
  return abs;
}
const pageFile = (root, id) => { const f = fileOf(root, id); if (!exists(f)) throw new NecoError('Esa página no existe (puede que la hayan movido o borrado)'); return f; };
const childDir = (root, id) => path.join(dirOf(root, id), inner(id));
const parentOf = (id) => (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '');
const titleOf = (id) => id.slice(id.lastIndexOf('/') + 1);

function read(root, id) {
  const { data, body } = parseFrontmatter(fs.readFileSync(pageFile(root, id), 'utf8'));
  return { data: data && typeof data === 'object' ? data : {}, body };
}
function write(root, id, data, body) {
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));
  const f = fileOf(root, id);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${Object.keys(clean).length ? `---\n${YAML.stringify(clean, { lineWidth: 0 })}---\n` : ''}${String(body || '').replace(/^\n+/, '')}`);
}

/** El principio de un Markdown sin sus marcas, para las tarjetas. */
const plainText = (md) => String(md || '').slice(0, 1200).replace(/```[\s\S]*?(```|$)/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#{1,6}|[-*+]|\d+\.|>)\s+(\[[ x]\]\s*|\[!\w+\]\s*)?/gim, '').replace(/[*_`~|]+/g, '').replace(/\s+/g, ' ').trim();

/* ---------- árbol ---------- */
/** Todas las páginas, anidadas, sin el contenido. Con `mine`, también las privadas (en `private`). */
export function tree(root, { mine } = {}) {
  const base = dirOf(root);
  const walk = (dir, prefix, depth) => {
    if (depth > 8 || !exists(dir)) return [];
    const out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.isFile() || !e.name.endsWith('.md') || e.name.startsWith('.')) continue;
      const id = `${prefix}${e.name.slice(0, -3)}`;
      let data = {}, excerpt = '';
      try { const r = parseFrontmatter(fs.readFileSync(path.join(dir, e.name), 'utf8')); data = r.data || {}; excerpt = plainText(r.body).slice(0, 160); } catch { /* una rota no tumba el árbol */ }
      out.push({ id, title: titleOf(id), excerpt: excerpt || undefined, updated: data.updated || data.created || null, icon: data.icon || null, db: !!data.database, order: Number.isFinite(data.order) ? data.order : null, children: data.database ? [] : walk(path.join(dir, e.name.slice(0, -3)), `${id}/`, depth + 1), rows: data.database ? countMd(path.join(dir, e.name.slice(0, -3))) : undefined });
    }
    return out.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.title.localeCompare(b.title, 'es', { numeric: true }));
  };
  return { exists: exists(base), git: hasRepo(base), dir: NOTEBOOK_DIR, pages: walk(base, '', 0), ...(mine ? { private: walk(dirOf(root, PRIVATE), `${PRIVATE}/`, 0) } : {}) };
}
const countMd = (dir) => (exists(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')).length : 0);
function allIds(root, mine) {
  const ids = [];
  const walk = (nodes) => nodes.forEach((n) => { ids.push(n.id); walk(n.children); if (n.db) for (const f of exists(childDir(root, n.id)) ? fs.readdirSync(childDir(root, n.id)) : []) if (f.endsWith('.md')) ids.push(`${n.id}/${f.slice(0, -3)}`); });
  const t = tree(root, { mine });
  walk([...t.pages, ...(t.private || [])]);
  return ids;
}

/* ---------- enlaces ---------- */
const LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
/** [[Título]] o [[Carpeta/Título]] → id de la página (la más cercana con ese nombre), o null si no existe. */
function resolver(ids) {
  const byTitle = new Map();
  for (const id of ids) { const t = titleOf(id).toLowerCase(); if (!byTitle.has(t)) byTitle.set(t, []); byTitle.get(t).push(id); }
  const set = new Set(ids.map((i) => i.toLowerCase()));
  return (target, from = '') => {
    const t = target.trim().replace(/\.md$/i, '');
    if (set.has(t.toLowerCase())) return ids.find((i) => i.toLowerCase() === t.toLowerCase());
    const list = byTitle.get(titleOf(t).toLowerCase());
    if (!list) return null;
    // Antes las de la misma rama que la página que enlaza.
    return [...list].sort((a, b) => Number(!a.startsWith(parentOf(from))) - Number(!b.startsWith(parentOf(from))) || a.length - b.length)[0];
  };
}
const linksIn = (body) => [...String(body).matchAll(LINK)].map((m) => m[1].trim());

/** El grafo de páginas: enlaces [[…]] y, más suaves, de cada página a sus subpáginas. */
export function graph(root, { mine } = {}) {
  const ids = allIds(root, mine), find = resolver(ids);
  const nodes = new Map(ids.map((id) => [id, { id, label: titleOf(id), group: isPrivate(id) ? 'Privadas' : id.includes('/') ? id.split('/')[0] : 'Raíz', degree: 0 }]));
  const links = [], seen = new Set();
  const add = (source, target, label) => { const k = `${source}→${target}`; if (source === target || seen.has(k)) return; seen.add(k); links.push({ source, target, label }); nodes.get(source).degree++; nodes.get(target).degree++; };
  for (const id of ids) {
    let body = '';
    try { body = read(root, id).body; } catch { continue; }
    for (const to of linksIn(body)) {
      const t = find(to, id);
      if (t) add(id, t);
      else { const mid = `?${to}`; if (!nodes.has(mid)) nodes.set(mid, { id: mid, label: to, group: 'Sin crear', missing: true, degree: 0 }); add(id, mid); }
    }
    if (parentOf(id) && nodes.has(parentOf(id))) add(parentOf(id), id, 'subpágina');
  }
  const groups = Object.entries([...nodes.values()].reduce((o, n) => { o[n.group] = (o[n.group] || 0) + 1; return o; }, {})).map(([name, count]) => ({ name, count }));
  return { nodes: [...nodes.values()], links, groups };
}

/* ---------- una página ---------- */
/** La página entera: contenido, propiedades (si es una fila), la base de datos (si lo es), migas y quién la enlaza. */
export function getPage(root, id, { mine = true } = {}) {
  const { data, body } = read(root, id);
  const parent = parentOf(id);
  const st = fs.statSync(pageFile(root, id));
  const out = {
    id, title: titleOf(id), icon: data.icon || null, cover: data.cover || null, body, created: data.created || null, updated: data.updated || st.mtime.toISOString(),
    private: isPrivate(id),
    crumbs: id.split('/').slice(0, -1).map((_, i, a) => { const cid = a.slice(0, i + 1).join('/'); let icon = null; try { icon = read(root, cid).data.icon || null; } catch { /* sin página para esa carpeta */ } return { id: cid, title: titleOf(cid), icon }; }).filter((c) => c.id !== PRIVATE),
    children: childrenOf(root, id),
  };
  // Una fila de una base de datos: sus valores, con las columnas de la base.
  if (parent && exists(fileOf(root, parent))) {
    const pd = read(root, parent).data;
    if (pd.database) out.row = { database: parent, properties: schema(pd.database).properties, values: valuesOf(data, schema(pd.database).properties) };
  }
  if (data.database) out.database = { ...schema(data.database), rows: rowsOf(root, id, schema(data.database).properties) };
  const ids = allIds(root, mine), find = resolver(ids);
  out.backlinks = ids.filter((o) => o !== id).filter((o) => { try { return linksIn(read(root, o).body).some((l) => find(l, o) === id); } catch { return false; } }).map((o) => ({ id: o, title: titleOf(o) }));
  return out;
}
function childrenOf(root, id) {
  const dir = childDir(root, id);
  if (!exists(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => `${id}/${f.slice(0, -3)}`).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map((c) => { let icon = null; try { icon = read(root, c).data.icon || null; } catch { /* */ } return { id: c, title: titleOf(c), icon }; });
}

/** Guarda el contenido, el icono o los valores de una página. */
export function savePage(root, id, { body, icon, cover, values, base } = {}) {
  ensureNotebook(root);
  const { data, body: old } = read(root, id);
  // Alguien (la IA, otro editor) la cambió después de abrirla aquí: no se pisa sin preguntar.
  if (base && body !== undefined && data.updated && new Date(data.updated).getTime() !== new Date(base).getTime()) throw new NecoError('Esta página ha cambiado fuera de aquí desde que la abriste');
  if (icon !== undefined) data.icon = icon ? String(icon).slice(0, 16) : undefined;
  if (cover !== undefined) data.cover = cover ? String(cover).slice(0, 300) : undefined;
  if (values) {
    const parent = parentOf(id);
    const pd = parent && exists(fileOf(root, parent)) ? read(root, parent).data : {};
    if (!pd.database) throw new NecoError('Esta página no es una fila de una base de datos');
    const props = schema(pd.database).properties;
    for (const [k, v] of Object.entries(values)) { const p = props.find((x) => x.name === k); if (p) data[k] = cleanValue(p, v); }
  }
  data.updated = new Date().toISOString();
  if (!data.created) data.created = data.updated;
  write(root, id, data, body !== undefined ? String(body).slice(0, 2e6) : old);
  commitSoon(root, `Edita «${titleOf(id)}»`, id);
  return getPage(root, id);
}

/** Una página nueva (o una base de datos) dentro de `parent`. Si el título está cogido, le añade un número. */
export function createPage(root, { parent = '', title, icon, body = '', database, values, private: secret } = {}) {
  ensureNotebook(root);
  if (secret && !parent) parent = PRIVATE;
  if (parent && parent !== PRIVATE) pageFile(root, parent);
  let t = cleanTitle(title) || 'Sin título';
  const at = (x) => (parent ? `${parent}/${x}` : x);
  for (let i = 2; exists(fileOf(root, at(t))); i++) t = `${cleanTitle(title) || 'Sin título'} ${i}`;
  const id = at(t), now = new Date().toISOString();
  const data = { icon: icon || undefined, created: now, updated: now };
  if (database) data.database = database === true ? defaultDatabase() : schema(database);
  const pd = parent && parent !== PRIVATE ? read(root, parent).data : {};
  if (pd.database && values) for (const p of schema(pd.database).properties) if (values[p.name] !== undefined) data[p.name] = cleanValue(p, values[p.name]);
  write(root, id, data, body);
  if (database) fs.mkdirSync(childDir(root, id), { recursive: true });
  done(root, id, `Crea «${t}»`);
  return getPage(root, id);
}

/** Cambia el título: renombra el fichero y su carpeta y arregla los [[enlaces]] de las demás páginas. */
export function renamePage(root, id, title) {
  const t = cleanTitle(title);
  if (!t) throw new NecoError('La página necesita un título');
  pageFile(root, id);
  const to = parentOf(id) ? `${parentOf(id)}/${t}` : t;
  if (to === id) return getPage(root, id);
  if (exists(fileOf(root, to)) && to.toLowerCase() !== id.toLowerCase()) throw new NecoError(`Ya hay una página «${t}» aquí`);
  flush(root);
  const before = allIds(root, true), find = resolver(before);
  // Quién enlaza a esta página, antes de moverla.
  const linking = before.filter((o) => o !== id).map((o) => ({ o, body: read(root, o).body })).filter(({ o, body }) => linksIn(body).some((l) => find(l, o) === id));
  moveFiles(root, id, to);
  const oldTitle = titleOf(id);
  for (const { o, body } of linking) {
    const oid = o === id ? to : o.startsWith(`${id}/`) ? to + o.slice(id.length) : o;
    const next = body.replace(LINK, (m, target) => (find(target, o) === id ? m.replace(target, target.trim().includes('/') ? to : t) : m));
    if (next !== body) { const { data } = read(root, oid); write(root, oid, data, next); }
  }
  done(root, id, `Renombra «${oldTitle}» a «${t}»`);
  return getPage(root, to);
}

/** Mueve una página (con sus subpáginas) dentro de otra, o a la raíz con parent ''. */
export function movePage(root, id, parent = '') {
  pageFile(root, id);
  if (parent && parent !== PRIVATE) pageFile(root, parent);
  if (isPrivate(parent) && !isPrivate(id)) throw new NecoError('Una página del equipo no puede pasar a ser privada: seguiría en el historial de git. Crea una privada y copia ahí lo que quieras.');
  if (parent === id || parent.startsWith(`${id}/`)) throw new NecoError('Una página no puede ir dentro de sí misma');
  let to = parent ? `${parent}/${titleOf(id)}` : titleOf(id);
  if (to === id) return getPage(root, id);
  for (let i = 2; exists(fileOf(root, to)); i++) to = `${parent ? `${parent}/` : ''}${titleOf(id)} ${i}`;
  flush(root);
  moveFiles(root, id, to);
  if (isPrivate(id) && !isPrivate(to)) { shareAttachments(root, to); flush(root, `Crea «${titleOf(to)}»`); return getPage(root, to); }
  done(root, id, `Mueve «${titleOf(id)}» a ${parent ? `«${titleOf(parent)}»` : 'la raíz'}`);
  return getPage(root, to);
}
/** Al compartir una página privada, los adjuntos que usa (ella y sus subpáginas) pasan con ella a notebook/. */
function shareAttachments(root, id) {
  const from = path.join(dirOf(root, PRIVATE), ATTACH_DIR), to = path.join(dirOf(root), ATTACH_DIR);
  for (const o of allIds(root, false).filter((x) => x === id || x.startsWith(`${id}/`))) {
    const { data, body } = read(root, o);
    let changed = false;
    const next = body.replace(/((?:\.\.\/)*)adjuntos\/([^)\s>"]+)/g, (m, up, name) => {
      const src = path.join(from, decodeURIComponent(name));
      if (!isInside(from, src) || !exists(src)) return m;
      const ext = path.extname(src), stem = path.basename(src, ext);
      let file = path.join(to, `${stem}${ext}`);
      for (let i = 2; exists(file) && !fs.readFileSync(file).equals(fs.readFileSync(src)); i++) file = path.join(to, `${stem}-${i}${ext}`);
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(src, file);
      changed = true;
      return `${'../'.repeat(o.split('/').length - 1)}${ATTACH_DIR}/${encodeURIComponent(path.basename(file))}`;
    });
    if (changed) write(root, o, data, next);
  }
}
function moveFiles(root, from, to) {
  const src = fileOf(root, from), dest = fileOf(root, to);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${src}.${process.pid}.tmp`; // dos pasos: en Windows cambiar solo mayúsculas no renombra
  fs.renameSync(src, tmp); fs.renameSync(tmp, dest);
  if (exists(childDir(root, from))) { const t2 = `${childDir(root, from)}.${process.pid}.tmp`; fs.renameSync(childDir(root, from), t2); fs.renameSync(t2, childDir(root, to)); }
}

/** Borra una página y sus subpáginas (quedan en el historial de git del notebook). → cuántas páginas se fueron. */
export function deletePage(root, id) {
  pageFile(root, id);
  flush(root);
  const n = 1 + allIds(root, true).filter((o) => o.startsWith(`${id}/`)).length;
  fs.rmSync(fileOf(root, id));
  fs.rmSync(childDir(root, id), { recursive: true, force: true });
  done(root, id, `Borra «${titleOf(id)}»${n > 1 ? ` y ${n - 1} subpáginas` : ''}`);
  return n;
}

/** Copia una página (sin subpáginas) al lado, con «(copia)». */
export function duplicatePage(root, id) {
  const { data, body } = read(root, id);
  const p = createPage(root, { parent: parentOf(id), title: `${titleOf(id)} (copia)`, icon: data.icon, body, database: data.database || undefined });
  if (data.database) for (const c of childrenOf(root, id)) { const r = read(root, c.id); write(root, `${p.id}/${titleOf(c.id)}`, r.data, r.body); }
  done(root, id, `Duplica «${titleOf(id)}»`);
  return getPage(root, p.id);
}

/* ---------- bases de datos ---------- */
function defaultDatabase() {
  return {
    properties: [
      { name: 'Estado', type: 'select', options: [{ name: 'Por hacer', color: 'gray' }, { name: 'En curso', color: 'blue' }, { name: 'Hecho', color: 'green' }] },
      { name: 'Etiquetas', type: 'multi', options: [] },
      { name: 'Fecha', type: 'date' },
    ],
    views: [{ id: 'tabla', name: 'Tabla', type: 'table' }, { id: 'tablero', name: 'Tablero', type: 'board', groupBy: 'Estado' }],
  };
}
function schema(db) {
  const d = db && typeof db === 'object' ? db : {};
  const properties = (Array.isArray(d.properties) ? d.properties : []).filter((p) => p && p.name && PROP_TYPES[p.type]).map((p) => ({ name: String(p.name), type: p.type, ...(p.type === 'select' || p.type === 'multi' ? { options: (p.options || []).map((o) => (typeof o === 'string' ? { name: o, color: 'gray' } : { name: String(o.name), color: COLORS.includes(o.color) ? o.color : 'gray' })) } : {}) }));
  const views = (Array.isArray(d.views) && d.views.length ? d.views : [{ id: 'tabla', name: 'Tabla', type: 'table' }]).map((v, i) => ({ id: String(v.id || `vista-${i + 1}`), name: String(v.name || 'Vista'), type: v.type === 'board' ? 'board' : 'table', groupBy: v.groupBy || undefined, sort: v.sort?.prop ? { prop: String(v.sort.prop), dir: v.sort.dir === 'desc' ? 'desc' : 'asc' } : undefined, hidden: Array.isArray(v.hidden) ? v.hidden.map(String) : undefined }));
  return { properties, views };
}
function cleanValue(p, v) {
  if (v === null || v === undefined || v === '') return undefined;
  switch (p.type) {
    case 'number': { const n = Number(v); return Number.isFinite(n) ? n : undefined; }
    case 'checkbox': return v === true || v === 'true' || v === 1 ? true : undefined;
    case 'date': return /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? String(v).slice(0, 10) : undefined;
    case 'multi': { const a = (Array.isArray(v) ? v : String(v).split(',')).map((x) => String(x).trim()).filter(Boolean); return a.length ? [...new Set(a)] : undefined; }
    case 'url': { const s = String(v).trim(); return /^(https?:|mailto:)/i.test(s) ? s : `https://${s}`; }
    default: return String(v).slice(0, 2000);
  }
}
const valuesOf = (data, props) => Object.fromEntries(props.map((p) => [p.name, data[p.name] instanceof Date ? data[p.name].toISOString().slice(0, 10) : data[p.name] ?? null]));
function rowsOf(root, id, props) {
  return childrenOf(root, id).map((c) => { const { data, body } = read(root, c.id); return { id: c.id, title: c.title, icon: data.icon || null, values: valuesOf(data, props), created: data.created || null, updated: data.updated || null, empty: !body.trim() }; });
}

/** Cambia las columnas o las vistas de una base de datos. Al quitar o renombrar una columna se cambian sus filas. */
export function saveDatabase(root, id, { properties, views, rename }) {
  const { data, body } = read(root, id);
  if (!data.database) throw new NecoError('Esta página no es una base de datos');
  const cur = schema(data.database);
  const next = schema({ properties: properties ?? cur.properties, views: views ?? cur.views });
  for (const p of next.properties) if (RESERVED.has(p.name.toLowerCase())) throw new NecoError(`«${p.name}» está reservado: elige otro nombre de columna`);
  if (new Set(next.properties.map((p) => p.name.toLowerCase())).size !== next.properties.length) throw new NecoError('Hay dos columnas con el mismo nombre');
  // Valores nuevos de select que aún no son opciones: se añaden.
  const gone = cur.properties.filter((p) => !next.properties.some((q) => q.name === p.name) && !(rename && rename.from === p.name)).map((p) => p.name);
  for (const c of childrenOf(root, id)) {
    const r = read(root, c.id);
    let changed = false;
    if (rename?.from && rename.to && r.data[rename.from] !== undefined) { r.data[rename.to] = r.data[rename.from]; delete r.data[rename.from]; changed = true; }
    for (const g of gone) if (r.data[g] !== undefined) { delete r.data[g]; changed = true; }
    if (changed) write(root, c.id, r.data, r.body);
  }
  if (rename?.from && rename.to) for (const v of next.views) { if (v.groupBy === rename.from) v.groupBy = rename.to; if (v.sort?.prop === rename.from) v.sort.prop = rename.to; }
  data.database = { properties: next.properties, views: next.views };
  write(root, id, data, body);
  commitSoon(root, `Cambia la base de datos «${titleOf(id)}»`, id);
  return getPage(root, id);
}

/** Convierte una página en base de datos (sus subpáginas pasan a ser filas). */
export function makeDatabase(root, id) {
  const { data, body } = read(root, id);
  if (data.database) return getPage(root, id);
  data.database = defaultDatabase();
  write(root, id, data, body);
  fs.mkdirSync(childDir(root, id), { recursive: true });
  done(root, id, `Convierte «${titleOf(id)}» en base de datos`);
  return getPage(root, id);
}

/* ---------- buscar ---------- */
/** Busca en títulos y contenido. → [{ id, title, icon, snippet, score }] */
export function search(root, q, { limit = 30, mine } = {}) {
  const words = String(q || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const out = [];
  for (const id of allIds(root, mine)) {
    let r;
    try { r = read(root, id); } catch { continue; }
    const t = fold(titleOf(id)), b = fold(r.body);
    if (!words.every((w) => t.includes(w) || b.includes(w))) continue;
    const at = Math.max(0, b.indexOf(words.find((w) => b.includes(w)) || ''));
    const raw = r.body.replace(/\s+/g, ' ');
    const snippet = b.includes(words[0]) || words.some((w) => b.includes(w)) ? raw.slice(Math.max(0, at - 50), at + 110).trim() : raw.slice(0, 140).trim();
    out.push({ id, title: titleOf(id), icon: r.data.icon || null, snippet, score: words.filter((w) => t.includes(w)).length * 10 + words.filter((w) => b.includes(w)).length });
  }
  return out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'es')).slice(0, limit);
}

/* ---------- historial ---------- */
const HASH = /^[0-9a-f]{7,40}$/;
/** Las versiones de una página (de su git). */
export function history(root, id, limit = 40) {
  pageFile(root, id);
  if (isPrivate(id)) return [];
  flush(root);
  const rel = posix(path.relative(dirOf(root), fileOf(root, id)));
  const r = git(dirOf(root), ['log', `-${limit}`, '--follow', '--format=%H%x09%aI%x09%an%x09%ae%x09%s', '--', rel]);
  return r.status === 0 ? r.stdout.split('\n').filter(Boolean).map((l) => { const [hash, date, author, email, ...s] = l.split('\t'); return { hash, date, author, email, subject: s.join('\t') }; }) : [];
}
/** El contenido de una página en una versión. */
export function pageAt(root, id, hash) {
  if (!HASH.test(String(hash))) throw new NecoError('Versión no válida');
  const rel = posix(path.relative(dirOf(root), fileOf(root, id)));
  // Con --follow el nombre pudo ser otro: se busca el fichero de esa versión.
  let r = git(dirOf(root), ['show', `${hash}:${rel}`]);
  if (r.status !== 0) { const n = git(dirOf(root), ['show', '--name-only', '--format=', hash]).stdout.split('\n').find((f) => f.endsWith('.md') && titleOf(f.slice(0, -3)) === titleOf(id)); if (n) r = git(dirOf(root), ['show', `${hash}:${n}`]); }
  if (r.status !== 0) throw new NecoError('No se encuentra esa versión');
  return parseFrontmatter(r.stdout).body;
}
/** Vuelve a una versión (como un cambio nuevo: lo de después sigue en el historial). */
export function restore(root, id, hash) {
  const body = pageAt(root, id, hash);
  const p = savePage(root, id, { body });
  flush(root, `Vuelve «${titleOf(id)}» a la versión ${String(hash).slice(0, 7)}`);
  return p;
}

/* ---------- adjuntos ---------- */
const ATTACH_EXT = /\.(png|jpe?g|gif|webp|svg|avif|pdf|txt|md|csv|json|zip|mp4|webm|mp3|wav|ogg)$/i;
export function attachmentPath(root, rel) {
  const abs = path.join(dirOf(root, rel), inner(rel));
  if (!isInside(path.join(dirOf(root, rel), ATTACH_DIR), abs) || !exists(abs)) throw new NecoError('No existe ese adjunto');
  return abs;
}
/** Sube un adjunto a notebook/adjuntos/. → { path: 'adjuntos/x.png' } (relativo al notebook). */
export async function upload(root, req, name, page = '') {
  ensureNotebook(root);
  const base = String(name || '').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').trim() || 'archivo';
  if (!ATTACH_EXT.test(base)) throw new NecoError(`«${base}» no es un tipo de adjunto admitido (imágenes, PDF, texto, vídeo o audio)`);
  if (Number(req.headers['content-length'] || 0) > MAX_UPLOAD) throw new NecoError('El adjunto pasa de 50 MB');
  const dir = path.join(dirOf(root, page), ATTACH_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(base), stem = base.slice(0, -ext.length).slice(0, 80);
  let file = path.join(dir, `${stem}${ext}`);
  for (let i = 2; exists(file); i++) file = path.join(dir, `${stem}-${i}${ext}`);
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size > MAX_UPLOAD) req.destroy(new NecoError('El adjunto pasa de 50 MB')); });
  try { await pipeline(req, fs.createWriteStream(file)); }
  catch (e) { fs.rmSync(file, { force: true }); throw e instanceof NecoError ? e : new NecoError('La subida se ha cortado'); }
  commitSoon(root, `Adjunta ${path.basename(file)}`, page);
  return { path: posix(path.relative(dirOf(root, page), file)), name: path.basename(file), size };
}
