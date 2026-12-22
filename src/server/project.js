// API de un proyecto. El dashboard atiende varios a la vez: cada uno tiene la suya en /p/<id>/api/… y se crea
// la primera vez que se abre.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import YAML from 'yaml';
import { DIR, ROOT_WS, configDir, createWorkspace, defaultAssistant, entry, ensureGitignore, listWorkspaces, loadManifest, manifestPath, readRaw, removeWorkspace, runtimeDir, toList, updateRaw } from '../manifest.js';
import { PKG_ROOT, allMarketplaces, catalog, previewItem, resolveResources } from '../resources.js';
import { install, installedFiles } from '../install.js';
import { ASSISTANTS, launchSpec } from '../assistants.js';
import * as ops from '../ops.js';
import { addRepo, allRepoDirs, removeRepo, repoChanges, repoHome, reposState } from '../repos.js';
import { verifyMcp } from '../mcp.js';
import * as memGit from '../memory/git.js';
import { describeEngine, engineAction, engineStatus } from '../memory/engines.js';
import { addDecision, addMemory, commitMemory, decisionStore, findStore, getSystem, listDecisions, listSystems, memoryInfo, removeMemory } from '../memory/index.js';
import * as sync from '../sync.js';
import * as tools from '../tools.js';
import { createTicket, flushPlanner, hasPlanner, importPlanner, initPlanner, isBuilt, openPlanner, openTickets, plannerSummary, servePlanner, ticketTitles, ticketTypes } from '../planner.js';
import { DocsServers, buildDocs, contentDir, describeSet, docSetDir, docSets, docsInfo, initDocs, moveDocs } from '../docs.js';
import { getComponent, listComponents, marketComponent, storyPage, testComponent } from '../components.js';
import { agentInvocation, listPrompts, promptInvocation, shellLine } from '../launch.js';
import { getSession, listSessions, planner as plannerProject, startSession } from '../sessions.js';
import { activitySummary, liveSessions, pastSessions, pruneActivity, readActivity, sessionEvents } from '../activity.js';
import { transcript } from '../transcript.js';
import { avatars, saveAvatar } from '../avatars.js';
import { summarize } from '../usage.js';
import { review } from '../review.js';
import { listRecords } from '../branches.js';
import * as evals from '../evals.js';
import { CodeServer, localizeWorkbench, webTranslations } from '../vscode.js';
import * as gitops from '../gitops.js';
import { OpencodeWeb, detectAssistant, detectAssistants } from '../harness.js';
import * as secrets from '../secrets.js';
import * as services from '../services.js';
import { serviceRoutes } from './services.js';
import { requiredPrograms, setRequiredProgram } from '../machine.js';
import * as runtimes from '../runtimes.js';
import { avatarStamp, gitState } from '../projects.js';
import { locations } from '../locations.js';
import * as col from '../collections.js';
import { layoutInfo, migrateLayout } from '../layout.js';
import { listApps, newApp } from '../apps.js';
import * as wsp from '../workspace.js';
import * as profile from '../profile.js';
import { detectStack } from '../stack.js';
import { forgetWorkspaceLook, saveWorkspaceLook, workspaceImage, workspaceLooks } from '../workspace-look.js';
import { syncPlannerTeam } from '../team.js';
import * as scripts from '../scripts.js';
import * as pieces from '../catalog.js';
import { changeRefs, ticketsFor } from '../refs.js';
import * as remotes from '../remotes.js';
import { installMissing, missing, missingSecrets, recreate } from '../recreate.js';
import { pruneLog } from '../mcp-log.js';
import * as media from '../media.js';
import * as pocket from '../pocket.js';
import * as notebook from '../notebook.js';
import { pageTitle } from '../memory/links.js';
import * as openapi from '../openapi.js';
import { settings } from '../home.js';
import { VERSION } from '../version.js';
import { KINDS, NecoError, exists, git, listDir, readText, writeText, readYaml } from '../util.js';
import { track } from '../tasks.js';
import { MIME, createRouter, json, safeJoin, sendFile, streamRun } from './http.js';
import { offload } from './offload.js';

const NECO = path.join(PKG_ROOT, 'bin', 'neco.js');

