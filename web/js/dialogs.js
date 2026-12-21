// Diálogos que se abren desde varias vistas: tickets, trabajo con IA, documentos, decisiones, recursos y carpetas.
import { html, useState, useEffect, useRef } from './lib.js';
import { get, post } from './api.js';
import { Icon, KINDS } from './icons.js';
import { Btn, Dialog, Note, Skeleton, attempt, fail, form, open, toast } from './ui.js';
import { navigate, projectHref } from './router.js';
import { changed, href, loadHub, project, withAssistant } from './state.js';
import { termSize } from './terminal.js';

/* ---------- trabajo ---------- */
const installedFirst = (list) => [...list].sort((a, b) => Number(b.default) - Number(a.default));
export const assistantField = (extra = {}) => {
  const active = installedFirst(project.get().data.assistants.filter((a) => a.active));
  return { name: 'assistant', label: 'Asistente', type: 'select', value: active[0]?.id || '', options: active.map((a) => ({ value: a.id, label: `${a.name}${a.installed ? '' : ' (sin instalar)'}` })), ...extra };
};
const agentField = () => {
  const agents = project.get().data.resources.agents.filter((a) => !a.missing);
  return agents.length > 0 && { name: 'agent', label: 'Agente', type: 'select', options: [{ value: '', label: 'El que elija el asistente' }, ...agents.map((a) => ({ value: a.name, label: a.name }))] };
};

export async function newTicket(preset = {}) {
  const { api } = project.get();
  const planner = await api.get('/planner').catch(fail);
  if (!planner) return undefined;
  const made = await form({
    title: 'Nuevo ticket', icon: 'ticket', submit: 'Crear ticket',
    fields: [
      { name: 'title', label: 'Título', required: true, placeholder: 'Qué hay que hacer', value: preset.title },
      planner.types.length > 1 && { name: 'type', label: 'Tipo', type: 'select', options: planner.types.map((t) => ({ value: t.id, label: t.name })) },
      { name: 'body', label: 'Descripción', type: 'textarea', rows: 6, hint: 'Admite Markdown. Cuanto más concreto, mejor lo resolverá la IA.', value: preset.body },
    ],
    onSubmit: async (v) => { if (!planner.initialized) await api.post('/planner/init', {}); return api.post('/planner/tickets', v); },
  });
  if (made?.id) {
    project.set((s) => ({ version: s.version + 1 }));
    toast(`${made.id} creado`, 'ok', { label: 'Trabajar con IA', run: () => workOn(made) });
  }
  return made;
}

/** Trabajar en un ticket con un asistente, en una rama propia. */
export function workOn(ticket) {
  const { api } = project.get();
  return form({
    title: `Trabajar en ${ticket.id}`, icon: 'bot', submit: 'Empezar', width: 580,
    intro: html`<b>${ticket.title}</b><br />El asistente lee el ticket, trabaja en su rama y al terminar deja constancia de lo hecho.`,
    fields: [
      assistantField(), agentField(),
      { name: 'task', label: 'Indicaciones para esta sesión', type: 'textarea', rows: 3, placeholder: 'Por ejemplo: empieza por los tests' },
      { name: 'branch', label: 'Trabajar en una rama del ticket', type: 'checkbox', value: true, hint: 'Se crea al empezar, con la clave del ticket en el nombre' },
      { name: 'worktree', label: 'En una copia aparte del código (worktree)', type: 'checkbox', when: (v) => v.branch, hint: 'Permite llevar varios tickets a la vez sin que se pisen' },
      { name: 'pr', label: 'Abrir el pull request al terminar', type: 'checkbox', when: (v) => v.branch, hint: 'Necesita GitHub CLI con la sesión iniciada' },
    ],
    onSubmit: async (v) => { void withAssistant(v.assistant, () => api.w.post('/work', { issue: ticket.id, ...v, ...termSize() })); },
  });
}
export function runAgent(name) {
  const { api } = project.get();
  return form({ title: `Lanzar ${name}`, icon: 'bot', submit: 'Lanzar', fields: [{ name: 'task', label: 'Qué tiene que hacer', type: 'textarea', rows: 4, required: true, placeholder: 'Describe el encargo' }, assistantField()],
    onSubmit: async (v) => { void withAssistant(v.assistant, () => api.w.post(`/agents/${encodeURIComponent(name)}/run`, { ...v, ...termSize() })); } });
}
export async function runPrompt(name, { title, intro, label = 'Datos del encargo', args, placeholder } = {}) {
  const { api } = project.get();
  const p = (await api.w.get('/prompts').catch(() => [])).find((x) => x.name === name);
  return form({ title: title || `/${name}`, icon: title ? 'bot' : 'prompt', intro: intro || p?.description, submit: 'Lanzar', fields: [{ name: 'args', label, type: 'textarea', rows: 3, value: args, placeholder: placeholder || p?.hint || 'Lo que el prompt necesite saber' }, assistantField()],
    onSubmit: async (v) => { void withAssistant(v.assistant, () => api.w.post(`/prompts/${encodeURIComponent(name)}/run`, { ...v, ...termSize() })); } });
}

