// Workspace: las apps del proyecto (y el propio proyecto) en un solo sitio. Cada app tiene su ficha con el README,
// el CHANGELOG (Keep a Changelog), su git (cambios, historial, ramas), sus TODOs y la documentación que le toca.
// Sustituye a las antiguas páginas Repositorios y Git: sus direcciones llevan aquí.
import { html, useEffect, useMemo, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Dialog, Empty, Loaded, Menu, Note, PageHead, Tabs, Tag, attempt, confirm, open, toast, useLoad } from '../ui.js';
import { change, href, loadApps, loadGit, openFolder, project } from '../state.js';
import { navigate } from '../router.js';
import { downloadRepos as download, newAppDialog } from '../dialogs.js';
import { newTerminal } from '../terminal.js';
import { Diff } from '../diff.js';
import { ReadmeView, VersionTag } from '../readme.js';
import { ChangelogView } from '../app-changelog.js';
import { TodoList } from './todos.js';
import { Repo } from './git.js';
import { Tickets } from '../tickets.js';

const TABS = [
  { id: 'readme', name: 'Resumen', icon: 'docs' }, { id: 'changelog', name: 'Changelog', icon: 'history' }, { id: 'git', name: 'Git', icon: 'git' },
  { id: 'todos', name: 'TODOs', icon: 'todo' }, { id: 'docs', name: 'Documentación', icon: 'scroll' },
];
const appHref = (id, tab = 'readme', ...rest) => href('workspace', [id, tab === 'readme' && !rest.length ? '' : tab, ...rest].filter(Boolean).join('/'));
/** Abre un fichero del proyecto en el VS Code integrado, en su línea si la hay. */
export const openInEditor = (path, line) => navigate(href('code', '', `open=${enc(path)}${line ? `&line=${line}` : ''}`));

function Changes({ name, close }) {
  const st = useLoad(() => project.get().api.w.get(`/repos/${enc(name)}/changes`), []);
  return html`<${Dialog} side width=${860} icon="repo" title=${`Cambios en ${name}`} onClose=${() => close()}><${Loaded} from=${st} rows=${2} height=${140}>${(d) => html`<${Diff} text=${d.diff} empty=${d.files.length ? `${plural(d.files.length, 'fichero nuevo', 'ficheros nuevos')} sin seguimiento: ${d.files.map((f) => f.file).join(', ')}` : 'Sin cambios'} />`}<//><//>`;
}

/** Las apps (resumen de /apps) con lo que sabe /repos de cada una: si está descargada, de dónde viene, si va por delante… */
function useApps(p) {
  const st = useLoad(async () => {
    const [apps, repos] = await Promise.all([p.api.w.get('/apps'), p.api.w.get('/repos').catch(() => [])]);
    return apps.map((a) => ({ ...a, repo: a.project ? null : repos.find((r) => r.name === a.id) || null }));
  }, [p.id, p.ws]);
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  return st;
}

const NewApp = ({ kind = 'primary', reload }) => {
  const create = async (how) => { if (await newAppDialog({ how })) { await reload(); void loadApps(); } };
  return html`<span class="split"><${Btn} kind=${kind} icon="plus" onClick=${() => create('repo')}>Nueva app<//><${Menu} kind=${kind} icon="down" title="Otras formas de empezar" items=${[
    { label: 'De un repositorio', hint: 'GitHub, otra dirección de git o una carpeta', icon: 'download', run: () => create('repo') },
    { label: 'De una plantilla', hint: 'Una app ya probada de tus marketplaces', icon: 'layers', run: () => create('template') },
    { label: 'Vacía', hint: 'Una carpeta nueva con su git', icon: 'plus', run: () => create('empty') },
  ]} /></span>`;
};

