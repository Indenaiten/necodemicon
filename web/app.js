// Consola web de necodemicon (SPA sin build). Todo el texto se inserta con textContent.
// Siempre en 127.0.0.1: OpenCode y VS Code escuchan ahí y, con «localhost», sus cookies serían de otro sitio.
if (location.hostname === 'localhost') location.replace(location.href.replace('//localhost', '//127.0.0.1'));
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
    else if (f.type === 'checkbox') input = h('input', { type: 'checkbox', name: f.name, checked: !!f.value, style: 'justify-self:start' });
    else input = h('input', { name: f.name, value: f.value || '', placeholder: f.placeholder || '', required: f.required });
    inputs[f.name] = input;
    return [h('label', {}, f.label), input, f.hint ? h('div', { class: 'hint' }, f.hint) : null];
  }));
  const btn = h('button', { class: 'primary', type: 'button', onclick: async () => {
    const vals = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.type === 'checkbox' ? el.checked : el.value.trim()]));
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
  else if (VIEWS[r.view]) VIEWS[r.view]();
  else renderMain();
  paintNav();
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
  $('#project').replaceChildren(h('span', { class: 'name' }, state.data.name), h('span', { class: 'path', title: state.info.root }, state.info.root), h('a', { class: 'muted version-link', href: viewUrl('novedades'), title: 'Versión y novedades', onclick: (e) => { e.preventDefault(); go(viewUrl('novedades')); } }, `v${state.info.version}`));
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
  Promise.all([api('GET', '/api/dashboard'), api('GET', wsUrl('/doctor')).catch(() => []), api('GET', '/api/sessions').catch(() => []), api('GET', '/api/usage?days=30').catch(() => null), api('GET', wsUrl('/prs')).catch(() => []), api('GET', '/api/evals').catch(() => [])]).then(([{ planner, docs }, checks, sessions, usage, prs, evalList]) => {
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
      card('Uso de IA (30 días)', usage ? fmtUsd(usage.total.cost) : '—', usage ? `${usage.total.sessions} sesiones · ${fmtTok(usage.total.input + usage.total.output)} tokens${usage.total.costKnown ? '' : ' · parcial'}` : 'Tokens y coste por ticket',
        h('button', { class: 'small', onclick: () => usageModal() }, 'Detalle')),
      card('Ramas y PRs', prs.length, prs.length ? `${prs.filter((r) => r.prs.some((p) => p.state === 'OPEN')).length} con PR abierto` : 'neco work crea la rama del ticket',
        h('button', { class: 'small', onclick: () => prsModal() }, 'Ver'),
        h('button', { class: 'small', onclick: () => reviewModal() }, 'Revisar cambios')),
      card('Evaluaciones', evalList.length, evalList.length ? `${evalList.filter((e) => e.last && e.last.passed === e.last.total).length} en verde · ${evalList.filter((e) => !e.last).length} sin ejecutar` : 'neco eval new <nombre> --target agent:<a>',
        evalList.length ? h('button', { class: 'small', onclick: () => evalsModal(evalList) }, 'Ver') : null),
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

function evalsModal(list) {
  const detail = h('div');
  const show = async (name) => {
    const x = await act(() => api('GET', `/api/evals/${encodeURIComponent(name)}`));
    detail.replaceChildren(h('h4', {}, name), x.runs.length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Caso'), x.runs.map((r) => h('th', { class: 'mono', title: `${r.assistant} · recurso ${r.hash}` }, r.started.slice(5, 16).replace('T', ' '), h('div', { class: 'desc' }, `${r.assistant} · ${r.hash.slice(0, 7)}`))))),
      h('tbody', {}, x.cases.map((cs) => h('tr', {}, h('td', {}, cs), x.runs.map((r) => h('td', {}, r.results[cs] === undefined ? '—' : tag(r.results[cs] ? '✔' : '✖', r.results[cs] ? 'ok' : 'err')))))))) : h('p', { class: 'muted' }, 'Sin ejecuciones todavía.'));
  };
  modal('Evaluaciones de agentes y prompts', h('div', {},
    h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Eval', 'Evalúa', 'Casos', 'Última', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, list.map((e) => h('tr', {},
        h('td', {}, h('b', {}, e.name), h('div', { class: 'desc' }, e.description)),
        h('td', { class: 'mono' }, e.target), h('td', {}, String(e.cases)),
        h('td', {}, e.last ? [tag(`${e.last.passed}/${e.last.total}`, e.last.passed === e.last.total ? 'ok' : 'warn'), h('div', { class: 'desc' }, `${e.last.date.slice(0, 16).replace('T', ' ')} · ${e.last.assistant}`)] : '—'),
        h('td', {}, h('div', { class: 'row', style: 'gap:6px' },
          h('button', { class: 'small', onclick: () => show(e.name) }, 'Historial'),
          h('button', { class: 'small primary', onclick: () => runToolModal(`Eval ${e.name}`, h('p', { class: 'muted' }, 'Cada caso se ejecuta en una copia temporal del proyecto de prueba, sin interfaz.'), wsUrl(`/evals/${encodeURIComponent(e.name)}/run`), {}) }, 'Ejecutar')))))))),
    detail), { wide: true });
}

async function prsModal() {
  const body = h('div', {}, h('p', { class: 'muted' }, 'Consultando los PRs…'));
  modal('Ramas y PRs de los tickets', body, { wide: true, onClose: () => renderMain() });
  try {
    const l = await api('GET', wsUrl('/prs?refresh=1'));
    body.replaceChildren(l.length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Ticket', 'Rama', 'PRs', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, l.map((r) => h('tr', {},
        h('td', {}, h('b', {}, r.issue), r.done ? [' ', tag('fusionado', 'ok')] : null),
        h('td', { class: 'mono' }, r.branch),
        h('td', {}, r.prs.length ? r.prs.map((p) => h('div', {}, `${p.repo} · `, p.url ? h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer' }, p.number ? `#${p.number}` : 'enlace') : '', ' ', tag(p.state || '', p.state === 'MERGED' ? 'ok' : p.state === 'OPEN' ? 'warn' : ''))) : h('span', { class: 'muted' }, 'sin PR')),
        h('td', {}, h('div', { class: 'row', style: 'gap:6px' },
          h('button', { class: 'small', onclick: () => reviewModal(r.issue) }, 'Revisar'),
          r.done ? null : h('button', { class: 'small', onclick: () => prAction(r.issue) }, r.prs.length ? 'Actualizar PR' : 'Abrir PR')))))))) : h('p', { class: 'muted' }, 'Ningún ticket tiene rama todavía. Usa «Trabajar en ticket».'));
  } catch (e) { body.replaceChildren(h('p', {}, e.message)); }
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
    { name: 'branch', label: 'Rama del ticket', type: 'checkbox', value: true, hint: 'Crea o reutiliza la rama del ticket (p. ej. demo-12-titulo) en sus repositorios.' },
    { name: 'worktree', label: 'Worktree', type: 'checkbox', value: localStorage.getItem('neco-worktree') === '1', hint: 'En una carpeta aparte, para tener varias IAs en tickets distintos a la vez.' },
    { name: 'pr', label: 'Abrir PR al salir', type: 'checkbox', value: false, hint: 'Si hay commits, sube la rama, abre el PR y pasa el ticket a «En revisión».' },
  ], 'Abrir sesión', async (v) => {
    localStorage.setItem('neco-worktree', v.worktree ? '1' : '0');
    localStorage.setItem('neco-assistant', v.assistant);
    const s = await api('POST', wsUrl('/work'), { ...v, issue: v.issue.toUpperCase(), ...termSize() });
    showTerminal(true);
    await openTab(s);
  });
}

const fmtTok = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n || 0));
const fmtUsd = (c) => (c === null || c === undefined ? '—' : `$${c < 1 ? c.toFixed(3) : c.toFixed(2)}`);

