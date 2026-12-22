// Pantalla de proyectos.
import { html, useMemo, useState, ago, plural, cx } from '../lib.js';
import { post } from '../api.js';
import { AssistantMark, Icon, Mage, ProjectIcon } from '../icons.js';
import { Btn, Menu, Note, attempt, confirm, toast } from '../ui.js';
import { navigate, projectHref } from '../router.js';
import { hub, loadGit, loadHub, manageAssistant } from '../state.js';
import { openFolderAsProject, pickFolder } from '../dialogs.js';
import { copy } from '../lib.js';
import { Row, byDate, byName, useList } from '../list.js';

const act = (id, action, body, ok) => attempt(async () => { await post(`/api/hub/projects/${id}/${action}`, body || {}); await loadHub(); }, ok);

async function scan() {
  const from = await pickFolder({ title: 'Buscar proyectos', start: hub.get().data.projectsDir, hint: 'Se miran sus subcarpetas y se añaden a la lista los proyectos que haya.', action: 'Buscar aquí' });
  if (!from) return;
  toast('Buscando proyectos…', 'info');
  await attempt(async () => {
    const r = await post('/api/hub/scan', { from });
    await loadHub(); void loadGit();
    toast(r.added.length ? `${plural(r.added.length, 'proyecto añadido', 'proyectos añadidos')}` : r.found ? 'Los que hay ya estaban en la lista' : 'No hay proyectos en esa carpeta', r.found ? 'ok' : 'info');
  });
}
async function relocate(p) {
  const path = await pickFolder({ title: `¿Dónde está ${p.name}?`, start: hub.get().data.projectsDir, hint: 'Elige la carpeta a la que lo has movido: conserva sus secretos.', action: 'Está aquí' });
  if (path) await act(p.id, 'relocate', { path }, 'Carpeta actualizada');
}

function Git({ g }) {
  if (!g) return null;
  return html`<span class="meta mono" title=${[g.branch && `Branch ${g.branch}`, g.changes && plural(g.changes, 'cambio sin commit', 'cambios sin commit'), g.ahead && `${g.ahead} sin push`, g.behind && `${g.behind} para pull`].filter(Boolean).join(' · ')}>
    <${Icon} name="branch" size=${13} />${g.branch || 'sin branch'}${g.changes > 0 && html`<b class="warn">${g.changes}</b>`}${g.ahead > 0 && html`<b>↑${g.ahead}</b>`}${g.behind > 0 && html`<b>↓${g.behind}</b>`}</span>`;
}

const ProjectMenu = ({ p, editor }) => html`<${Menu} size="sm" title=${`Opciones de ${p.name}`} items=${[
        { label: p.pinned ? 'Dejar de fijar' : 'Fijar arriba', icon: 'pin', run: () => act(p.id, 'pin', { pinned: !p.pinned }) }, { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => post(`/api/hub/projects/${p.id}/folder`, {}) },
        editor && { label: 'Abrir en VS Code', icon: 'code', run: () => post(`/api/hub/projects/${p.id}/editor`, {}) }, { label: 'Copiar la ruta', icon: 'copy', run: () => copy(p.path).then(() => toast('Ruta copiada')) }, '-',
        { label: 'Quitar de la lista', hint: 'No borra nada del disco', icon: 'x', run: () => act(p.id, 'forget', {}, `${p.name} ya no está en la lista`) },
      ]} />`;

function ProjectCard({ p, g, editor }) {
  const board = p.kind === 'board', to = board ? `/new?from=board&path=${encodeURIComponent(p.path)}` : projectHref(p.id, 'root');
  const pl = p.planner, pct = pl?.total ? Math.round((pl.done / pl.total) * 100) : 0;
  return html`<article class=${cx('project-card', p.pinned && 'pinned')} style=${`--h:${[...p.name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7)}`}>
    <header>
      <${ProjectIcon} name=${p.name} size=${42} src=${p.avatar ? `/api/hub/avatar/${encodeURIComponent(p.id)}?v=${p.avatar}` : null} />
      <div class="grow"><h3><a href=${to}>${p.name}</a></h3><p class="path" title=${p.path}>${p.path}</p></div>
      ${p.pinned && html`<${Icon} name="pin" size=${15} class="accent" />`}
      <${ProjectMenu} p=${p} editor=${editor} />
    </header>
    ${p.error ? html`<p class="desc err"><${Icon} name="alert" size=${15} /> ${p.error}</p>` : html`<p class="desc">${p.description || (board ? 'Tablero suelto: ábrelo para convertirlo en proyecto' : 'Sin descripción')}</p>`}
    ${pl && html`<div class="progress" title=${`${pl.done} de ${pl.total} tickets terminados`}><div class="bar"><i style=${`width:${pct}%`} /></div><span>${pl.total ? html`${pl.doing > 0 && html`<b>${pl.doing} en curso</b> · `}${plural(pl.todo, 'pendiente')}` : 'Planner sin tickets'}</span></div>`}
    <footer>
      <${Git} g=${g || (p.branch && { branch: p.branch })} />
      <span class="grow" />
      ${(p.assistants || []).slice(0, 3).map((id) => html`<${AssistantMark} key=${id} id=${id} size=${22} />`)}
      <time>${p.opened ? ago(p.opened) : 'sin abrir'}</time>
    </footer>
  </article>`;
}

