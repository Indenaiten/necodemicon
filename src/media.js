// Medios del proyecto: no es una carpeta, es una vista que reúne las imágenes, los vídeos, el audio, los diagramas de
// draw.io y los documentos (PDF, Office, Markdown…) que haya en cualquier sitio del proyecto: sus apps, la
// documentación, los adjuntos del notebook y del planner, el manifiesto… Al subir algo se elige en qué carpeta va.
// Los diagramas se guardan como .drawio.svg: una imagen que lleva dentro el diagrama, así que se ve en un README y se
// vuelve a abrir en draw.io para cambiarla.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { NecoError, PROTECTED, exists, isInside } from './util.js';
import { CONFIG, configName } from './manifest.js';

const KINDS = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'bmp', 'ico'],
  video: ['mp4', 'webm', 'mov', 'm4v', 'ogv'],
  audio: ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'flac'],
  doc: ['pdf', 'doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'ods', 'csv', 'tsv', 'ppt', 'pptx', 'odp', 'epub', 'md', 'mdx', 'txt'],
};
const EXT_KIND = Object.fromEntries(Object.entries(KINDS).flatMap(([k, list]) => list.map((e) => [e, k])));
const DOC_TYPE = { pdf: 'pdf', doc: 'word', docx: 'word', odt: 'word', rtf: 'word', xls: 'sheet', xlsx: 'sheet', ods: 'sheet', csv: 'sheet', tsv: 'sheet', ppt: 'slides', pptx: 'slides', odp: 'slides', epub: 'book', md: 'markdown', mdx: 'markdown', txt: 'text' };
const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif' };
export const MAX_UPLOAD = 200 * 1024 * 1024;
const MAX_LIST = 8000;
/** Carpetas con cosas generadas o descargadas: no son medios del proyecto. */
const SKIP = new Set(['node_modules', 'worktrees', 'dist', 'build', 'out', 'coverage', 'vendor', 'target', 'venv', '__pycache__', 'runtimes', 'logs', 'cache', 'tmp', 'obj', 'bin', 'storybook-static', 'playwright-report', 'test-results', 'DerivedData', 'Pods']);

const posix = (p) => p.split(path.sep).join('/');
const isDiagram = (name) => /\.drawio(\.svg)?$/i.test(name);
const extOf = (name) => path.extname(name).slice(1).toLowerCase();
const kindOf = (name) => (isDiagram(name) ? 'diagram' : EXT_KIND[extOf(name)] || null);

/** Un nombre de fichero seguro: sin rutas, sin caracteres raros y con la extensión dada. */
function cleanName(name, ext) {
  const base = String(name || '').normalize('NFC').replace(/\.[a-z][a-z0-9]{1,4}$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/^[.\s-]+|[.\s-]+$/g, '').slice(0, 90);
  return `${base || 'archivo'}.${ext}`;
}
function freeName(dir, file) {
  const ext = /\.drawio\.svg$/i.test(file) ? '.drawio.svg' : path.extname(file), base = file.slice(0, file.length - ext.length);
  let out = file;
  for (let i = 2; exists(path.join(dir, out)); i++) out = `${base}-${i}${ext}`;
  return out;
}
/** ¿Se puede enseñar o escribir ahí? Ni carpetas ocultas (.git, .necodemicon…) ni generadas ni ficheros con claves. */
const allowed = (rel) => { const parts = rel.split('/').filter(Boolean); return !parts.some((s) => s.startsWith('.') || SKIP.has(s)) && !PROTECTED.some((re) => re.test(rel)); };

/** Dónde se guarda algo si no se dice otra cosa: en media/ si el proyecto ya la usa, o con el manifiesto. */
export function defaultFolder(root, what = 'media') {
  if (exists(path.join(root, what))) return what;
  return configName(root) === CONFIG ? `${CONFIG}/${what}` : what;
}
/** Una carpeta del proyecto donde guardar: relativa a la raíz. Se crea al escribir en ella. */
function folderIn(root, folder, what) {
  const rel = posix(path.normalize(String(folder || '').trim().replace(/^[/\\]+|[/\\]+$/g, '') || defaultFolder(root, what))).replace(/^\.$/, '');
  const dir = path.resolve(root, rel);
  if (dir !== path.resolve(root) && !isInside(root, dir)) throw new NecoError('Esa carpeta está fuera del proyecto');
  if (rel && !allowed(rel)) throw new NecoError(`En «${rel}» no se guardan medios: es una carpeta interna o generada`);
  if (/^(planner|pocket)(\/|$)/.test(rel)) throw new NecoError(`${rel.split('/')[0]}/ la lleva su aplicación: elige otra carpeta`);
  return dir;
}
/** Una ruta relativa a la raíz que tiene que ser de un medio del proyecto. */
export function mediaPath(root, rel) {
  const abs = path.resolve(root, String(rel || '')), clean = posix(path.relative(root, abs));
  if (!clean || !isInside(root, abs) || !kindOf(abs) || !allowed(clean)) throw new NecoError('Ese fichero no es de los medios del proyecto');
  return abs;
}
/** Los que se pueden cambiar o borrar desde aquí: los del planner y Pocket los llevan sus aplicaciones. */
function ownPath(root, rel) {
  const abs = mediaPath(root, rel), top = posix(path.relative(root, abs)).split('/')[0];
  if (['planner', 'pocket'].includes(top)) throw new NecoError(`Ese fichero es de ${top === 'planner' ? 'un ticket' : 'Pocket'}: cámbialo desde allí`);
  return abs;
}

