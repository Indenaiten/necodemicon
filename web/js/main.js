// Necodemicon: armazón del dashboard (barra lateral, barra superior, terminal) y rutas.
import { html, render, useEffect, useRef, useState, useErrorBoundary, useMedia, cx, store$, plural } from './lib.js';
import { Emblem, Icon, ProjectIcon, AssistantMark } from './icons.js';
import { Btn, Dialogs, Empty, Kbd, Menu, NARROW, Note, Skeleton, Toasts, attempt, closeDialogs, form } from './ui.js';
import { helpHref, OWN_APPS, appOf, currentRoute, navigate, projectHref, tabHref, useRoute } from './router.js';
import { apply, apps, checkUpdate, closeProject, defaultAssistant, hub, launch, loadApps, loadAssistants, loadGit, loadHub, loadMcpPending, loadPending, openFolder, openProject, project, refresh, saveSettings, settings } from './state.js';
import { TerminalDrawer, dockTerminal, newTerminal, terminalInTab, setScope, term, toggleTerminal, usePlace } from './terminal.js';
import { Frames, dropOtherFrames } from './frames.js';
import { openPalette } from './palette.js';
import { newAppDialog, newDecision, newDoc, newNote, newResource, newSite, newTicket, openFolderAsProject } from './dialogs.js';
import { appSearch } from './own-apps.js';
import { get, post } from './api.js';
import { TasksButton, openTasks } from './tasks-panel.js';
import { pickContainer } from './containers.js';
import { MeMenu, meHref, myMemoryHref } from './people.js';

const HUB_NAV = [
  ['projects', 'Proyectos', 'layers', '/'], ['assistants', 'Asistentes', 'bot', '/assistants'], ['memory', 'Memoria', 'memory', '/memory'], ['services', 'Servicios', 'server', '/services'], ['runtimes', 'Tecnologías', 'stack', '/runtimes'], ['marketplaces', 'Marketplaces', 'store', '/marketplaces'],
  ['me', 'Mi perfil', 'user', '/me'], ['health', 'Salud', 'heart', '/health'], ['settings', 'Ajustes', 'settings', '/settings'], ['changelog', 'Novedades', 'gift', '/changelog'], ['docs', 'Ayuda', 'help', '/docs'],
];
const NAV = [
  [null, [['home', 'Inicio', 'home'], ['planner', 'Planner', 'board'], ['notebook', 'Notebook', 'notebook'], ['pocket', 'Pocket', 'pin']]],
  ['IA', [['assistants', 'Asistentes', 'bot'], ['office', 'Oficina', 'office'], ['resources', 'Recursos', 'puzzle'], ['market', 'Marketplace', 'store'], ['memory', 'Memoria', 'memory'], ['mcp', 'MCP', 'plug']]],
  ['Código', [['workspace', 'Workspace', 'repo'], ['git', 'Git', 'git'], ['catalog', 'Catálogo', 'cube'], ['todos', 'TODOs', 'todo'], ['editor', 'Editor', 'code'], ['openapi', 'API', 'api']]],
  ['Conocimiento', [['docs', 'Documentación', 'docs'], ['media', 'Medios', 'media']]],
  ['Operación', [['services', 'Servicios', 'server'], ['runtimes', 'Tecnologías', 'stack'], ['scripts', 'Scripts', 'terminal'], ['secrets', 'Secretos', 'key'], ['activity', 'Actividad', 'activity'], ['health', 'Salud', 'heart'], ['settings', 'Ajustes', 'settings']]],
];
const HUB_VIEWS = { projects: 'hub', new: 'new', assistants: 'assistants', memory: 'memory', services: 'services', runtimes: 'runtimes', marketplaces: 'hub-settings', settings: 'hub-settings', changelog: 'hub-settings', docs: 'guide', me: 'me', health: 'health' };
// Páginas del proyecto que no salen en la barra lateral. Novedades es la del panel general, pero sin salir del proyecto.
const VIEWS = { ...Object.fromEntries(NAV.flatMap(([, items]) => items.map(([id]) => [id, id]))), editor: 'code', profile: 'profile', changelog: 'hub-settings', me: 'me', diagram: 'diagram' };
const NAMES = { me: 'Mi perfil', diagram: 'Diagrama', terminal: 'Terminal', profile: 'Perfil del proyecto', changelog: 'Novedades' };
const viewName = (id) => NAV.flatMap(([, i]) => i).find(([x]) => x === id)?.[1] || NAMES[id];
/** Las aplicaciones: se ven aquí y también solas, en su pestaña. */
const APPS = ['planner', ...OWN_APPS];
// Páginas que han cambiado de sitio: Repositorios está ahora dentro de Workspace.
const MOVED = {
  repos: (r) => projectHref(r.id, 'workspace'), help: (r) => helpHref(r.sub.join('/')),
};
const HUB_MOVED = { help: (r) => helpHref(r.sub.join('/')), tools: () => `/services${location.search}${location.hash}` };

