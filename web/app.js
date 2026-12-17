// Consola web de necodemicon (SPA sin build). Todo el texto se inserta con textContent.
const $ = (s) => document.querySelector(s);
const KINDS = [
  ['agents', 'Agentes', 'agente'], ['skills', 'Skills', 'skill'], ['rules', 'Reglas', 'regla'],
  ['hooks', 'Hooks', 'hook'], ['prompts', 'Prompts', 'prompt'], ['mcps', 'Servidores MCP', 'MCP'],
  ['tools', 'Herramientas (scripts)', 'herramienta'], ['components', 'Componentes y snippets', 'componente'],
];
const state = { info: null, ws: 'root', data: null, repos: null, mcpStatus: {} };

/* ---------------- utilidades ---------------- */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') throw new Error('no html');
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : String(k));
  return el;
}
const tag = (text, cls = '') => h('span', { class: `tag ${cls}` }, text);

async function api(method, url, body) {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
const wsUrl = (p = '') => `/api/workspaces/${encodeURIComponent(state.ws)}${p}`;

function toast(msg, type = '') {
  const t = h('div', { class: `toast ${type}` }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), type === 'error' ? 7000 : 3500);
}
async function act(fn, ok) {
  try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e.message, 'error'); throw e; }
}

/* ---------------- modal ---------------- */
function modal(title, body, { foot = [], wide = false, onClose } = {}) {
  const dlg = $('#modal');
  dlg.className = wide ? 'wide' : '';
  const inner = $('#modal-inner');
  inner.replaceChildren(
    h('div', { class: 'modal-head' }, h('h2', {}, title), h('div', { class: 'spacer' }), h('button', { class: 'ghost', value: 'close', 'aria-label': 'Cerrar' }, '✕')),
    h('div', { class: 'modal-body' }, body),
    ...(foot.length ? [h('div', { class: 'modal-foot' }, foot)] : []),
  );
  dlg.onclose = () => onClose?.();
  if (!dlg.open) dlg.showModal();
  return dlg;
}
const closeModal = () => $('#modal').close();

function formModal(title, fields, submitLabel, onSubmit) {
  const inputs = {};
  const body = h('div', { class: 'form' }, fields.map((f) => {
    let input;
    if (f.type === 'select') input = h('select', { name: f.name }, f.options.map((o) => h('option', { value: o.value ?? o, selected: (o.value ?? o) === f.value }, o.label ?? o)));
    else if (f.type === 'textarea') input = h('textarea', { name: f.name, rows: f.rows || 6, placeholder: f.placeholder || '' }, f.value || '');
    else input = h('input', { name: f.name, value: f.value || '', placeholder: f.placeholder || '', required: f.required });
    inputs[f.name] = input;
    return [h('label', {}, f.label), input, f.hint ? h('div', { class: 'hint' }, f.hint) : null];
  }));
  const btn = h('button', { class: 'primary', type: 'button', onclick: async () => {
    const vals = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim()]));
    btn.disabled = true;
    try { await onSubmit(vals); closeModal(); } catch (e) { toast(e.message, 'error'); } finally { btn.disabled = false; }
  } }, submitLabel);
  modal(title, body, { foot: [h('button', { value: 'cancel' }, 'Cancelar'), btn] });
  setTimeout(() => Object.values(inputs)[0]?.focus(), 30);
}

/* ---------------- routing ---------------- */
function parseRoute() {
  const parts = location.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'workspace' && parts[1]) return { ws: parts[1], view: parts[2] || 'main' };
  return { ws: state.info?.defaultWorkspace || 'root', view: 'main' };
}
function go(path) { history.pushState({}, '', path); route(); }
window.addEventListener('popstate', () => route());

async function route() {
  const r = parseRoute();
  const changedWs = r.ws !== state.ws || !state.data;
  state.ws = r.ws;
  if (changedWs) await load();
  if (!state.data) return;
  renderHeader();
  if (r.view === 'changes') renderChanges(new URLSearchParams(location.search).get('repo'));
  else renderMain();
}

async function load() {
  try {
    state.data = await api('GET', wsUrl());
  } catch (e) {
    state.data = null;
    $('#main').replaceChildren(h('div', { class: 'pad' }, h('p', {}, `Error: ${e.message}`),
      h('button', { class: 'primary', onclick: () => syncPanel() }, 'Abrir Config sync')));
    return;
  }
  state.repos = null;
  state.tools = null;
  loadTools();
  api('GET', wsUrl('/repos')).then((r) => { state.repos = r; if (parseRoute().view === 'main') renderRepos(); }).catch(() => {});
  document.title = `necodemicon · ${state.ws} · ${state.data.name}`;
}
async function reload() { await load(); if (!state.data) return; renderHeader(); if (parseRoute().view === 'main') renderMain(); }

/* ---------------- header / footer ---------------- */
function renderHeader() {
  const sel = $('#ws-select');
  sel.replaceChildren(...state.info.workspaces.map((w) => h('option', { value: w, selected: w === state.ws }, w)), h('option', { value: '__new' }, '+ Nuevo workspace…'));
  $('#project').replaceChildren(h('span', { class: 'name' }, state.data.name), h('span', { class: 'path', title: state.info.root }, state.info.root), h('span', { class: 'muted' }, `v${state.info.version}`));
  $('#install-state').replaceChildren(state.data.installed ? h('span', {}, h('span', { class: 'dot ok' }), ' Runtime instalado') : h('span', {}, h('span', { class: 'dot warn' }), ' Sin instalar'));
  $('#btn-diagnostics').disabled = !state.data.warnings.length;
  $('#btn-diagnostics').textContent = state.data.warnings.length ? `Diagnóstico (${state.data.warnings.length})` : 'Diagnóstico';
}

$('#ws-select').addEventListener('change', (e) => {
  const v = e.target.value;
  if (v === '__new') {
    e.target.value = state.ws;
    formModal('Nuevo workspace', [
      { name: 'name', label: 'Nombre', placeholder: 'feature-pagos', required: true, hint: 'Hereda del workspace root y puede añadir repos y recursos propios.' },
      { name: 'description', label: 'Descripción' },
    ], 'Crear', async (v2) => {
      await api('POST', '/api/workspaces', v2);
      state.info = await api('GET', '/api/info');
      go(`/workspace/${encodeURIComponent(v2.name)}`);
    });
    return;
  }
  go(`/workspace/${encodeURIComponent(v)}`);
});
$('#btn-theme').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  localStorage.setItem('neco-theme', t);
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (a) { e.preventDefault(); go(`/workspace/${encodeURIComponent(state.ws)}`); }
});

/* ---------------- vista principal ---------------- */
function section(id, title, desc, tools, body) {
  return h('section', { class: 'block', id }, h('header', {}, h('div', {}, h('h2', {}, title), desc ? h('p', {}, desc) : null), h('div', { class: 'tools' }, tools)), body);
}

function renderMain() {
  const d = state.data;
  const main = $('#main');
  main.replaceChildren(
    renderDashboard(d),
    renderAssistants(d),
    h('div', { id: 'repos-slot' }),
    renderMemory(d),
    h('div', { class: 'group-title' }, 'Recursos'),
    h('p', {}, 'Habilidades, reglas y herramientas disponibles para el LLM.'),
    renderTemplates(d),
    ...KINDS.map(([k, title, single]) => k === 'tools' ? h('div', { id: 'tools-slot' }) : k === 'components' ? renderComponents(d) : renderKind(d, k, title, single)),
  );
  renderRepos();
  renderTools();
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

function renderDashboard(d) {
  const grid = h('div', { class: 'dash' }, h('p', { class: 'muted' }, 'Cargando…'));
  const count = (k) => d.resources[k].filter((r) => !r.missing).length;
  const card = (title, value, sub, ...actions) => h('div', { class: 'dash-card' },
    h('div', { class: 'dash-title' }, title), h('div', { class: 'dash-value' }, value), sub ? h('div', { class: 'dash-sub' }, sub) : null,
    actions.length ? h('div', { class: 'row' }, actions) : null);
  const jump = (id, label) => h('button', { class: 'small', onclick: () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }) }, label);
  Promise.all([api('GET', '/api/dashboard'), api('GET', wsUrl('/doctor')).catch(() => []), api('GET', '/api/sessions').catch(() => [])]).then(([{ planner, docs }, checks, sessions]) => {
    const states = Object.entries(planner.byStatus).map(([s, n]) => `${s} ${n}`).join(' · ');
    const openPlanner = h('button', { class: 'small primary', disabled: !planner.initialized, onclick: async () => {
      // La pestaña se abre antes de esperar para que el navegador no la bloquee.
      const tab = window.open('', '_blank');
      try { const { url } = await act(() => api('POST', '/api/planner/open')); tab.location = url; } catch { tab?.close(); }
    } }, 'Abrir planner');
    const tested = d.resources.components.filter((c) => c.data?.test).length;
    const decisions = d.memory.filter((m) => m.system === 'decisions').reduce((n, m) => n + (m.status?.facts || 0), 0);
    const problems = checks.filter((x) => x.level === 'error' || x.level === 'warn');
    const docsBtn = docs
      ? h('button', { class: 'small', onclick: async () => { const s = await act(() => api('POST', '/api/docs/start', termSize())); showTerminal(true); await openTab(s); } }, 'Arrancar')
      : h('button', { class: 'small', onclick: async () => { await act(() => api('POST', '/api/docs/init'), 'Documentación creada en .necodemicon/docs'); renderMain(); } }, 'Crear');
    grid.replaceChildren(
      card('Planner', planner.initialized ? planner.total : '—', planner.initialized ? (states || 'sin tickets') : planner.available ? 'Sin crear: neco planner status' : 'Sin compilar: npm run setup', openPlanner),
      card('Sesiones de IA', sessions.length, sessions[0] ? `Última: ${sessions[0].issue} · ${sessions[0].ended ? `${sessions[0].minutes} min` : 'abierta'}` : 'Enlazadas a los tickets del planner',
        h('button', { class: 'small primary', disabled: !planner.initialized || !d.installed, title: d.installed ? '' : 'Instala primero la configuración', onclick: () => workModal() }, 'Trabajar en ticket'),
        sessions.length ? h('button', { class: 'small', onclick: () => sessionsModal(sessions) }, 'Historial') : null),
      card('Agentes', count('agents'), 'Invócalos con la tarea y el asistente', jump('agents', 'Ver')),
      card('Prompts', count('prompts'), 'Lánzalos en un clic', jump('prompts', 'Ver')),
      card('Componentes', count('components'), `${tested} con test`, jump('components', 'Ver')),
      card('Memoria', d.memory.length, decisions ? `${decisions} decisiones vigentes` : 'Decisiones, wiki o notas', jump('memory', 'Ver')),
      card('Repositorios', d.repos.length, 'Clonados en el runtime', jump('repositories', 'Ver')),
      card('Documentación', docs ? 'Sí' : 'No', 'Docusaurus en .necodemicon/docs', docsBtn),
      card('Salud', problems.length ? `${problems.length} avisos` : 'OK', problems[0]?.message || 'Todo en orden', h('button', { class: 'small', onclick: () => doctorModal(checks) }, 'Detalle')),
    );
  }).catch((e) => grid.replaceChildren(h('p', {}, e.message)));
  return section('dashboard', 'Dashboard', `${d.name} · workspace ${d.workspace}`, [], grid);
}