function sessionsModal(sessions) {
  const ticketActions = (s) => h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
    h('button', { class: 'small', title: 'Revisión con IA de los cambios de la rama del ticket', disabled: !s.branch, onclick: () => reviewModal(s.issue) }, 'Revisar'),
    h('button', { class: 'small', title: 'Sube la rama, abre el PR y pasa el ticket a «En revisión»', disabled: !s.branch, onclick: () => prAction(s.issue) }, 'Abrir PR'));
  modal('Sesiones de IA', h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['Inicio', 'Ticket', 'Asistente', 'Duración', 'Commits', 'Uso', 'Rama y PR', 'Reanudar', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, sessions.map((s) => h('tr', {},
      h('td', { class: 'mono' }, new Date(s.started).toLocaleString('sv').slice(0, 16)),
      h('td', {}, h('b', {}, s.issue), h('div', { class: 'desc' }, s.title)),
      h('td', {}, state.data.assistants.find((a) => a.id === s.assistant)?.name || s.assistant, s.agent ? h('div', { class: 'desc mono' }, s.agent) : null),
      h('td', {}, s.ended ? `${s.minutes} min` : tag('abierta', 'warn')),
      h('td', {}, s.ended ? String(s.commits.length) : '—'),
      h('td', { class: 'mono' }, s.usage ? [`${fmtTok(s.usage.input)} / ${fmtTok(s.usage.output)}`, h('div', { class: 'desc' }, fmtUsd(s.usage.cost) + (s.usage.estimated ? ' est.' : ''))] : '—'),
      h('td', { class: 'mono' }, s.branch ? [s.branch, s.worktree ? [' ', tag('WORKTREE')] : null] : '—',
        (s.prs || []).filter((p) => p.url).map((p) => h('div', {}, h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer' }, p.number ? `#${p.number}` : 'PR')))),
      h('td', { class: 'mono' }, s.resume || '—'),
      h('td', {}, ticketActions(s))))))), { wide: true });
}

async function prAction(issue) {
  const prs = await act(() => api('POST', wsUrl(`/prs/${encodeURIComponent(issue)}`), {}));
  const opened = prs.filter((p) => p.url);
  modal(`Pull request de ${issue}`, h('div', {}, prs.map((p) => h('div', { class: 'row' },
    h('b', {}, p.repo), p.url ? h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer' }, p.url) : null, p.note ? h('span', { class: 'muted' }, p.note) : null)),
  opened.length ? h('p', { class: 'muted' }, 'El ticket pasa a «En revisión». Cuando se fusione, pasará a «Hecho» al consultar los PRs.') : null));
}

function reviewModal(issue = '') {
  const active = state.data.assistants.filter((a) => a.active);
  formModal('Revisión con IA', [
    { name: 'issue', label: 'Ticket', value: issue, placeholder: 'Vacío: último commit o stage', hint: 'Revisa la rama del ticket frente a su base y deja el informe en el ticket.' },
    { name: 'staged', label: 'Solo el stage', type: 'checkbox', value: false },
    { name: 'assistant', label: 'Asistente', type: 'select', value: active.find((a) => a.default)?.id, options: active.map((a) => ({ value: a.id, label: a.name })) },
    { name: 'commentPr', label: 'Comentar en el PR', type: 'checkbox', value: false },
  ], 'Revisar', async (v) => {
    setTimeout(() => runToolModal(`Revisión${v.issue ? ` de ${v.issue.toUpperCase()}` : ''}`, h('p', { class: 'muted' }, 'El informe se guarda en .necodemicon/reviews/.'), wsUrl('/review'), { ...v, issue: v.issue.toUpperCase() }), 50);
  });
}

function usageModal() {
  const body = h('div', {}, h('p', { class: 'muted' }, 'Cargando…'));
  const load = async (days) => {
    const u = await api('GET', `/api/usage${days ? `?days=${days}` : ''}`);
    const row = (k, t) => h('tr', {}, h('td', {}, k), h('td', {}, String(t.sessions)), h('td', {}, `${t.minutes} min`), h('td', { class: 'mono' }, fmtTok(t.input)), h('td', { class: 'mono' }, fmtTok(t.output)), h('td', { class: 'mono' }, fmtUsd(t.cost) + (t.costKnown ? '' : ' *')));
    const table = (title, obj, name = (k) => k) => [h('h4', {}, title), h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['', 'Sesiones', 'Tiempo', 'Entrada', 'Salida', 'Coste'].map((t) => h('th', {}, t)))),
      h('tbody', {}, Object.entries(obj).sort((a, b) => b[1].cost - a[1].cost).slice(0, 30).map(([k, t]) => row(name(k), t)))))];
    body.replaceChildren(
      h('div', { class: 'row' }, [['Todo', 0], ['7 días', 7], ['30 días', 30]].map(([l, d]) => h('button', { class: `small ${d === days ? 'primary' : ''}`, onclick: () => load(d) }, l))),
      ...table('Total', { Total: u.total }),
      ...table('Por asistente', u.byAssistant, (k) => state.data.assistants.find((a) => a.id === k)?.name || k),
      ...table('Por ticket', u.byIssue),
      h('p', { class: 'muted' }, '* Coste parcial: Gemini CLI y Copilot no dejan datos de uso. El coste de Claude Code y Codex se estima con los precios de marketplace/catalog/pricing.yaml (o «pricing:» en el manifiesto).'));
  };
  modal('Uso de IA', body, { wide: true });
  load(0).catch((e) => body.replaceChildren(h('p', {}, e.message)));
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
/** Último resultado del test de cada componente (se guarda en el navegador). */
const testState = (name, v) => { const k = `neco-test-${state.ws}-${name}`; if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); return v; };

/** URL para incrustar un diseño: Figma (embed oficial) o Penpot (enlace público de vista). */
function designEmbed(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (/(^|\.)figma\.com$/.test(u.hostname)) return `https://www.figma.com/embed?embed_host=necodemicon&url=${encodeURIComponent(url)}`;
    if (u.hostname === 'design.penpot.app' && /\/view\//.test(u.hash + u.pathname)) return url;
  } catch { /* no es una URL */ }
  return null;
}