/* ---------- tamaño de las imágenes: para colocarlas sin saltos antes de que carguen ---------- */
const sizes = new Map();
function dimensions(abs, st) {
  const key = `${abs}|${st.mtimeMs}|${st.size}`;
  if (sizes.has(key)) return sizes.get(key);
  let d = null, fd;
  try {
    fd = fs.openSync(abs, 'r');
    const ext = extOf(abs), b = Buffer.alloc(Math.min(st.size, ['jpg', 'jpeg'].includes(ext) ? 256 * 1024 : 4096));
    fs.readSync(fd, b, 0, b.length, 0);
    d = parseSize(b, ext);
  } catch { /* rota o vacía: se ve como cuadrada */ } finally { if (fd !== undefined) fs.closeSync(fd); }
  if (sizes.size > 20000) sizes.clear();
  sizes.set(key, d);
  return d;
}
export function parseSize(b, ext) {
  if (ext === 'svg') {
    const tag = /<svg[^>]*>/i.exec(b.toString('utf8'))?.[0] || '', at = (k) => parseFloat(new RegExp(`\\s${k}=["']([\\d.]+)(px)?["']`, 'i').exec(tag)?.[1]);
    const box = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag), w = at('width') || Number(box?.[1]), h = at('height') || Number(box?.[2]);
    return w && h ? [Math.round(w), Math.round(h)] : null;
  }
  if (b.length < 26) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString('latin1', 0, 3) === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (b.toString('latin1', 0, 2) === 'BM') return [b.readInt32LE(18), Math.abs(b.readInt32LE(22))];
  if (b.toString('latin1', 8, 12) === 'WEBP') {
    const t = b.toString('latin1', 12, 16);
    if (t === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (t === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  }
  if (b.readUInt16BE(0) === 0xffd8) {
    let turned = false;
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m === 0xe1 && b.toString('latin1', i + 4, i + 8) === 'Exif') turned = exifTurned(b.subarray(i + 10, i + 2 + len));
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7); return turned ? [h, w] : [w, h]; }
      i += 2 + len;
    }
  }
  return null;
}
/** Las fotos del móvil suelen ir giradas con una marca EXIF (orientación 5 a 8): el ancho y el alto se cambian. */
function exifTurned(t) {
  try {
    const le = t.toString('latin1', 0, 2) === 'II', u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), dir = le ? t.readUInt32LE(4) : t.readUInt32BE(4);
    for (let i = 0; i < u16(dir); i++) if (u16(dir + 2 + i * 12) === 0x0112) return u16(dir + 2 + i * 12 + 8) >= 5;
  } catch { /* sin EXIF legible */ }
  return false;
}

/* ---------- la lista ---------- */
const TOPS = { planner: 'Planner', notebook: 'Notebook', catalog: 'Catálogo', manifest: 'Manifiesto', docs: 'Documentación' };
/** De qué parte del proyecto es: una app, el notebook, la documentación… */
function originOf(rel, apps) {
  const app = apps.find((a) => rel.startsWith(`${a.dir}/`));
  if (app) return app.name;
  return TOPS[rel.split('/')[0]] || 'Proyecto';
}
/** El Markdown que ya tiene su sitio (páginas del notebook, tickets, recursos de la IA, piezas) no se repite aquí. */
const placed = (rel) => /^(notebook|planner|pocket|catalog)\//.test(rel) || (/^manifest\//.test(rel) && !/^manifest\/(media|docs)\//.test(rel)) || /(^|\/)(AGENTS|CLAUDE|GEMINI|QWEN)\.md$/.test(rel) || /^LICEN[CS]E/i.test(path.basename(rel));