function workModal(issue = '') {
  const active = state.data.assistants.filter((a) => a.active);
  if (!active.length) return toast('Activa algún asistente primero', 'error');
  const agents = state.data.resources.agents.filter((a) => !a.missing);
  formModal('Trabajar en un ticket con IA', [
    { name: 'issue', label: 'Ticket', value: issue, placeholder: 'DEMO-12', required: true, hint: 'Pasa a «en curso» y recibe un comentario con la sesión; al salir del asistente se registran el tiempo y los commits.' },
    { name: 'assistant', label: 'Asistente', type: 'select', value: active.find((a) => a.id === localStorage.getItem('neco-assistant'))?.id || (active.find((a) => a.available) || active[0]).id, options: active.map((a) => ({ value: a.id, label: a.name + (a.available ? '' : ' (no instalado)') })) },
    { name: 'agent', label: 'Agente', type: 'select', options: [{ value: '', label: 'Ninguno (el asistente principal)' }, ...agents.map((a) => ({ value: a.name, label: a.name }))] },
    { name: 'task', label: 'Indicación (opcional)', type: 'textarea', rows: 3 },
  ], 'Abrir sesión', async (v) => {
    localStorage.setItem('neco-assistant', v.assistant);
    const s = await api('POST', wsUrl('/work'), { ...v, issue: v.issue.toUpperCase(), ...termSize() });
    showTerminal(true);
    await openTab(s);
  });
}

function sessionsModal(sessions) {
  modal('Sesiones de IA', h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['Inicio', 'Ticket', 'Asistente', 'Duración', 'Commits', 'Reanudar'].map((t) => h('th', {}, t)))),
    h('tbody', {}, sessions.map((s) => h('tr', {},
      h('td', { class: 'mono' }, new Date(s.started).toLocaleString('sv').slice(0, 16)),
      h('td', {}, h('b', {}, s.issue), h('div', { class: 'desc' }, s.title)),
      h('td', {}, state.data.assistants.find((a) => a.id === s.assistant)?.name || s.assistant, s.agent ? h('div', { class: 'desc mono' }, s.agent) : null),
      h('td', {}, s.ended ? `${s.minutes} min` : tag('abierta', 'warn')),
      h('td', {}, s.ended ? String(s.commits.length) : '—'),
      h('td', { class: 'mono' }, s.resume || '—')))))), { wide: true });
}

function doctorModal(checks) {
  const icon = { ok: '✔', warn: '!', error: '✖', info: '·' };
  modal('Salud del proyecto', h('table', {}, h('tbody', {}, checks.map((x) => h('tr', {},
    h('td', {}, tag(icon[x.level], x.level === 'ok' ? 'ok' : x.level === 'error' ? 'err' : x.level === 'warn' ? 'warn' : 'plain')),
    h('td', { class: 'muted' }, x.area), h('td', {}, x.message, x.fix && x.level !== 'ok' ? h('div', { class: 'mono muted' }, `→ ${x.fix}`) : null))))), { wide: true });
}

/** Invoca un agente o lanza un prompt en la terminal integrada. */
function invokeModal(kind, name, description) {
  const active = state.data.assistants.filter((a) => a.active);
  if (!active.length) return toast('Activa algún asistente primero', 'error');
  const isAgent = kind === 'agents';
  formModal(isAgent ? `Invocar agente ${name}` : `Lanzar /${name}`, [
    { name: 'assistant', label: 'Asistente', type: 'select', value: localStorage.getItem('neco-assistant') || active[0].id, options: active.map((a) => ({ value: a.id, label: a.name + (a.available ? '' : ' (no instalado)') })) },
    { name: 'text', label: isAgent ? 'Tarea' : 'Argumentos', type: 'textarea', rows: 4, placeholder: isAgent ? 'Revisa el diseño del módulo de pagos…' : 'Opcional', hint: description },
  ], isAgent ? 'Invocar' : 'Lanzar', async (v) => {
    localStorage.setItem('neco-assistant', v.assistant);
    const s = await api('POST', wsUrl(`/${kind}/${encodeURIComponent(name)}/run`), { assistant: v.assistant, [isAgent ? 'task' : 'args']: v.text, ...termSize() });
    showTerminal(true);
    await openTab(s);
  });
}

/* ---------------- componentes ---------------- */
function renderComponents(d) {
  const list = d.resources.components;
  const tools = [h('button', { onclick: () => newLocalModal('components', 'componente') }, 'Nuevo local'), h('button', { class: 'primary', onclick: () => marketplace('components') }, '+ Componente')];
  const body = !list.length
    ? h('div', { class: 'empty' }, h('b', {}, 'Sin componentes'), ' · Código probado que la IA integra en vez de escribirlo: añádelo desde el marketplace o crea uno local.')
    : h('div', { class: 'cards' }, list.map((c) => h('div', { class: 'card' },
      h('div', { class: 'title' }, c.name, c.missing ? tag('NO ENCONTRADO', 'err') : tag(c.data?.type === 'snippet' ? 'snippet' : 'componente', 'plain'), c.fromTemplate ? tag('TEMPLATE') : null),
      h('div', { class: 'meta' }, c.description),
      h('div', { class: 'meta' }, [].concat(c.data?.stack || []).map((x) => [tag(x), ' ']), c.data?.test ? tag('con test', 'ok') : tag('sin test', 'warn')),
      h('div', { class: 'row' },
        c.missing ? null : h('button', { class: 'small', onclick: () => componentModal(c.name) }, 'Ver'),
        h('div', { class: 'spacer' }),
        c.fromTemplate ? null : h('button', { class: 'small danger', onclick: async () => { await act(() => api('DELETE', wsUrl(`/resources/components/${encodeURIComponent(c.name)}`)), `${c.name} eliminado`); reload(); } }, 'Quitar')),
    )));
  return section('components', 'Componentes y snippets', 'Código probado que los asistentes reutilizan en lugar de escribirlo de nuevo.', tools, body);
}

async function componentModal(name) {
  const all = await act(() => api('GET', wsUrl('/components')));
  const c = all.find((x) => x.name === name);
  if (!c) return;
  const viewer = h('div');
  const list = h('div', { class: 'list' });
  const base = wsUrl(`/components/${encodeURIComponent(name)}`);
  const showFile = async (file) => {
    list.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.file === file));
    const r = await act(() => api('GET', `${base}/file?path=${encodeURIComponent(file)}`));
    viewer.replaceChildren(h('div', { class: 'toolbar' }, h('span', { class: 'mono' }, file)), h('textarea', { rows: 22, readonly: true }, r.content));
  };
  const showPreview = () => {
    list.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.file === '__preview'));
    viewer.replaceChildren(h('iframe', { class: 'preview', title: `Vista previa de ${name}`, sandbox: 'allow-scripts', src: `${base}/preview/${c.preview.split('/').map(encodeURIComponent).join('/')}` }));
  };
  const runTest = () => {
    const log = h('div', { class: 'log', style: 'min-height:160px' });
    viewer.replaceChildren(h('h3', { class: 'label' }, `Test · ${c.test}`), log);
    streamInto(`${base}/test`, {}, log).catch((e) => log.append(h('div', { class: 'error' }, e.message)));
  };
  if (c.preview) list.append(h('button', { type: 'button', 'data-file': '__preview', onclick: showPreview }, h('b', {}, 'Vista previa')));
  list.append(h('div', { class: 'kindhdr' }, 'Ficheros'));
  for (const f of c.all) list.append(h('button', { type: 'button', 'data-file': f, onclick: () => showFile(f) }, f, c.files.includes(f) ? [' ', tag('integra', 'plain')] : null));
  const head = h('div', {},
    h('p', {}, c.description),
    h('div', { class: 'toolbar' },
      h('span', { class: 'mono' }, `neco component use ${name} <carpeta>`),
      h('div', { class: 'spacer' }),
      c.design ? h('a', { href: c.design, target: '_blank', rel: 'noopener noreferrer' }, 'Diseño') : null,
      h('button', { type: 'button', disabled: !c.test, title: c.test ? '' : 'Este componente no declara test', onclick: runTest }, 'Probar')),
    c.usage ? h('pre', { class: 'mono usage' }, c.usage) : null);
  modal(`${c.type === 'snippet' ? 'Snippet' : 'Componente'} · ${name}`, h('div', {}, head, h('div', { class: 'split' }, list, viewer)), { wide: true });
  if (c.preview) showPreview(); else if (c.files[0]) showFile(c.files[0]);
}

