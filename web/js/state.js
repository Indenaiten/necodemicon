// Estado de la aplicación: este ordenador (proyectos, asistentes, preferencias) y el proyecto abierto.
import { html } from '/vendor/htm/preact/standalone.module.js';
import { store } from './lib.js';
import { get, post, put, stream, projectApi } from './api.js';
import { attempt, confirm, fail, runDialog, toast } from './ui.js';
import { navigate, projectHref } from './router.js';
import { newTerminal, setScope, showTerminal, termSize } from './terminal.js';

/* ---------- este ordenador ---------- */
export const hub = store({ data: null, error: null, git: {}, mcpPending: {}, assistants: null, updates: {}, update: null });

export async function loadHub() {
  try { const data = await get('/api/hub'); hub.set({ data, error: null }); return data; } catch (error) { hub.set({ error }); return null; }
}
/** Rama y cambios de cada proyecto; dentro de uno, solo los suyos. */
export const loadGit = () => { const { id } = project.get(); return get(`/api/hub/git${id ? `?id=${encodeURIComponent(id)}` : ''}`).then((git) => hub.set((s) => ({ git: id ? { ...s.git, ...git } : git })), () => {}); };
/** Solicitudes de acceso remoto al MCP pendientes de aprobar, por proyecto. */
/** Servicios comunes del proyecto abierto que faltan por instalar en este ordenador: el aviso del menú. */
export const loadPending = () => { const { id } = project.get(); return id ? get(`/p/${encodeURIComponent(id)}/api/services/pending`).then((l) => hub.set((s) => ({ toInstall: { ...s.toInstall, [id]: l.length } })), () => {}) : null; };
/** Las apps del proyecto abierto, para la barra lateral (las de la página Workspace se cargan aparte). */
export const apps = store({ key: null, list: null });
export const loadApps = () => {
  const { api, id } = project.get();
  if (!api) return Promise.resolve();
  return api.w.get('/apps').then((list) => { if (project.get().api === api) apps.set({ key: id, list }); }, () => {});
};
export const loadMcpPending = () => get('/api/hub/mcp/pending').then((mcpPending) => hub.set({ mcpPending }), () => {});
export async function loadAssistants(refresh = false) {
  const assistants = await get(`/api/hub/assistants${refresh ? '?refresh=1' : ''}`);
  hub.set({ assistants });
  get('/api/hub/assistants/updates').then((updates) => hub.set({ updates }), () => {});
  return assistants;
}
export const checkUpdate = () => get('/api/hub/update').then((update) => hub.set({ update }), () => {});

const DEFAULTS = { theme: 'dark', autoApply: true, launchMode: 'integrated', projectsDir: '' };
export const settings = () => hub.get().data?.settings || DEFAULTS;
export async function saveSettings(patch) {
  if (patch.theme) window.necoTheme.set(patch.theme);
  hub.set((s) => ({ data: { ...s.data, settings: { ...s.data.settings, ...patch } } }));
  const saved = await put('/api/hub/settings', patch);
  hub.set((s) => ({ data: { ...s.data, settings: saved } }));
}

const VERB = { install: ['Instalar', 'instalado'], update: ['Actualizar', 'actualizado'], uninstall: ['Desinstalar', 'desinstalado'] };
/** Instala, actualiza o desinstala un asistente enseñando lo que hace npm. Devuelve si terminó bien. */
export async function manageAssistant(a, action) {
  const [verb, done] = VERB[action];
  const r = await runDialog({ title: `${verb} ${a.name}`, icon: action === 'uninstall' ? 'trash' : 'download', okText: `${a.name} ${done}`, run: (onLine) => stream('POST', `/api/hub/assistants/${a.id}/${action}`, {}, onLine) });
  await Promise.all([loadAssistants(), project.get().id && refresh()]);
  return !!r?.ok;
}
export const uninstallAssistant = async (a) => (await confirm({ title: `¿Desinstalar ${a.name}?`, text: 'Se quita de este ordenador. Tus proyectos y tu cuenta no se tocan, y puedes volver a instalarlo cuando quieras.', yes: 'Desinstalar', danger: true })) && manageAssistant(a, 'uninstall');
/** Abre una terminal para iniciar sesión en la cuenta del asistente. */
export const connectAccount = (a) => attempt(async () => showTerminal(await post(`/api/hub/assistants/${a.id}/login`, { project: project.get().id || undefined, ...termSize() })));