function renderComponents(d) {
  const list = d.resources.components;
  const tools = [h('button', { onclick: () => newComponentModal() }, 'Nuevo local'), h('button', { class: 'primary', onclick: () => marketplace('components') }, '+ Componente')];
  if (!list.length) return section('components', 'Componentes y snippets', 'Código probado que los asistentes reutilizan en lugar de escribirlo de nuevo.', tools,
    h('div', { class: 'empty' }, h('b', {}, 'Sin componentes'), ' · Código probado que la IA integra en vez de escribirlo: añádelo desde el marketplace o crea uno local.'));
  const stacks = [...new Set(list.flatMap((c) => [].concat(c.data?.stack || [])))].sort();
  const tags = [...new Set(list.flatMap((c) => [].concat(c.data?.tags || [])))].sort();
  const f = { q: '', stack: '', tag: '', type: '' };
  const grid = h('div', { class: 'gallery' });
  const card = (c) => {
    const st = testState(c.name);
    const thumb = c.data?.preview && !c.missing
      ? h('div', { class: 'thumb' }, h('iframe', { loading: 'lazy', tabindex: '-1', title: `Vista previa de ${c.name}`, sandbox: 'allow-scripts', src: wsUrl(`/components/${encodeURIComponent(c.name)}/preview/${String(c.data.preview).split('/').map(encodeURIComponent).join('/')}`) }))
      : h('div', { class: 'thumb empty-thumb' }, h('span', {}, c.data?.type === 'snippet' ? '{ }' : '◻'), h('small', {}, c.data?.type === 'snippet' ? 'snippet' : 'sin vista previa'));
    return h('div', { class: 'card gcard', onclick: (e) => { if (!e.target.closest('button,a') && !c.missing) componentModal(c.name); } },
      thumb,
      h('div', { class: 'title' }, c.name, c.missing ? tag('NO ENCONTRADO', 'err') : tag(c.data?.type === 'snippet' ? 'snippet' : 'componente', 'plain'), c.fromTemplate ? tag('TEMPLATE') : null),
      h('div', { class: 'meta' }, c.description),
      h('div', { class: 'meta' }, [].concat(c.data?.stack || []).map((x) => [tag(x), ' ']),
        !c.data?.test ? tag('sin test', 'warn') : st === 'ok' ? tag('test ✔', 'ok') : st === 'fail' ? tag('test ✖', 'err') : tag('con test', 'plain'),
        c.data?.design ? [' ', tag(/figma/.test(c.data.design) ? 'Figma' : /penpot/.test(c.data.design) ? 'Penpot' : 'diseño', 'plain')] : null),
      h('div', { class: 'row' },
        c.missing ? null : h('button', { class: 'small', onclick: () => componentModal(c.name) }, 'Ver'),
        h('div', { class: 'spacer' }),
        c.fromTemplate ? null : h('button', { class: 'small danger', onclick: async () => { await act(() => api('DELETE', wsUrl(`/resources/components/${encodeURIComponent(c.name)}`)), `${c.name} eliminado`); reload(); } }, 'Quitar')));
  };
  const paint = () => {
    const q = f.q.toLowerCase();
    const shown = list.filter((c) => (!q || `${c.name} ${c.description}`.toLowerCase().includes(q))
      && (!f.stack || [].concat(c.data?.stack || []).includes(f.stack))
      && (!f.tag || [].concat(c.data?.tags || []).includes(f.tag))
      && (!f.type || (c.data?.type === 'snippet' ? 'snippet' : 'component') === f.type));
    grid.replaceChildren(...(shown.length ? shown.map(card) : [h('p', { class: 'muted' }, 'Ningún componente coincide con los filtros.')]));
  };
  const sel = (key, label, opts) => h('select', { onchange: (e) => { f[key] = e.target.value; paint(); } }, h('option', { value: '' }, label), opts.map((o) => h('option', { value: o.value ?? o }, o.label ?? o)));
  const filters = h('div', { class: 'toolbar gallery-filters' },
    h('input', { type: 'search', placeholder: 'Buscar componente…', oninput: (e) => { f.q = e.target.value; paint(); } }),
    sel('type', 'Todos los tipos', [{ value: 'component', label: 'Componentes' }, { value: 'snippet', label: 'Snippets' }]),
    stacks.length ? sel('stack', 'Todos los stacks', stacks) : null,
    tags.length ? sel('tag', 'Todas las etiquetas', tags) : null,
    h('div', { class: 'spacer' }),
    h('button', { class: 'small', title: 'Ejecuta el test de todos los componentes', onclick: () => testAllComponents(list.filter((c) => !c.missing && c.data?.test).map((c) => c.name), paint) }, 'Probar todos'));
  paint();
  return section('components', 'Componentes y snippets', 'Galería de código probado que los asistentes reutilizan en lugar de escribirlo de nuevo.', tools, h('div', {}, filters, grid));
}

async function testAllComponents(names, done) {
  const log = h('div', { class: 'log', style: 'min-height:160px' });
  const closeBtn = h('button', { value: 'close', disabled: true }, 'Cerrar');
  modal('Probar todos los componentes', log, { wide: true, foot: [closeBtn], onClose: done });
  for (const n of names) {
    log.append(h('div', { class: 'muted' }, `▸ ${n}`));
    const sub = h('div');
    const r = await streamInto(wsUrl(`/components/${encodeURIComponent(n)}/test`), {}, sub).catch((e) => ({ ok: false, error: e.message }));
    testState(n, r?.ok ? 'ok' : 'fail');
    log.append(h('div', { class: r?.ok ? 'success' : 'error' }, `${r?.ok ? '✔' : '✖'} ${n}`));
  }
  closeBtn.disabled = false;
}

function newComponentModal() {
  formModal('Nuevo componente local', [
    { name: 'name', label: 'Nombre', required: true, placeholder: 'date-picker' },
    { name: 'description', label: 'Descripción', placeholder: 'Selector de fecha accesible' },
    { name: 'type', label: 'Tipo', type: 'select', value: 'component', options: [{ value: 'component', label: 'Componente (con vista previa)' }, { value: 'snippet', label: 'Snippet' }] },
    { name: 'stack', label: 'Stack', placeholder: 'web-component, vue, react', value: 'web-component' },
    { name: 'design', label: 'Diseño', placeholder: 'Enlace a Figma o Penpot (opcional)' },
  ], 'Crear', async (v) => {
    await api('POST', wsUrl('/components'), v);
    toast(`Creado en .necodemicon/resources/components/${v.name}. Instala para que lo vean los asistentes.`, 'success');
    reload();
  });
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
    streamInto(`${base}/test`, {}, log).then((r) => testState(name, r?.ok ? 'ok' : 'fail')).catch((e) => log.append(h('div', { class: 'error' }, e.message)));
  };
  const embed = designEmbed(c.design);
  const showDesign = () => {
    list.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.file === '__design'));
    viewer.replaceChildren(h('div', { class: 'toolbar' }, h('a', { href: c.design, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir el diseño en una pestaña')),
      h('iframe', { class: 'preview design', title: `Diseño de ${name}`, src: embed, allowfullscreen: true }));
  };
  if (c.preview) list.append(h('button', { type: 'button', 'data-file': '__preview', onclick: showPreview }, h('b', {}, 'Vista previa')));
  if (embed) list.append(h('button', { type: 'button', 'data-file': '__design', onclick: showDesign }, h('b', {}, 'Diseño')));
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
      h('div', { class: 'title' }, a.name, a.default ? tag('por defecto', 'ok') : null, a.available ? null : tag('no instalado', 'warn')),
      h('div', { class: 'meta mono' }, a.command),
      h('div', { class: 'row' },
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: a.active, onchange: (e) => toggle(a.id, e.target.checked) }), 'Activo'),
        a.active && !a.default ? h('button', { type: 'button', class: 'link', title: 'Lo usan neco work, review y los agentes si no se indica otro', onclick: async () => { await act(() => api('POST', wsUrl(`/assistants/${a.id}/default`)), `${a.name} es el asistente por defecto`); reload(); } }, 'Hacer por defecto') : null,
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
  tools.push(h('button', { onclick: () => (kind === 'hooks' ? hookModal() : newLocalModal(kind, single)) }, kind === 'hooks' ? 'Nuevo hook' : 'Nuevo local'));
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
            kind === 'hooks' && !r.missing ? [h('button', { class: 'small', onclick: () => hookModal(r) }, 'Editar'), ' '] : null,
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

/* ================= vistas de trabajo: código, git, IA, servicios y secretos ================= */
const viewUrl = (v, qs = '') => `/workspace/${encodeURIComponent(state.ws)}/${v}${qs}`;
const VIEWS = { code: renderCodeView, git: renderGitView, ai: renderAiView, services: renderServicesView, secrets: renderSecretsView, novedades: renderChangelogView };

/* ---------- Versión y novedades ---------- */
const CHANGE_TYPES = {
  feat: { label: 'Novedad', icon: '✨', cls: 'feat' },
  fix: { label: 'Corrección', icon: '🐛', cls: 'fix' },
  perf: { label: 'Rendimiento', icon: '⚡', cls: 'feat' },
  docs: { label: 'Documentación', icon: '📝', cls: 'docs' },
  refactor: { label: 'Mejora interna', icon: '♻️', cls: 'other' },
};
const changeType = (t) => CHANGE_TYPES[t] || { label: 'Otros', icon: '·', cls: 'other' };
const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '');

