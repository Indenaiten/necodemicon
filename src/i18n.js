// Idiomas. El código se escribe en español y no lleva nada especial: al servir el dashboard, los textos que hay en los
// fuentes (cadenas, plantillas y el texto entre etiquetas de html`…`) se cambian por los del diccionario del idioma.
// Como se traduce el código y no lo que sale por pantalla, lo que ha escrito el usuario no se toca nunca.
//   i18n/en_GB.json   { "Guardar": "Save", "Sin aplicar: {0}": "Not applied: {0}", "@web/js/list.js": { … } }
// Las secciones con @ valen solo para un fichero o una parte ("@src", "@planner": la web del planner; "@planner/dist": su
// programa) y mandan sobre lo general. En los programas solo se usan las secciones: ahí hay textos que se escriben en los ficheros del proyecto, que comparte un equipo con varios idiomas.
// "@data" son frases de los datos (marketplace, tipos de memoria): se cambian al enseñarlas, nunca en sus ficheros.
// {0}, {1}… son los huecos, en su orden: la traducción puede moverlos de sitio.
// Una palabra suelta en minúsculas puede ser un nombre interno ('nueva', 'historial'): solo se cambia si en el diccionario
// lleva un = delante ("=nueva"). Lo que hay entre etiquetas siempre es texto y no lo necesita.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as module from 'node:module';
import { fileURLToPath } from 'node:url';

export const LANGS = { es_ES: 'Español', en_GB: 'English' };
export const DEFAULT_LANG = 'es_ES';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DIR = path.join(ROOT, 'i18n');

