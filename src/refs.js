// El planner como centro: un ticket enlaza con cualquier cosa del proyecto (una página, una nota, una app, un servicio,
// una API, una pieza del catálogo, una skill, un diseño…), y cada una sabe qué tickets la tratan.
//
// En el ticket se guarda una lista `refs` de textos «tipo:id», legibles y estables en git:
//   doc:docs/rfc/pagos.md   note:Arquitectura/Pagos   app:web   service:postgres   api:apps/api/openapi.yaml
//   piece:component:data-table   skill:write-tests   agent:architect   site:guia-de-pagos   media:media/x.png
//   url:https://design.penpot.app/…
import fs from 'node:fs';
import path from 'node:path';
import { NecoError, exists, listDir, parseFrontmatter, readText } from './util.js';
import { ROOT_WS, loadManifest } from './manifest.js';
import { resolveResources } from './resources.js';
import { contentDir, docSets, listPages } from './docs.js';
import * as notebook from './notebook.js';
import { listPocket } from './pocket.js';
import { appList } from './workspace.js';
import { ownServices, projectServices, serviceCatalog } from './services.js';
import { findSpecs } from './openapi.js';
import { listMedia } from './media.js';
import { overview as catalogOverview } from './catalog.js';
import { hasPlanner, openPlanner, plannerDir } from './planner.js';

export const REF = /^[a-z]+:\S.{0,499}$/;
/** Tipos, en el orden en que se ofrecen: nombre y dónde se abren en el dashboard. */
export const REF_KINDS = { doc: 'Documentación', note: 'Notebook', app: 'Apps', api: 'API', service: 'Servicios', piece: 'Catálogo', skill: 'Skills', agent: 'Agentes', site: 'Pocket', media: 'Medios', url: 'Enlaces' };

const seg = (s) => s.split('/').map(encodeURIComponent).join('/');
const posix = (p) => p.split(path.sep).join('/');
/** Cada fuente devuelve { id, kind, title, detail, view (ruta en el dashboard), read (cómo lo lee la IA) }. Las que fallan no tumban a las demás. */
const SOURCES = {
  doc: (root) => {
    const main = posix(path.relative(root, contentDir(root)));
    return [...listPages(root).map((p) => ({ id: p.path, title: p.title, detail: p.path, view: `docs/${seg(p.path.slice(main.length + 1))}`, read: `lee ${p.path}` })),
      // La de cada app o repositorio: su README y sus carpetas de documentación.
      ...docSets(root).filter((s) => !s.main).flatMap((s) => s.pages.map((f) => { const file = s.dir === '.' ? f : `${s.dir}/${f}`; return { id: file, title: `${s.name} · ${f.replace(/\.mdx?$/, '')}`, detail: file, view: `docs/${seg(f)}?set=${encodeURIComponent(s.id)}`, read: `lee ${file}` }; }))];
  },
  note: (root) => {
    if (!exists(path.join(root, notebook.NOTEBOOK_DIR))) return [];
    const all = (l) => l.flatMap((x) => [x, ...all(x.children)]);
    return all(notebook.tree(root).pages).map((x) => ({ id: x.id, title: x.title, detail: x.id.includes('/') ? x.id.slice(0, x.id.lastIndexOf('/')) : 'Notebook', view: `notebook/${seg(x.id)}`, read: `lee ${notebook.NOTEBOOK_DIR}/${x.id}.md` }));
  },
  app: (root, ws) => appList(root, ws).filter((a) => !a.project).map((a) => { const dir = posix(path.relative(root, a.dir)); return { id: a.id, title: a.name, detail: dir, view: `workspace/${seg(a.id)}`, read: `su código está en ${dir}` }; }),
  api: (root) => findSpecs(root).map((s) => ({ id: s.path, title: s.title || s.path, detail: s.path, view: `openapi/${seg(s.path)}`, read: `la especificación es ${s.path}` })),
  service: (root) => {
    const cat = new Map(serviceCatalog(root).map((s) => [s.name, s]));
    return [...projectServices(root).map((n) => ({ id: n, title: n, detail: cat.get(n)?.description || 'Servicio', view: 'services', read: `cómo conectarse está en AGENTS.md, sección Servicios${cat.get(n)?.connection ? ` (${cat.get(n).connection})` : ''}` })),
      ...ownServices(root).map((s) => ({ id: `own:${s.name}`, title: s.name, detail: s.file, view: 'services', read: `su compose es ${s.file}` }))];
  },
  piece: (root, ws) => catalogOverview(root, ws).pieces.map((p) => ({ id: p.id, title: p.title || p.name, detail: p.description, view: `catalog/${p.kind}/${encodeURIComponent(p.name)}`, read: `usa esa pieza del catálogo (catalog_read con id «${p.id}», o neco catalog show ${p.name})` })),
  skill: (root, ws) => resources(root, ws, 'skills').map((r) => ({ id: r.name, title: r.name, detail: r.description, view: `resources/skills/${encodeURIComponent(r.name)}`, read: `aplica la skill ${r.name}` })),
  agent: (root, ws) => resources(root, ws, 'agents').map((r) => ({ id: r.name, title: r.name, detail: r.description, view: `resources/agents/${encodeURIComponent(r.name)}`, read: `apóyate en el agente ${r.name}` })),
  site: (root) => (exists(path.join(root, 'pocket')) ? listPocket(root).sites.filter((s) => !s.trashed) : []).map((s) => ({ id: s.id, title: s.title, detail: s.url, view: `pocket?q=${encodeURIComponent(s.title)}`, read: `${s.url} (con notas en pocket/${s.id}.md)` })),
  // El Markdown ya sale como documentación.
  media: (root) => listMedia(root).items.filter((f) => f.type !== 'markdown' && !f.locked).map((f) => ({ id: f.path, title: f.name, detail: f.path, view: `media${f.kind === 'doc' ? '/documentos' : f.kind === 'diagram' ? '/diagramas' : ''}?ver=${encodeURIComponent(f.path)}`, read: `mira ${f.path}` })),
};
const resources = (root, ws, kind) => resolveResources(root, loadManifest(root, ws)).resources[kind].filter((r) => !r.missing);

