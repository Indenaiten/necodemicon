// Ajustes del proyecto: datos, workspaces, sincronización de la configuración, manifiesto, ficheros generados,
// y dónde se guarda cada cosa.
import { html, useMemo, useState, matches, plural } from '../lib.js';
import { enc } from '../api.js';
import { AssistantMark, Icon } from '../icons.js';
import { Btn, Card, Dialog, Empty, Loaded, Note, PageHead, Search, Tabs, Tag, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { apply, change, href, openFolder, project, refresh } from '../state.js';
import { navigate, projectHref } from '../router.js';
import { Editor } from '../editor.js';
import { Diff } from '../diff.js';
import { LocationRows } from './hub-settings.js';
import { editProject } from './home.js';
import { downloadRepos as download } from '../dialogs.js';
import { RemotesCard } from '../remotes.js';
import { BlueprintCard } from '../blueprint.js';
import { ASSISTANT_NAMES } from './office.js';
import { Row, byName, useList } from '../list.js';
import { WsIcon, editWorkspace, newWorkspace, wsName } from '../looks.js';

/* ---------- proyecto y workspaces ---------- */
function General({ p }) {
  const { info } = p, d = p.data;
  const dropWs = async (w) => { if (await confirm({ title: `¿Eliminar el workspace ${w}?`, text: 'Se borran su configuración y sus ficheros generados. Los repositorios descargados en él también.', yes: 'Eliminar', danger: true }) && await attempt(() => p.api.del(`/workspaces/${enc(w)}`), 'Workspace eliminado')) { await refresh({ info: true }); if (p.ws === w) void navigate(projectHref(p.id, 'root', 'settings')); } };
  return html`<${Card} icon="user" title=${d.name} desc=${d.description || 'Sin descripción'} actions=${html`<${Btn} size="sm" icon="edit" onClick=${editProject}>Editar<//><${Btn} size="sm" icon="user" href=${href('profile')}>Perfil<//>`}>
      <div class="facts"><button type="button" class="fact" onClick=${() => openFolder()}><${Icon} name="folderOpen" size=${14} /><span>${info.root}</span></button></div><//>
    <${Card} icon="layers" title="Workspaces" desc="Para separar partes del proyecto (frontend, backend…) con su propia configuración. Todos heredan de main." actions=${html`<${Btn} size="sm" icon="plus" onClick=${newWorkspace}>Nuevo<//>`}>
      <ul class="rows">${info.workspaces.map((w) => html`<li key=${w}><${WsIcon} ws=${w} size=${32} /><div class="grow"><b>${wsName(w)}</b><small>${w === 'root' ? 'El principal: los demás heredan de él' : info.looks?.[w]?.description || `workspace/${w}`}</small></div><${Btn} size="sm" icon="edit" title="Icono, imagen y descripción" aria-label=${`Editar ${wsName(w)}`} onClick=${() => editWorkspace(w)} />${w === p.ws ? html`<${Tag} kind="ok">abierto<//>` : html`<${Btn} size="sm" href=${projectHref(p.id, w)}>Abrir<//>`}${w !== 'root' && html`<${Btn} size="sm" icon="trash" title="Eliminar" aria-label=${`Eliminar ${w}`} onClick=${() => dropWs(w)} />`}</li>`)}</ul><//>
    <${Card} icon="bot" title="Configuración de los asistentes" desc=${html`Se genera en <code>${d.runtime}</code> a partir de <code>manifest/</code>. Allí se abren los asistentes.`} actions=${html`<${Btn} size="sm" icon="refresh" onClick=${() => apply()}>Aplicar ahora<//>`}>
      <div class="setting"><div class="grow"><b>Instalación completa</b><small>Regenera todo y descarga los repositorios que falten.</small></div><${Btn} size="sm" icon="download" onClick=${download}>Instalar<//></div><//>`;
}

/* ---------- sincronización ---------- */
const SYNC = { 'not-configured': ['', 'Sin configurar'], 'in-sync': ['ok', 'Al día'], behind: ['warn', 'Hay cambios para pull'], ahead: ['warn', 'Hay cambios por publicar'], 'local-changes': ['warn', 'Cambios sin publicar'], unpublished: ['warn', 'Sin publicar todavía'], diverged: ['danger', 'Tú y el remoto habéis cambiado cosas distintas'], conflict: ['danger', 'Hay conflictos'] };
function SyncDiff({ close }) {
  const st = useLoad(() => project.get().api.get('/sync/diff'), []);
  return html`<${Dialog} side width=${820} icon="sync" title="Cambios sin publicar" onClose=${() => close()}><${Loaded} from=${st} rows=${2} height=${120}>${(d) => html`<${Diff} text=${d.diff} />`}<//><//>`;
}
function Sync({ p }) {
  return html`<div class="stack"><${BlueprintCard} p=${p} setup=${async () => { if (await publishManifest(p, await p.api.get('/sync').catch(() => null))) await refresh({ info: true }); }} /><${ConfigSync} p=${p} /><${RemotesCard} p=${p} /></div>`;
}
/** Elegir (o crear) el repositorio del manifiesto y publicarlo por primera vez. En los proyectos anteriores va en una branch del suyo. */
const publishManifest = (p, s) => {
  const own = s?.path !== '.necodemicon', name = `${(p.info?.name || 'proyecto').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-manifiesto`;
  return form({
    title: 'Publicar el manifiesto', icon: 'up', width: 600, submit: (v) => (own && v.how === 'create' ? 'Crear y publicar' : 'Publicar'),
    intro: own ? 'El manifiesto es la configuración del equipo (asistentes, agentes, reglas, servicios…) y de dónde sale cada carpeta. Va en un repositorio suyo, aparte del código. Si el equipo ya lo tiene publicado, indica ese y se hace pull.' : 'La configuración se guarda en una branch propia del repositorio del proyecto. Así el equipo la comparte sin mezclarla con el código.',
    fields: (v) => [
      own && { name: 'how', label: 'Repositorio', type: 'choice', options: [{ value: 'url', label: 'Uno que ya existe', hint: 'Vacío, o el que ya usa el equipo', icon: 'link' }, { value: 'create', label: 'Uno nuevo en GitHub', hint: 'Privado, con tu cuenta de GitHub CLI', icon: 'plus' }] },
      own && v.how === 'create' ? { name: 'name', label: 'Nombre', required: true, mono: true, value: name } : { name: 'remote', label: 'Dirección', required: true, mono: true, placeholder: own ? `git@github.com:org/${name}.git` : 'git@github.com:org/proyecto.git', hint: 'Si es de GitHub basta con org/repo' },
      { name: 'branch', label: 'Branch', value: own ? 'main' : 'necodemicon', mono: true, required: true },
      { name: 'mode', label: 'Cómo se publican los cambios', type: 'choice', value: 'push', options: [{ value: 'push', label: 'Con push', hint: 'Directamente a la branch', icon: 'up' }, { value: 'pull-request', label: 'Con pull request', hint: 'Alguien los revisa antes', icon: 'pr' }] },
    ],
    onSubmit: (v) => p.api.post('/sync/setup', { branch: v.branch, mode: v.mode, ...(own && v.how === 'create' ? { create: { name: v.name.trim() } } : { remote: v.remote.trim() }) }),
  }).then((r) => { if (r) toast(r.action === 'pull' ? 'Configuración del equipo descargada' : 'Manifiesto publicado'); return r; });
};
function ConfigSync({ p }) {
  const st = useLoad(() => p.api.get('/sync'), [p.id]);
  const run = (path, body, ok) => attempt(async () => { const r = await p.api.post(`/sync/${path}`, body); await st.reload(); await refresh(); return r; }, ok);
  const setup = () => publishManifest(p, st.data).then((r) => r && st.reload());
  const publish = async () => { const v = await form({ title: 'Publicar la configuración', icon: 'up', submit: 'Publicar', fields: [{ name: 'message', label: 'Qué ha cambiado', placeholder: 'Nuevo agente de revisión' }], onSubmit: (x) => p.api.post('/sync/publish', x) }); if (!v) return; await st.reload(); toast(v.published ? (v.prUrl ? 'Publicado en un pull request' : 'Configuración publicada') : v.reason || 'Nada que publicar', 'ok', v.prUrl ? { label: 'Abrir', run: () => window.open(v.prUrl, '_blank', 'noopener') } : undefined); };
  return html`<${Loaded} from=${st} rows=${2} height=${100}>${(s) => { const [kind, label] = SYNC[s.status] || ['', s.status]; return s.status === 'not-configured'
    ? html`<${Empty} icon="sync" title="La configuración solo está en este ordenador" actions=${html`<${Btn} kind="primary" icon="up" onClick=${setup}>Publicar el manifiesto<//>`}>Publícala en su repositorio y los agentes, las reglas, los servicios y lo demás llegan a todo el equipo.<//>`
    : html`<${Card} icon="sync" title=${label} desc=${html`Branch <code>${s.branch}</code> de <code>${s.remote}</code> · ${s.mode === 'pull-request' ? 'con pull request' : 'con push directo'}`} actions=${html`<${Tag} kind=${kind}>${s.changes.length ? plural(s.changes.length, 'cambio') : 'sin cambios'}<//>`}>
        ${s.lastCommit && html`<p class="muted small">Último: ${s.lastCommit}</p>`}
        ${s.status === 'conflict' || s.status === 'diverged' ? html`<${Note} kind="error" title="Hay que decidir qué versión vale." actions=${html`${s.merging ? html`<${Btn} size="sm" onClick=${() => run('resolve', { op: 'continue' }, 'Conflicto resuelto')}>Ya lo he arreglado<//><${Btn} size="sm" onClick=${() => run('resolve', { op: 'abort' }, 'Cancelado')}>Cancelar<//>` : html`<${Btn} size="sm" onClick=${() => run('resolve', { strategy: 'ours' }, 'Se queda tu versión')}>La mía<//><${Btn} size="sm" onClick=${() => run('resolve', { strategy: 'theirs' }, 'Se queda la del equipo')}>La del equipo<//><${Btn} size="sm" onClick=${() => run('resolve', { strategy: 'merge' }, 'Merge hecho')}>Juntar las dos<//>`}`}>${s.conflicts.length ? `En conflicto: ${s.conflicts.join(', ')}` : 'Tú y el remoto tenéis cambios distintos.'}<//>` : ''}
        <div class="toolbar"><${Btn} icon="down" onClick=${() => run('pull', {}, 'Configuración actualizada')}>Pull${s.behind ? ` ${s.behind}` : ''}<//><${Btn} kind=${s.changes.length || s.ahead ? 'primary' : ''} icon="up" onClick=${publish}>Publicar<//>${s.changes.length > 0 && html`<${Btn} kind="ghost" icon="eye" onClick=${() => open(SyncDiff, {})}>Ver los cambios<//>`}<span class="grow" /><${Btn} kind="ghost" icon="refresh" onClick=${() => attempt(async () => st.set(await p.api.get('/sync?fetch=1')))}>Comprobar<//></div>
        ${s.branchBackup?.some((b) => b.differs) && html`<${Note} title="Hay repositorios en otra branch de la guardada." actions=${html`<${Btn} size="sm" onClick=${() => run('update-saved-branches', {}, 'Branches guardadas')}>Guardar las actuales<//>`}>${s.branchBackup.filter((b) => b.differs).map((b) => `${b.repo}: ${b.current} (${b.saved ? `guardada, ${b.saved}` : 'sin guardar'})`).join(' · ')}<//>`}
      <//>`; }}<//>`;
}

/* ---------- manifiesto y ficheros ---------- */
export function ManifestEditor({ p, onSaved }) {
  const st = useLoad(() => p.api.w.get('/manifest'), [p.id, p.ws]);
  return html`<${Loaded} from=${st} rows=${1} height=${320}>${(m) => html`<p class="muted small">Todo lo que se configura en el dashboard acaba aquí: <code>${m.path}</code>. Al guardar se comprueba que el YAML es válido.</p>
    <${Editor} value=${m.yaml} label="Manifiesto" hint="YAML" saveLabel="Guardar y aplicar" onSave=${async (yaml) => { await p.api.w.put('/manifest', { yaml }); await st.reload(); await (onSaved ? onSaved() : change(() => null, 'Manifiesto guardado')); }} />`}<//>`;
}
function FileView({ p, path, close }) {
  const st = useLoad(() => p.api.w.get(`/file?path=${enc(path)}`), []);
  return html`<${Dialog} side width=${760} icon="file" title=${path} onClose=${() => close()}><${Loaded} from=${st} rows=${1} height=${300}>${(f) => html`<pre class="code"><code>${f.content}</code></pre>`}<//><//>`;
}
// De quién es cada fichero, por dónde está: el resto lo leen todos.
const READER = [[/^(\.claude\/|CLAUDE\.md$|\.mcp\.json$)/, 'claude'], [/^(\.opencode\/|opencode\.jsonc?$)/, 'opencode'], [/^\.codex\//, 'codex'], [/^(\.gemini\/|GEMINI\.md$)/, 'gemini'], [/^(\.github\/|\.vscode\/)/, 'copilot'], [/^\.cursor/, 'cursor']];
const readerOf = (file) => READER.find(([re]) => re.test(file))?.[1] || 'all';
const FILES = {
  noun: ['fichero', 'ficheros'], placeholder: 'Buscar un fichero', text: (f) => [f.name],
  filters: [
    { id: 'reader', name: 'Lo lee', of: (f) => f.reader, label: (v) => (v === 'all' ? 'Todos los asistentes' : ASSISTANT_NAMES[v] || v) },
    { id: 'edited', name: 'Estado', of: (f) => (f.edited ? 'edited' : 'same'), label: (v) => (v === 'edited' ? 'Cambiados a mano' : 'Tal como se generaron') },
  ],
  sorts: [{ id: 'name', name: 'Nombre', cmp: byName((f) => f.name) }, { id: 'reader', name: 'Asistente', cmp: byName((f) => `${f.reader} ${f.name}`) }],
};
function FileRows({ p, f }) {
  const items = useMemo(() => f.files.map((x) => { const name = typeof x === 'string' ? x : x.path; return { name, reader: readerOf(name), edited: f.edited.includes(name) }; }), [f]);
  const l = useList('files', items, { ...FILES, end: () => html`<${Btn} icon="folderOpen" onClick=${() => openFolder(f.runtime)}>Abrir la carpeta<//>` });
  return html`${l.bar}${l.empty ? l.none : html`<ul class="lrows">${l.list.map((x) => html`<${Row} key=${x.name} mark=${x.reader === 'all' ? html`<${Icon} name="file" />` : html`<${AssistantMark} id=${x.reader} size=${22} />`} title=${html`<span class="mono">${x.name}</span>`} onClick=${() => { void open(FileView, { p, path: x.name }); }} meta=${x.edited && html`<${Tag} kind="warn">editado<//>`} />`)}</ul>`}`;
}
function Files({ p }) {
  const st = useLoad(() => p.api.w.get('/files'), [p.id, p.ws, p.version]);
  return html`<${Loaded} from=${st} rows=${3} height=${50}>${(f) => (!f.installed ? html`<${Empty} small icon="bot" title="Aún no se ha generado" actions=${html`<${Btn} kind="primary" onClick=${() => apply()}>Generar<//>`}>Son los ficheros que leen OpenCode, Claude Code, Codex, Gemini y Copilot.<//>` : html`
    ${f.edited.length > 0 && html`<${Note} kind="warn" title="Hay ficheros cambiados a mano.">${f.edited.join(', ')}: se sobrescriben al aplicar. Haz los cambios en los recursos o en el manifiesto.<//>`}
    <p class="muted small">Lo que leen los asistentes, en <code>${f.runtime}</code>. No los edites: se regeneran al aplicar los cambios.</p>
    <${FileRows} p=${p} f=${f} />`)}<//>`;
}

/* ---------- ubicaciones ---------- */
function Locations({ p }) {
  const st = useLoad(() => p.api.get('/locations'), [p.id]);
  const groups = [['root', 'En la carpeta del proyecto', 'Cada cosa en su carpeta y con su propio git, para compartirla con el equipo.'], ['manifest', 'En el manifiesto', 'La configuración del proyecto: con ella se puede recrear entero.'], ['necodemicon', 'En .necodemicon/', 'Lo tuyo en este proyecto: no se comparte.'], ['pc', 'En este ordenador', 'Lo que no debe salir de él: secretos, cachés y la lista de proyectos.']];
  const [q, setQ] = useState('');
  return html`<${Loaded} from=${st} rows=${3} height=${80}>${(d) => {
    const all = d.items.filter((x) => matches(q, x.name, x.why, x.path));
    return html`<div class="toolbar"><${Search} value=${q} onChange=${setQ} placeholder="Buscar: notas, secretos, memoria…" /><span class="grow" />${q && html`<span class="muted small">${all.length} de ${d.items.length}</span>`}</div>
      ${!all.length && html`<${Empty} small icon="search" title="Nada coincide">Prueba con otra palabra.<//>`}
      ${groups.map(([scope, title, desc]) => { const items = all.filter((x) => x.scope === scope); return items.length > 0 && html`<${Card} key=${scope} icon=${scope === 'pc' ? 'server' : 'folder'} title=${title} desc=${desc}><${LocationRows} items=${items} /><//>`; })}`;
  }}<//>`;
}

/** El manifiesto no se puede leer: se enseña el error y se puede arreglar aquí mismo. */
export function BrokenManifest({ error }) {
  const p = project.use(), [api] = useState(() => p.api);
  return html`<div class="page"><${PageHead} title="El manifiesto tiene un error" desc="Mientras tanto el proyecto no se puede usar. Corrígelo aquí y guarda." icon="alert" />
    <${Note} kind="error">${error.message}<//>
    <${ManifestEditor} p=${{ ...p, api, id: p.id, ws: p.ws || 'root' }} onSaved=${() => location.reload()} />
  </div>`;
}

export function settings({ route, p }) {
  const tab = ['sync', 'manifest', 'files', 'locations'].includes(route.sub[0]) ? route.sub[0] : 'general';
  return html`<div class="page">
    <${PageHead} title="Ajustes del proyecto" icon="settings" desc="Lo que vale para este proyecto. Las preferencias de este ordenador están en los ajustes generales.">${tab === 'general' && html`<${Btn} icon="settings" href="/settings">Ajustes de este ordenador<//>`}<//>
    <${Tabs} value=${tab} href=${(id) => href('settings', id === 'general' ? '' : id)} tabs=${[{ id: 'general', name: 'Proyecto', icon: 'edit' }, { id: 'sync', name: 'Compartir', icon: 'sync' }, { id: 'manifest', name: 'Manifiesto', icon: 'file' }, { id: 'files', name: 'Ficheros generados', icon: 'bot' }, { id: 'locations', name: 'Dónde está cada cosa', icon: 'folder' }]} />
    ${tab === 'sync' ? html`<${Sync} p=${p} />` : tab === 'manifest' ? html`<${ManifestEditor} p=${p} />` : tab === 'files' ? html`<${Files} p=${p} />` : tab === 'locations' ? html`<${Locations} p=${p} />` : html`<${General} p=${p} />`}
  </div>`;
}