function appMenu(p, a, reload) {
  const remove = async () => {
    if (!(await confirm({ title: `¿Quitar ${a.name}?`, text: `Deja de formar parte del proyecto. La carpeta ${a.path} se queda donde está, con lo que tenga dentro.`, yes: 'Quitar', danger: true }))) return;
    if (await change((api) => api.w.del(`/repos/${enc(a.id)}`), 'App quitada del proyecto')) { await reload(); void loadApps(); void navigate(href('workspace')); }
  };
  return [
    a.exists && { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(a.path) },
    a.exists && { label: 'Terminal aquí', icon: 'terminal', run: () => newTerminal({ dir: a.path, workspace: p.ws }) },
    a.exists && a.readme && { label: `Editar ${a.readme}`, icon: 'code', run: () => openInEditor(a.path === '.' ? a.readme : `${a.path}/${a.readme}`) },
    a.changes > 0 && !a.project && { label: 'Ver los cambios', icon: 'eye', run: () => { void open(Changes, { name: a.id }); } },
    !a.project && '-', !a.project && { label: 'Quitar del proyecto', icon: 'trash', danger: true, run: remove },
  ];
}

/* ---------- resumen de todas las apps ---------- */
function AppCard({ p, a, reload }) {
  const r = a.repo, missing = !a.exists && r && a.mode !== 'local';
  return html`<article class=${`card app-card${a.project ? ' is-project' : ''}`}>
    <header>
      <span class="page-icon"><${Icon} name=${a.project ? 'home' : a.mode === 'local' ? 'folder' : 'repo'} size=${18} /></span>
      <div class="grow"><h2><a href=${appHref(a.id)}>${a.name}</a></h2><small class="mono">${a.project ? 'Raíz del proyecto' : a.path}</small></div>
      <${Menu} title=${`Opciones de ${a.name}`} items=${appMenu(p, a, reload)} />
    </header>
    ${a.description && html`<p class="app-desc">${a.description}</p>`}
    ${a.exists ? html`<div class="facts">
        ${a.branch && html`<${Tag} icon="branch">${a.branch}<//>`}${a.version && html`<${VersionTag} version=${a.version} />`}
        ${!a.git && html`<${Tag} kind="warn">sin git<//>`}${r?.tags?.includes('WORKTREE') && html`<${Tag}>enlazado<//>`}
      </div>
      <p class="repo-state">${a.changes > 0 ? html`<${Icon} name="edit" size=${15} class="warn" /><a href=${appHref(a.id, 'git')}>${plural(a.changes, 'cambio sin confirmar', 'cambios sin confirmar')}</a>` : a.git ? html`<${Icon} name="check" size=${15} class="ok" />Sin cambios` : html`<${Icon} name="info" size=${15} />Sin repositorio git`}${r?.ahead > 0 && html` · ${r.ahead} por subir`}${r?.behind > 0 && html` · <b class="warn">${r.behind} por traer</b>`}</p>
      <ul class="app-has">
        <li class=${a.readme ? 'on' : ''}><${Icon} name="docs" size=${14} />${a.readme || 'Sin README'}</li>
        <li class=${a.changelog ? 'on' : ''}><${Icon} name="history" size=${14} />${a.changelog || 'Sin CHANGELOG'}</li>
        ${a.docs && html`<li class="on"><${Icon} name="scroll" size=${14} />Docs en ${a.docs}</li>`}
      </ul>
      <footer><${Btn} size="sm" kind="primary" iconEnd="right" href=${appHref(a.id)}>Abrir<//><${Btn} size="sm" kind="ghost" icon="terminal" onClick=${() => newTerminal({ dir: a.path, workspace: p.ws })}>Terminal<//></footer>`
    : missing ? html`<p class="muted">Sin descargar${a.mode === 'worktree' ? ' (enlazado)' : ''}.</p><footer><${Btn} size="sm" kind="primary" icon="download" onClick=${async () => { await download(); await reload(); }}>Descargar<//></footer>`
    : html`<p class="muted">No está en <code>${a.path}</code>.</p>`}
  </article>`;
}

function Overview({ p, st }) {
  const list = st.data || [];
  const missing = list.filter((a) => !a.exists && !a.project && a.mode !== 'local'), lost = list.filter((a) => !a.exists && a.mode === 'local');
  const fetchAll = () => attempt(async () => { const res = await p.api.w.post('/repos/fetch'); await st.reload(); const bad = res.filter((x) => !x.ok && list.find((a) => a.id === x.name)?.exists); toast(bad.length ? `No se ha podido consultar ${bad.map((x) => x.name).join(', ')}` : 'Comprobado', bad.length ? 'error' : 'ok'); });
  return html`<div class="page wide">
    <${PageHead} icon="repo" title="Workspace" desc="El proyecto y sus apps, cada una con su git, su README, su CHANGELOG y lo que queda pendiente. Los asistentes las ven todas y pueden cambiarlas en la misma sesión.">
      ${list.length > 1 && html`<${Btn} icon="refresh" onClick=${fetchAll}>Mirar si hay novedades<//>`}<${NewApp} reload=${st.reload} />
    <//>
    <${Loaded} from=${st} rows=${2} height=${150}>${() => html`
      ${lost.length > 0 && html`<${Note} kind="warn" title=${lost.length === 1 ? `La app ${lost[0].name} ya no está en ${lost[0].path}.` : `${lost.length} apps ya no están en su carpeta.`}>Vuelve a ponerla en su sitio o quítala del proyecto.<//>`}
      ${missing.length > 0 && html`<${Note} kind="warn" title=${missing.length === 1 ? `Falta descargar ${missing[0].name}.` : `Faltan por descargar ${missing.length} repositorios.`} actions=${html`<${Btn} size="sm" kind="primary" icon="download" onClick=${async () => { await download(); await st.reload(); }}>Descargar<//>`}>Hasta entonces los asistentes no los ven.<//>`}
      <div class="repo-grid">${list.map((a) => html`<${AppCard} key=${a.id} p=${p} a=${a} reload=${st.reload} />`)}</div>
      ${list.length === 1 && html`<${Empty} small icon="repo" title="Ninguna app más" actions=${html`<${NewApp} kind="" reload=${st.reload} />`}>Si el proyecto tiene varias partes (backend, frontend, librerías), añádelas: trae las que ya están en un repositorio o crea una nueva, vacía o desde una plantilla. Se guardan en <code>workspace/</code> y cada una conserva su propio git.<//>`}
      <p class="muted small">Convenciones por defecto: <a href="https://www.conventionalcommits.org/es/v1.0.0/" target="_blank" rel="noopener">Conventional Commits</a>, <a href="https://conventionalbranch.org/" target="_blank" rel="noopener">Conventional Branch</a>, <a href="https://keepachangelog.com/es-ES/1.1.0/" target="_blank" rel="noopener">Keep a Changelog</a> y <a href="https://semver.org/lang/es/" target="_blank" rel="noopener">SemVer</a>. Los asistentes las siguen como reglas del proyecto.</p>`}<//>
  </div>`;
}

/* ---------- ficha de una app ---------- */
const parentOf = (f) => (f && f.includes('/') ? f.slice(0, f.lastIndexOf('/') + 1) : '');
/** Une una ruta relativa del Markdown con la carpeta del fichero: «./img/a.png» desde «docs/» → «docs/img/a.png». */
function joinPath(base, rel) {
  const out = [];
  for (const part of `${base}${rel}`.split('/')) { if (part === '..') out.pop(); else if (part && part !== '.') out.push(part); }
  return out.join('/');
}

function ReadmeTab({ p, a }) {
  const st = useLoad(() => p.api.w.get(`/apps/${enc(a.id)}/readme`), [a.id]);
  const image = (src) => (/^(https?:|data:)/.test(src) ? null : p.api.w.url(`/apps/${enc(a.id)}/asset/${joinPath('', src.split('#')[0]).split('/').map(enc).join('/')}`));
  const ref = (to) => { if (/^https?:/.test(to)) window.open(to, '_blank', 'noopener'); else openInEditor(joinPath(a.path === '.' ? '' : `${a.path}/`, to.split('#')[0])); };
  return html`<${Loaded} from=${st} rows=${2} height=${200}>${(d) => (d.content.trim()
    ? html`<${ReadmeView} text=${d.content} image=${image} onRef=${ref} />`
    : html`<${Empty} icon="docs" title="Esta app no tiene README" actions=${a.exists && html`<${Btn} icon="code" onClick=${() => openInEditor(a.path === '.' ? 'README.md' : `${a.path}/README.md`)}>Escribirlo en el editor<//>`}>El README cuenta qué es la app, cómo se arranca y cómo se trabaja en ella. Es lo primero que leen las personas y la IA.<//>`)}<//>`;
}

function ChangelogTab({ p, a }) {
  const st = useLoad(() => p.api.w.get(`/apps/${enc(a.id)}/changelog`), [a.id]);
  const create = () => attempt(async () => { await p.api.w.post(`/apps/${enc(a.id)}/changelog`); await st.reload(); }, 'CHANGELOG.md creado');
  return html`<${Loaded} from=${st} rows=${3} height=${120}>${(d) => html`<${ChangelogView} data=${d} file=${d.path} onCreate=${a.exists ? create : null} />`}<//>`;
}

function GitTab({ p, a, sub }) {
  const st = useLoad(() => p.api.w.get('/git'), [p.id, p.ws]);
  const init = async () => { if (await change((api) => api.post('/git/init'), 'Repositorio creado')) { await st.reload(); void loadGit(); void loadApps(); } };
  return html`<${Loaded} from=${st} rows=${3} height=${110}>${(repos) => {
    const repo = repos.find((r) => r.id === a.id);
    if (!repo) return a.project
      ? html`<${Empty} icon="git" title="El proyecto no tiene git" actions=${html`<${Btn} kind="primary" icon="git" onClick=${init}>Crear el repositorio<//>`}>Con git puedes volver atrás en cualquier momento y la IA trabaja en ramas aparte, sin tocar lo que ya funciona.<//>`
      : html`<${Empty} icon="git" title="Esta app no tiene git">Ábrele una terminal y ejecuta <code>git init</code>, o vuelve a traerla desde su repositorio.<//>`;
    const tab = ['log', 'branches', 'stash'].includes(sub) ? sub : 'changes';
    return html`<${Repo} key=${repo.id} p=${p} repo=${repo} tab=${tab} embedded tabHref=${(t) => appHref(a.id, 'git', t === 'changes' ? '' : t)} />`;
  }}<//>`;
}

