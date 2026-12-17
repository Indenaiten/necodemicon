// Sesiones de IA enlazadas a tickets del planner.
// Al empezar: el ticket pasa a «en curso» y recibe un comentario con el asistente, el agente y cómo reanudar.
// Al terminar: se registra el trabajo en el ticket (duración y commits hechos durante la sesión).
// El registro local de cada sesión vive en .necodemicon/sessions/<id>.json (no se versiona).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { DIR } from './manifest.js';
import { ASSISTANTS, launchSpec } from './assistants.js';
import { agentArgs, textArgs, prepare } from './launch.js';
import { assistantAvailable } from './ops.js';
import { plannerDir, hasPlanner, isBuilt, DIST as PLANNER_DIST } from './planner.js';
import { resolveResources } from './resources.js';
import { NecoError, exists, git, listDir, readText, writeText } from './util.js';
import { ticketRepos, prepareBranches, branchName, openPrs, getRecord, refreshPrs, allMerged, removeWorktrees } from './branches.js';
import { sessionUsage, usageLine } from './usage.js';
import { loadManifest, runtimeDir } from './manifest.js';

const sessionsDir = (root) => path.join(root, DIR, 'sessions');

/** Abre el planner del proyecto actuando como `agent` (sus cambios quedan firmados por la IA). */
export async function planner(root, agent) {
  if (!isBuilt()) throw new NecoError('El planner no está compilado. Ejecuta `npm run setup` en la carpeta de Necodemicon.');
  if (!hasPlanner(root)) throw new NecoError('Este proyecto no tiene planner. Créalo con `neco planner status`.');
  const { Project } = await import(pathToFileURL(path.join(PLANNER_DIST, 'store.js')).href);
  const { flushCommits } = await import(pathToFileURL(path.join(PLANNER_DIST, 'commits.js')).href);
  const p = new Project(plannerDir(root)).enableCommits();
  if (agent) p.asAgent(agent);
  return { p, flush: () => flushCommits(p.root) };
}

/** Ids que el asistente acepta para crear la sesión, así se puede reanudar desde el ticket. */
function resumable(assistant) {
  if (assistant === 'claude') { const id = crypto.randomUUID(); return { args: ['--session-id', id], resume: `claude --resume ${id}`, ref: id }; }
  if (assistant === 'opencode') { const id = `ses_${crypto.randomBytes(8).toString('hex')}`; return { args: ['--session', id], resume: `opencode --session ${id}`, ref: id }; }
  return { args: [], resume: null, ref: null };
}

const save = (root, s) => writeText(path.join(sessionsDir(root), `${s.id}.json`), JSON.stringify(s, null, 2) + '\n');
export function getSession(root, id) {
  const f = path.join(sessionsDir(root), `${path.basename(id)}.json`);
  if (!exists(f)) throw new NecoError(`No existe la sesión ${id}`);
  return JSON.parse(readText(f));
}
export function listSessions(root, { issue, limit = 50 } = {}) {
  return listDir(sessionsDir(root)).filter((e) => e.name.endsWith('.json'))
    .map((e) => { try { return JSON.parse(readText(path.join(sessionsDir(root), e.name))); } catch { return null; } })
    .filter((s) => s && (!issue || s.issue === issue))
    .sort((a, b) => b.started.localeCompare(a.started)).slice(0, limit);
}

/**
 * Prepara una sesión sobre un ticket. Devuelve { session, inv, env }: `inv` se lanza con runInvocation
 * o en la terminal integrada, y al terminar hay que llamar a endSession.
 */