function AssistantStrip({ list, updates }) {
  if (!list) return null;
  const none = !list.some((a) => a.installed), oc = list.find((a) => a.id === 'opencode');
  if (none) return html`<section class="callout"><${Mage} size=${92} /><div class="grow"><h2>Te falta un asistente</h2><p>Necodemicon prepara el proyecto; quien programa es un asistente de IA. Instala uno desde aquí: OpenCode es de código abierto y funciona con cualquier modelo.</p></div><div class="actions"><${Btn} kind="primary" icon="download" onClick=${() => manageAssistant(oc, 'install')}>Instalar OpenCode<//><${Btn} href="/assistants">Ver todos<//></div></section>`;
  return html`<section class="strip" aria-label="Asistentes de este ordenador">${list.map((a) => html`
    <div key=${a.id} class=${cx('strip-item', !a.installed && 'off')}><${AssistantMark} id=${a.id} size=${30} /><div class="grow"><b>${a.name}</b><small>${a.installed ? `v${a.version}` : a.broken ? 'No responde' : 'Sin instalar'}</small></div>
      ${!a.installed ? html`<${Btn} size="sm" onClick=${() => manageAssistant(a, 'install')}>Instalar<//>` : updates[a.id]?.outdated ? html`<${Btn} size="sm" title=${`Versión ${updates[a.id].latest}`} onClick=${() => manageAssistant(a, 'update')}>Actualizar<//>` : html`<${Icon} name="check" size=${16} class="ok" />`}</div>`)}
  </section>`;
}

function Missing({ list }) {
  const [shown, setShown] = useState(false);
  if (!list.length) return null;
  const clean = async () => { if (await confirm({ title: `¿Quitar ${plural(list.length, 'proyecto')} de la lista?`, text: 'Sus carpetas ya no existen. Solo se limpia la lista: no se borra nada del disco.', yes: 'Quitar' })) await attempt(async () => { const r = await post('/api/hub/clean', {}); await loadHub(); return r; }, 'Lista limpia'); };
  return html`<section class="missing">
    <header><${Icon} name="alert" size=${17} /><span class="grow">${list.length === 1 ? 'Un proyecto ya no está en su carpeta' : `${list.length} proyectos ya no están en su carpeta`}</span><${Btn} size="sm" kind="ghost" onClick=${() => setShown(!shown)}>${shown ? 'Ocultar' : 'Ver cuáles'}<//><${Btn} size="sm" onClick=${clean}>Quitar de la lista<//></header>
    ${shown && html`<ul>${list.map((p) => html`<li key=${p.id}><span class="grow"><b>${p.name}</b><small class="mono">${p.path}</small></span><${Btn} size="sm" kind="ghost" onClick=${() => relocate(p)}>Lo he movido…<//><${Btn} size="sm" icon="x" title="Quitar de la lista" aria-label=${`Quitar ${p.name}`} onClick=${() => act(p.id, 'forget')} /></li>`)}</ul>`}
  </section>`;
}

export function UpdateBanner() {
  const { update } = hub.use();
  if (update?.state !== 'outdated') return null;
  const go = async () => { if (await confirm({ title: 'Actualizar Necodemicon', text: 'Se abrirá una terminal que instala la versión nueva y vuelve a abrir el dashboard. Las terminales que tengas aquí se cerrarán.', yes: 'Actualizar' })) await post('/api/hub/update', {}); };
  return html`<${Note} kind="info" title="Hay una versión nueva de Necodemicon." actions=${html`<${Btn} href="/changelog" kind="ghost">Novedades<//><${Btn} kind="primary" icon="download" onClick=${go}>Actualizar<//>`}>Tienes la ${update.version}${update.latest?.version && update.latest.version !== update.version ? ` y está publicada la ${update.latest.version}` : ''}.<//>`;
}

