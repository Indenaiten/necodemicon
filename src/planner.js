// Planner: el antiguo Necodemicon (tablero sobre Markdown), integrado como módulo.
// Sus datos viven en <proyecto>/planner/, con su propio git (en los proyectos anteriores, en .necodemicon/planner/).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOT_WS, loadManifest, plannerDir } from './manifest.js';
import { ASSISTANTS } from './assistants.js';
import { assistantAvailable } from './ops.js';
import { resolveResources } from './resources.js';
import { openNecoTerminal } from './external.js';
import { NecoError, exists, listDir, readText, readYaml, parseFrontmatter, writeText } from './util.js';
import { ownRepo } from './memory/git.js';
import { settings } from './home.js';
import { DEFAULT_LANG, boardName, dictionary, spokenLang, translated } from './i18n.js';

export const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'planner', 'dist');
const CONFIG = 'necodemicon.yaml';
// update/install reinstalarían el Necodemicon 1.x publicado y pisarían este comando.
const BLOCKED = ['update', 'upgrade', 'install', 'uninstall', 'summon', 'init', 'demo'];

export { plannerDir };
export const isBuilt = () => exists(path.join(DIST, 'cli.js'));
export const hasPlanner = (root) => exists(path.join(plannerDir(root), CONFIG));

function requireBuilt() {
  if (!isBuilt()) throw new NecoError('El planner no está compilado. En la carpeta de Necodemicon ejecuta `npm run setup`.');
}
const load = (file) => import(pathToFileURL(path.join(DIST, file)).href);

export async function initPlanner(root, name) {
  requireBuilt();
  if (hasPlanner(root)) return false;
  const { initProject } = await load('store.js');
  const dir = plannerDir(root);
  initProject(dir, { name });
  if (path.dirname(dir) === path.resolve(root)) { writeText(path.join(dir, '.gitignore'), '.neco/\n'); ownRepo(root, 'planner', 'Planner creado'); }
  return true;
}

/** Abre el tablero para leerlo o cambiarlo sin pasar por su servidor. `flush` guarda en git lo pendiente. */
export async function openPlanner(root, agent) {
  requireBuilt();
  if (!hasPlanner(root)) throw new NecoError('Este proyecto no tiene planner. Créalo con `neco planner status`.');
  const { Project } = await load('store.js');
  const { flushCommits } = await load('commits.js');
  const p = new Project(plannerDir(root)).enableCommits();
  if (agent) p.asAgent(agent);
  return { p, flush: () => flushCommits(p.root) };
}

/** Espera a que se guarden en git los cambios del tablero que estén en cola. */
export async function flushPlanner(root) { if (isBuilt() && hasPlanner(root)) await (await load('commits.js')).flushCommits(plannerDir(root)); }

/** Los tickets abiertos, los tocados hace menos primero. Con `next`, los que tocan ahora: sin épicas, los que están en marcha y los tuyos por delante. */
export async function openTickets(root, limit = 100, { next = false } = {}) {
  const { p } = await openPlanner(root);
  const cfg = p.config();
  const status = new Map(cfg.statuses.map((s) => [s.id, s]));
  let list = p.search('is:open', { sort: 'updated', order: 'desc', limit: next ? 500 : limit }).items;
  const people = new Map(cfg.members.map((m) => [m.id, m.name])), me = p.me();
  if (next) {
    const epic = new Set(cfg.types.filter((t) => t.kind === 'epic').map((t) => t.id)), first = new Map(cfg.statuses.map((s, i) => [s.id, i])), rank = new Map(cfg.priorities.map((x, i) => [x.id, i]));
    const doing = (i) => (status.get(i.status)?.category === 'doing' ? 0 : 1), mine = (i) => (i.assignee === me ? 0 : i.assignee ? 2 : 1), open = list.filter((i) => !epic.has(i.type));
    list = (open.length ? open : list).sort((a, b) => doing(a) - doing(b) || mine(a) - mine(b) || (first.get(b.status) ?? 0) - (first.get(a.status) ?? 0) || (rank.get(a.priority) ?? 99) - (rank.get(b.priority) ?? 99)).slice(0, limit);
  }
  return list.map((i) => ({ id: i.id, title: i.title, mine: i.assignee === me, who: people.get(i.assignee) || null, type: i.type, status: boardName(status.get(i.status)?.name || i.status, settings().lang), category: status.get(i.status)?.category || 'todo', color: status.get(i.status)?.color }));
}