export async function startSession(root, ws, { issue, assistant, agent, task, dryRun = false, branch = true, worktree = false, pr = false } = {}) {
  const { m, id: asst, cwd } = prepare(root, ws, assistant);
  const name = ASSISTANTS[asst].name;
  if (agent && !resolveResources(root, m).resources.agents.some((a) => a.name === agent && !a.missing)) throw new NecoError(`No existe el agente ${agent}. Míralos con \`neco agent list\`.`);
  const { p, flush } = await planner(root, name);
  const key = String(issue || '').toUpperCase();
  if (!key || !p.exists(key)) throw new NecoError(`No existe el ticket ${issue}. Míralos con \`neco planner ls\`.`);
  const ticket = p.issue(key);
  if (!dryRun && !assistantAvailable(asst)) throw new NecoError(`${name} no está instalado (\`${launchSpec(asst, cwd).command}\` no está en el PATH).`);

  // Rama del ticket (o worktree) en los repos afectados.
  const cfg0 = p.config();
  let branches = [];
  if (branch) {
    const repos = ticketRepos(root, ws, ticket, cfg0.repos || []);
    branches = dryRun
      ? repos.map((r) => ({ repo: r.name, dir: r.dir, branch: getRecord(root, key)?.branch || branchName(key, ticket.title), worktree }))
      : prepareBranches(root, ws, { key, title: ticket.title, repos, worktree });
  }
  const rel = (d) => path.relative(cwd, d).split(path.sep).join('/') || '.';
  const where = branches.length
    ? `Trabaja en la rama ${branches[0].branch} (ya preparada) en: ${branches.map((b) => rel(b.dir)).join(', ')}. No cambies de rama. `
    : '';
  const text = `Trabaja en el ticket ${key} «${ticket.title}» del planner. Léelo entero con la herramienta planner (MCP) o con neco planner show ${key}. ${where}`
    + `Haz commits pequeños con la clave del ticket. Al terminar, deja en el ticket un comentario breve con lo hecho y marca su checklist.${task ? ` Indicación: ${task}` : ''}`;
  const r = resumable(asst);
  const spec = launchSpec(asst, cwd);
  const inv = { assistant: asst, cwd, command: spec.command, args: [...spec.args, ...r.args, ...(agent ? agentArgs(asst, agent, text) : textArgs(asst, text))] };

  const session = {
    id: `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(4).toString('hex')}`,
    issue: key, title: ticket.title, assistant: asst, agent: agent || null, task: task || null,
    workspace: ws, cwd, resume: r.resume, ref: r.ref, started: new Date().toISOString(), ended: null, code: null, minutes: null, commits: [],
    branch: branches[0]?.branch || null, dirs: branches.map((b) => b.dir), worktree: !!worktree && branches.length > 0, autoPr: !!pr, usage: null, prs: [],
  };
  if (dryRun) return { session, inv, env: {} };
  // El ticket pasa a «en curso» si aún no lo estaba.
  const cfg = cfg0;
  const status = cfg.statuses.find((s) => s.id === ticket.status);
  const doing = cfg.statuses.find((s) => s.category === 'doing');
  if (doing && status?.category === 'todo') p.update(key, { status: doing.id });
  p.addComment(key, [
    `**Sesión de IA iniciada** con ${name}${agent ? ` · agente \`${agent}\`` : ''}.`,
    task ? `Indicación: ${task}` : null,
    branches.length ? `Rama \`${branches[0].branch}\`${worktree ? ' (worktree)' : ''} en ${branches.map((b) => `\`${b.repo}\``).join(', ')}` : null,
    r.resume ? `Reanudar: \`${r.resume}\` (en \`${path.relative(root, cwd).split(path.sep).join('/') || '.'}\`)` : null,
    `Sesión \`${session.id}\``,
  ].filter(Boolean).join('\n\n'));
  await flush();
  save(root, session);
  return { session, inv, env: { NECO_ISSUE: key, NECO_SESSION: session.id, NECO_AGENT: name } };
}

/** Commits hechos desde `since` en el proyecto y en los repos del runtime (sin los del propio planner). */
function commitsSince(root, cwd, since, extra = []) {
  const dirs = [...new Set([root, ...listDir(path.join(cwd, 'repos')).filter((e) => e.isDirectory()).map((e) => path.join(cwd, 'repos', e.name)), ...extra])];
  const out = [];
  for (const d of dirs) {
    const r = git(d, ['log', `--since=${since}`, '--format=%h%x09%s', '--invert-grep', '--grep=^Neco-By:']);
    if (!r.ok) continue;
    for (const l of r.out.split('\n').filter(Boolean)) {
      const [hash, ...msg] = l.split('\t');
      if (!out.some((c) => c.hash === hash)) out.push({ repo: d === root ? '.' : path.basename(d), hash, subject: msg.join('\t') });
    }
  }
  return out;
}