function ProjectRow({ p, g, editor }) {
  const to = p.kind === 'board' ? `/new?from=board&path=${encodeURIComponent(p.path)}` : projectHref(p.id, 'root');
  return html`<${Row} mark=${html`<${ProjectIcon} name=${p.name} size=${32} src=${p.avatar ? `/api/hub/avatar/${encodeURIComponent(p.id)}?v=${p.avatar}` : null} />`} title=${p.name} text=${p.description || p.path} href=${to}
    meta=${html`${p.pinned && html`<${Icon} name="pin" size=${14} class="accent" />`}<${Git} g=${g || (p.branch && { branch: p.branch })} />${(p.assistants || []).slice(0, 3).map((id) => html`<${AssistantMark} key=${id} id=${id} size=${20} />`)}<small class="muted">${p.opened ? ago(p.opened) : 'sin abrir'}</small>`}
    actions=${html`<${ProjectMenu} p=${p} editor=${editor} />`} />`;
}

export function projects() {
  const { data, git, assistants, updates } = hub.use();
  const all = data.projects.filter((p) => !p.missing), missing = data.projects.filter((p) => p.missing);
  const live = useMemo(() => all.map((p) => ({ ...p, g: git[p.id] })), [data.projects, git]);
  const l = useList('projects', live, {
    noun: ['proyecto', 'proyectos'], views: true, placeholder: 'Buscar proyectos', text: (p) => [p.name, p.description, p.path],
    filters: [
      { id: 'state', name: 'Estado', of: (p) => [p.pinned && 'pinned', p.g?.changes > 0 && 'changes', p.g?.ahead > 0 && 'ahead', p.g?.behind > 0 && 'behind', p.error && 'error', p.kind === 'board' && 'board'].filter(Boolean), order: ['pinned', 'changes', 'ahead', 'behind', 'board', 'error'], label: (v) => ({ pinned: 'Fijados', changes: 'Con cambios sin commit', ahead: 'Con commits sin push', behind: 'Con commits para pull', board: 'Tableros sueltos', error: 'Con errores' })[v] },
      { id: 'assistant', name: 'Asistente', of: (p) => p.assistants || [], label: (v) => assistants?.find((a) => a.id === v)?.name || v },
    ],
    sorts: [
      { id: 'recent', name: 'Abiertos hace poco', cmp: (a, b) => !!b.pinned - !!a.pinned || byDate((p) => p.opened || p.added)(a, b) },
      { id: 'name', name: 'Nombre', cmp: byName() }, { id: 'changes', name: 'Más cambios', cmp: (a, b) => (b.g?.changes || 0) - (a.g?.changes || 0) || byName()(a, b) },
      { id: 'todo', name: 'Más tickets pendientes', cmp: (a, b) => (b.planner?.todo || 0) - (a.planner?.todo || 0) || byName()(a, b) },
    ],
  });
  const busy = Object.values(git).filter((g) => g.changes).length;
  return html`<div class="page wide">
    <section class="hero">
      <${Mage} vortex size=${188} class="hero-mage" />
      <div class="grow">
        <p class="kicker">Necodemicon · Invoca orden en el caos</p>
        <h1>${all.length ? 'Tus proyectos' : 'Invoca tu primer proyecto'}</h1>
        <p class="lead">${all.length ? html`${plural(all.length, 'proyecto')}${busy ? ` · ${busy} con cambios sin commit` : ''}. Elige uno para seguir donde lo dejaste.` : 'Planner, asistentes de IA, memoria y documentación en una sola carpeta, listos para trabajar.'}</p>
        <div class="actions"><${Btn} kind="primary" size="lg" icon="plus" href="/new">Nuevo proyecto<//><${Btn} size="lg" icon="folderOpen" onClick=${openFolderAsProject}>Abrir carpeta<//><${Btn} size="lg" kind="ghost" icon="search" onClick=${scan}>Buscar en mi ordenador<//></div>
      </div>
    </section>
    <${UpdateBanner} />
    <${AssistantStrip} list=${assistants} updates=${updates} />
    ${all.length > 1 && l.bar}
    ${l.empty ? l.none : all.length > 0 && (l.view === 'rows' ? html`<ul class="lrows">${l.list.map((p) => html`<${ProjectRow} key=${p.id} p=${p} g=${p.g} editor=${data.editor} />`)}</ul>` : html`<div class="project-grid">${l.list.map((p) => html`<${ProjectCard} key=${p.id} p=${p} g=${p.g} editor=${data.editor} />`)}
      ${l.list.length === all.length && html`<button type="button" class="project-new" onClick=${() => navigate('/new')}><${Icon} name="plus" size=${26} /><b>Nuevo proyecto</b><small>Desde cero, desde tu código o clonando un repositorio</small></button>`}</div>`)}
    <${Missing} list=${missing} />
  </div>`;
}