export function projectApp({ root, id, workspace = ROOT_WS, terms, token, quiet }) {
  const base = `/p/${id}`;
  const { route, handle } = createRouter();
  // VS Code se sirve a través de este servidor: mismo origen, así se puede incrustar.
  const code = new CodeServer(root, { basePath: `${base}/code` });
  const ocweb = new OpencodeWeb();
  const docsWeb = new DocsServers(root);
  let plannerServer = null;
  const closePlanner = () => { plannerServer?.then((p) => { p.server.closeAllConnections(); p.server.close(); }).catch(() => {}); plannerServer = null; };

  const rel = (p) => path.relative(root, p).split(path.sep).join('/') || '.';
  const rtOf = (ws) => runtimeDir(root, loadManifest(root, ws));
  const projectName = () => { try { return readRaw(root).name; } catch { return path.basename(root); } };
  const terminal = (ws, o, b = {}) => terms.create({ project: id, workspace: ws, cols: b.cols, rows: b.rows, ...o, env: { NECO_ROOT: root, NECO_WORKSPACE: ws, ...o.env } });

  /**
   * Regenera la configuración de los asistentes. Los workspaces heredan de root, así que un cambio en root
   * actualiza también los que ya estaban generados.
   */
  function applyConfig(ws) {
    const targets = ws === ROOT_WS ? listWorkspaces(root).filter((w) => w === ROOT_WS || installedFiles(root, w).installed) : [ws];
    return targets.map((w) => {
      const warnings = [];
      const r = install(root, w, { skipRepos: true, onLog: (level, msg) => { if (level === 'warn' || level === 'error') warnings.push(msg); } });
      return { ws: w, changed: r.changes.added.length + r.changes.updated.length + r.removed, files: r.files.length, warnings };
    });
  }
  /** Los asistentes solo se pueden abrir con su configuración generada: si falta, se genera sin preguntar. */
  const ready = (ws) => { const rt = rtOf(ws); if (!exists(path.join(rt, 'AGENTS.md'))) applyConfig(ws); return rt; };
  async function requireAssistant(aid) {
    const st = await detectAssistant(aid);
    if (!st.installed) throw Object.assign(new NecoError(`${st.name} no está instalado en este ordenador`), { code: 'assistant-missing' });
  }

  /* ----- proyecto ----- */
  route('GET', '/api/info', () => ({ id, base, name: projectName(), avatar: avatarStamp(root), version: VERSION, root, workspaces: listWorkspaces(root), looks: workspaceLooks(root), defaultWorkspace: workspace, platform: process.platform, settings: settings(), terminal: { ...terms.info(), token } }));
  /* ----- perfil del proyecto ----- */
  route('GET', '/api/profile', () => profile.getProfile(root));
  route('PUT', '/api/profile', async (_, b) => { const r = profile.saveProfile(root, b); if (b.team) await syncPlannerTeam(root).catch(() => {}); return r; });
  route('GET', '/api/team', (_, __, q) => offload('team', 'getTeam', root, { all: q.get('all') === '1' }));
  const team = async (fn, ...a) => { const r = await offload('team', fn, root, ...a); await syncPlannerTeam(root).catch(() => {}); plannerServer?.then((p) => p.server.emit('team'), () => {}); return r; };
  route('POST', '/api/team', (_, b) => team('saveMember', null, b));
  route('PUT', '/api/team/:who', ({ who }, b) => team('saveMember', who, b));
  route('DELETE', '/api/team/:who', ({ who }) => team('removeMember', who));
  route('POST', '/api/team/:who/merge', ({ who }, b) => team('mergeMembers', who, b.into));
  route('GET', '/api/profile/activity', () => offload('team', 'projectActivity', root));
  route('GET', '/api/profile/stack', () => ({ found: detectStack([root, ...allRepoDirs(root, listWorkspaces(root))]) }));
  route('PUT', '/api/profile/avatar', (_, b) => ({ avatar: profile.setAvatar(root, b.data) }));
  route('DELETE', '/api/profile/avatar', () => { profile.removeAvatar(root); return { ok: true }; });
  route('PUT', '/api/project', (_, b) => {
    const name = String(b.name || '').trim();
    if (!name) throw new NecoError('El proyecto necesita un nombre');
    updateRaw(root, ROOT_WS, (m) => { m.name = name; m.description = String(b.description || '').trim(); });
    return { ok: true };
  });
  route('GET', '/api/locations', () => locations(root));
  /* ----- estructura de carpetas (proyectos de versiones anteriores) ----- */
  route('GET', '/api/layout', () => layoutInfo(root));
  route('POST', '/api/layout', (_, __, ___, res) => {
    // Lo que tenga esas carpetas abiertas, fuera: Windows no deja moverlas.
    code.stop(); docsWeb.stopAll(); closePlanner();
    return streamRun(res, async (onOutput) => { const r = migrateLayout(root, { onLog: (_level, msg) => onOutput(`${msg}\n`) }); applyConfig(ROOT_WS); return { ok: true, ...r }; }, { title: 'Actualizar la estructura', icon: 'folder' });
  });
  route('POST', '/api/open', (_, b) => { const p = !b.path || b.path === '.' ? root : safeJoin(root, b.path); if (!exists(p)) throw new NecoError(`No existe ${b.path}`); ops.openUrl(fs.statSync(p).isDirectory() ? p : path.dirname(p)); return { ok: true }; });

  route('POST', '/api/workspaces', (_, b) => { createWorkspace(root, String(b.name || '').trim(), { description: b.description }); return { ok: true }; });
  route('DELETE', '/api/workspaces/:ws', ({ ws }) => { removeWorkspace(root, ws); forgetWorkspaceLook(root, ws); return { ok: true }; });
  route('PUT', '/api/workspaces/:ws/look', ({ ws }, b) => saveWorkspaceLook(root, ws, b));

  route('GET', '/api/workspaces/:ws', async ({ ws }) => {
    const warnings = [];
    const m = loadManifest(root, ws);
    const { resources, templates, memory } = resolveResources(root, m, { onWarn: (w) => warnings.push(w) });
    const own = readRaw(root, ws);
    const detected = Object.fromEntries((await detectAssistants()).map((a) => [a.id, a]));
    return {
      workspace: ws, name: m.name, description: m.description, runtime: rel(runtimeDir(root, m)), installed: installedFiles(root, ws).installed,
      assistants: Object.values(ASSISTANTS).map((a) => ({ ...detected[a.id], active: m.assistants.includes(a.id), default: a.id === defaultAssistant(m) })),
      permissions: m.permissions || { profile: 'standard' },
      templates: templates.map((t) => ({ ...t, own: (own.templates || []).includes(t.ref) })), marketplace: allMarketplaces(m), ownMarketplaces: toList(own.marketplace),
      resources: Object.fromEntries(KINDS.map((k) => {
        const direct = new Set(toList(own[k]).map((e) => entry(e).name));
        return [k, resources[k].map((r) => ({ name: r.name, description: r.description, origin: r.origin, fromTemplate: !!r.fromTemplate, inherited: !r.fromTemplate && !direct.has(r.name), missing: !!r.missing, data: ['mcps', 'hooks', 'components'].includes(k) ? r.data : undefined }))];
      })),
      memory: memory.map((cfg) => { try { return memoryInfo(root, cfg); } catch (e) { return { name: cfg.name, system: cfg.system, error: e.message }; } }),
      repos: m.repos || [], warnings,
    };
  });

  /** ¿Lo que ven los asistentes está al día con el manifiesto? */
  route('GET', '/api/workspaces/:ws/runtime', ({ ws }) => {
    const inst = installedFiles(root, ws);
    if (!inst.installed) return { installed: false, stale: true, pending: 0, edited: [], path: rel(inst.runtime) };
    const { changes } = install(root, ws, { plan: true });
    const files = [...changes.added, ...changes.updated, ...changes.removed];
    return { installed: true, stale: files.length > 0, pending: files.length, files: files.slice(0, 20), edited: inst.edited, path: rel(inst.runtime) };
  });
  route('POST', '/api/workspaces/:ws/apply', ({ ws }) => ({ results: applyConfig(ws) }));

  /** Resumen de la pantalla de inicio. */
  route('GET', '/api/workspaces/:ws/home', async ({ ws }) => {
    const m = loadManifest(root, ws);
    const { resources, memory } = resolveResources(root, m);
    const [detected, repo] = await Promise.all([detectAssistants(), gitState(root)]);
    const docs = docsInfo(root), decisions = listDecisions(root, ws), sessions = listSessions(root, { limit: 6 });
    return {
      name: m.name, description: m.description, tagline: readYaml(configDir(root, 'profile.yaml'), {})?.tagline || '', root,
      assistants: detected.map((a) => ({ id: a.id, name: a.name, installed: a.installed, version: a.version, account: a.account, active: m.assistants.includes(a.id), default: a.id === defaultAssistant(m) })),
      planner: plannerSummary(root), tickets: hasPlanner(root) && isBuilt() ? (await openTickets(root, 6, { next: true })) : [],
      docs: { created: docs.created, pages: docs.pages.length, content: docs.content }, decisions: decisions.items.slice(0, 4),
      memory: memory.map((cfg) => { try { return memoryInfo(root, cfg); } catch { return { name: cfg.name, system: cfg.system }; } })[0] || null,
      resources: Object.fromEntries(KINDS.map((k) => [k, resources[k].filter((r) => !r.missing && (k === 'mcps' || !r.builtin)).length])), templates: (m.templates || []).length,
      git: repo, repos: (m.repos || []).length, services: services.projectServices(root).length, sessions,
    };
  });

  route('GET', '/api/workspaces/:ws/doctor', ({ ws }, _, q) => offload('doctor', 'doctor', root, ws, { deep: q.get('deep') === '1' }));

  /** Busca en tickets, documentación, decisiones, memoria y recursos (la paleta Ctrl+K). */
  route('GET', '/api/workspaces/:ws/search', async ({ ws }, _, q) => {
    const text = (q.get('q') || '').trim(), n = text.toLowerCase();
    if (n.length < 2) return [];
    const out = [];
    if (hasPlanner(root) && isBuilt()) { try { const { p } = await openPlanner(root); for (const i of p.search(text, { limit: 6 }).items) out.push({ type: 'ticket', id: i.id, title: i.title, hint: i.id }); } catch { /* consulta que el planner no entiende */ } }
    const { resources, memory } = resolveResources(root, loadManifest(root, ws));
    for (const k of KINDS) for (const r of resources[k]) if (!r.missing && `${r.name} ${r.description}`.toLowerCase().includes(n)) out.push({ type: 'resource', kind: k, id: r.name, title: r.name, hint: r.description });
    const dir = contentDir(root);
    for (const f of docsInfo(root).pages) {
      const body = readText(path.join(dir, f), '');
      const line = body.split(/\r?\n/).find((l) => l.toLowerCase().includes(n));
      if (line || f.toLowerCase().includes(n)) out.push({ type: 'doc', id: f, title: pageTitle(f, body), hint: line ? line.trim().slice(0, 120) : f });
    }
    for (const cfg of memory) { try { for (const h of await getSystem(cfg.system).search(findStore(root, loadManifest(root, ws), cfg.name), text)) out.push({ type: 'memory', id: h.file, title: h.text.replace(/^#+\s*/, '').slice(0, 120), hint: h.file }); } catch { /* memoria sin crear */ } }
    return out.slice(0, 40);
  });

  /* ----- manifiesto y ficheros generados ----- */
  // Con el YAML roto también se puede leer: es la forma de arreglarlo desde el dashboard.
  route('GET', '/api/workspaces/:ws/manifest', ({ ws }) => {
    let resolved = null;
    try { resolved = YAML.stringify(loadManifest(root, ws)); } catch { /* con errores no hay versión resuelta */ }
    return { path: rel(manifestPath(root, ws)), yaml: readText(manifestPath(root, ws), ''), resolved };
  });
  route('PUT', '/api/workspaces/:ws/manifest', ({ ws }, b) => {
    try { const d = YAML.parse(b.yaml); if (!d || typeof d !== 'object') throw new Error('El manifiesto debe ser un objeto'); }
    catch (e) { throw new NecoError(`YAML inválido: ${e.message.split('\n')[0]}`); }
    writeText(manifestPath(root, ws), b.yaml);
    return { ok: true };
  });
  route('GET', '/api/workspaces/:ws/files', ({ ws }) => { const f = installedFiles(root, ws); return { ...f, runtime: rel(f.runtime) }; });
  route('GET', '/api/workspaces/:ws/file', ({ ws }, _, q) => ({ path: q.get('path'), content: readText(safeJoin(installedFiles(root, ws).runtime, q.get('path')), '') }));

  /** Instalación completa, con la descarga de repositorios: en otro proceso, porque clonar puede tardar. */
  route('POST', '/api/workspaces/:ws/install', ({ ws }, b, _, res) => streamRun(res, (onOutput) => new Promise((resolve) => {
    const child = track(spawn(process.execPath, [NECO, 'install', '-w', ws, ...(b.skipRepos ? ['--skip-repos'] : [])], { cwd: root, windowsHide: true, env: { ...process.env, NO_COLOR: '1', GIT_TERMINAL_PROMPT: '0' } }));
    const LEVEL = { '!': 'warn', '✖': 'error', '✔': 'success' };
    const feed = (level) => (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => onOutput(LEVEL[l[0]] || level, l.replace(/^[·!✖✔]\s*/, '')));
    child.stdout.on('data', feed('info'));
    child.stderr.on('data', feed('error'));
    child.on('error', (e) => onOutput('error', e.message));
    child.on('close', (c) => resolve({ ok: c === 0 }));
  }), { title: 'Descargar los repositorios', icon: 'download' }));

  /* ----- asistentes ----- */
  route('POST', '/api/workspaces/:ws/assistants', ({ ws }, b) => { ops.setAssistants(root, ws, b.assistants || []); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/assistants/:aid/default', ({ ws, aid }) => { ops.setDefaultAssistant(root, ws, aid); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/assistants/:aid/launch', async ({ ws, aid }, b) => {
    const a = ASSISTANTS[aid];
    if (!a) throw new NecoError(`Asistente desconocido: ${aid}`);
    await requireAssistant(aid);
    const rt = ready(ws);
    if (b.mode === 'external') return ops.launchAssistant(root, ws, aid);
    return terminal(ws, { cwd: rt, title: ws === ROOT_WS ? a.name : `${a.name} · ${ws}`, command: shellLine(launchSpec(aid, rt)) }, b);
  });
  route('PUT', '/api/workspaces/:ws/permissions', ({ ws }, b) => { ops.setPermissions(root, ws, b); return { ok: true }; });
  route('GET', '/api/workspaces/:ws/opencode', ({ ws }) => ocweb.info(ws));
  route('POST', '/api/workspaces/:ws/opencode/start', async ({ ws }) => { await requireAssistant('opencode'); return ocweb.start(ws, ready(ws)); });
  route('POST', '/api/workspaces/:ws/opencode/pair', ({ ws }) => ocweb.pairUrl(ws));
  route('POST', '/api/workspaces/:ws/opencode/stop', ({ ws }) => { ocweb.stop(ws); return ocweb.info(ws); });

  const runInTerminal = async (ws, inv, title, b) => { await requireAssistant(inv.assistant); ready(ws); return terminal(ws, { cwd: inv.cwd, title, command: shellLine(inv), type: inv.typed }, b); };
  route('POST', '/api/workspaces/:ws/agents/:name/run', ({ ws, name }, b) => runInTerminal(ws, agentInvocation(root, ws, name, b.task || '', { assistant: b.assistant }), name, b));
  route('GET', '/api/workspaces/:ws/prompts', ({ ws }) => listPrompts(root, ws));
  route('POST', '/api/workspaces/:ws/prompts/:name/run', ({ ws, name }, b) => runInTerminal(ws, promptInvocation(root, ws, name, b.args || '', { assistant: b.assistant }), `/${name}`, b));

  /* ----- trabajo: tickets, sesiones, PR, revisiones, evaluaciones ----- */
  // Trabajar en un ticket en la terminal integrada; al salir del asistente la sesión se registra en el ticket.
  const openWork = async (ws, b) => {
    await requireAssistant(b.assistant || defaultAssistant(loadManifest(root, ws)));
    ready(ws);
    const { session, inv, env } = await startSession(root, ws, { issue: b.issue, assistant: b.assistant, agent: b.agent || undefined, task: b.task || undefined, branch: b.branch !== false, worktree: !!b.worktree, pr: !!b.pr });
    const end = `; neco session end ${session.id} --code ${process.platform === 'win32' ? '$LASTEXITCODE' : '$?'}`;
    return terminal(ws, { cwd: inv.cwd, title: `${session.issue} · IA`, command: shellLine(inv) + end, env, type: inv.typed }, b);
  };
  route('POST', '/api/workspaces/:ws/work', ({ ws }, b) => openWork(ws, b));
  /* ----- MCP de Necodemicon: herramientas y registro de llamadas ----- */
  route('GET', '/api/mcp', async () => {
    const { describeTools } = await import('../neco-mcp.js');
    const m = loadManifest(root);
    return { enabled: m.necodemicon_mcp !== false, root, tools: describeTools(root), command: { command: 'neco', args: ['mcp', 'serve', '--dir', root] } };
  });
  route('PUT', '/api/mcp', (_, b) => {
    updateRaw(root, ROOT_WS, (raw) => { if (b.enabled) delete raw.necodemicon_mcp; else raw.necodemicon_mcp = false; });
    return { ok: true, applied: applyConfig(ROOT_WS) };
  });
  route('GET', '/api/mcp/log', async (_, __, q) => {
    const log = await import('../mcp-log.js');
    const pick = (k) => q.get(k) || undefined;
    return log.query(root, { q: q.get('q') || '', client: pick('client'), tool: pick('tool'), status: pick('status'), via: pick('via'), from: pick('from'), sort: pick('sort'), order: pick('order'), limit: Number(q.get('limit')) || 100, offset: Number(q.get('offset')) || 0 });
  });
  route('GET', '/api/mcp/summary', async (_, __, q) => (await import('../mcp-log.js')).summary(root, { days: Number(q.get('days')) || 30 }));
  route('GET', '/api/mcp/log/:entry', async ({ entry: id }) => {
    const e = (await import('../mcp-log.js')).getEntry(root, id);
    if (!e) throw new NecoError('Esa llamada ya no está en el registro');
    return e;
  });
  route('DELETE', '/api/mcp/log', async (_, __, q) => {
    const log = await import('../mcp-log.js');
    const ids = (q.get('ids') || '').split(',').filter(Boolean);
    return { removed: log.removeEntries(root, ids.length ? { ids } : q.get('before') ? { before: q.get('before') } : { all: q.get('all') === '1' }) };
  });

  /* ----- acceso remoto al MCP (ChatGPT, Claude, Gemini) ----- */
  const remote = () => import('../mcp-remote.js');
  const tunnel = () => import('../tunnel.js');
  route('GET', '/api/mcp/remote', async () => {
    const [R, T] = await Promise.all([remote(), tunnel()]);
    return { ...R.remoteInfo(root), tunnels: T.tunnelTools(), quick: T.quickTunnel() };
  });
  // Encender o apagar el acceso, su puerto y su URL pública. Al encenderlo se comparte este proyecto (en solo lectura).
  route('PUT', '/api/mcp/remote/config', async (_, b) => {
    const R = await remote();
    const was = R.readState().enabled;
    R.configure({ enabled: b.enabled, port: b.port, publicUrl: b.publicUrl });
    if (b.enabled && !was && !R.remoteInfo(root).shared) R.shareProject(root, { mode: 'read' });
    if (b.enabled === false) (await tunnel()).stopQuickTunnel();
    return R.syncGateway();
  });
  route('PUT', '/api/mcp/remote/share', async (_, b) => {
    const R = await remote();
    if (b.shared === false) R.unshareProject(root); else R.shareProject(root, { mode: b.mode });
    return R.remoteInfo(root);
  });
  route('POST', '/api/mcp/remote/requests/:rid/approve', async ({ rid }, b) => (await remote()).approve(rid, { mode: b.mode }));
  route('POST', '/api/mcp/remote/requests/:rid/reject', async ({ rid }) => (await remote()).reject(rid));
  route('DELETE', '/api/mcp/remote/grants/:gid', async ({ gid }) => { (await remote()).revokeGrant(gid); return { ok: true }; });
  route('POST', '/api/mcp/remote/tokens', async (_, b) => (await remote()).createToken(root, { name: b.name, mode: b.mode }));
  route('DELETE', '/api/mcp/remote/tokens/:tid', async ({ tid }) => { (await remote()).revokeToken(tid); return { ok: true }; });
  // Túneles: el Quick Tunnel lo arranca Necodemicon; Tailscale y ngrok se abren en la terminal y luego se detecta su URL.
  route('POST', '/api/mcp/remote/tunnel', async (_, b) => {
    const [R, T] = await Promise.all([remote(), tunnel()]);
    const { port } = R.readState();
    if (b.kind === 'cloudflare') {
      const url = await T.startQuickTunnel(port);
      R.configure({ publicUrl: url });
      return { url };
    }
    const command = T.tunnelCommand(b.kind, port);
    if (!command) throw new NecoError(`Túnel desconocido: ${b.kind}`);
    return terminal(ROOT_WS, { cwd: root, title: b.kind === 'tailscale' ? 'Tailscale Funnel' : 'ngrok', command }, b);
  });
  route('POST', '/api/mcp/remote/tunnel/detect', async (_, b) => {
    const [R, T] = await Promise.all([remote(), tunnel()]);
    const url = b.kind === 'tailscale' ? T.tailscaleUrl() : await T.ngrokUrl(R.readState().port);
    R.configure({ publicUrl: url });
    return { url };
  });
  route('DELETE', '/api/mcp/remote/tunnel', async () => {
    const [R, T] = await Promise.all([remote(), tunnel()]);
    const q = T.quickTunnel();
    T.stopQuickTunnel();
    if (q && R.readState().publicUrl === q.url) R.configure({ publicUrl: '' });
    return { ok: true };
  });

  /* ----- actividad de la IA: lo que apuntan los hooks de los asistentes (ver src/activity.js) ----- */
  // Al abrir el proyecto se recorta lo que solo crece: la actividad (60 días), el registro del MCP (6 meses) y la papelera (90 días).
  for (const clean of [pruneActivity, pruneLog, ops.emptyOldTrash]) { try { clean(root); } catch { /* nada que limpiar */ } }
  // La oficina: las sesiones vivas, las de tickets lanzadas desde aquí (también las de asistentes sin hooks)
  // y las IA de fuera que han usado el MCP en los últimos 10 minutos.
  route('GET', '/api/activity/live', async () => {
    const now = Date.now();
    const live = liveSessions(root, { now });
    const tickets = listSessions(root, { limit: 30 })
      .filter((s) => !s.ended && now - Date.parse(s.started) < 12 * 3600e3 && !live.some((x) => x.assistant === s.assistant && x.issue === s.issue))
      .map((s) => ({ key: `ticket|${s.id}`, assistant: s.assistant, session: s.id, issue: s.issue, state: 'working', kind: 'think', tool: null, target: s.title, text: null, prompt: null, since: s.started, started: s.started, tools: 0, prompts: 0, fromTicket: true }));
    const { query } = await import('../mcp-log.js');
    const visitors = {};
    for (const e of query(root, { via: 'remote', from: new Date(now - 10 * 60e3).toISOString(), limit: 500 }).items) {
      const v = (visitors[e.client?.name || '?'] ||= { client: e.client?.name || '?', connection: e.client?.connection || null, calls: 0, last: e.at, tool: e.tool });
      v.calls++;
    }
    return { now: new Date(now).toISOString(), enabled: loadManifest(root, ROOT_WS).activity !== false, sessions: [...live, ...tickets].map((s) => ({ ...s, terminal: terminalOf(s) })), visitors: Object.values(visitors), avatars: avatars(root) };
  });
  /** La terminal del dashboard en la que corre una sesión: la que apuntó su hook o, si solo hay una de ese asistente, esa. */
  const terminalOf = (s) => {
    const open = terms.list(id).filter((t) => !t.exited);
    if (s.terminal && open.some((t) => t.id === s.terminal)) return s.terminal;
    const bin = ASSISTANTS[s.assistant]?.command || s.assistant, same = open.filter((t) => new RegExp(`(^|[\\\\/\\s&'"])${bin}(\\.\\w+)?(['"\\s]|$)`, 'i').test(t.command || ''));
    return same.length === 1 ? same[0].id : null;
  };
  // Una sesión por dentro: mensajes, herramientas y ficheros. Se pide cada pocos segundos con la versión que ya se tiene.
  route('GET', '/api/activity/session', async (_, __, q) => {
    const assistant = String(q.get('assistant') || ''), session = String(q.get('session') || ''), live = liveSessions(root).find((s) => s.assistant === assistant && s.session === session) || null;
    const t = await transcript(root, { assistant, session, rev: q.get('rev') || '' });
    return { ...t, live: live && { ...live, terminal: terminalOf(live) }, resume: RESUME[assistant]?.(session) || null };
  });
  const RESUME = { claude: (s) => `claude --resume ${s}`, opencode: (s) => `opencode --session ${s}`, codex: (s) => `codex resume ${s}` };
  route('POST', '/api/activity/session/resume', async (_, b) => {
    const session = String(b.session || '');
    if (!RESUME[b.assistant] || !/^[\w.-]{4,80}$/.test(session)) throw new NecoError('Ese asistente no permite seguir una sesión');
    await transcript(root, { assistant: b.assistant, session }); // solo las de este proyecto
    await requireAssistant(b.assistant);
    const last = sessionEvents(root, b.assistant, session).findLast?.((e) => e.issue);
    return terminal(ROOT_WS, { cwd: ready(ROOT_WS), title: `${ASSISTANTS[b.assistant].name} · sesión`, command: RESUME[b.assistant](session), env: last ? { NECO_ISSUE: last.issue } : {} }, b);
  });
  route('GET', '/api/activity/sessions', (_, __, q) => pastSessions(root, { days: Math.min(60, Number(q.get('days')) || 14) }));
  route('GET', '/api/avatars', () => avatars(root));
  route('PUT', '/api/avatars', (_, b) => saveAvatar(root, b.id, b.look));
  route('GET', '/api/activity/log', async (_, __, q) => {
    const days = Math.min(90, Number(q.get('days')) || 7);
    const who = q.get('by') || '';
    const res = who === 'human' ? { total: 0, items: [] } : readActivity(root, { days, assistant: q.get('assistant') || undefined, event: q.get('event') || undefined, q: q.get('q') || undefined, limit: 400 });
    // Los commits del periodo, de la IA o de personas, intercalados con lo que han hecho los asistentes.
    let commits = [];
    if (!q.get('event') || q.get('event') === 'commit') {
      const { codeAttribution } = await import('../attribution.js');
      const needle = (q.get('q') || '').toLowerCase();
      commits = (await codeAttribution(root, { days })).commits
        .filter((c) => (!who || (who === 'ai') === c.ai > 0) && (!q.get('assistant') || c.assistant === q.get('assistant')) && (!needle || `${c.subject} ${c.author} ${c.short}`.toLowerCase().includes(needle)))
        .map((c) => ({ at: new Date(c.date).toISOString(), by: c.ai > 0 ? 'ai' : 'human', event: 'commit', assistant: c.assistant, author: c.author, text: c.subject, target: `${c.repo === 'proyecto' ? '' : `${c.repo} · `}${c.short}`, added: c.added, removed: c.removed, ai: c.ai, source: c.source }));
    }
    const items = [...res.items.filter((e) => !who || e.by === who), ...commits].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 400);
    return { total: res.total + commits.length, items };
  });
  route('GET', '/api/activity/summary', (_, __, q) => activitySummary(root, { days: Math.min(365, Number(q.get('days')) || 30) }));
  route('GET', '/api/activity/code', async (_, __, q) => {
    const { codeAttribution } = await import('../attribution.js');
    return codeAttribution(root, { days: Math.min(3650, Number(q.get('days')) || 90), repo: q.get('repo') || undefined });
  });
  route('GET', '/api/activity/settings', async () => {
    const { detectTool } = await import('../machine.js');
    return { enabled: loadManifest(root, ROOT_WS).activity !== false, gitAi: await detectTool('gitai').catch(() => null) };
  });
  route('PUT', '/api/activity/settings', (_, b) => {
    updateRaw(root, ROOT_WS, (raw) => { if (b.enabled) delete raw.activity; else raw.activity = false; });
    return { ok: true, applied: applyConfig(ROOT_WS) };
  });

  route('GET', '/api/sessions', (_, __, q) => listSessions(root, { issue: q.get('issue') || undefined, limit: Number(q.get('limit')) || 50 }));
  route('POST', '/api/sessions/:sid/resume', ({ sid }, b) => {
    const s = getSession(root, sid);
    if (!s.resume) throw new NecoError(`${ASSISTANTS[s.assistant]?.name || s.assistant} no permite reanudar sesiones`);
    return terminal(s.workspace || ROOT_WS, { cwd: exists(s.cwd) ? s.cwd : ready(s.workspace || ROOT_WS), title: `${s.issue} · IA`, command: s.resume, env: { NECO_ISSUE: s.issue } }, b);
  });
  route('GET', '/api/usage', (_, __, q) => {
    const days = Number(q.get('days') || 0);
    const since = days ? new Date(Date.now() - days * 864e5).toISOString() : '';
    const sum = summarize(listSessions(root, { limit: 100000 }).filter((s) => !since || s.started >= since));
    return { ...sum, titles: ticketTitles(root, Object.keys(sum.byIssue)) };
  });
  // Ramas y PR de los tickets. Con ?refresh=1 consulta gh y pasa a «Hecho» los tickets fusionados.
  route('GET', '/api/workspaces/:ws/prs', ({ ws }, _, q) => (q.get('refresh') === '1' ? offload('sessions', 'syncTicketPrs', root, ws) : listRecords(root).map((r) => ({ issue: r.issue, title: r.title, branch: r.branch, prs: r.prs, updated: r.updated }))));
  route('POST', '/api/workspaces/:ws/prs/:key', ({ ws, key }, b) => offload('sessions', 'openTicketPr', root, ws, key, { draft: !!b.draft }));

  const reviewsDir = () => configDir(root, 'reviews');
  route('GET', '/api/reviews', () => listDir(reviewsDir()).filter((e) => e.name.endsWith('.md')).map((e) => ({ file: e.name, date: e.name.slice(0, 10), title: e.name.slice(11, -3).replace(/-[a-z0-9]+$/, '') })).sort((a, b) => b.file.localeCompare(a.file)));
  route('GET', '/api/reviews/:file', ({ file }) => ({ file, content: readText(safeJoin(reviewsDir(), file), '') }));
  route('POST', '/api/workspaces/:ws/review', async ({ ws }, b, _, res) => {
    const aid = b.assistant || defaultAssistant(loadManifest(root, ws));
    await requireAssistant(aid);
    ready(ws);
    return streamRun(res, async (onOutput) => {
      const r = await review(root, ws, { key: b.issue || undefined, staged: !!b.staged, base: b.base || undefined, assistant: aid, commentPr: !!b.commentPr, onOutput, plannerFn: (r0) => plannerProject(r0, 'Revisión IA') });
      return { ok: true, code: r.code, file: path.basename(r.file) };
    });
  });
  route('GET', '/api/evals', () => ({ items: evals.listEvals(root), examples: evals.exampleEvals() }));
  route('POST', '/api/evals', (_, b) => ({ path: rel(evals.newEval(root, b.name, { target: b.target, example: b.example || undefined })) }));
  route('GET', '/api/evals/:name', ({ name }) => ({ ...evals.compareEval(root, name), yaml: readText(safeJoin(configDir(root, 'evals'), `${name}.yaml`), '') }));
  route('PUT', '/api/evals/:name', ({ name }, b) => { try { YAML.parse(b.yaml); } catch (e) { throw new NecoError(`YAML inválido: ${e.message.split('\n')[0]}`); } writeText(safeJoin(configDir(root, 'evals'), `${name}.yaml`), b.yaml); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/evals/:name/run', async ({ ws, name }, b, _, res) => {
    await requireAssistant(b.assistant || defaultAssistant(loadManifest(root, ws)));
    ready(ws);
    return streamRun(res, async (onOutput) => { const r = await evals.runEval(root, ws, name, { assistant: b.assistant || undefined, onOutput }); return { ok: r.ok, code: r.ok ? 0 : 1, passed: r.passed, total: r.total }; });
  });

  /* ----- planner ----- */
  route('GET', '/api/planner', async () => ({ ...plannerSummary(root), tickets: hasPlanner(root) && isBuilt() ? await openTickets(root, 200) : [], types: hasPlanner(root) && isBuilt() ? await ticketTypes(root) : [] }));
  route('POST', '/api/planner/init', async (_, b) => {
    if (b.from) importPlanner(root, b.from); else await initPlanner(root, projectName());
    const m = loadManifest(root);
    // Con el MCP de Necodemicon (lo normal) los tickets ya llegan a la IA como herramientas planner_*.
    if (m.necodemicon_mcp === false && !m.mcps.some((x) => x.name === 'planner')) ops.addResource(root, ROOT_WS, 'mcps', 'planner');
    return { ok: true };
  });
  route('POST', '/api/planner/tickets', (_, b) => createTicket(root, b));
  // Los tickets que tratan de algo del proyecto (una página, una app, un servicio…).
  route('GET', '/api/refs/tickets', (_, __, q) => ticketsFor(root, q.get('ref') || ''));
  route('POST', '/api/refs/tickets', async (_, b) => ({ refs: await changeRefs(root, b.ticket, { add: b.add ? [b.add] : [], remove: b.remove ? [b.remove] : [] }) }));
  // Las personas del planner son las del proyecto. Quien aún no esté en el tablero se añade, para poder asignarle tickets.
  const people = async (list) => {
    const r = await offload('team', 'plannerMembers', root, list);
    if (r.some((m) => m.fresh)) await syncPlannerTeam(root).catch(() => {});
    return r;
  };
  // El planner se ve en la misma dirección que el dashboard (/p/<id>/planner-app): así también funciona desde otro
  // dispositivo, y sus enlaces al proyecto no dependen del nombre con el que se haya entrado.
  const PLANNER = `${base}/planner-app`;
  const startPlanner = async () => {
    const onWork = async (b) => (settings().launchMode === 'external' ? null : { ok: true, terminal: (await openWork(workspace, b)).id });
    plannerServer ||= servePlanner(root, { workspace, onWork, link: (view) => `${base}/${encodeURIComponent(workspace)}/${view}`, people }).catch((e) => { plannerServer = null; throw e; });
    return (await plannerServer).url;
  };
  route('POST', '/api/planner/open', async () => {
    if (!hasPlanner(root)) await initPlanner(root, projectName());
    await startPlanner();
    return { url: `${PLANNER}/` };
  });
  // El planner se abre en su propia pestaña: esta dirección fija lo arranca y redirige a él (con la página pedida, el
  // tema). Es un GET para que sirva un enlace normal; desde otra web no se acepta.
  route('GET', '/api/planner/go', async (_p, _b, q, res) => {
    const req = res.req, ws = q.get('ws') || workspace;
    const back = `${base}/${encodeURIComponent(ws)}`;
    if (req.headers['sec-fetch-site'] === 'cross-site') { json(res, 403, { error: 'El planner solo se abre desde el dashboard' }); return; }
    if (!hasPlanner(root)) { res.writeHead(302, { location: `${back}/planner` }); res.end(); return; }
    const page = /^\/[\w\-/.%]*$/.test(q.get('path') || '') ? q.get('path') : '/';
    const query = ['light', 'dark'].includes(q.get('theme')) ? `?theme=${q.get('theme')}` : '';
    await startPlanner();
    res.writeHead(302, { location: `${PLANNER}${page}${query}`, 'cache-control': 'no-store' });
    res.end();
  });

  /* ----- recursos ----- */
  route('POST', '/api/workspaces/:ws/resources/:kind/new', ({ ws, kind }, b) => { const r = ops.newResource(root, ws, kind, b.name, { description: b.description, body: b.body }); return { ok: true, name: r.name, file: rel(r.file) }; });
  route('POST', '/api/workspaces/:ws/resources/:kind/:name/customize', ({ ws, kind, name }) => ({ file: rel(ops.customizeResource(root, ws, kind, name)) }));
  route('GET', '/api/workspaces/:ws/resources/:kind/:name', ({ ws, kind, name }) => ops.resourceFile(root, ws, kind, name));
  route('PUT', '/api/workspaces/:ws/resources/:kind/:name', ({ ws, kind, name }, b) => { ops.saveResourceFile(root, ws, kind, name, b.text); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/resources/:kind/:name', ({ ws, kind, name }, b) => { ops.addResource(root, ws, kind, name, b.from); return { ok: true }; });
  route('DELETE', '/api/workspaces/:ws/resources/:kind/:name', ({ ws, kind, name }, _, q) => { if (q.get('files') === '1') ops.deleteResource(root, kind, name); else ops.removeResource(root, ws, kind, name); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/templates', ({ ws }, b) => ({ ref: ops.addTemplate(root, ws, b.ref) }));
  route('DELETE', '/api/workspaces/:ws/templates', ({ ws }, _, q) => { ops.removeTemplate(root, ws, q.get('ref')); return { ok: true }; });
  route('PUT', '/api/workspaces/:ws/hooks/:name', ({ ws, name }, b) => ops.saveHook(root, ws, name, b));
  route('PUT', '/api/workspaces/:ws/mcps/:name', ({ ws, name }, b) => ops.saveMcp(root, ws, name, b));
  route('POST', '/api/workspaces/:ws/mcps/verify', ({ ws }, b) => {
    const list = resolveResources(root, loadManifest(root, ws)).resources.mcps.filter((r) => !r.missing && (!b.name || r.name === b.name));
    return Promise.all(list.map(async (r) => ({ name: r.name, ...(await verifyMcp(r.data, { root })) })));
  });

  /* ----- marketplace ----- */
  route('GET', '/api/workspaces/:ws/marketplace', async ({ ws }, _, q) => {
    const m = loadManifest(root, ws);
    if (q.get('refresh') === '1') await offload('resources', 'catalog', root, m, { refresh: true });
    return { sources: allMarketplaces(m), items: catalog(root, m, { q: q.get('q') || '', kind: q.get('kind') || '' }) };
  });
  route('GET', '/api/workspaces/:ws/marketplace/item', ({ ws }, _, q) => previewItem(root, loadManifest(root, ws), { kind: q.get('kind'), name: q.get('name'), source: q.get('source') }));
  // Colecciones: de dónde salen los recursos, y las propias del proyecto.
  route('GET', '/api/workspaces/:ws/collections', ({ ws }) => col.collections(root, ws));
  route('POST', '/api/workspaces/:ws/collections', ({ ws }, b) => col.createCollection(root, ws, b));
  route('PUT', '/api/workspaces/:ws/collections', (_, b) => { col.editCollection(root, b); return { ok: true }; });
  route('DELETE', '/api/workspaces/:ws/collections', ({ ws }, _, q) => { col.deleteCollection(root, ws, q.get('ref')); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/collections/share', (_, b) => { col.shareCollection(root, b.ref); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/collections/items', (_, b) => { const r = col.addToCollection(root, b); return { kind: r.kind, name: r.name }; });
  route('PUT', '/api/workspaces/:ws/collections/items', (_, b) => { col.saveCollectionItem(root, b); return { ok: true }; });
  route('DELETE', '/api/workspaces/:ws/collections/items', (_, __, q) => { col.removeFromCollection(root, { ref: q.get('ref'), kind: q.get('kind'), name: q.get('name') }); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/marketplaces', async ({ ws }, b) => {
    const ref = String(b.ref || '').trim();
    if (!ref) throw new NecoError('Indica el origen: una carpeta, github:org/repo o una dirección de git');
    // Se comprueba antes de guardarlo: un origen que no existe dejaría avisos en cada pantalla.
    const dir = await offload('resources', 'marketplaceDir', root, ref);
    if (!exists(dir)) throw new NecoError(`No existe la carpeta ${dir}`);
    ops.addMarketplace(root, ws, ref);
    return { ok: true };
  });
  route('DELETE', '/api/workspaces/:ws/marketplaces', ({ ws }, _, q) => { ops.removeMarketplace(root, ws, q.get('ref')); return { ok: true }; });

  /* ----- repositorios ----- */
  route('GET', '/api/workspaces/:ws/repos', ({ ws }) => { const rt = rel(rtOf(ws)); return reposState(root, ws).map((r) => ({ ...r, path: r.mode === 'local' ? r.source : rel(repoHome(rtOf(ws), r.name)) })); });
  route('POST', '/api/workspaces/:ws/repos', ({ ws }, b) => ({ name: addRepo(root, ws, b) }));
  // Apps nuevas dentro del proyecto, con su propio git (vacías o desde una plantilla de app de los marketplaces).
  route('GET', '/api/apps', () => { const apps = listApps({ cwd: root }); return { apps: apps.map(({ name, description, source, stack, variables, after, notes }) => ({ name, description, source, stack, variables, after, notes })), warnings: apps.warnings || [] }; });
  route('POST', '/api/workspaces/:ws/apps', ({ ws }, b) => newApp(root, ws, b));
  route('POST', '/api/workspaces/:ws/repos/fetch', ({ ws }) => offload('repos', 'fetchRepos', root, ws));
  route('DELETE', '/api/workspaces/:ws/repos/:name', ({ ws, name }) => { removeRepo(root, ws, name); return { ok: true }; });
  route('GET', '/api/workspaces/:ws/repos/:name/changes', ({ ws, name }) => repoChanges(root, ws, name));

  /* ----- workspace: las apps con su README, CHANGELOG, documentación y TODO ----- */
  route('GET', '/api/workspaces/:ws/apps', ({ ws }) => Promise.all(wsp.appList(root, ws).map((a) => wsp.appSummary(root, a))));
  /* ----- scripts: los de cada app y los propios del proyecto (se lanzan en una terminal integrada) ----- */
  route('GET', '/api/workspaces/:ws/scripts', ({ ws }) => scripts.listScripts(root, ws));
  route('POST', '/api/scripts/custom', (_, b) => scripts.saveCustom(root, b));
  route('DELETE', '/api/scripts/custom/:name', ({ name }) => { scripts.removeCustom(root, name); return { ok: true }; });
  route('GET', '/api/workspaces/:ws/apps/:id/readme', ({ ws, id }) => {
    const a = wsp.getApp(root, ws, id), f = exists(a.dir) && wsp.readmeFile(a.dir);
    return f ? { name: path.basename(f), path: rel(f), content: readText(f, '') } : { name: null, path: null, content: '' };
  });
  route('GET', '/api/workspaces/:ws/apps/:id/changelog', ({ ws, id }) => {
    const a = wsp.getApp(root, ws, id), f = exists(a.dir) && wsp.changelogFile(a.dir);
    return f ? { name: path.basename(f), path: rel(f), ...wsp.parseChangelog(readText(f, '')) } : { name: null, path: null, versions: [], warnings: [] };
  });
  route('POST', '/api/workspaces/:ws/apps/:id/changelog', ({ ws, id }) => ({ path: wsp.createChangelog(root, ws, id) }));
  route('PUT', '/api/workspaces/:ws/apps/:id/docs', ({ ws, id }, b) => { wsp.linkDocs(root, ws, id, b.dir || null); return { ok: true }; });
  route('GET', '/api/workspaces/:ws/todos', ({ ws }, _, q) => offload('workspace', 'todos', root, ws, { app: q.get('app') || undefined }));
  // Abre un fichero del proyecto en el VS Code de escritorio, en su línea (code -g).
  /* ----- notebook ----- */
  route('GET', '/api/openapi', () => openapi.findSpecs(root));
  route('GET', '/api/openapi/list', () => openapi.listSpecs(root));
  route('POST', '/api/openapi/rename', (_, b) => openapi.renameSpec(root, b.path, b));
  route('POST', '/api/openapi/copy', (_, b) => openapi.copySpec(root, b.path, b));
  route('DELETE', '/api/openapi/spec', (_, __, q) => openapi.deleteSpec(root, q.get('path')));
  route('GET', '/api/openapi/spec', (_, __, q) => openapi.readSpec(root, q.get('path')));
  route('PUT', '/api/openapi/spec', (_, b) => openapi.saveSpec(root, b.path, b.text, { base: b.base }));
  route('POST', '/api/openapi/edit', (_, b) => openapi.editSpec(root, b.path, b.edits, { base: b.base }));
  route('POST', '/api/openapi/check', (_, b) => openapi.check(b.text, b.format));
  route('POST', '/api/openapi/new', (_, b) => openapi.newSpec(root, b));
  route('POST', '/api/openapi/try', (_, b) => openapi.tryRequest(root, b));
  // Las carpetas con su propio git (notebook, pocket, catálogo, memoria) y el repositorio con el que se sincronizan.
  route('GET', '/api/remotes', () => remotes.listRemotes(root));
  route('GET', '/api/remotes/:rid', ({ rid }) => remotes.getRemote(root, rid));
  route('PUT', '/api/remotes/:rid', ({ rid }, b) => remotes.setAuto(root, rid, b.auto));
  route('POST', '/api/remotes/:rid/connect', ({ rid }, b) => remotes.connect(root, rid, { url: b.url, create: b.create }));
  route('POST', '/api/remotes/:rid/sync', ({ rid }) => remotes.syncFolder(root, rid));
  route('DELETE', '/api/remotes/:rid', ({ rid }) => remotes.disconnect(root, rid));
  route('GET', '/api/notebook', () => { notebook.ensureNotebook(root); return notebook.tree(root, { mine: true }); });
  route('GET', '/api/notebook/page', (_, __, q) => notebook.getPage(root, q.get('id')));
  route('PUT', '/api/notebook/page', (_, b) => notebook.savePage(root, b.id, b));
  route('POST', '/api/notebook/pages', (_, b) => notebook.createPage(root, b));
  route('POST', '/api/notebook/rename', (_, b) => notebook.renamePage(root, b.id, b.title));
  route('POST', '/api/notebook/move', (_, b) => notebook.movePage(root, b.id, b.parent || ''));
  route('POST', '/api/notebook/duplicate', (_, b) => notebook.duplicatePage(root, b.id));
  route('DELETE', '/api/notebook/page', (_, __, q) => ({ removed: notebook.deletePage(root, q.get('id')) }));
  route('PUT', '/api/notebook/database', (_, b) => notebook.saveDatabase(root, b.id, b));
  route('POST', '/api/notebook/make-database', (_, b) => notebook.makeDatabase(root, b.id));
  route('GET', '/api/notebook/search', (_, __, q) => notebook.search(root, q.get('q'), { mine: true }));
  route('GET', '/api/notebook/graph', () => notebook.graph(root, { mine: true }));
  route('GET', '/api/notebook/history', (_, __, q) => notebook.history(root, q.get('id')));
  route('GET', '/api/notebook/version', (_, __, q) => ({ body: notebook.pageAt(root, q.get('id'), q.get('hash')) }));
  route('POST', '/api/notebook/restore', (_, b) => notebook.restore(root, b.id, b.hash));

  /* ----- pocket: sitios web guardados ----- */
  route('GET', '/api/pocket', () => pocket.listPocket(root, { mine: true }));
  route('POST', '/api/pocket/sites', (_, b) => pocket.saveSite(root, b));
  route('PUT', '/api/pocket/sites', (_, b) => pocket.saveSite(root, b, b.id));
  route('POST', '/api/pocket/trash', (_, b) => pocket.trashSite(root, b.id, !!b.back));
  route('POST', '/api/pocket/delete', (_, b) => { pocket.deleteSite(root, b.id); return { ok: true }; });
  route('POST', '/api/pocket/empty-trash', () => ({ removed: pocket.emptyTrash(root) }));
  route('GET', '/api/pocket/history', (_, __, q) => pocket.siteHistory(root, q.get('id')));
  route('POST', '/api/pocket/restore', (_, b) => pocket.restoreSite(root, b.id, b.hash));
  route('POST', '/api/pocket/visit', (_, b) => pocket.visitSite(root, b.id));
  route('POST', '/api/pocket/folders', (_, b) => ({ folder: pocket.createFolder(root, b.name) }));
  route('PUT', '/api/pocket/folders', (_, b) => ({ folder: pocket.renameFolder(root, b.from, b.to) }));
  route('DELETE', '/api/pocket/folders', (_, __, q) => ({ moved: pocket.removeFolder(root, q.get('name')) }));
  route('PUT', '/api/pocket/tags', (_, b) => ({ changed: pocket.renameTag(root, b.from, b.to || '') }));
  route('POST', '/api/pocket/import', (_, b) => pocket.importSites(root, b.text, { folder: b.folder }));
  route('GET', '/api/pocket/export', (_, __, q) => ({ text: pocket.exportSites(root, q.get('format') === 'json' ? 'json' : 'html') }));
  route('POST', '/api/pocket/meta', (_, b) => pocket.fetchMeta(b.url));

  /* ----- medios y diagramas ----- */
  // Medios reúne lo de todo el proyecto, también lo de las apps de cada workspace.
  const mediaApps = () => { const seen = new Map(); for (const ws of listWorkspaces(root)) for (const a of wsp.appList(root, ws)) { const dir = path.relative(root, a.dir).split(path.sep).join('/'); if (!a.project && dir && !dir.startsWith('..') && !path.isAbsolute(dir)) seen.set(dir, { name: a.name, dir }); } return [...seen.values()]; };
  route('GET', '/api/media', () => media.listMedia(root, { apps: mediaApps() }));
  route('GET', '/api/media/text', (_, __, q) => media.readText(root, q.get('path')));
  route('POST', '/api/media/move', (_, b) => media.moveMedia(root, b.path, b.folder));
  route('POST', '/api/media/open', (_, b) => { const f = media.mediaPath(root, b.path); if (!exists(f)) throw new NecoError(`No existe ${b.path}`); ops.openUrl(b.folder ? path.dirname(f) : f); return { ok: true }; });
  route('POST', '/api/media/image', (_, b) => media.saveDataUrl(root, b));
  route('POST', '/api/media/rename', (_, b) => media.renameMedia(root, b.path, b.name));
  route('DELETE', '/api/media', (_, __, q) => { media.removeMedia(root, q.get('path')); return { ok: true }; });
  route('POST', '/api/diagrams', (_, b) => media.newDiagram(root, b.name, b.folder));
  route('GET', '/api/diagrams/read', (_, __, q) => media.readDiagram(root, q.get('path')));
  route('PUT', '/api/diagrams', (_, b) => media.saveDiagram(root, b.path, b));
  route('POST', '/api/open-in-editor', (_, b) => {
    const f = safeJoin(root, String(b.path || ''));
    if (!exists(f)) throw new NecoError(`No existe ${b.path}`);
    const win = process.platform === 'win32', target = `${f}${b.line ? `:${Number(b.line)}` : ''}`;
    const child = spawn('code', ['-g', win ? `"${target}"` : target], { shell: win, detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {}); child.unref();
    return { ok: true };
  });

  /* ----- git ----- */
  route('GET', '/api/workspaces/:ws/git', ({ ws }) => gitops.gitRepos(root, ws).map(({ id: rid, name, dir }) => ({ id: rid, name, path: rel(dir) })));
  route('GET', '/api/workspaces/:ws/git-all', ({ ws }) => gitops.overview(root, ws));
  // El planner y el Notebook juntan los commits unos segundos: se hacen antes de cambiar de branch o de hacer push.
  const settle = (id) => (id === '~planner' ? flushPlanner(root) : id === '~notebook' ? notebook.flush(root) : null);
  const gdir = (ws, repo) => gitops.repoPath(root, ws, repo);
  route('GET', '/api/workspaces/:ws/git/:repo/status', ({ ws, repo }) => gitops.status(gdir(ws, repo)));
  route('GET', '/api/workspaces/:ws/git/:repo/log', ({ ws, repo }, _, q) => gitops.log(gdir(ws, repo), { ref: q.get('ref') || 'HEAD', limit: q.get('limit') || 150, all: q.get('all') === '1' }));
  route('GET', '/api/workspaces/:ws/git/:repo/branches', ({ ws, repo }) => gitops.branches(gdir(ws, repo)));
  route('GET', '/api/workspaces/:ws/git/:repo/diff', ({ ws, repo }, _, q) => ({ diff: gitops.diff(gdir(ws, repo), { file: q.get('file') || undefined, staged: q.get('staged') === '1', commit: q.get('commit') || undefined }) }));
  route('POST', '/api/workspaces/:ws/git/:repo/:action', async ({ ws, repo, action }, b) => { await settle(repo); return offload('gitops', 'act', gdir(ws, repo), action, b); });
  route('POST', '/api/git/init', () => { const r = gitops.act(root, 'init'); ensureGitignore(root, loadManifest(root)); return r; });

  /* ----- memoria y decisiones ----- */
  route('GET', '/api/memory/systems', () => listSystems());
  route('POST', '/api/workspaces/:ws/memory', ({ ws }, b) => { const st = addMemory(root, ws, { system: b.system, options: b.options }); return { name: st.name, path: st.path }; });
  route('DELETE', '/api/workspaces/:ws/memory/:name', ({ ws, name }) => { removeMemory(root, ws, name); return { ok: true }; });
  const mem = (ws, name) => { const st = findStore(root, loadManifest(root, ws), name); const sys = getSystem(st.system); sys.init(st); return { st, sys }; };
  route('GET', '/api/workspaces/:ws/memory/:name', ({ ws, name }) => {
    const { st, sys } = mem(ws, name);
    const index = st.system === 'karpathy' ? ['index.md', 'log.md', 'SCHEMA.md'] : [];
    const engine = sys.engine ? { ...describeEngine(sys.engine), ...engineStatus(sys.engine, { root, options: st.options }) } : null;
    return { name: st.name, system: sys.id, systemName: sys.name, entry: sys.entry || null, engine, graph: !!sys.graph, mcp: sys.mcps ? sys.mcps(st).map(({ name, url, command, args }) => ({ name, url, command: command && [command, ...(args || [])].join(' ') })) : [], path: st.path, status: sys.status(st), files: [...index, ...sys.pages(st)], raw: sys.raw(st), titles: { ...Object.fromEntries([...index, ...sys.pages(st)].map((f) => [f, pageTitle(f, readText(path.join(st.dir, f), ''))])), ...(sys.titles ? sys.titles(st) : {}) }, history: memGit.log(st.dir, 100), versioned: memGit.hasRepo(st.dir), pendingCommit: memGit.pendingChanges(st.dir), fixed: st.system === 'karpathy' ? [...index, 'wiki/overview.md'] : { notes: ['MEMORY.md'], facts: ['MEMORY.md'], journal: ['NOW.md'], lessons: ['LESSONS.md'], graph: ['GRAFO.md'] }[st.system] || ['INDEX.md'] };
  });
  route('GET', '/api/workspaces/:ws/memory/:name/file', ({ ws, name }, _, q) => ({ path: q.get('path'), content: readText(safeJoin(mem(ws, name).st.dir, q.get('path')), '') }));
  route('PUT', '/api/workspaces/:ws/memory/:name/file', ({ ws, name }, b, q) => {
    const { st } = mem(ws, name), file = q.get('path') || '';
    if (/^raw\//.test(file) && exists(path.join(st.dir, file))) throw new NecoError('Las fuentes de raw/ son inmutables');
    if (!file.endsWith('.md')) throw new NecoError('Solo se pueden editar ficheros .md');
    if (st.system === 'graph' && file === 'GRAFO.md') throw new NecoError('GRAFO.md se genera desde graph.jsonl: añade una observación o pídeselo a la IA');
    writeText(safeJoin(st.dir, file), b.content ?? '');
    commitMemory(st, `Edita ${file}`);
    return { ok: true };
  });
  route('DELETE', '/api/workspaces/:ws/memory/:name/file', ({ ws, name }, _, q) => {
    const { st } = mem(ws, name), file = q.get('path') || '';
    if (!memGit.hasRepo(st.dir)) throw new NecoError('Esta memoria no tiene historial: bórrala desde su carpeta');
    if (/^raw\//.test(file) || !file.endsWith('.md')) throw new NecoError('Solo se pueden eliminar páginas');
    commitMemory(st, 'Actualiza la memoria');
    fs.rmSync(safeJoin(st.dir, file));
    commitMemory(st, `Elimina ${file}`);
    return { ok: true };
  });
  route('GET', '/api/workspaces/:ws/memory/:name/changes', ({ ws, name }, _, q) => ({ diff: memGit.changes(mem(ws, name).st.dir, q.get('commit') || undefined) }));
  route('POST', '/api/workspaces/:ws/memory/:name/restore', ({ ws, name }, b) => { if (!memGit.restore(mem(ws, name).st.dir, String(b.commit || ''))) throw new NecoError('No se ha podido volver a esa versión'); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/memory/:name/source', async ({ ws, name }, b) => {
    const { st, sys } = mem(ws, name);
    // Cada sistema toma los campos de su formulario (entry.fields); los demás se ignoran.
    const p = await sys.addSource(st, { ...b, supersedes: b.supersedes || undefined });
    commitMemory(st, `${{ decisions: 'Decisión', facts: 'Hecho', journal: 'Diario', lessons: 'Lección', graph: 'Grafo' }[st.system] || 'Nota'}: ${b.title || p}`);
    return { path: p };
  });
  // Vista de grafo (estilo Obsidian) de las memorias que la tienen.
  route('GET', '/api/workspaces/:ws/memory/:name/graph', ({ ws, name }) => {
    const { st, sys } = mem(ws, name);
    if (!sys.graph) throw new NecoError(`La memoria ${sys.name} no tiene vista de grafo`);
    return sys.graph(st);
  });
  // Motor de la memoria (Hindsight, Engram, Beads): arrancar, parar, recrear, instalar o preparar el proyecto.
  route('POST', '/api/workspaces/:ws/memory/:name/engine/:action', ({ ws, name, action }, _b, _q, res) => {
    const { st, sys } = mem(ws, name);
    if (!sys.engine) throw new NecoError('Esta memoria no tiene un motor que gestionar');
    return streamRun(res, (onLine) => engineAction(sys.engine, action, { root, options: st.options }, onLine));
  });
  route('POST', '/api/workspaces/:ws/memory/:name/commit', ({ ws, name }, b) => { const { st } = mem(ws, name); if (!memGit.hasRepo(st.dir) && !memGit.initRepo(st.dir)) throw new NecoError('No se pudo crear el historial de la memoria (¿está git instalado?)'); return { saved: commitMemory(st, b.message || 'Actualiza la memoria') }; });
  route('GET', '/api/workspaces/:ws/memory/:name/lint', ({ ws, name }) => { const { st, sys } = mem(ws, name); return sys.lint(st); });
  route('GET', '/api/workspaces/:ws/memory/:name/search', ({ ws, name }, _, q) => { const { st, sys } = mem(ws, name); return sys.search(st, q.get('q') || ''); });
  route('GET', '/api/workspaces/:ws/decisions', ({ ws }) => listDecisions(root, ws));
  route('GET', '/api/workspaces/:ws/decisions/file', ({ ws }, _, q) => ({ path: q.get('path'), content: readText(safeJoin(decisionStore(root, ws).dir, q.get('path')), '') }));
  route('PUT', '/api/workspaces/:ws/decisions/file', ({ ws }, b, q) => {
    const st = decisionStore(root, ws), file = q.get('path') || '', f = safeJoin(st.dir, file);
    if (!/(^|\/)\d{4}-[^/]*\.md$/.test(file) || !exists(f)) throw new NecoError(`No existe la decisión ${file}`);
    writeText(f, b.content ?? '');
    getSystem('decisions').init(st); // rehace el índice
    if (!st.own) commitMemory(st, `Edita ${file}`);
    return { ok: true };
  });
  route('POST', '/api/workspaces/:ws/decisions', ({ ws }, b) => {
    if (!String(b.title || '').trim()) throw new NecoError('La decisión necesita un título');
    return addDecision(root, ws, { title: b.title.trim(), text: b.text, context: b.context, consequences: b.consequences, supersedes: b.supersedes || undefined });
  });

  /* ----- documentación ----- */
  // `set`: el conjunto de documentación (ver docSets); sin él, la de docs/.
  const docFile = (p, set) => { if (!/\.mdx?$/.test(p || '')) throw new NecoError('Las páginas son ficheros .md'); return safeJoin(docSetDir(root, set), p); };
  route('GET', '/api/docs', () => {
    const info = docsInfo(root), web = docsWeb.list();
    const sets = docSets(root).map((s) => { const pages = s.main ? info.pages : s.pages; return { ...s, pages, ...describeSet(path.join(root, s.dir), pages), web: web[s.id] || { state: 'stopped' } }; });
    return { ...info, sets };
  });
  // Las webs en marcha; con `set`, una y su registro entero.
  route('GET', '/api/docs/web', (_, __, q) => (q.has('set') ? docsWeb.info(q.get('set'), 400) : docsWeb.list()));
  route('POST', '/api/docs/init', () => ({ path: rel(initDocs(root, projectName())) }));
  route('POST', '/api/docs/move', () => { docsWeb.stop(''); return { path: rel(moveDocs(root, projectName())) }; });
  route('GET', '/api/docs/file', (_, __, q) => ({ path: q.get('path'), content: readText(docFile(q.get('path'), q.get('set')), '') }));
  route('PUT', '/api/docs/file', (_, b, q) => { const f = docFile(q.get('path'), q.get('set')); if (b.create && exists(f)) throw new NecoError(`Ya existe ${q.get('path')}`); writeText(f, b.content ?? ''); return { ok: true }; });
  route('DELETE', '/api/docs/file', (_, __, q) => {
    const from = docFile(q.get('path'), q.get('set'));
    const to = path.join(root, DIR, 'cache', 'papelera', `${Date.now()}-${path.basename(from)}`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
    return { ok: true };
  });
  route('POST', '/api/docs/start', (_, b) => docsWeb.start(b.set || ''));
  route('POST', '/api/docs/stop', (_, b) => { docsWeb.stop(b.set || ''); return docsWeb.info(b.set || ''); });
  route('POST', '/api/docs/build', (_, b, __, res) => streamRun(res, async (onOutput) => ({ ok: true, path: await buildDocs(root, (l) => onOutput('stdout', l), b.set || '') }), { title: 'Generar la web de la documentación', icon: 'docs' }));

  /* ----- componentes ----- */
  route('GET', '/api/workspaces/:ws/components', ({ ws }) => listComponents(root, ws).map(({ dir, ...c }) => c));
  route('GET', '/api/workspaces/:ws/components/:name/file', ({ ws, name }, _, q) => ({ path: q.get('path'), content: readText(safeJoin(getComponent(root, ws, name).dir, q.get('path')), '') }));
  route('POST', '/api/workspaces/:ws/components/:name/test', ({ ws, name }, _, __, res) => {
    const c = getComponent(root, ws, name);
    return streamRun(res, async (onOutput) => { const r = await testComponent(c, { onOutput }); return r.skipped ? { ok: false, code: 'sin test' } : r; });
  });

  /* ----- catálogo: las piezas del proyecto, sus versiones y dónde se usan ----- */
  route('GET', '/api/workspaces/:ws/catalog', ({ ws }) => pieces.overview(root, ws));
  route('GET', '/api/workspaces/:ws/catalog/piece', ({ ws }, _, q) => pieces.detail(root, ws, q.get('id')));
  route('POST', '/api/workspaces/:ws/catalog/piece', (_, b) => pieces.create(root, b));
  route('DELETE', '/api/workspaces/:ws/catalog/piece', (_, __, q) => { pieces.removePiece(root, q.get('id')); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/catalog/adopt', ({ ws }, b) => pieces.adopt(root, ws, b.id));
  route('POST', '/api/workspaces/:ws/catalog/harvest', (_, b) => pieces.harvest(root, b));
  route('GET', '/api/workspaces/:ws/catalog/card', (_, __, q) => pieces.readCard(root, q.get('id')));
  route('PUT', '/api/workspaces/:ws/catalog/card', (_, b) => { pieces.saveCard(root, b.id, b.text); return { ok: true }; });
  route('PUT', '/api/workspaces/:ws/catalog/file', (_, b) => { pieces.saveFile(root, b.id, b.path, b.text); return { ok: true }; });
  route('POST', '/api/workspaces/:ws/catalog/release', (_, b) => pieces.release(root, b.id, { level: b.level, notes: b.notes }));
  route('GET', '/api/workspaces/:ws/catalog/places', ({ ws }) => pieces.places(root, ws));
  route('POST', '/api/workspaces/:ws/catalog/use', ({ ws }, b) => { const { target, ...r } = pieces.use(root, ws, b.name, b.dest && b.dest !== '.' ? safeJoin(root, b.dest) : root, { force: !!b.force }); return r; });
  route('GET', '/api/workspaces/:ws/catalog/uses/:id/update', ({ ws, id: uid }, _, q) => pieces.previewUpdate(root, ws, uid, { replace: q.get('replace') === '1' }));
  route('POST', '/api/workspaces/:ws/catalog/uses/:id/update', ({ ws, id: uid }, b) => pieces.updateUse(root, ws, uid, { replace: !!b.replace, conflicts: !!b.conflicts }));
  route('DELETE', '/api/workspaces/:ws/catalog/uses/:id', ({ id: uid }) => { pieces.forgetUse(root, uid); return { ok: true }; });
  // Un documento desde su plantilla: en un .md del proyecto o en una página del notebook.
  route('POST', '/api/workspaces/:ws/catalog/document', (_, b) => {
    const r = pieces.fillDocument(root, b.name, { title: b.title, vars: b.vars, dest: b.dest || undefined, write: b.to !== 'notebook' && !b.preview });
    if (b.to !== 'notebook' || b.preview) return r;
    const page = notebook.createPage(root, { title: r.title, body: r.text.replace(/^# .*\n+/, '') });
    notebook.flush(root);
    return { ...r, page: page.id };
  });

  /* ----- herramientas ----- */
  route('GET', '/api/workspaces/:ws/tools', async ({ ws }) => {
    const list = tools.resolveTools(root, ws);
    const states = await Promise.all(list.map((t) => tools.fullState(t)));
    return list.map((t, i) => ({ name: t.name, description: t.description, scope: t.scope, actions: t.actions, goals: t.goals, ...states[i] }));
  });
  route('GET', '/api/workspaces/:ws/tools/:name', ({ ws, name }) => tools.info(tools.getTool(root, ws, name)));
  route('POST', '/api/workspaces/:ws/tools/:name/health', ({ ws, name }) => tools.health(tools.getTool(root, ws, name)));
  route('PUT', '/api/workspaces/:ws/tools/:name/config', ({ ws, name }, b) => {
    let found = false;
    updateRaw(root, ws, (m) => {
      const list = toList(m.tools).map(entry);
      const i = list.findIndex((x) => x.name === name);
      if (i >= 0) { list[i] = { name, ...(list[i].from ? { from: list[i].from } : {}), ...(b.config || {}) }; found = true; }
      m.tools = list;
    });
    if (!found) throw new NecoError(`"${name}" viene de una plantilla o del root: añádela a este workspace para configurarla`);
    return { ok: true };
  });
  route('POST', '/api/workspaces/:ws/tools/:name/action', ({ ws, name }, b, _, res) => { const t = tools.getTool(root, ws, name); return streamRun(res, (onOutput) => tools.runAction(t, b.action, { onOutput })); });
  route('POST', '/api/workspaces/:ws/tools/:name/goals/:goal', ({ ws, name, goal }, b, _, res) => { const t = tools.getTool(root, ws, name); return streamRun(res, async (onOutput) => { const { output, ...r } = await tools.runGoal(t, goal, b.inputs || {}, { onOutput }); return r; }); });

  /* ----- terminales ----- */
  route('GET', '/api/terminals', () => terms.list(id));
  route('POST', '/api/terminals', (_, b) => {
    const ws = b.workspace || workspace, rt = rtOf(ws);
    // `dir`: una carpeta del proyecto (la de un repositorio, por ejemplo).
    if (b.dir) { const d = safeJoin(root, b.dir); if (!exists(d)) throw new NecoError(`No existe ${b.dir}`); return terminal(ws, { cwd: d, title: b.title || path.basename(d), command: b.command || undefined }, b); }
    const atRoot = b.cwd !== 'runtime' || !exists(rt);
    return terminal(ws, { cwd: atRoot ? root : rt, title: b.title || (atRoot ? projectName() : `runtime · ${ws}`), command: b.command || undefined }, b);
  });
  route('POST', '/api/terminals/:tid/say', ({ tid }, b) => { if (terms.get(tid).project !== id) throw new NecoError('Esa terminal es de otro proyecto'); return terms.say(tid, b.text); });
  route('PUT', '/api/terminals/:tid', ({ tid }, b) => terms.rename(tid, b.title));
  route('DELETE', '/api/terminals/:tid', ({ tid }) => { terms.kill(tid); return { ok: true }; });

  /* ----- VS Code web ----- */
  route('GET', '/api/code', () => code.info());
  route('POST', '/api/code/start', () => code.start());
  route('POST', '/api/code/stop', () => { code.stop(); return code.info(); });

  /* ----- secretos (nunca se devuelven valores) ----- */
  const secretNames = () => secrets.warmNames(root, () => offload('secrets', 'listSecrets', root));
  route('GET', '/api/secrets', async () => {
    await secretNames();
    const dirs = [...new Set(listWorkspaces(root).flatMap((ws) => { try { return gitops.gitRepos(root, ws).map((r) => r.dir); } catch { return []; } }))];
    const list = secrets.listSecrets(root);
    const hooks = await Promise.all(dirs.map((d) => secrets.hasGitHook(d)));
    return { items: list, missing: missingSecrets(root), unprotected: dirs.filter((_, i) => hooks[i] === false).map(rel) };
  });
  // Dónde se guardan los del proyecto: Necodemicon, SOPS + age, pass, Infisical u OpenBao.
  route('GET', '/api/secret-store', async () => ({
    status: await offload('secrets', 'backendStatus', root),
    backends: Object.entries(secrets.BACKENDS).map(([id, b]) => ({ id, name: b.name, about: b.about, tools: b.tools, fields: b.fields })),
  }));
  route('PUT', '/api/secret-store', (_, b) => { const { migrate, ...cfg } = b; return offload('secrets', 'switchBackend', root, cfg, { migrate: !!migrate }); });
  route('POST', '/api/secret-store/key', async () => ({ publicKey: await offload('secrets', 'ensureAgeKey') }));
  route('POST', '/api/secret-store/people', (_, b) => offload('secrets', 'sopsRecipients', root, { add: b.add, remove: b.remove }));
  route('PUT', '/api/secrets/:name', ({ name }, b) => secrets.setSecret(root, name, b.value, { global: !!b.global, description: b.description }));
  route('DELETE', '/api/secrets/:name', ({ name }, _, q) => { secrets.removeSecret(root, name, { global: q.get('global') === '1' }); return { ok: true }; });
  route('POST', '/api/secrets/scan', () => secrets.scan(root, root, { staged: true }));
  route('POST', '/api/secrets/protect', () => {
    const dirs = [...new Set(listWorkspaces(root).flatMap((ws) => gitops.gitRepos(root, ws).map((r) => r.dir)))];
    if (!dirs.length) throw new NecoError('El proyecto no tiene ningún repositorio git que proteger');
    return { protected: dirs.map((d) => ({ dir: rel(d), changed: secrets.installGitHook(d).changed })) };
  });

  /* ----- servicios ----- */
  // Del catálogo (id = su nombre), propios (own:<nombre>, en service/) y de las apps (app:<carpeta>).
  serviceRoutes(route, '/api', root, { before: secretNames, terminal: (o, b) => terminal(ROOT_WS, { cwd: root, ...o }, b) });
  route('POST', '/api/services/own', (_, b) => services.createOwn(root, b));
  route('GET', '/api/services/file', (_, __, q) => services.readFile(root, q.get('path')));
  route('PUT', '/api/services/file', (_, b) => services.saveFile(root, b.path, b.text, { base: b.base }));
  route('POST', '/api/services/validate', (_, b) => services.validateCompose(root, b.path));
  // Los programas que necesita el proyecto (Node, FFmpeg…): se instalan en cada equipo y aquí se apunta cuáles son.
  route('GET', '/api/programs', () => ({ programs: requiredPrograms(root) }));
  route('PUT', '/api/programs', (_, b) => ({ programs: setRequiredProgram(root, b.id, b.on !== false) }));

  // Node, Java, Python…: qué versión pide cada carpeta y si está aquí. Se instalan en el ordenador, no en el proyecto.
  route('GET', '/api/runtimes', (_, __, q) => runtimes.projectRuntimes(root, { refresh: q.get('refresh') === '1' }));
  route('POST', '/api/runtimes/use', (_, b, __, res) => streamRun(res, async (onOutput) => { if (b.version && b.install) await runtimes.installRuntime(b.id, b.version, onOutput); runtimes.setProjectRuntime(root, b.folder, b.id, b.version || null); onOutput('info', b.version ? `${b.folder || 'El proyecto'} usa ${b.id} ${b.version}` : `${b.folder || 'El proyecto'} ya no fija ${b.id}`); return { ok: true }; }, { title: `${b.id} ${b.version || ''}`.trim(), icon: 'pin', lane: 'mise' }));
  route('POST', '/api/runtimes/missing', (_, __, ___, res) => streamRun(res, (onOutput) => runtimes.installMissingRuntimes(root, onOutput), { title: 'Instalar las versiones que faltan', icon: 'download', lane: 'mise' }));

  /* ----- sincronización de la configuración ----- */
  const syncState = async (doFetch) => ({ ...(await offload('sync', 'status', root, { doFetch })), branchBackup: sync.branchBackup(root) });
  route('GET', '/api/sync', (_, __, q) => syncState(q.get('fetch') === '1'));
  /* ----- recrear el proyecto en otro ordenador, y completar aquí lo que falte ----- */
  route('GET', '/api/blueprint', () => offload('recreate', 'blueprint', root));
  route('GET', '/api/missing', () => missing(root));
  route('POST', '/api/missing', (_, b, __, res) => streamRun(res, (onOutput) => installMissing(root, b.only, onOutput), { title: 'Instalar lo que falta', icon: 'download', lane: 'install' }));
  route('POST', '/api/recreate', (_, __, ___, res) => streamRun(res, async (onOutput) => ({ ok: true, ...(await recreate({ dir: root }, { onLog: onOutput })) }), { title: 'Completar el proyecto', icon: 'wand' }));
  route('POST', '/api/sync/setup', async (_, b) => offload('sync', 'setup', root, { mode: b.mode, branch: b.branch, remote: b.create ? await remotes.createRepo(root, b.create, `Manifiesto de ${projectName()}: con él se recrea el proyecto`) : b.remote }));
  route('POST', '/api/sync/pull', () => offload('sync', 'pull', root));
  route('POST', '/api/sync/publish', (_, b) => offload('sync', 'publish', root, b));
  route('POST', '/api/sync/resolve', (_, b) => offload('sync', 'resolve', root, b));
  route('POST', '/api/sync/update-saved-branches', () => ({ changed: sync.updateSavedBranches(root) }));
  route('GET', '/api/sync/diff', () => ({ diff: sync.diff(root) }));
  route('GET', '/api/sync/file', (_, __, q) => ({ path: q.get('path'), content: sync.readConfigFile(root, q.get('path')) }));
  route('PUT', '/api/sync/file', (_, b, q) => { sync.writeConfigFile(root, q.get('path'), b.content ?? ''); return { ok: true }; });

  /* ----- lo que no es JSON ----- */

  /** Vista previa de un componente en un iframe de origen opaco. */
  function preview(req, res, [ws, name, file], source) {
    try {
      // Con `source`, uno de un marketplace que todavía no se ha añadido.
      const c = source ? marketComponent(root, ws, source, name) : getComponent(root, ws, name), self = `http://${req.headers.host}`;
      const story = /^__(\d+)\.html$/.exec(file), page = story && storyPage(c, Number(story[1]));
      const f = page ? null : safeJoin(c.dir, file);
      if (!page && !exists(f)) { res.writeHead(404); res.end(); return; }
      // Origen opaco: los módulos se piden con Origin: null.
      const headers = { 'access-control-allow-origin': '*', 'content-security-policy': `default-src 'none'; script-src ${self} 'unsafe-inline'; style-src ${self} 'unsafe-inline'; img-src ${self} data:; font-src ${self}; sandbox allow-scripts` };
      if (page) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...headers }); res.end(page); } else sendFile(res, f, headers);
    } catch (e) { json(res, 404, { error: e.message }); }
  }

  /** Imágenes que usan los README de las apps. */
  function appAsset(res, ws, id, file) {
    try {
      const f = safeJoin(wsp.getApp(root, ws, id).dir, file);
      if (!exists(f) || !/^image\//.test(MIME[path.extname(f).toLowerCase()] || '')) { res.writeHead(404); res.end(); return; }
      sendFile(res, f, { 'content-security-policy': "default-src 'none'; sandbox" });
    } catch { res.writeHead(404); res.end(); }
  }

  /** Imágenes que usan las páginas de la documentación. */
  function docsAsset(res, file, set) {
    try {
      const f = safeJoin(docSetDir(root, set), file);
      if (!exists(f) || !/^image\//.test(MIME[path.extname(f).toLowerCase()] || '')) { res.writeHead(404); res.end(); return; }
      sendFile(res, f, { 'content-security-policy': "default-src 'none'; sandbox" });
    } catch { res.writeHead(404); res.end(); }
  }

  return {
    id, root, base,
    async request(req, res, pathname, query) {
      const parts = (re) => re.exec(pathname)?.slice(1).map(decodeURIComponent);
      if (req.method === 'GET') {
        const pv = parts(/^\/api\/workspaces\/([^/]+)\/components\/([^/]+)\/preview\/(.+)$/);
        if (pv) return preview(req, res, pv);
        const mk = parts(/^\/api\/workspaces\/([^/]+)\/marketplace\/preview\/([^/]+)\/([^/]+)\/(.+)$/);
        if (mk) return preview(req, res, [mk[0], mk[2], mk[3]], mk[1]);
        const img = parts(/^\/api\/docs\/asset\/(.+)$/);
        if (img) return docsAsset(res, img[0], query.get('set'));
        const appImg = parts(/^\/api\/workspaces\/([^/]+)\/apps\/([^/]+)\/asset\/(.+)$/);
        if (appImg) return appAsset(res, ...appImg);
        if (pathname === '/api/notebook/file') {
          let f;
          try { f = notebook.attachmentPath(root, query.get('path')); } catch { res.writeHead(404); res.end(); return undefined; }
          return sendFile(res, f, { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
        }
        if (pathname === '/api/pocket/image') {
          const f = await pocket.siteImage(root, query.get('id'), query.get('kind') === 'icon' ? 'icon' : 'image').catch(() => null);
          if (!f) { res.writeHead(404, { 'cache-control': 'max-age=3600' }); res.end(); return undefined; }
          return sendFile(res, f, { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'max-age=86400' });
        }
        if (pathname === '/api/media/file') {
          // Los SVG se sirven con sandbox: abiertos solos no pueden ejecutar nada.
          let f;
          try { f = media.mediaPath(root, query.get('path')); } catch { f = null; }
          if (!f || !exists(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return undefined; }
          // Un PDF lo pinta el visor del navegador, que no funciona dentro de un sandbox (y no ejecuta nada de esta página).
          const csp = /\.pdf$/i.test(f) ? "default-src 'none'; object-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'" : "default-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src 'self'; sandbox";
          return sendFile(res, f, { 'content-security-policy': csp, 'cache-control': 'no-cache' });
        }
        const wsImage = /^\/api\/workspaces\/([^/]+)\/image$/.exec(pathname);
        if (pathname === '/api/profile/avatar' || wsImage) {
          const f = wsImage ? workspaceImage(root, decodeURIComponent(wsImage[1])) : profile.avatarFile(root);
          if (!f) { res.writeHead(404); res.end(); return undefined; }
          return sendFile(res, f, { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'no-cache' });
        }
      }
      // Las subidas llegan tal cual (no en JSON) para que quepan vídeos.
      if (req.method === 'PUT' && pathname === '/api/notebook/upload') {
        try { json(res, 200, await notebook.upload(root, req, query.get('name'), query.get('page') || '')); }
        catch (e) { json(res, e instanceof NecoError ? 400 : 500, { error: e.message }); }
        return undefined;
      }
      if (req.method === 'PUT' && pathname === '/api/media/upload') {
        try { json(res, 200, await media.upload(root, req, { folder: query.get('folder') || '', name: query.get('name'), path: query.get('path') })); }
        catch (e) { json(res, e instanceof NecoError ? 400 : 500, { error: e.message }); }
        return undefined;
      }
      if (!(await handle(req, res, pathname, query, { quiet }))) json(res, 404, { error: 'No encontrado' });
      // Las carpetas conectadas a un repositorio se sincronizan solas: al abrir su página y un rato después de cambiarlas.
      const own = /^\/api\/(?:workspaces\/[^/]+\/)?(notebook|pocket|catalog)(\/|$)/.exec(pathname);
      if (own && (req.method !== 'GET' || !own[2])) remotes.nudge(root, own[1], { wrote: req.method !== 'GET' });
      return undefined;
    },
    /** Todo lo que cuelga de /p/<id>/planner-app lo contesta el planner, que arranca solo si hace falta. */
    async proxyPlanner(req, res) {
      if (!hasPlanner(root)) { res.writeHead(302, { location: `${base}/${workspace}/planner` }); res.end(); return; }
      const path = req.url.slice(PLANNER.length) || '/', api = path.startsWith('/api/');
      const fail = (e) => { if (!res.headersSent) json(res, 502, { error: `El planner no responde: ${e.message}` }); else res.end(); };
      const target = await startPlanner().catch(fail);
      if (!target) return;
      const { port, host } = new URL(target), { origin, referer, cookie, ...headers } = req.headers;
      const up = http.request({ host: '127.0.0.1', port, path, method: req.method, headers: { ...headers, host, 'x-neco-base': PLANNER } }, (r) => {
        // Los adjuntos se sirven en la misma dirección que el dashboard: abiertos como página, no pueden ejecutar nada.
        res.writeHead(r.statusCode, { ...r.headers, 'x-content-type-options': 'nosniff', ...(api && { 'content-security-policy': "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox" }) });
        r.pipe(res);
      });
      up.on('error', fail);
      res.on('close', () => up.destroy());
      req.pipe(up);
    },
    /** Todo lo que cuelga de /p/<id>/code lo contesta VS Code. */
    proxyCode(req, res) {
      if (code.state !== 'running') { res.writeHead(302, { location: `${base}/${workspace}/code` }); res.end(); return; }
      // Los textos traducidos los da el dashboard (ver webTranslations) y la página se cambia para pedírselos a él.
      const nls = /\/__neco\/nls\/([0-9a-f]{40})\/([\w-]+)\.js(?:\?|$)/.exec(req.url);
      if (nls) { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' }); res.end(webTranslations(nls[1], nls[2])); return; }
      const page = req.method === 'GET' && /text\/html/.test(req.headers.accept || '');
      const headers = { ...req.headers };
      if (page) delete headers['accept-encoding'];
      const up = http.request({ host: '127.0.0.1', port: code.port, method: req.method, path: req.url, headers }, (r) => {
        if (!page || !/text\/html/.test(r.headers['content-type'] || '') || r.headers['content-encoding']) { res.writeHead(r.statusCode, r.headers); r.pipe(res); return; }
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => {
          const body = localizeWorkbench(Buffer.concat(chunks).toString('utf8'), `${base}/code`);
          const { 'transfer-encoding': _, ...rest } = r.headers;
          res.writeHead(r.statusCode, { ...rest, 'content-length': Buffer.byteLength(body) });
          res.end(body);
        });
      });
      up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end('VS Code no responde'); });
      req.pipe(up);
    },
    upgradeCode(req, socket, head) {
      if (code.state !== 'running') { socket.destroy(); return; }
      const up = net.connect(code.port, '127.0.0.1', () => {
        up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
        if (head?.length) up.write(head);
        up.pipe(socket); socket.pipe(up);
      });
      up.on('error', () => socket.destroy());
      socket.on('error', () => up.destroy());
    },
    close() {
      code.stop(); ocweb.stopAll(); docsWeb.stopAll();
      closePlanner();
    },
  };
}