function renderAssistants(d) {
  const active = d.assistants.filter((a) => a.active).map((a) => a.id);
  const toggle = async (id, on) => {
    const list = on ? [...active, id] : active.filter((x) => x !== id);
    await act(() => api('POST', wsUrl('/assistants'), { assistants: list }), `${on ? 'Activado' : 'Desactivado'} ${id}. Instala para aplicar.`);
    reload();
  };
  return section('assistants', 'Asistentes', 'Para qué asistentes se genera el contexto. Lánzalos directamente en el runtime.', [], h('div', { class: 'cards' }, d.assistants.map((a) =>
    h('div', { class: `card ${a.active ? '' : 'inactive'}` },
      h('div', { class: 'title' }, a.name, a.available ? null : tag('no instalado', 'warn')),
      h('div', { class: 'meta mono' }, a.command),
      h('div', { class: 'row' },
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: a.active, onchange: (e) => toggle(a.id, e.target.checked) }), 'Activo'),
        h('div', { class: 'spacer' }),
        launchButton(a, d),
      ),
    ))));
}

function renderRepos() {
  const slot = document.getElementById('repos-slot');
  if (!slot) return;
  const d = state.data;
  const rows = state.repos;
  const body = !d.repos.length
    ? h('div', { class: 'empty' }, h('b', {}, 'Sin repositorios'), ' · Añade el código fuente con el que trabajarán los asistentes.')
    : h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Nombre', 'Tags', 'Rama', 'Commit', 'Estado', 'Sync', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, (rows || d.repos.map((r) => ({ name: r.name, source: r.source, loading: true }))).map((r) => h('tr', {},
        h('td', {}, h('div', {}, h('b', {}, r.name)), h('div', { class: 'desc mono' }, r.source)),
        h('td', {}, r.loading ? '…' : r.downloaded ? r.tags.map((t) => [tag(t, 'plain'), ' ']) : tag('NO DESCARGADO', 'warn')),
        h('td', { class: 'mono' }, r.branch || '—', r.savedBranch && r.branch && r.savedBranch !== r.branch ? h('div', { class: 'desc' }, `guardada: ${r.savedBranch}`) : null),
        h('td', { class: 'mono' }, r.commit || '—'),
        h('td', {}, r.downloaded ? (r.status === 'clean' ? tag('Clean', 'ok') : h('button', { class: 'link', onclick: () => go(`/workspace/${encodeURIComponent(state.ws)}/changes?repo=${encodeURIComponent(r.name)}`) }, tag(`${r.changes} cambios`, 'warn'))) : '—'),
        h('td', { class: 'mono' }, r.ahead == null ? '—' : `↑${r.ahead} ↓${r.behind}`),
        h('td', { class: 'actions' }, h('button', { class: 'small danger', onclick: async () => {
          if (!confirm(`¿Quitar ${r.name} del manifiesto? (no se borra del disco)`)) return;
          await act(() => api('DELETE', wsUrl(`/repos/${encodeURIComponent(r.name)}`)), 'Repositorio quitado'); reload();
        } }, 'Quitar')),
      )))));
  slot.replaceChildren(section('repositories', 'Repositorios', 'Código fuente enlazado al workspace (runtime/repos).', [
    h('button', { onclick: async () => { state.repos = await act(() => api('GET', wsUrl('/repos'))); renderRepos(); } }, 'Refrescar'),
    h('button', { onclick: async () => { await act(() => api('POST', wsUrl('/repos/fetch')), 'Fetch completado'); state.repos = await api('GET', wsUrl('/repos')); renderRepos(); } }, 'Sync (fetch)'),
    h('button', { onclick: () => go(`/workspace/${encodeURIComponent(state.ws)}/changes`), disabled: !d.repos.length }, 'Revisar cambios'),
    h('button', { class: 'primary', onclick: addRepoModal }, '+ Repositorio'),
  ], body));
}

function addRepoModal() {
  formModal('Añadir repositorio', [
    { name: 'source', label: 'Origen', placeholder: 'github:org/repo@main · https://…git · ../ruta/local', required: true },
    { name: 'name', label: 'Nombre', placeholder: '(se deduce del origen)' },
    { name: 'ref', label: 'Rama / ref', placeholder: 'main' },
    { name: 'mode', label: 'Descarga', type: 'select', options: [{ value: 'clone', label: 'Clone' }, { value: 'worktree', label: 'Worktree (repo local)' }] },
    { name: 'depth', label: 'Profundidad', placeholder: 'vacío = completa' },
  ], 'Añadir', async (v) => {
    await api('POST', wsUrl('/repos'), Object.fromEntries(Object.entries(v).filter(([, x]) => x)));
    toast('Repositorio añadido. Instala para descargarlo.');
    reload();
  });
}

function renderMemory(d) {
  const body = !d.memory.length
    ? h('div', { class: 'empty' }, h('b', {}, 'Sin memoria'), ' · Da a los asistentes una memoria persistente entre sesiones (p. ej. LLM Wiki de Karpathy).')
    : h('div', { class: 'cards' }, d.memory.map((m) => h('div', { class: 'card' },
      h('div', { class: 'title' }, m.name, m.fromTemplate ? tag('TEMPLATE') : null),
      h('div', { class: 'meta' }, m.systemName || m.system),
      h('div', { class: 'meta mono' }, m.path),
      m.error ? h('div', { class: 'meta' }, tag('ERROR', 'err'), ' ', m.error) : h('div', { class: 'stats' },
        m.status.namespace ? h('span', { class: 'mono' }, m.status.namespace, m.status.mode === 'local' ? ' · local' : '') : h('span', {}, h('b', {}, m.status.pages), ' páginas'),
        m.status.raw != null && m.system === 'karpathy' ? h('span', {}, h('b', {}, m.status.raw), ' fuentes') : null,
        m.status.facts != null ? h('span', {}, h('b', {}, m.status.facts), m.system === 'decisions' ? ' vigentes' : ' hechos') : null,
        m.status.pending?.length ? tag(`${m.status.pending.length} pendientes`, 'warn') : null),
      h('div', { class: 'row' },
        h('button', { class: 'small', onclick: () => memoryBrowser(m.name) }, 'Abrir'),
        h('div', { class: 'spacer' }),
        m.fromTemplate ? null : h('button', { class: 'small danger', onclick: async () => {
          if (!confirm(`¿Desactivar la memoria ${m.name}? Los ficheros se conservan.`)) return;
          await act(() => api('DELETE', wsUrl(`/memory/${encodeURIComponent(m.name)}`)), 'Memoria desactivada'); reload();
        } }, 'Quitar')),
    )));
  return section('memory', 'Memoria', 'Conocimiento persistente que los asistentes leen y mantienen entre sesiones.', [h('button', { class: 'primary', onclick: addMemoryModal }, '+ Memoria')], body);
}

async function addMemoryModal() {
  const systems = await api('GET', '/api/memory/systems');
  formModal('Añadir memoria', [
    { name: 'system', label: 'Sistema', type: 'select', options: systems.map((s) => ({ value: s.id, label: s.name })), hint: systems.map((s) => `${s.name}: ${s.description}`).join('  ·  ') },
    { name: 'name', label: 'Nombre', placeholder: 'wiki' },
    { name: 'path', label: 'Ruta', placeholder: '.necodemicon/memory/<nombre>', hint: 'Relativa a la raíz del proyecto. Versiónala en git para compartirla con el equipo.' },
    { name: 'namespace', label: 'Namespace (solo Supermemory)', placeholder: 'neco:<proyecto>', hint: 'Dónde se guarda en Supermemory: letras, números, _, - y :.' },
    { name: 'url', label: 'Servidor propio (solo Supermemory)', placeholder: 'http://localhost:6767', hint: 'Vacío = Supermemory en la nube, con MCP y OAuth para los asistentes.' },
  ], 'Crear', async (v) => {
    const { namespace, url, ...rest } = v;
    const options = v.system === 'supermemory' ? Object.fromEntries(Object.entries({ namespace, url, mode: url ? 'local' : undefined }).filter(([, x]) => x)) : {};
    const r = await api('POST', wsUrl('/memory'), { ...Object.fromEntries(Object.entries(rest).filter(([, x]) => x)), ...(Object.keys(options).length ? { options } : {}) });
    toast(`Memoria ${r.name} creada en ${r.path}. Instala para aplicar.`);
    reload();
  });
}