/* ---------- conocimiento ---------- */
/** Formas de llevar la memoria: nombre y qué ofrece cada una. */
export const MEMORY = { karpathy: ['Wiki', 'Páginas enlazadas que la IA mantiene. La más completa'], notes: ['Notas', 'Un solo fichero con lo importante. La más ligera'], decisions: ['Solo decisiones', 'Qué se decidió y por qué'] };
export async function newDecision({ supersedes = '' } = {}) {
  const { api } = project.get();
  const old = (await api.w.get('/decisions').catch(() => ({ items: [] }))).items.filter((d) => d.status === 'vigente' || d.id === supersedes);
  return form({
    title: 'Nueva decisión', icon: 'scroll', submit: 'Guardar decisión', width: 640, intro: 'Deja por escrito qué se decidió y por qué. Los asistentes la consultan antes de tocar algo relacionado.',
    fields: [
      { name: 'title', label: 'Decisión', required: true, placeholder: 'Usar PostgreSQL como base de datos' },
      { name: 'context', label: 'Contexto', type: 'textarea', rows: 3, placeholder: 'Qué problema había y qué opciones se valoraron' },
      { name: 'text', label: 'Qué se ha decidido', type: 'textarea', rows: 3 },
      { name: 'consequences', label: 'Consecuencias', type: 'textarea', rows: 2, placeholder: 'Qué cambia a partir de ahora' },
      old.length > 0 && { name: 'supersedes', label: 'Sustituye a', type: 'select', value: supersedes, options: [{ value: '', label: 'Ninguna' }, ...old.map((d) => ({ value: d.id, label: `${d.id} · ${d.title}` }))] },
    ],
    onSubmit: async (v) => { const r = await api.w.post('/decisions', v); project.set((s) => ({ version: s.version + 1 })); toast('Decisión guardada'); return r; },
  });
}
/** Página nueva en la documentación de docs/ o, con `set`, en otra del proyecto (ver la vista de Documentación). */
export function newDoc(folder = '', set = null) {
  const { api } = project.get();
  const other = set && !set.main, q = other ? `&set=${encodeURIComponent(set.id)}` : '';
  return form({
    title: 'Nueva página', icon: 'docs', submit: 'Crear página',
    fields: [{ name: 'title', label: 'Título', required: true, placeholder: 'Cómo desplegar' }, { name: 'folder', label: 'Carpeta', value: folder, placeholder: 'guias', hint: `Déjalo vacío para la raíz de ${other ? (set.dir === '.' ? 'el proyecto' : `${set.dir}/`) : 'docs/'}` }],
    onSubmit: async ({ title, folder: dir }) => {
      const name = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'pagina';
      const path = `${dir ? `${dir.replace(/^\/+|\/+$/g, '')}/` : ''}${name}.md`;
      if (!other && !(await api.get('/docs')).created) await api.post('/docs/init');
      await api.put(`/docs/file?path=${encodeURIComponent(path)}${q}`, { create: true, content: `# ${title}\n\n` });
      project.set((s) => ({ version: s.version + 1 }));
      void navigate(href('docs', path, `edit=1${q}`));
    },
  });
}