const DESIGN = [[/(^|\.)figma\.com$/, 'Diseño en Figma'], [/(^|\.)penpot\.app$/, 'Diseño en Penpot'], [/(^|\.)github\.com$/, 'GitHub'], [/(^|\.)gitlab\.com$/, 'GitLab']];
function urlRef(id) {
  let u;
  try { u = new URL(id); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname) && /#\/(workspace|view)/.test(u.hash) ? 'Diseño en tu Penpot' : null;
  const label = DESIGN.find(([re]) => re.test(u.hostname))?.[1] || local, slugs = u.pathname.split('/').filter(Boolean);
  const name = decodeURIComponent(slugs.at(-1) || '').replace(/[-_]+/g, ' ').trim();
  return { id, title: label && !name ? label : name.length > 2 && !/^[\da-f-]{16,}$/i.test(name) ? name.slice(0, 80) : label || u.hostname, detail: label ? `${label} · ${u.hostname}` : u.hostname + u.pathname.replace(/\/$/, ''), url: id, read: label?.startsWith('Diseño') ? `mira el diseño en ${id} (con el MCP de ${/figma/.test(u.hostname) ? 'Figma' : 'Penpot'} si está)` : `consulta ${id}` };
}

// Buscar escribe en una caja: lo encontrado sirve unos segundos.
const seen = new Map();
const FRESH = 5000;
function everything(root, ws) {
  const k = `${root}|${ws}`, hit = seen.get(k);
  if (hit && Date.now() - hit.at < FRESH) return hit.list;
  const list = Object.entries(SOURCES).flatMap(([kind, src]) => { try { return src(root, ws).map((x) => ({ ...x, kind, id: `${kind}:${x.id}` })); } catch { return []; } });
  seen.set(k, { at: Date.now(), list });
  return list;
}
const fold = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Cosas del proyecto que se pueden enlazar. Una dirección pegada tal cual se ofrece como enlace. */
export function searchRefs(root, ws = ROOT_WS, { q = '', kind = '', limit = 40 } = {}) {
  const text = String(q).trim(), direct = /^https?:\/\/\S+$/i.test(text) && urlRef(text);
  if (direct) return [{ ...direct, id: `url:${direct.id}`, kind: 'url' }];
  const words = fold(text).split(/\s+/).filter(Boolean);
  const hits = everything(root, ws).filter((x) => (!kind || x.kind === kind) && words.every((w) => fold(`${x.title} ${x.detail} ${REF_KINDS[x.kind]}`).includes(w)));
  if (words.length) return hits.sort((a, b) => Number(!fold(a.title).startsWith(words[0])) - Number(!fold(b.title).startsWith(words[0]))).slice(0, limit);
  if (kind) return hits.slice(0, limit);
  // Sin buscar nada: unas pocas de cada tipo, para ver qué hay.
  const n = {};
  return hits.filter((x) => (n[x.kind] = (n[x.kind] || 0) + 1) <= 4).slice(0, limit);
}