/* ---------- el proyecto abierto ---------- */
export const project = store({ id: null, api: null, info: null, data: null, error: null, runtime: null, applying: false, version: 0 });

let opening = null;
export async function openProject(id) {
  const prev = project.get();
  // Ya abierto, o abriéndose.
  if (prev.id === id && (prev.data || prev.error || opening === id)) return;
  opening = id;
  const api = projectApi(id);
  project.set({ id, api, data: null, error: null, runtime: null, info: null });
  try {
    const info = await api.get('/info');
    if (project.get().api !== api) return;
    void setScope({ scope: id, base: `${info.base}/api`, ...info.terminal });
    project.set({ info });
    await refresh();
  } catch (error) { if (project.get().api === api) project.set({ error }); } finally { if (project.get().api === api) opening = null; }
}
export const closeProject = () => { if (project.get().id) project.set({ id: null, api: null, info: null, data: null, error: null, runtime: null }); };

/** Recarga el proyecto (lista de recursos, asistentes, memoria…) sin parpadeos. */
export async function refresh({ info } = {}) {
  const { api } = project.get();
  if (!api) return;
  const [data, fresh] = await Promise.all([api.w.get(''), info ? api.get('/info') : null]);
  if (project.get().api !== api) return;
  project.set((s) => ({ data, error: null, version: s.version + 1, ...(fresh ? { info: fresh } : {}) }));
  void loadRuntime();
}
export async function loadRuntime() {
  const { api } = project.get();
  const runtime = await api?.w.get('/runtime').catch(() => null);
  if (project.get().api === api) project.set({ runtime });
}

let again = false;
/** Lleva la configuración a lo que ven los asistentes. */
export async function apply({ quiet = false } = {}) {
  const { api, applying } = project.get();
  if (applying) { again = true; return; }
  project.set({ applying: true });
  try {
    const { results } = await api.w.post('/apply');
    const n = results.reduce((t, r) => t + r.changed, 0), warnings = [...new Set(results.flatMap((r) => r.warnings))];
    if (warnings.length) toast(warnings[0] + (warnings.length > 1 ? ` (y ${warnings.length - 1} avisos más)` : ''), 'info');
    else if (!quiet) toast(n ? 'Los asistentes ya ven los últimos cambios' : 'Todo estaba al día');
  } catch (e) { fail(e); } finally {
    project.set({ applying: false });
    if (again) { again = false; void apply({ quiet: true }); } else await loadRuntime();
  }
}
/** Después de cambiar la configuración: recarga y, si está activado, la aplica. */
export async function changed(message) {
  if (message) toast(message);
  await refresh();
  if (settings().autoApply) void apply({ quiet: true });
}
/** Hace un cambio en la configuración del proyecto, avisa y lo aplica. */
export const change = (fn, message) => attempt(async () => { const r = await fn(project.get().api); await changed(typeof message === 'function' ? message(r) : message); return r === undefined ? true : r; });

export const href = (view, sub, query) => projectHref(project.get().id, view, sub, query);
export const defaultAssistant = () => project.get().data?.assistants.find((a) => a.default);

/**
 * Hace algo que necesita un asistente. Si no está instalado, ofrece instalarlo y lo vuelve a intentar.
 * Una terminal nueva se abre en el cajón.
 */
