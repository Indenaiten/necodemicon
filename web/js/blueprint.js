// Recrear un proyecto en otro ordenador: qué está publicado y qué se perdería (Ajustes → Compartir), y lo que a este
// ordenador le falta para trabajar en él, con el botón que lo instala.
import { html, useEffect, plural } from './lib.js';
import { projectApi } from './api.js';
import { AssistantMark, Icon, ToolMark } from './icons.js';
import { Btn, Card, Command, Loaded, Note, Tag, runDialog, useLoad } from './ui.js';
import { Logo } from './pieces.js';
import { projectHref } from './router.js';
import { loadAssistants, loadPending, project, refresh } from './state.js';

const MARK = {
  program: (x) => html`<${ToolMark} id=${x.id} size=${30} />`, assistant: (x) => html`<${AssistantMark} id=${x.id} size=${30} />`, runtime: (x) => html`<${ToolMark} id=${x.id.split('@')[0]} size=${30} />`, service: (x) => html`<${Logo} id=${x.id} size=${30} />`,
};
const ICON = { app: 'repo', folder: 'folder', secret: 'key', manifest: 'file', project: 'home' };
const FOLDER_ICON = { planner: 'board', notebook: 'notebook', pocket: 'pin', catalog: 'cube', memory: 'memory' };
const mark = (x) => MARK[x.kind]?.(x) || html`<span class="lrow-ico"><${Icon} name=${(x.kind === 'folder' && FOLDER_ICON[x.id]) || ICON[x.kind]} size=${17} /></span>`;

/** Lo que falta en este ordenador para trabajar en un proyecto. Sin nada que falte, `ok` o nada. */
export function Missing({ id, ok = null, after }) {
  const api = projectApi(id, 'root'), st = useLoad(() => api.get('/missing'), [id]);
  const again = async () => { void loadAssistants(); if (project.get().id === id) { void loadPending(); await refresh({ info: true }); } await st.reload(); await after?.(); };
  const install = async (list, title) => { await runDialog({ title, icon: 'download', autoClose: false, okText: 'Instalado', run: (line) => api.stream('/missing', { only: list.map((x) => `${x.kind}:${x.id}`) }, line) }); await again(); };
  const fetch = async () => { await runDialog({ title: 'Traer lo que falta', icon: 'download', autoClose: false, okText: 'Todo descargado', run: (line) => api.stream('/recreate', {}, line) }); await again(); };
  const link = (view, sub, label) => html`<${Btn} size="sm" iconEnd="right" href=${projectHref(id, 'root', view, sub)}>${label}<//>`;
  const button = (x) => (x.install ? html`<${Btn} size="sm" icon="download" onClick=${() => install([x], `Instalar ${x.name}`)}>Instalar<//>` : x.clone ? html`<${Btn} size="sm" icon="download" onClick=${fetch}>Descargar<//>`
    : x.kind === 'secret' ? link('secrets', '', 'Escribirlo') : x.kind === 'service' ? link('services', '', 'Servicios') : x.kind === 'folder' ? link('settings', 'sync', 'Conectar') : null);
  if (st.data && !st.data.length) return ok;
  return html`<${Loaded} from=${st} rows=${2} height=${54}>${(all) => {
    const can = all.filter((x) => x.install && !x.optional), need = all.filter((x) => !x.optional), extra = all.filter((x) => x.optional);
    const row = (x) => html`<li key=${`${x.kind}:${x.id}`} class="lrow">${mark(x)}<div class="lrow-main"><b>${x.name}</b><small>${x.text}</small></div><div class="lrow-act">${x.optional && html`<${Tag}>opcional<//>`}${button(x)}</div></li>`;
    return html`<${Card} icon="download" title="Lo que falta en este ordenador" desc=${need.length ? 'El proyecto lo usa y aquí todavía no está.' : 'Solo cosas opcionales: puedes empezar ya.'} actions=${can.length > 1 && html`<${Btn} kind="primary" icon="download" onClick=${() => install(can, 'Instalar lo que falta')}>Instalar ${plural(can.length, 'cosa')}<//>`}>
      <ul class="lrows flat">${[...need, ...extra].map(row)}</ul><//>`; }}<//>`;
}

const STATE = { ok: ['ok', 'check', 'publicado'], changes: ['warn', 'up', 'hay cambios'], local: ['warn', 'folder', 'en una carpeta'], missing: ['danger', 'alert', 'solo aquí'] };
/** ¿Se podría montar el proyecto entero en otro ordenador? */
export function BlueprintCard({ p, setup }) {
  const st = useLoad(() => p.api.get('/blueprint'), [p.id]);
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  return html`<${Loaded} from=${st} rows=${3} height=${52}>${(d) => {
    if (d.legacy) return html`<${Note} kind="warn" title="Este proyecto usa la estructura anterior.">Actualízala (<code>neco migrate</code>) para poder recrearlo desde su manifiesto.<//>`;
    const bad = d.items.filter((x) => x.state === 'missing' || x.state === 'changes'), lost = d.items.filter((x) => x.state === 'missing');
    const where = (x) => (x.kind === 'manifest' ? !x.remote && html`<${Btn} size="sm" kind="primary" icon="up" onClick=${setup}>Publicar<//>` : x.kind === 'folder' ? null : x.state !== 'ok' && html`<${Btn} size="sm" icon="git" href=${projectHref(p.id, p.ws, 'git')}>Git<//>`);
    return html`<${Card} icon="wand" title="Recrear el proyecto en otro ordenador" desc="Con el repositorio del manifiesto se vuelve a montar todo: el código, las apps, el planner, las notas, los asistentes y los servicios."
      actions=${html`<${Tag} kind=${lost.length ? 'danger' : bad.length ? 'warn' : 'ok'} icon=${bad.length ? 'alert' : 'check'}>${lost.length ? `${lost.length} sin publicar` : bad.length ? 'hay cambios por subir' : 'todo publicado'}<//>`}>
      ${d.command ? html`<${Command}>${d.command}<//><p class="muted small">O clona el manifiesto en una carpeta vacía y lanza <code>neco summon .</code> dentro. Desde el dashboard: <b>Invocar</b> en la pantalla de proyectos.</p>` : html`<${Note} kind="info" title="Falta publicar el manifiesto.">Es un repositorio aparte y pequeño: dice de dónde sale cada cosa. Sin él solo se puede copiar la carpeta a mano.<//>`}
      <ul class="lrows flat">${d.items.map((x) => { const [kind, icon, label] = STATE[x.state]; return html`<li key=${`${x.kind}:${x.id}`} class="lrow">${mark(x)}<div class="lrow-main"><b>${x.name}</b><small>${[x.remote, x.text].filter(Boolean).join(' · ')}</small></div><div class="lrow-act"><${Tag} kind=${kind} icon=${icon}>${label}<//>${where(x)}</div></li>`; })}</ul>
    <//>`; }}<//>`;
}
