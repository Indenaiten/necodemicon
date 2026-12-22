// El repositorio del manifiesto: manifest/ tiene su propio git, y con él se recrea el proyecto entero (ver recreate.js).
// En los proyectos anteriores es .necodemicon/, que se publica en una branch dedicada («necodemicon») del repositorio de la
// aplicación. Modos:
//   push          -> los cambios se publican directamente en la branch
//   pull-request  -> se publican en una branch necodemicon-update/<fecha> y se abre un PR
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { git as rawGit, exists, readText, writeText, NecoError } from './util.js';
import { CONFIG, DIR, configDir, configName, readRaw, updateRaw, listWorkspaces, loadManifest, runtimeDir, ROOT_WS } from './manifest.js';
import { repoFolder, repoState } from './repos.js';
import { ownRepo } from './memory/git.js';
import { snapshot } from './blueprint.js';

export const defaultBranch = (root) => (configName(root) === CONFIG ? 'main' : 'necodemicon');
const MODES = ['push', 'pull-request'];

const cfgDir = (root) => configDir(root);
const isRepo = (root) => exists(path.join(cfgDir(root), '.git'));
const hasRemote = (root) => isRepo(root) && /\[remote "origin"\]/.test(readText(path.join(cfgDir(root), '.git', 'config'), ''));

function g(root, args, opts) { return rawGit(cfgDir(root), args, opts); }
function must(root, args, what) {
  const r = g(root, args);
  if (!r.ok) throw new NecoError(`${what}: ${(r.err || r.out).split('\n').filter(Boolean).slice(-3).join(' · ')}`);
  return r;
}

/** Usa la identidad git del usuario; si no hay, una genérica para que el commit no falle. */
function identity(root) {
  const email = g(root, ['config', 'user.email']).out;
  const name = g(root, ['config', 'user.name']).out;
  return [...(email ? [] : ['-c', 'user.email=necodemicon@localhost']), ...(name ? [] : ['-c', 'user.name=necodemicon'])];
}

/**
 * Rama y modo se guardan en <carpeta>/.git/config (necodemicon.branch / necodemicon.mode) para
 * poder operar aunque el manifiesto tenga marcas de conflicto; el manifiesto
 * (sync:) es la referencia compartida con el equipo.
 */
export function syncConfig(root) {
  let s = {};
  try { const m = readRaw(root); s = { ...(m.sync || {}), mode: m.sync?.mode || m['sync-mode'] }; } catch { /* manifiesto ilegible (p. ej. conflicto) */ }
  if (isRepo(root)) {
    const gb = g(root, ['config', 'necodemicon.branch']).out;
    const gm = g(root, ['config', 'necodemicon.mode']).out;
    s = { ...s, remote: g(root, ['remote', 'get-url', 'origin']).out || s.remote, branch: gb || s.branch, mode: gm || s.mode };
  }
  return { remote: s.remote || null, branch: s.branch || defaultBranch(root), mode: MODES.includes(s.mode) ? s.mode : 'push' };
}

function saveSyncToManifest(root, sync) {
  const cur = readRaw(root);
  if (JSON.stringify(cur.sync) === JSON.stringify(sync) && !cur['sync-mode']) return;
  updateRaw(root, ROOT_WS, (m) => { m.sync = sync; delete m['sync-mode']; });
}

function remoteBranchExists(root, branch) {
  const r = must(root, ['ls-remote', '--heads', 'origin', branch], 'No se pudo consultar el remoto');
  return r.out.length > 0;
}

function ensureIgnores(root) {
  const gi = path.join(cfgDir(root), '.gitignore');
  const cur = readText(gi, '');
  // Lo local, lo que tiene su propio git y lo que se regenera no viaja con la configuración del equipo.
  const need = ['cache/', 'sessions/', 'memory/', 'planner/.neco/', 'docs/node_modules/', 'docs/.docusaurus/', 'docs/build/'].filter((l) => !cur.split(/\r?\n/).includes(l));
  if (need.length) writeText(gi, cur + (cur && !cur.endsWith('\n') ? '\n' : '') + need.join('\n') + '\n');
  // Si la raíz del proyecto es a su vez un repo git, esta carpeta no debe versionarse ahí
  const top = rawGit(root, ['rev-parse', '--show-toplevel']);
  if (top.ok && path.resolve(top.out) === path.resolve(root)) {
    const rgi = path.join(root, '.gitignore');
    const rc = readText(rgi, '');
    const line = configName(root) === CONFIG ? `/${CONFIG}/` : `${DIR}/`;
    if (!rc.split(/\r?\n/).includes(line)) writeText(rgi, rc + (rc && !rc.endsWith('\n') ? '\n' : '') + `${line}\n`);
  }
}