const item = (root, abs, st = fs.statSync(abs), apps = []) => {
  const rel = posix(path.relative(root, abs)), name = path.basename(abs), kind = kindOf(name);
  const it = { path: rel, name, folder: posix(path.dirname(rel)).replace(/^\.$/, ''), kind, origin: originOf(rel, apps), size: st.size, modified: Math.round(st.mtimeMs) };
  if (kind === 'doc') it.type = DOC_TYPE[extOf(name)];
  if (kind === 'image' || /\.drawio\.svg$/i.test(name)) { const d = dimensions(abs, st); if (d) { it.w = d[0]; it.h = d[1]; } }
  if (/^(planner|pocket)\//.test(rel)) it.locked = true;
  return it;
};

/** Todas las imágenes, vídeos, audios, diagramas y documentos del proyecto, lo más nuevo primero. */
export function listMedia(root, { apps = [] } = {}) {
  const out = [], runtime = /^workspace\/[^/]+$/;
  const inApp = (rel) => apps.some((a) => rel === a.dir || rel.startsWith(`${a.dir}/`) || a.dir.startsWith(`${rel}/`));
  const walk = (dir, rel, depth) => {
    if (out.length >= MAX_LIST || depth > 12) return;
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (out.length >= MAX_LIST) return;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        // En workspace/<ws> hay copias generadas para cada asistente: solo interesan sus apps.
        if (e.name.startsWith('.') || SKIP.has(e.name) || r === 'pocket' || (runtime.test(rel) && !inApp(r))) continue;
        walk(path.join(dir, e.name), r, depth + 1);
      } else if (e.isFile() && !e.name.startsWith('.') && !runtime.test(rel)) {
        const kind = kindOf(e.name);
        if (!kind || (kind === 'doc' && placed(r)) || PROTECTED.some((re) => re.test(r))) continue;
        try { out.push(item(root, path.join(dir, e.name), undefined, apps)); } catch { /* se ha borrado entre medias */ }
      }
    }
  };
  walk(root, '', 0);
  out.sort((a, b) => b.modified - a.modified);
  return { items: out, folders: folders(root, out, apps), truncated: out.length >= MAX_LIST, save: { media: defaultFolder(root), diagrams: defaultFolder(root, 'diagrams') } };
}
/** Carpetas donde tiene sentido guardar: las que ya tienen medios, la de por defecto y las habituales de cada app. */
function folders(root, items, apps) {
  const n = new Map([[defaultFolder(root), 0]]);
  for (const it of items) if (!it.locked && it.folder && (it.kind !== 'doc' || it.type !== 'markdown')) n.set(it.folder, (n.get(it.folder) || 0) + 1);
  for (const base of ['', ...apps.map((a) => `${a.dir}/`)]) for (const f of ['docs', 'public', 'src/assets', 'assets', 'static']) if (exists(path.join(root, base, f))) n.set(`${base}${f}`, n.get(`${base}${f}`) || 0);
  return [...n].map(([path, count]) => ({ path, count, origin: originOf(`${path}/x`, apps) })).sort((a, b) => a.path.localeCompare(b.path));
}

/** Guarda una imagen que llega como data URL (capturas, conversiones). */
export function saveDataUrl(root, { folder = '', name, data }) {
  const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(data || ''));
  const ext = m && MIME_EXT[m[1]];
  if (!ext) throw new NecoError('Solo se guardan imágenes PNG, JPG, WebP, GIF, SVG o AVIF');
  const dir = folderIn(root, folder);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, freeName(dir, cleanName(name || 'imagen', ext)));
  fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
  return item(root, file);
}

/**
 * Sube un fichero tal cual (el cuerpo de la petición), sin pasar por JSON: caben vídeos. Con `path` se guarda encima
 * de uno que ya está (el editor de imágenes); se escribe aparte y se cambia al final, para no dejar uno a medias.
 */
export async function upload(root, req, { folder = '', name, path: over }) {
  const over0 = over ? ownPath(root, over) : null, file0 = over0 ? path.basename(over0) : String(name || '');
  const ext = extOf(file0);
  if (!EXT_KIND[ext]) throw new NecoError(`«${file0}» no es una imagen, un vídeo, un audio ni un documento que se pueda guardar aquí`);
  if (Number(req.headers['content-length'] || 0) > MAX_UPLOAD) throw new NecoError('El fichero pasa de 200 MB');
  const dir = over0 ? path.dirname(over0) : folderIn(root, folder);
  fs.mkdirSync(dir, { recursive: true });
  const file = over0 || path.join(dir, freeName(dir, cleanName(file0, ext))), part = path.join(dir, `.${path.basename(file)}.${process.pid}.part`);
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size > MAX_UPLOAD) req.destroy(new NecoError('El fichero pasa de 200 MB')); });
  try { await pipeline(req, fs.createWriteStream(part)); fs.renameSync(part, file); }
  catch (e) { fs.rmSync(part, { force: true }); throw e instanceof NecoError ? e : new NecoError('La subida se ha cortado'); }
  return item(root, file);
}