function TodosTab({ p, a }) {
  const st = useLoad(() => p.api.w.get(`/todos?app=${enc(a.id)}`), [a.id]);
  return html`<${Loaded} from=${st} rows=${3} height=${90}>${(d) => html`<${TodoList} p=${p} data=${d} app=${a.id} />`}<//>`;
}

function DocsTab({ p, a, reload }) {
  const st = useLoad(() => p.api.get('/docs'), [p.id]);
  const link = (dir) => attempt(async () => { await p.api.w.put(`/apps/${enc(a.id)}/docs`, { dir }); await reload(); }, dir ? 'Documentación relacionada' : 'Relación quitada');
  return html`<${Loaded} from=${st} rows=${2} height=${90}>${(d) => {
    const inside = (s) => !a.project && (s.dir === a.path || s.dir.startsWith(`${a.path}/`));
    const mine = d.sets.filter((s) => inside(s) || (a.docs && s.dir === a.docs) || (a.project && s.main));
    const others = d.sets.filter((s) => !mine.includes(s));
    const open = (s) => href('docs', '', s.main ? '' : `set=${enc(s.id)}`);
    return html`<div class="app-docs">
      ${mine.length ? html`<div class="doc-sets">${mine.map((s) => html`<a key=${s.id} class="card doc-set" href=${open(s)}>
          <span class="page-icon"><${Icon} name="docs" size=${18} /></span><span class="grow"><b>${s.name}</b><small class="mono">${s.dir}/ · ${plural(s.pages.length, 'página')}</small></span>
          ${a.docs === s.dir ? html`<${Tag} kind="accent">relacionada<//>` : inside(s) ? html`<${Tag}>dentro de la app<//>` : html`<${Tag}>del proyecto<//>`}<${Icon} name="right" size=${16} /></a>`)}</div>`
        : html`<${Empty} small icon="docs" title="Sin documentación propia">Relaciona una de las documentaciones del proyecto con esta app y los asistentes la tendrán a mano cuando trabajen en ella.<//>`}
      ${!a.project && html`<${Card} title="Relacionar una documentación" icon="link" desc="La que explica esta app. Los asistentes la consultan cuando trabajan en ella.">
        <div class="row wrap">
          <select aria-label="Documentación" value=${a.docs || ''} onChange=${(e) => link(e.target.value || null)}>
            <option value="">Ninguna</option>${d.sets.filter((s) => !inside(s)).map((s) => html`<option key=${s.id} value=${s.dir}>${s.name} (${s.dir}/)</option>`)}
          </select>
          ${a.docs && html`<${Btn} kind="ghost" icon="trash" onClick=${() => link(null)}>Quitar la relación<//>`}
          <span class="grow" /><${Btn} icon="plus" href=${href('docs')}>Ir a la documentación<//>
        </div>
      <//>`}
      ${others.length > 0 && mine.length > 0 && html`<p class="muted small">El proyecto tiene ${plural(others.length, 'documentación más', 'documentaciones más')}: ${others.map((s) => s.name).join(', ')}.</p>`}
    </div>`;
  }}<//>`;
}

function AppPage({ p, a, tab, sub, reload }) {
  const tabs = TABS.map((t) => (t.id === 'git' && a.changes > 0 ? { ...t, count: a.changes } : t));
  return html`<div class="page wide app-page">
    <${PageHead} back=${href('workspace')} icon=${a.project ? 'home' : a.mode === 'local' ? 'folder' : 'repo'} title=${a.name}
      desc=${html`<span class="mono">${a.project ? 'Raíz del proyecto' : a.path}</span>${a.description ? ` · ${a.description}` : ''}`}>
      ${a.version && html`<${VersionTag} version=${a.version} />`}${a.branch && html`<${Tag} icon="branch">${a.branch}<//>`}
      ${a.exists && html`<${Btn} icon="terminal" onClick=${() => newTerminal({ dir: a.path, workspace: p.ws })}>Terminal<//>`}
      ${!a.project && html`<${Tickets} p=${p} refId=${`app:${a.id}`} about=${a.name} />`}
      <${Menu} label="Más opciones" icon="more" items=${appMenu(p, a, reload)} />
    <//>
    <${Tabs} value=${tab} tabs=${tabs} href=${(id) => appHref(a.id, id)} />
    <div class="app-tab">
      ${tab === 'readme' && html`<${ReadmeTab} p=${p} a=${a} />`}
      ${tab === 'changelog' && html`<${ChangelogTab} p=${p} a=${a} />`}
      ${tab === 'git' && html`<${GitTab} p=${p} a=${a} sub=${sub} />`}
      ${tab === 'todos' && html`<${TodosTab} p=${p} a=${a} />`}
      ${tab === 'docs' && html`<${DocsTab} p=${p} a=${a} reload=${reload} />`}
    </div>
  </div>`;
}

export function workspace({ p, route }) {
  const st = useApps(p);
  const [id, tab = 'readme', sub] = route.sub;
  const a = useMemo(() => id && st.data?.find((x) => x.id === id), [id, st.data]);
  if (!id) return html`<${Overview} p=${p} st=${st} />`;
  if (!st.data) return html`<div class="page wide"><${Loaded} from=${st} rows=${3} height=${120}>${() => null}<//></div>`;
  if (!a) return html`<div class="page"><${Empty} icon="repo" title=${`No hay ninguna app «${id}»`} actions=${html`<${Btn} kind="primary" href=${href('workspace')}>Ver las apps<//>`}>Puede que se haya quitado del proyecto o que se llame de otra forma.<//></div>`;
  const reload = async () => { await st.reload(); void loadApps(); };
  return html`<${AppPage} key=${a.id} p=${p} a=${a} tab=${TABS.some((t) => t.id === tab) ? tab : 'readme'} sub=${sub} reload=${reload} />`;
}