/* ---------- carga de vistas ---------- */
const loaded = new Map();
const loadView = async (file) => { if (!loaded.has(file)) loaded.set(file, await import(`./views/${file}.js`)); };
function View({ file, name, ...props }) {
  const [, tick] = useState(0);
  const Comp = loaded.get(file);
  useEffect(() => { if (!Comp) void attempt(async () => { await loadView(file); tick((n) => n + 1); }); }, [file]);
  if (!Comp) return html`<div class="page"><${Skeleton} rows=${3} height=${90} /></div>`;
  const C = Comp[name] || Comp.default;
  return html`<${Guarded} key=${name}><${C} ...${props} /><//>`;
}
/** Un fallo en una vista no deja la aplicación en blanco. */
function Guarded({ children }) {
  const [error, reset] = useErrorBoundary((e) => { console.error(e); void post('/api/hub/health/failure', { message: e?.message || String(e), stack: e?.stack, where: currentRoute()?.view }).catch(() => {}); });
  return error ? html`<div class="page"><${Empty} title="Esta vista ha fallado" actions=${html`<${Btn} icon="refresh" kind="primary" onClick=${reset}>Reintentar<//>`}>${String(error.message || error)}<//></div>` : children;
}

/* ---------- barra lateral ---------- */

const hubAvatar = (p) => (p.avatar ? `/api/hub/avatar/${encodeURIComponent(p.id)}?v=${p.avatar}` : null);

function Switcher({ route }) {
  const { info, id } = project.use(), { data, git } = hub.use(), single = data?.single, branch = git[id]?.branch;
  const others = single ? [] : (data?.projects || []).filter((p) => p.kind === 'project' && p.id !== id).slice(0, 8);
  return html`<${Menu} class="switcher" align="start" title=${single ? 'El proyecto' : 'Cambiar de proyecto'} items=${() => [
    { label: 'Perfil del proyecto', icon: 'user', href: projectHref(id, 'profile') }, { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder() }, { label: 'Ajustes del proyecto', icon: 'settings', href: projectHref(id, 'settings') },
    others.length > 0 && { title: 'Cambiar a' }, ...others.map((p) => ({ label: p.name, hint: p.path, mark: html`<${ProjectIcon} name=${p.name} size=${20} src=${hubAvatar(p)} />`, href: projectHref(p.id) })),
    ...(single ? [] : ['-', { label: 'Todos los proyectos', icon: 'layers', href: '/' }, { label: 'Nuevo proyecto', icon: 'plus', href: '/new' }]),
  ]}><${ProjectIcon} name=${info?.name || '…'} size=${32} src=${info?.avatar ? `${info.base}/api/profile/avatar?v=${info.avatar}` : null} /><span class="grow"><b>${info?.name || 'Cargando…'}</b><small>${branch ? html`<${Icon} name="branch" size=${12} />${branch}` : 'Proyecto'}</small></span><${Icon} name="down" size=${15} /><//>`;
}

