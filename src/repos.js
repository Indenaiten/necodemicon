import fs from 'node:fs';
import path from 'node:path';
import { git, exists, isDir, isInside, NecoError, slug } from './util.js';
import { toGitUrl } from './resources.js';
import { loadManifest, runtimeDir, updateRaw } from './manifest.js';

/** Lo que se suele escribir o pegar como origen: «org/repo» y las direcciones de una rama en la web de GitHub. */
export function normalizeSource(base, source) {
  const s = String(source || '').trim();
  const web = /^https?:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/tree\/([\w./-]+)$/.exec(s);
  if (web) return `github:${web[1]}@${web[2]}`;
  return /^\w[\w.-]*\/[\w.-]+$/.test(s) && !exists(path.resolve(base, s)) ? `github:${s}` : s;
}

/** Nombre de carpeta para un origen: «git@github.com:org/web.git» y «github:org/web@dev» → web. */
export const repoName = (source) => path.basename(source.replace(/^github:/, '').replace(/^git@[^:]+:/, '').replace(/^\w+:\/\/(?:[^/@]+@)?/, '').replace(/@[\w./-]+$/, '').replace(/[\\/]+$/, '').replace(/\.git$/, ''));

/** ¿Las apps van en workspace/<ws>/<app>? En los proyectos anteriores se traían a runtimes/<ws>/repos/<app>. */
export const isFlat = (rt) => path.basename(path.dirname(rt)) === 'workspace';
export const repoHome = (rt, name) => (isFlat(rt) && !exists(path.join(rt, 'repos', name)) ? path.join(rt, name) : path.join(rt, 'repos', name));
// Lo que Necodemicon genera junto a las apps.
const TAKEN = new Set(['repos', 'worktrees', 'components', 'agents', 'prompts', 'skills']);

/**
 * Carpeta de un repositorio. Los que se traen (clone o worktree) van a workspace/<ws>/<nombre>; las apps del proyecto
 * (mode local, ver newApp) están en su carpeta, dentro del proyecto, con su propio git.
 */
export function repoFolder(root, rt, r) {
  if (r.mode === 'local') { const d = path.resolve(root, String(r.source)); if (isInside(root, d)) return d; }
  return repoHome(rt, r.name);
}

/** "github:org/repo@ref" | url | ruta local  ->  { url, ref, local } */
export function parseSource(root, source, ref) {
  const gh = /^github:([^@]+?)(?:@(.+))?$/.exec(source);
  if (gh) return { url: `https://github.com/${gh[1]}.git`, ref: ref || gh[2], local: null };
  const at = /^(.*\.git|https?:\/\/(?:[^@/]+@)?[^@/]+\/[^@]+?)@([\w./-]+)$/.exec(source);
  if (at && toGitUrl(at[1])) return { url: at[1], ref: ref || at[2], local: null };
  if (toGitUrl(source)) return { url: source, ref, local: null };
  const local = path.resolve(root, source);
  return { url: local, ref, local };
}

/** `mode`: clone o worktree (se trae al workspace), o local (una carpeta del proyecto con su propio git). */
export function addRepo(root, ws, { name, source, ref, mode = 'clone', depth }) {
  if (!source) throw new NecoError('Falta el origen del repositorio');
  if (!['clone', 'worktree', 'local'].includes(mode)) throw new NecoError('mode debe ser clone, worktree o local');
  if (mode === 'local') {
    const dir = path.resolve(root, String(source));
    if (!isInside(root, dir)) throw new NecoError('Una app del proyecto tiene que estar dentro de su carpeta');
    if (!exists(path.join(dir, '.git'))) throw new NecoError(`${source} no es un repositorio de git`);
    source = path.relative(root, dir).split(path.sep).join('/');
  } else source = normalizeSource(root, source);
  const n = slug(name || (mode === 'local' ? path.basename(source) : repoName(source)));
  if (!n) throw new NecoError('Indica un nombre para el repositorio');
  if (TAKEN.has(n) && mode !== 'local') throw new NecoError(`«${n}» lo usa Necodemicon en el workspace: ponle otro nombre`);
  updateRaw(root, ws, (m) => {
    m.repos = m.repos || [];
    if (m.repos.some((r) => r.name === n)) throw new NecoError(`Ya existe el repositorio ${n}`);
    m.repos.push(mode === 'local' ? { name: n, source, mode } : { name: n, source, ...(ref ? { ref } : {}), mode, ...(depth ? { depth: Number(depth) } : {}) });
  });
  return n;
}

export function removeRepo(root, ws, name) {
  updateRaw(root, ws, (m) => {
    const before = (m.repos || []).length;
    m.repos = (m.repos || []).filter((r) => r.name !== name);
    if (m.repos.length === before) throw new NecoError(`No existe el repositorio ${name} en ${ws}`);
  });
}

