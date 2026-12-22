// Git desde el dashboard: estado, historial, ramas, stash, commits (amend, reword, squash),
// merge/rebase con resolución de conflictos, remotos, push/pull y fork (con gh).
// Todo con argumentos separados (sin shell) y sin editores interactivos.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NecoError, exists, gitInit } from './util.js';
import { loadManifest, runtimeDir, listWorkspaces } from './manifest.js';
import { repoFolder } from './repos.js';

const ENV = { GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true', GIT_SEQUENCE_EDITOR: 'true', GIT_MERGE_AUTOEDIT: 'no', LC_ALL: 'C' };

function run(cwd, args, { allowFail = false, input, env = {} } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', input, maxBuffer: 50 * 1024 * 1024, windowsHide: true, env: { ...process.env, ...ENV, ...env } });
  if (r.error) throw new NecoError(`git: ${r.error.message}`);
  if (r.status !== 0 && !allowFail) throw new NecoError((r.stderr || r.stdout || `git ${args[0]} falló`).trim());
  return { ok: r.status === 0, out: (r.stdout || '').replace(/\s+$/, ''), err: (r.stderr || '').trim() };
}
const out = (cwd, args) => run(cwd, args).out;

/** ¿Está en un repositorio? Mirando las carpetas, sin lanzar git: se pregunta en cada página. */
const insideGit = (dir) => { for (let d = path.resolve(dir); ; d = path.dirname(d)) { if (exists(path.join(d, '.git'))) return true; if (path.dirname(d) === d) return false; } };
/** Repositorios gestionables: el del proyecto y los de los workspaces. */
export function gitRepos(root, ws) {
  const list = [];
  if (insideGit(root)) list.push({ id: 'project', name: 'Proyecto', dir: root });
  const m = loadManifest(root, ws);
  for (const r of m.repos || []) {
    const dir = repoFolder(root, runtimeDir(root, m), r);
    if (exists(path.join(dir, '.git'))) list.push({ id: r.name, name: r.name, dir });
  }
  return list;
}
export function repoPath(root, ws, id) {
  const r = gitRepos(root, ws).find((x) => x.id === id);
  if (!r) throw new NecoError(`No hay repositorio git «${id}»`);
  return r.dir;
}
export { listWorkspaces };

function opInProgress(dir) {
  const g = (p) => path.resolve(dir, out(dir, ['rev-parse', '--git-path', p]));
  if (exists(g('rebase-merge')) || exists(g('rebase-apply'))) return 'rebase';
  if (exists(g('MERGE_HEAD'))) return 'merge';
  if (exists(g('CHERRY_PICK_HEAD'))) return 'cherry-pick';
  if (exists(g('REVERT_HEAD'))) return 'revert';
  return null;
}

export function status(dir) {
  const st = run(dir, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']).out.split('\0');
  const info = { branch: null, upstream: null, ahead: 0, behind: 0, files: [], head: null };
  for (let i = 0; i < st.length; i++) {
    const l = st[i];
    if (!l) continue;
    if (l.startsWith('# branch.head ')) info.branch = l.slice(14);
    else if (l.startsWith('# branch.oid ')) info.head = l.slice(13, 20);
    else if (l.startsWith('# branch.upstream ')) info.upstream = l.slice(18);
    else if (l.startsWith('# branch.ab ')) { const [a, b] = l.slice(12).split(' '); info.ahead = +a; info.behind = -b; }
    else if (l[0] === '1') { const p = l.split(' '); info.files.push({ path: p.slice(8).join(' '), x: p[1][0], y: p[1][1] }); }
    else if (l[0] === '2') { const p = l.split(' '); info.files.push({ path: p.slice(9).join(' '), x: p[1][0], y: p[1][1], from: st[++i] }); }
    else if (l[0] === 'u') { const p = l.split(' '); info.files.push({ path: p.slice(10).join(' '), x: 'U', y: 'U', conflict: true }); }
    else if (l[0] === '?') info.files.push({ path: l.slice(2), x: '?', y: '?', untracked: true });
  }
  for (const f of info.files) { f.staged = f.x !== '.' && f.x !== '?' && !f.conflict; f.unstaged = f.y !== '.' || !!f.untracked; }
  info.operation = opInProgress(dir);
  info.stashes = run(dir, ['stash', 'list', '--format=%gd%x1f%s%x1f%cr'], { allowFail: true }).out.split('\n').filter(Boolean).map((l) => { const [ref, msg, when] = l.split('\x1f'); return { ref, message: msg, when }; });
  info.remotes = run(dir, ['remote', '-v'], { allowFail: true }).out.split('\n').filter((l) => l.endsWith('(fetch)')).map((l) => { const [name, url] = l.split(/\s+/); return { name, url }; });
  return info;
}

export function log(dir, { ref = 'HEAD', limit = 150, all = false } = {}) {
  const fmt = ['%H', '%h', '%P', '%an', '%ae', '%aI', '%D', '%s'].join('%x1f');
  const r = run(dir, ['log', `--format=${fmt}%x1e`, `-n${Math.min(+limit || 150, 1000)}`, ...(all ? ['--all'] : [ref]), '--'], { allowFail: true });
  if (!r.ok) return [];
  return r.out.split('\x1e').map((x) => x.trim()).filter(Boolean).map((l) => {
    const [hash, short, parents, author, email, date, refs, subject] = l.split('\x1f');
    return { hash, short, parents: parents ? parents.split(' ') : [], author, email, date, refs: refs ? refs.split(', ') : [], subject };
  });
}

export function branches(dir) {
  const fmt = '%(refname)%1f%(refname:short)%1f%(upstream:short)%1f%(upstream:track,nobracket)%1f%(objectname:short)%1f%(committerdate:relative)%1f%(HEAD)%1f%(contents:subject)';
  return run(dir, ['for-each-ref', `--format=${fmt}`, 'refs/heads', 'refs/remotes']).out.split('\n').filter(Boolean).map((l) => {
    const [ref, name, upstream, track, commit, when, head, subject] = l.split('\x1f');
    return { name, remote: ref.startsWith('refs/remotes/'), upstream, track, commit, when, current: head === '*', subject };
  }).filter((b) => !b.name.endsWith('/HEAD'));
}

export function diff(dir, { file, staged = false, commit } = {}) {
  if (commit) return out(dir, ['show', '--no-color', '--stat', '--patch', '--format=commit %H%nAuthor: %an <%ae>%nDate:   %aI%n%n%B', commit]);
  const args = ['diff', '--no-color', ...(staged ? ['--cached'] : []), '--', ...(file ? [file] : [])];
  const d = run(dir, args, { allowFail: true }).out;
  if (d || !file || staged) return d;
  // Fichero nuevo sin seguimiento: se enseña entero.
  return run(dir, ['diff', '--no-color', '--no-index', '--', process.platform === 'win32' ? 'NUL' : '/dev/null', file], { allowFail: true }).out;
}

const need = (v, what) => { if (v == null || v === '' || (Array.isArray(v) && !v.length)) throw new NecoError(`Falta ${what}`); return v; };
const safeRef = (s) => { if (!/^[\w./@{}~^:+-]+$/.test(String(s)) || String(s).startsWith('-')) throw new NecoError(`Referencia no válida: ${s}`); return String(s); };

const commitNow = (d, b) => out(d, ['commit', ...(b.amend ? ['--amend'] : []), ...(b.amend && !b.message ? ['--no-edit'] : ['-m', need(b.message, 'el mensaje')]), ...(b.all ? ['-a'] : [])]);

/** Acciones. Devuelven texto de salida para mostrarlo. */
export const actions = {
  stage: (d, b) => out(d, ['add', '-A', '--', ...need(b.paths, 'paths')]),
  unstage: (d, b) => out(d, ['restore', '--staged', '--', ...need(b.paths, 'paths')]),
  discard: (d, b) => {
    const st = status(d);
    const paths = need(b.paths, 'paths');
    const untracked = paths.filter((p) => st.files.find((f) => f.path === p)?.untracked);
    const tracked = paths.filter((p) => !untracked.includes(p));
    if (tracked.length) out(d, ['restore', '--staged', '--worktree', '--source=HEAD', '--', ...tracked]);
    if (untracked.length) out(d, ['clean', '-f', '--', ...untracked]);
    return 'Cambios descartados';
  },
  commit: (d, b) => {
    if (!b.amend && !b.all && !status(d).files.some((f) => f.staged)) throw new NecoError('No hay cambios preparados: elige qué ficheros entran en el commit');
    return commitNow(d, b);
  },
  /** Cambia el mensaje de cualquier commit (HEAD con amend; anteriores con fixup=reword + autosquash). */
  reword: (d, b) => {
    const hash = safeRef(need(b.hash, 'el commit'));
    const msg = need(b.message, 'el mensaje');
    const head = out(d, ['rev-parse', 'HEAD']);
    const full = out(d, ['rev-parse', hash]);
    if (full === head) return out(d, ['commit', '--amend', '--only', '-m', msg]);
    // Commit «amend!» vacío creado a mano (no toca el índice ni lo preparado) y autosquash.
    const subject = out(d, ['log', '--format=%s', '-n1', full]);
    const fix = out(d, ['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', `amend! ${subject}\n\n${msg}`]);
    out(d, ['update-ref', '-m', 'neco: reword', 'HEAD', fix]);
    return rebaseAutosquash(d, full);
  },
  /** Junta en uno los commits desde «hash» (incluido) hasta HEAD. */
  squash: (d, b) => {
    const hash = safeRef(need(b.hash, 'el commit'));
    if (status(d).files.some((f) => f.staged || f.conflict)) throw new NecoError('Hay cambios preparados: haz commit o stash antes de squash');
    const parent = run(d, ['rev-parse', `${hash}^`], { allowFail: true });
    const msg = b.message || out(d, ['log', '--format=%B', '-n1', hash]);
    if (parent.ok) out(d, ['reset', '--soft', parent.out]);
    else { out(d, ['update-ref', '-d', 'HEAD']); }
    return out(d, ['commit', '-m', msg]);
  },
  reset: (d, b) => out(d, ['reset', `--${['soft', 'mixed', 'hard'].includes(b.mode) ? b.mode : 'mixed'}`, safeRef(need(b.hash, 'el commit'))]),
  'cherry-pick': (d, b) => out(d, ['cherry-pick', safeRef(need(b.hash, 'el commit'))]),
  revert: (d, b) => out(d, ['revert', '--no-edit', safeRef(need(b.hash, 'el commit'))]),
  checkout: (d, b) => {
    const name = safeRef(need(b.name, 'la branch'));
    // Rama remota → rama local que la sigue.
    if (b.remote) return out(d, ['switch', '--track', name]);
    return out(d, ['switch', ...(b.create ? ['-c'] : []), name, ...(b.create && b.from ? [safeRef(b.from)] : [])]);
  },
  'branch-create': (d, b) => out(d, ['branch', safeRef(need(b.name, 'el nombre')), ...(b.from ? [safeRef(b.from)] : [])]),
  'branch-rename': (d, b) => out(d, ['branch', '-m', safeRef(need(b.from, 'la branch')), safeRef(need(b.to, 'el nombre nuevo'))]),
  'branch-delete': (d, b) => out(d, ['branch', b.force ? '-D' : '-d', safeRef(need(b.name, 'la branch'))]),
  'branch-delete-remote': (d, b) => { const [remote, ...rest] = safeRef(need(b.name, 'la branch')).split('/'); return run(d, ['push', remote, '--delete', rest.join('/')]).err; },
  merge: (d, b) => out(d, ['merge', '--no-edit', ...(b.noFf ? ['--no-ff'] : []), safeRef(need(b.name, 'la branch'))]),
  rebase: (d, b) => out(d, ['rebase', '--autostash', safeRef(need(b.onto, 'la branch base'))]),
  abort: (d) => { const op = opInProgress(d); if (!op) throw new NecoError('No hay ninguna operación en curso'); return out(d, [op, '--abort']); },
  continue: (d) => { const op = opInProgress(d); if (!op) throw new NecoError('No hay ninguna operación en curso'); return out(d, [op, '--continue']); },
  skip: (d) => { const op = opInProgress(d); if (op !== 'rebase' && op !== 'cherry-pick') throw new NecoError('Solo se puede saltar en rebase o cherry-pick'); return out(d, [op, '--skip']); },
  /** Conflictos: quedarse con «ours», con «theirs» o marcarlo resuelto tras editarlo. */
  resolve: (d, b) => {
    const p = need(b.path, 'el fichero');
    if (b.side === 'ours' || b.side === 'theirs') out(d, ['checkout', `--${b.side}`, '--', p]);
    return out(d, ['add', '--', p]);
  },
  fetch: (d) => run(d, ['fetch', '--all', '--prune']).err || 'Fetch completado',
  pull: (d, b) => { const r = run(d, ['pull', b.rebase ? '--rebase' : '--no-rebase', ...(b.rebase ? ['--autostash'] : [])]); return [r.out, r.err].filter(Boolean).join('\n'); },
  push: (d, b) => {
    const st = status(d);
    const args = ['push'];
    if (b.force) args.push('--force-with-lease');
    if (!st.upstream) args.push('--set-upstream', b.remote || st.remotes[0]?.name || 'origin', need(st.branch, 'la branch'));
    else if (b.remote) args.push(b.remote, st.branch);
    const r = run(d, args);
    return [r.out, r.err].filter(Boolean).join('\n') || 'Push completado';
  },
  'stash-push': (d, b) => out(d, ['stash', 'push', ...(b.untracked ? ['--include-untracked'] : []), ...(b.message ? ['-m', b.message] : [])]),
  'stash-apply': (d, b) => out(d, ['stash', 'apply', safeRef(need(b.ref, 'el stash'))]),
  'stash-pop': (d, b) => out(d, ['stash', 'pop', safeRef(need(b.ref, 'el stash'))]),
  'stash-drop': (d, b) => out(d, ['stash', 'drop', safeRef(need(b.ref, 'el stash'))]),
  'remote-add': (d, b) => out(d, ['remote', 'add', safeRef(need(b.name, 'el nombre')), need(b.url, 'la URL')]),
  'remote-remove': (d, b) => out(d, ['remote', 'remove', safeRef(need(b.name, 'el remoto'))]),
  /** Fork en GitHub con gh: crea el fork y lo añade como remoto (origin pasa a upstream). */
  fork: (d, b) => {
    const r = spawnSync('gh', ['repo', 'fork', '--remote', '--remote-name', b.remoteName || 'origin', ...(b.org ? ['--org', b.org] : [])], { cwd: d, encoding: 'utf8', windowsHide: true, env: { ...process.env, GH_PROMPT_DISABLED: '1' } });
    if (r.error) throw new NecoError('Hace falta GitHub CLI (gh) con sesión iniciada: https://cli.github.com');
    if (r.status !== 0) throw new NecoError((r.stderr || r.stdout).trim());
    return (r.stdout + r.stderr).trim();
  },
  init: (d) => { if (!gitInit(d)) throw new NecoError('No se pudo crear el repositorio (¿está git instalado?)'); return 'Repositorio creado con la branch main'; },
};

function rebaseAutosquash(d, full) {
  const parent = run(d, ['rev-parse', `${full}^`], { allowFail: true });
  const r = run(d, ['rebase', '-i', '--autosquash', '--autostash', parent.ok ? parent.out : '--root'], { allowFail: true });
  if (!r.ok) throw new NecoError(`El rebase se detuvo (¿conflictos?). Resuélvelo o abórtalo: ${r.err.split('\n').slice(-2).join(' ')}`);
  return 'Mensaje cambiado';
}

export function act(dir, action, body = {}) {
  const fn = actions[action];
  if (!fn) throw new NecoError(`Acción git desconocida: ${action}`);
  return { ok: true, output: fn(dir, body) || '' };
}