/** De «tipo:id» a algo que se puede enseñar. Lo que ya no existe se marca, pero no se pierde. */
export function resolveRefs(root, ws = ROOT_WS, ids = []) {
  if (!ids.length) return [];
  const all = new Map(ids.some((i) => !i.startsWith('url:')) ? everything(root, ws).map((x) => [x.id, x]) : []);
  return ids.map((id) => {
    const cut = id.indexOf(':'), kind = id.slice(0, cut), rest = id.slice(cut + 1);
    if (kind === 'url') return { ...(urlRef(rest) || { title: rest, detail: 'Dirección no válida', missing: true }), id, kind };
    return all.get(id) || { id, kind, title: rest.split('/').pop(), detail: 'Ya no está en el proyecto', missing: true };
  });
}

/** Lo que se le dice a la IA al trabajar en un ticket: qué tiene que mirar además del ticket. */
export function refsForPrompt(root, ws, ids = []) {
  const list = resolveRefs(root, ws, ids).filter((r) => !r.missing);
  return list.length ? `El ticket enlaza con esto del proyecto; tenlo en cuenta antes de empezar: ${list.map((r) => `«${r.title}» (${r.read})`).join('; ')}. ` : '';
}

/* ---------- los tickets de una cosa ---------- */
const parsed = new Map();
/** Fichas de los tickets que enlazan con algo, leyendo solo los Markdown que han cambiado. */
function linkedTickets(root) {
  const dir = path.join(plannerDir(root), 'issues'), out = [];
  for (const e of listDir(dir)) {
    if (!e.isFile() || !e.name.endsWith('.md')) continue;
    const f = path.join(dir, e.name);
    let mtime;
    try { mtime = fs.statSync(f).mtimeMs; } catch { continue; }
    let hit = parsed.get(f);
    if (hit?.mtime !== mtime) {
      const text = readText(f, '') || '', d = /^refs:/m.test(text) ? parseFrontmatter(text).data : null;
      hit = { mtime, t: d && Array.isArray(d.refs) && d.refs.length ? { id: String(d.id || e.name.slice(0, -3)), title: String(d.title || ''), status: d.status, refs: d.refs.map(String) } : null };
      parsed.set(f, hit);
    }
    if (hit.t) out.push(hit.t);
  }
  return out;
}
/** Tickets que enlazan con `ref`, los abiertos primero. */
export async function ticketsFor(root, ref) {
  if (!hasPlanner(root)) return [];
  const mine = linkedTickets(root).filter((t) => t.refs.includes(ref));
  if (!mine.length) return [];
  const { p } = await openPlanner(root), st = new Map(p.config().statuses.map((s) => [s.id, s]));
  return mine.map((t) => ({ id: t.id, title: t.title, status: st.get(t.status)?.name || t.status, category: st.get(t.status)?.category || 'todo', color: st.get(t.status)?.color }))
    .sort((a, b) => Number(a.category === 'done') - Number(b.category === 'done') || b.id.localeCompare(a.id, undefined, { numeric: true }));
}

/** Añade o quita enlaces de un ticket. */
export async function changeRefs(root, ticket, { add = [], remove = [] } = {}) {
  for (const r of add) if (!REF.test(r) || !REF_KINDS[r.split(':')[0]]) throw new NecoError(`«${r}» no se puede enlazar`);
  const { p, flush } = await openPlanner(root), id = String(ticket || '').toUpperCase();
  if (!p.exists(id)) throw new NecoError(`No existe el ticket ${ticket}`);
  const cur = p.issue(id).refs || [], refs = [...new Set([...cur, ...add])].filter((r) => !remove.includes(r));
  if (refs.join('\n') !== cur.join('\n')) { p.update(id, { refs }); await flush(); }
  return refs;
}