/** Descarga (clone/worktree) los repos que falten en el workspace. */
export function syncRepos(root, m, rt, { log = () => {}, dryRun = false } = {}) {
  for (const r of m.repos || []) {
    const dest = repoFolder(root, rt, r);
    if (exists(dest)) continue;
    if (r.mode === 'local') { log(`App ${r.name}: no existe la carpeta ${r.source}`, 'warn'); continue; }
    const src = parseSource(root, r.source, r.ref);
    log(`Repo ${r.name}: ${r.mode === 'worktree' ? 'worktree' : 'clone'} de ${r.source}`);
    if (dryRun) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    let res;
    if (r.mode === 'worktree' && src.local && isDir(src.local)) {
      res = git(src.local, ['worktree', 'add', dest, ...(src.ref ? [src.ref] : [])]);
      if (!res.ok) res = git(src.local, ['worktree', 'add', '--detach', dest, ...(src.ref ? [src.ref] : [])]);
    } else {
      if (r.mode === 'worktree') log(`Repo ${r.name}: worktree requiere un repo local; se clona`, 'warn');
      res = git(root, ['clone', ...(r.depth ? ['--depth', String(r.depth)] : []), ...(src.ref ? ['--branch', src.ref] : []), src.url, dest]);
    }
    if (!res.ok) log(`Repo ${r.name}: ${res.err.split('\n').pop()}`, 'error');
  }
}

export function repoState(dir, r) {
  if (!exists(dir)) return { name: r.name, source: r.source, mode: r.mode || 'clone', downloaded: false };
  const local = r.mode === 'local';
  const branch = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']).out;
  const commit = git(dir, ['rev-parse', '--short', 'HEAD']).out;
  const porcelain = git(dir, ['status', '--porcelain']).out;
  const ab = git(dir, ['rev-list', '--left-right', '--count', '@{u}...HEAD']);
  const [behind, ahead] = ab.ok ? ab.out.split(/\s+/).map(Number) : [null, null];
  const isWorktree = fs.statSync(path.join(dir, '.git'), { throwIfNoEntry: false })?.isFile() ?? false;
  const shallow = git(dir, ['rev-parse', '--is-shallow-repository']).out === 'true';
  return {
    name: r.name, source: r.source, downloaded: true,
    mode: local ? 'local' : isWorktree ? 'worktree' : 'clone',
    tags: local ? ['LOCAL'] : [isWorktree ? 'WORKTREE' : 'CLONE', shallow ? `DEPTH ${r.depth || ''}`.trim() : 'FULL'],
    branch, commit, savedBranch: r.ref || null,
    status: porcelain ? 'dirty' : 'clean',
    changes: porcelain ? porcelain.split('\n').length : 0,
    ahead, behind,
  };
}

export function reposState(root, ws) {
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  return (m.repos || []).map((r) => repoState(repoFolder(root, rt, r), r));
}

export function repoChanges(root, ws, name) {
  const m = loadManifest(root, ws);
  const r = (m.repos || []).find((x) => x.name === name);
  if (!r) throw new NecoError(`No existe el repositorio ${name}`);
  const dir = repoFolder(root, runtimeDir(root, m), r);
  if (!exists(dir)) return { files: [], diff: '' };
  const files = git(dir, ['status', '--porcelain']).raw.split(/\r?\n/).filter(Boolean).map((l) => ({ status: l.slice(0, 2).trim(), file: l.slice(3) }));
  const diff = git(dir, ['diff', 'HEAD', '--no-color'], { maxBuffer: 20 * 1024 * 1024 }).out;
  return { files, diff };
}

export function fetchRepos(root, ws) {
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  return (m.repos || []).map((r) => {
    const dir = repoFolder(root, rt, r);
    // Una app nueva aún no tiene remoto: no hay nada que consultar y no es un error.
    return { name: r.name, ok: !exists(dir) ? false : r.mode === 'local' && !git(dir, ['remote']).out ? true : git(dir, ['fetch', '--quiet']).ok };
  });
}

/** Carpeta de un repositorio del workspace (exista o no). */
export function repoDir(root, ws, name) {
  const m = loadManifest(root, ws);
  const r = (m.repos || []).find((x) => x.name === name);
  if (!r) throw new NecoError(`No existe el repositorio ${name}`);
  return repoFolder(root, runtimeDir(root, m), r);
}

/** Todas las carpetas de repos descargados, de todos los workspaces. */
export function allRepoDirs(root, workspaces) {
  const out = new Set();
  for (const ws of workspaces) {
    try {
      const m = loadManifest(root, ws);
      for (const r of m.repos || []) { const d = repoFolder(root, runtimeDir(root, m), r); if (exists(path.join(d, '.git'))) out.add(d); }
    } catch { /* workspace roto */ }
  }
  return [...out];
}