/** Los títulos de unos tickets, leídos de sus ficheros: { 'WEB-1': 'Arreglar…' }. */
export function ticketTitles(root, ids) {
  const dir = path.join(plannerDir(root), 'issues');
  return Object.fromEntries(ids.filter((id) => /^[A-Z][A-Z0-9_]*-\d+$/.test(id)).map((id) => [id, parseFrontmatter(readText(path.join(dir, `${id}.md`), '')).data.title]).filter(([, t]) => t));
}

/** Tipos que se pueden crear sueltos (las subtareas necesitan un ticket padre). */
export async function ticketTypes(root) {
  const { p } = await openPlanner(root);
  return p.config().types.filter((t) => t.kind !== 'subtask' && t.id !== 'question').map(({ id, name, color }) => ({ id, name: boardName(name, settings().lang), color }));
}

export async function createTicket(root, { title, type, body, refs, private: secret }) {
  if (!String(title || '').trim()) throw new NecoError('El ticket necesita un título');
  const { p, flush } = await openPlanner(root);
  const issue = p.create({ title: String(title).trim(), ...(secret ? { private: true } : {}), ...(type ? { type } : {}), ...(body ? { body: String(body) } : {}), ...(Array.isArray(refs) && refs.length ? { refs: refs.map(String) } : {}) });
  await flush();
  return { id: issue.id, title: issue.title };
}

/** `neco planner <args>`: delega en la CLI del planner dentro de su carpeta. */
export async function runPlanner(root, argv, name) {
  requireBuilt();
  if (BLOCKED.includes(argv[0])) throw new NecoError(`\`neco planner ${argv[0]}\` no está disponible dentro de un proyecto.`);
  await initPlanner(root, name);
  if (!argv.length || (argv[0] === 'open' && argv.length === 1)) return null;
  // Es otro proceso: se le dice que hable en el mismo idioma que este.
  const voice = spokenLang() === DEFAULT_LANG ? [] : ['--import', `data:text/javascript,import { speak } from ${JSON.stringify(new URL('./i18n.js', import.meta.url).href)}; speak(${JSON.stringify(spokenLang())});`];
  const r = spawnSync(process.execPath, [...voice, path.join(DIST, 'cli.js'), ...argv], { cwd: plannerDir(root), stdio: 'inherit' });
  return r.status ?? 1;
}

/**
 * Servidor web del planner en 127.0.0.1 con la integración de IA de Necodemicon
 * (botón «Trabajar con IA» en cada ticket). Si el puerto pedido está ocupado, usa uno libre.
 * `onWork(datos)`: abre la sesión en la terminal del dashboard; si no la abre, se usa una ventana aparte.
 * `people(miembros)`: las personas del tablero con lo que sabe de ellas Necodemicon (ver plannerMembers en team.js).
 */
export async function servePlanner(root, { port = 0, onWork, link, people } = {}) {
  requireBuilt();
  if (!hasPlanner(root)) throw new NecoError('Este proyecto aún no tiene planner. Créalo con `neco planner status`.');
  const { createServer } = await load('server.js');
  // standalone: solo este tablero. Los proyectos se eligen en el dashboard de Necodemicon.
  const speech = { current: () => { const { lang } = settings(), book = dictionary(lang); return book && { lang, stamp: Math.round(book.at).toString(36) }; }, file: translated, name: boardName };
  const server = createServer({ root: plannerDir(root), standalone: true, speech, ai: aiBridge(root, ROOT_WS, onWork, link, people || (async (list) => (await import('./team.js')).plannerMembers(root, list))) });
  const { changes } = await import('./me.js'), again = () => server.emit('team');
  changes.on('profile', again);
  server.once('close', () => changes.off('profile', again));
  const listen = (p) => new Promise((resolve, reject) => { server.once('error', reject); server.listen(p, '127.0.0.1', resolve); });
  await listen(port).catch((e) => (port && e.code === 'EADDRINUSE' ? listen(0) : Promise.reject(e)));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}