async function memoryBrowser(name, selected) {
  const info = await act(() => api('GET', wsUrl(`/memory/${encodeURIComponent(name)}`)));
  const viewer = h('div');
  const list = h('div', { class: 'list' });
  let current = null;
  const open = async (file) => {
    current = file;
    list.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.file === file));
    const r = await act(() => api('GET', wsUrl(`/memory/${encodeURIComponent(name)}/file?path=${encodeURIComponent(file)}`)));
    const readonly = file.startsWith('raw/');
    const ta = h('textarea', { rows: 24, readonly }, r.content);
    viewer.replaceChildren(
      h('div', { class: 'toolbar' }, h('span', { class: 'mono' }, file), readonly ? tag('INMUTABLE', 'plain') : null, h('div', { class: 'spacer' }),
        readonly ? null : h('button', { class: 'small primary', type: 'button', onclick: () => act(() => api('PUT', wsUrl(`/memory/${encodeURIComponent(name)}/file?path=${encodeURIComponent(file)}`), { content: ta.value }), 'Guardado') }, 'Guardar')),
      ta);
  };
  const files = [...info.files.map((f) => ({ f, g: f.includes('/') ? 'Páginas' : 'Índice' })), ...info.raw.map((f) => ({ f, g: 'Fuentes (raw)' }))];
  let lastG = '';
  for (const { f, g } of files) {
    if (g !== lastG) { list.append(h('div', { class: 'kindhdr' }, g)); lastG = g; }
    list.append(h('button', { type: 'button', 'data-file': f, onclick: () => open(f) }, f.replace(/^wiki\//, ''), info.status.pending?.includes(f) ? [' ', tag('pendiente', 'warn')] : null));
  }
  const s = info.status;
  const summary = h('div', { class: 'toolbar' },
    s.namespace ? h('div', { class: 'stats' }, h('span', { class: 'mono' }, s.namespace), h('span', {}, s.mode === 'local' ? 'servidor ' + s.api : 'nube'), h('span', {}, 'MCP ', h('b', {}, s.mcp ? 'sí' : 'no')), s.apiKey ? null : tag('sin clave API', 'warn')) :
    h('div', { class: 'stats' }, h('span', {}, h('b', {}, s.pages), ' páginas'), info.system === 'karpathy' ? h('span', {}, h('b', {}, s.raw), ' fuentes') : null,
      s.pending?.length ? h('span', {}, h('b', {}, s.pending.length), ' pendientes de ingest') : null),
    h('div', { class: 'spacer' }),
    h('input', { placeholder: 'Buscar en la memoria…', onkeydown: async (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const hits = await act(() => api('GET', wsUrl(`/memory/${encodeURIComponent(name)}/search?q=${encodeURIComponent(e.target.value)}`)));
      if (!hits) return;
      viewer.replaceChildren(h('h3', { class: 'label' }, `${hits.length} resultados`), h('div', { class: 'list' }, hits.slice(0, 200).map((x) => x.score != null
        ? h('div', { style: 'padding:6px 10px;border-bottom:1px solid var(--border)' }, h('span', { class: 'mono muted' }, `${Math.round(x.score * 100)}% `), x.text)
        : h('button', { type: 'button', onclick: () => open(x.file) }, h('span', { class: 'mono' }, `${x.file}:${x.line} `), x.text))));
    } }),
    h('button', { type: 'button', onclick: async () => {
      const issues = await api('GET', wsUrl(`/memory/${encodeURIComponent(name)}/lint`));
      viewer.replaceChildren(h('h3', { class: 'label' }, `Lint · ${issues.length} avisos`), issues.length ? h('table', {}, h('tbody', {}, issues.map((i) => h('tr', {},
        h('td', {}, tag(i.level, i.level === 'error' ? 'err' : i.level === 'warn' ? 'warn' : 'plain')), h('td', { class: 'mono' }, i.page), h('td', {}, i.message))))) : h('p', {}, '✔ Sin problemas'),
      h('p', { class: 'muted' }, `La revisión semántica (contradicciones, afirmaciones dudosas) la hace el asistente con /${name}-lint.`));
    } }, 'Lint'),
    h('button', { type: 'button', class: 'primary', onclick: () => addSourceModal(name, info) }, { karpathy: '+ Fuente', decisions: '+ Decisión' }[info.system] || '+ Hecho'),
  );
  const recent = h('div', { class: 'list' }, h('div', { class: 'kindhdr' }, 'Actividad reciente'), (s.lastEntries || []).map((e) => h('div', { style: 'padding:5px 10px;border-bottom:1px solid var(--border)' }, h('span', { class: 'mono muted' }, `${e.date} `), tag(e.op, 'plain'), ' ', e.title)));
  viewer.replaceChildren(recent, h('p', { class: 'muted' }, {
    karpathy: `Flujo: añade fuentes a raw/ y pide al asistente /${name}-ingest. Consulta con /${name}-query, revisa con /${name}-lint y guarda lo aprendido con /${name}-save.`,
    supermemory: `Vive en Supermemory, no en esta carpeta: los asistentes buscan y guardan con el MCP supermemory (o con neco memory search|note). Busca aquí arriba; «+ Hecho» guarda uno (necesita la clave API en el servidor del dashboard).`,
    decisions: `Los asistentes leen INDEX.md (solo las vigentes) y abren cada decisión cuando les afecta. Registran nuevas con /${name}-decide o tú con neco decide.`,
  }[info.system] || `Los asistentes leen MEMORY.md al empezar y añaden hechos con /${name}-remember.`));
  modal(`Memoria · ${name} · ${info.systemName}`, h('div', {}, summary, h('div', { class: 'split' }, list, viewer)), { wide: true });
  if (selected) open(selected);
}

function addSourceModal(name, info) {
  if (info.system === 'decisions') {
    return formModal(`Nueva decisión en ${name}`, [
      { name: 'title', label: 'Título', placeholder: 'Usar pnpm en todos los repos', required: true },
      { name: 'context', label: 'Contexto (por qué)', type: 'textarea', rows: 3 },
      { name: 'text', label: 'Decisión (qué)', type: 'textarea', rows: 3 },
      { name: 'consequences', label: 'Consecuencias (qué implica, qué se descartó)', type: 'textarea', rows: 3 },
    ], 'Guardar', async (v) => {
      const r = await api('POST', wsUrl(`/memory/${encodeURIComponent(name)}/source`), v);
      toast('Decisión guardada');
      setTimeout(() => memoryBrowser(name, r.path), 50);
    });
  }
  const k = info.system === 'karpathy';
  formModal(k ? `Nueva fuente en ${name}/raw` : `Nuevo hecho en ${name}`, [
    { name: 'title', label: k ? 'Título' : 'Tema', placeholder: k ? 'Reunión de arquitectura 12/12' : 'decisiones' },
    { name: 'text', label: k ? 'Contenido' : 'Hecho', type: 'textarea', rows: k ? 12 : 3, placeholder: k ? 'Pega aquí notas, transcripciones, documentación…' : 'Usamos pnpm en lugar de npm' },
  ], 'Guardar', async (v) => {
    const r = await api('POST', wsUrl(`/memory/${encodeURIComponent(name)}/source`), v);
    toast(k ? `${r.path} añadida. Pide al asistente /${name}-ingest.` : 'Hecho guardado');
    setTimeout(() => memoryBrowser(name, info.system === 'supermemory' ? undefined : r.path), 50);
  });
}

function renderTemplates(d) {
  const body = !d.templates.length
    ? h('div', { class: 'empty' }, h('b', {}, 'Sin plantillas'), ' · Las plantillas agrupan varios recursos. Añádelas desde el marketplace.')
    : h('div', { class: 'cards' }, d.templates.map((t) => h('div', { class: 'card' },
      h('div', { class: 'title' }, t.name),
      h('div', { class: 'meta' }, t.description),
      h('div', { class: 'meta mono' }, `Repo: ${t.repo}`), h('div', { class: 'meta mono' }, `Path: ${t.path}`),
      h('div', { class: 'meta' }, `${t.resources} recursos`),
      h('div', { class: 'row' }, h('div', { class: 'spacer' }), h('button', { class: 'small danger', onclick: async () => {
        await act(() => api('DELETE', wsUrl(`/templates?ref=${encodeURIComponent(t.ref)}`)), 'Plantilla eliminada'); reload();
      } }, 'Quitar')))));
  return section('templates', 'Plantillas activas', null, [h('button', { class: 'primary', onclick: () => marketplace('templates') }, '+ Plantilla')], body);
}

function renderKind(d, kind, title, single) {
  const list = d.resources[kind];
  const isMcp = kind === 'mcps';
  const tools = [];
  if (isMcp && list.length) tools.push(h('button', { onclick: verifyMcps }, 'Verificar'));
  tools.push(h('button', { onclick: () => newLocalModal(kind, single) }, 'Nuevo local'));
  tools.push(h('button', { class: 'primary', onclick: () => marketplace(kind) }, `+ ${single[0].toUpperCase()}${single.slice(1)}`));
  const body = !list.length
    ? h('div', { class: 'empty' }, h('b', {}, `Sin ${title.toLowerCase()}`), ' · Añádelos desde el marketplace o crea uno local.')
    : h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Nombre', 'Descripción', 'Origen', isMcp ? 'Estado' : null, ''].filter((x) => x !== null).map((t) => h('th', {}, t)))),
      h('tbody', {}, list.map((r) => {
        const st = state.mcpStatus[r.name];
        return h('tr', {},
          h('td', {}, h('b', {}, r.name), r.fromTemplate ? [' ', tag('TEMPLATE')] : null, r.missing ? [' ', tag('NO ENCONTRADO', 'err')] : null),
          h('td', { class: 'desc' }, r.description, isMcp && r.data ? h('div', { class: 'mono' }, r.data.url || [r.data.command, ...(r.data.args || [])].join(' ')) : null),
          h('td', { class: 'mono' }, r.origin),
          isMcp ? h('td', {}, st ? (st === 'pending' ? tag('…', 'plain') : h('span', { title: st.detail || '' }, tag(st.status === 'connected' ? 'CONNECTED' : st.status.toUpperCase(), st.status === 'connected' ? 'ok' : st.status === 'auth' ? 'warn' : 'err'))) : tag('—', 'plain')) : null,
          h('td', { class: 'actions' },
            (kind === 'agents' || kind === 'prompts') && !r.missing ? [h('button', { class: 'small', disabled: !d.installed, title: d.installed ? '' : 'Instala primero la configuración', onclick: () => invokeModal(kind, r.name, r.description) }, kind === 'agents' ? 'Invocar' : 'Lanzar'), ' '] : null,
            r.fromTemplate ? h('span', { class: 'muted', title: 'Quita la plantilla para eliminarlo' }, '—') : h('button', { class: 'small danger', onclick: async () => {
            await act(() => api('DELETE', wsUrl(`/resources/${kind}/${encodeURIComponent(r.name)}`)), `${r.name} eliminado`); reload();
          } }, 'Quitar')),
        );
      }))));
  return section(kind, title, null, tools, body);
}

/* ---------------- herramientas (scripts) ---------------- */
async function loadTools() {
  if (!state.data?.resources.tools.length) { state.tools = []; return; }
  const ws = state.ws;
  try { const t = await api('GET', wsUrl('/tools')); if (ws === state.ws) { state.tools = t; renderTools(); } } catch (e) { toast(e.message, 'error'); }
}

/** Lee una respuesta ndjson y vuelca cada línea en un log. */
async function streamInto(url, body, log) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: JSON.stringify(body || {}) });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || `HTTP ${res.status}`); }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', last = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) {
      if (!l) continue;
      const ev = JSON.parse(l);
      if (ev.done) { last = ev; continue; }
      log.append(h('div', { class: ev.stream === 'stderr' ? 'warn' : ev.stream === 'info' ? 'muted' : '' }, ev.line || ev.msg || ' '));
      log.scrollTop = log.scrollHeight;
    }
  }
  if (last) log.append(h('div', { class: last.ok ? 'success' : 'error' }, last.ok ? '✔ Completado' : `✖ Falló (exit ${last.code ?? '?'}${last.timedOut ? ', timeout' : ''})`));
  return last;
}

