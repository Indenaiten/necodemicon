// Git desde el dashboard: estado, historial, branches, stash, commits (amend, reword, squash),
// merge/rebase con resolución de conflictos, remotos, push/pull y fork (con gh).
// Todo con argumentos separados (sin shell) y sin editores interactivos.
import path from 'node:path';
import fs from 'node:fs';
import { execFile, spawnSync } from 'node:child_process';
import { NecoError, exists, gitInit } from './util.js';
import { DIR, configDir, configName, loadManifest, plannerDir, runtimeDir, listWorkspaces } from './manifest.js';
import { resolvedMemory, store as memoryStore } from './memory/index.js';
import { webOf } from './profile.js';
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
/** Las carpetas de Necodemicon con su propio git: ids con ~ para que no choquen con el nombre de una app. */
export function folderRepos(root) {
  const own = configName(root) !== DIR, p = (n) => path.join(root, n), mem = () => { const cfg = resolvedMemory(root, loadManifest(root))[0]; return cfg && memoryStore(root, cfg).dir; };
  return [['planner', 'Planner', own && plannerDir(root)], ['notebook', 'Notebook', p('notebook')], ['pocket', 'Pocket', p('pocket')], ['catalog', 'Catálogo', p('catalog')], ['manifest', 'Manifiesto', own && configDir(root)], ['memory', 'Memoria de la IA', mem()]]
    .filter(([, , dir]) => dir && exists(path.join(dir, '.git'))).map(([kind, name, dir]) => ({ id: `~${kind}`, kind, name, dir }));
}
const ask = (cwd, args) => new Promise((ok, no) => execFile('git', args, { cwd, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024, windowsHide: true, timeout: 30000, env: { ...process.env, ...ENV } }, (e, stdout, stderr) => (e ? no(new NecoError(stderr.trim() || e.message)) : ok(stdout.replace(/\s+$/, '')))));
const text = (...p) => { try { return fs.readFileSync(path.join(...p), 'utf8'); } catch { return ''; } };
/** Lo que se puede saber de un repositorio sin lanzar git: operación a medias, stash y remotos. */
function peek(dir) {
  let at = path.resolve(dir);
  while (!exists(path.join(at, '.git')) && path.dirname(at) !== at) at = path.dirname(at);
  let gd = path.join(at, '.git');
  if (!fs.statSync(gd).isDirectory()) gd = path.resolve(at, text(gd).replace(/^gitdir:\s*/, '').trim());
  const common = path.resolve(gd, text(gd, 'commondir').trim() || '.'), has = (f) => exists(path.join(gd, f));
  const remotes = [...text(common, 'config').matchAll(/^\[remote "(.+)"\]([^[]*)/gm)].map(([, name, body]) => ({ name, url: /^\s*url\s*=\s*(.+)$/m.exec(body)?.[1].trim() || '' }));
  return { operation: has('rebase-merge') || has('rebase-apply') ? 'rebase' : has('MERGE_HEAD') ? 'merge' : has('CHERRY_PICK_HEAD') ? 'cherry-pick' : has('REVERT_HEAD') ? 'revert' : null, stashes: text(common, 'logs', 'refs', 'stash').split('\n').filter(Boolean).length, remotes };
}
/** Todos los repositorios del proyecto con su estado y sus branches: lo que enseña la página Git. Todos a la vez. */
export async function overview(root, ws) {
  const list = [...gitRepos(root, ws).map((r) => ({ ...r, kind: r.id === 'project' ? 'project' : 'app' })), ...folderRepos(root)];
  return Promise.all(list.map(async ({ dir, ...r }) => {
    const base = { ...r, path: path.relative(root, dir).split(path.sep).join('/') || '.' };
    try {
      const { operation, stashes, remotes } = peek(dir), origin = remotes.find((x) => x.name === 'origin') || remotes[0];
      const [st, refs, done] = await Promise.all([ask(dir, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']), ask(dir, ['for-each-ref', `--format=${REFS}`, 'refs/heads', 'refs/remotes']), ask(dir, ['for-each-ref', '--merged', 'HEAD', '--format=%(refname:short)', 'refs/heads', 'refs/remotes']).catch(() => '')]);
      const { files, ...s } = parseStatus(st), merged = new Set(done.split('\n')), all = parseRefs(refs), have = new Set(all.filter((b) => !b.remote).map((b) => b.upstream).filter(Boolean));
      return { ...base, ...s, operation, stashes, changes: files.length, conflicts: files.filter((f) => f.conflict).length, remote: origin?.name || null, web: webOf(origin?.url) || null, branches: all.filter((b) => !b.remote || !have.has(b.name)).map((b) => ({ ...b, merged: !b.current && merged.has(b.name) })) };
    } catch (e) { return { ...base, error: e.message.split('\n')[0], branches: [] }; }
  }));
}
export function repoPath(root, ws, id) {
  const r = (String(id).startsWith('~') ? folderRepos(root) : gitRepos(root, ws)).find((x) => x.id === id);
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

function parseStatus(text) {
  const st = text.split('\0');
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
  return info;
}
export function status(dir) {
  const info = parseStatus(run(dir, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']).out);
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

const REFS = '%(refname)%1f%(refname:short)%1f%(upstream:short)%1f%(upstream:track,nobracket)%1f%(objectname:short)%1f%(committerdate:relative)%1f%(HEAD)%1f%(committerdate:iso-strict)%1f%(authorname)%1f%(contents:subject)';
const parseRefs = (text) => text.split('\n').filter(Boolean).map((l) => {
    const [ref, name, upstream, track, commit, when, head, at, author, subject] = l.split('\x1f');
    return { ref, name, remote: ref.startsWith('refs/remotes/'), upstream, track, commit, when, at, author, current: head === '*', subject };
  }).filter((b) => !/^refs\/remotes\/[^/]+\/HEAD$/.test(b.ref)).map(({ ref, ...b }) => b);
export const branches = (dir) => parseRefs(run(dir, ['for-each-ref', `--format=${REFS}`, 'refs/heads', 'refs/remotes']).out);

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
    // Branch remota → branch local que la sigue.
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
  /** Push o pull de una branch sin cambiar a ella. El pull solo avanza (fast-forward): si hay que juntar, hace falta el checkout. */
  'branch-push': (d, b) => { const name = safeRef(need(b.name, 'la branch')), remote = safeRef(b.remote || status(d).remotes[0]?.name || 'origin'); return run(d, ['push', '--set-upstream', remote, name]).err || 'Push completado'; },
  'branch-pull': (d, b) => {
    const name = safeRef(need(b.name, 'la branch')), up = run(d, ['rev-parse', '--abbrev-ref', `${name}@{upstream}`], { allowFail: true });
    if (!up.ok) throw new NecoError(`${name} no sigue a ninguna branch del remoto`);
    const [remote, ...rest] = up.out.split('/'), r = run(d, ['fetch', remote, `${rest.join('/')}:${name}`], { allowFail: true });
    if (!r.ok) throw new NecoError(/non-fast-forward|rejected/.test(r.err) ? `${name} tiene commits aquí y en el remoto: haz checkout y pull para juntarlos` : r.err);
    return r.err || 'Al día';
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

const STOPS = new Set(['pull', 'merge', 'rebase', 'continue', 'skip', 'cherry-pick', 'revert', 'reword', 'squash', 'stash-apply', 'stash-pop']);
/** Lo que dice git al fallar, en claro: qué ha pasado y qué hacer. Lo que no se reconoce, tal cual. */
function explain(dir, action, text) {
  const files = STOPS.has(action) ? parseStatus(run(dir, ['status', '--porcelain=v2', '-z'], { allowFail: true }).out).files.filter((f) => f.conflict).map((f) => f.path) : [];
  if (files.length) return `Hay conflictos en ${files.slice(0, 3).join(', ')}${files.length > 3 ? ` y ${files.length - 3} más` : ''}. En Cambios, elige con qué te quedas en cada uno${opInProgress(dir) ? ' y continúa' : ''}.`;
  if (/stale info/.test(text)) return 'El remoto ha cambiado desde tu último fetch. Haz fetch y mira qué hay antes de repetir el force push.';
  if (/\[rejected\]|fetch first|non-fast-forward/.test(text)) return 'El remoto tiene commits que aquí no están. Haz pull y vuelve a hacer push.';
  if (/would be overwritten by|local changes to the following files/.test(text)) { const own = text.split('\n').filter((l) => /^\t/.test(l)).map((l) => l.trim()); return `Tienes cambios sin commit que se perderían${own.length ? ` en ${own.slice(0, 3).join(', ')}${own.length > 3 ? ` y ${own.length - 3} más` : ''}` : ''}. Haz commit o stash antes.`; }
  if (/Authentication failed|could not read (Username|Password)|Permission denied \(|terminal prompts disabled/.test(text)) return `El remoto no te deja entrar. Comprueba que tienes acceso y que git tiene tus credenciales (con GitHub, «gh auth login»). ${text.split('\n').pop()}`;
  if (/Could not resolve host|Connection (timed out|refused)|Failed to connect/.test(text)) return `No se puede conectar con el remoto. Comprueba la conexión. ${text.split('\n').pop()}`;
  return text;
}

export function act(dir, action, body = {}) {
  const fn = actions[action];
  if (!fn) throw new NecoError(`Acción git desconocida: ${action}`);
  try { return { ok: true, output: fn(dir, body) || '' }; }
  catch (e) { throw new NecoError(explain(dir, action, e.message)); }
}
