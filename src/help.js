// La ayuda del dashboard: las mismas guías que la web de documentación (website/docs), que van dentro del paquete.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { NecoError, exists, parseFrontmatter, readText } from './util.js';
import { PKG_ROOT } from './resources.js';

const SITE = path.join(PKG_ROOT, 'website');
export const REPO = 'https://github.com/Indenaiten/necodemicon';
const fileOf = (id) => ['.md', '.mdx'].map((e) => path.join(SITE, 'docs', ...id.split('/')) + e).find(exists);

/** Lo que en la web son componentes de Docusaurus, en Markdown normal: las pestañas pasan a ser apartados. */
const plain = (body) => body.replace(/^import .*;\n/gm, '').replace(/^<\/?Tabs[^>]*>\n?/gm, '').replace(/^<\/TabItem>\n?/gm, '').replace(/^<TabItem[^>]*label="([^"]+)"[^>]*>/gm, '**$1**');

let guides = null;
/** Los apartados en su orden, con el título y de qué trata cada guía. */
async function load() {
  if (guides) return guides;
  const file = path.join(SITE, 'sidebars.js');
  if (!exists(file)) return (guides = []);
  const { default: bars } = await import(pathToFileURL(file).href);
  const read = (id) => {
    const f = fileOf(id);
    if (!f) return null;
    const { data, body } = parseFrontmatter((readText(f, '') || '').replace(/\r\n/g, '\n'));
    return { id, title: String(data.title || id), description: String(data.description || ''), body: plain(body) };
  };
  const groups = [], loose = [];
  for (const x of Object.values(bars)[0]) {
    if (typeof x === 'string') loose.push(read(x));
    else groups.push({ name: x.label, pages: x.items.map(read).filter(Boolean) });
  }
  return (guides = [{ name: 'Empezar', pages: loose.filter(Boolean) }, ...groups]);
}
export async function helpIndex() {
  return { repo: REPO, groups: (await load()).map((g) => ({ name: g.name, pages: g.pages.map(({ body, ...p }) => p) })) };
}
export async function helpPage(id) {
  const all = (await load()).flatMap((g) => g.pages), at = all.findIndex((p) => p.id === id);
  if (at < 0) throw new NecoError('Esa guía no existe');
  const near = (p) => (p ? { id: p.id, title: p.title } : null);
  return { ...all[at], prev: near(all[at - 1]), next: near(all[at + 1]) };
}
const fold = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
/** Guías en las que salen todas las palabras, con el trozo donde aparecen. */
export async function helpSearch(q) {
  const words = fold(String(q || '')).split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  const hits = [];
  for (const p of (await load()).flatMap((g) => g.pages)) {
    const title = fold(p.title), text = fold(p.body);
    if (!words.every((w) => title.includes(w) || text.includes(w))) continue;
    const line = p.body.split('\n').find((l) => !/^[#`|<:]/.test(l) && words.some((w) => fold(l).includes(w))) || p.description;
    hits.push({ id: p.id, title: p.title, text: line.replace(/[*`[\]]|\([^)]*\)/g, '').trim().slice(0, 200), score: words.reduce((n, w) => n + (title.includes(w) ? 50 : 0) + Math.min(20, text.split(w).length), 0) });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 20).map(({ score, ...h }) => h);
}