function runToolModal(title, intro, url, body) {
  const log = h('div', { class: 'log', style: 'min-height:120px' });
  const closeBtn = h('button', { value: 'close', disabled: true }, 'Cerrar');
  modal(title, h('div', {}, intro, log), { wide: true, foot: [closeBtn], onClose: () => loadTools() });
  streamInto(url, body, log).catch((e) => log.append(h('div', { class: 'error' }, e.message))).finally(() => { closeBtn.disabled = false; });
}

async function toolAction(t, action) {
  const info = await act(() => api('GET', wsUrl(`/tools/${encodeURIComponent(t.name)}`)));
  const cmd = info.commands[action];
  const verb = { install: 'Instalar', update: 'Actualizar', uninstall: 'Desinstalar' }[action];
  if (!confirm(`${verb} ${t.name} ejecutará en tu máquina:\n\n${cmd}\n\n¿Continuar?`)) return;
  runToolModal(`${verb} · ${t.name}`, h('p', { class: 'muted' }, t.scope === 'global' ? 'Herramienta global: se instala para toda la máquina.' : 'Herramienta del workspace.'), wsUrl(`/tools/${encodeURIComponent(t.name)}/action`), { action });
}

async function toolGoals(t, info) {
  info = info || await act(() => api('GET', wsUrl(`/tools/${encodeURIComponent(t.name)}`)));
  const body = h('div');
  for (const g of info.goals) {
    const inputs = {};
    const form = h('div', { class: 'form', style: 'margin:8px 0' }, g.inputs.map((i) => {
      const el = h('input', { value: i.default ?? '', placeholder: i.description || '', required: i.required });
      inputs[i.name] = el;
      return [h('label', {}, i.name, i.required ? ' *' : ''), el, i.description ? h('div', { class: 'hint' }, i.description) : null];
    }));
    body.append(h('div', { class: 'card', style: 'margin-bottom:10px' },
      h('div', { class: 'title' }, g.name),
      h('div', { class: 'meta' }, g.description),
      h('div', { class: 'meta mono' }, g.run || '(sin comando para esta plataforma)'),
      g.inputs.length ? form : null,
      h('div', { class: 'row' }, h('div', { class: 'spacer' }), h('button', { type: 'button', class: 'primary small', disabled: !g.run, onclick: () => {
        const vals = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value]).filter(([, v]) => v !== ''));
        runToolModal(`${t.name} · ${g.name}`, h('p', { class: 'muted mono' }, Object.entries(vals).map(([k, v]) => `${k}=${v}`).join('  ')), wsUrl(`/tools/${encodeURIComponent(t.name)}/goals/${encodeURIComponent(g.name)}`), { inputs: vals });
      } }, 'Ejecutar ▸'))));
  }
  if (!info.goals.length) body.append(h('p', { class: 'muted' }, 'Esta herramienta no define goals.'));
  modal(`Goals · ${t.name}`, body, { wide: true });
}

async function toolInfo(t) {
  const info = await act(() => api('GET', wsUrl(`/tools/${encodeURIComponent(t.name)}`)));
  const cfg = h('textarea', { rows: 4, spellcheck: 'false' }, JSON.stringify(info.config, null, 2));
  modal(`Herramienta · ${t.name}`, h('div', {},
    h('p', {}, info.description),
    h('div', { class: 'form', style: 'grid-template-columns:120px 1fr' },
      h('div', { class: 'label' }, 'Versión'), h('div', { class: 'mono' }, info.version || '—'),
      h('div', { class: 'label' }, 'Alcance'), h('div', {}, tag(info.scope.toUpperCase(), 'plain')),
      h('div', { class: 'label' }, 'Origen'), h('div', { class: 'mono' }, info.origin),
      h('div', { class: 'label' }, 'Carpeta'), h('div', { class: 'mono' }, info.dir),
      h('div', { class: 'label' }, 'Registro'), h('div', { class: 'mono' }, info.registry)),
    h('h3', { class: 'label', style: 'margin-top:14px' }, 'Comandos'),
    h('table', {}, h('tbody', {}, Object.entries(info.commands).map(([a, c]) => h('tr', {}, h('td', {}, tag(a, 'plain')), h('td', { class: 'mono' }, c ?? '(no disponible en esta plataforma)'))))),
    h('h3', { class: 'label', style: 'margin-top:14px' }, 'Configuración (JSON)'), cfg,
    h('p', { class: 'muted' }, 'Disponible en los comandos como {{config.clave}} y en el entorno como NECO_CONFIG_CLAVE.')), {
    wide: true,
    foot: [h('button', { value: 'cancel' }, 'Cerrar'), h('button', { type: 'button', onclick: () => toolGoals(t, info) }, 'Goals'), h('button', { type: 'button', class: 'primary', onclick: async () => {
      let parsed;
      try { parsed = JSON.parse(cfg.value || '{}'); } catch { toast('JSON inválido', 'error'); return; }
      await act(() => api('PUT', wsUrl(`/tools/${encodeURIComponent(t.name)}/config`), { config: parsed }), 'Configuración guardada');
      closeModal(); reload();
    } }, 'Guardar config')],
  });
}

function renderTools() {
  const slot = document.getElementById('tools-slot');
  if (!slot) return;
  const list = state.data.resources.tools;
  const states = Object.fromEntries((state.tools || []).map((t) => [t.name, t]));
  const STATUS = { installed: ['INSTALLED', 'ok'], missing: ['MISSING', 'warn'] };
  const HEALTH = { healthy: ['HEALTHY', 'ok'], unhealthy: ['UNHEALTHY', 'err'], unknown: ['—', 'plain'] };
  const body = !list.length
    ? h('div', { class: 'empty' }, h('b', {}, 'Sin herramientas'), ' · Scripts con ciclo de vida (install, update, health) y goals ejecutables.')
    : h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Nombre', 'Descripción', 'Origen', 'Estado', 'Health', 'Alcance', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, list.map((r) => {
        const st = states[r.name];
        const t = { name: r.name, scope: st?.scope || '' };
        const acts = st?.actions || [];
        return h('tr', {},
          h('td', {}, h('button', { class: 'link', onclick: () => toolInfo(t) }, h('b', {}, r.name)), r.fromTemplate ? [' ', tag('TEMPLATE')] : null, r.missing ? [' ', tag('NO ENCONTRADO', 'err')] : null),
          h('td', { class: 'desc' }, r.description, st?.goals?.length ? h('div', { class: 'mono' }, `goals: ${st.goals.map((g) => g.name).join(', ')}`) : null),
          h('td', { class: 'mono' }, r.origin),
          h('td', {}, st ? h('span', { title: st.statusDetail || '' }, tag(...(STATUS[st.status] || [st.status, 'plain']))) : tag('…', 'plain')),
          h('td', {}, st ? h('span', { title: st.healthDetail || '' }, tag(...(HEALTH[st.health] || [st.health, 'plain']))) : tag('…', 'plain')),
          h('td', {}, st ? tag(st.scope.toUpperCase(), 'plain') : ''),
          h('td', { class: 'actions' },
            st?.status === 'missing' && acts.includes('install') ? h('button', { class: 'small primary', onclick: () => toolAction(t, 'install') }, 'Instalar') : null,
            st?.status === 'installed' && acts.includes('update') ? h('button', { class: 'small', onclick: () => toolAction(t, 'update') }, 'Actualizar') : null,
            ' ',
            st?.goals?.length ? h('button', { class: 'small', onclick: () => toolGoals(t) }, 'Goals') : null,
            ' ',
            h('button', { class: 'small ghost', title: 'Más opciones', onclick: () => toolMenu(t, st, r) }, '⋯')),
        );
      }))));
  slot.replaceChildren(section('tools', 'Herramientas (scripts)', 'Herramientas con ciclo de vida install / update / health y goals ejecutables.', [
    list.length ? h('button', { onclick: () => { state.tools = null; renderTools(); loadTools(); } }, 'Comprobar') : null,
    h('button', { onclick: () => newLocalModal('tools', 'herramienta') }, 'Nueva local'),
    h('button', { class: 'primary', onclick: () => marketplace('tools') }, '+ Herramienta'),
  ], body));
}

function toolMenu(t, st, r) {
  const acts = st?.actions || [];
  const items = [
    ['Detalles y configuración', () => toolInfo(t)],
    acts.includes('health') && ['Health check', async () => { const x = await act(() => api('POST', wsUrl(`/tools/${encodeURIComponent(t.name)}/health`))); toast(`${t.name}: ${x.health.toUpperCase()} · ${x.detail}`, x.health === 'unhealthy' ? 'error' : ''); loadTools(); }],
    acts.includes('install') && ['Instalar / reinstalar', () => toolAction(t, 'install')],
    acts.includes('update') && ['Actualizar', () => toolAction(t, 'update')],
    acts.includes('uninstall') && st?.status === 'installed' && ['Desinstalar', () => toolAction(t, 'uninstall')],
    !r.fromTemplate && ['Quitar del workspace', async () => { await act(() => api('DELETE', wsUrl(`/resources/tools/${encodeURIComponent(t.name)}`)), `${t.name} quitada`); reload(); }],
  ].filter(Boolean);
  modal(t.name, h('div', { class: 'list' }, items.map(([label, fn]) => h('button', { type: 'button', onclick: () => { closeModal(); setTimeout(fn, 0); } }, label))));
}

async function verifyMcps() {
  for (const r of state.data.resources.mcps) state.mcpStatus[r.name] = 'pending';
  renderMain();
  try {
    const res = await api('POST', wsUrl('/mcps/verify'));
    for (const r of res) state.mcpStatus[r.name] = r;
  } catch (e) { toast(e.message, 'error'); }
  renderMain();
}