async function renderChangelogView() {
  const main = $('#main');
  const head = viewHead('Versión y novedades', 'La versión de Necodemicon que estás usando y todos sus cambios, del más reciente al más antiguo.');
  main.replaceChildren(head, h('p', { class: 'muted' }, 'Cargando…'));
  const ch = await act(() => api('GET', '/api/changelog'));
  const filter = new Set(['feat', 'fix', 'docs', 'other']);
  const all = ch.releases.flatMap((r) => r.commits);
  const count = (cls) => all.filter((c) => changeType(c.type).cls === cls).length;
  const latest = ch.releases[0];
  const hero = h('div', { class: 'cl-hero' },
    h('div', {}, h('div', { class: 'muted' }, 'Versión instalada'), h('div', { class: 'cl-version' }, `v${ch.version}`)),
    h('div', { class: 'cl-stats' },
      h('div', {}, h('b', {}, String(all.length)), h('span', { class: 'muted' }, 'cambios')),
      h('div', {}, h('b', {}, String(ch.releases.length)), h('span', { class: 'muted' }, ch.releases.length === 1 ? 'versión' : 'versiones')),
      h('div', {}, h('b', {}, latest?.date ? new Date(latest.date).toLocaleDateString() : '—'), h('span', { class: 'muted' }, 'último cambio'))),
    ch.source === 'file' ? h('div', { class: 'muted cl-note' }, 'Historial de la última compilación (sin Git en esta instalación).') : null);
  const timeline = h('div', { class: 'cl-timeline' });
  const chips = h('div', { class: 'toolbar cl-filters' }, [['feat', 'Novedades'], ['fix', 'Correcciones'], ['docs', 'Documentación'], ['other', 'Otros']].map(([k, l]) => {
    const b = h('button', { type: 'button', class: `small chip on ${k}`, 'aria-pressed': 'true', onclick: () => { if (filter.has(k)) filter.delete(k); else filter.add(k); b.classList.toggle('on', filter.has(k)); b.setAttribute('aria-pressed', String(filter.has(k))); paint(); } }, `${l} ${count(k)}`);
    return b;
  }));
  const paint = () => {
    const blocks = ch.releases.map((r, i) => {
      const commits = r.commits.filter((c) => filter.has(changeType(c.type).cls));
      if (!commits.length) return null;
      // Dentro de cada versión, agrupados por día (lo más reciente primero).
      const days = new Map();
      for (const c of commits) { const d = String(c.date).slice(0, 10); if (!days.has(d)) days.set(d, []); days.get(d).push(c); }
      return h('section', { class: `cl-release ${i === 0 ? 'current' : ''}` },
        h('div', { class: 'cl-dot', 'aria-hidden': 'true' }),
        h('header', {}, h('h3', {}, `v${r.version}`), i === 0 && r.version === ch.version ? tag('actual', 'ok') : null, h('span', { class: 'muted' }, r.date ? new Date(r.date).toLocaleDateString() : ''), h('span', { class: 'muted' }, `· ${commits.length} cambios`)),
        [...days].map(([d, list]) => h('div', { class: 'cl-day' },
          h('div', { class: 'cl-daylabel' }, fmtDay(list[0].date)),
          h('ul', {}, list.map((c) => {
            const t = changeType(c.type);
            const line = [h('span', { class: `cl-type ${t.cls}`, title: t.label }, t.icon), ' ', c.scope ? h('span', { class: 'cl-scope' }, c.scope) : null, h('span', {}, c.subject), c.breaking ? [' ', tag('rompe compatibilidad', 'err')] : null, h('span', { class: 'mono muted cl-hash' }, c.hash)];
            return h('li', {}, c.body ? h('details', {}, h('summary', {}, line), h('pre', { class: 'cl-body' }, c.body)) : h('div', { class: 'cl-line' }, line));
          })))));
    }).filter(Boolean);
    timeline.replaceChildren(...(blocks.length ? blocks : [h('p', { class: 'muted' }, ch.releases.length ? 'Ningún cambio con estos filtros.' : 'Sin historial de cambios en esta instalación.')]));
  };
  paint();
  main.replaceChildren(head, hero, chips, timeline);
}
function viewHead(title, desc, ...tools) {
  return h('header', { class: 'view-head' }, h('div', {}, h('h2', {}, title), desc ? h('p', { class: 'muted' }, desc) : null), h('div', { class: 'spacer' }), h('div', { class: 'tools' }, tools));
}
function paintNav() {
  const v = parseRoute().view;
  document.querySelectorAll('.sidenav a[data-view]').forEach((a) => a.classList.toggle('active', a.dataset.view === v));
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('.sidenav a');
  if (!a) return;
  if (a.dataset.view) { e.preventDefault(); go(viewUrl(a.dataset.view)); return; }
  if (parseRoute().view !== 'main' && a.getAttribute('href')?.startsWith('#')) { e.preventDefault(); go(`/workspace/${encodeURIComponent(state.ws)}${a.getAttribute('href')}`); }
});
const logBox = () => h('pre', { class: 'logbox' });

/* ---------- Código (VS Code web) ---------- */
async function renderCodeView() {
  const main = $('#main');
  const body = h('div', { class: 'view-body' });
  const log = logBox();
  const stopBtn = h('button', { class: 'danger', hidden: true, onclick: async () => { await act(() => api('POST', '/api/code/stop'), 'VS Code parado'); renderCodeView(); } }, 'Parar');
  const tabBtn = h('button', { hidden: true }, 'Abrir en pestaña');
  main.replaceChildren(viewHead('Código', 'VS Code en el navegador sobre la carpeta del proyecto: explorador, búsqueda, editor, Git y extensiones.', tabBtn, stopBtn), body);
  const show = (info) => {
    stopBtn.hidden = false; tabBtn.hidden = false;
    tabBtn.onclick = () => window.open(info.url, '_blank');
    body.replaceChildren(h('iframe', { class: 'view-iframe', src: info.url, title: 'VS Code', allow: 'clipboard-read; clipboard-write' }));
  };
  const info = await act(() => api('GET', '/api/code'));
  if (info.state === 'running') return show(info);
  const start = async () => {
    btn.disabled = true;
    const poll = setInterval(async () => { const i = await api('GET', '/api/code').catch(() => null); if (i) log.textContent = i.log.join('\n'); }, 1000);
    try { show(await act(() => api('POST', '/api/code/start'))); } catch { btn.disabled = false; } finally { clearInterval(poll); }
  };
  const btn = h('button', { class: 'primary', onclick: start }, 'Arrancar VS Code');
  body.replaceChildren(h('div', { class: 'pad' },
    h('p', {}, info.cli ? `Se usará VS Code (${info.cli.source}).` : 'Este equipo no tiene VS Code: Necodemicon descargará una vez el CLI oficial (≈10 MB) en ~/.necodemicon/vscode. No hace falta instalar nada más.'),
    h('p', { class: 'muted' }, 'La primera vez descarga el servidor web de VS Code y puede tardar un poco. Solo escucha en este equipo y con un token aleatorio.'),
    btn, log));
  if (info.state === 'starting' || info.state === 'installing') start();
}

