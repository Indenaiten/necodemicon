// `neco adopt`: convierte código que ya existe en un proyecto de Necodemicon. En una carpeta con varios proyectos, cada
// uno pasa a ser una app de su workspace; en la de un proyecto, ese es la única; y dentro de un proyecto de Necodemicon,
// añade los que aún no estén. Cada app conserva su git. Se mueve con renombrados: si uno falla, se deshacen los demás.
import fs from 'node:fs';
import path from 'node:path';
import { ASSISTANT_IDS, CONFIG, ROOT_WS, WORKSPACE, isProject, loadManifest, runtimeDir } from './manifest.js';
import { TAKEN, addRepo, isFlat, repoFolder } from './repos.js';
import { originOf } from './blueprint.js';
import { detectStack } from './stack.js';
import { NecoError, exists, git, isDir, listDir, readText, writeText, slug } from './util.js';

const FILES = new Set(['package.json', 'deno.json', 'pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', 'go.mod', 'Cargo.toml', 'Gemfile', 'composer.json', 'pubspec.yaml', 'mix.exs', 'CMakeLists.txt', 'Package.swift', 'index.html', 'Dockerfile']);
const SKIP = /^(\..*|node_modules|dist|build|out|target|vendor|coverage|venv|__pycache__|bin|obj)$/i;
// Lo que Necodemicon pone en la raíz de un proyecto no son apps.
const OWN = new Set([CONFIG, WORKSPACE, 'planner', 'notebook', 'pocket', 'catalog', 'docs', 'media', 'diagrams', 'service', 'runtimes', '.necodemicon']);
const posix = (p) => p.split(path.sep).join('/');
const hasCode = (dir) => listDir(dir).some((e) => e.isFile() && (FILES.has(e.name) || /\.(csproj|sln)$/i.test(e.name)));
const hasGit = (dir) => exists(path.join(dir, '.git'));
/** Un submódulo depende del repositorio en el que está: no se puede mover solo. */
const isSubmodule = (dir) => /^gitdir:\s*\.\./.test(fs.statSync(path.join(dir, '.git'), { throwIfNoEntry: false })?.isFile() ? readText(path.join(dir, '.git'), '') : '');

function describe(root, dir, taken) {
  let name = slug(path.basename(dir)) || 'app';
  if (TAKEN.has(name)) name = `${name}-app`; // esos nombres los usa Necodemicon en el workspace
  // Dos carpetas que se llaman igual (web/app y movil/app): se distinguen por la de encima.
  if (taken.has(name)) name = slug(`${path.basename(path.dirname(dir))}-${path.basename(dir)}`);
  for (let i = 2, base = name; taken.has(name); i++) name = `${base}-${i}`;
  taken.add(name);
  return { name, path: posix(path.relative(root, dir)) || '.', git: hasGit(dir), remote: hasGit(dir) ? originOf(dir) : null, stack: detectStack([dir]).slice(0, 5) };
}

/**
 * Qué hay en una carpeta: `{ kind, root, apps: [{ name, path, git, remote, stack }], skipped: [texto…] }`.
 * kind: one (es un proyecto), many (tiene varios dentro), project (ya es de Necodemicon y se le añaden) o none.
 */