/* ---------- recursos ---------- */
const BODY = {
  agents: ['Instrucciones', 'Quién es, qué sabe hacer, cómo trabaja y qué entrega.'], skills: ['Pasos', 'Qué hacer, en orden, cuando la tarea lo necesite.'],
  rules: ['Norma', 'Qué se hace siempre o qué no se hace nunca, y por qué.'], prompts: ['Encargo', 'El texto que se envía al asistente. $ARGUMENTS se sustituye por lo que escribas al lanzarlo.'],
};
export const lines = (v) => String(v || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const pairs = (o) => Object.entries(o || {}).map(([k, v]) => `${k}=${v}`).join('\n');
const headers = (o) => Object.entries(o || {}).map(([k, v]) => `${k}: ${v}`).join('\n');
const NAME = { name: 'name', label: 'Nombre', required: true, placeholder: 'en-minusculas-y-guiones', hint: 'Letras minúsculas, números y guiones' };

export function mcpForm(item) {
  const { api } = project.get(), d = item?.data || {};
  return form({
    title: item ? `Conexión de ${item.name}` : 'Nuevo servidor MCP', icon: 'plug', width: 620, submit: item ? 'Guardar' : 'Añadir',
    intro: 'Un servidor MCP da al asistente acceso a una herramienta o a unos datos. Las contraseñas van en Secretos y se citan como {{secret:NOMBRE}}.',
    fields: (v) => [
      !item && NAME, { name: 'description', label: 'Para qué sirve', value: item?.description },
      { name: 'type', label: 'Cómo se conecta', type: 'choice', value: d.url ? 'http' : 'stdio', options: [{ value: 'stdio', label: 'Programa', hint: 'Se ejecuta en este equipo', icon: 'terminal' }, { value: 'http', label: 'Dirección web', hint: 'Un servidor remoto', icon: 'cloud' }] },
      ...((v.type || (d.url ? 'http' : 'stdio')) === 'stdio' ? [
        { name: 'command', label: 'Comando', mono: true, value: d.command, required: true, placeholder: 'npx' },
        { name: 'args', label: 'Argumentos', type: 'textarea', rows: 3, mono: true, value: (d.args || []).join('\n'), hint: 'Uno por línea' },
        { name: 'env', label: 'Variables de entorno', type: 'textarea', rows: 2, mono: true, value: pairs(d.env), placeholder: 'CLAVE={{secret:MI_CLAVE}}', hint: 'Una por línea' },
      ] : [
        { name: 'url', label: 'Dirección', mono: true, value: d.url, required: true, placeholder: 'https://…' },
        { name: 'headers', label: 'Cabeceras', type: 'textarea', rows: 2, mono: true, value: headers(d.headers), placeholder: 'Authorization: Bearer {{secret:MI_CLAVE}}', hint: 'Una por línea' },
      ]),
    ],
    onSubmit: async (v) => {
      const name = item?.name || v.name;
      await api.w.put(`/mcps/${encodeURIComponent(name)}`, v.type === 'http' ? { url: v.url, headers: v.headers, description: v.description } : { command: v.command, args: v.args, env: v.env, description: v.description });
      await changed(item ? 'Conexión guardada' : `${name} añadido`);
      return { name };
    },
  });
}
export const HOOK_EVENTS = [
  { value: 'post-tool', label: 'Después de usar una herramienta' }, { value: 'pre-tool', label: 'Antes de usar una herramienta (puede impedirla)' },
  { value: 'session-start', label: 'Al empezar la sesión' }, { value: 'prompt-submit', label: 'Al enviar un mensaje' }, { value: 'stop', label: 'Al terminar de responder' },
];
export function hookForm(item) {
  const { api } = project.get(), d = item?.data || {};
  return form({
    title: item ? `Hook ${item.name}` : 'Nuevo hook', icon: 'hook', width: 600, submit: item ? 'Guardar' : 'Añadir', intro: 'Un comando que se ejecuta solo cuando el asistente hace algo.',
    fields: [
      !item && NAME, { name: 'description', label: 'Para qué sirve', value: item?.description },
      { name: 'event', label: 'Cuándo se ejecuta', type: 'select', value: d.event || 'post-tool', options: HOOK_EVENTS },
      { name: 'matcher', label: 'Solo con estas herramientas', value: d.matcher, placeholder: 'edit', list: ['edit', 'shell', 'read', 'edit|shell'], mono: true, when: (v) => /tool/.test(v.event), hint: 'edit: editar · shell: ejecutar comandos · read: leer. Varias separadas por |. Vacío: todas' },
      { name: 'command', label: 'Comando', required: true, mono: true, value: d.command, placeholder: 'npm run lint' },
      { name: 'timeout', label: 'Tiempo máximo (segundos)', type: 'number', value: d.timeout ?? 30 },
    ],
    onSubmit: async (v) => { const name = item?.name || v.name; await api.w.put(`/hooks/${encodeURIComponent(name)}`, { ...v, matcher: /tool/.test(v.event) ? v.matcher : '', commands: d.commands, timeout: Number(v.timeout) || 30 }); await changed(item ? 'Hook guardado' : `${name} añadido`); return { name }; },
  });
}
/** Guarda un secreto. El valor solo viaja a este equipo y no se vuelve a enseñar. */
export function secretForm({ name, description, scope } = {}) {
  const { api } = project.get();
  return form({
    title: name || 'Nuevo secreto', icon: 'key', submit: 'Guardar', intro: 'Se guarda cifrado en este equipo. No se sube a git y nadie lo vuelve a ver, tampoco aquí. Donde haga falta se cita como {{secret:NOMBRE}}.',
    fields: [
      !name && { name: 'name', label: 'Nombre', required: true, mono: true, placeholder: 'GITHUB_TOKEN', hint: 'Mayúsculas, números y guiones bajos' },
      { name: 'value', label: 'Valor', type: 'password', required: true, mono: true, autocomplete: 'new-password' },
      { name: 'description', label: 'Para qué es', value: description },
      { name: 'global', label: 'Usarlo en todos mis proyectos', type: 'checkbox', value: scope === 'global', hint: 'Si no, solo vale para este' },
    ],
    onSubmit: async (v) => { const n = (name || v.name).trim(); await api.put(`/secrets/${encodeURIComponent(n)}`, { value: v.value, description: v.description, global: v.global }); await changed('Secreto guardado'); return { name: n }; },
  });
}
export function newComponent() {
  const { api } = project.get();
  return form({
    title: 'Nuevo componente', icon: 'cube', submit: 'Crear componente', intro: 'Una pieza de código con su ficha y su test, para que tú y la IA la reutilicéis en vez de rehacerla.',
    fields: [NAME, { name: 'description', label: 'Qué hace' }, { name: 'type', label: 'Tipo', type: 'choice', options: [{ value: 'component', label: 'Interfaz', hint: 'Web component con vista previa', icon: 'eye' }, { value: 'snippet', label: 'Función', hint: 'Código sin interfaz', icon: 'code' }] },
      { name: 'design', label: 'Diseño', when: (v) => v.type === 'component', placeholder: 'Enlace de Figma o Penpot' }],
    onSubmit: async (v) => { await api.w.post('/components', { ...v, stack: v.type === 'component' ? 'web-component' : 'js' }); await changed(`Componente ${v.name} creado`); return { name: v.name }; },
  });
}
export function newResource(kind) {
  if (kind === 'mcps') return mcpForm();
  if (kind === 'hooks') return hookForm();
  if (kind === 'components') return newComponent();
  const { api } = project.get(), k = KINDS[kind], b = BODY[kind];
  return form({
    title: kind === 'tools' ? 'Nueva herramienta' : `Crear ${k.one}`, icon: k.icon, width: 640, submit: 'Crear', intro: k.what,
    fields: [NAME, { name: 'description', label: kind === 'rules' ? 'De qué trata' : 'Cuándo usarlo', required: kind !== 'rules', placeholder: kind === 'agents' ? 'Revisa los cambios buscando errores y riesgos' : '', hint: ['agents', 'skills'].includes(kind) ? 'El asistente lee esta frase para decidir si lo necesita: sé concreto' : null }, b && { name: 'body', label: b[0], type: 'textarea', rows: 9, mono: true, placeholder: b[1] }],
    onSubmit: async (v) => { const r = await api.w.post(`/resources/${kind}/new`, v); await changed(`${v.name} creado`); return r; },
  });
}

/* ---------- carpetas y proyectos ---------- */
/** Explorador de carpetas de este equipo. Se resuelve con la ruta elegida. */
export const pickFolder = ({ title = 'Elige una carpeta', start, hint, action = 'Elegir esta carpeta' } = {}) => open(({ close }) => {
  const [at, setAt] = useState(null), [typed, setTyped] = useState(start || ''), [error, setError] = useState(null), [naming, setNaming] = useState(null);
  const list = useRef();
  const go = async (dir) => { try { const r = await get(`/api/hub/browse${dir ? `?dir=${encodeURIComponent(dir)}` : ''}`); setAt(r); setTyped(r.path); setError(null); setNaming(null); if (list.current) list.current.scrollTop = 0; } catch (e) { setError(e.message); if (!at && dir) void go(''); } };
  useEffect(() => { void go(start); }, []);
  const make = async (e) => { e.preventDefault(); try { await go((await post('/api/hub/mkdir', { parent: at.path, name: naming })).path); } catch (err) { setError(err.message); } };
  return html`<${Dialog} title=${title} icon="folder" width=${640} onClose=${() => close()} foot=${html`<${Btn} icon="plus" kind="ghost" disabled=${!at} onClick=${() => setNaming('')}>Nueva carpeta<//><span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" disabled=${!at} onClick=${() => close(at.path)}>${action}<//>`}>
    ${hint && html`<p class="intro">${hint}</p>`}
    <form class="path-bar" onSubmit=${(e) => { e.preventDefault(); void go(typed); }}>
      <${Btn} icon="up" title="Carpeta superior" aria-label="Carpeta superior" disabled=${!at?.parent} onClick=${() => go(at.parent)} />
      <input class="mono" value=${typed} aria-label="Ruta de la carpeta" spellcheck=${false} onInput=${(e) => setTyped(e.target.value)} />
      <${Btn} onClick=${() => go(typed)}>Ir<//>
    </form>
    ${at && html`<div class="places"><button type="button" onClick=${() => go(at.home)}><${Icon} name="home" size=${14} />Personal</button>${at.roots.length > 1 && at.roots.map((r) => html`<button key=${r} type="button" onClick=${() => go(r)}><${Icon} name="server" size=${14} />${r}</button>`)}</div>`}
    ${error && html`<${Note} kind="error">${error}<//>`}
    ${naming != null && html`<form class="path-bar" onSubmit=${make}><input autofocus value=${naming} placeholder="Nombre de la carpeta nueva" aria-label="Nombre de la carpeta nueva" onInput=${(e) => setNaming(e.target.value)} /><button class="btn btn-primary" type="submit"><span>Crear</span></button></form>`}
    <div class="folder-list" ref=${list}>${!at ? html`<${Skeleton} rows=${5} height=${34} />` : at.dirs.length ? at.dirs.map((d) => html`<button key=${d.path} type="button" onClick=${() => go(d.path)}><${Icon} name=${d.kind ? 'star' : 'folder'} size=${17} class=${d.kind ? 'accent' : ''} /><span class="grow">${d.name}</span>${d.kind === 'project' && html`<small>proyecto</small>`}${d.kind === 'board' && html`<small>tablero 1.x</small>`}${d.git && !d.kind && html`<small>git</small>`}<${Icon} name="right" size=${14} /></button>`) : html`<p class="muted pad">No hay carpetas aquí dentro.</p>`}</div>
  <//>`;
});

/** Abre una carpeta: entra si es un proyecto y, si no, ofrece convertirla en uno. */
export async function openFolderAsProject() {
  const path = await pickFolder({ title: 'Abrir un proyecto', hint: 'Elige la carpeta de un proyecto. Si aún no usa Necodemicon, te ayudo a prepararla.', action: 'Abrir' });
  if (!path) return;
  await attempt(async () => {
    const r = await post('/api/hub/open', { path });
    if (r.kind === 'project') { await loadHub(); await navigate(projectHref(r.id, 'root')); } else await navigate(`/new?from=${r.kind === 'board' ? 'board' : 'folder'}&path=${encodeURIComponent(r.path)}`);
  });
}