function newLocalModal(kind, single) {
  formModal(`Nuevo ${single} local`, [
    { name: 'name', label: 'Nombre', required: true, placeholder: 'mi-recurso' },
    { name: 'description', label: 'Descripción', placeholder: 'Para qué sirve (el asistente la usa para decidir cuándo aplicarlo)' },
    ...(['hooks', 'mcps', 'tools'].includes(kind) ? [] : [{ name: 'body', label: 'Contenido', type: 'textarea', rows: 10, placeholder: 'Markdown con las instrucciones' }]),
  ], 'Crear', async (v) => {
    const r = await api('POST', wsUrl(`/resources/${kind}/new`), v);
    toast(`Creado ${r.file}`);
    reload();
  });
}

/* ---------------- marketplace ---------------- */
async function marketplace(kind = '') {
  const q = h('input', { placeholder: 'Buscar…', style: 'flex:1' });
  const kindSel = h('select', {}, h('option', { value: '' }, 'Todos'), h('option', { value: 'templates', selected: kind === 'templates' }, 'Plantillas'), KINDS.map(([k, t]) => h('option', { value: k, selected: k === kind }, t)));
  const list = h('div', { class: 'list' });
  const preview = h('div', {}, h('p', { class: 'muted' }, 'Selecciona un elemento para ver su contenido.'));
  const sources = h('div', { class: 'muted', style: 'margin-top:10px' });
  const search = async (refresh) => {
    const items = await act(() => api('GET', wsUrl(`/marketplace?q=${encodeURIComponent(q.value)}&kind=${kindSel.value}${refresh ? '&refresh=1' : ''}`)));
    list.replaceChildren();
    let last = '';
    for (const it of items) {
      if (it.kind !== last) { list.append(h('div', { class: 'kindhdr' }, it.kind === 'templates' ? 'Plantillas' : KINDS.find((k) => k[0] === it.kind)?.[1])); last = it.kind; }
      const btn = h('button', { type: 'button', onclick: () => show(it, btn) }, h('div', {}, h('b', {}, it.name), ' ', h('span', { class: 'muted mono' }, it.source)), h('div', { class: 'desc muted' }, it.description));
      list.append(btn);
    }
    if (!items.length) list.append(h('div', { class: 'empty', style: 'padding:10px' }, 'Sin resultados'));
  };
  const isActive = (it) => it.kind === 'templates' ? state.data.templates.some((t) => t.ref === it.ref) : state.data.resources[it.kind]?.some((r) => r.name === it.name);
  const show = async (it, btn) => {
    list.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const p = await act(() => api('GET', wsUrl(`/marketplace/item?kind=${it.kind}&name=${encodeURIComponent(it.name)}&source=${encodeURIComponent(it.source)}`)));
    const active = isActive(it);
    preview.replaceChildren(
      h('div', { class: 'toolbar' }, h('b', {}, it.name), tag(it.kind === 'templates' ? 'plantilla' : it.kind, 'plain'), h('span', { class: 'muted mono' }, it.source), h('div', { class: 'spacer' }),
        h('button', { type: 'button', class: 'primary', disabled: active, onclick: async (e) => {
          e.target.disabled = true;
          if (it.kind === 'templates') await act(() => api('POST', wsUrl('/templates'), { ref: it.ref }), `Plantilla ${it.name} añadida`);
          else await act(() => api('POST', wsUrl(`/resources/${it.kind}/${encodeURIComponent(it.name)}`), { from: it.source }), `${it.name} añadido`);
          await reload();
          e.target.textContent = 'Añadido';
        } }, active ? 'Ya activo' : 'Añadir al workspace')),
      h('pre', { class: 'code' }, p?.text || ''));
  };
  const renderSources = () => sources.replaceChildren(h('span', {}, 'Marketplaces: ', state.data.marketplace.map((m) => [h('span', { class: 'mono' }, m), m === 'builtin' ? null : h('button', { type: 'button', class: 'link', title: 'Quitar', onclick: async () => { await act(() => api('DELETE', wsUrl(`/marketplaces?ref=${encodeURIComponent(m)}`))); await reload(); renderSources(); search(); } }, ' ✕'), ' · ']),
    h('button', { type: 'button', class: 'link', onclick: async () => {
      const ref = prompt('Marketplace (ruta local, github:org/repo o URL git):');
      if (!ref) return;
      await act(() => api('POST', wsUrl('/marketplaces'), { ref }), 'Marketplace añadido');
      await reload(); renderSources(); search();
    } }, '+ añadir marketplace')));
  q.addEventListener('input', () => search());
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  kindSel.addEventListener('change', () => search());
  modal('Marketplace', h('div', {},
    h('div', { class: 'toolbar' }, q, kindSel, h('button', { type: 'button', onclick: () => search(true) }, 'Actualizar')),
    h('div', { class: 'split' }, list, preview), sources), { wide: true });
  renderSources();
  search();
  setTimeout(() => q.focus(), 30);
}

/* ---------------- footer actions ---------------- */
$('#btn-install').addEventListener('click', async () => {
  const log = h('div', { class: 'log' });
  const closeBtn = h('button', { value: 'close', disabled: true }, 'Cerrar');
  modal('Instalar configuración', h('div', {}, h('p', { class: 'muted' }, `Generando el runtime del workspace ${state.ws}…`), log), { foot: [closeBtn], onClose: reload });
  try {
    const res = await fetch(wsUrl('/install'), { method: 'POST', headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: '{}' });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) {
        if (!l) continue;
        const ev = JSON.parse(l);
        if (ev.msg) { log.append(h('div', { class: ev.level }, ev.msg)); log.scrollTop = log.scrollHeight; }
        if (ev.done && ev.result) log.append(h('div', { class: 'muted' }, `Runtime: ${ev.result.runtime}`));
      }
    }
  } catch (e) { log.append(h('div', { class: 'error' }, e.message)); }
  closeBtn.disabled = false;
});

$('#btn-config').addEventListener('click', async () => {
  const r = await act(() => api('GET', wsUrl('/manifest')));
  const ta = h('textarea', { rows: 26, spellcheck: 'false' }, r.yaml);
  const resolved = h('pre', { class: 'code', style: 'display:none' }, r.resolved);
  const tabBtn = h('button', { type: 'button', onclick: () => {
    const showRes = resolved.style.display === 'none';
    resolved.style.display = showRes ? '' : 'none'; ta.style.display = showRes ? 'none' : '';
    tabBtn.textContent = showRes ? 'Editar manifiesto' : 'Ver resuelto (con herencia)';
  } }, 'Ver resuelto (con herencia)');
  modal(`Configuración · ${r.path}`, h('div', {}, h('div', { class: 'toolbar' }, tabBtn), ta, resolved), {
    wide: true,
    foot: [h('button', { value: 'cancel' }, 'Cerrar'), h('button', { class: 'primary', type: 'button', onclick: async () => {
      await act(() => api('PUT', wsUrl('/manifest'), { yaml: ta.value }), 'Manifiesto guardado');
      closeModal(); reload();
    } }, 'Guardar')],
  });
});

$('#btn-files').addEventListener('click', async () => {
  const r = await act(() => api('GET', wsUrl('/files')));
  const viewer = h('div', {}, h('p', { class: 'muted' }, r.installed ? 'Selecciona un fichero.' : 'Aún no se ha instalado este workspace.'));
  const list = h('div', { class: 'list' }, r.files.map((f) => {
    const b = h('button', { type: 'button', onclick: async () => {
      list.querySelectorAll('button').forEach((x) => x.classList.remove('active')); b.classList.add('active');
      const c = await act(() => api('GET', wsUrl(`/file?path=${encodeURIComponent(f)}`)));
      viewer.replaceChildren(h('div', { class: 'toolbar mono' }, f), h('pre', { class: 'code' }, c.content));
    } }, h('span', { class: 'mono' }, f));
    return b;
  }));
  modal(`Ficheros generados · ${r.files.length}`, h('div', {}, h('p', { class: 'muted mono' }, r.runtime), h('div', { class: 'split' }, list, viewer)), { wide: true });
});

$('#btn-diagnostics').addEventListener('click', () => {
  modal('Diagnóstico', h('ul', {}, state.data.warnings.map((w) => h('li', {}, w))));
});
$('#btn-marketplace').addEventListener('click', () => marketplace());

/* ---------------- vista de cambios ---------------- */
async function renderChanges(repo) {
  const repos = state.data.repos.map((r) => r.name);
  repo = repo || repos[0];
  const main = $('#main');
  const idx = repos.indexOf(repo);
  const nav = (i) => go(`/workspace/${encodeURIComponent(state.ws)}/changes?repo=${encodeURIComponent(repos[(i + repos.length) % repos.length])}`);
  const head = h('div', { class: 'toolbar' },
    h('button', { onclick: () => go(`/workspace/${encodeURIComponent(state.ws)}#repositories`) }, '← Volver'),
    h('h2', { class: 'label', style: 'margin:0 8px' }, 'Cambios del workspace'),
    h('button', { onclick: () => nav(idx - 1), disabled: repos.length < 2, 'aria-label': 'Repositorio anterior' }, '‹'),
    h('select', { 'aria-label': 'Repositorio', onchange: (e) => nav(repos.indexOf(e.target.value)) }, repos.map((r) => h('option', { selected: r === repo }, r))),
    h('button', { onclick: () => nav(idx + 1), disabled: repos.length < 2, 'aria-label': 'Repositorio siguiente' }, '›'));
  if (!repo) { main.replaceChildren(head, h('p', { class: 'empty' }, 'No hay repositorios.')); return; }
  main.replaceChildren(head, h('p', { class: 'muted' }, 'Cargando…'));
  const ch = await act(() => api('GET', wsUrl(`/repos/${encodeURIComponent(repo)}/changes`)));
  const diffEl = h('div', { class: 'diff' });
  for (const line of (ch.diff || '').split('\n')) {
    const cls = line.startsWith('diff --git') ? 'file' : line.startsWith('@@') ? 'hunk' : line.startsWith('+') && !line.startsWith('+++') ? 'add' : line.startsWith('-') && !line.startsWith('---') ? 'del' : '';
    diffEl.append(h('div', { class: cls }, line || ' '));
  }
  main.replaceChildren(head, h('div', { class: 'split' },
    h('div', { class: 'list' }, h('div', { class: 'kindhdr' }, 'Ficheros cambiados'), ch.files.length ? ch.files.map((f) => h('div', { style: 'padding:5px 10px;border-bottom:1px solid var(--border)' }, tag(f.status || '?', 'plain'), ' ', h('span', { class: 'mono' }, f.file))) : h('div', { class: 'empty', style: 'padding:10px' }, 'Sin cambios')),
    ch.diff ? diffEl : h('p', { class: 'muted' }, ch.files.length ? 'Solo hay ficheros sin seguimiento.' : 'Sin cambios.')));
}

