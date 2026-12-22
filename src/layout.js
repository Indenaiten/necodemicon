// Pasa un proyecto de versiones anteriores a la estructura de carpetas actual, sin perder nada:
//   .necodemicon/{manifest.yaml,resources,…}  →  manifest/          la configuración del equipo, con su propio git
//   .necodemicon/planner                      →  planner/           los tickets, con su propio git
//   runtimes/<ws>/repos/<app>, workspace/<app> →  workspace/<ws>/<app>   (root pasa a llamarse main)
// En .necodemicon/ se queda lo privado de cada ordenador: memoria, sesiones, registros y caché.
// Se mueve con renombrados: si uno falla (un programa abierto en esa carpeta), se deshacen los anteriores.
import fs from 'node:fs';
import path from 'node:path';
import { NecoError, exists, git, listDir } from './util.js';
import { CONFIG, DIR, ROOT_WS, configName, ensureGitignore, isProject, listWorkspaces, loadManifest, plannerDir, runtimeDir, updateRaw, wsLabel } from './manifest.js';
import { repoFolder } from './repos.js';
import { ownRepo } from './memory/git.js';
import { saveManifest } from './sync.js';
import { install } from './install.js';

const PRIVATE = new Set(['cache', 'logs', 'sessions', 'memory', 'private', 'decisions', 'planner']);
const posix = (p) => p.split(path.sep).join('/');
const free = (dir) => !listDir(dir).length;

/** Qué cambiaría. `[]` si ya está al día; `blocked` explica lo que no se puede mover. */
export function layoutPlan(root) {
  const steps = [], blocked = [], rel = (p) => posix(path.relative(root, p));
  if (!isProject(root)) return { steps, blocked };
  const own = path.join(root, DIR);
  if (configName(root) === DIR) {
    if (!free(path.join(root, CONFIG))) blocked.push('manifest/ ya existe con otras cosas: la configuración se queda en .necodemicon/');
    else for (const e of listDir(own)) if (!PRIVATE.has(e.name)) steps.push({ kind: 'config', from: path.join(own, e.name), to: path.join(root, CONFIG, e.name) });
  }
  if (plannerDir(root) === path.join(own, 'planner') && exists(path.join(own, 'planner', 'necodemicon.yaml'))) {
    if (!free(path.join(root, 'planner'))) blocked.push('planner/ ya existe con otras cosas: el tablero se queda en .necodemicon/planner');
    else steps.push({ kind: 'planner', from: path.join(own, 'planner'), to: path.join(root, 'planner') });
  }
  const old = listWorkspaces(root).filter((ws) => { try { return /^runtimes\//.test(loadManifest(root, ws).runtime); } catch { return false; } });
  if (old.length) {
    // Los worktrees guardan rutas absolutas: moverlos los rompe.
    const trees = old.filter((ws) => listDir(path.join(root, 'runtimes', ws, 'worktrees')).length || (loadManifest(root, ws).repos || []).some((r) => r.mode === 'worktree'));
    if (trees.length) blocked.push(`Hay worktrees en ${trees.map(wsLabel).join(', ')}: las apps se quedan en runtimes/ hasta que los cierres`);
    else {
      const seen = new Set();
      for (const ws of old) {
        const m = loadManifest(root, ws), rt = runtimeDir(root, m), base = path.join(root, 'workspace', wsLabel(ws));
        for (const r of m.repos || []) {
          const from = repoFolder(root, rt, r);
          if (seen.has(from) || !exists(from) || (r.mode === 'local' && path.dirname(from) !== path.join(root, 'workspace'))) continue;
          seen.add(from);
          const to = path.join(base, r.name);
          if (exists(to)) { blocked.push(`${rel(to)} ya existe: ${r.name} se queda donde está`); continue; }
          steps.push({ kind: 'app', ws, name: r.name, local: r.mode === 'local', from, to });
        }
        steps.push({ kind: 'runtime', ws, from: rt, to: base });
      }
    }
  }
  return { steps: steps.map((s) => ({ ...s, rel: [rel(s.from), rel(s.to)] })), blocked };
}

/** Para enseñarlo antes: `{ needed, moves: [[de, a]…], blocked }`. */
export function layoutInfo(root) {
  const p = layoutPlan(root), moves = [];
  if (p.steps.some((s) => s.kind === 'config')) moves.push(['.necodemicon/ (configuración del equipo)', 'manifest/']);
  for (const s of p.steps) if (s.kind === 'planner' || s.kind === 'app') moves.push(s.rel);
  if (p.steps.some((s) => s.kind === 'runtime')) moves.push(['runtimes/', 'workspace/']);
  return { needed: p.steps.length > 0, moves, blocked: p.blocked };
}

export function migrateLayout(root, { onLog = () => {} } = {}) {
  const { steps, blocked } = layoutPlan(root), done = [];
  if (!steps.length) return { moved: 0, blocked };
  const move = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); done.push([from, to]); };
  try {
    for (const s of steps.filter((x) => x.kind === 'app')) { move(s.from, s.to); onLog('info', `${s.rel[0]} → ${s.rel[1]}`); }
    // El manifiesto se mueve el último de su carpeta: hasta entonces el proyecto sigue siendo el de antes.
    for (const s of steps.filter((x) => x.kind === 'config').sort((a, b) => (path.basename(a.from) === 'manifest.yaml') - (path.basename(b.from) === 'manifest.yaml'))) move(s.from, s.to);
    for (const s of steps.filter((x) => x.kind === 'planner')) { move(s.from, s.to); onLog('info', `${s.rel[0]} → ${s.rel[1]}`); }
  } catch (e) {
    for (const [from, to] of done.reverse()) { try { fs.renameSync(to, from); } catch { /* se avisa abajo */ } }
    throw new NecoError(`No se ha podido mover ${posix(path.relative(root, e.path || ''))}: ciérrala en el editor, la terminal o el servidor que la tenga abierta y vuelve a probar (${e.code || e.message}). No se ha cambiado nada`);
  }
  const apps = steps.filter((x) => x.kind === 'app' && x.local), runtimes = steps.filter((x) => x.kind === 'runtime');
  for (const ws of listWorkspaces(root)) updateRaw(root, ws, (m) => {
    for (const r of m.repos || []) { const a = apps.find((x) => x.name === r.name && x.rel[0] === r.source); if (a) r.source = a.rel[1]; }
    if (runtimes.length && (ws === ROOT_WS || m.runtime)) m.runtime = 'workspace/{workspace}';
  });
  // Lo que había en runtimes/ se genera otra vez en workspace/; lo viejo, a la papelera del proyecto.
  if (runtimes.length && exists(path.join(root, 'runtimes'))) {
    try { move(path.join(root, 'runtimes'), path.join(root, DIR, 'cache', 'papelera', `${Date.now()}-runtimes`)); } catch { onLog('warn', 'runtimes/ no se ha podido quitar (hay algo abierto dentro). Ya no se usa: bórrala cuando quieras'); }
  }
  ensureGitignore(root, loadManifest(root));
  if (steps.some((s) => s.kind === 'planner')) ownRepo(root, 'planner', 'El planner, en su carpeta');
  saveManifest(root, 'El manifiesto, en su carpeta');
  for (const s of runtimes) { try { install(root, s.ws, { skipRepos: true }); } catch (e) { onLog('warn', e.message); } }
  onLog('success', `Estructura actualizada`);
  const tracked = exists(path.join(root, '.git')) && !!git(root, ['ls-files', '--', DIR]).out;
  if (tracked) onLog('info', 'El git del proyecto verá .necodemicon/ como borrada: haz commit de ese cambio');
  return { moved: done.length, blocked, tracked };
}
