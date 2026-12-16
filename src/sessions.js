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

const sessionsDir = (root) => path.join(root, DIR, 'sessions');

/** Abre el planner del proyecto actuando como `agent` (sus cambios quedan firmados por la IA). */
async function planner(root, agent) {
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
  if (assistant === 'claude') { const id = crypto.randomUUID(); return { args: ['--session-id', id], resume: `claude --resume ${id}` }; }
  if (assistant === 'opencode') { const id = `ses_${crypto.randomBytes(8).toString('hex')}`; return { args: ['--session', id], resume: `opencode --session ${id}` }; }
  return { args: [], resume: null };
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
export async function startSession(root, ws, { issue, assistant, agent, task, dryRun = false } = {}) {
  const { m, id: asst, cwd } = prepare(root, ws, assistant);
  const name = ASSISTANTS[asst].name;
  if (agent && !resolveResources(root, m).resources.agents.some((a) => a.name === agent && !a.missing)) throw new NecoError(`No existe el agente ${agent}. Míralos con \`neco agent list\`.`);
  const { p, flush } = await planner(root, name);
  const key = String(issue || '').toUpperCase();
  if (!key || !p.exists(key)) throw new NecoError(`No existe el ticket ${issue}. Míralos con \`neco planner ls\`.`);
  const ticket = p.issue(key);
  if (!dryRun && !assistantAvailable(asst)) throw new NecoError(`${name} no está instalado (\`${launchSpec(asst, cwd).command}\` no está en el PATH).`);

  const text = `Trabaja en el ticket ${key} «${ticket.title}» del planner. Léelo entero con la herramienta planner (MCP) o con neco planner show ${key}. `
    + `Al terminar, deja en el ticket un comentario breve con lo hecho y marca su checklist.${task ? ` Indicación: ${task}` : ''}`;
  const r = resumable(asst);
  const spec = launchSpec(asst, cwd);
  const inv = { assistant: asst, cwd, command: spec.command, args: [...spec.args, ...r.args, ...(agent ? agentArgs(asst, agent, text) : textArgs(asst, text))] };

  const session = {
    id: `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(4).toString('hex')}`,
    issue: key, title: ticket.title, assistant: asst, agent: agent || null, task: task || null,
    workspace: ws, cwd, resume: r.resume, started: new Date().toISOString(), ended: null, code: null, minutes: null, commits: [],
  };
  if (dryRun) return { session, inv, env: {} };
  // El ticket pasa a «en curso» si aún no lo estaba.
  const cfg = p.config();
  const status = cfg.statuses.find((s) => s.id === ticket.status);
  const doing = cfg.statuses.find((s) => s.category === 'doing');
  if (doing && status?.category === 'todo') p.update(key, { status: doing.id });
  p.addComment(key, [
    `**Sesión de IA iniciada** con ${name}${agent ? ` · agente \`${agent}\`` : ''}.`,
    task ? `Indicación: ${task}` : null,
    r.resume ? `Reanudar: \`${r.resume}\` (en \`${path.relative(root, cwd).split(path.sep).join('/') || '.'}\`)` : null,
    `Sesión \`${session.id}\``,
  ].filter(Boolean).join('\n\n'));
  await flush();
  save(root, session);
  return { session, inv, env: { NECO_ISSUE: key, NECO_SESSION: session.id, NECO_AGENT: name } };
}

/** Commits hechos desde `since` en el proyecto y en los repos del runtime (sin los del propio planner). */
function commitsSince(root, cwd, since) {
  const dirs = [root, ...listDir(path.join(cwd, 'repos')).filter((e) => e.isDirectory()).map((e) => path.join(cwd, 'repos', e.name))];
  const out = [];
  for (const d of dirs) {
    const r = git(d, ['log', `--since=${since}`, '--format=%h%x09%s', '--invert-grep', '--grep=^Neco-By:']);
    if (!r.ok) continue;
    for (const l of r.out.split('\n').filter(Boolean)) {
      const [hash, ...msg] = l.split('\t');
      out.push({ repo: d === root ? '.' : path.basename(d), hash, subject: msg.join('\t') });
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
  s.commits = commitsSince(root, s.cwd, s.started);
  const { p, flush } = await planner(root, ASSISTANTS[s.assistant]?.name || s.assistant);
  if (p.exists(s.issue)) {
    p.addComment(s.issue, [
      `**Sesión de IA terminada** · ${ASSISTANTS[s.assistant]?.name || s.assistant}${s.agent ? ` · agente \`${s.agent}\`` : ''} · ${s.minutes} min${s.code !== null && s.code !== 0 ? ` · salió con código ${s.code}` : ''}`,
      s.commits.length ? `Commits:\n${s.commits.map((c) => `- \`${c.hash}\` ${c.subject}${c.repo === '.' ? '' : ` (${c.repo})`}`).join('\n')}` : 'Sin commits nuevos.',
      s.resume ? `Reanudar: \`${s.resume}\`` : null,
    ].filter(Boolean).join('\n\n'), 'work', s.minutes);
    await flush();
  }
  save(root, s);
  return s;
}

