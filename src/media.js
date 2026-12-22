// Medios del proyecto: imágenes, vídeos y audio en media/ y diagramas de draw.io en diagrams/, las dos en la raíz y
// con el git del proyecto. Las capturas del dashboard van a media/capturas/. Los diagramas se guardan como .drawio.svg:
// una imagen SVG que lleva dentro el diagrama, así que se ve en un README y se vuelve a abrir en draw.io para cambiarla.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { NecoError, exists, isInside } from './util.js';

export const MEDIA_DIR = 'media';
export const DIAGRAM_DIR = 'diagrams';
const KINDS = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'bmp', 'ico'],
  video: ['mp4', 'webm', 'mov', 'm4v', 'ogv'],
  audio: ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'flac'],
};
const EXT_KIND = Object.fromEntries(Object.entries(KINDS).flatMap(([k, list]) => list.map((e) => [e, k])));
const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif' };
export const MAX_UPLOAD = 200 * 1024 * 1024;
const MAX_LIST = 3000;

const posix = (p) => p.split(path.sep).join('/');
const isDiagram = (name) => /\.drawio(\.svg)?$/i.test(name);
const kindOf = (name) => (isDiagram(name) ? 'diagram' : EXT_KIND[path.extname(name).slice(1).toLowerCase()] || null);

/** Un nombre de fichero seguro: sin rutas, sin caracteres raros y con la extensión dada. */
function cleanName(name, ext) {
  const base = String(name || '').normalize('NFC').replace(/\.[a-z][a-z0-9]{1,4}$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/^[.\s-]+|[.\s-]+$/g, '').slice(0, 90);
  return `${base || 'archivo'}.${ext}`;
}
/** Un nombre que no pisa a otro: captura.png, captura-2.png… */
function freeName(dir, file) {
  const ext = /\.drawio\.svg$/i.test(file) ? '.drawio.svg' : path.extname(file), base = file.slice(0, file.length - ext.length);
  let out = file;
  for (let i = 2; exists(path.join(dir, out)); i++) out = `${base}-${i}${ext}`;
  return out;
}
/** Una carpeta dentro de media/ (o diagrams/): «capturas», «web/iconos»… */
function folderIn(root, top, folder = '') {
  const base = path.join(root, top);
  const dir = path.resolve(base, String(folder || '').replace(/^[/\\]+/, ''));
  if (!isInside(base, dir) && dir !== base) throw new NecoError('Esa carpeta está fuera de los medios del proyecto');
  return dir;
}
/** Una ruta relativa a la raíz que tiene que estar dentro de media/ o diagrams/. */
export function mediaPath(root, rel) {
  const abs = path.resolve(root, String(rel || ''));
  if (![MEDIA_DIR, DIAGRAM_DIR].some((top) => isInside(path.join(root, top), abs))) throw new NecoError('Ese fichero no es de los medios del proyecto');
  return abs;
}

const item = (root, abs, st = fs.statSync(abs)) => {
  const rel = posix(path.relative(root, abs)), name = path.basename(abs);
  return { path: rel, name, folder: posix(path.dirname(path.relative(path.join(root, rel.split('/')[0]), abs))).replace(/^\.$/, ''), kind: kindOf(name), size: st.size, modified: Math.round(st.mtimeMs) };
};

/** Todo lo de media/ y diagrams/, lo más nuevo primero. */
export function listMedia(root) {
  const out = [];
  const walk = (dir, depth) => {
    if (out.length >= MAX_LIST || depth > 6 || !exists(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs, depth + 1);
      else if (e.isFile() && kindOf(e.name)) { out.push(item(root, abs)); if (out.length >= MAX_LIST) return; }
    }
  };
  walk(path.join(root, MEDIA_DIR), 0);
  walk(path.join(root, DIAGRAM_DIR), 0);
  out.sort((a, b) => b.modified - a.modified);
  const folders = [...new Set(out.filter((x) => x.kind !== 'diagram' && x.folder).map((x) => x.folder))].sort();
  return { items: out, folders, truncated: out.length >= MAX_LIST, dir: MEDIA_DIR, diagrams: DIAGRAM_DIR };
}

/** Guarda una imagen que llega como data URL (capturas, conversiones). */
export function saveDataUrl(root, { folder = '', name, data }) {
  const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(data || ''));
  const ext = m && MIME_EXT[m[1]];
  if (!ext) throw new NecoError('Solo se guardan imágenes PNG, JPG, WebP, GIF, SVG o AVIF');
  const dir = folderIn(root, MEDIA_DIR, folder);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, freeName(dir, cleanName(name || 'imagen', ext)));
  fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
  return item(root, file);
}

/** Sube un fichero tal cual (el cuerpo de la petición), sin pasar por JSON: caben vídeos. */
export async function upload(root, req, { folder = '', name }) {
  const ext = path.extname(String(name || '')).slice(1).toLowerCase();
  if (!EXT_KIND[ext]) throw new NecoError(`«${name}» no es una imagen, un vídeo ni un audio que se pueda guardar aquí`);
  if (Number(req.headers['content-length'] || 0) > MAX_UPLOAD) throw new NecoError('El fichero pasa de 200 MB');
  const dir = folderIn(root, MEDIA_DIR, folder);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, freeName(dir, cleanName(name, ext)));
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size > MAX_UPLOAD) req.destroy(new NecoError('El fichero pasa de 200 MB')); });
  try { await pipeline(req, fs.createWriteStream(file)); }
  catch (e) { fs.rmSync(file, { force: true }); throw e instanceof NecoError ? e : new NecoError('La subida se ha cortado'); }
  return item(root, file);
}

export function renameMedia(root, from, to) {
  const src = mediaPath(root, from);
  if (!exists(src)) throw new NecoError(`No existe ${from}`);
  const ext = /\.drawio\.svg$/i.test(src) ? 'drawio.svg' : path.extname(src).slice(1);
  const name = cleanName(String(to || '').replace(/\.drawio$/i, ''), ext);
  const dest = path.join(path.dirname(src), name);
  if (dest === src) return item(root, src);
  if (exists(dest)) throw new NecoError(`Ya hay un ${name} en esa carpeta`);
  fs.renameSync(src, dest);
  return item(root, dest);
}

export function removeMedia(root, rel) {
  const f = mediaPath(root, rel);
  if (!exists(f) || !fs.statSync(f).isFile()) throw new NecoError(`No existe ${rel}`);
  fs.rmSync(f);
}

/* ---------- diagramas ---------- */
const EMPTY_DIAGRAM = '<mxfile><diagram name="Página 1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';

export function newDiagram(root, name) {
  const dir = folderIn(root, DIAGRAM_DIR);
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
  let f = mediaPath(root, rel);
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