export async function withAssistant(aid, fn) {
  const go = async () => { const r = await fn(); if (r?.id && r?.mode) showTerminal(r); return r ?? true; };
  try { return await go(); } catch (e) {
    if (e.code !== 'assistant-missing') { fail(e); return undefined; }
    const a = project.get().data?.assistants.find((x) => x.id === aid) || defaultAssistant();
    if (!a || !(await confirm({ title: `${a?.name || 'El asistente'} no está instalado`, text: `Se puede instalar ahora con npm, sin salir de aquí. Es el paquete oficial (${a?.package}).`, yes: `Instalar ${a?.name}` }))) return undefined;
    return (await manageAssistant(a, 'install')) ? attempt(go) : undefined;
  }
}
/** Abre un asistente: en la terminal integrada o en una ventana aparte, según las preferencias. */
export async function launch(aid, mode = settings().launchMode) {
  const { api, data } = project.get(), a = data.assistants.find((x) => x.id === aid);
  const r = await withAssistant(aid, () => api.w.post(`/assistants/${aid}/launch`, { mode, ...termSize() }));
  if (r && !r.id) toast(`${a.name} se ha abierto en otra ventana`, 'info');
}
/** Lleva un proyecto de versiones anteriores a la estructura de carpetas actual, enseñando antes qué se mueve. */
export async function updateLayout() {
  const { api } = project.get(), info = await attempt(() => api.get('/layout'));
  if (!info?.needed) return info && toast('La estructura ya está al día', 'info');
  const ok = await confirm({ title: 'Actualizar la estructura del proyecto', yes: 'Actualizar', text: html`<p>Cada proyecto tiene un solo workspace: todas sus apps van en <code>workspace/</code>, cada una con su git${info.old.length ? `, y ${info.old.length === 1 ? `lo que había en el workspace ${info.old[0]} pasa` : `lo que había en los workspaces ${info.old.join(', ')} pasa`} a él` : ''}. No se borra nada: lo que sobra va a la papelera del proyecto (<code>.necodemicon/cache/papelera</code>).</p>
    <ul class="plain">${info.moves.map(([from, to]) => html`<li key=${from}><code>${from}</code> → <code>${to}</code></li>`)}</ul>
    ${info.blocked.map((b) => html`<p class="muted small" key=${b}>${b}</p>`)}
    <p class="muted small">Los asistentes guardan las conversaciones por carpeta: las de antes se siguen viendo en Actividad, pero no se podrán continuar.</p>` });
  if (!ok) return undefined;
  const r = await runDialog({ title: 'Actualizar la estructura', icon: 'folder', okText: 'Estructura actualizada', run: (line) => api.stream('/layout', {}, line) });
  if (r?.ok) await refresh({ info: true });
  return r;
}
/** Actualiza Necodemicon en una terminal aparte, que lo vuelve a abrir al terminar. */
export const updateNeco = async () => { if (await confirm({ title: 'Actualizar Necodemicon', text: 'Se abrirá una terminal que instala la versión nueva y vuelve a abrir el dashboard. Las terminales que tengas aquí se cerrarán.', yes: 'Actualizar' })) await post('/api/hub/update', {}); };
/** Hace lo que propone un aviso de Salud. */
export async function runFix(a) {
  const { data } = project.get();
  if (a.type === 'href') return navigate(a.href);
  if (a.type === 'update') return updateNeco();
  if (a.type === 'assistant-install' || a.type === 'assistant-update') return manageAssistant((hub.get().assistants || data?.assistants || []).find((x) => x.id === a.id) || { id: a.id, name: a.id }, a.type.slice(10));
  if (a.type === 'assistant-default') return change((api) => api.w.post(`/assistants/${a.id}/default`), 'Asistente por defecto cambiado');
  if (a.type === 'apply') return a.repos ? navigate(href('workspace')) : apply();
  if (a.type === 'planner-init') return change((api) => api.post('/planner/init', {}), 'Planner creado');
  if (a.type === 'docs-init') return change((api) => api.post('/docs/init'), 'Documentación creada');
  if (a.type === 'add') return change((api) => api.w.post(`/resources/${a.kind}/${a.name}`), `${a.name} añadido`);
  if (a.type === 'layout') return updateLayout();
  if (a.type === 'secrets-protect') return change((api) => api.post('/secrets/protect'), 'Los commits se revisan para que no lleven secretos');
  if (a.type === 'terminal') return newTerminal({ cwd: 'root', command: a.command });
  return navigate(href(a.view));
}
export const openFolder = (path = '.') => attempt(() => project.get().api.post('/open', { path }));
