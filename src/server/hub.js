// API de la pantalla de proyectos y de lo que es de este ordenador y no de un proyecto: la lista de proyectos,
// los asistentes instalados, las preferencias, los marketplaces globales y la actualización de Necodemicon.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as projects from '../projects.js';
import { recreate } from '../recreate.js';
import { adopt, findApps } from '../adopt.js';
import { HARNESS_PACKAGES, assistantUpdates, detectAssistants, manageAssistant } from '../harness.js';
import * as runtimes from '../runtimes.js';
import { MACHINE_TOOLS, PLATFORM, TOOL_GROUPS, detectTool, detectTools, manageTool, toolPlan } from '../machine.js';
import { addGlobalMarketplace, globalMarketplaces, listTemplates, marketplaceDir, removeGlobalMarketplace } from '../resources.js';
import { listApps } from '../apps.js';
import { listSystems } from '../memory/index.js';
import { ASSISTANTS } from '../assistants.js';
import { necoHome, saveSettings, settings } from '../home.js';
import { LANGS, spokenLang } from '../i18n.js';
import * as themes from '../themes.js';
import { locations } from '../locations.js';
import { getChangelog } from '../changelog.js';
import { checkUpdate, installCommand as updateCommand } from '../update.js';
import { openNecoTerminal } from '../external.js';
import { openUrl } from '../ops.js';
import { VERSION } from '../version.js';
import { NecoError, exists, isDir, which } from '../util.js';
import { createRouter, safeJoin, sendFile, sendTask, streamRun } from './http.js';
import * as me from '../me.js';
import * as vault from '../vault.js';
import { cancelTask, clearTasks, listTasks } from '../tasks.js';
import { serviceRoutes } from './services.js';
import { GLOBAL } from '../services.js';
import { clearFailures, diskUsage, recentFailures, recordFailure } from '../health.js';
import { offload } from './offload.js';
import { HELP_IMG, helpIndex, helpPage, helpSearch } from '../help.js';

export const HUB_TERMINALS = 'hub';
const IMAGE_CSP = { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'private, max-age=600' };

