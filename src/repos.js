import fs from 'node:fs';
import path from 'node:path';
import { git, exists, isDir, NecoError, slug } from './util.js';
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

export function addRepo(root, ws, { name, source, ref, mode = 'clone', depth }) {
  if (!source) throw new NecoError('Falta el origen del repositorio');
  source = normalizeSource(root, source);
  const n = slug(name || repoName(source));
  if (!n) throw new NecoError('Indica un nombre para el repositorio');
  if (!['clone', 'worktree'].includes(mode)) throw new NecoError('mode debe ser clone o worktree');
  updateRaw(root, ws, (m) => {
    m.repos = m.repos || [];
    if (m.repos.some((r) => r.name === n)) throw new NecoError(`Ya existe el repositorio ${n}`);
    m.repos.push({ name: n, source, ...(ref ? { ref } : {}), mode, ...(depth ? { depth: Number(depth) } : {}) });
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

/** Descarga (clone/worktree) los repos que falten en runtime/repos. */
export function syncRepos(root, m, rt, { log = () => {}, dryRun = false } = {}) {
  for (const r of m.repos || []) {
    const dest = path.join(rt, 'repos', r.name);
    if (exists(dest)) continue;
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
  const branch = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']).out;
  const commit = git(dir, ['rev-parse', '--short', 'HEAD']).out;
  const porcelain = git(dir, ['status', '--porcelain']).out;
  const ab = git(dir, ['rev-list', '--left-right', '--count', '@{u}...HEAD']);
  const [behind, ahead] = ab.ok ? ab.out.split(/\s+/).map(Number) : [null, null];
  const isWorktree = fs.statSync(path.join(dir, '.git'), { throwIfNoEntry: false })?.isFile() ?? false;
  const shallow = git(dir, ['rev-parse', '--is-shallow-repository']).out === 'true';
  return {
    name: r.name, source: r.source, downloaded: true,
    mode: isWorktree ? 'worktree' : 'clone',
    tags: [isWorktree ? 'WORKTREE' : 'CLONE', shallow ? `DEPTH ${r.depth || ''}`.trim() : 'FULL'],
    branch, commit, savedBranch: r.ref || null,
    status: porcelain ? 'dirty' : 'clean',
    changes: porcelain ? porcelain.split('\n').length : 0,
    ahead, behind,
  };
}

export function reposState(root, ws) {
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  return (m.repos || []).map((r) => repoState(path.join(rt, 'repos', r.name), r));
}

export function repoChanges(root, ws, name) {
  const m = loadManifest(root, ws);
  const r = (m.repos || []).find((x) => x.name === name);
  if (!r) throw new NecoError(`No existe el repositorio ${name}`);
  const dir = path.join(runtimeDir(root, m), 'repos', name);
  if (!exists(dir)) return { files: [], diff: '' };
  const files = git(dir, ['status', '--porcelain']).raw.split(/\r?\n/).filter(Boolean).map((l) => ({ status: l.slice(0, 2).trim(), file: l.slice(3) }));
  const diff = git(dir, ['diff', 'HEAD', '--no-color'], { maxBuffer: 20 * 1024 * 1024 }).out;
  return { files, diff };
}

export function fetchRepos(root, ws) {
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  return (m.repos || []).map((r) => {
    const dir = path.join(rt, 'repos', r.name);
    return { name: r.name, ok: exists(dir) ? git(dir, ['fetch', '--quiet']).ok : false };
  });
}

/** Carpeta de un repositorio del workspace (exista o no). */
export function repoDir(root, ws, name) {
  const m = loadManifest(root, ws);
  if (!(m.repos || []).some((x) => x.name === name)) throw new NecoError(`No existe el repositorio ${name}`);
  return path.join(runtimeDir(root, m), 'repos', name);
}

/** Todas las carpetas de repos descargados, de todos los workspaces. */
export function allRepoDirs(root, workspaces) {
  const out = new Set();
  for (const ws of workspaces) {
    try {
      const m = loadManifest(root, ws);
      for (const r of m.repos || []) { const d = path.join(runtimeDir(root, m), 'repos', r.name); if (exists(path.join(d, '.git'))) out.add(d); }
    } catch { /* workspace roto */ }
  }
  return [...out];
}