function Sidebar({ route, mini, setMini, drawer, close }) {
  const { data, update, git, mcpPending, toInstall } = hub.use();
  const p = project.use();
  const inProject = route.scope === 'project';
  const theme = data?.settings?.theme || 'dark';
  const link = (id, name, icon, to, badge) => html`<a key=${id} href=${to} class="nav" aria-current=${route.view === id ? 'page' : undefined} title=${mini ? name : undefined} onClick=${close}><${Icon} name=${icon} /><span>${name}</span>${to === '/docs' && html`<${Icon} name="external" size=${13} class="nav-ext" />`}${badge}</a>`;
  const changes = inProject && git[p.id]?.changes;
  const asking = inProject && mcpPending?.[p.id], wanted = inProject && toInstall?.[p.id];
  const badge = (id) => (id === 'workspace' && changes ? html`<b class="count" title=${plural(changes, 'cambio sin commit', 'cambios sin commit')}>${changes}</b>`
    : id === 'mcp' && asking ? html`<b class="count count-warn" title=${plural(asking, 'solicitud de conexión pendiente', 'solicitudes de conexión pendientes')}>${asking}</b>`
    : id === 'services' && wanted ? html`<b class="count count-warn" title=${plural(wanted, 'servicio común sin instalar', 'servicios comunes sin instalar')}>${wanted}</b>` : null);
  // `neco start`: el dashboard es solo de un proyecto y no enseña los demás.
  const single = data?.single, home = single ? projectHref(single) : '/';
  // Los grupos del menú se pliegan; plegado, enseña solo dónde estás (y lo que pide atención).
  const [closed, setClosed] = useState(() => (store$.get('neco-nav-closed') || '').split('|').filter(Boolean));
  const folded = (g) => !mini && !!g && closed.includes(g);
  const fold = (g) => { const next = closed.includes(g) ? closed.filter((x) => x !== g) : [...closed, g]; setClosed(next); store$.set('neco-nav-closed', next.join('|') || null); };
  const nav = useRef();
  // También al llegar las apps, que alargan el menú y empujan lo de abajo.
  const under = apps.use().list?.length;
  useEffect(() => { nav.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' }); }, [route.view, inProject, under]);
  const recent = single ? [] : (data?.projects || []).filter((x) => x.kind === 'project').slice(0, 6);
  return html`<aside class=${cx('sidebar', drawer && 'open')}>
    <div class="side-top">
      <a class="brand" href=${home} onClick=${close} title=${single ? 'Inicio del proyecto' : 'Todos los proyectos'}><span class="logo"><${Emblem} size=${22} /></span><b>Necodemicon</b></a>
      ${inProject && html`<${Switcher} route=${route} />`}
    </div>
    <nav class="side-nav" aria-label="Secciones" ref=${nav}>
      ${inProject ? NAV.map(([group, items], i) => html`<div class="nav-group" key=${i}>${group && html`<h2><button type="button" aria-expanded=${!folded(group)} title=${folded(group) ? `Mostrar ${group}` : `Plegar ${group}`} onClick=${() => fold(group)}><span>${group}</span><${Icon} name=${folded(group) ? 'right' : 'down'} size=${12} /></button></h2>`}${items.filter(([id]) => !folded(group) || route.view === id || (id === 'mcp' && asking)).map(([id, name, icon]) => APPS.includes(id)
        ? html`<div key=${id} class="nav-with-toggle">${link(id, name, icon, projectHref(route.id, id))}${!mini && html`<a class="nav-toggle" href=${tabHref(route.id, id)} target="_blank" rel="noopener" title="Abrir en una pestaña nueva" aria-label=${`Abrir ${name} en una pestaña nueva`} onClick=${close}><${Icon} name="external" size=${13} /></a>`}</div>`
        : id === 'workspace' ? html`<${WorkspaceNav} key=${id} route=${route} mini=${mini} close=${close} link=${link} badge=${badge(id)} />`
        : link(id, name, icon, projectHref(route.id, id), badge(id)))}</div>`)
        : html`<div class="nav-group">${single && link('back', 'Volver al proyecto', 'undo', home)}${HUB_NAV.filter(([id]) => !single || id !== 'projects').map(([id, name, icon, to]) => link(id, name, icon, to, id === 'changelog' && update?.state === 'outdated' ? html`<b class="count">nueva</b>` : null))}</div>
          ${recent.length > 0 && html`<div class="nav-group"><h2>Recientes</h2>${recent.map((x) => html`<a key=${x.id} class="nav" href=${projectHref(x.id)} title=${x.path} onClick=${close}><${ProjectIcon} name=${x.name} size=${20} src=${hubAvatar(x)} /><span>${x.name}</span></a>`)}</div>`}`}
    </nav>
    <div class="side-foot">
      <${Menu} icon=${theme === 'light' ? 'sun' : 'moon'} title="Tema" align="start" items=${[['dark', 'Oscuro', 'moon'], ['light', 'Claro', 'sun'], ['auto', 'El del sistema', 'settings']].map(([id, label, icon]) => ({ label, icon, checked: theme === id, run: () => saveSettings({ theme: id }) }))} />
      <a class="version" href=${inProject ? projectHref(route.id, 'changelog') : '/changelog'} title=${`Necodemicon ${data?.version || ''} · novedades`}>v${(data?.version || '…').replace(/^(\d+\.\d+\.\d+)-\d+-g[0-9a-f]+$/, '$1+')}</a>
      <span class="grow" />
      <a class="icon-btn" href=${helpHref()} title="Documentación de Necodemicon (en otra pestaña)" aria-label="Ayuda: la documentación de Necodemicon"><${Icon} name="help" size=${17} /></a>
      <${Btn} icon="sidebar" title=${mini ? 'Ampliar la barra' : 'Reducir la barra'} aria-label="Reducir o ampliar la barra lateral" class="hide-narrow" onClick=${() => setMini(!mini)} />
    </div>
  </aside>`;
}

/** Workspace en la barra lateral, con sus apps debajo (se pliegan). */
function WorkspaceNav({ route, mini, close, link, badge }) {
  const { key, list } = apps.use(), [open, setOpen] = useState(() => store$.get('neco-nav-apps', true));
  const toggle = () => { store$.set('neco-nav-apps', !open); setOpen(!open); };
  const mine = key === route.id ? list || [] : [];
  const here = route.view === 'workspace' && route.sub[0];
  return html`<div class="nav-tree">
    <div class="nav-with-toggle">${link('workspace', 'Workspace', 'repo', projectHref(route.id, 'workspace'), badge)}
      ${!mini && mine.length > 0 && html`<button type="button" class="nav-toggle" aria-expanded=${open} aria-label=${open ? 'Ocultar las apps' : 'Ver las apps'} title=${open ? 'Ocultar las apps' : 'Ver las apps'} onClick=${toggle}><${Icon} name=${open ? 'down' : 'right'} size=${14} /></button>`}</div>
    ${!mini && open && mine.length > 0 && html`<div class="nav-sub" role="group" aria-label="Apps del proyecto">${mine.map((a) => html`<a key=${a.id} class="nav" href=${projectHref(route.id, 'workspace', a.id)} aria-current=${here === a.id ? 'page' : undefined} title=${a.project ? 'El propio proyecto' : a.path} onClick=${close}>
      <i class=${`app-dot${a.exists ? '' : ' off'}`} /><span>${a.project ? 'Proyecto' : a.name}</span>${a.changes > 0 && html`<b class="count" title=${plural(a.changes, 'cambio sin commit', 'cambios sin commit')}>${a.changes}</b>`}</a>`)}</div>`}
  </div>`;
}

/* ---------- barra superior ---------- */
function RuntimePill() {
  const { runtime, applying } = project.use();
  if (applying) return html`<span class="pill busy" role="status"><span class="spin" />Aplicando…</span>`;
  if (!runtime) return null;
  if (!runtime.stale) return html`<span class="pill ok" title="Los asistentes ven la última configuración"><${Icon} name="check" size=${14} /><span class="hide-narrow">Al día</span></span>`;
  return html`<button type="button" class="pill warn" title=${runtime.installed ? `Sin aplicar: ${runtime.files.join(', ')}` : 'Genera los ficheros que leen los asistentes'} onClick=${() => apply()}><${Icon} name="refresh" size=${14} /><span class="wide-only">${runtime.installed ? `Aplicar ${plural(runtime.pending, 'cambio')}` : 'Generar configuración'}</span><span class="narrow-only">${runtime.installed ? runtime.pending : '!'}</span></button>`;
}

const CREATE = [
  ['Ticket', 'ticket', () => newTicket()], ['Nota', 'notebook', () => newNote()], ['Sitio en Pocket', 'pin', () => newSite()], null,
  ['Página de documentación', 'docs', () => newDoc()], ['Decisión', 'scroll', () => newDecision()], null,
  ['Agente', 'bot', () => newResource('agents')], ['Skill', 'wand', () => newResource('skills')], ['Regla', 'rule', () => newResource('rules')], ['Prompt', 'prompt', () => newResource('prompts')], ['Servidor MCP', 'plug', () => newResource('mcps')], ['Componente', 'cube', () => newResource('components')], null,
  ['App', 'repo', () => newAppDialog()], ['Proyecto', 'plus', () => navigate('/new')], null,
  ['Invocar algo ya hecho…', 'wand', () => summon()],
];

const summon = (type) => { void import('./summon.js').then((m) => m.summonDialog(type)); };

function LaunchButton() {
  const { data } = project.use(), s = hub.use().data?.settings;
  if (!data) return null;
  const active = data.assistants.filter((a) => a.active), main = defaultAssistant() || active[0];
  if (!main) return html`<${Btn} kind="primary" icon="bot" href=${projectHref(project.get().id, 'assistants')}>Elegir asistente<//>`;
  const other = s?.launchMode === 'external' ? 'integrated' : 'external';
  return html`<span class="split"><${Btn} kind="primary" icon=${main.installed ? 'play' : 'download'} title=${main.installed ? `Abre ${main.name} en este proyecto` : `${main.name} no está instalado: se instala y se abre`} onClick=${() => launch(main.id)}><span class="wide-only">${main.name}</span><//>
    <${Menu} kind="primary" icon="down" title="Más formas de abrir" items=${[
      active.length > 1 && { title: 'Abrir' }, ...active.filter((a) => a.id !== main.id).map((a) => ({ label: a.name, hint: a.installed ? a.version : 'Sin instalar', mark: html`<${AssistantMark} id=${a.id} size=${22} />`, run: () => launch(a.id) })),
      { label: other === 'external' ? `${main.name} en otra ventana` : `${main.name} en la terminal integrada`, icon: other === 'external' ? 'external' : 'terminal', run: () => launch(main.id, other) },
      active.some((a) => a.id === 'opencode') && { label: 'Chat de OpenCode', hint: 'En el navegador, sin terminal', icon: 'chat', href: projectHref(project.get().id, 'assistants', 'chat') },
      '-', { label: 'Terminal en el proyecto', icon: 'terminal', run: () => newTerminal({ cwd: 'root' }) }, { label: 'Elegir asistentes', icon: 'settings', href: projectHref(project.get().id, 'assistants') },
    ]} /></span>`;
}

/** El planner, el Notebook y Pocket, a su pestaña: por donde se iba. */
const InTab = ({ route }) => APPS.includes(route.view) && html`<${Btn} class="in-tab" icon="external" href=${tabHref(route.id, route.view, route.sub, route.view === 'planner' ? '' : route.query.toString())} target="_blank" rel="noopener" title=${`Abrir ${viewName(route.view)} en una pestaña nueva`} aria-label=${`Abrir ${viewName(route.view)} en una pestaña nueva`}><span class="wide-only">En una pestaña nueva</span><//>`;

const createItems = (single) => CREATE.filter((c) => !(single && c?.[0] === 'Proyecto')).map((c) => (c ? { label: c[0], icon: c[1], run: c[2] } : '-'));

/** En el móvil: dónde estás, lo que pide atención y tu perfil. Lo demás va en la barra de abajo. */
function SmallTopbar({ route }) {
  const { info } = project.use(), { data, git } = hub.use(), inProject = route.scope === 'project', branch = inProject && git[route.id]?.branch;
  return html`<header class="topbar small">
    ${inProject ? html`<a class="here" href=${projectHref(route.id)} title="Inicio del proyecto"><${ProjectIcon} name=${info?.name || '…'} size=${30} src=${info?.avatar ? `${info.base}/api/profile/avatar?v=${info.avatar}` : null} /><span><b>${info?.name || 'Cargando…'}</b><small>${branch ? html`<${Icon} name="branch" size=${11} />${branch}` : viewName(route.view) || 'Proyecto'}</small></span></a>`
      : html`<a class="here" href=${data?.single ? projectHref(data.single) : '/'}><span class="logo"><${Emblem} size=${21} /></span><span><b>Necodemicon</b></span></a>`}
    <span class="grow" />
    ${inProject && html`<${InTab} route=${route} /><${RuntimePill} />`}
    <${TasksButton} />
    <${MeMenu} project=${inProject ? { id: route.id } : null} />
  </header>`;
}

/** La barra de abajo del móvil: lo de todos los días, al alcance del pulgar. */
function DockBar({ route, openMenu, search }) {
  const t = term.use(), { data, mcpPending, toInstall } = hub.use(), p = project.use(), inProject = route.scope === 'project', single = data?.single;
  const live = t.tabs.filter((x) => !x.exited).length, asks = inProject ? (mcpPending?.[p.id] || 0) + (toInstall?.[p.id] || 0) : 0;
  const active = (p.data?.assistants || []).filter((a) => a.active), main = defaultAssistant() || active[0];
  const other = data?.settings?.launchMode === 'external' ? 'integrated' : 'external';
  return html`<nav class="dockbar" aria-label="Accesos rápidos">
    <button type="button" class="dock" onClick=${openMenu}><${Icon} name="menu" size=${21} /><span>Menú</span>${asks > 0 && html`<b class="count count-warn">${asks}</b>`}</button>
    <button type="button" class="dock" onClick=${search}><${Icon} name="search" size=${21} /><span>Buscar</span></button>
    ${!inProject ? !single && html`<a class="dock main" href="/new" aria-label="Nuevo proyecto"><span class="dock-orb"><${Icon} name="plus" size=${22} /></span><span>Nuevo</span></a>`
      : main ? html`<${Menu} class="dock main" title="Abrir un asistente" items=${() => [{ title: 'Abrir un asistente' }, ...[main, ...active.filter((a) => a.id !== main.id)].map((a) => ({ label: a.name, hint: a.installed ? a.version : 'Sin instalar: se instala y se abre', mark: html`<${AssistantMark} id=${a.id} size=${26} />`, run: () => launch(a.id) })),
          '-', active.some((a) => a.id === 'opencode') && { label: 'Chat de OpenCode', hint: 'En el navegador, sin terminal', icon: 'chat', href: projectHref(p.id, 'assistants', 'chat') },
          other === 'integrated' && { label: `${main.name} en la terminal integrada`, icon: 'terminal', run: () => launch(main.id, other) }, { label: 'Elegir asistentes', icon: 'settings', href: projectHref(p.id, 'assistants') }]}><span class="dock-orb"><${Icon} name="play" size=${20} /></span><span>IA</span><//>`
        : html`<a class="dock main" href=${projectHref(route.id, 'assistants')}><span class="dock-orb"><${Icon} name="bot" size=${20} /></span><span>IA</span></a>`}
    ${inProject ? html`<${Menu} class="dock" title="Crear" items=${() => [{ title: 'Crear' }, ...createItems(single)]}><${Icon} name="plus" size=${21} /><span>Crear</span><//>`
      : !single && html`<${Menu} class="dock" title="Abrir un proyecto" items=${[{ label: 'Abrir una carpeta como proyecto', icon: 'folderOpen', run: openFolderAsProject }, { label: 'Invocar desde su repositorio', icon: 'wand', href: '/new?from=summon' }]}><${Icon} name="folderOpen" size=${21} /><span>Abrir</span><//>`}
    <button type="button" class=${cx('dock', t.open && 'on')} aria-pressed=${t.open} onClick=${() => toggleTerminal()}><${Icon} name="terminal" size=${21} /><span>Terminal</span>${live > 0 && html`<b class="count">${live}</b>`}</button>
  </nav>`;
}

function Topbar({ route, search }) {
  const t = term.use(), inProject = route.scope === 'project', live = t.tabs.filter((x) => !x.exited).length, single = hub.use().data?.single;
  return html`<header class="topbar">
    <button type="button" class="searchbox" aria-label="Buscar o ir a…" onClick=${search}><${Icon} name="search" size=${16} /><span>Buscar o ir a…</span><${Kbd}>Ctrl K<//></button>
    ${inProject && html`<${InTab} route=${route} />`}
    <span class="grow" />
    ${inProject && html`<${RuntimePill} />`}
    <${TasksButton} />
    <button type="button" class=${cx('icon-btn', 'term-toggle', t.open && 'on')} aria-pressed=${t.open} title="Terminal (Ctrl J)" aria-label="Terminal" onClick=${() => toggleTerminal()}><${Icon} name="terminal" />${live > 0 && html`<b class="count">${live}</b>`}</button>
    ${inProject ? html`<${Menu} class="create" icon="plus" label="Crear" items=${createItems(single)} /><${Btn} class="summon-btn" icon="wand" title="Trae algo ya hecho: apps, servicios, documentos, componentes, agentes…" aria-label="Invocar" onClick=${() => summon()}><span class="wide-only">Invocar</span><//><${LaunchButton} />`
      : route.view !== 'new' && !single && html`<${Btn} icon="folderOpen" title="Abrir una carpeta como proyecto" aria-label="Abrir" onClick=${openFolderAsProject}><span class="wide-only">Abrir</span><//><${Btn} icon="wand" title="Monta aquí un proyecto que ya existe, desde su repositorio" aria-label="Invocar" href="/new?from=summon"><span class="wide-only">Invocar</span><//><${Btn} kind="primary" icon="plus" href="/new">Nuevo proyecto<//>`}
    <${MeMenu} project=${inProject ? { id: route.id } : null} />
  </header>`;
}

/* ---------- proyecto que no se puede abrir ---------- */
function ProjectError({ error }) {
  if (error.code === 'yaml') return html`<${View} file="settings" name="BrokenManifest" error=${error} />`;
  return html`<div class="page"><${Empty} title="No se puede abrir este proyecto" actions=${html`${!hub.get().data?.single && html`<${Btn} href="/" kind="primary">Ver todos los proyectos<//>`}<${Btn} icon="refresh" onClick=${() => location.reload()}>Reintentar<//>`}>${error.message}<//></div>`;
}

/* ---------- conexión con el servidor ---------- */
function useServer() {
  const [down, setDown] = useState(false);
  useEffect(() => {
    let pid = null, misses = 0;
    const beat = async () => {
      try {
        const p = await get('/api/ping');
        // Otro proceso: el testigo de las terminales ya no vale y la interfaz puede ser de otra versión.
        if (pid && p.pid !== pid) { location.reload(); return; }
        pid = p.pid; misses = 0; setDown(false);
      } catch { if (++misses >= 2) setDown(true); }
    };
    void beat();
    const timer = setInterval(() => { if (!document.hidden || misses) void beat(); }, 4000);
    return () => clearInterval(timer);
  }, []);
  return down;
}

function commands(route) {
  const go = (view, sub) => () => navigate(projectHref(route.id, view, sub));
  const single = hub.get().data?.single;
  const everyone = !single && { group: 'Ir a', label: 'Todos los proyectos', icon: 'layers', run: () => navigate('/') };
  const base = [
    everyone, !single && { group: 'Acciones', label: 'Nuevo proyecto', icon: 'plus', run: () => navigate('/new') },
    !single && { group: 'Acciones', label: 'Invocar un proyecto desde su repositorio', icon: 'wand', words: 'summon recrear clonar manifiesto', run: () => navigate('/new?from=summon') },
    !single && { group: 'Acciones', label: 'Abrir una carpeta como proyecto', icon: 'folderOpen', run: openFolderAsProject }, { group: 'Acciones', label: 'Nueva terminal', icon: 'terminal', run: () => newTerminal(route.scope === 'project' ? { cwd: 'root' } : {}) },
    { group: 'Acciones', label: 'Terminal abajo', icon: 'dockBottom', run: () => dockTerminal('bottom') }, { group: 'Acciones', label: 'Terminal arriba', icon: 'dockTop', run: () => dockTerminal('top') },
    { group: 'Acciones', label: 'Terminal en una columna a la derecha', icon: 'dockSide', run: () => dockTerminal('side') }, { group: 'Acciones', label: 'Terminal a pantalla completa', icon: 'max', run: () => dockTerminal('full') }, { group: 'Acciones', label: 'Terminal en una pestaña nueva', icon: 'external', run: () => terminalInTab(route.scope === 'project' ? route : null) },
    { group: 'Ir a', label: 'En marcha: tareas, terminales y servicios', icon: 'activity', words: 'segundo plano instalaciones descargas progreso', run: openTasks },
    { group: 'Acciones', label: 'Terminal de un servicio', icon: 'terminal', words: 'docker contenedor exec máquina', run: () => pickContainer() },
    { group: 'Acciones', label: 'Cambiar entre tema claro y oscuro', icon: 'sun', run: () => saveSettings({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' }) },
    { group: 'Ir a', label: 'Asistentes de este ordenador', icon: 'bot', run: () => navigate('/assistants') }, { group: 'Ir a', label: 'Servicios y programas de este ordenador', icon: 'server', words: 'herramientas git docker java node', run: () => navigate('/services') }, { group: 'Ir a', label: 'Tecnologías de este ordenador', icon: 'stack', words: 'node java python go versiones nvm jdk instalar mise', run: () => navigate('/runtimes') }, { group: 'Ir a', label: 'Preferencias de Necodemicon', icon: 'settings', run: () => navigate('/settings') }, { group: 'Ir a', label: 'Novedades', icon: 'gift', run: () => navigate('/changelog') },
    ...[['', 'Mi perfil', 'user', 'yo usuario cuenta foto'], ['passwords', 'Mis contraseñas', 'lock', 'claves accesos gestor']].map(([tab, label, icon, words]) => ({ mine: true, group: 'Ir a', label, icon, words, run: () => navigate(meHref(tab)) })),
    { mine: true, group: 'Ir a', label: 'Memoria personal', icon: 'memory', words: 'ia sabe de mí gustos personalidad', run: () => navigate(myMemoryHref()) },
    { group: 'Ir a', label: 'Salud de Necodemicon', icon: 'heart', words: 'health doctor diagnóstico problemas estado versión', run: () => navigate(route.scope === 'project' ? projectHref(route.id, 'health', 'necodemicon') : '/health') },
    { group: 'Ajustes', label: 'Idioma', icon: 'globe', words: 'language idioma english inglés español spanish', run: () => navigate('/settings') }, { group: 'Ajustes', label: 'Tema y colores', icon: 'sun', words: 'apariencia aspecto oscuro claro piel', run: () => navigate('/settings') }, { group: 'Ajustes', label: 'Buscar actualizaciones', icon: 'refresh', words: 'versión nueva update', run: () => { void navigate('/settings'); void checkUpdate(); } },
    { group: 'Ajustes', label: 'Carpeta para proyectos nuevos', icon: 'folder', words: 'dónde se crean ruta', run: () => navigate('/settings') }, { group: 'Ajustes', label: 'Dónde se abren los asistentes', icon: 'terminal', words: 'ventana terminal integrada', run: () => navigate('/settings') },
    { group: 'Ir a', label: 'Documentación de Necodemicon', icon: 'help', words: 'ayuda guías manual cómo', run: () => navigate(helpHref()) },
  ].filter(Boolean);
  if (route.scope !== 'project') return base.sort((a, b) => a.group.localeCompare(b.group));
  const active = project.get().data?.assistants.filter((a) => a.active) || [];
  return [
    ...NAV.flatMap(([, items]) => items).map(([id, label, icon]) => ({ group: 'Ir a', label, icon, run: go(id) })),
    { group: 'Ir a', label: 'Ubicaciones de los ficheros', icon: 'folder', words: 'rutas donde', run: go('settings', 'locations') },
    ...active.map((a) => ({ group: 'Acciones', label: `Abrir ${a.name}`, icon: 'play', run: () => launch(a.id) })),
    ...CREATE.filter(Boolean).map(([label, icon, run]) => ({ group: 'Crear', label: `Nuevo: ${label.toLowerCase()}`, icon, words: `crear ${label}`, run })),
    { group: 'Crear', label: 'Invocar…', icon: 'wand', words: 'summon catálogo plantilla servicio componente documento', run: () => summon() },
    { group: 'Acciones', label: 'Aplicar la configuración a los asistentes', icon: 'refresh', run: () => apply() }, { group: 'Acciones', label: 'Abrir la carpeta del proyecto', icon: 'folderOpen', run: () => openFolder() },
    ...base.filter((b) => b.mine), { group: 'Ir a', label: 'Perfil del proyecto', icon: 'info', words: 'equipo tecnologías enlaces', run: go('profile') },
    ...base.filter((b) => b.group === 'Acciones' && b.label !== 'Nuevo proyecto'), everyone,
  ].filter(Boolean);
}

/* ---------- Notebook y Pocket: cada uno, su aplicación ---------- */
function OwnApp({ route, p, name, down, search, children }) {
  const inProject = route.scope === 'project';
  const theme = hub.use().data?.settings?.theme || 'dark', { info } = p, [label, icon] = { notebook: ['Notebook', 'notebook'], pocket: ['Pocket', 'pin'], terminal: ['Terminal', 'terminal'] }[name];
  return html`<div class=${cx('own-app', `is-${name}`)}>
    <header class="own-bar">
      <a class="own-brand" href=${inProject ? projectHref(route.id, name) : '/terminal'} title=${inProject ? `${label} de ${info?.name || 'este proyecto'}` : label}><span class="own-logo"><${Icon} name=${icon} size=${18} /></span><b>${label}</b></a>
      ${inProject && info && html`<span class="own-proj"><${ProjectIcon} name=${info.name} size=${20} src=${info.avatar ? `${info.base}/api/profile/avatar?v=${info.avatar}` : null} /><span>${info.name}</span></span>`}
      <span class="grow" />
      ${name !== 'terminal' && html`<button type="button" class="searchbox" aria-label="Buscar o ir a…" onClick=${search}><${Icon} name="search" size=${16} /><span>Buscar en ${label}…</span><${Kbd}>Ctrl K<//></button>
      <span class="grow" />`}
      <${Menu} icon=${theme === 'light' ? 'sun' : 'moon'} title="Tema" items=${[['dark', 'Oscuro', 'moon'], ['light', 'Claro', 'sun'], ['auto', 'El del sistema', 'settings']].map(([id, l, i]) => ({ label: l, icon: i, checked: theme === id, run: () => saveSettings({ theme: id }) }))} />
    </header>
    ${down && html`<div class="down"><${Note} kind="error" title="Necodemicon se ha cerrado.">Vuelve a abrirlo con <code>neco</code> en una terminal: esta página se conecta sola.<//></div>`}
    ${name === 'terminal' ? html`<${TerminalDrawer} page project=${inProject ? { id: route.id } : null} />` : html`<main class="view" tabindex="-1">${children}</main>`}
    <${Dialogs} /><${Toasts} />
  </div>`;
}

/* ---------- aplicación ---------- */
function App() {
  const route = useRoute(), h = hub.use(), p = project.use(), down = useServer(), small = useMedia(NARROW), place = usePlace();
  const [mini, setMiniState] = useState(store$.get('neco-mini') === '1'), [drawer, setDrawer] = useState(false);
  const setMini = (v) => { setMiniState(v); store$.set('neco-mini', v ? '1' : null); };
  const inProject = route.scope === 'project';
  const own = appOf(), t = term.use();
  const search = () => (['terminal', 'diagram'].includes(own) ? null : own ? appSearch.get().open?.() : openPalette(commands(currentRoute())));

  useEffect(() => { void loadHub().then((d) => { if (d) { window.necoTheme.set(d.settings.theme); window.necoTheme.skin(d.skin?.css || ''); } }); void loadAssistants().catch(() => {}); void checkUpdate(); }, []);
  // En la pantalla de proyectos, el git de todos; dentro de uno se pide el suyo al cargarlo.
  useEffect(() => { if (!inProject) void loadGit(); }, [inProject]);
  useEffect(() => {
    if (inProject) { dropOtherFrames(route.id); void openProject(route.id); } else { closeProject(); dropOtherFrames(null); if (h.data) void setScope({ scope: 'hub', base: '/api/hub', ...h.data.terminal }); }
  }, [route.scope, route.id, !!h.data]);
  useEffect(() => { closeDialogs(); setDrawer(false); document.querySelector('.view')?.scrollTo(0, 0); }, [route.scope, route.id, route.view]);
  // Con un solo proyecto (neco start), la pantalla de proyectos, la de crear uno y los demás proyectos llevan a él.
  // La vista se pide a la vez que los datos del proyecto, no después.
  useEffect(() => { if (inProject) loadView(VIEWS[route.view] || 'home').catch(() => {}); }, [inProject, route.view]);
  const single = h.data?.single;
  useEffect(() => {
    if (single && ((route.scope === 'hub' && ['projects', 'new'].includes(route.view)) || (route.scope === 'project' && route.id !== single))) void navigate(projectHref(single), { replace: true });
  }, [single, route.scope, route.view, route.id]);
  // El número de cambios de git se refresca al volver a la ventana.
  useEffect(() => { const f = () => { if (!document.hidden) { void loadGit(); void loadMcpPending(); if (project.get().data) void loadApps(); } }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  // Una IA de fuera puede pedir entrar en cualquier momento: se mira cada 15 s (y al volver a la pestaña).
  useEffect(() => { void loadMcpPending(); const t = setInterval(() => { if (!document.hidden) void loadMcpPending(); }, 15000); return () => clearInterval(t); }, []);
  useEffect(() => { if (p.version) void loadGit(); }, [p.version]);
  useEffect(() => { if (p.id) void loadPending(); }, [p.id]);
  useEffect(() => { if (inProject && p.id === route.id && p.data) void loadApps(); }, [p.id, !!p.data, p.version]);
  useEffect(() => { const to = (inProject ? MOVED : HUB_MOVED)[route.view]; if (to) void navigate(to(route), { replace: true }); }, [inProject, route.view, route.id]);
  useEffect(() => {
    if (['diagram', 'docs'].includes(route.view)) return; // llevan el nombre del diagrama o de la guía
    const name = inProject ? viewName(route.view) : route.view === 'new' ? 'Nuevo proyecto' : HUB_NAV.find(([id]) => id === route.view)?.[1];
    document.title = [name, inProject && p.info?.name, 'Necodemicon'].filter(Boolean).join(' · ');
  }, [route.view, inProject, p.info]);
  useEffect(() => {
    const onKey = (e) => {
      // Dentro de la terminal las teclas son del programa que esté abierto.
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.target.closest?.('.term-pane')) return;
      if (e.key === 'k') { e.preventDefault(); void search(); }
      if (e.key === 'j' && !appOf()) { e.preventDefault(); toggleTerminal(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const ready = !inProject || (p.id === route.id);
  let body;
  if (h.error && !h.data) body = html`<div class="page"><${Empty} title="Necodemicon no responde" actions=${html`<${Btn} kind="primary" icon="refresh" onClick=${() => loadHub()}>Reintentar<//>`}>${h.error.message}<//></div>`;
  else if (!inProject) body = h.data && !HUB_MOVED[route.view] ? HUB_VIEWS[route.view] ? html`<${View} file=${HUB_VIEWS[route.view]} name=${route.view} route=${route} />` : html`<div class="page"><${Empty} title="Aquí no hay nada" actions=${html`<${Btn} kind="primary" href="/">Ir a los proyectos<//>`}>Esta página no existe o ha cambiado de sitio.<//></div>` : html`<div class="page"><${Skeleton} rows=${4} height=${110} /></div>`;
  else if (ready && p.error) body = html`<${ProjectError} error=${p.error} />`;
  else if (!ready || !p.data) body = html`<div class="page"><${Skeleton} rows=${4} height=${110} /></div>`;
  else if (!VIEWS[route.view] && !MOVED[route.view] && route.view !== 'terminal') body = html`<div class="page"><${Empty} title="Aquí no hay nada" actions=${html`<${Btn} kind="primary" href=${projectHref(route.id)}>Ir al inicio del proyecto<//>`}>Esta página no existe o ha cambiado de sitio.<//></div>`;
  else body = html`<${View} key=${route.id} file=${VIEWS[route.view] || 'home'} name=${VIEWS[route.view] ? route.view : 'home'} route=${route} p=${p} />`;

  if (own === 'docs') return html`<div class="own-app">${h.data ? body : html`<div class="page"><${Skeleton} rows=${3} height=${120} /></div>`}<${Dialogs} /><${Toasts} /></div>`;
  if (own === 'diagram') return html`<div class="own-app">${body}<${Dialogs} /><${Toasts} /></div>`;
  if (own) return html`<${OwnApp} route=${route} p=${p} down=${down} name=${own} search=${search}>${body}<//>`;
  return html`<div class=${cx('app', mini && !small && 'mini')}>
    <${Sidebar} route=${route} mini=${mini && !small} setMini=${setMini} drawer=${drawer} close=${() => setDrawer(false)} />
    ${drawer && html`<div class="scrim" onClick=${() => setDrawer(false)} />`}
    <div class=${cx('shell-main', t.open && place === 'side' && 'term-side')} style=${`--term-w:${t.width}px`}>
      ${small ? html`<${SmallTopbar} route=${route} />` : html`<${Topbar} route=${route} search=${search} />`}
      ${down && html`<div class="down"><${Note} kind="error" title="Necodemicon se ha cerrado.">Vuelve a abrirlo con <code>${single ? 'neco start' : 'neco'}</code> en una terminal: esta página se conecta sola.<//></div>`}
      <div class="stage"><main class=${cx('view', inProject && OWN_APPS.includes(route.view) && `is-${route.view}`)} tabindex="-1">${body}</main><${Frames} /></div>
      <${TerminalDrawer} project=${inProject ? { id: route.id } : null} />
      ${small && html`<${DockBar} route=${route} openMenu=${() => setDrawer(true)} search=${search} />`}
    </div>
    <${Dialogs} /><${Toasts} />
  </div>`;
}

const root = document.getElementById('app');
root.replaceChildren();
render(html`<${App} />`, root);