export function findApps(folder) {
  const root = path.resolve(folder), apps = [], skipped = [], taken = new Set(), own = isProject(root);
  if (!isDir(root)) throw new NecoError(`No existe la carpeta ${root}`);
  const known = new Set();
  let ws = null;
  if (own) {
    const m = loadManifest(root), rt = runtimeDir(root, m);
    for (const r of m.repos || []) { taken.add(r.name); known.add(path.resolve(repoFolder(root, rt, r))); }
    if (isFlat(rt)) ws = rt;
  }
  const add = (dir) => { if (isSubmodule(dir)) skipped.push(`${posix(path.relative(root, dir))} es un submódulo de git: se queda donde está`); else apps.push(describe(root, dir, taken)); };
  // Con su git, solo cuentan los repositorios que tenga dentro si en la raíz no hay código: sacar del repositorio una
  // carpeta suya la daría por borrada (los monorepos son una sola app).
  const inner = (dir) => listDir(dir).filter((e) => e.isDirectory() && !SKIP.test(e.name) && !((dir === root && own) && OWN.has(e.name))).map((e) => path.join(dir, e.name));
  const nested = !own && hasGit(root), loose = (d) => (own ? !hasCode(root) && !(hasGit(root) && git(root, ['ls-files', '--', posix(path.relative(root, d))]).out) : !nested), only = (d) => hasGit(d) || (hasCode(d) && loose(d));
  if (!own && (hasCode(root) || (nested && !inner(root).some(hasGit)))) return { kind: 'one', root, apps: [describe(root, root, taken)], skipped };
  // Lo que se haya clonado a mano en el workspace y no esté apuntado.
  if (ws) for (const e of listDir(ws)) { const d = path.join(ws, e.name); if (e.isDirectory() && !SKIP.test(e.name) && !known.has(d) && hasGit(d)) add(d); }
  for (const d of inner(root)) {
    if (known.has(d) || isProject(d)) { if (isProject(d)) skipped.push(`${posix(path.relative(root, d))} ya es un proyecto de Necodemicon`); continue; }
    if (only(d)) { add(d); continue; }
    // Agrupadas un nivel más abajo: backend/api, frontend/web…
    for (const s of inner(d)) if (!known.has(s) && !isProject(s) && only(s)) add(s);
  }
  return { kind: own ? 'project' : apps.length ? 'many' : 'none', root, apps, skipped };
}

/** Repara los worktrees de un repositorio que ha cambiado de carpeta: guardan rutas absolutas. */
const repair = (dir) => { if (fs.statSync(path.join(dir, '.git')).isFile() || listDir(path.join(dir, '.git', 'worktrees')).length) git(dir, ['worktree', 'repair', ...listDir(path.join(dir, '.git', 'worktrees')).map((e) => path.dirname(readText(path.join(dir, '.git', 'worktrees', e.name, 'gitdir'), '').trim())).filter((x) => x && x !== '.')]); };

/**
 * Lo hace. `only`: nombres de las apps que se quieren (por defecto, todas). `keep`: sin mover nada, cada app se queda en
 * su carpeta (no vale para la de un solo proyecto). `project`: lo de createProject (nombre, asistentes, planner…).
 */