/* ---------- Git ---------- */
const gitUi = { repo: localStorage.getItem('neco-git-repo') || 'project', tab: 'changes', sel: null };
function diffView(text) {
  if (!text) return h('p', { class: 'muted pad' }, 'Sin diferencias.');
  const el = h('div', { class: 'diff' });
  for (const line of text.split('\n')) {
    const cls = /^(diff --git|commit )/.test(line) ? 'file' : line.startsWith('@@') ? 'hunk' : line.startsWith('+') && !line.startsWith('+++') ? 'add' : line.startsWith('-') && !line.startsWith('---') ? 'del' : '';
    el.append(h('div', { class: cls }, line || ' '));
  }
  return el;
}
async function renderGitView() {
  const main = $('#main');
  const repos = await act(() => api('GET', wsUrl('/git')));
  if (!repos.length) {
    main.replaceChildren(viewHead('Git', 'El proyecto no es un repositorio git y el workspace no tiene repos descargados.'),
      h('button', { class: 'primary', onclick: async () => { await act(() => api('POST', '/api/git/init'), 'Repositorio creado'); renderGitView(); } }, 'git init en el proyecto'));
    return;
  }
  if (!repos.some((r) => r.id === gitUi.repo)) gitUi.repo = repos[0].id;
  const g = (p = '') => wsUrl(`/git/${encodeURIComponent(gitUi.repo)}${p}`);
  const st = await act(() => api('GET', g('/status')));
  const run = async (action, body = {}, ok) => {
    try { const r = await api('POST', g(`/${action}`), body); toast(ok || (r.output || 'Hecho').split('\n').slice(-2).join(' ').slice(0, 200)); }
    catch (e) { toast(e.message, 'error'); }
    renderGitView();
  };
  const ask = (q, def = '') => { const v = prompt(q, def); return v == null ? null : v.trim() || null; };
  const repoSel = h('select', { 'aria-label': 'Repositorio', onchange: (e) => { gitUi.repo = e.target.value; localStorage.setItem('neco-git-repo', gitUi.repo); gitUi.sel = null; renderGitView(); } },
    repos.map((r) => h('option', { value: r.id, selected: r.id === gitUi.repo }, `${r.name} · ${r.path}`)));
  const branchInfo = h('span', { class: 'mono' }, '⎇ ', h('b', {}, st.branch || '(sin rama)'), st.upstream ? h('span', { class: 'muted' }, ` → ${st.upstream} ↑${st.ahead} ↓${st.behind}`) : h('span', { class: 'muted' }, ' (sin upstream)'));
  const tools = [
    repoSel, branchInfo,
    h('button', { onclick: () => run('fetch') }, 'Fetch'),
    h('button', { onclick: () => run('pull', { rebase: false }) }, 'Pull'),
    h('button', { title: 'Pull con rebase', onclick: () => run('pull', { rebase: true }) }, 'Pull --rebase'),
    h('button', { class: 'primary', onclick: () => run('push') }, st.upstream ? `Push${st.ahead ? ` (${st.ahead})` : ''}` : 'Publicar rama'),
    h('button', { title: 'push --force-with-lease', onclick: () => confirm('¿Forzar el push (--force-with-lease)? Sobrescribe la rama remota si nadie más ha subido cambios.') && run('push', { force: true }) }, 'Force push'),
    h('button', { title: 'Refrescar', 'aria-label': 'Refrescar', onclick: () => renderGitView() }, '↻'),
  ];
  const nConf = st.files.filter((f) => f.conflict).length;
  const opBar = st.operation ? h('div', { class: 'opbar' }, h('b', {}, `${st.operation} en curso`), ` · ${nConf} conflicto${nConf === 1 ? '' : 's'}`, h('div', { class: 'spacer' }),
    h('button', { class: 'primary', disabled: nConf > 0, onclick: () => run('continue') }, 'Continuar'),
    st.operation === 'rebase' || st.operation === 'cherry-pick' ? h('button', { onclick: () => run('skip') }, 'Saltar commit') : null,
    h('button', { class: 'danger', onclick: () => confirm(`¿Abortar el ${st.operation}?`) && run('abort') }, 'Abortar')) : null;
  const tabs = [['changes', `Cambios (${st.files.length})`], ['history', 'Historial'], ['branches', 'Ramas'], ['stash', `Stash (${st.stashes.length})`], ['remotes', 'Remotos']];
  const tabBar = h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, label]) => h('button', { role: 'tab', 'aria-selected': String(gitUi.tab === id), class: gitUi.tab === id ? 'active' : '', onclick: () => { gitUi.tab = id; gitUi.sel = null; renderGitView(); } }, label)));
  const body = h('div', {});
  main.replaceChildren(viewHead('Git', null, ...tools), opBar || '', tabBar, body);
  const right = h('div', { class: 'git-right' }, h('p', { class: 'muted pad' }, 'Selecciona un fichero o un commit para ver el diff.'));
  const showDiff = async (q) => { right.replaceChildren(h('p', { class: 'muted pad' }, 'Cargando…')); const d = await act(() => api('GET', g(`/diff?${q}`))); right.replaceChildren(diffView(d.diff)); };

  if (gitUi.tab === 'changes') {
    const conflicts = st.files.filter((f) => f.conflict), staged = st.files.filter((f) => f.staged), unstaged = st.files.filter((f) => f.unstaged && !f.conflict);
    const row = (f, kind) => h('div', { class: `git-file ${gitUi.sel === kind + f.path ? 'active' : ''}` },
      h('button', { class: 'link mono', title: f.from ? `${f.from} → ${f.path}` : f.path, onclick: (e) => { gitUi.sel = kind + f.path; e.target.closest('.git-left').querySelectorAll('.git-file').forEach((x) => x.classList.remove('active')); e.target.closest('.git-file').classList.add('active'); showDiff(`file=${encodeURIComponent(f.path)}${kind === 's' ? '&staged=1' : ''}`); } },
        tag(kind === 'c' ? 'U' : f.untracked ? 'N' : (kind === 's' ? f.x : f.y), kind === 'c' ? 'err' : 'plain'), ' ', f.path),
      kind === 'c' ? [h('button', { class: 'small', title: 'Quedarse con nuestra versión', onclick: () => run('resolve', { path: f.path, side: 'ours' }) }, 'Nuestra'), h('button', { class: 'small', title: 'Quedarse con la versión que llega', onclick: () => run('resolve', { path: f.path, side: 'theirs' }) }, 'Suya'), h('button', { class: 'small', title: 'Ya lo he editado: marcar resuelto', onclick: () => run('resolve', { path: f.path }) }, 'Resuelto')]
        : kind === 's' ? h('button', { class: 'small', title: 'Quitar de preparados', 'aria-label': `Quitar ${f.path} de preparados`, onclick: () => run('unstage', { paths: [f.path] }) }, '−')
          : [h('button', { class: 'small danger', title: 'Descartar cambios', 'aria-label': `Descartar ${f.path}`, onclick: () => confirm(`¿Descartar los cambios de ${f.path}? No se puede deshacer.`) && run('discard', { paths: [f.path] }) }, '↺'), h('button', { class: 'small', title: 'Preparar', 'aria-label': `Preparar ${f.path}`, onclick: () => run('stage', { paths: [f.path] }) }, '+')]);
    const msg = h('textarea', { rows: 3, placeholder: 'Mensaje del commit', 'aria-label': 'Mensaje del commit' });
    const amend = h('input', { type: 'checkbox' });
    const left = h('div', { class: 'git-left' },
      conflicts.length ? [h('div', { class: 'kindhdr' }, 'Conflictos — edítalos en Código o elige una versión'), conflicts.map((f) => row(f, 'c'))] : null,
      h('div', { class: 'kindhdr' }, `Preparados (${staged.length}) `, staged.length ? h('button', { class: 'small link', onclick: () => run('unstage', { paths: staged.map((f) => f.path) }) }, 'quitar todos') : null), staged.map((f) => row(f, 's')),
      h('div', { class: 'kindhdr' }, `Cambios (${unstaged.length}) `, unstaged.length ? h('button', { class: 'small link', onclick: () => run('stage', { paths: unstaged.map((f) => f.path) }) }, 'preparar todos') : null), unstaged.map((f) => row(f, 'u')),
      h('div', { class: 'commitbox' }, msg,
        h('div', { class: 'row' }, h('label', { class: 'switch' }, amend, ' Amend (rehacer el último commit)'), h('div', { class: 'spacer' }),
          h('button', { onclick: () => run('stash-push', { untracked: true, message: msg.value.trim() || undefined }, 'Cambios guardados en el stash') }, 'Stash'),
          h('button', { class: 'primary', onclick: () => { if (!msg.value.trim() && !amend.checked) return toast('Escribe el mensaje', 'error'); run('commit', { message: msg.value.trim(), amend: amend.checked }); } }, 'Commit'))));
    body.replaceChildren(h('div', { class: 'git-split' }, left, right));
  } else if (gitUi.tab === 'history') {
    const commits = await act(() => api('GET', g('/log?limit=200')));
    const menu = (c, i) => h('select', { class: 'small', 'aria-label': `Acciones de ${c.short}`, onchange: (e) => {
      const a = e.target.value; e.target.value = '';
      if (a === 'reword') { const m = ask(`Nuevo mensaje para ${c.short}`, c.subject); if (m) run('reword', { hash: c.hash, message: m }, 'Mensaje cambiado'); }
      else if (a === 'squash') { const m = ask(`Juntar ${i + 1} commits (de ${c.short} hasta HEAD) en uno. Mensaje:`, c.subject); if (m) run('squash', { hash: c.hash, message: m }, 'Commits juntados'); }
      else if (a === 'branch') { const n = ask('Nombre de la rama nueva'); if (n) run('branch-create', { name: n, from: c.hash }, `Rama ${n} creada`); }
      else if (a === 'checkout') run('checkout', { name: c.hash });
      else if (a.startsWith('reset-')) { const mode = a.slice(6); if (confirm(`¿Reset ${mode} a ${c.short}?${mode === 'hard' ? ' Se pierden los cambios sin commit.' : ''}`)) run('reset', { hash: c.hash, mode }); }
      else if (a) run(a, { hash: c.hash });
    } }, h('option', { value: '' }, '⋯'), h('option', { value: 'reword' }, 'Renombrar (reword)'), h('option', { value: 'squash' }, 'Squash hasta HEAD'), h('option', { value: 'cherry-pick' }, 'Cherry-pick'),
    h('option', { value: 'revert' }, 'Revert'), h('option', { value: 'branch' }, 'Crear rama aquí'), h('option', { value: 'checkout' }, 'Checkout (detached)'),
    h('option', { value: 'reset-soft' }, 'Reset soft'), h('option', { value: 'reset-mixed' }, 'Reset mixed'), h('option', { value: 'reset-hard' }, 'Reset hard'));
    const left = h('div', { class: 'git-left' }, commits.length ? commits.map((c, i) => h('div', { class: 'git-commit' },
      h('button', { class: 'link', onclick: (e) => { e.target.closest('.git-left').querySelectorAll('.git-commit').forEach((x) => x.classList.remove('active')); e.target.closest('.git-commit').classList.add('active'); showDiff(`commit=${c.hash}`); } },
        h('span', { class: 'mono muted' }, c.short), ' ', c.parents.length > 1 ? [tag('merge', 'plain'), ' '] : null, c.refs.map((r) => [tag(r.replace('HEAD -> ', '→ '), r.startsWith('tag:') ? 'warn' : 'ok'), ' ']), c.subject,
        h('div', { class: 'desc muted' }, `${c.author} · ${new Date(c.date).toLocaleString()}`)),
      menu(c, i))) : h('p', { class: 'empty pad' }, 'Sin commits todavía.'));
    body.replaceChildren(h('div', { class: 'git-split' }, left, right));
  } else if (gitUi.tab === 'branches') {
    const list = await act(() => api('GET', g('/branches')));
    const local = list.filter((b) => !b.remote), remote = list.filter((b) => b.remote);
    body.replaceChildren(
      h('div', { class: 'toolbar' }, h('button', { class: 'primary', onclick: () => { const n = ask('Nombre de la rama nueva (desde la actual)'); if (n) run('checkout', { name: n, create: true }, `Rama ${n} creada`); } }, '+ Rama')),
      h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Rama', 'Upstream', 'Último commit', ''].map((t) => h('th', {}, t)))),
        h('tbody', {}, local.map((b) => h('tr', {},
          h('td', {}, b.current ? [tag('actual', 'ok'), ' '] : null, h('b', { class: 'mono' }, b.name)),
          h('td', { class: 'mono' }, b.upstream || '—', b.track ? h('span', { class: 'muted' }, ` [${b.track}]`) : null),
          h('td', { class: 'desc' }, `${b.commit} · ${b.subject} · ${b.when}`),
          h('td', { class: 'actions' },
            b.current ? null : [h('button', { class: 'small', onclick: () => run('checkout', { name: b.name }) }, 'Checkout'), ' '],
            h('button', { class: 'small', onclick: () => { const n = ask(`Nuevo nombre para ${b.name}`, b.name); if (n && n !== b.name) run('branch-rename', { from: b.name, to: n }); } }, 'Renombrar'), ' ',
            b.current ? null : [h('button', { class: 'small', title: `Merge de ${b.name} en ${st.branch}`, onclick: () => run('merge', { name: b.name }) }, 'Merge'), ' ',
              h('button', { class: 'small', title: `Rebase de ${st.branch} sobre ${b.name}`, onclick: () => confirm(`¿Rebase de ${st.branch} sobre ${b.name}?`) && run('rebase', { onto: b.name }) }, 'Rebase sobre'), ' ',
              h('button', { class: 'small danger', onclick: () => confirm(`¿Borrar la rama ${b.name}?`) && run('branch-delete', { name: b.name, force: confirm('¿Borrarla aunque no esté fusionada? Aceptar = forzar, Cancelar = solo si está fusionada') }) }, 'Borrar')]),
        ))))),
      remote.length ? [h('h3', {}, 'Remotas'),
        h('div', { class: 'table-wrap' }, h('table', {}, h('tbody', {}, remote.map((b) => h('tr', {},
          h('td', { class: 'mono' }, b.name), h('td', { class: 'desc' }, `${b.commit} · ${b.subject} · ${b.when}`),
          h('td', { class: 'actions' }, h('button', { class: 'small', onclick: () => run('checkout', { name: b.name, remote: true }) }, 'Checkout'), ' ',
            h('button', { class: 'small', onclick: () => run('merge', { name: b.name }) }, 'Merge'), ' ',
            h('button', { class: 'small danger', onclick: () => confirm(`¿Borrar ${b.name} del remoto?`) && run('branch-delete-remote', { name: b.name }) }, 'Borrar')))))))] : null);
  } else if (gitUi.tab === 'stash') {
    body.replaceChildren(
      h('div', { class: 'toolbar' }, h('button', { class: 'primary', onclick: () => { const m = prompt('Mensaje del stash (opcional)', ''); if (m !== null) run('stash-push', { message: m.trim() || undefined, untracked: true }); } }, 'Guardar cambios en stash')),
      st.stashes.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('tbody', {}, st.stashes.map((s) => h('tr', {},
        h('td', { class: 'mono' }, s.ref), h('td', {}, s.message), h('td', { class: 'muted' }, s.when),
        h('td', { class: 'actions' }, h('button', { class: 'small', onclick: () => run('stash-apply', { ref: s.ref }) }, 'Aplicar'), ' ', h('button', { class: 'small', onclick: () => run('stash-pop', { ref: s.ref }) }, 'Pop'), ' ',
          h('button', { class: 'small danger', onclick: () => confirm(`¿Borrar ${s.ref}?`) && run('stash-drop', { ref: s.ref }) }, 'Borrar'))))))) : h('p', { class: 'empty' }, 'No hay stashes.'));
  } else {
    body.replaceChildren(
      h('div', { class: 'toolbar' },
        h('button', { onclick: () => formModal('Añadir remoto', [{ name: 'name', label: 'Nombre', value: st.remotes.length ? 'upstream' : 'origin' }, { name: 'url', label: 'URL', placeholder: 'https://github.com/org/repo.git' }], 'Añadir', async (v) => { await api('POST', g('/remote-add'), v); renderGitView(); }) }, '+ Remoto'),
        h('button', { title: 'Crea tu fork en GitHub con gh y lo pone como origin (el original pasa a upstream)', onclick: () => confirm('¿Crear un fork en tu cuenta de GitHub (gh repo fork)?') && run('fork', {}) }, 'Fork en GitHub')),
      st.remotes.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('tbody', {}, st.remotes.map((r) => h('tr', {}, h('td', {}, h('b', {}, r.name)), h('td', { class: 'mono' }, r.url),
        h('td', { class: 'actions' }, h('button', { class: 'small danger', onclick: () => confirm(`¿Quitar el remoto ${r.name}?`) && run('remote-remove', { name: r.name }) }, 'Quitar')))))))
        : h('p', { class: 'empty' }, 'Sin remotos.'));
  }
}