/** `single`: { id, root } si el dashboard es solo de un proyecto (`neco start`): los demás ni se ven ni se abren. */
export function hubApp({ terms, token, currentId = null, single = null, quit = () => {} }) {
  const { route, handle } = createRouter();
  const solo = () => { if (single) throw Object.assign(new NecoError('Este dashboard es solo de este proyecto. Para crear o abrir otros, usa neco dashboard'), { code: 'single' }); };
  const project = (id) => {
    if (single && id !== single.id) solo();
    const e = projects.findProject(id);
    if (!e) throw Object.assign(new NecoError('Ese proyecto no está en la lista'), { code: 'no-project' });
    return e;
  };

  /** Dónde proponer los proyectos nuevos: la última carpeta usada, la del último proyecto o la personal. */
  const newProjectsDir = (list) => [settings().projectsDir, ...list.filter((p) => !p.missing).map((p) => path.dirname(p.path)), os.homedir()].find((d) => d && isDir(d));
  const hasEditor = () => !!which('code');
  let editor = null;

  route('GET', '/api/hub', () => {
    const list = projects.listProjects();
    editor ??= hasEditor();
    return { version: VERSION, platform: process.platform, home: necoHome(), sep: path.sep, current: currentId, single: single?.id || null, settings: settings(), langs: LANGS, spoken: spokenLang(), skin: skin(), projectsDir: newProjectsDir(list), editor, projects: single ? list.filter((p) => p.id === single.id) : list, terminal: { ...terms.info(), token } };
  });
  // De todos los proyectos o, con ?id=, solo de uno: dentro de un proyecto no hace falta mirar los demás.
  route('GET', '/api/hub/git', (_, __, q) => projects.gitStates(single?.id || q.get('id') || undefined));
  // Solicitudes de acceso remoto al MCP sin aprobar, por proyecto: el menú lateral las cuenta.
  route('GET', '/api/hub/mcp/pending', async () => {
    const { readState } = await import('../mcp-remote.js');
    const s = readState();
    const out = {};
    for (const p of s.pending) {
      const root = p.status === 'pending' && s.projects[p.project]?.root;
      if (!root) continue;
      const id = projects.projectId(root);
      if (!single || id === single.id) out[id] = (out[id] || 0) + 1;
    }
    return out;
  });

  /* ----- ayuda: las guías de website/docs ----- */
  route('GET', '/api/hub/help', () => helpIndex());
  route('GET', '/api/hub/help/page', (_, __, q) => helpPage(q.get('id') || ''));
  route('GET', '/api/hub/help/search', (_, __, q) => helpSearch(q.get('q')));
  route('GET', '/api/hub/help/img', (_, __, q, res) => sendFile(res, safeJoin(HELP_IMG, q.get('file')), { 'cache-control': 'max-age=3600' }));

  /* ----- proyectos ----- */
  route('GET', '/api/hub/templates', () => {
    const apps = listApps({ cwd: necoHome() });
    const templates = ['builtin', ...globalMarketplaces()].flatMap((ref) => {
      try { return listTemplates(marketplaceDir(necoHome(), ref)).map((t) => ({ ...t, id: ref === 'builtin' ? t.id : `${ref}#templates/${t.id}` })); } catch { return []; }
    });
    return {
      templates: templates.map(({ id, name, description, data }) => ({ id, name, description, resources: Object.entries(data).filter(([, v]) => Array.isArray(v)).flatMap(([kind, v]) => v.map((r) => ({ kind, name: typeof r === 'string' ? r : r.name }))) })),
      apps: apps.map(({ name, description, source, stack, variables, after, notes }) => ({ name, description, source, stack, variables, after, notes })),
      appWarnings: apps.warnings || [], memory: listSystems(),
    };
  });
  route('POST', '/api/hub/projects', (_, b, __, res) => solo() || streamRun(res, async (onOutput) => {
    const onLog = (level, msg) => onOutput(level, msg);
    // `summon`: el repositorio del manifiesto de un proyecto que ya existe.
    // `adopt`: con código que ya existe, cada proyecto de la carpeta pasa a ser una app del workspace.
    const r = b.summon ? await recreate({ source: b.summon, dir: b.dir }, { onLog }) : b.adopt ? await adopt(b.dir, { only: b.adopt.only, keep: !!b.adopt.keep, project: b }, { onLog }) : await projects.createProject(b, { onLog });
    return { ok: true, ...r };
  }));
  /** Abre una carpeta. Si no es un proyecto lo dice, para que el dashboard ofrezca convertirla en uno. */
  route('POST', '/api/hub/open', (_, b) => {
    solo();
    const dir = path.resolve(String(b.path || '').trim());
    if (!b.path || !isDir(dir)) throw new NecoError(`No existe la carpeta ${b.path || ''}`);
    const kind = projects.kindOf(dir);
    if (kind === 'project') projects.register(dir, { opened: true });
    return { kind, path: dir, id: kind === 'project' ? projects.projectId(dir) : null };
  });
  route('POST', '/api/hub/projects/:id/pin', ({ id }, b) => { projects.pin(project(id).path, b.pinned); return { ok: true }; });
  route('POST', '/api/hub/projects/:id/forget', ({ id }) => { projects.forget(project(id).path); return { ok: true }; });
  route('POST', '/api/hub/projects/:id/relocate', ({ id }, b) => {
    const to = path.resolve(String(b.path || ''));
    projects.relocate(project(id).path, to);
    return { id: projects.projectId(to) };
  });
  route('POST', '/api/hub/projects/:id/folder', ({ id }) => { const { path: dir } = project(id); if (!exists(dir)) throw new NecoError(`No existe ${dir}`); openUrl(dir); return { ok: true }; });
  route('POST', '/api/hub/projects/:id/editor', ({ id }, b) => {
    const { path: base } = project(id), dir = path.resolve(base, String(b?.dir || ''));
    if (!isInside(base, dir)) throw new NecoError('Esa carpeta no es de este proyecto');
    if (!exists(dir)) throw new NecoError(`No existe ${dir}`);
    const win = process.platform === 'win32';
    spawn('code', [win ? `"${dir}"` : dir], { shell: win, detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
    return { ok: true };
  });
  route('POST', '/api/hub/clean', () => solo() || { removed: projects.forgetMissing() });
  route('GET', '/api/hub/browse', (_, __, q) => projects.browse(q.get('dir') || newProjectsDir(projects.listProjects())));
  route('GET', '/api/hub/adopt', (_, __, q) => { const f = findApps(String(q.get('path') || '')); return { kind: f.kind, apps: f.apps, skipped: f.skipped }; });
  route('POST', '/api/hub/mkdir', (_, b) => ({ path: projects.makeFolder(b.parent, b.name) }));
  route('POST', '/api/hub/scan', (_, b) => solo() || projects.scan(b.from || undefined));

  /* ----- asistentes de este ordenador ----- */
  route('GET', '/api/hub/assistants', (_, __, q) => detectAssistants({ refresh: q.get('refresh') === '1' }));
  route('GET', '/api/hub/assistants/updates', () => assistantUpdates());
  route('POST', '/api/hub/assistants/:id/login', ({ id }, b) => {
    const p = HARNESS_PACKAGES[id];
    if (!p) throw new NecoError(`Asistente desconocido: ${id}`);
    const owner = b.project ? project(b.project) : null;
    return terms.create({ cwd: owner?.path || os.homedir(), project: owner ? b.project : HUB_TERMINALS, title: `Cuenta · ${ASSISTANTS[id].name}`, command: p.login, cols: b.cols, rows: b.rows });
  });
  route('POST', '/api/hub/assistants/:id/:action', ({ id, action }, _, __, res) => {
    if (!ASSISTANTS[id]) throw new NecoError(`Asistente desconocido: ${id}`);
    // Dos npm globales a la vez se pisan: van en el mismo carril, de una en una.
    return streamRun(res, (onOutput) => manageAssistant(id, action, onOutput), { title: ASSISTANTS[id].name, icon: 'download', lane: 'npm' });
  });

  /* ----- herramientas de este ordenador (Git, Docker, Java…) ----- */
  const TOOL_VERB = { install: 'Instalar', update: 'Actualizar', uninstall: 'Desinstalar' };
  route('GET', '/api/hub/tools', async (_, __, q) => ({ platform: PLATFORM, groups: TOOL_GROUPS, tools: await detectTools({ refresh: q.get('refresh') === '1' }) }));
  route('GET', '/api/hub/tools/:id', ({ id }) => detectTool(id, { refresh: true }));
  // Lo que pide la contraseña de administrador va a una terminal: la escribe quien está delante, no Necodemicon.
  route('POST', '/api/hub/tools/:id/:action/terminal', async ({ id, action }, b) => {
    const plan = await toolPlan(id, action, { version: b.version });
    return terms.create({ cwd: os.homedir(), project: HUB_TERMINALS, title: `${TOOL_VERB[action]} ${plan.tool.name}`, command: plan.line, cols: b.cols, rows: b.rows });
  });
  route('POST', '/api/hub/tools/:id/login', ({ id }, b) => {
    const t = MACHINE_TOOLS[id];
    if (!t?.login) throw new NecoError('Esta herramienta no tiene cuenta que conectar');
    return terms.create({ cwd: os.homedir(), project: HUB_TERMINALS, title: `Cuenta · ${t.name}`, command: t.login, cols: b.cols, rows: b.rows });
  });
  route('POST', '/api/hub/tools/:id/:action', ({ id, action }, b, __, res) => {
    if (!MACHINE_TOOLS[id]) throw new NecoError(`Herramienta desconocida: ${id}`);
    // Dos instaladores a la vez se estorban (winget y Homebrew bloquean): de uno en uno.
    return streamRun(res, (onOutput) => manageTool(id, action, { version: b.version, onOutput }), { title: `${TOOL_VERB[action] || ''} ${MACHINE_TOOLS[id].name}`.trim(), icon: 'download', lane: 'machine' });
  });

  /* ----- tecnologías: Node, Java, Python… y sus versiones ----- */
  route('GET', '/api/hub/runtimes', (_, __, q) => runtimes.runtimes({ refresh: q.get('refresh') === '1' }));
  route('GET', '/api/hub/runtimes/lines', () => runtimes.newestLines());
  route('GET', '/api/hub/runtimes/:id/versions', ({ id }, _, q) => runtimes.availableVersions(id, { vendor: q.get('vendor') || '' }));
  const RUNTIME = { install: ['Instalar', 'installRuntime', 'download'], uninstall: ['Quitar', 'uninstallRuntime', 'trash'], default: ['Elegir', 'setDefault', 'pin'] };
  route('POST', '/api/hub/runtimes/:id/:action', ({ id, action }, b, __, res) => {
    const a = Object.hasOwn(RUNTIME, action) && RUNTIME[action], t = Object.hasOwn(runtimes.RUNTIMES, id) && runtimes.RUNTIMES[id];
    if (!a || !t) throw new NecoError('Eso no se puede hacer con una tecnología');
    return streamRun(res, async (onOutput) => { const r = await runtimes[a[1]](id, b.version, onOutput); if (action === 'install' && b.default) await runtimes.setDefault(id, b.version, onOutput); return r; }, { title: `${a[0]} ${t.name} ${b.version || ''}`.trim(), icon: a[2], lane: 'mise' });
  });

  /* ----- lo de la persona: perfil, memoria personal y contraseñas ----- */
  const roots = () => (single ? [single.root] : projects.listProjects().filter((p) => !p.missing).map((p) => p.path));
  route('GET', '/api/hub/me', () => me.getMe());
  route('PUT', '/api/hub/me', (_, b) => me.saveMe(b));
  route('PUT', '/api/hub/me/git', (_, b) => me.saveGitIdentity(b));
  route('GET', '/api/hub/me/photo', (_, __, ___, res) => { const f = me.photoFile(); if (!f) throw Object.assign(new NecoError('Sin foto'), { status: 404 }); sendFile(res, f, IMAGE_CSP); });
  route('GET', '/api/hub/me/activity', () => offload('me', 'contributions', roots()));
  route('GET', '/api/hub/github/:user', async ({ user }, _, __, res) => { const f = settings().githubPhotos && await me.githubAvatar(user); if (!f) throw Object.assign(new NecoError('Sin foto'), { status: 404 }); sendFile(res, f, IMAGE_CSP); });
  route('GET', '/api/hub/me/memory', () => ({ ...me.personalMemory(), preview: me.forAssistant() }));
  route('PUT', '/api/hub/me/memory', (_, b) => me.memorySettings(b));
  route('POST', '/api/hub/me/memory', (_, b) => me.remember({ text: b.text, kind: b.kind }));
  route('PUT', '/api/hub/me/memory/:id', ({ id }, b) => me.editMemory(id, b));
  route('POST', '/api/hub/me/memory/forget', (_, b) => me.forget(b.ids || []));
  // El testigo va en una cabecera: ni en la dirección ni en el registro de nadie.
  const tok = (req) => req.headers['x-neco-vault'];
  const V = (method, p, run) => route(method, `/api/hub/vault${p}`, (params, b, q, res, req) => run({ t: tok(req), b: b || {}, ...params }));
  V('GET', '', ({ t }) => vault.vaultState(t));
  V('POST', '/create', ({ b }) => vault.createVault(b.master));
  V('POST', '/open', ({ b }) => vault.openVault(b.master));
  V('POST', '/lock', () => vault.lockVault());
  V('POST', '/master', ({ t, b }) => vault.changeMaster(t, b.old, b.master));
  V('POST', '/minutes', ({ t, b }) => vault.lockAfter(t, b.minutes));
  V('GET', '/items', ({ t }) => vault.listItems(t));
  V('GET', '/items/:id', ({ t, id }) => vault.readItem(t, id));
  V('GET', '/items/:id/code', ({ t, id }) => vault.itemCode(t, id));
  V('POST', '/items', ({ t, b }) => vault.saveItem(t, b));
  V('POST', '/items/remove', ({ t, b }) => vault.removeItems(t, b.ids || []));
  V('POST', '/import', ({ t, b }) => vault.importCsv(t, b.csv));
  V('POST', '/backup', ({ t }) => vault.backup(t));
  V('POST', '/restore', ({ t, b }) => vault.restore(t, b.data, b.master));

  /* ----- servicios compartidos por todos los proyectos ----- */
  serviceRoutes(route, '/api/hub', GLOBAL, { terminal: (o, b) => terms.create({ cwd: os.homedir(), project: HUB_TERMINALS, cols: b.cols, rows: b.rows, ...o }) });

  /* ----- tareas en segundo plano ----- */
  route('GET', '/api/hub/tasks', () => listTasks().filter((t) => !single || !t.project || t.project === single.id));
  route('GET', '/api/hub/tasks/:id', ({ id }, _, __, res) => { sendTask(res, id); });
  route('POST', '/api/hub/tasks/:id/cancel', ({ id }) => cancelTask(id));
  route('DELETE', '/api/hub/tasks', (_, __, q) => { clearTasks(q.get('id') || undefined); return { ok: true }; });

  /* ----- preferencias y equipo ----- */
  /* ----- salud ----- */
  route('GET', '/api/hub/health', async (_, __, ___, ____, req) => ({
    ...(await offload('health', 'health', { terminal: terms.info(), only: single?.id })), uptime: Math.round(process.uptime()), memory: process.memoryUsage().rss, pid: process.pid, port: req.socket.localPort, failures: recentFailures(),
  }));
  route('GET', '/api/hub/health/disk', () => diskUsage());
  route('POST', '/api/hub/health/clear', () => { clearFailures(); return { ok: true }; });
  // Una vista que falla en el navegador también cuenta como fallo.
  route('POST', '/api/hub/health/failure', (_, b) => { recordFailure({ message: String(b.message || 'Error').slice(0, 300), stack: `\n${String(b.stack || '').slice(0, 2000)}` }, `Página ${String(b.where || '').slice(0, 80)}`); return { ok: true }; });

  route('GET', '/api/hub/settings', () => settings());
  /* ----- temas ----- */
  const skin = () => { const t = themes.getTheme(settings().skin) || themes.BUILTIN[0]; return { id: t.id, css: themes.themeCss(t) }; };
  route('GET', '/api/hub/themes', () => ({ current: settings().skin, vars: themes.VARS, themes: themes.listThemes() }));
  route('POST', '/api/hub/themes', (_, b) => { const t = themes.saveTheme(b.theme, b.id); if (b.use) saveSettings({ skin: t.id }); return { theme: t, skin: skin() }; });
  route('DELETE', '/api/hub/themes/:id', ({ id }) => { themes.removeTheme(id); if (settings().skin === id) saveSettings({ skin: 'arcano' }); return { skin: skin() }; });
  route('PUT', '/api/hub/theme', (_, b) => { if (!themes.getTheme(b.id)) throw new NecoError('Ese tema no existe'); saveSettings({ skin: b.id }); return { skin: skin() }; });
  route('PUT', '/api/hub/settings', (_, b) => saveSettings(b));
  route('GET', '/api/hub/locations', () => locations(null));
  route('POST', '/api/hub/home/open', () => { fs.mkdirSync(necoHome(), { recursive: true }); openUrl(necoHome()); return { ok: true }; });
  route('GET', '/api/hub/marketplaces', () => globalMarketplaces());
  route('GET', '/api/hub/marketplaces/contents', () => offload('resources', 'globalCollections'));
  route('POST', '/api/hub/marketplaces', async (_, b) => {
    const ref = String(b.ref || '').trim();
    if (!ref) throw new NecoError('Indica el origen: una carpeta, github:org/repo o una dirección de git');
    const dir = await offload('resources', 'marketplaceDir', necoHome(), ref);
    if (!exists(dir)) throw new NecoError(`No existe la carpeta ${dir}`);
    return { ref: addGlobalMarketplace(ref) };
  });
  route('DELETE', '/api/hub/marketplaces', (_, __, q) => { removeGlobalMarketplace(q.get('ref')); return { ok: true }; });
  route('GET', '/api/hub/changelog', (_, __, q) => getChangelog({ refresh: q.get('refresh') === '1' }));

  /* ----- actualización ----- */
  route('GET', '/api/hub/update', async () => {
    try { return { ...(await checkUpdate()), command: updateCommand().flat().join(' ') }; } catch (e) { return { state: 'error', version: VERSION, error: e.message, command: updateCommand().flat().join(' ') }; }
  });
  // La actualización sustituye los ficheros en uso: la hace una terminal aparte, que espera a que este proceso
  // termine y vuelve a abrir el dashboard.
  route('POST', '/api/hub/update', async () => {
    if ((await checkUpdate()).state === 'source') throw new NecoError('Esta copia se ejecuta desde el código fuente: actualízala con git pull y npm run setup');
    // Al terminar vuelve a abrir lo mismo: el dashboard de todos o el de este proyecto.
    openNecoTerminal(os.homedir(), ['update', '--yes', single ? `--reopen=${single.root}` : '--reopen', '--pid', String(process.pid)], { title: 'Actualizando Necodemicon' });
    setTimeout(quit, 800);
    return { ok: true };
  });
  route('POST', '/api/hub/quit', () => { setTimeout(quit, 300); return { ok: true }; });

  /* ----- terminales de la pantalla de proyectos ----- */
  route('GET', '/api/hub/terminals', () => terms.list(HUB_TERMINALS));
  route('POST', '/api/hub/terminals', (_, b) => terms.create({ cwd: isDir(b.cwd || '') ? b.cwd : os.homedir(), project: HUB_TERMINALS, title: b.title || 'Terminal', cols: b.cols, rows: b.rows }));
  route('PUT', '/api/hub/terminals/:tid', ({ tid }, b) => terms.rename(tid, b.title));
  route('DELETE', '/api/hub/terminals/:tid', ({ tid }) => { terms.kill(tid); return { ok: true }; });

  return { handle };
}
