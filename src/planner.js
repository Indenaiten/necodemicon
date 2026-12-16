// Planner: el antiguo Necodemicon (tablero sobre Markdown), integrado como módulo.
// Sus datos viven en <proyecto>/.necodemicon/planner/.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DIR, loadManifest, runtimeDir } from './manifest.js';
import { ASSISTANTS } from './assistants.js';
import { assistantAvailable } from './ops.js';
import { resolveResources } from './resources.js';
import { openNecoTerminal } from './external.js';
import { NecoError, exists, listDir, readText, parseFrontmatter } from './util.js';

export const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'planner', 'dist');
const CONFIG = 'necodemicon.yaml';
// update/install reinstalarían el Necodemicon 1.x publicado y pisarían este comando.
const BLOCKED = ['update', 'upgrade', 'install', 'uninstall', 'summon', 'init', 'demo'];

export const plannerDir = (root) => path.join(root, DIR, 'planner');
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
  initProject(plannerDir(root), { name });
  return true;
}

/** `neco planner <args>`: delega en la CLI del planner dentro de su carpeta. */
export async function runPlanner(root, argv, name) {
  requireBuilt();
  if (BLOCKED.includes(argv[0])) throw new NecoError(`\`neco planner ${argv[0]}\` no está disponible dentro de un proyecto.`);
  await initPlanner(root, name);
  if (!argv.length || (argv[0] === 'open' && argv.length === 1)) return null;
  const r = spawnSync(process.execPath, [path.join(DIST, 'cli.js'), ...argv], { cwd: plannerDir(root), stdio: 'inherit' });
  return r.status ?? 1;
}

/**
 * Servidor web del planner en 127.0.0.1 con la integración de IA de Necodemicon
 * (botón «Trabajar con IA» en cada ticket). Si el puerto pedido está ocupado, usa uno libre.
 */
export async function servePlanner(root, { workspace = 'root', port = 0 } = {}) {
  requireBuilt();
  if (!hasPlanner(root)) throw new NecoError('Este proyecto aún no tiene planner. Créalo con `neco planner status`.');
  const { createServer } = await load('server.js');
  const server = createServer({ root: plannerDir(root), ai: aiBridge(root, workspace) });
  const listen = (p) => new Promise((resolve, reject) => { server.once('error', reject); server.listen(p, '127.0.0.1', resolve); });
  await listen(port).catch((e) => (port && e.code === 'EADDRINUSE' ? listen(0) : Promise.reject(e)));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}

/** Lo que el planner necesita para abrir sesiones de IA sobre sus tickets. */
function aiBridge(root, ws) {
  return {
    info() {
      const m = loadManifest(root, ws);
      return {
        installed: exists(path.join(runtimeDir(root, m), 'AGENTS.md')),
        assistants: m.assistants.map((id) => ({ id, name: ASSISTANTS[id].name, available: assistantAvailable(id) })),
        agents: resolveResources(root, m).resources.agents.filter((a) => !a.missing).map((a) => ({ name: a.name, description: a.description })),
      };
    },
    work({ issue, assistant, agent, task }) {
      const args = ['work', issue, ...(task ? [task] : []), '-w', ws, ...(assistant ? ['--assistant', assistant] : []), ...(agent ? ['--agent', agent] : [])];
      openNecoTerminal(root, args, { title: `${issue} · IA` });
      return { ok: true };
    },
  };
}

/** Recuento de issues por estado, leyendo los Markdown. */
export function plannerSummary(root) {
  if (!hasPlanner(root)) return { available: isBuilt(), initialized: false, total: 0, byStatus: {} };
  const byStatus = {};
  let total = 0;
  const issues = path.join(plannerDir(root), 'issues');
  for (const e of listDir(issues)) {
    if (!e.isFile() || !e.name.endsWith('.md')) continue;
    const status = parseFrontmatter(readText(path.join(issues, e.name), '')).data.status || 'sin estado';
    byStatus[status] = (byStatus[status] || 0) + 1;
    total++;
  }
  return { available: isBuilt(), initialized: true, total, byStatus };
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
