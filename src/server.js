import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import YAML from 'yaml';
import { KINDS, NecoError, readText, writeText, exists } from './util.js';
import { loadManifest, listWorkspaces, createWorkspace, manifestPath, runtimeDir, ASSISTANT_IDS, readRaw, defaultAssistant } from './manifest.js';
import { resolveResources, catalog, previewItem, PKG_ROOT } from './resources.js';
import { install, installedFiles } from './install.js';
import { ASSISTANTS } from './assistants.js';
import * as ops from './ops.js';
import { addRepo, removeRepo, reposState, repoChanges, fetchRepos } from './repos.js';
import { verifyMcp } from './mcp.js';
import * as memGit from './memory/git.js';
import { listSystems, addMemory, removeMemory, findStore, getSystem, memoryInfo, commitMemory } from './memory/index.js';
import { VERSION } from './version.js';
import * as sync from './sync.js';
import * as tools from './tools.js';
import { plannerSummary, servePlanner } from './planner.js';
import { hasDocs, initDocs } from './docs.js';
import { listComponents, getComponent, testComponent, newComponent } from './components.js';
import { agentInvocation, promptInvocation, listPrompts, shellLine } from './launch.js';
import { doctor } from './doctor.js';
import { startSession, listSessions, openTicketPr, syncTicketPrs, planner as plannerProject } from './sessions.js';
import { summarize } from './usage.js';
import { review } from './review.js';
import { listRecords } from './branches.js';
import * as evals from './evals.js';
import { getChangelog } from './changelog.js';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { WebSocketServer } from 'ws';
import { TerminalManager } from './terminal.js';
import { CodeServer } from './vscode.js';
import * as gitops from './gitops.js';
import { HARNESS_PACKAGES, installCommand, harnessVersion, OpencodeWeb } from './harness.js';
import * as secrets from './secrets.js';
import * as services from './services.js';

const requireCjs = createRequire(import.meta.url);
function pkgDir(name) { try { return path.dirname(requireCjs.resolve(`${name}/package.json`)); } catch { return null; } }
const VENDOR = {
  '/vendor/xterm/': pkgDir('@xterm/xterm'),
  '/vendor/xterm-fit/': pkgDir('@xterm/addon-fit'),
};
import { updateRaw as updateRawManifest, toList, entry } from './manifest.js';