/**
 * Primera configuración. Si la branch no existe en el remoto -> PUBLISH;
 * si existe -> PULL (la configuración del equipo sustituye a la local; se guarda copia).
 */
export function setup(root, { remote, branch, mode = 'push' } = {}) {
  branch = branch || defaultBranch(root);
  if (/^[\w.-]+\/[\w.-]+$/.test(remote || '')) remote = `https://github.com/${remote}.git`;
  if (!remote) throw new NecoError('Indica el repositorio remoto (URL o ruta) de la aplicación');
  if (!MODES.includes(mode)) throw new NecoError(`Modo inválido: ${mode} (push | pull-request)`);
  if (!/^[\w./-]+$/.test(branch)) throw new NecoError('Nombre de branch inválido');
  if (!isRepo(root)) must(root, ['init', '-q', '-b', branch], 'git init');
  // ficheros generados con LF: evita cambios fantasma por conversión de finales de línea
  g(root, ['config', 'core.autocrlf', 'false']);
  g(root, ['config', 'necodemicon.branch', branch]);
  g(root, ['config', 'necodemicon.mode', mode]);
  const hasOrigin = g(root, ['remote', 'get-url', 'origin']).ok;
  must(root, ['remote', hasOrigin ? 'set-url' : 'add', 'origin', remote], 'Configurar remoto');
  ensureIgnores(root);

  if (remoteBranchExists(root, branch)) {
    must(root, ['fetch', '-q', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], 'fetch');
    if (!g(root, ['cat-file', '-e', `origin/${branch}:manifest.yaml`]).ok) { g(root, ['remote', 'remove', 'origin']); throw new NecoError('Ese repositorio ya tiene otras cosas y no es un manifiesto. Usa uno vacío'); }
    if (g(root, ['rev-parse', '--verify', '-q', 'HEAD']).ok) commitAll(root, 'Antes del pull de la configuración');
    const backup = path.join(root, DIR, 'cache', `pre-sync-${Date.now()}`);
    fs.mkdirSync(backup, { recursive: true });
    fs.copyFileSync(path.join(cfgDir(root), 'manifest.yaml'), path.join(backup, 'manifest.yaml'));
    must(root, ['checkout', '-q', '-f', '-B', branch, `origin/${branch}`], 'checkout');
    must(root, ['branch', '-q', `--set-upstream-to=origin/${branch}`], 'upstream');
    // el modo del equipo (si la branch remota lo define) prevalece
    const teamMode = readRaw(root).sync?.mode;
    if (MODES.includes(teamMode)) g(root, ['config', 'necodemicon.mode', teamMode]);
    const remoteSync = readRaw(root).sync;
    if (!remoteSync) saveSyncToManifest(root, { remote, branch, mode });
    return { action: 'pull', backup: path.relative(root, backup), status: status(root) };
  }
  saveSyncToManifest(root, { remote, branch, mode });
  if (g(root, ['rev-parse', '--verify', '-q', 'HEAD']).ok) must(root, ['checkout', '-q', '-B', branch], 'checkout'); else g(root, ['symbolic-ref', 'HEAD', `refs/heads/${branch}`]);
  commitAll(root, 'necodemicon: publicar configuración inicial');
  must(root, ['push', '-q', '-u', 'origin', branch], 'push');
  return { action: 'publish', status: status(root) };
}

function commitAll(root, message) {
  snapshot(root); // De dónde sale cada carpeta: con eso se puede recrear el proyecto.
  must(root, ['add', '-A'], 'git add');
  if (!g(root, ['status', '--porcelain']).out) return false;
  must(root, [...identity(root), 'commit', '-q', '-m', message], 'commit');
  return true;
}

