// Pasa un proyecto de versiones anteriores a la estructura de carpetas actual, sin perder nada:
//   .necodemicon/{manifest.yaml,resources,…}          →  manifest/         la configuración del equipo, con su propio git
//   .necodemicon/planner                              →  planner/          los tickets, con su propio git
//   runtimes/root/repos/<app>, workspace/main/<app>   →  workspace/<app>   cada proyecto tiene un solo workspace
// Si tenía más workspaces, sus apps y su configuración pasan a ese (oldWorkspaces en manifest.js).
// En .necodemicon/ se queda lo privado de cada ordenador: memoria, sesiones, registros y caché.
// Se mueve con renombrados: si uno falla (un programa abierto en esa carpeta), se deshacen los anteriores.
import fs from 'node:fs';
import path from 'node:path';
import { KINDS, NecoError, exists, git, listDir, readText, walk, writeText } from './util.js';
import { CONFIG, DIR, ROOT_WS, WORKSPACE, configDir, configName, ensureGitignore, entry, isProject, loadManifest, oldWorkspaces, plannerDir, readRaw, runtimeDir, toList, writeRaw } from './manifest.js';
import { isFlat, repoFolder } from './repos.js';
import { ownRepo } from './memory/git.js';
import { saveManifest } from './sync.js';
import { install } from './install.js';

const PRIVATE = new Set(['cache', 'logs', 'sessions', 'memory', 'private', 'decisions', 'planner']);
const posix = (p) => p.split(path.sep).join('/');
const free = (dir) => !listDir(dir).length;
const hasTrees = (rt, m) => listDir(path.join(rt, 'worktrees')).length > 0 || (m.repos || []).some((r) => r.mode === 'worktree');
/** ¿Un repositorio tiene algo que solo esté aquí? Commits sin subir, cambios o stash. */
const hasWork = (dir) => { const g = (...a) => git(dir, a); return !g('rev-parse', '--git-dir').ok || !!g('status', '--porcelain').out || !!g('stash', 'list').out || !!g('log', '--branches', '--not', '--remotes', '-1', '--format=%h').out; };

/** Qué cambiaría: `{ steps, blocked }`. Sin pasos ya está al día; `blocked` explica lo que no se puede mover. */
export function layoutPlan(root) {
  const steps = [], blocked = [], rel = (p) => posix(path.relative(root, p)), done = () => ({ steps: steps.map((s) => ({ ...s, rel: [rel(s.from), s.to ? rel(s.to) : ''] })), blocked });
  if (!isProject(root)) return done();
  const own = path.join(root, DIR);
  if (configName(root) === DIR) {
    if (!free(path.join(root, CONFIG))) blocked.push('manifest/ ya existe con otras cosas: la configuración se queda en .necodemicon/');
    else for (const e of listDir(own)) if (!PRIVATE.has(e.name)) steps.push({ kind: 'config', from: path.join(own, e.name), to: path.join(root, CONFIG, e.name) });
  }
  if (plannerDir(root) === path.join(own, 'planner') && exists(path.join(own, 'planner', 'necodemicon.yaml'))) {
    if (!free(path.join(root, 'planner'))) blocked.push('planner/ ya existe con otras cosas: el tablero se queda en .necodemicon/planner');
    else steps.push({ kind: 'planner', from: path.join(own, 'planner'), to: path.join(root, 'planner') });
  }
  let m;
  try { m = loadManifest(root); } catch { return done(); }
  const tpl = m.runtime, rt = runtimeDir(root, m), base = path.join(root, WORKSPACE), old = oldWorkspaces(root), move = /^runtimes\//.test(tpl) || tpl === 'workspace/{workspace}';
  if (!move && !old.length) return done();
  const olds = [];
  for (const ws of old) { try { const om = loadManifest(root, ws); olds.push({ ws, m: om, own: readRaw(root, ws).repos || [], rt: runtimeDir(root, om) }); } catch { blocked.push(`El manifiesto del workspace ${ws} no se puede leer: arréglalo antes de juntarlo`); return done(); } }
  // Los worktrees guardan rutas absolutas: moverlos los rompe.
  const trees = [...(move && hasTrees(rt, m) ? ['el workspace'] : []), ...olds.filter((o) => hasTrees(o.rt, o.m)).map((o) => o.ws)];
  if (trees.length) { blocked.push(`Hay worktrees en ${trees.join(', ')}: las apps se quedan donde están hasta que los cierres`); return done(); }

  const at = move ? base : rt, place = (name) => (isFlat(at) ? path.join(at, name) : path.join(at, 'repos', name));
  // Lo que habrá en el workspace: lo que ya está (menos las carpetas de los workspaces de antes) y lo que llegue.
  const gone = new Set([rt, ...olds.map((o) => o.rt)]), taken = new Set(listDir(isFlat(at) ? at : path.join(at, 'repos')).map((e) => e.name).filter((n) => !gone.has(place(n)))), busy = [];
  const take = (name, from) => { if (taken.has(name)) busy.push([from, name]); taken.add(name); };
  if (move && tpl === 'workspace/{workspace}') {
    for (const e of listDir(rt)) { take(e.name, path.join(rt, e.name)); steps.push({ kind: 'main', from: path.join(rt, e.name), to: path.join(base, e.name), app: e.isDirectory() && exists(path.join(rt, e.name, '.git')) }); }
    steps.push({ kind: 'runtime', from: rt });
  } else if (move) {
    for (const r of m.repos || []) { const from = repoFolder(root, rt, r); if (r.mode === 'local' || !exists(from)) continue; take(r.name, from); steps.push({ kind: 'app', from, to: path.join(base, r.name), name: r.name }); }
    steps.push({ kind: 'runtime', from: rt });
  }
  if (busy.length) { blocked.push(...busy.map(([from, name]) => `workspace/${name} ya existe: ${rel(from)} se queda donde está`)); return { ...done(), steps: done().steps.filter((s) => s.kind === 'config' || s.kind === 'planner') }; }
  const names = new Set((m.repos || []).map((r) => r.name));
  for (const o of olds) {
    const mine = new Set(o.own.map((r) => r.name)), add = [];
    for (const r of o.m.repos || []) {
      const from = repoFolder(root, o.rt, r), here = exists(from), inside = here && posix(path.relative(o.rt, from)).split('/')[0] !== '..';
      // Una app heredada: si estaba descargada también aquí, solo se guarda si tiene algo que no esté en otro sitio.
      if (!mine.has(r.name) && (!inside || !hasWork(from))) continue;
      let name = r.name;
      for (let i = 1; names.has(name) || (inside && taken.has(name)); i++) name = `${r.name}-${o.ws}${i > 1 ? `-${i}` : ''}`;
      names.add(name); add.push({ ...r, name, was: r.name });
      if (inside) { taken.add(name); steps.push({ kind: 'app', ws: o.ws, from, to: place(name), name, local: r.mode === 'local' }); }
    }
    steps.push({ kind: 'old', ws: o.ws, from: o.rt, repos: add, memory: (m.memory || []).length ? (readRaw(root, o.ws).memory || []).map((x) => x.name || x.system) : [] });
  }
  return done();
}

