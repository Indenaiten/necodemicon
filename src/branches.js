// Ciclo ticket → rama → PR.
// `neco work TIEN-1` crea (o reutiliza) la rama del ticket en los repos afectados; con --worktree, en una carpeta
// aparte dentro del runtime (workspace/<ws>/worktrees/TIEN-1/<repo>), así varias IAs pueden trabajar a la vez.
// `neco pr TIEN-1` sube la rama, abre el PR y pasa el ticket a «En revisión»; `neco pr status` lo pasa a «Hecho»
// cuando el PR se fusiona. El registro de cada ticket (rama y PRs) está en .necodemicon/work/<TICKET>.json y se versiona.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { configDir, loadManifest, runtimeDir } from './manifest.js';
import { NecoError, exists, git, readText, slug, writeText } from './util.js';
import { repoFolder, repoHome } from './repos.js';

const workDir = (root) => configDir(root, 'work');
const recordPath = (root, key) => path.join(workDir(root), `${key}.json`);

export function getRecord(root, key) {
  try { return JSON.parse(readText(recordPath(root, key), 'null')); } catch { return null; }
}
export function saveRecord(root, rec) {
  writeText(recordPath(root, rec.issue), JSON.stringify(rec, null, 2) + '\n');
  return rec;
}
export function listRecords(root) {
  if (!exists(workDir(root))) return [];
  return fs.readdirSync(workDir(root)).filter((f) => f.endsWith('.json')).map((f) => getRecord(root, f.slice(0, -5))).filter(Boolean);
}

/**
 * Nombre de la rama de un ticket, con Conventional Branch (https://conventionalbranch.org/): el tipo, una barra y la
 * clave con la descripción en minúsculas y guiones. «feature/tien-1-pantalla-de-pago», «bugfix/tien-7-total-sin-envio».
 * Los bugs van a bugfix/, lo que se toca para mantener (chore) a chore/ y el resto a feature/.
 */
export const BRANCH_TYPES = { bug: 'bugfix', bugfix: 'bugfix', fix: 'bugfix', hotfix: 'hotfix', chore: 'chore', release: 'release' };
export function branchName(key, title, type) {
  const s = slug(title || '').slice(0, 40).replace(/-+$/, '');
  return `${BRANCH_TYPES[String(type || '').toLowerCase()] || 'feature'}/${key.toLowerCase()}${s ? `-${s}` : ''}`;
}

const isRepo = (dir) => exists(dir) && git(dir, ['rev-parse', '--is-inside-work-tree']).ok;
const normUrl = (u = '') => u.replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '').replace(/\/$/, '').toLowerCase();

/**
 * Repos del ticket: los del campo «repos» de la issue que estén en el manifiesto (por nombre, id o URL).
 * Sin ninguno, la raíz del proyecto si es un repo git. Devuelve [{ name, dir }].
 */