export function fetch(root) {
  if (!isRepo(root)) return false;
  const { branch } = syncConfig(root);
  return g(root, ['fetch', '-q', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`]).ok;
}

const changesOf = (root) => g(root, ['status', '--porcelain']).raw.split(/\r?\n/).filter(Boolean).map((l) => ({ status: l.slice(0, 2).trim(), file: l.slice(3) }));

/** Guarda en el git del manifiesto lo que haya cambiado, sin publicarlo. Lo crea si falta. */
export function saveManifest(root, message = 'Actualiza la configuración') {
  if (configName(root) !== CONFIG) return false;
  if (!isRepo(root)) { if (!ownRepo(root, CONFIG, message)) return false; g(root, ['config', 'core.autocrlf', 'false']); ensureIgnores(root); }
  return commitAll(root, message);
}

/** Estado: not-configured | unpublished | conflict | local-changes | diverged | ahead | behind | in-sync */
export function status(root, { doFetch = false } = {}) {
  const cfg = syncConfig(root);
  const base = { path: configName(root), ...cfg, ahead: 0, behind: 0, changes: [], conflicts: [] };
  if (!isRepo(root)) return { ...base, status: 'not-configured' };
  if (!hasRemote(root)) return { ...base, remote: null, status: 'not-configured', changes: changesOf(root), lastCommit: g(root, ['log', '-1', '--format=%h %s (%cr)']).out || null };
  let fetchOk = null;
  if (doFetch) fetchOk = fetch(root);
  const head = g(root, ['rev-parse', '--abbrev-ref', 'HEAD']).out;
  const hasCommit = g(root, ['rev-parse', '--verify', '-q', 'HEAD']).ok;
  const remoteRef = g(root, ['rev-parse', '--verify', '-q', `refs/remotes/origin/${cfg.branch}`]).ok;
  const changes = changesOf(root);
  const conflicts = g(root, ['diff', '--name-only', '--diff-filter=U']).out.split('\n').filter(Boolean);
  const merging = exists(path.join(cfgDir(root), '.git', 'MERGE_HEAD'));
  let ahead = 0, behind = 0;
  if (hasCommit && remoteRef) {
    const r = g(root, ['rev-list', '--left-right', '--count', `origin/${cfg.branch}...HEAD`]);
    if (r.ok) [behind, ahead] = r.out.split(/\s+/).map(Number);
  }
  let st;
  if (merging || conflicts.length) st = 'conflict';
  else if (!remoteRef) st = 'unpublished';
  else if (ahead && behind) st = 'diverged';
  else if (changes.length) st = 'local-changes';
  else if (ahead) st = 'ahead';
  else if (behind) st = 'behind';
  else st = 'in-sync';
  const last = g(root, ['log', '-1', '--format=%h %s (%cr)']).out;
  return { ...base, status: st, localBranch: head, ahead, behind, changes, conflicts, merging, fetched: fetchOk, lastCommit: last || null };
}

function requireRepo(root) {
  if (!hasRemote(root)) throw new NecoError('El manifiesto no está conectado a ningún repositorio. Usa `neco sync setup <remoto>`.');
}

/** FETCH AND FAST-FORWARD */
export function pull(root) {
  requireRepo(root);
  const { branch } = syncConfig(root);
  if (!fetch(root)) throw new NecoError('No se pudo hacer fetch del remoto');
  const st = status(root);
  if (st.status === 'conflict') throw new NecoError('Hay un merge con conflictos en curso: resuélvelo primero');
  if (st.ahead && st.behind) throw new NecoError('La configuración local y la remota han divergido: usa "Resolver conflictos"');
  if (!st.behind) return { updated: false, status: st };
  const r = g(root, ['merge', '-q', '--ff-only', `origin/${branch}`]);
  if (!r.ok) throw new NecoError(`No se pudo avanzar (fast-forward). ¿Cambios locales sin publicar en los mismos ficheros? ${r.err.split('\n').slice(-2).join(' ')}`);
  return { updated: true, status: status(root) };
}

/** Publica los cambios locales según el modo (push o pull-request). */
export function publish(root, { message } = {}) {
  requireRepo(root);
  const cfg = syncConfig(root);
  const st0 = status(root, { doFetch: true });
  if (st0.status === 'conflict') throw new NecoError('Hay conflictos sin resolver');
  if (st0.behind && cfg.mode === 'push') {
    throw new NecoError(`El remoto tiene ${st0.behind} commits nuevos: haz pull (o resuelve) antes de publicar`);
  }
  const committed = commitAll(root, message || `necodemicon: actualizar configuración (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`);
  const st = status(root);
  if (!st.ahead && st.status !== 'unpublished') return { published: false, reason: committed ? 'sin cambios' : 'No hay cambios que publicar', status: st };

  if (cfg.mode === 'push') {
    must(root, ['push', '-q', '-u', 'origin', cfg.branch], 'push');
    return { published: true, mode: 'push', status: status(root) };
  }
  // pull-request: branch temporal + PR (gh) o enlace de comparación
  const prBranch = `necodemicon-update/${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}`;
  must(root, ['push', '-q', 'origin', `HEAD:refs/heads/${prBranch}`], 'push de la branch del PR');
  let prUrl = null, note = null;
  const gh = spawnSync('gh', ['pr', 'create', '--base', cfg.branch, '--head', prBranch, '--title', 'necodemicon: actualizar configuración de IA', '--body', 'Cambios de configuración publicados con `neco sync publish`.'],
    { cwd: cfgDir(root), encoding: 'utf8', windowsHide: true, shell: false });
  if (gh.status === 0) prUrl = gh.stdout.trim().split('\n').pop();
  else {
    const web = githubWebUrl(cfg.remote);
    if (web) prUrl = `${web}/compare/${cfg.branch}...${prBranch}?expand=1`;
    note = 'No se pudo crear el PR con gh; ábrelo desde el enlace o en tu forja.';
  }
  // la branch local vuelve a seguir al remoto; los cambios quedan en el PR
  return { published: true, mode: 'pull-request', branch: prBranch, prUrl, note, status: status(root) };
}

function githubWebUrl(remote) {
  const m = /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/.exec(remote || '');
  return m ? `https://github.com/${m[1]}` : null;
}

/**
 * RESOLVE CONFLICTS
 *   strategy: merge (manual) | ours (prioriza local) | theirs (prioriza remoto)
 *   op: start | continue | abort
 */
export function resolve(root, { strategy = 'merge', op = 'start' } = {}) {
  requireRepo(root);
  const { branch } = syncConfig(root);
  if (op === 'abort') { must(root, ['merge', '--abort'], 'merge --abort'); return { status: status(root) }; }
  if (op === 'continue') {
    const left = status(root).changes.filter((c) => /U|AA|DD/.test(c.status));
    for (const c of left) {
      const txt = readText(path.join(cfgDir(root), c.file), '');
      if (/^(<{7}|>{7}) /m.test(txt)) throw new NecoError(`Aún hay marcas de conflicto en ${c.file}`);
    }
    must(root, ['add', '-A'], 'git add');
    must(root, [...identity(root), 'commit', '-q', '--no-edit'], 'commit del merge');
    return { status: status(root) };
  }
  fetch(root);
  commitAll(root, 'necodemicon: cambios locales antes de integrar');
  const args = ['merge', '--no-edit', ...(strategy === 'ours' ? ['-X', 'ours'] : strategy === 'theirs' ? ['-X', 'theirs'] : []), `origin/${branch}`];
  const r = g(root, [...identity(root), ...args]);
  const st = status(root);
  if (!r.ok && !st.conflicts.length) throw new NecoError(`merge: ${r.err.split('\n').slice(-2).join(' ')}`);
  return { merged: r.ok, conflicts: st.conflicts, status: st };
}

export function readConfigFile(root, rel) {
  const p = path.resolve(cfgDir(root), rel);
  if (!p.startsWith(path.resolve(cfgDir(root)) + path.sep) || p.includes(`${path.sep}.git${path.sep}`)) throw new NecoError('Ruta no permitida');
  return readText(p, '');
}

export function writeConfigFile(root, rel, content) {
  readConfigFile(root, rel); // valida la ruta
  writeText(path.resolve(cfgDir(root), rel), content);
}

export function diff(root) {
  if (!isRepo(root)) return '';
  const hasCommit = g(root, ['rev-parse', '--verify', '-q', 'HEAD']).ok;
  return hasCommit ? g(root, ['diff', 'HEAD', '--no-color'], { maxBuffer: 20 * 1024 * 1024 }).raw : '';
}

/* ---------- Repository branch backup ---------- */

/** Compara, para cada workspace, la branch guardada de cada repo con la actual del runtime. */
export function branchBackup(root) {
  const out = [];
  for (const ws of listWorkspaces(root)) {
    let m, raw;
    try { m = loadManifest(root, ws); raw = readRaw(root, ws); } catch { continue; }
    const own = new Set((raw.repos || []).map((r) => r.name));
    for (const r of m.repos || []) {
      const dir = repoFolder(root, runtimeDir(root, m), r);
      const st = repoState(dir, r);
      if (!st.downloaded) continue;
      const upstream = rawGit(dir, ['rev-parse', '--abbrev-ref', '@{u}']);
      const current = st.branch === 'HEAD' ? st.commit : st.branch;
      out.push({ workspace: ws, repo: r.name, saved: r.ref || null, current, upstream: upstream.ok ? upstream.out : null, differs: (r.ref || null) !== current, inherited: !own.has(r.name) });
    }
  }
  return out;
}

/** UPDATE SAVED BRANCHES: guarda en cada manifiesto la branch actual de sus repos. */
export function updateSavedBranches(root) {
  const changed = [];
  for (const b of branchBackup(root)) {
    if (!b.differs || b.inherited) continue;
    updateRaw(root, b.workspace, (m) => {
      const r = (m.repos || []).find((x) => x.name === b.repo);
      if (r) { r.ref = b.current; changed.push(b); }
    });
  }
  return changed;
}