/** Para enseñarlo antes: `{ needed, moves: [[de, a]…], blocked, old: [workspaces que se juntan] }`. */
export function layoutInfo(root) {
  const p = layoutPlan(root), moves = [], has = (k) => p.steps.some((s) => s.kind === k);
  if (has('config')) moves.push(['.necodemicon/ (configuración del equipo)', 'manifest/']);
  for (const s of p.steps) if (s.kind === 'planner' || s.kind === 'app' || (s.kind === 'main' && s.app)) moves.push(s.rel);
  const rt = p.steps.find((s) => s.kind === 'runtime');
  if (rt) moves.push([`${rt.rel[0]}/ (lo de los asistentes)`, `${WORKSPACE}/`]);
  const old = p.steps.filter((s) => s.kind === 'old').map((s) => s.ws);
  for (const ws of old) moves.push([`Configuración del workspace ${ws}`, 'La del proyecto']);
  return { needed: p.steps.length > 0, moves, blocked: p.blocked, old };
}

/** La configuración de los workspaces de antes, en la del proyecto: si algo está en las dos, vale la del proyecto. */
function joined(base, olds) {
  const raw = structuredClone(base), plain = (v) => v && typeof v === 'object' && !Array.isArray(v), short = (e) => (Object.keys(entry(e)).length === 1 ? entry(e).name : e);
  for (const { over, repos } of olds) {
    const { name: _n, description: _d, extends: _e, runtime: _r, version: _v, default: _a, repos: _own, ...rest } = over;
    for (const [k, v] of Object.entries(rest)) {
      if (KINDS.includes(k)) { const have = toList(raw[k]).map((e) => entry(e).name), add = toList(v).filter((e) => !have.includes(entry(e).name)); if (add.length) raw[k] = [...toList(raw[k]), ...add].map(short); }
      else if (['assistants', 'templates', 'marketplace'].includes(k)) raw[k] = [...new Set([...(raw[k] || []), ...(v || [])])];
      else if (k === 'memory') { if (!raw.memory?.length) raw.memory = v; }
      else raw[k] = plain(v) && plain(raw[k]) ? { ...v, ...raw[k] } : raw[k] ?? v;
    }
    if (repos.length) raw.repos = [...(raw.repos || []), ...repos.map(({ was: _w, ...r }) => r)];
  }
  return raw;
}