/* ---------------- terminal integrada ---------------- */
const term = { tabs: new Map(), active: null, mods: null, drawer: $('#termdrawer') };
const LAUNCH_KEY = 'neco-launch-mode';
const launchMode = () => localStorage.getItem(LAUNCH_KEY) || 'integrated';

function launchButton(a, d) {
  const disabled = !a.active || !d.installed;
  const title = d.installed ? `Lanzar ${a.name} (${launchMode() === 'integrated' ? 'terminal integrada' : 'terminal externa'})` : 'Instala primero la configuración';
  return h('span', { class: 'launch-group' },
    h('button', { class: 'small', disabled, title, onclick: () => launchAssistant(a, launchMode()) }, 'Lanzar ▸'),
    h('button', { class: 'small', disabled, title: `Elegir cómo lanzar ${a.name}`, 'aria-label': `Elegir cómo lanzar ${a.name}`, onclick: () => {
      const choose = (mode) => { localStorage.setItem(LAUNCH_KEY, mode); closeModal(); launchAssistant(a, mode); renderMain(); };
      modal(`Lanzar ${a.name}`, h('div', { class: 'list' },
        h('button', { type: 'button', onclick: () => choose('integrated') }, h('b', {}, 'Terminal integrada'), h('div', { class: 'desc muted' }, 'Dentro de esta consola, en el runtime del workspace. Sigue viva aunque recargues la página.')),
        h('button', { type: 'button', onclick: () => choose('external') }, h('b', {}, 'Terminal externa'), h('div', { class: 'desc muted' }, 'Abre una ventana de terminal del sistema en el runtime.'))),
      );
    } }, '⌄'));
}

async function launchAssistant(a, mode) {
  if (mode === 'external') return act(() => api('POST', wsUrl(`/assistants/${a.id}/launch`), { mode }), `${a.name} lanzado en una terminal externa`);
  const s = await act(() => api('POST', wsUrl(`/assistants/${a.id}/launch`), { mode: 'integrated', ...termSize() }));
  showTerminal(true);
  await openTab(s);
}

function termSize() {
  const body = $('#term-body');
  const w = body.clientWidth || 900, hgt = body.clientHeight || 300;
  return { cols: Math.max(40, Math.floor((w - 16) / 8.4)), rows: Math.max(8, Math.floor((hgt - 12) / 17)) };
}

async function xtermMods() {
  if (!term.mods) {
    const [x, f] = await Promise.all([import('/vendor/xterm/lib/xterm.mjs'), import('/vendor/xterm-fit/lib/addon-fit.mjs')]);
    term.mods = { Terminal: x.Terminal, FitAddon: f.FitAddon };
  }
  return term.mods;
}

function xtermTheme() {
  return document.documentElement.dataset.theme === 'dark'
    ? { background: '#111111', foreground: '#e8e8e3', cursor: '#67c6dc', selectionBackground: '#2c4a52' }
    : { background: '#fbfbf9', foreground: '#1c1c1a', cursor: '#0e7490', selectionBackground: '#bfe3ec', black: '#1c1c1a', white: '#6b6b66', brightWhite: '#3a3a36', yellow: '#a16207', brightYellow: '#a16207' };
}

function showTerminal(open) {
  term.drawer.hidden = !open;
  document.body.classList.toggle('term-open', open);
  $('#btn-terminal').setAttribute('aria-expanded', String(open));
  localStorage.setItem('neco-term-open', open ? '1' : '0');
  if (open) {
    $('#term-mode').textContent = state.info.terminal.mode === 'pty' ? '' : 'modo básico (sin PTY)';
    if (!term.tabs.size) $('#term-body').replaceChildren(h('div', { class: 'term-empty' }, 'Sin terminales abiertas. Crea una con "+ Runtime" o lanza un asistente.'));
    requestAnimationFrame(() => term.tabs.get(term.active)?.fit());
  }
}

async function newTerminal(cwd) {
  const s = await act(() => api('POST', '/api/terminals', { workspace: state.ws, cwd, ...termSize() }));
  showTerminal(true);
  await openTab(s);
}

async function openTab(s) {
  if (term.tabs.has(s.id)) return activateTab(s.id);
  const { Terminal, FitAddon } = await xtermMods();
  $('#term-body').querySelector('.term-empty')?.remove();
  const pane = h('div', { class: 'term-pane', role: 'tabpanel' });
  $('#term-body').append(pane);
  const xt = new Terminal({ cursorBlink: true, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 13, scrollback: 5000, theme: xtermTheme(), allowProposedApi: false });
  const fit = new FitAddon();
  xt.loadAddon(fit);
  xt.open(pane);
  const title = h('span', { class: 't-title' }, s.title);
  const tabBtn = h('span', { class: 'term-tab', role: 'tab', tabindex: '0', 'aria-selected': 'false', onclick: () => activateTab(s.id),
    onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activateTab(s.id); } },
    ondblclick: async () => { const t = prompt('Nombre de la terminal', title.textContent); if (t) { await api('PUT', `/api/terminals/${s.id}`, { title: t }); title.textContent = t; } } },
  title, h('button', { class: 't-close', title: 'Cerrar terminal', 'aria-label': `Cerrar ${s.title}`, onclick: (e) => { e.stopPropagation(); closeTab(s.id); } }, '✕'));
  $('#term-tabs').append(tabBtn);

  const tab = { id: s.id, xt, pane, tabBtn, ws: null, exited: false, retries: 0,
    fit: () => { if (pane.hidden || term.drawer.hidden) return; try { fit.fit(); tab.sendResize(); } catch { /* aún sin tamaño */ } },
    sendResize: () => { if (tab.ws?.readyState === 1) tab.ws.send(JSON.stringify({ type: 'resize', cols: xt.cols, rows: xt.rows })); },
  };
  term.tabs.set(s.id, tab);
  xt.onData((data) => { if (tab.ws?.readyState === 1) tab.ws.send(JSON.stringify({ type: 'input', data })); });
  connectTab(tab);
  activateTab(s.id);
}

function connectTab(tab) {
  const url = `ws://${location.host}/api/terminal/${tab.id}?token=${encodeURIComponent(state.info.terminal.token)}`;
  const ws = new WebSocket(url);
  tab.ws = ws;
  let first = true;
  ws.onopen = () => { tab.retries = 0; tab.sendResize(); };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'output') {
      if (first && msg.data.length > 1000) tab.xt.reset();
      first = false;
      tab.xt.write(msg.data);
    } else if (msg.type === 'exit') {
      tab.exited = true;
      tab.tabBtn.classList.add('exited');
      tab.xt.write(`\r\n\x1b[2m[proceso terminado${msg.code != null ? ` con código ${msg.code}` : ''} · cierra la pestaña o abre otra terminal]\x1b[0m\r\n`);
    }
  };
  ws.onclose = () => {
    if (tab.exited || !term.tabs.has(tab.id) || tab.retries > 5) return;
    tab.retries++;
    setTimeout(() => term.tabs.has(tab.id) && connectTab(tab), 600 * tab.retries);
  };
}

function activateTab(id) {
  term.active = id;
  for (const [tid, t] of term.tabs) {
    const on = tid === id;
    t.pane.hidden = !on;
    t.tabBtn.setAttribute('aria-selected', String(on));
  }
  const t = term.tabs.get(id);
  if (t) requestAnimationFrame(() => { t.fit(); t.xt.focus(); });
}

async function closeTab(id) {
  const t = term.tabs.get(id);
  if (!t) return;
  if (!t.exited && !confirm('¿Cerrar la terminal? Se terminará el proceso que esté ejecutando.')) return;
  term.tabs.delete(id);
  try { t.ws?.close(); } catch { /* ignore */ }
  t.xt.dispose(); t.pane.remove(); t.tabBtn.remove();
  api('DELETE', `/api/terminals/${id}`).catch(() => {});
  const next = [...term.tabs.keys()].pop();
  if (next) activateTab(next); else showTerminal(true);
}

async function restoreTerminals() {
  const list = await api('GET', '/api/terminals').catch(() => []);
  for (const s of list) await openTab(s);
  if (list.length && localStorage.getItem('neco-term-open') !== '0') showTerminal(true);
  else if (!list.length && localStorage.getItem('neco-term-open') === '1') showTerminal(true);
}