/** Cierra la sesión y registra el trabajo en el ticket. Se puede llamar una sola vez. */
export async function endSession(root, id, { code = null } = {}) {
  const s = getSession(root, id);
  if (s.ended) return s;
  s.ended = new Date().toISOString();
  s.code = code === null || code === '' || Number.isNaN(Number(code)) ? null : Number(code);
  s.minutes = Math.max(1, Math.round((Date.parse(s.ended) - Date.parse(s.started)) / 60000));
  s.commits = commitsSince(root, s.cwd, s.started, s.dirs || []);
  let pricingOverrides;
  try { pricingOverrides = loadManifest(root, s.workspace).pricing; } catch { /* sin manifiesto */ }
  s.usage = sessionUsage(s, { pricing: pricingOverrides });
  const { p, flush } = await planner(root, ASSISTANTS[s.assistant]?.name || s.assistant);
  if (s.autoPr && s.branch && s.commits.length && p.exists(s.issue)) {
    try { s.prs = openPrs(root, s.workspace, { key: s.issue, title: s.title }); } catch (e) { s.prs = [{ state: 'error', note: e.message }]; }
  }
  if (p.exists(s.issue)) {
    p.addComment(s.issue, [
      `**Sesión de IA terminada** · ${ASSISTANTS[s.assistant]?.name || s.assistant}${s.agent ? ` · agente \`${s.agent}\`` : ''} · ${s.minutes} min${s.code !== null && s.code !== 0 ? ` · salió con código ${s.code}` : ''}`,
      s.usage ? `Uso: ${usageLine(s.usage)}` : null,
      s.commits.length ? `Commits:\n${s.commits.map((c) => `- \`${c.hash}\` ${c.subject}${c.repo === '.' ? '' : ` (${c.repo})`}`).join('\n')}` : 'Sin commits nuevos.',
      s.resume ? `Reanudar: \`${s.resume}\`` : null,
    ].filter(Boolean).join('\n\n'), 'work', s.minutes);
    if (s.prs?.some((x) => x.url)) prComment(p, s.issue, s.prs);
    await flush();
  }
  save(root, s);
  return s;
}

/* ---------- PRs ---------- */

/** Estado del planner por id o nombre («review», «En revisión»), o el primero de una categoría. */
function findStatus(cfg, { ids = [], category }) {
  return cfg.statuses.find((x) => ids.includes(x.id) || ids.some((i) => x.name.toLowerCase().includes(i)))
    || (category ? cfg.statuses.find((x) => x.category === category) : null);
}

/** Comenta los PRs en el ticket y lo pasa a «En revisión». */
function prComment(p, key, prs) {
  const lines = prs.map((x) => x.url ? `- ${x.repo}: ${x.url}${x.state === 'pending' ? ' (abrir el PR desde el enlace)' : ''}` : `- ${x.repo}: ${x.note || x.state}`);
  p.addComment(key, `**Pull request**\n\n${lines.join('\n')}`);
  const rev = findStatus(p.config(), { ids: ['review', 'revisi'] });
  if (rev && prs.some((x) => x.url) && p.issue(key).status !== rev.id) p.update(key, { status: rev.id });
}

/** `neco pr TIEN-1`: sube la rama, abre los PRs, los comenta en el ticket y lo pasa a «En revisión». */
export async function openTicketPr(root, ws, key, { draft = false } = {}) {
  key = String(key || '').toUpperCase();
  const { p, flush } = await planner(root);
  if (!p.exists(key)) throw new NecoError(`No existe el ticket ${key}`);
  const issue = p.issue(key);
  const body = `Ticket **${key}** del planner: ${issue.title}\n\n${(issue.body || '').slice(0, 3000)}`;
  const prs = openPrs(root, ws, { key, title: issue.title, draft, body });
  if (prs.some((x) => x.url)) { prComment(p, key, prs); await flush(); }
  return prs;
}

/**
 * `neco pr status`: consulta los PRs abiertos; los tickets con todos sus PRs fusionados pasan a «Hecho»
 * y se quitan sus worktrees. Devuelve [{ issue, branch, prs, done, keptWorktrees }].
 */
export async function syncTicketPrs(root, ws, { key } = {}) {
  const { records } = refreshPrs(root, { key: key && String(key).toUpperCase() });
  if (!records.length || !hasPlanner(root)) return records.map((r) => ({ issue: r.issue, branch: r.branch, prs: r.prs, done: false }));
  const { p, flush } = await planner(root);
  const done = findStatus(p.config(), { category: 'done' });
  const out = [];
  let touched = false;
  for (const rec of records) {
    const merged = allMerged(rec);
    let kept = [];
    if (merged && p.exists(rec.issue) && done && p.issue(rec.issue).status !== done.id) {
      p.update(rec.issue, { status: done.id });
      p.addComment(rec.issue, `**PR fusionado**: ${rec.prs.map((x) => x.url).join(', ')}`);
      touched = true;
    }
    if (merged) kept = removeWorktrees(root, ws, rec.issue);
    out.push({ issue: rec.issue, branch: rec.branch, prs: rec.prs, done: merged, keptWorktrees: kept });
  }
  if (touched) await flush();
  return out;
}

