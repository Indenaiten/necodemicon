// Repositorios del workspace: las apps del proyecto (un backend, una web, una librería…), cada una con su git.
// Se traen de un repositorio que ya existe (a runtimes/) o se crean nuevas dentro del proyecto (mode local).
import { html, useEffect, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Dialog, Empty, Loaded, Menu, PageHead, Tag, attempt, confirm, open, toast, useLoad } from '../ui.js';
import { change, href, openFolder } from '../state.js';
import { downloadRepos as download, newAppDialog } from '../dialogs.js';
import { newTerminal } from '../terminal.js';
import { Diff } from '../diff.js';

export { download };

function Changes({ name, close }) {
  const st = useLoad(() => project.get().api.w.get(`/repos/${enc(name)}/changes`), []);
  return html`<${Dialog} side width=${860} icon="repo" title=${`Cambios en ${name}`} onClose=${() => close()}><${Loaded} from=${st} rows=${2} height=${140}>${(d) => html`<${Diff} text=${d.diff} empty=${d.files.length ? `${plural(d.files.length, 'fichero nuevo', 'ficheros nuevos')} sin seguimiento: ${d.files.map((f) => f.file).join(', ')}` : 'Sin cambios'} />`}<//><//>`;
}

export function repos({ p }) {
  const st = useLoad(() => p.api.w.get('/repos'), [p.id, p.ws]);
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  const create = async (how) => { if (await newAppDialog({ how })) await st.reload(); };
  const missing = (st.data || []).filter((r) => !r.downloaded && r.mode !== 'local');
  const lost = (st.data || []).filter((r) => !r.downloaded && r.mode === 'local');
  const remove = async (r) => { if (await confirm({ title: `¿Quitar ${r.name}?`, text: `Deja de formar parte del proyecto. La carpeta ${r.path} se queda donde está, con lo que tenga dentro.`, yes: 'Quitar', danger: true })) { await change((api) => api.w.del(`/repos/${enc(r.name)}`), 'Repositorio quitado'); await st.reload(); } };
  const addMenu = (kind) => html`<span class="split"><${Btn} kind=${kind} icon="plus" onClick=${() => create('repo')}>Nueva app<//><${Menu} kind=${kind} icon="down" title="Otras formas de empezar" items=${[
    { label: 'De un repositorio', hint: 'GitHub, otra dirección de git o una carpeta', icon: 'download', run: () => create('repo') },
    { label: 'De una plantilla', hint: 'Una app ya probada de tus marketplaces', icon: 'layers', run: () => create('template') },
    { label: 'Vacía', hint: 'Una carpeta nueva con su git', icon: 'plus', run: () => create('empty') },
  ]} /></span>`;
  const fetchAll = () => attempt(async () => { const list = await p.api.w.post('/repos/fetch'); await st.reload(); const bad = list.filter((x) => !x.ok && st.data.find((r) => r.name === x.name)?.downloaded); toast(bad.length ? `No se ha podido consultar ${bad.map((x) => x.name).join(', ')}` : 'Comprobado', bad.length ? 'error' : 'ok'); });
  return html`<div class="page wide">
    <${PageHead} title="Repositorios" desc="Las apps del proyecto, cada una con su git: las que ya existen en otro repositorio y las que creas aquí. Los asistentes las ven todas y pueden cambiarlas en la misma sesión.">
      ${(st.data || []).length > 0 && html`<${Btn} icon="refresh" onClick=${fetchAll}>Mirar si hay novedades<//>${addMenu('primary')}`}
    <//>
    <${Loaded} from=${st} rows=${3} height=${80}>${(list) => (!list.length ? html`<${Empty} title="Ninguna app más" actions=${html`<${Btn} kind="primary" icon="download" onClick=${() => create('repo')}>De un repositorio<//><${Btn} icon="plus" onClick=${() => create('empty')}>Crear una nueva<//>`}>Si el proyecto tiene varias partes (backend, frontend, librerías), añádelas aquí: trae las que ya están en un repositorio o crea una nueva, vacía o desde una plantilla. La IA trabajará con todas a la vez y cada una conserva su propio git.<//>` : html`
      ${lost.length > 0 && html`<div class="note note-warn"><${Icon} name="alert" size=${18} /><div class="grow"><strong>${lost.length === 1 ? `La app ${lost[0].name} ya no está en ${lost[0].path}.` : `${lost.length} apps ya no están en su carpeta.`}</strong>Vuelve a ponerla en su sitio o quítala del proyecto.</div></div>`}
      ${missing.length > 0 && html`<div class="note note-warn"><${Icon} name="download" size=${18} /><div class="grow"><strong>${missing.length === 1 ? `Falta descargar ${missing[0].name}.` : `Faltan por descargar ${missing.length} repositorios.`}</strong>Hasta entonces los asistentes no los ven.</div><div class="actions"><${Btn} size="sm" kind="primary" onClick=${async () => { await download(); await st.reload(); }}>Descargar<//></div></div>`}
      <div class="repo-grid">${list.map((r) => html`<article key=${r.name} class="card repo">
        <header><span class="page-icon"><${Icon} name=${r.mode === 'local' ? 'folder' : 'repo'} size=${18} /></span><div class="grow"><h2>${r.name}</h2><small class="mono">${r.mode === 'local' ? `${r.source}/` : r.source}</small></div>
          <${Menu} title=${`Opciones de ${r.name}`} items=${[
            r.downloaded && { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(r.path) }, r.downloaded && { label: 'Terminal aquí', icon: 'terminal', run: () => newTerminal({ dir: r.path, workspace: p.ws }) },
            r.downloaded && r.changes > 0 && { label: 'Ver los cambios', icon: 'eye', run: () => { void open(Changes, { name: r.name }); } }, '-',
            { label: 'Quitar del proyecto', icon: 'trash', danger: true, run: () => remove(r) },
          ]} /></header>
        ${r.downloaded ? html`<div class="facts"><${Tag} icon="branch">${r.branch}<//>${r.tags.map((t) => html`<${Tag} key=${t}>${t === 'LOCAL' ? 'en el proyecto' : t === 'CLONE' ? 'copia' : t === 'WORKTREE' ? 'enlazado' : t === 'FULL' ? 'historial completo' : 'historial reciente'}<//>`)}</div>
          <p class="repo-state">${r.status === 'dirty' ? html`<${Icon} name="edit" size=${15} class="warn" /><button type="button" class="linkish" onClick=${() => open(Changes, { name: r.name })}>${plural(r.changes, 'cambio sin confirmar', 'cambios sin confirmar')}</button>` : html`<${Icon} name="check" size=${15} class="ok" />Sin cambios`}${r.ahead > 0 && html` · ${r.ahead} por subir`}${r.behind > 0 && html` · <b class="warn">${r.behind} por traer</b>`}</p>
          <footer><${Btn} size="sm" icon="git" href=${href('git', '', `repo=${enc(r.name)}`)}>Ver en Git<//><${Btn} size="sm" kind="ghost" icon="terminal" onClick=${() => newTerminal({ dir: r.path, workspace: p.ws })}>Terminal<//></footer>`
          : r.mode === 'local' ? html`<p class="muted">No está en <code>${r.path}</code>.</p>`
          : html`<p class="muted">Sin descargar${r.mode === 'worktree' ? ' (enlazado)' : ''}.</p><footer><${Btn} size="sm" kind="primary" icon="download" onClick=${async () => { await download(); await st.reload(); }}>Descargar<//></footer>`}
      </article>`)}</div>
      ${list.some((r) => r.mode !== 'local') && html`<p class="muted small">Los repositorios se descargan en <code>${list.find((r) => r.mode !== 'local').path.replace(/\/[^/]+$/, '')}</code>, junto a la configuración de los asistentes, y no se suben con el proyecto: cada uno tiene su propio git.</p>`}
      ${list.some((r) => r.mode === 'local') && html`<p class="muted small">Las apps creadas aquí están en su carpeta del proyecto, con su propio git: el del proyecto no las incluye.</p>`}`)}<//>
  </div>`;
}