/* ---------- IA: harnesses y chat de OpenCode ---------- */
async function renderAiView(refresh) {
  const main = $('#main');
  const head = viewHead('IA', 'Harnesses de este equipo. Al instalar la configuración, Necodemicon genera para cada harness activo sus agentes, skills, prompts, MCPs y hooks.',
    h('button', { onclick: () => renderAiView(true) }, 'Comprobar de nuevo'),
    h('button', { class: 'primary', onclick: () => $('#btn-install').click() }, 'Instalar configuración'));
  main.replaceChildren(head, h('p', { class: 'muted' }, 'Comprobando versiones…'));
  const list = await act(() => api('GET', wsUrl(`/harnesses${refresh === true ? '?refresh=1' : ''}`)));
  const inTerminal = async (id, action) => { const s = await act(() => api('POST', wsUrl(`/harnesses/${id}/${action}`), termSize())); showTerminal(true); await openTab(s); };
  const toggle = async (id, on) => {
    const active = list.filter((a) => a.active).map((a) => a.id);
    await act(() => api('POST', wsUrl('/assistants'), { assistants: on ? [...active, id] : active.filter((x) => x !== id) }), `${on ? 'Activado' : 'Desactivado'} ${id}. Instala la configuración para aplicarlo.`);
    await load(); renderHeader(); renderAiView();
  };
  const cards = h('div', { class: 'cards' }, list.map((a) => h('div', { class: `card ${a.active ? '' : 'inactive'}` },
    h('div', { class: 'title' }, a.name, a.available ? tag(a.version ? `v${a.version}` : 'instalado', 'ok') : tag('no instalado', 'warn')),
    h('div', { class: 'meta mono' }, a.package ? `npm ${a.package}` : a.command),
    a.files.length ? h('details', {}, h('summary', { class: 'muted' }, `${a.files.length} fichero${a.files.length === 1 ? '' : 's'} de configuración`), h('div', { class: 'mono desc' }, a.files.slice(0, 60).map((f) => h('div', {}, h('button', { class: 'link', onclick: () => viewGenerated(f) }, f)))))
      : h('div', { class: 'meta' }, a.active ? 'Sin generar: instala la configuración' : 'Inactivo'),
    h('div', { class: 'row' },
      h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: a.active, onchange: (e) => toggle(a.id, e.target.checked) }), 'Activo'),
      h('div', { class: 'spacer' }),
      a.available ? [h('button', { class: 'small', onclick: () => inTerminal(a.id, 'update') }, 'Actualizar'),
        h('button', { class: 'small primary', disabled: !a.active || !state.data.installed, title: 'Abre su interfaz de terminal (TUI) en la terminal integrada', onclick: () => launchAssistant(a, 'integrated') }, 'Abrir ▸')]
        : h('button', { class: 'small primary', onclick: () => inTerminal(a.id, 'install') }, 'Instalar')),
  )));
  const oc = list.find((a) => a.id === 'opencode');
  const chat = h('div', {});
  main.replaceChildren(head, cards, h('h3', { style: 'margin-top:24px' }, 'Chat web de OpenCode'), chat);
  const renderChat = async () => {
    const info = await api('GET', wsUrl('/opencode')).catch(() => ({ state: 'stopped' }));
    if (info.state !== 'running') {
      chat.replaceChildren(h('p', { class: 'muted' }, 'La interfaz web de OpenCode con su servidor en el runtime del workspace: los mismos agentes, skills y MCPs que en la terminal.'),
        h('button', { class: 'primary', disabled: !oc?.available || !state.data.installed, onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'Arrancando…'; try { await act(() => api('POST', wsUrl('/opencode/start'))); } catch { /* toast */ } renderChat(); } }, 'Arrancar OpenCode web'),
        !oc?.available ? h('span', { class: 'muted' }, ' · instala OpenCode primero') : !state.data.installed ? h('span', { class: 'muted' }, ' · instala la configuración primero') : '');
      return;
    }
    const pw = h('code', { class: 'mono' }, '••••••••');
    // Enlace de un solo uso: OpenCode deja una cookie de sesión y entra sin pedir contraseña.
    const pair = await api('POST', wsUrl('/opencode/pair')).catch(() => ({ url: info.url }));
    chat.replaceChildren(
      h('div', { class: 'toolbar' }, h('span', { class: 'muted' }, 'Contraseña del servidor (usuario opencode), por si la pide:'), pw,
        h('button', { class: 'small', onclick: () => { pw.textContent = pw.textContent.startsWith('•') ? info.password : '••••••••'; } }, 'Ver'),
        h('button', { class: 'small', onclick: () => navigator.clipboard.writeText(info.password).then(() => toast('Contraseña copiada')) }, 'Copiar'),
        h('div', { class: 'spacer' }),
        h('button', { class: 'small', onclick: async () => { const p = await api('POST', wsUrl('/opencode/pair')).catch(() => ({ url: info.url })); window.open(p.url, '_blank'); } }, 'Abrir en pestaña'),
        h('button', { class: 'small danger', onclick: async () => { await act(() => api('POST', wsUrl('/opencode/stop'))); renderChat(); } }, 'Parar')),
      h('iframe', { class: 'view-iframe', src: pair.url, title: 'OpenCode', allow: 'clipboard-read; clipboard-write' }));
  };
  renderChat();
}
async function viewGenerated(file) {
  const f = await act(() => api('GET', wsUrl(`/file?path=${encodeURIComponent(file)}`)));
  modal(file, h('pre', { class: 'diff', style: 'padding:10px' }, f.content), { wide: true });
}