export function migrateLayout(root, { onLog = () => {} } = {}) {
  const { steps, blocked } = layoutPlan(root), done = [], of = (...k) => steps.filter((s) => k.includes(s.kind));
  if (!steps.length) return { moved: 0, blocked };
  const olds = of('old'), runtime = of('runtime')[0], apps = of('app', 'main');
  // Lo que va a quedar escrito se calcula antes de mover nada: si un manifiesto está mal, se sabe ahora.
  const raw = joined(readRaw(root), olds.map((s) => ({ over: readRaw(root, s.ws), repos: s.repos })));
  const paths = apps.filter((s) => s.kind === 'app' || s.app).map((s) => s.rel).sort((a, b) => b[0].length - a[0].length);
  // Todas de una vez: el sitio nuevo de una puede ser el que tenía otra.
  const re = paths.length && new RegExp(`(^|[\\s"'\`(:,\\[])(${paths.map(([from]) => from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[/\\s"'\`),\\]])`, 'gm'), to = new Map(paths), moved = (text) => text.replace(re, (_, pre, from) => pre + to.get(from));

  const trash = path.join(root, DIR, 'cache', 'papelera'), stamp = Date.now();
  const move = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); done.push([from, to]); };
  try {
    // Las carpetas de antes se apartan enteras: una app puede llamarse igual que el workspace en el que estaba.
    const aside = [];
    for (const s of [...olds, ...(runtime ? [runtime] : [])]) if (exists(s.from)) { const to = path.join(trash, `${stamp}-${s.kind === 'old' ? `workspace-${s.ws}` : 'workspace'}`); move(s.from, to); aside.push([s.from, to]); }
    const now = (p) => { const hit = aside.find(([from]) => p === from || p.startsWith(from + path.sep)); return hit ? hit[1] + p.slice(hit[0].length) : p; };
    for (const s of apps) { move(now(s.from), s.to); if (s.kind === 'app' || s.app) onLog('info', `${s.rel[0]} → ${s.rel[1]}`); }
    // El manifiesto se mueve el último de su carpeta: hasta entonces el proyecto sigue siendo el de antes.
    for (const s of of('config').sort((a, b) => (path.basename(a.from) === 'manifest.yaml') - (path.basename(b.from) === 'manifest.yaml'))) move(s.from, s.to);
    for (const s of of('planner')) { move(s.from, s.to); onLog('info', `${s.rel[0]} → ${s.rel[1]}`); }
    // Con todos en uno, ya no hace falta lo de cada workspace: ni su manifiesto, ni el icono que tuviera.
    if (runtime || olds.length) for (const n of ['workspaces', 'workspaces.yaml']) if (exists(configDir(root, n))) move(configDir(root, n), path.join(trash, `${stamp}-${n}`));
  } catch (e) {
    for (const [from, to] of done.reverse()) { try { fs.renameSync(to, from); } catch { /* se avisa abajo */ } }
    throw new NecoError(`No se ha podido mover ${posix(path.relative(root, e.path || ''))}: ciérrala en el editor, la terminal o el servidor que la tenga abierta y vuelve a probar (${e.code || e.message}). No se ha cambiado nada`);
  }
  if (runtime) raw.runtime = WORKSPACE;
  writeRaw(root, ROOT_WS, raw);
  // Las rutas de las apps que hay apuntadas en la configuración: su origen, de dónde salió cada pieza del catálogo…
  if (paths.length) for (const f of walk(configDir(root))) {
    if (!/\.(ya?ml|json)$/.test(f) || /^(\.git|resources|node_modules)\//.test(f)) continue;
    const file = configDir(root, f), text = readText(file, ''), next = moved(text);
    if (next !== text) writeText(file, next);
  }
  // Las carpetas de antes que se han quedado vacías.
  for (const d of [path.join(trash, `${stamp}-workspace`), path.join(root, 'runtimes')]) { try { fs.rmdirSync(d); } catch { /* queda algo dentro: se conserva */ } }
  if (runtime && exists(path.join(root, 'runtimes'))) {
    try { move(path.join(root, 'runtimes'), path.join(trash, `${stamp}-runtimes`)); } catch { onLog('warn', 'runtimes/ no se ha podido quitar (hay algo abierto dentro). Ya no se usa: bórrala cuando quieras'); }
  }
  ensureGitignore(root, loadManifest(root));
  if (of('planner').length) ownRepo(root, 'planner', 'El planner, en su carpeta');
  saveManifest(root, of('config').length ? 'El manifiesto, en su carpeta' : 'Un solo workspace, con todas las apps');
  for (const s of olds) { onLog('info', `Workspace ${s.ws}: su configuración ya es la del proyecto`); if (s.memory.length) onLog('info', `La memoria de ${s.ws} (${s.memory.join(', ')}) sigue en .necodemicon/memory/: el proyecto usa la suya`); }
  if (runtime || olds.length) { try { install(root, ROOT_WS, { skipRepos: true }); } catch (e) { onLog('warn', e.message); } }
  onLog('success', 'Estructura actualizada');
  const tracked = exists(path.join(root, '.git')) && !!git(root, ['ls-files', '--', DIR]).out;
  if (tracked) onLog('info', 'El git del proyecto verá .necodemicon/ como borrada: haz commit de ese cambio');
  return { moved: done.length, blocked, tracked };
}