const WEB = path.join(PKG_ROOT, 'web');
const MIME = { '.mjs': 'text/javascript; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };

export function startServer({ root, workspace = 'root', port = 0, host = '127.0.0.1', open = true, allowedOrigin, quiet = false, terminals: termOpts = {} } = {}) {
  const terms = new TerminalManager(termOpts);
  // VS Code se sirve a través de este servidor (/code/): mismo origen, así se puede incrustar.
  const code = new CodeServer(root, { basePath: '/code' });
  const ocweb = new OpencodeWeb();
  const terminalToken = crypto.randomBytes(24).toString('hex');
  const availability = new Map();
  const isAvailable = (id) => { if (!availability.has(id)) availability.set(id, ops.assistantAvailable(id)); return availability.get(id); };

  const routes = [];
  const route = (method, pattern, fn) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, fn });
  };

  /* ----- info / workspaces ----- */
  route('GET', '/api/info', () => ({ name: safeName(root), version: VERSION, root, workspaces: listWorkspaces(root), defaultWorkspace: workspace, platform: process.platform, terminal: { ...terms.info(), token: terminalToken } }));

  /* ----- dashboard y planner ----- */
  let plannerServer = null;
  route('GET', '/api/dashboard', () => ({ planner: plannerSummary(root), docs: hasDocs(root) }));
  route('GET', '/api/workspaces/:ws/doctor', ({ ws }, _, q) => doctor(root, ws, { deep: q.get('deep') === '1' }));
  route('POST', '/api/docs/init', () => ({ path: path.relative(root, initDocs(root, safeName(root))) }));
  route('POST', '/api/docs/start', (_, b) => {
    if (!hasDocs(root)) throw new NecoError('No hay documentación. Créala primero.');
    return terms.create({ cwd: root, title: 'docs', command: 'neco docs start', cols: b.cols, rows: b.rows, env: { NECO_ROOT: root } });
  });

  /* ----- agentes, prompts y componentes ----- */
  const runInTerminal = (ws, inv, title, b) => {
    if (!exists(path.join(inv.cwd, 'AGENTS.md'))) throw new NecoError('El runtime no está instalado. Instala la configuración primero.');
    return terms.create({ cwd: inv.cwd, workspace: ws, title, command: shellLine(inv), cols: b.cols, rows: b.rows, env: { NECO_ROOT: root, NECO_WORKSPACE: ws } });
  };
  route('POST', '/api/workspaces/:ws/agents/:name/run', ({ ws, name }, b) => runInTerminal(ws, agentInvocation(root, ws, name, b.task || '', { assistant: b.assistant }), `${name} · ${b.assistant || 'agente'}`, b));
  route('GET', '/api/workspaces/:ws/prompts', ({ ws }) => listPrompts(root, ws));
  route('POST', '/api/workspaces/:ws/prompts/:name/run', ({ ws, name }, b) => runInTerminal(ws, promptInvocation(root, ws, name, b.args || '', { assistant: b.assistant }), `/${name}`, b));
  // Trabajar en un ticket en la terminal integrada; al salir del asistente la sesión se registra en el ticket.
  route('POST', '/api/workspaces/:ws/work', async ({ ws }, b) => {
    const { session, inv, env } = await startSession(root, ws, { issue: b.issue, assistant: b.assistant, agent: b.agent || undefined, task: b.task || undefined, branch: b.branch !== false, worktree: !!b.worktree, pr: !!b.pr });
    const end = process.platform === 'win32' ? `; neco session end ${session.id} --code $LASTEXITCODE` : `; neco session end ${session.id} --code $?`;
    return terms.create({ cwd: inv.cwd, workspace: ws, title: `${session.issue} · IA`, command: shellLine(inv) + end, cols: b.cols, rows: b.rows, env: { NECO_ROOT: root, NECO_WORKSPACE: ws, ...env } });
  });
  route('GET', '/api/sessions', (_, __, q) => listSessions(root, { issue: q.get('issue') || undefined, limit: 20 }));
  route('GET', '/api/changelog', (_, __, q) => getChangelog({ refresh: q.get('refresh') === '1' }));
  route('GET', '/api/evals', () => evals.listEvals(root));
  route('GET', '/api/evals/:name', ({ name }) => evals.compareEval(root, name));
  route('POST', '/api/workspaces/:ws/evals/:name/run', ({ ws, name }, b, _, res) => streamRun(res, async (onOutput) => {
    const r = await evals.runEval(root, ws, name, { assistant: b.assistant || undefined, onOutput });
    return { ok: r.ok, code: r.ok ? 0 : 1 };
  }).then(() => undefined));
  route('GET', '/api/usage', (_, __, q) => {
    const days = Number(q.get('days') || 0);
    const since = days ? new Date(Date.now() - days * 864e5).toISOString() : '';
    return summarize(listSessions(root, { issue: q.get('issue') || undefined, limit: 100000 }).filter((s) => !since || s.started >= since));
  });
  // Ramas y PRs de los tickets. Con ?refresh=1 consulta gh y pasa a «Hecho» los tickets fusionados.
  route('GET', '/api/workspaces/:ws/prs', async ({ ws }, _, q) => (q.get('refresh') === '1' ? syncTicketPrs(root, ws) : listRecords(root).map((r) => ({ issue: r.issue, branch: r.branch, prs: r.prs, done: false }))));
  route('POST', '/api/workspaces/:ws/prs/:key', ({ ws, key }, b) => openTicketPr(root, ws, key, { draft: !!b.draft }));
  route('POST', '/api/workspaces/:ws/review', ({ ws }, b, _, res) => streamRun(res, async (onOutput) => {
    const r = await review(root, ws, { key: b.issue || undefined, staged: !!b.staged, base: b.base || undefined, assistant: b.assistant || undefined, commentPr: !!b.commentPr, onOutput, plannerFn: (r0) => plannerProject(r0, 'Revisión IA') });
    onOutput('info', `Informe: ${path.relative(root, r.file)}`);
    return { ok: true, code: r.code };
  }).then(() => undefined));
  route('GET', '/api/workspaces/:ws/components', ({ ws }) => listComponents(root, ws).map(({ dir, ...c }) => c));
  route('POST', '/api/workspaces/:ws/components', ({ ws }, b) => {
    const r = newComponent(root, { name: b.name, description: b.description, type: b.type, stack: b.stack || 'web-component', design: b.design });
    updateRawManifest(root, ws, (raw) => { const l = toList(raw.components); if (!l.some((e) => entry(e).name === b.name)) raw.components = [...l, b.name]; });
    return { ok: true, files: r.files };
  });
  route('GET', '/api/workspaces/:ws/components/:name/file', ({ ws, name }, _, q) => {
    const c = getComponent(root, ws, name);
    return { path: q.get('path'), content: readText(safeJoin(c.dir, q.get('path')), '') };
  });
  route('POST', '/api/workspaces/:ws/components/:name/test', ({ ws, name }, _, __, res) => {
    const c = getComponent(root, ws, name);
    return streamRun(res, (onOutput) => testComponent(c, { onOutput }).then((r) => (r.skipped ? { ok: false, code: 'sin test' } : r))).then(() => undefined);
  });
  route('POST', '/api/planner/open', async () => {
    plannerServer ||= servePlanner(root, { workspace }).catch((e) => { plannerServer = null; throw e; });
    return { url: (await plannerServer).url };
  });

  /* ----- terminales integradas ----- */
  const termCwd = (ws, where) => {
    if (where === 'root') return root;
    const rt = runtimeDir(root, loadManifest(root, ws));
    return exists(rt) ? rt : root;
  };
  route('GET', '/api/terminals', () => terms.list());
  route('POST', '/api/terminals', (_, b) => {
    const ws = b.workspace || workspace;
    return terms.create({ cwd: termCwd(ws, b.cwd), workspace: ws, title: b.title || (b.cwd === 'root' ? 'proyecto' : `runtime · ${ws}`), cols: b.cols, rows: b.rows, env: { NECO_ROOT: root, NECO_WORKSPACE: ws } });
  });
  route('PUT', '/api/terminals/:id', ({ id }, b) => terms.rename(id, b.title));
  route('DELETE', '/api/terminals/:id', ({ id }) => { terms.kill(id); return { ok: true }; });
  route('POST', '/api/workspaces', (_, b) => { createWorkspace(root, b.name, { description: b.description }); return { ok: true }; });

  route('GET', '/api/workspaces/:ws', ({ ws }) => {
    const warnings = [];
    const m = loadManifest(root, ws);
    const { resources, templates, memory } = resolveResources(root, m, { onWarn: (w) => warnings.push(w) });
    const rt = runtimeDir(root, m);
    return {
      workspace: ws, name: m.name, description: m.description, runtime: rt, installed: exists(path.join(rt, '.neco-generated.json')),
      assistants: ASSISTANT_IDS.map((id) => ({ id, name: ASSISTANTS[id].name, command: ASSISTANTS[id].command, active: m.assistants.includes(id), default: id === defaultAssistant(m), available: isAvailable(id) })),
      templates, marketplace: m.marketplace,
      resources: Object.fromEntries(KINDS.map((k) => [k, resources[k].map((r) => ({ name: r.name, description: r.description, origin: r.origin, fromTemplate: !!r.fromTemplate, missing: !!r.missing, data: k === 'mcps' || k === 'hooks' || k === 'components' ? r.data : undefined }))])),
      memory: memory.map((cfg) => { try { return memoryInfo(root, cfg); } catch (e) { return { name: cfg.name, system: cfg.system, error: e.message }; } }),
      repos: m.repos || [],
      warnings,
    };
  });

  route('GET', '/api/workspaces/:ws/manifest', ({ ws }) => ({ path: path.relative(root, manifestPath(root, ws)), yaml: readText(manifestPath(root, ws), ''), resolved: YAML.stringify(loadManifest(root, ws)) }));
  route('PUT', '/api/workspaces/:ws/manifest', ({ ws }, b) => {
    try { const d = YAML.parse(b.yaml); if (!d || typeof d !== 'object') throw new Error('El manifiesto debe ser un objeto'); }
    catch (e) { throw new NecoError(`YAML inválido: ${e.message}`); }
    writeText(manifestPath(root, ws), b.yaml);
    return { ok: true };
  });
  route('GET', '/api/workspaces/:ws/files', ({ ws }) => installedFiles(root, ws));
  route('GET', '/api/workspaces/:ws/file', ({ ws }, _, q) => {
    const { runtime } = installedFiles(root, ws);
    const p = safeJoin(runtime, q.get('path'));
    return { path: q.get('path'), content: readText(p, '') };
  });

  /* ----- install (stream) ----- */
  route('POST', '/api/workspaces/:ws/install', ({ ws }, b, q, res) => {
    res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-cache' });
    const send = (o) => res.write(JSON.stringify(o) + '\n');
    try {
      const r = install(root, ws, { onLog: (level, msg) => send({ level, msg }), skipRepos: !!b.skipRepos });
      send({ done: true, result: { files: r.files.length, removed: r.removed, runtime: r.runtime } });
    } catch (e) { send({ level: 'error', msg: e.message }); send({ done: true, error: e.message }); }
    res.end();
    return undefined;
  });

  /* ----- assistants ----- */
  route('POST', '/api/workspaces/:ws/assistants', ({ ws }, b) => { ops.setAssistants(root, ws, b.assistants || []); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/assistants/:id/default', ({ ws, id }) => { ops.setDefaultAssistant(root, ws, id); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/assistants/:id/launch', ({ ws, id }, b) => {
    if (b.mode !== 'integrated') return ops.launchAssistant(root, ws, id);
    const a = ASSISTANTS[id];
    if (!a) throw new NecoError(`Asistente desconocido: ${id}`);
    const rt = runtimeDir(root, loadManifest(root, ws));
    if (!exists(path.join(rt, 'AGENTS.md'))) throw new NecoError('El runtime no está instalado. Instala la configuración primero.');
    return terms.create({ cwd: rt, workspace: ws, title: `${a.name} · ${ws}`, command: a.command, cols: b.cols, rows: b.rows, env: { NECO_ROOT: root, NECO_WORKSPACE: ws } });
  });

  /* ----- resources ----- */
  route('POST', '/api/workspaces/:ws/resources/:kind/new', ({ ws, kind }, b) => { const r = ops.newResource(root, ws, kind, b.name, { description: b.description, body: b.body }); return { ok: true, file: path.relative(root, r.file) }; });
  route('POST', '/api/workspaces/:ws/resources/:kind/:name', ({ ws, kind, name }, b) => { ops.addResource(root, ws, kind, decodeURIComponent(name), b.from); return { ok: true }; });
  route('DELETE', '/api/workspaces/:ws/resources/:kind/:name', ({ ws, kind, name }) => { ops.removeResource(root, ws, kind, decodeURIComponent(name)); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/templates', ({ ws }, b) => ({ ref: ops.addTemplate(root, ws, b.ref) }));
  route('DELETE', '/api/workspaces/:ws/templates', ({ ws }, _, q) => { ops.removeTemplate(root, ws, q.get('ref')); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/mcps/verify', async ({ ws }) => {
    const { resources } = resolveResources(root, loadManifest(root, ws));
    const list = resources.mcps.filter((r) => !r.missing);
    return Promise.all(list.map(async (r) => ({ name: r.name, ...(await verifyMcp(r.data)) })));
  });

  /* ----- marketplace ----- */
  route('GET', '/api/workspaces/:ws/marketplace', ({ ws }, _, q) => catalog(root, loadManifest(root, ws), { q: q.get('q') || '', kind: q.get('kind') || '', refresh: q.get('refresh') === '1' }));
  route('GET', '/api/workspaces/:ws/marketplace/item', ({ ws }, _, q) => previewItem(root, loadManifest(root, ws), { kind: q.get('kind'), name: q.get('name'), source: q.get('source') }));
  route('POST', '/api/workspaces/:ws/marketplaces', ({ ws }, b) => { ops.addMarketplace(root, ws, b.ref); catalog(root, loadManifest(root, ws), { refresh: true }); return { ok: true }; });
  route('DELETE', '/api/workspaces/:ws/marketplaces', ({ ws }, _, q) => { ops.removeMarketplace(root, ws, q.get('ref')); return { ok: true }; });

  /* ----- repos ----- */
  route('GET', '/api/workspaces/:ws/repos', ({ ws }) => reposState(root, ws));
  route('POST', '/api/workspaces/:ws/repos', ({ ws }, b) => ({ name: addRepo(root, ws, b) }));
  route('POST', '/api/workspaces/:ws/repos/fetch', ({ ws }) => fetchRepos(root, ws));
  route('DELETE', '/api/workspaces/:ws/repos/:name', ({ ws, name }) => { removeRepo(root, ws, name); return { ok: true }; });
  route('GET', '/api/workspaces/:ws/repos/:name/changes', ({ ws, name }) => repoChanges(root, ws, name));

  /* ----- memory ----- */
  route('GET', '/api/memory/systems', () => listSystems());
  route('POST', '/api/workspaces/:ws/memory', ({ ws }, b) => { const st = addMemory(root, ws, { system: b.system, options: b.options }); return { name: st.name, path: st.path }; });
  route('DELETE', '/api/workspaces/:ws/memory/:name', ({ ws, name }) => { removeMemory(root, ws, name); return { ok: true }; });
  const mem = (ws, name) => { const st = findStore(root, loadManifest(root, ws), name); const sys = getSystem(st.system); sys.init(st); return { st, sys }; };
  route('GET', '/api/workspaces/:ws/memory/:name', ({ ws, name }) => {
    const { st, sys } = mem(ws, name);
    const index = st.system === 'karpathy' ? ['SCHEMA.md', 'index.md', 'log.md'] : [];
    return { name: st.name, system: sys.id, systemName: sys.name, path: st.path, status: sys.status(st), files: [...index, ...sys.pages(st)], raw: sys.raw(st), history: memGit.log(st.dir, 10) };
  });
  route('GET', '/api/workspaces/:ws/memory/:name/file', ({ ws, name }, _, q) => { const { st } = mem(ws, name); return { path: q.get('path'), content: readText(safeJoin(st.dir, q.get('path')), '') }; });
  route('PUT', '/api/workspaces/:ws/memory/:name/file', ({ ws, name }, b, q) => {
    const { st } = mem(ws, name);
    const rel = q.get('path');
    if (/^raw\//.test(rel) && exists(path.join(st.dir, rel))) throw new NecoError('Las fuentes de raw/ son inmutables');
    if (!rel.endsWith('.md')) throw new NecoError('Solo se pueden editar ficheros .md');
    writeText(safeJoin(st.dir, rel), b.content ?? '');
    commitMemory(st, `Edita ${rel}`);
    return { ok: true };
  });
  route('POST', '/api/workspaces/:ws/memory/:name/source', async ({ ws, name }, b) => { const { st, sys } = mem(ws, name); const p = await sys.addSource(st, { text: b.text, title: b.title }); commitMemory(st, `Nota: ${b.title || p}`); return { path: p }; });
  route('GET', '/api/workspaces/:ws/memory/:name/lint', ({ ws, name }) => { const { st, sys } = mem(ws, name); return sys.lint(st); });
  route('GET', '/api/workspaces/:ws/memory/:name/search', ({ ws, name }, _, q) => { const { st, sys } = mem(ws, name); return sys.search(st, q.get('q') || ''); });

  /* ----- tools (scripts) ----- */
  const ndjson = (res) => { res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-cache' }); return (o) => res.write(JSON.stringify(o) + '\n'); };
  route('GET', '/api/workspaces/:ws/tools', async ({ ws }) => {
    const list = tools.resolveTools(root, ws);
    const states = await Promise.all(list.map((t) => tools.fullState(t)));
    return list.map((t, i) => ({ name: t.name, scope: t.scope, actions: t.actions, goals: t.goals, ...states[i] }));
  });
  route('GET', '/api/workspaces/:ws/tools/:name', ({ ws, name }) => tools.info(tools.getTool(root, ws, name)));
  route('POST', '/api/workspaces/:ws/tools/:name/health', ({ ws, name }) => tools.health(tools.getTool(root, ws, name)));
  route('PUT', '/api/workspaces/:ws/tools/:name/config', ({ ws, name }, b) => {
    let found = false;
    updateRawManifest(root, ws, (m) => {
      const list = toList(m.tools).map(entry);
      const i = list.findIndex((x) => x.name === name);
      if (i >= 0) { list[i] = { name, ...(list[i].from ? { from: list[i].from } : {}), ...(b.config || {}) }; found = true; }
      m.tools = list;
    });
    if (!found) throw new NecoError(`"${name}" viene de una plantilla o del root: añádela a este workspace para configurarla`);
    return { ok: true };
  });
  async function streamRun(res, fn) {
    const send = ndjson(res);
    try {
      const r = await fn((stream, line) => send({ stream, line }));
      send({ done: true, ok: r.ok, code: r.code, timedOut: r.timedOut });
    } catch (e) { send({ stream: 'stderr', line: e.message }); send({ done: true, ok: false }); }
    res.end();
  }
  route('POST', '/api/workspaces/:ws/tools/:name/action', ({ ws, name }, b, _, res) => {
    const t = tools.getTool(root, ws, name);
    return streamRun(res, (onOutput) => tools.runAction(t, b.action, { onOutput })).then(() => undefined);
  });
  route('POST', '/api/workspaces/:ws/tools/:name/goals/:goal', ({ ws, name, goal }, b, _, res) => {
    const t = tools.getTool(root, ws, name);
    return streamRun(res, (onOutput) => tools.runGoal(t, goal, b.inputs || {}, { onOutput })).then(() => undefined);
  });

  /* ----- harnesses de IA ----- */
  const rtOf = (ws) => runtimeDir(root, loadManifest(root, ws));
  route('GET', '/api/workspaces/:ws/harnesses', ({ ws }, _, q) => {
    const m = loadManifest(root, ws);
    const { files } = installedFiles(root, ws);
    return ASSISTANT_IDS.map((id) => {
      const a = ASSISTANTS[id];
      const available = q.get('refresh') === '1' ? (availability.delete(id), isAvailable(id)) : isAvailable(id);
      return { id, name: a.name, command: a.command, active: m.assistants.includes(id), available, version: available ? harnessVersion(id, { refresh: q.get('refresh') === '1' }) : null,
        package: HARNESS_PACKAGES[id]?.npm, docs: HARNESS_PACKAGES[id]?.docs,
        files: files.filter((f) => a.files.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p))) };
    });
  });
  route('POST', '/api/workspaces/:ws/harnesses/:id/:action', ({ ws, id, action }, b) => {
    if (!['install', 'update', 'uninstall'].includes(action)) throw new NecoError('Acción no válida');
    availability.delete(id);
    return terms.create({ cwd: root, workspace: ws, title: `${action} · ${ASSISTANTS[id]?.name || id}`, command: installCommand(id, action), cols: b.cols, rows: b.rows });
  });
  route('GET', '/api/workspaces/:ws/opencode', ({ ws }) => ocweb.info(ws));
  route('POST', '/api/workspaces/:ws/opencode/start', ({ ws }) => {
    if (!isAvailable('opencode')) throw new NecoError('OpenCode no está instalado. Instálalo desde el panel de IA.');
    const rt = rtOf(ws);
    if (!exists(path.join(rt, 'AGENTS.md'))) throw new NecoError('El runtime no está instalado. Instala la configuración primero.');
    return ocweb.start(ws, rt);
  });
  route('POST', '/api/workspaces/:ws/opencode/pair', ({ ws }) => ocweb.pairUrl(ws));
  route('POST', '/api/workspaces/:ws/opencode/stop', ({ ws }) => { ocweb.stop(ws); return ocweb.info(ws); });

  /* ----- git ----- */
  route('GET', '/api/workspaces/:ws/git', ({ ws }) => gitops.gitRepos(root, ws).map(({ id, name, dir }) => ({ id, name, path: path.relative(root, dir) || '.' })));
  const gdir = (ws, repo) => gitops.repoPath(root, ws, repo);
  route('GET', '/api/workspaces/:ws/git/:repo/status', ({ ws, repo }) => gitops.status(gdir(ws, repo)));
  route('GET', '/api/workspaces/:ws/git/:repo/log', ({ ws, repo }, _, q) => gitops.log(gdir(ws, repo), { ref: q.get('ref') || 'HEAD', limit: q.get('limit') || 150, all: q.get('all') === '1' }));
  route('GET', '/api/workspaces/:ws/git/:repo/branches', ({ ws, repo }) => gitops.branches(gdir(ws, repo)));
  route('GET', '/api/workspaces/:ws/git/:repo/diff', ({ ws, repo }, _, q) => ({ diff: gitops.diff(gdir(ws, repo), { file: q.get('file') || undefined, staged: q.get('staged') === '1', commit: q.get('commit') || undefined }) }));
  route('POST', '/api/workspaces/:ws/git/:repo/:action', ({ ws, repo, action }, b) => gitops.act(gdir(ws, repo), action, b));
  route('POST', '/api/git/init', () => gitops.act(root, 'init'));

  /* ----- hooks ----- */
  route('PUT', '/api/workspaces/:ws/hooks/:name', ({ ws, name }, b) => ops.saveHook(root, ws, name, b));

  /* ----- VS Code web ----- */
  route('GET', '/api/code', () => code.info());
  route('POST', '/api/code/start', async () => code.start());
  route('POST', '/api/code/stop', () => { code.stop(); return code.info(); });

  /* ----- secretos (nunca se devuelven valores) ----- */
  route('GET', '/api/secrets', () => secrets.listSecrets(root));
  route('PUT', '/api/secrets/:name', ({ name }, b) => secrets.setSecret(root, name, b.value, { global: !!b.global, description: b.description }));
  route('DELETE', '/api/secrets/:name', ({ name }, _, q) => { secrets.removeSecret(root, name, { global: q.get('global') === '1' }); return { ok: true }; });
  route('POST', '/api/secrets/scan', () => secrets.scan(root, root, { staged: true }));

  /* ----- servicios ----- */
  route('GET', '/api/services', () => ({ docker: services.dockerAvailable(), catalog: services.serviceCatalog(root).map(({ name, description, image, ports }) => ({ name, description, image, ports })), services: services.servicesStatus(root) }));
  const svcRun = (args) => { const r = services.compose(root, args, { stdio: 'pipe' }); if (!r.ok) throw new NecoError((r.err || r.out).trim().split('\n').slice(-4).join('\n') || 'docker compose falló'); return { ok: true, out: r.out + r.err }; };
  route('POST', '/api/services/:name/add', ({ name }) => { services.addServices(root, [name]); return svcRun(['up', '-d', name]); });
  route('POST', '/api/services/:name/up', ({ name }) => svcRun(['up', '-d', name]));
  route('POST', '/api/services/:name/stop', ({ name }) => svcRun(['stop', name]));
  route('DELETE', '/api/services/:name', ({ name }) => { try { svcRun(['rm', '-sf', name]); } catch { /* sin docker */ } services.removeService(root, name); return { ok: true }; });
  route('GET', '/api/services/:name/logs', ({ name }) => ({ log: services.compose(root, ['logs', '--tail', '300', '--no-color', name], { stdio: 'pipe' }).out }));

  /* ----- config sync ----- */
  const withBackup = (st) => ({ ...st, branchBackup: sync.branchBackup(root) });
  route('GET', '/api/sync', (_, __, q) => withBackup(sync.status(root, { doFetch: q.get('fetch') === '1' })));
  route('POST', '/api/sync/setup', (_, b) => sync.setup(root, b));
  route('POST', '/api/sync/pull', () => sync.pull(root));
  route('POST', '/api/sync/publish', (_, b) => sync.publish(root, b));
  route('POST', '/api/sync/resolve', (_, b) => sync.resolve(root, b));
  route('POST', '/api/sync/update-saved-branches', () => ({ changed: sync.updateSavedBranches(root) }));
  route('GET', '/api/sync/diff', () => ({ diff: sync.diff(root) }));
  route('GET', '/api/sync/file', (_, __, q) => ({ path: q.get('path'), content: sync.readConfigFile(root, q.get('path')) }));
  route('PUT', '/api/sync/file', (_, b, q) => { sync.writeConfigFile(root, q.get('path'), b.content ?? ''); return { ok: true }; });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    // Protección DNS rebinding: solo Host locales
    const hostHdr = (req.headers.host || '').replace(/:\d+$/, '');
    if (!['127.0.0.1', 'localhost', '[::1]', host].includes(hostHdr)) { res.writeHead(403); res.end('Host no permitido'); return; }
    const origin = req.headers.origin;
    if (allowedOrigin && origin === allowedOrigin) {
      res.setHeader('access-control-allow-origin', allowedOrigin);
      res.setHeader('access-control-allow-headers', 'content-type, x-neco');
      res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    if (url.pathname === '/code' || url.pathname.startsWith('/code/')) {
      if (code.state !== 'running') { res.writeHead(302, { location: `/workspace/${workspace}/code` }); res.end(); return; }
      const up = http.request({ host: '127.0.0.1', port: code.port, method: req.method, path: req.url, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      });
      up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end('VS Code no responde'); });
      req.pipe(up);
      return;
    }
    res.setHeader('content-security-policy', `default-src 'self'; connect-src 'self' ws://${req.headers.host}; style-src 'self' 'unsafe-inline'; frame-src 'self' http://127.0.0.1:* http://localhost:* https://www.figma.com https://embed.figma.com https://design.penpot.app; frame-ancestors 'self'${allowedOrigin ? ' ' + allowedOrigin : ''}`);
    const pv = /^\/api\/workspaces\/([^/]+)\/components\/([^/]+)\/preview\/(.+)$/.exec(url.pathname);
    if (pv && req.method === 'GET') {
      try {
        const c = getComponent(root, decodeURIComponent(pv[1]), decodeURIComponent(pv[2]));
        const file = safeJoin(c.dir, decodeURIComponent(pv[3]));
        if (!exists(file)) { res.writeHead(404); res.end(); return; }
        const self = `http://${req.headers.host}`;
        res.writeHead(200, {
          'content-type': MIME[path.extname(file)] || 'application/octet-stream',
          'x-content-type-options': 'nosniff',
          // Origen opaco: los módulos se piden con Origin: null.
          'access-control-allow-origin': '*',
          'content-security-policy': `default-src 'none'; script-src ${self} 'unsafe-inline'; style-src ${self} 'unsafe-inline'; img-src ${self} data:; font-src ${self}; sandbox allow-scripts`,
        });
        fs.createReadStream(file).pipe(res);
      } catch (e) { json(res, 404, { error: e.message }); }
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      // CSRF: las mutaciones exigen la cabecera X-Neco (fuerza preflight CORS)
      if (req.method !== 'GET' && req.headers['x-neco'] !== '1') { json(res, 403, { error: 'Falta cabecera X-Neco' }); return; }
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const mm = r.re.exec(url.pathname);
        if (!mm) continue;
        const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(mm[i + 1])]));
        try {
          const body = req.method === 'GET' ? {} : await readBody(req);
          const out = await r.fn(params, body, url.searchParams, res);
          if (out !== undefined) json(res, 200, out);
        } catch (e) {
          if (res.headersSent) { res.end(); return; }
          const known = e instanceof NecoError || e?.name === 'YAMLParseError';
          json(res, known ? 400 : 500, { error: e?.name === 'YAMLParseError' ? `YAML inválido en ${e.file || 'el manifiesto'} (¿conflicto de sync sin resolver o un error de sintaxis?): ${e.message.split('\n')[0]}` : e.message, code: e?.name === 'YAMLParseError' ? 'yaml' : undefined });
          if (!known && !quiet) console.error(e);
        }
        return;
      }
      json(res, 404, { error: 'No encontrado' });
      return;
    }
    // xterm.js servido desde node_modules (sin CDN)
    for (const [prefix, dir] of Object.entries(VENDOR)) {
      if (!dir || !url.pathname.startsWith(prefix)) continue;
      const f = path.resolve(dir, path.normalize(url.pathname.slice(prefix.length)));
      if (!f.startsWith(dir + path.sep) || !exists(f) || !/\.(m?js|css)$/.test(f)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || (f.endsWith('.mjs') ? MIME['.js'] : 'text/plain'), 'cache-control': 'max-age=3600' });
      fs.createReadStream(f).pipe(res);
      return;
    }
    // SPA estática
    let p = path.join(WEB, path.normalize(url.pathname).replace(/^([/\\])+/, ''));
    if (!p.startsWith(WEB) || !exists(p) || fs.statSync(p).isDirectory()) p = path.join(WEB, 'index.html');
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    fs.createReadStream(p).pipe(res);
  });

  // WebSocket de terminales: ws://host/api/terminal/<id>?token=…
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const deny = (code, msg) => { socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/code/') && code.state === 'running') {
      const hostOk = ['127.0.0.1', 'localhost', '[::1]', host].includes((req.headers.host || '').replace(/:\d+$/, ''));
      if (!hostOk || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) return deny(403, 'Forbidden');
      const up = net.connect(code.port, '127.0.0.1', () => {
        const hdrs = Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n');
        up.write(`${req.method} ${req.url} HTTP/1.1\r\n${hdrs}\r\n\r\n`);
        if (head?.length) up.write(head);
        up.pipe(socket); socket.pipe(up);
      });
      up.on('error', () => socket.destroy());
      socket.on('error', () => up.destroy());
      return;
    }
    const m = /^\/api\/terminal\/([a-f0-9]+)$/.exec(url.pathname);
    if (!m) return deny(404, 'Not Found');
    const hostHdr = req.headers.host || '';
    if (!['127.0.0.1', 'localhost', '[::1]', host].includes(hostHdr.replace(/:\d+$/, ''))) return deny(403, 'Forbidden');
    // Sin esto cualquier web abierta en el navegador podría conectarse a la shell
    const origin = req.headers.origin;
    if (origin !== `http://${hostHdr}` && !(allowedOrigin && origin === allowedOrigin)) return deny(403, 'Forbidden');
    const tok = url.searchParams.get('token') || '';
    if (tok.length !== terminalToken.length || !crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(terminalToken))) return deny(401, 'Unauthorized');
    if (!terms.sessions.has(m[1])) return deny(404, 'Not Found');
    wss.handleUpgrade(req, socket, head, (ws) => terms.attach(m[1], ws));
  });
  const cleanup = () => { terms.killAll(); code.stop(); ocweb.stopAll(); };
  process.once('exit', cleanup);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => { cleanup(); process.exit(0); });
  server.on('close', cleanup);
  server.on('close', () => { plannerServer?.then((p) => { p.server.closeAllConnections(); p.server.close(); }).catch(() => {}); });
  server.terminals = terms;

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const addr = server.address();
      const url = `http://${host.includes(':') ? `[${host}]` : host}:${addr.port}/workspace/${workspace}`;
      if (!quiet) console.log(`neco console → \x1b[36m${url}\x1b[0m  (Ctrl+C para salir)`);
      if (open) openBrowser(url);
      resolve({ server, url, port: addr.port });
    });
  });
}

function safeName(root) {
  try { return readRaw(root).name; } catch { return path.basename(root); }
}

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 10e6) reject(new NecoError('Cuerpo demasiado grande')); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new NecoError('JSON inválido')); } });
  });
}

function safeJoin(base, rel) {
  if (!rel) throw new NecoError('Falta path');
  const p = path.resolve(base, rel);
  if (!p.startsWith(path.resolve(base) + path.sep)) throw new NecoError('Ruta fuera del directorio permitido');
  return p;
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref(); } catch { /* ignore */ }
}