const WORD = /[A-Za-zÀ-ÿ]/;
const NOUN = /(?:\bnoun: \[|\b(?:plural|count)\([^'"`]*, )$/;
const KEYWORD = /(?:^|[^\w$.])(?:return|typeof|case|in|of|delete|void|throw|new|else|do|await|yield)$/;

/** Lee JavaScript y devuelve un árbol: trozos de código tal cual, cadenas y plantillas (con sus huecos ya leídos). */
export function parse(src) {
  let i = 0;
  const code = (end) => {
    const out = []; let from = i, depth = 0, last = '';
    const flush = (to) => { if (to > from) out.push(src.slice(from, to)); };
    while (i < src.length) {
      const c = src[i];
      if (end && c === '}' && depth === 0) break;
      if (c === '{') depth++; else if (c === '}') depth--;
      if (c === '/' && src[i + 1] === '/') { const n = src.indexOf('\n', i); i = n < 0 ? src.length : n; continue; }
      if (c === '/' && src[i + 1] === '*') { const n = src.indexOf('*/', i + 2); i = n < 0 ? src.length : n + 2; continue; }
      if (c === '/' && (!last || /[=(,:[!&|?{};+\-*%~^<>]/.test(last) || KEYWORD.test(src.slice(Math.max(0, i - 12), i).trimEnd()))) {
        for (let set = false, j = i + 1; j < src.length; j++) {
          if (src[j] === '\\') j++; else if (src[j] === '[') set = true; else if (src[j] === ']') set = false; else if (src[j] === '/' && !set) { i = j + 1; break; } else if (src[j] === '\n') { i++; break; }
        }
        last = 'r'; continue;
      }
      if (c === "'" || c === '"') {
        flush(i); let j = i + 1; while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
        out.push({ kind: 'str', quote: c, raw: src.slice(i + 1, j) }); i = j + 1; from = i; last = 's'; continue;
      }
      if (c === '`') {
        flush(i); const tag = /([\w$.]+)$/.exec(src.slice(Math.max(0, i - 30), i))?.[1];
        out.push(template(tag === 'html' ? 'html' : tag && !/^(?:return|case|default|await|typeof|in|of)$/.test(tag) ? 'raw' : 'tpl')); from = i; last = 's'; continue;
      }
      if (!/\s/.test(c)) last = c;
      i++;
    }
    flush(i);
    return out;
  };
  const template = (kind) => {
    const chunks = [], holes = []; let from = ++i;
    for (;;) {
      const c = src[i];
      if (c == null) throw new Error('Plantilla sin cerrar');
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { chunks.push(src.slice(from, i++)); return { kind, chunks, holes }; }
      if (c === '$' && src[i + 1] === '{') { chunks.push(src.slice(from, i)); i += 2; holes.push(code(true)); from = ++i; continue; }
      i++;
    }
  };
  return code(false);
}

/** Trocea una plantilla html en etiquetas, atributos y textos. Cada parte: { text, as: 'code' | 'text' | 'attr' } con \0n\0 en los huecos. */
function pieces(chunks) {
  const s = chunks.map((c, n) => (n ? `\0${n - 1}\0` : '') + c).join(''), out = []; let i = 0, buf = '';
  const push = (text, as) => { if (text) out.push({ text, as }); };
  while (i < s.length) {
    if (s[i] === '<' && s.startsWith('<!--', i)) { push(buf, 'text'); buf = ''; const e = s.indexOf('-->', i); const n = e < 0 ? s.length : e + 3; push(s.slice(i, n), 'code'); i = n; continue; }
    if (s[i] !== '<') { buf += s[i++]; continue; }
    push(buf, 'text'); buf = '';
    let j = i + 1, code = '<';
    while (j < s.length && s[j] !== '>') {
      if (s[j] === '\0') { const e = s.indexOf('\0', j + 1) + 1; code += s.slice(j, e); j = e; continue; }
      if (s[j] === '"' || s[j] === "'") { const e = s.indexOf(s[j], j + 1); push(code + s[j], 'code'); push(s.slice(j + 1, e), 'attr'); code = s[j]; j = e + 1; continue; }
      code += s[j++];
    }
    push(`${code}>`, 'code'); i = j + 1;
  }
  push(buf, 'text');
  return out;
}

const cook = (raw) => raw.replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|(\r?\n)|([^]))/gi, (_, a, b, c, nl, ch) => (a || b || c ? String.fromCodePoint(parseInt(a || b || c, 16)) : nl ? '' : ({ n: '\n', t: '\t', r: '\r', 0: '\0' })[ch] ?? ch));
const cookText = (raw) => raw.replace(/\\([`$\\])/g, '$1');

/** Los huecos \0n\0 de un trozo, numerados desde 0 según aparecen: la clave no depende de lo que haya antes. */
function keyed(text) { const ids = []; return { key: text.replace(/\0(\d+)\0/g, (_, n) => { ids.push(+n); return `{${ids.length - 1}}`; }), ids }; }

/**
 * Recorre los textos de un fuente. `each({ key, as, loose })` devuelve la traducción o undefined para dejarlo como está.
 * as: 'str' (cadena o plantilla suelta, y atributos), 'noun' (lo que cuentan plural() y los noun de las listas: siempre se ve)
 * o 'text' (entre etiquetas). loose: lleva espacios a los lados, así que es parte de una frase y no un nombre interno.
 */
export function rewrite(src, each) {
  const swap = (text, as, esc, uncook) => {
    const lead = /^\s*/.exec(text)[0], core = text.slice(lead.length).trimEnd(), tail = text.slice(lead.length + core.length);
    const { key, ids } = keyed(core), k = uncook(key);
    if (!WORD.test(k.replace(/\{\d+\}/g, ''))) return text;
    const to = each({ key: k, as, loose: !!(lead || tail) });
    if (to == null || to === k) return text;
    return lead + esc(to).replace(/\{(\d+)\}/g, (all, n) => (ids[n] === undefined ? all : `\0${ids[n]}\0`)) + tail;
  };
  const plain = (s) => s.replace(/\r/g, '\\r').replace(/\x1b/g, '\\x1b'), tplEsc = (s) => plain(s.replace(/[`\\]/g, '\\$&').replace(/\$\{/g, '\\${'));
  const show = (nodes) => nodes.map((n, at) => {
    if (typeof n === 'string') return n;
    const before = nodes[at - 1], noun = NOUN.test(before) || (before === ', ' && NOUN.test(nodes[at - 3]));
    if (n.kind === 'str') { const q = n.quote; return q + swap(n.raw, noun ? 'noun' : 'str', (s) => plain(s.replace(/\\/g, '\\\\').replaceAll(q, `\\${q}`).replace(/\n/g, '\\n')), cook) + q; }
    const holes = n.holes.map(show), whole = n.chunks.map((c, k) => (k ? `\0${k - 1}\0` : '') + c).join('');
    const text = n.kind === 'raw' ? whole : n.kind === 'tpl' ? swap(whole, 'str', tplEsc, cook)
      : pieces(n.chunks).map((p) => (p.as === 'code' ? p.text : swap(p.text, p.as === 'attr' ? 'str' : 'text', tplEsc, cookText))).join('');
    return `\`${text.replace(/\0(\d+)\0/g, (_, k) => `\${${holes[k]}}`)}\``;
  }).join('');
  return show(parse(src));
}

/* ---------- diccionarios ---------- */
let speaks = DEFAULT_LANG;
const books = new Map();
/** Diccionario de un idioma, o null si es el de los fuentes. Se vuelve a leer si cambia el fichero. */
export function dictionary(lang) {
  if (lang === DEFAULT_LANG || !Object.hasOwn(LANGS, lang)) return null;
  const f = path.join(DIR, `${lang}.json`), old = books.get(lang);
  let at; try { at = fs.statSync(f).mtimeMs; } catch { return null; }
  if (old?.at === at) return old;
  const book = { lang, at, texts: JSON.parse(fs.readFileSync(f, 'utf8')) };
  books.set(lang, book);
  return book;
}

/** El fichero desde la raíz de Necodemicon y con «/»: así se llaman las secciones del diccionario. */
export const relative = (file) => path.relative(ROOT, file).split(path.sep).join('/');
/** Un texto largo, línea a línea (la ayuda de la consola): los huecos de cada línea se numeran desde 0. */
const byLines = (text, find) => text.split('\n').map((l) => {
  const ids = [], key = l.trim().replace(/\{(\d+)\}/g, (_, n) => `{${ids.push(n) - 1}}`), to = key && find({ key, as: 'text' });
  return to ? /^\s*/.exec(l)[0] + to.replace(/\{(\d+)\}/g, (_, n) => `{${ids[n]}}`) : l;
}).join('\n');
/** Busca la traducción de un texto de ese fichero: primero en su sección, después en la de su parte y al final en lo general. */
export function lookup(book, rel) {
  const part = /^planner\/dist\/(?!web\/)/.test(rel) ? '@planner/dist' : `@${rel.split('/')[0]}`, own = [book.texts[`@${rel}`], book.texts[part]].filter(Boolean), all = part === '@src' || part === '@bin' || part === '@planner/dist' ? null : book.texts;
  const find = ({ key, as, loose }) => {
    const single = as === 'str' && /^[a-záéíóúñü]+$/.test(key), k = single ? `=${key}` : key;
    for (const s of own) if (typeof s[k] === 'string') return s[k]; else if (single && loose && typeof s[key] === 'string') return s[key];
    if (all && !(single && part === '@planner')) { if (typeof all[k] === 'string') return all[k]; if (single && loose && typeof all[key] === 'string') return all[key]; }
    return key.includes('\n') && book.texts[`@${rel}`]?.['\n'] ? byLines(key, find) : undefined;
  };
  return find;
}

/** Lo que se ve de los datos de Necodemicon: descripciones del marketplace, categorías, formularios de la memoria… */
const SHOWN = new Set(['description', 'requires', 'login', 'connection', 'notes', 'category', 'license', 'title', 'label', 'intro', 'saved', 'placeholder', 'submit']);
/**
 * Los datos que manda el servidor, con sus textos en ese idioma. Solo cambia frases enteras de la sección «@data» (lo que trae
 * Necodemicon), y un título de una sola palabra no se toca: podría ser de una pieza del usuario.
 */
export function shown(value, lang) {
  const texts = dictionary(lang)?.texts['@data'];
  const walk = (v, k) => {
    if (typeof v === 'string') return SHOWN.has(k) && Object.hasOwn(texts, v) && (k !== 'title' || v.includes(' ')) ? texts[v] : v;
    if (Array.isArray(v)) return v.map((x) => walk(x, k));
    return v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, walk(b, a)])) : v;
  };
  return texts ? walk(value, '') : value;
}
/** Una frase de Necodemicon en el idioma con el que arrancó la consola. */
export const phrase = (text) => dictionary(speaks)?.texts['@data']?.[text] || text;
/** El nombre de un apartado de la Ayuda y de qué trata (website/sidebars.js). */
export const helpText = (text, lang) => dictionary(lang)?.texts['@help']?.[text] || text;

/** El nombre que se enseña de un estado, tipo, prioridad o vista del tablero de los que vienen de serie. */
export const boardName = (text, lang) => dictionary(lang)?.texts['@planner/names']?.[text] ?? text;

const done = new Map();
/** Un fichero del programa en ese idioma: { body, etag }, o null si se sirve tal cual. Guarda lo ya traducido. */
export function translated(file, lang) {
  const book = dictionary(lang), ext = path.extname(file);
  if (!book || !['.js', '.html', '.webmanifest'].includes(ext)) return null;
  const st = fs.statSync(file), etag = `"${lang}-${book.at.toString(36)}-${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`, old = done.get(file);
  if (old?.etag === etag) return old;
  const src = fs.readFileSync(file, 'utf8'), find = lookup(book, relative(file));
  const body = ext === '.js' ? rewrite(src, find)
    : src.replace(/lang="es"/, `lang="${lang.replace('_', '-')}"`).replace(/(>|": ")([^<>"\n]+)(?=<|")/g, (all, open, text) => { const to = find({ key: text, as: 'text' }); return to ? open + to : all; });
  const out = { body, etag };
  done.set(file, out);
  return out;
}

/* ---------- el propio programa ---------- */
/** El idioma de este ordenador: NECO_LANG o el de los ajustes. Lee el fichero sin pasar por home.js, que ya llevaría sus textos. */
export function currentLang() {
  if (Object.hasOwn(LANGS, process.env.NECO_LANG || '')) return process.env.NECO_LANG;
  try { const l = JSON.parse(fs.readFileSync(path.join(process.env.NECO_HOME || path.join(os.homedir(), '.necodemicon'), 'settings.json'), 'utf8')).lang; return Object.hasOwn(LANGS, l) ? l : DEFAULT_LANG; } catch { return DEFAULT_LANG; }
}
/** Traduce lo que se cargue de src/ y del planner a partir de ahora (con un gancho de carga de Node). En español no hace nada. */
export function speak(lang = currentLang()) {
  if (!dictionary(lang)?.texts['@src']) return false;
  speaks = lang;
  if (module.registerHooks) { initialize({ lang }); module.registerHooks({ load: (url, context, next) => speaking(url, next(url, context)) }); } else module.register('./i18n.js', import.meta.url, { data: { lang } });
  return true;
}
let spoken = null;
/** El idioma con el que arrancó el programa: el de los ajustes puede haber cambiado después. */
export const spokenLang = () => speaks;
const OWN = ['./', '../planner/dist/'].map((d) => new URL(d, import.meta.url).href);
const speaking = (url, r) => {
  if (!OWN.some((d) => url.startsWith(d)) || !r.source || r.format !== 'module') return r;
  try { return { ...r, source: rewrite(typeof r.source === 'string' ? r.source : Buffer.from(r.source).toString('utf8'), lookup(spoken, relative(fileURLToPath(url)))) }; } catch { return r; }
};
/** Con Node 20, este mismo fichero es el gancho: lo carga en otro hilo y llama a estas dos funciones. */
export function initialize({ lang }) { spoken = dictionary(lang); }
export const load = async (url, context, next) => speaking(url, await next(url, context));