export function renameMedia(root, from, to) {
  const src = ownPath(root, from);
  if (!exists(src)) throw new NecoError(`No existe ${from}`);
  const ext = /\.drawio\.svg$/i.test(src) ? 'drawio.svg' : path.extname(src).slice(1);
  const name = cleanName(String(to || '').replace(/\.drawio$/i, ''), ext);
  const dest = path.join(path.dirname(src), name);
  if (dest === src) return item(root, src);
  if (exists(dest) && dest.toLowerCase() !== src.toLowerCase()) throw new NecoError(`Ya hay un ${name} en esa carpeta`);
  fs.renameSync(src, dest);
  return item(root, dest);
}
/** Lo lleva a otra carpeta del proyecto. */
export function moveMedia(root, from, folder) {
  const src = ownPath(root, from), dir = folderIn(root, folder);
  if (!exists(src)) throw new NecoError(`No existe ${from}`);
  if (path.dirname(src) === dir) return item(root, src);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, freeName(dir, path.basename(src)));
  fs.renameSync(src, dest);
  return item(root, dest);
}

export function removeMedia(root, rel) {
  const f = ownPath(root, rel);
  if (!exists(f) || !fs.statSync(f).isFile()) throw new NecoError(`No existe ${rel}`);
  fs.rmSync(f);
}

/** El texto de un documento de texto (Markdown, CSV, TXT), para leerlo aquí. */
export function readText(root, rel) {
  const f = mediaPath(root, rel);
  if (!['md', 'mdx', 'txt', 'csv', 'tsv'].includes(extOf(f)) || !exists(f)) throw new NecoError(`${rel} no es un documento de texto`);
  const st = fs.statSync(f);
  if (st.size > 2 * 1024 * 1024) throw new NecoError('Es demasiado grande para verlo aquí (más de 2 MB)');
  return { ...item(root, f, st), text: fs.readFileSync(f, 'utf8') };
}

/* ---------- diagramas ---------- */
const EMPTY_DIAGRAM = '<mxfile><diagram name="Página 1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';

export function newDiagram(root, name, folder) {
  const dir = folderIn(root, folder, 'diagrams');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, freeName(dir, cleanName(String(name || 'diagrama').replace(/\.drawio(\.svg)?$/i, ''), 'drawio')));
  fs.writeFileSync(file, EMPTY_DIAGRAM);
  return item(root, file);
}

export function readDiagram(root, rel) {
  const f = mediaPath(root, rel);
  if (!isDiagram(f) || !exists(f)) throw new NecoError(`No existe el diagrama ${rel}`);
  const text = fs.readFileSync(f, 'utf8');
  // Un .drawio.svg lleva el diagrama en su atributo content (escapado como HTML): se le pasa a draw.io el XML.
  const svg = /\.svg$/i.test(f) && /<svg[^>]*\scontent="([^"]*)"/i.exec(text);
  return { ...item(root, f), content: svg ? unescapeXml(svg[1]) : text };
}
const unescapeXml = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[\da-f]+);/gi, (m, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e.toLowerCase()]
  ?? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));

/**
 * Guarda lo que devuelve draw.io: el SVG con el diagrama dentro (xmlsvg, en data URL) o el XML. Un .drawio que se
 * guarda con SVG pasa a ser .drawio.svg (y se borra el .drawio): así el diagrama se ve como imagen en cualquier sitio.
 */
export function saveDiagram(root, rel, { svg, xml }) {
  let f = ownPath(root, rel);
  if (!isDiagram(f) || !exists(f)) throw new NecoError(`No existe el diagrama ${rel}`);
  if (svg) {
    const m = /^data:image\/svg\+xml;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(svg));
    const text = m ? Buffer.from(m[1], 'base64').toString('utf8') : String(svg);
    if (!/^\s*(<\?xml[^>]*>\s*)?(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(text) || !/content="/.test(text)) throw new NecoError('draw.io no ha devuelto un SVG con el diagrama dentro');
    if (!/\.drawio\.svg$/i.test(f)) { const old = f; f = `${f}.svg`; if (exists(f)) throw new NecoError(`Ya existe ${path.basename(f)}`); fs.writeFileSync(f, text); fs.rmSync(old); }
    else fs.writeFileSync(f, text);
  } else {
    if (!/^\s*<(mxfile|mxGraphModel)[\s>]/.test(String(xml || ''))) throw new NecoError('Eso no es un diagrama de draw.io');
    if (/\.drawio\.svg$/i.test(f)) throw new NecoError('Este diagrama se guarda como SVG');
    fs.writeFileSync(f, String(xml));
  }
  return item(root, f);
}