$('#btn-terminal').addEventListener('click', () => showTerminal(term.drawer.hidden));
$('#term-hide').addEventListener('click', () => showTerminal(false));
$('#term-new').addEventListener('click', () => newTerminal('runtime'));
$('#term-new-root').addEventListener('click', () => newTerminal('root'));
$('#term-max').addEventListener('click', () => { term.drawer.classList.toggle('max'); requestAnimationFrame(() => term.tabs.get(term.active)?.fit()); });
window.addEventListener('resize', () => term.tabs.get(term.active)?.fit());
{
  const saved = Number(localStorage.getItem('neco-term-h'));
  if (saved) document.documentElement.style.setProperty('--term-h', `${saved}px`);
  $('#term-resize').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const move = (ev) => {
      const hgt = Math.min(window.innerHeight - 140, Math.max(140, window.innerHeight - ev.clientY - 53));
      document.documentElement.style.setProperty('--term-h', `${hgt}px`);
      localStorage.setItem('neco-term-h', String(Math.round(hgt)));
      term.tabs.get(term.active)?.fit();
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}
new MutationObserver(() => { for (const t of term.tabs.values()) t.xt.options.theme = xtermTheme(); })
  .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/* ---------------- config sync ---------------- */
const SYNC = {
  'not-configured': ['SIN CONFIGURAR', 'plain'], unpublished: ['SIN PUBLICAR', 'warn'], conflict: ['CONFLICTO', 'err'], 'local-changes': ['CAMBIOS LOCALES', 'warn'],
  diverged: ['DIVERGED', 'err'], ahead: ['AHEAD', 'warn'], behind: ['BEHIND', 'warn'], 'in-sync': ['IN SYNC', 'ok'], checking: ['CHECKING', 'plain'],
};
function syncTag(st) { const [l, c] = SYNC[st] || [st, 'plain']; return tag(l, c); }
function paintSyncTag() {
  const t = $('#sync-tag');
  const st = state.sync?.status || 'checking';
  const [l, c] = SYNC[st] || [st, 'plain'];
  t.textContent = l; t.className = `tag ${c}`;
}
async function refreshSync(doFetch) {
  if (doFetch && state.sync) { state.sync = { ...state.sync, status: 'checking' }; paintSyncTag(); }
  try { state.sync = await api('GET', `/api/sync${doFetch ? '?fetch=1' : ''}`); } catch (e) { state.sync = { status: 'error' }; }
  paintSyncTag();
  return state.sync;
}
$('#btn-sync').addEventListener('click', () => syncPanel());

async function syncPanel() {
  const st = await refreshSync(true);
  const body = h('div');
  const after = async (msg) => { if (msg) toast(msg); await refreshSync(false); await reload(); syncPanel(); };

  if (st.status === 'not-configured') {
    const remote = h('input', { placeholder: 'https://github.com/org/app.git · git@… · ruta local', value: st.remote || '' });
    const branch = h('input', { value: st.branch || 'necodemicon' });
    const mode = h('select', {}, h('option', { value: 'push' }, 'push (publica directamente en la rama)'), h('option', { value: 'pull-request', selected: st.mode === 'pull-request' }, 'pull-request (rama + PR)'));
    const btn = h('button', { class: 'primary', type: 'button', onclick: async () => {
      btn.disabled = true;
      try {
        const r = await api('POST', '/api/sync/setup', { remote: remote.value.trim(), branch: branch.value.trim() || 'necodemicon', mode: mode.value });
        await after(r.action === 'publish' ? 'PUBLISH: configuración publicada' : `PULL: configuración del equipo descargada (copia local en ${r.backup})`);
      } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
    } }, 'Configurar');
    body.append(
      h('p', {}, 'La configuración del equipo (', h('span', { class: 'mono' }, '.necodemicon/'), ') se guarda en una rama dedicada del repositorio de la aplicación. Si la rama no existe se ', h('b', {}, 'publica'), ' la configuración local; si existe, se ', h('b', {}, 'descarga'), ' la del equipo.'),
      h('div', { class: 'form' }, h('label', {}, 'Repositorio'), remote, h('label', {}, 'Rama'), branch, h('label', {}, 'Modo'), mode));
    modal('Config sync', body, { foot: [h('button', { value: 'cancel' }, 'Cancelar'), btn] });
    setTimeout(() => remote.focus(), 30);
    return;
  }

  const run = (label, fn, cls = '') => h('button', { type: 'button', class: cls, onclick: async (e) => {
    e.target.disabled = true;
    try { await fn(); } catch (err) { toast(err.message, 'error'); e.target.disabled = false; }
  } }, label);
  const kv = (k, v) => [h('div', { class: 'label' }, k), h('div', { class: 'mono' }, v)];
  body.append(h('div', { class: 'form', style: 'grid-template-columns:120px 1fr;margin-bottom:14px' },
    h('div', { class: 'label' }, 'Estado'), h('div', {}, syncTag(st.status), st.fetched === false ? h('span', { class: 'muted' }, '  (fetch falló: estado posiblemente desactualizado)') : null),
    ...kv('Path', st.path), ...kv('Remote', st.remote || '—'), ...kv('Branch', st.branch), ...kv('Mode', st.mode),
    ...kv('Ahead/Behind', `${st.ahead}/${st.behind}`), ...kv('Último commit', st.lastCommit || '—')));

  if (st.status === 'conflict') {
    const editor = h('div');
    body.append(h('h3', { class: 'label' }, 'Conflictos'),
      h('p', { class: 'muted' }, 'Edita cada fichero quitando las marcas <<<<<<< ======= >>>>>>> y continúa el merge.'),
      h('div', { class: 'split', style: 'min-height:300px' },
        h('div', { class: 'list' }, st.conflicts.map((f) => h('button', { type: 'button', onclick: async () => {
          const r = await act(() => api('GET', `/api/sync/file?path=${encodeURIComponent(f)}`));
          const ta = h('textarea', { rows: 18, spellcheck: 'false' }, r.content);
          editor.replaceChildren(h('div', { class: 'toolbar' }, h('span', { class: 'mono' }, f), h('div', { class: 'spacer' }),
            h('button', { type: 'button', class: 'small primary', onclick: () => act(() => api('PUT', `/api/sync/file?path=${encodeURIComponent(f)}`, { content: ta.value }), 'Guardado') }, 'Guardar')), ta);
        } }, h('span', { class: 'mono' }, f)))),
        editor),
      h('div', { class: 'toolbar', style: 'margin-top:10px' },
        run('Continuar merge', async () => { await api('POST', '/api/sync/resolve', { op: 'continue' }); await after('Conflictos resueltos. Publica los cambios.'); }, 'primary'),
        run('Abortar merge', async () => { await api('POST', '/api/sync/resolve', { op: 'abort' }); await after('Merge cancelado'); }, 'danger')));
  }

  if (st.changes.length && st.status !== 'conflict') {
    body.append(h('h3', { class: 'label' }, `Cambios locales sin publicar (${st.changes.length})`),
      h('div', { class: 'list', style: 'max-height:160px' }, st.changes.map((c) => h('div', { style: 'padding:4px 10px;border-bottom:1px solid var(--border)' }, tag(c.status || '?', 'plain'), ' ', h('span', { class: 'mono' }, c.file)))),
      h('div', { class: 'toolbar', style: 'margin-top:6px' }, h('button', { type: 'button', class: 'link', onclick: async () => {
        const d = await act(() => api('GET', '/api/sync/diff'));
        const el = h('div', { class: 'diff', style: 'max-height:40vh' });
        for (const line of d.diff.split('\n')) el.append(h('div', { class: line.startsWith('+') && !line.startsWith('+++') ? 'add' : line.startsWith('-') && !line.startsWith('---') ? 'del' : line.startsWith('@@') ? 'hunk' : '' }, line || ' '));
        diffSlot.replaceChildren(el);
      } }, 'Ver diff')));
  }
  const diffSlot = h('div');
  body.append(diffSlot);

  const bb = st.branchBackup || [];
  body.append(h('h3', { class: 'label', style: 'margin-top:16px' }, 'Repository branch backup'),
    bb.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Workspace', 'Repo', 'Guardada', '', 'Actual'].map((t) => h('th', {}, t)))),
      h('tbody', {}, bb.map((b) => h('tr', {}, h('td', {}, b.workspace), h('td', {}, h('b', {}, b.repo), b.inherited ? [' ', tag('heredado', 'plain')] : null),
        h('td', { class: 'mono' }, b.saved || '—'), h('td', {}, '→'), h('td', { class: 'mono' }, b.differs ? tag(b.current, 'warn') : b.current))))) : h('p', { class: 'muted' }, 'No hay repositorios descargados.'));

  const msg = h('input', { placeholder: 'Mensaje (opcional)', style: 'flex:1;min-width:180px' });
  const canPublish = ['local-changes', 'ahead', 'unpublished'].includes(st.status);
  const strategy = h('select', { 'aria-label': 'Estrategia' }, h('option', { value: 'merge' }, 'Manual'), h('option', { value: 'ours' }, 'Priorizar local'), h('option', { value: 'theirs' }, 'Priorizar remoto'));
  const foot = [
    run('Update saved branches', async () => { const r = await api('POST', '/api/sync/update-saved-branches'); await after(`${r.changed.length} ramas guardadas`); }),
    run('Fetch and fast-forward', async () => { const r = await api('POST', '/api/sync/pull'); await after(r.updated ? 'Configuración actualizada. Instala para aplicar.' : 'Ya estaba al día'); }),
  ];
  if (st.status !== 'conflict' && st.behind > 0 && (st.ahead > 0 || st.changes.length > 0)) {
    foot.push(strategy, run('Resolve conflicts', async () => {
      const r = await api('POST', '/api/sync/resolve', { strategy: strategy.value });
      await after(r.conflicts?.length ? `Conflictos en ${r.conflicts.join(', ')}` : 'Integrado. Publica los cambios.');
    }));
  }
  body.append(h('div', { class: 'toolbar', style: 'margin-top:16px' }, msg,
    run(st.mode === 'pull-request' ? 'Publish (PR)' : 'Publish', async () => {
      const r = await api('POST', '/api/sync/publish', { message: msg.value.trim() || undefined });
      if (!r.published) { toast(r.reason); return after(); }
      if (r.prUrl) { modal('Pull request', h('div', {}, h('p', {}, `Rama ${r.branch} publicada.`), r.note ? h('p', { class: 'muted' }, r.note) : null, h('a', { href: r.prUrl, target: '_blank', rel: 'noopener' }, r.prUrl))); await refreshSync(false); return; }
      await after('Configuración publicada');
    }, canPublish ? 'primary' : '')));
  modal('Config sync', body, { wide: true, foot });
}

/* ---------------- arranque ---------------- */
(async () => {
  state.info = await api('GET', '/api/info');
  state.ws = null;
  refreshSync(false).then(() => refreshSync(true));
  restoreTerminals();
  if (location.pathname === '/' || !location.pathname.startsWith('/workspace/')) history.replaceState({}, '', `/workspace/${encodeURIComponent(state.info.defaultWorkspace)}`);
  route();
})();
