// La documentación de Necodemicon: las guías de website/docs (y su traducción, en website/docs-<idioma>, con los mismos
// ficheros), que van dentro del paquete y se sirven en /docs en el idioma de los ajustes.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { NecoError, exists, parseFrontmatter, readText } from './util.js';
import { PKG_ROOT } from './resources.js';
import { VERSION } from './version.js';
import { currentLang, helpText } from './i18n.js';

const SITE = path.join(PKG_ROOT, 'website');
/** Las capturas de las guías. */
export const HELP_IMG = path.join(SITE, 'static', 'img');
export const REPO = 'https://github.com/Indenaiten/necodemicon';
/** El fichero de una guía; si no está traducida, el español. */
const fileOf = (id, lang) => [`docs-${lang}`, 'docs'].flatMap((d) => ['.md', '.mdx'].map((e) => path.join(SITE, d, ...id.split('/')) + e)).find(exists);

/** Lo que en la web son componentes de Docusaurus, en Markdown normal: las pestañas pasan a ser apartados. */
const plain = (body) => body.replace(/^import .*;\n/gm, '').replace(/^<\/?Tabs[^>]*>\n?/gm, '').replace(/^<\/TabItem>\n?/gm, '').replace(/^<TabItem[^>]*label="([^"]+)"[^>]*>/gm, '**$1**');

const guides = {};
/** Los apartados en su orden, con el título y de qué trata cada guía. */
async function load(lang = currentLang()) {
  if (guides[lang]) return guides[lang];
  const file = path.join(SITE, 'sidebars.js');
  if (!exists(file)) return (guides[lang] = []);
  const { default: bars } = await import(pathToFileURL(file).href);
  const read = (id) => {
    const f = fileOf(id, lang);
    if (!f) return null;
    const { data, body } = parseFrontmatter((readText(f, '') || '').replace(/\r\n/g, '\n'));
    return { id, title: String(data.title || id), description: String(data.description || ''), body: plain(body) };
  };
  const groups = [], loose = [];
  for (const x of Object.values(bars)[0]) {
    if (typeof x === 'string') loose.push(read(x));
    else groups.push({ name: helpText(x.label, lang), ...x.customProps, text: helpText(x.customProps?.text || '', lang), pages: x.items.map(read).filter(Boolean) });
  }
  return (guides[lang] = loose.some(Boolean) ? [{ name: helpText('Empezar', lang), pages: loose.filter(Boolean) }, ...groups] : groups);
}
export async function helpIndex() {
  return { repo: REPO, version: VERSION, groups: (await load()).map((g) => ({ ...g, pages: g.pages.map(({ body, ...p }) => p) })) };
}
export async function helpPage(id) {
  const all = (await load()).flatMap((g) => g.pages), at = all.findIndex((p) => p.id === id);
  if (at < 0) throw new NecoError('Esa guía no existe');
  const near = (p) => (p ? { id: p.id, title: p.title } : null);
  return { ...all[at], prev: near(all[at - 1]), next: near(all[at + 1]) };
}
const fold = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
/** El ancla de un título: la misma que pone el visor (web/js/md.js). */
const anchor = (s) => fold(s).replace(/[^\w\s-]/g, '').trim().replace(/[\s-]+/g, '-');
/** Una guía partida por sus títulos, para llevar al sitio exacto. */
const sections = (p) => (p.sections ||= p.body.split(/^(?=#{2,4} )/m).map((text) => {
  const title = /^#{2,4} +(.+?)\s*$/m.exec(text.split('\n')[0])?.[1] || '';
  return { title: title.replace(/[*`]/g, ''), anchor: title && anchor(title), text, find: fold(text) };
}));
/** Los apartados de las guías en los que salen todas las palabras (en él, en su título o en el de la guía), con el trozo donde aparecen. */
export async function helpSearch(q) {
  const words = fold(String(q || '')).split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  const hits = [];
  for (const p of (await load()).flatMap((g) => g.pages)) {
    const page = fold(p.title), found = [];
    for (const x of sections(p)) {
      if (!words.every((w) => page.includes(w) || x.find.includes(w))) continue;
      const head = fold(x.title), own = words.filter((w) => x.find.includes(w)).length;
      if (x.title && !own) continue; // solo coincide el título de la guía: basta con su principio
      const line = x.text.split('\n').find((l) => l.trim() && !/^(#|`|<|:|\|? ?-{3})/.test(l) && words.some((w) => fold(l).includes(w))) || (x.title ? x.text.split('\n').slice(1).find((l) => /^[\wÁÉÍÓÚáéíóúñ¿¡«*]/.test(l)) : p.description) || p.description;
      found.push({ id: p.id, title: p.title, section: x.title, anchor: x.anchor, text: line.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*(?:[-*]|\d+\.)\s|[*`|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200),
        score: words.reduce((n, w) => n + (page.includes(w) ? (x.title ? 10 : 60) : 0) + (head.includes(w) ? 40 : 0) + Math.min(10, x.find.split(w).length), 0) });
    }
    hits.push(...found.sort((a, b) => b.score - a.score).slice(0, 4));
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 24).map(({ score, ...h }) => h);
}
