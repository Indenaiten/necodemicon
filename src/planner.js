// Planner: el antiguo Necodemicon (tablero sobre Markdown), integrado como módulo.
// Sus datos viven en <proyecto>/.necodemicon/planner/.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DIR } from './manifest.js';
import { NecoError, exists, listDir, readText, parseFrontmatter } from './util.js';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'planner', 'dist');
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
  const r = spawnSync(process.execPath, [path.join(DIST, 'cli.js'), ...argv], { cwd: plannerDir(root), stdio: 'inherit' });
  return r.status ?? 1;
}

/** Servidor web del planner en un puerto libre de 127.0.0.1 (lo usa el dashboard). */
export async function servePlanner(root) {
  requireBuilt();
  if (!hasPlanner(root)) throw new NecoError('Este proyecto aún no tiene planner. Créalo con `neco planner status`.');
  const { createServer } = await load('server.js');
  const server = createServer({ root: plannerDir(root) });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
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