export async function adopt(folder, { only, keep = false, project = {} } = {}, { onLog = () => {} } = {}) {
  const found = findApps(folder), { root } = found, step = (m) => onLog('info', m);
  const pick = only?.length ? found.apps.filter((a) => only.includes(a.name)) : found.apps;
  if (only?.length && pick.length !== only.length) throw new NecoError(`No encuentro ${only.filter((n) => !pick.some((a) => a.name === n)).join(', ')} en ${root}`);
  if (!pick.length) throw new NecoError(found.kind === 'project' ? 'No hay ninguna app que añadir: las que tiene ya están en el workspace' : `No encuentro ningún proyecto en ${root}`);
  if (found.kind === 'one' && keep) throw new NecoError('La carpeta es la de la propia app, así que hay que moverla a workspace/. Para dejar el código en la raíz: neco init');
  // Todo lo que puede estar mal se mira antes de mover nada.
  const bad = (project.assistants || []).filter((a) => a && !ASSISTANT_IDS.includes(a));
  if (bad.length) throw new NecoError(`Asistentes desconocidos: ${bad.join(', ')}`);
  if (project.memory) (await import('./memory/index.js')).pickSystem(project.memory);
  const { createProject, projectId, projectName } = await import('./projects.js'), { install } = await import('./install.js'), { saveManifest } = await import('./sync.js');
  const fresh = found.kind !== 'project', ws = fresh ? path.join(root, WORKSPACE) : runtimeDir(root, loadManifest(root)), done = [];
  const move = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); done.push([from, to]); };
  const place = (a) => { const at = path.join(root, a.path); return keep || at.startsWith(ws + path.sep) ? at : isFlat(ws) ? path.join(ws, a.name) : path.join(ws, 'repos', a.name); };
  if (fresh && found.kind !== 'one' && listDir(ws).length) throw new NecoError(`${WORKSPACE}/ ya existe y no está vacía: es donde van las apps`);
  try {
    if (found.kind === 'one') {
      // La carpeta pasa a ser la del proyecto y todo lo que tenía, la app. Antes a un lado: puede tener ya un workspace/.
      const entries = listDir(root).map((e) => e.name), aside = path.join(root, `.neco-${Date.now()}`), to = place(pick[0]);
      for (const n of entries) move(path.join(root, n), path.join(aside, n));
      move(aside, to);
    } else for (const a of pick) if (place(a) !== path.join(root, a.path)) { if (exists(place(a))) throw new NecoError(`${posix(path.relative(root, place(a)))} ya existe`); move(path.join(root, a.path), place(a)); }
  } catch (e) {
    for (const [from, to] of done.reverse()) { try { fs.renameSync(to, from); } catch { /* se avisa abajo */ } }
    if (fresh) { try { fs.rmdirSync(ws); } catch { /* ya estaba, o tiene cosas */ } }
    if (found.kind === 'one') for (const e2 of listDir(root)) if (/^\.neco-\d+$/.test(e2.name)) { try { fs.rmdirSync(path.join(root, e2.name)); } catch { /* no está vacía */ } }
    if (e instanceof NecoError) throw e;
    throw new NecoError(`No se ha podido mover ${posix(path.relative(root, e.path || '')) || root}: ciérrala en el editor, la terminal o el servidor que la tenga abierta y vuelve a probar (${e.code || e.message}). No se ha cambiado nada`);
  }
  // Las carpetas que solo agrupaban apps se quedan vacías.
  for (const a of pick) { const up = path.dirname(a.path); if (!keep && up !== '.' && !up.startsWith(WORKSPACE)) { try { fs.rmdirSync(path.join(root, up)); } catch { /* tiene más cosas */ } } }
  let r = { root, id: projectId(root), name: fresh ? '' : projectName(root), warnings: [] };
  if (fresh) r = await createProject({ dir: root, name: project.name || path.basename(root), assistants: project.assistants, templates: project.templates, planner: project.planner !== false, memory: project.memory === undefined ? 'facts' : project.memory || undefined, docs: !!project.docs, git: project.git ?? true, description: project.description, permissions: project.permissions }, { onLog: (l, m) => { if (l !== 'success') onLog(l, m); } });
  for (const a of pick) {
    const dir = place(a), rel = posix(path.relative(root, dir));
    if (!hasGit(dir)) { git(dir, ['init', '-q', '-b', 'main']); step(`${a.name}: no tenía git, así que se le ha creado (sin ningún commit: haz tú el primero)`); } else repair(dir);
    if (!rel.startsWith(`${WORKSPACE}/`) && hasGit(root)) {
      const gi = path.join(root, '.gitignore'), cur = readText(gi, '');
      if (!cur.split(/\r?\n/).includes(`/${rel}/`)) writeText(gi, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}# app del proyecto con su propio git\n/${rel}/\n`);
    }
    addRepo(root, ROOT_WS, { name: a.name, source: rel, mode: 'local' });
    step(`App ${a.name} en ${rel}/`);
  }
  try { install(root, ROOT_WS, { skipRepos: true }); } catch (e) { r.warnings.push(e.message); onLog('warn', e.message); }
  saveManifest(root, `Apps: ${pick.map((a) => a.name).join(', ')}`);
  onLog('success', fresh ? `Proyecto ${r.name} listo, con ${pick.length === 1 ? 'su app' : `sus ${pick.length} apps`} en el workspace` : `${pick.length === 1 ? 'App añadida' : `${pick.length} apps añadidas`} al workspace`);
  return { ...r, apps: pick.map((a) => ({ name: a.name, path: posix(path.relative(root, place(a))) })) };
}