/* ---------- Servicios ---------- */
async function renderServicesView() {
  const main = $('#main');
  const head = viewHead('Servicios', 'Bases de datos, colas y observabilidad para desarrollar, con Docker. Las contraseñas son secretos: no se escriben en el compose.');
  main.replaceChildren(head, h('p', { class: 'muted' }, 'Cargando…'));
  const d = await act(() => api('GET', '/api/services'));
  const run = async (p, method = 'POST', ok) => { try { await api(method, p); if (ok) toast(ok); } catch (e) { toast(e.message, 'error'); } renderServicesView(); };
  const stTag = (s) => tag(s.state === 'running' ? (s.health ? `running · ${s.health}` : 'running') : s.state || 'parado', s.state === 'running' ? 'ok' : s.state === 'exited' ? 'err' : 'plain');
  main.replaceChildren(head,
    d.docker ? '' : h('div', { class: 'opbar' }, 'Docker no está disponible. Instala Docker Desktop (o Docker Engine con compose) y arráncalo para usar servicios.'),
    d.services.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Servicio', 'Estado', 'Puertos', 'Conexión', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, d.services.map((s) => h('tr', {},
        h('td', {}, h('b', {}, s.name), h('div', { class: 'desc' }, s.description)),
        h('td', {}, stTag(s)), h('td', { class: 'mono' }, (s.ports || []).join(' ')),
        h('td', { class: 'mono desc' }, (s.connection || '').replace(/\{\{\s*secret:([A-Za-z0-9_]+)(\|[^}]*)?\s*\}\}/g, '$$$1'), s.secrets?.length ? h('div', {}, 'Secretos: ', s.secrets.join(', ')) : null),
        h('td', { class: 'actions' },
          s.state === 'running' ? h('button', { class: 'small', onclick: () => run(`/api/services/${s.name}/stop`) }, 'Parar') : h('button', { class: 'small primary', disabled: !d.docker, onclick: () => run(`/api/services/${s.name}/up`, 'POST', `${s.name} arrancado`) }, 'Arrancar'), ' ',
          h('button', { class: 'small', onclick: async () => { const r = await act(() => api('GET', `/api/services/${s.name}/logs`)); modal(`Logs · ${s.name}`, h('pre', { class: 'diff', style: 'padding:10px' }, r.log || '(vacío)'), { wide: true }); } }, 'Logs'), ' ',
          h('button', { class: 'small danger', onclick: () => confirm(`¿Quitar ${s.name}? (los datos quedan en su volumen de Docker)`) && run(`/api/services/${s.name}`, 'DELETE') }, 'Quitar'))))))) : h('p', { class: 'empty' }, h('b', {}, 'Sin servicios'), ' · Añade uno del catálogo.'),
    h('h3', { style: 'margin-top:24px' }, 'Catálogo'),
    h('div', { class: 'cards' }, d.catalog.filter((c) => !d.services.some((s) => s.name === c.name)).map((c) => h('div', { class: 'card' },
      h('div', { class: 'title' }, c.name), h('div', { class: 'meta' }, c.description), h('div', { class: 'meta mono' }, c.image),
      h('div', { class: 'row' }, h('div', { class: 'spacer' }), h('button', { class: 'small primary', disabled: !d.docker, onclick: (e) => { e.target.disabled = true; e.target.textContent = 'Arrancando…'; run(`/api/services/${c.name}/add`, 'POST', `${c.name} añadido y arrancado`); } }, 'Añadir y arrancar'))))));
}

