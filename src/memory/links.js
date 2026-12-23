// Grafo de una memoria para la vista estilo Obsidian: nodos (páginas, hechos, decisiones o entidades) y los enlaces
// entre ellos. Las memorias en markdown se enlazan con [[nombre]] o con enlaces relativos a otros .md; los enlaces a
// páginas que no existen se devuelven como nodos `missing` (en Obsidian salen apagados).
import path from 'node:path';
import { parseFrontmatter, readText } from '../util.js';

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const keyOf = (s) => fold(s).replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
const WIKI = /\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;
const MD = /\]\(([^)\s]+)\)/g;

/** Título: el del frontmatter, el primer encabezado o el nombre del fichero. */
export function pageTitle(file, text) {
  const { data, body } = parseFrontmatter(text);
  return String(data.title || /^#\s+(.+)$/m.exec(body)?.[1] || path.basename(file).replace(/\.mdx?$/, ''));
}

/** A qué página lleva un enlace: ruta relativa (con extensión) o nombre ([[…]]). */
export function resolveLink(files, from, to) {
  let t = to.replace(/#.*$/, '');
  try { t = decodeURI(t); } catch { /* se queda como está */ }
  if (!t) return null;
  if (/\.\w+$/.test(t)) {
    const at = from.split('/').slice(0, -1);
    for (const s of t.split('/')) if (s === '..') at.pop(); else if (s !== '.') at.push(s);
    return files.find((f) => f === at.join('/')) || files.find((f) => f === t) || files.find((f) => f.endsWith(`/${t.split('/').pop()}`)) || null;
  }
  const k = keyOf(t);
  return files.find((f) => keyOf(f.split('/').pop().replace(/\.md$/, '')) === k) || null;
}

/** Enlaces que salen de un texto markdown (sin contar el código). */
export function linksIn(text) {
  const clean = String(text || '').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const out = [];
  for (const m of clean.matchAll(WIKI)) out.push({ to: m[1].trim(), wiki: true });
  for (const m of clean.matchAll(MD)) if (!/^[a-z]+:|^#|^\//i.test(m[1]) && /\.md(#|$)/i.test(m[1])) out.push({ to: m[1] });
  return out;
}

/**
 * Grafo de páginas markdown. `group(file, data)` da el grupo de cada página (su color en la vista) y `extra(file, data)`
 * enlaces que no están en el texto (por ejemplo, a qué decisión sustituye una decisión).
 */
export function pageGraph(dir, files, { group = () => 'Páginas', extra = () => [], hub = [], title = () => null } = {}) {
  const nodes = new Map(), links = new Map();
  // Con dirección (para «enlazan aquí»): si ya está el contrario, el enlace es de ida y vuelta.
  const link = (source, target, label) => {
    if (!target || source === target) return;
    const back = links.get(`${target}\0${source}`);
    if (back) { back.both = true; return; }
    const id = `${source}\0${target}`;
    if (!links.has(id)) links.set(id, { source, target, ...(label ? { label } : {}) });
  };
  for (const f of files) {
    const text = readText(path.join(dir, f), '');
    const { data, body } = parseFrontmatter(text);
    nodes.set(f, { id: f, label: title(f) || pageTitle(f, text), group: group(f, data), ...(hub.includes(f) ? { hub: true } : {}) });
    for (const l of linksIn(body)) {
      const to = resolveLink(files, f, l.to);
      if (to) link(f, to);
      else if (l.wiki) {
        const id = `?${keyOf(l.to)}`;
        if (!nodes.has(id)) nodes.set(id, { id, label: l.to, group: 'Sin crear', missing: true });
        link(f, id);
      }
    }
    for (const e of extra(f, data)) link(f, resolveLink(files, f, e.to) || e.to, e.label);
  }
  return finish([...nodes.values()], [...links.values()].filter((l) => nodes.has(l.source) && nodes.has(l.target)));
}

/** Grafo de entidades y relaciones (formato del servidor MCP de memoria). */
export function entityGraph({ entities, relations }) {
  const nodes = new Map(entities.map((e) => [e.name, { id: e.name, label: e.name, group: e.entityType || 'Entidad', detail: e.observations.slice(0, 60) }]));
  const links = [];
  for (const r of relations) {
    for (const n of [r.from, r.to]) if (!nodes.has(n)) nodes.set(n, { id: n, label: n, group: 'Sin crear', missing: true });
    links.push({ source: r.from, target: r.to, label: r.relationType });
  }
  return finish([...nodes.values()], links);
}

/** Grado de cada nodo (su tamaño en la vista) y los grupos, en orden de tamaño. */
function finish(nodes, links) {
  const degree = new Map();
  for (const l of links) for (const n of [l.source, l.target]) degree.set(n, (degree.get(n) || 0) + 1);
  for (const n of nodes) n.degree = degree.get(n.id) || 0;
  const groups = [...nodes.reduce((m, n) => m.set(n.group, (m.get(n.group) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  return { nodes, links, groups };
}