export function ticketRepos(root, ws, issue, plannerRepos = []) {
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  const out = [];
  for (const id of issue.repos || []) {
    const pr = plannerRepos.find((r) => r.id === id) || { id, name: id };
    const r = (m.repos || []).find((x) => [pr.id, pr.name].includes(x.name) || (pr.url && normUrl(String(x.source)).endsWith(normUrl(pr.url).replace(/^https:\/\/[^/]+\//, ''))));
    if (r && isRepo(repoFolder(root, rt, r))) out.push({ name: r.name, dir: repoFolder(root, rt, r) });
  }
  if (!out.length && isRepo(root)) out.push({ name: '.', dir: root });
  return out;
}

/**
 * Prepara la rama del ticket en cada repo. Con worktree, crea workspace/<ws>/worktrees/<KEY>/<repo>.
 * Devuelve [{ repo, dir (donde trabajar), source (repo original), branch, worktree, created }].
 */
export function prepareBranches(root, ws, { key, title, type, repos, worktree = false }) {
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  const rec = getRecord(root, key);
  const branch = rec?.branch || branchName(key, title, type);
  const out = [];
  for (const r of repos) {
    const exists_ = git(r.dir, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).ok;
    if (worktree) {
      const wt = path.join(rt, 'worktrees', key, r.name === '.' ? path.basename(root) : r.name);
      if (!exists(wt)) {
        fs.mkdirSync(path.dirname(wt), { recursive: true });
        const res = git(r.dir, exists_ ? ['worktree', 'add', wt, branch] : ['worktree', 'add', '-b', branch, wt]);
        if (!res.ok) throw new NecoError(`No se pudo crear el worktree de ${r.name}: ${res.err || res.out}`);
      }
      out.push({ repo: r.name, dir: wt, source: r.dir, branch, worktree: true, created: !exists_ });
    } else {
      const cur = git(r.dir, ['branch', '--show-current']).out.trim();
      if (cur !== branch) {
        const res = git(r.dir, exists_ ? ['switch', branch] : ['switch', '-c', branch]);
        if (!res.ok) throw new NecoError(`No se pudo cambiar a la branch ${branch} en ${r.name}: ${res.err || res.out}. Guarda o descarta los cambios, o usa --worktree.`);
      }
      out.push({ repo: r.name, dir: r.dir, source: r.dir, branch, worktree: false, created: !exists_ });
    }
  }
  const base = rec?.base || Object.fromEntries(repos.map((r) => [r.name, defaultBase(r.dir)]));
  saveRecord(root, { issue: key, title, branch, base, repos: out.map((o) => ({ name: o.repo, worktree: o.worktree })), prs: rec?.prs || [], updated: new Date().toISOString() });
  return out;
}

/** Rama base: la rama por defecto del remoto (origin/HEAD), main o master. */
export function defaultBase(dir) {
  const head = git(dir, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);
  if (head.ok && head.out.trim()) return head.out.trim().replace(/^origin\//, '');
  for (const b of ['main', 'master', 'develop']) if (git(dir, ['rev-parse', '--verify', '--quiet', `refs/heads/${b}`]).ok) return b;
  return 'main';
}

/** Carpeta donde está la rama del ticket en un repo (worktree o el propio repo). */
export function workDirFor(root, ws, key, repoName) {
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  const wt = path.join(rt, 'worktrees', key, repoName === '.' ? path.basename(root) : repoName);
  if (exists(wt)) return wt;
  return repoName === '.' ? root : repoHome(rt, repoName);
}

const gh = (cwd, args) => spawnSync('gh', args, { cwd, encoding: 'utf8', windowsHide: true });
export function ghAvailable() {
  const r = spawnSync('gh', ['auth', 'status'], { encoding: 'utf8', windowsHide: true });
  return { installed: !r.error, authenticated: !r.error && r.status === 0 };
}

function compareUrl(dir, base, branch) {
  const u = git(dir, ['remote', 'get-url', 'origin']);
  if (!u.ok) return null;
  const web = normUrl(u.out.trim());
  if (/github\.com/.test(web)) return `${web}/compare/${base}...${branch}?expand=1`;
  if (/gitlab/.test(web)) return `${web}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(branch)}&merge_request%5Btarget_branch%5D=${encodeURIComponent(base)}`;
  return null;
}

/**
 * Sube la rama del ticket y abre un PR en cada repo con commits nuevos.
 * Devuelve [{ repo, url, number, state, note }].
 */
export function openPrs(root, ws, { key, title, draft = false, body = '' }) {
  const rec = getRecord(root, key);
  if (!rec) throw new NecoError(`${key} no tiene branch. Empieza con \`neco work ${key}\`.`);
  const out = [];
  for (const r of rec.repos) {
    const dir = workDirFor(root, ws, key, r.name);
    const base = rec.base?.[r.name] || defaultBase(dir);
    const ahead = git(dir, ['rev-list', '--count', `${base}..${rec.branch}`]);
    if (ahead.ok && Number(ahead.out.trim()) === 0) { out.push({ repo: r.name, url: null, state: 'empty', note: `sin commits respecto a ${base}` }); continue; }
    const existing = rec.prs.find((p) => p.repo === r.name && p.url && p.state === 'OPEN');
    const push = git(dir, ['push', '-u', 'origin', rec.branch]);
    if (!push.ok) { out.push({ repo: r.name, url: null, state: 'error', note: `push: ${(push.err || push.out).trim().split('\n').pop()}` }); continue; }
    if (existing) { out.push({ ...existing, note: 'PR ya abierto; branch actualizada' }); continue; }
    const res = gh(dir, ['pr', 'create', '--base', base, '--head', rec.branch, '--title', `${key}: ${title || rec.title}`, '--body', body || `Ticket ${key} del planner.`, ...(draft ? ['--draft'] : [])]);
    if (res.status === 0) {
      const url = res.stdout.trim().split('\n').pop();
      out.push({ repo: r.name, url, number: Number((url.match(/\/pull\/(\d+)/) || [])[1]) || null, state: 'OPEN' });
    } else {
      const url = compareUrl(dir, base, rec.branch);
      const why = res.error ? 'gh no está instalado' : (`gh: ${`${res.stderr || ''}`.trim().split('\n')[0].slice(0, 160)}` || 'gh falló');
      out.push({ repo: r.name, url, state: 'pending', note: url ? `Push hecho; ${why}: abre el PR desde el enlace` : `Branch ${rec.branch} subida a origin; ${why} y el remoto no es de GitHub ni GitLab: abre el PR en tu forja` });
    }
  }
  rec.prs = [...rec.prs.filter((p) => !out.some((o) => o.repo === p.repo && o.url)), ...out.filter((o) => o.url)];
  rec.updated = new Date().toISOString();
  saveRecord(root, rec);
  return out;
}

/** Consulta el estado de los PRs abiertos (gh). Devuelve los registros con lo que ha cambiado. */
export function refreshPrs(root, { key } = {}) {
  const recs = key ? [getRecord(root, key)].filter(Boolean) : listRecords(root);
  const changed = [];
  for (const rec of recs) {
    let touched = false;
    for (const p of rec.prs) {
      if (!p.url || !/\/pull\/\d+/.test(p.url) || ['MERGED', 'CLOSED'].includes(p.state)) continue;
      const r = gh(root, ['pr', 'view', p.url, '--json', 'state']);
      if (r.status !== 0) continue;
      let state;
      try { state = JSON.parse(r.stdout).state; } catch { continue; }
      if (state && state !== p.state) { p.state = state; touched = true; }
    }
    if (touched) { rec.updated = new Date().toISOString(); saveRecord(root, rec); changed.push(rec); }
  }
  return { records: recs, changed };
}

/** El ticket está fusionado cuando todos sus PRs con enlace lo están. */
export const allMerged = (rec) => rec.prs.length > 0 && rec.prs.filter((p) => /\/pull\/\d+/.test(p.url || '')).every((p) => p.state === 'MERGED');

/** Quita los worktrees de un ticket si no tienen cambios sin guardar. Devuelve los que no se pudieron quitar. */
export function removeWorktrees(root, ws, key) {
  const m = loadManifest(root, ws);
  const base = path.join(runtimeDir(root, m), 'worktrees', key);
  const kept = [];
  if (!exists(base)) return kept;
  for (const e of fs.readdirSync(base, { withFileTypes: true }).filter((x) => x.isDirectory())) {
    const wt = path.join(base, e.name);
    if (git(wt, ['status', '--porcelain']).out.trim()) { kept.push(e.name); continue; }
    const common = git(wt, ['rev-parse', '--path-format=absolute', '--git-common-dir']).out.trim();
    const owner = common ? path.dirname(common) : wt;
    if (!git(owner, ['worktree', 'remove', wt]).ok) kept.push(e.name);
  }
  try { if (!fs.readdirSync(base).length) fs.rmdirSync(base); } catch { /* ignore */ }
  return kept;
}