/** Lo que el planner necesita para abrir sesiones de IA sobre sus tickets y enlazarlos con el resto del proyecto. */
function aiBridge(root, ws, onWork, link, people) {
  // El planner no sabe dónde está el dashboard: las cosas del proyecto le llegan ya con su dirección.
  const linked = (list) => list.map((r) => (r.url || r.missing || !r.view ? r : { ...r, url: link?.(r.view) }));
  return {
    members: people,
    async photo(who) {
      const me = await import('./me.js');
      return who === 'me' ? me.photoFile() : settings().githubPhotos ? me.githubAvatar(who) : null;
    },
    // Se carga aquí porque refs.js también usa este módulo.
    async searchRefs(q, kind) { const r = await import('./refs.js'); return { kinds: r.REF_KINDS, items: linked(r.searchRefs(root, ws, { q, kind })) }; },
    async resolveRefs(ids) { return linked((await import('./refs.js')).resolveRefs(root, ws, ids)); },
    info() {
      const m = loadManifest(root, ws);
      return {
        assistants: m.assistants.map((id) => ({ id, name: ASSISTANTS[id].name, available: assistantAvailable(id) })),
        agents: resolveResources(root, m).resources.agents.filter((a) => !a.missing).map((a) => ({ name: a.name, description: a.description })),
      };
    },
    async work({ issue, assistant, agent, task }) {
      const opened = await onWork?.({ issue, assistant, agent, task });
      if (opened) return opened;
      const args = ['work', issue, ...(task ? [task] : []), '-w', ws, ...(assistant ? ['--assistant', assistant] : []), ...(agent ? ['--agent', agent] : [])];
      openNecoTerminal(root, args, { title: `${issue} · IA` });
      return { ok: true };
    },
  };
}

// Contar es leer todos los tickets, y la lista de proyectos lo pide de cada uno: vale mientras la carpeta no cambie
// (el planner escribe cada ticket con un renombrado, que cambia su fecha) y, por si alguien edita a mano, medio minuto.
const counted = new Map();
const stamp = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
/** Recuento de issues por estado, leyendo los Markdown. `statuses` sigue el orden del tablero. */
export function plannerSummary(root) {
  const dir = plannerDir(root), key = `${stamp(path.join(dir, 'issues'))}|${stamp(path.join(dir, CONFIG))}|${isBuilt()}|${settings().lang}`, hit = counted.get(dir);
  if (hit?.key === key && Date.now() - hit.at < 30e3) return hit.value;
  const value = countIssues(root);
  counted.set(dir, { key, at: Date.now(), value });
  return value;
}
function countIssues(root) {
  if (!hasPlanner(root)) return { available: isBuilt(), initialized: false, total: 0, byStatus: {}, statuses: [] };
  const byStatus = {};
  let total = 0;
  const issues = path.join(plannerDir(root), 'issues');
  for (const e of listDir(issues)) {
    if (!e.isFile() || !e.name.endsWith('.md')) continue;
    const status = parseFrontmatter(readText(path.join(issues, e.name), '')).data.status || 'sin estado';
    byStatus[status] = (byStatus[status] || 0) + 1;
    total++;
  }
  let cfg = [];
  try { cfg = readYaml(path.join(plannerDir(root), CONFIG), {}).statuses || []; } catch { /* configuración a medio editar */ }
  const known = new Set(cfg.map((s) => s.id));
  const statuses = [...cfg, ...Object.keys(byStatus).filter((id) => !known.has(id)).map((id) => ({ id, name: id, category: 'todo' }))]
    .map((s) => ({ id: s.id, name: boardName(s.name || s.id, settings().lang), category: s.category || 'todo', color: s.color, count: byStatus[s.id] || 0 }));
  const sum = (cat) => statuses.filter((s) => s.category === cat).reduce((n, s) => n + s.count, 0);
  return { available: isBuilt(), initialized: true, total, byStatus, statuses, todo: sum('todo'), doing: sum('doing'), done: sum('done') };
}

/** Copia un tablero de Necodemicon 1.x dentro del proyecto, sin tocar el original. */
export function importPlanner(root, from) {
  const src = path.resolve(from || '');
  if (!from || !exists(path.join(src, CONFIG))) throw new NecoError(`No hay un tablero de Necodemicon en ${src}`);
  const dst = plannerDir(root);
  if (listDir(path.join(dst, 'issues')).length) throw new NecoError('El planner de este proyecto ya tiene issues: no se sobrescribe.');
  const items = [CONFIG, 'issues', 'sprints', 'templates', 'assets', 'avatars'].filter((n) => exists(path.join(src, n)));
  fs.mkdirSync(dst, { recursive: true });
  for (const n of items) fs.cpSync(path.join(src, n), path.join(dst, n), { recursive: true });
  return items;
}