/* ---------- Secretos ---------- */
async function renderSecretsView() {
  const main = $('#main');
  const list = await act(() => api('GET', '/api/secrets'));
  const setModal = (name = '', global = false) => {
    const n = h('input', { value: name, placeholder: 'GITHUB_TOKEN', disabled: !!name, 'aria-label': 'Nombre' });
    const v = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'valor (no se volverá a mostrar)', 'aria-label': 'Valor' });
    const desc = h('input', { placeholder: 'Para qué es (opcional)', 'aria-label': 'Descripción' });
    const g = h('input', { type: 'checkbox', checked: global });
    const btn = h('button', { class: 'primary', type: 'button', onclick: async () => {
      try { await api('PUT', `/api/secrets/${encodeURIComponent(n.value.trim())}`, { value: v.value, global: g.checked, description: desc.value.trim() || undefined }); closeModal(); toast('Secreto guardado'); renderSecretsView(); }
      catch (e) { toast(e.message, 'error'); }
    } }, 'Guardar');
    modal(name ? `Cambiar ${name}` : 'Nuevo secreto', h('div', { class: 'form' }, h('label', {}, 'Nombre'), n, h('label', {}, 'Valor'), v, h('label', {}, 'Descripción'), desc,
      h('label', {}, 'Ámbito'), h('label', { class: 'switch' }, g, ' Global (compartido con todos tus proyectos)')), { foot: [h('button', { value: 'cancel' }, 'Cancelar'), btn] });
    setTimeout(() => (name ? v : n).focus(), 30);
  };
  const scanBtn = h('button', { onclick: async () => {
    const hits = await act(() => api('POST', '/api/secrets/scan'));
    modal('Escaneo de cambios preparados', hits.length ? h('div', {}, hits.map((x) => h('div', { class: 'mono' }, `${x.file}${x.line ? ':' + x.line : ''} · ${x.kind}`))) : h('p', {}, '✔ Sin secretos en los cambios preparados del proyecto.'));
  } }, 'Escanear cambios');
  main.replaceChildren(
    viewHead('Secretos', 'Claves, tokens y contraseñas cifrados fuera del repositorio (~/.necodemicon/secrets). La IA solo ve el nombre: los MCP, servicios y comandos los reciben al arrancar.', scanBtn, h('button', { class: 'primary', onclick: () => setModal() }, '+ Secreto')),
    list.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Nombre', 'Ámbito', 'Actualizado', 'Uso', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, list.map((s) => h('tr', {},
        h('td', {}, h('b', { class: 'mono' }, s.name), s.description ? h('div', { class: 'desc' }, s.description) : null),
        h('td', {}, tag(s.scope === 'global' ? 'global' : 'proyecto', 'plain')), h('td', { class: 'muted' }, (s.updated || '').slice(0, 16).replace('T', ' ')),
        h('td', { class: 'mono desc' }, `{{secret:${s.name}}}`),
        h('td', { class: 'actions' }, h('button', { class: 'small', onclick: () => setModal(s.name, s.scope === 'global') }, 'Cambiar'), ' ',
          h('button', { class: 'small danger', onclick: async () => { if (!confirm(`¿Borrar el secreto ${s.name}? No se puede recuperar.`)) return; await act(() => api('DELETE', `/api/secrets/${encodeURIComponent(s.name)}${s.scope === 'global' ? '?global=1' : ''}`), 'Secreto borrado'); renderSecretsView(); } }, 'Borrar'))))))) : h('p', { class: 'empty' }, h('b', {}, 'Sin secretos'), ' · Guarda aquí los tokens de tus MCP y servicios en vez de ponerlos en ficheros.'),
    h('details', { class: 'help', open: !list.length }, h('summary', {}, 'Cómo se usan'),
      h('ul', {},
        h('li', {}, 'En un MCP: ', h('code', {}, 'secrets: [GRAFANA_TOKEN]'), ' o ', h('code', {}, 'env: { TOKEN: "{{secret:GRAFANA_TOKEN}}" }'), '. Necodemicon lo lanza con ', h('code', {}, 'neco secrets exec'), ' y el fichero generado no contiene el valor.'),
        h('li', {}, 'En un servicio de Docker: ', h('code', {}, '{{secret:POSTGRES_PASSWORD|valor-de-desarrollo}}'), '.'),
        h('li', {}, 'En la terminal: ', h('code', {}, 'neco secrets exec -- npm run deploy'), ' recibe los secretos como variables de entorno.'),
        h('li', {}, 'Antes de cada commit: ', h('code', {}, 'neco secrets protect'), ' instala un pre-commit que bloquea claves conocidas, ficheros .env y los valores de tus secretos.'))));
}

/* ---------- Hooks ---------- */
const HOOK_EVENTS = [['session-start', 'Al empezar la sesión'], ['prompt-submit', 'Al enviar un mensaje'], ['pre-tool', 'Antes de usar una herramienta'], ['post-tool', 'Después de usar una herramienta'], ['stop', 'Al terminar cada respuesta']];
function hookModal(r) {
  const d = r?.data || {};
  formModal(r ? `Editar hook ${r.name}` : 'Nuevo hook', [
    { name: 'name', label: 'Nombre', value: r?.name || '', required: true, placeholder: 'formatear-al-editar' },
    { name: 'description', label: 'Descripción', value: d.description || r?.description || '' },
    { name: 'event', label: 'Cuándo', type: 'select', value: d.event || 'post-tool', options: HOOK_EVENTS.map(([value, label]) => ({ value, label: `${label} (${value})` })) },
    { name: 'matcher', label: 'Herramientas', value: d.matcher || '', placeholder: 'edit · shell · read · edit|shell (vacío = todas)', hint: 'Solo para pre-tool y post-tool. Se traduce al nombre de cada harness (Edit|Write en Claude, edit|write|patch en OpenCode…).' },
    { name: 'command', label: 'Comando', type: 'textarea', rows: 3, value: d.command || '', placeholder: 'npm run lint --if-present', hint: 'Se ejecuta en el runtime. Si necesita un secreto: neco secrets exec -- <comando>.' },
    { name: 'timeout', label: 'Timeout (s)', value: d.timeout ? String(d.timeout) : '', placeholder: '60' },
  ], 'Guardar', async (v) => {
    const r2 = await api('PUT', wsUrl(`/hooks/${encodeURIComponent(v.name)}`), v);
    toast(`${r2.created ? 'Hook creado' : 'Hook guardado'}${r?.origin && r.origin !== 'local' ? ' (copia local: sustituye a la del marketplace)' : ''}. Instala la configuración para aplicarlo.`);
    reload();
  });
}
