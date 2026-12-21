// Repositorios del workspace: otros proyectos de git con los que trabaja (un backend, una librería…).
import { html, useEffect, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Dialog, Empty, Loaded, Menu, PageHead, Tag, attempt, confirm, form, open, runDialog, toast, useLoad } from '../ui.js';
import { change, href, openFolder, project, refresh } from '../state.js';
import { pickFolder } from '../dialogs.js';
import { newTerminal } from '../terminal.js';
import { Diff } from '../diff.js';

/** Descarga los repositorios que falten (clone o worktree), contando lo que hace. */
export async function download() {
  const { api } = project.get();
  const r = await runDialog({ title: 'Descargar los repositorios', icon: 'download', okText: 'Repositorios listos', run: (onLine) => api.w.stream('/install', {}, onLine) });
  await refresh();
  return r?.ok;
}

function Changes({ name, close }) {
  const st = useLoad(() => project.get().api.w.get(`/repos/${enc(name)}/changes`), []);
  return html`<${Dialog} side width=${860} icon="repo" title=${`Cambios en ${name}`} onClose=${() => close()}><${Loaded} from=${st} rows=${2} height=${140}>${(d) => html`<${Diff} text=${d.diff} empty=${d.files.length ? `${plural(d.files.length, 'fichero nuevo', 'ficheros nuevos')} sin seguimiento: ${d.files.map((f) => f.file).join(', ')}` : 'Sin cambios'} />`}<//><//>`;
}

const add = () => form({
  title: 'Añadir un repositorio', icon: 'repo', submit: 'Añadir y descargar', width: 620,
  intro: 'Otro proyecto de git con el que trabaja este: el backend, una librería, la documentación… Los asistentes lo verán junto al resto.',
  fields: (v) => [
    { name: 'source', label: 'Dónde está', required: true, mono: true, placeholder: 'github:org/repo, una dirección de git o una carpeta', hint: 'Si es de GitHub basta con org/repo', end: (_, set) => html`<${Btn} icon="folder" title="Elegir una carpeta" aria-label="Elegir una carpeta" onClick=${async () => { const f = await pickFolder({ title: 'Carpeta del repositorio' }); if (f) set(f); }} />` },
    { name: 'name', label: 'Nombre', mono: true, placeholder: 'El del repositorio' },
    { name: 'ref', label: 'Rama', mono: true, placeholder: 'La principal' },
    { name: 'mode', label: 'Cómo se trae', type: 'choice', value: 'clone', options: [{ value: 'clone', label: 'Una copia', hint: 'git clone', icon: 'download' }, { value: 'worktree', label: 'Enlazado', hint: 'git worktree: comparte el historial con una carpeta de este equipo', icon: 'link', disabled: /^(github:|https?:|git@|ssh:)/.test(v.source || '') }] },
    { name: 'shallow', label: 'Solo el historial reciente', type: 'checkbox', hint: 'Se descarga mucho más rápido. Puedes traer el resto después', when: (x) => x.mode !== 'worktree' },
  ],
  onSubmit: async (v) => { const r = await project.get().api.w.post('/repos', { source: v.source.trim(), name: v.name.trim() || undefined, ref: v.ref.trim() || undefined, mode: v.mode, depth: v.shallow ? 1 : undefined }); await refresh(); return r; },
});

export function repos({ p }) {
  const st = useLoad(() => p.api.w.get('/repos'), [p.id, p.ws]);
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  const create = async () => { if (await add()) { await download(); await st.reload(); } };
  const missing = (st.data || []).filter((r) => !r.downloaded);
  const remove = async (r) => { if (await confirm({ title: `¿Quitar ${r.name}?`, text: `Deja de formar parte del proyecto. La carpeta ${r.path} se queda donde está, con lo que tenga dentro.`, yes: 'Quitar', danger: true })) { await change((api) => api.w.del(`/repos/${enc(r.name)}`), 'Repositorio quitado'); await st.reload(); } };
  const fetchAll = () => attempt(async () => { const list = await p.api.w.post('/repos/fetch'); await st.reload(); const bad = list.filter((x) => !x.ok && st.data.find((r) => r.name === x.name)?.downloaded); toast(bad.length ? `No se ha podido consultar ${bad.map((x) => x.name).join(', ')}` : 'Comprobado', bad.length ? 'error' : 'ok'); });
  return html`<div class="page wide">
    <${PageHead} title="Repositorios" desc="Otros proyectos de git con los que trabaja este. Los asistentes los ven y pueden cambiarlos en la misma sesión.">
      ${(st.data || []).length > 0 && html`<${Btn} icon="refresh" onClick=${fetchAll}>Mirar si hay novedades<//>`}<${Btn} kind="primary" icon="plus" onClick=${create}>Añadir repositorio<//>
    <//>
    <${Loaded} from=${st} rows=${3} height=${80}>${(list) => (!list.length ? html`<${Empty} title="Ningún repositorio más" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${create}>Añadir repositorio<//>`}>Si el proyecto tiene varias partes en repositorios distintos (backend, frontend, librerías), añádelas aquí: la IA trabajará con todas a la vez y cada una conserva su propio git.<//>` : html`
      ${missing.length > 0 && html`<div class="note note-warn"><${Icon} name="download" size=${18} /><div class="grow"><strong>${missing.length === 1 ? `Falta descargar ${missing[0].name}.` : `Faltan por descargar ${missing.length} repositorios.`}</strong>Hasta entonces los asistentes no los ven.</div><div class="actions"><${Btn} size="sm" kind="primary" onClick=${async () => { await download(); await st.reload(); }}>Descargar<//></div></div>`}
      <div class="repo-grid">${list.map((r) => html`<article key=${r.name} class="card repo">
        <header><span class="page-icon"><${Icon} name="repo" size=${18} /></span><div class="grow"><h2>${r.name}</h2><small class="mono">${r.source}</small></div>
          <${Menu} title=${`Opciones de ${r.name}`} items=${[
            r.downloaded && { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(r.path) }, r.downloaded && { label: 'Terminal aquí', icon: 'terminal', run: () => newTerminal({ dir: r.path, workspace: p.ws }) },
            r.downloaded && r.changes > 0 && { label: 'Ver los cambios', icon: 'eye', run: () => { void open(Changes, { name: r.name }); } }, '-',
            { label: 'Quitar del proyecto', icon: 'trash', danger: true, run: () => remove(r) },
          ]} /></header>
        ${r.downloaded ? html`<div class="facts"><${Tag} icon="branch">${r.branch}<//>${r.tags.map((t) => html`<${Tag} key=${t}>${t === 'CLONE' ? 'copia' : t === 'WORKTREE' ? 'enlazado' : t === 'FULL' ? 'historial completo' : 'historial reciente'}<//>`)}</div>
          <p class="repo-state">${r.status === 'dirty' ? html`<${Icon} name="edit" size=${15} class="warn" /><button type="button" class="linkish" onClick=${() => open(Changes, { name: r.name })}>${plural(r.changes, 'cambio sin confirmar', 'cambios sin confirmar')}</button>` : html`<${Icon} name="check" size=${15} class="ok" />Sin cambios`}${r.ahead > 0 && html` · ${r.ahead} por subir`}${r.behind > 0 && html` · <b class="warn">${r.behind} por traer</b>`}</p>
          <footer><${Btn} size="sm" icon="git" href=${href('git', '', `repo=${enc(r.name)}`)}>Ver en Git<//><${Btn} size="sm" kind="ghost" icon="terminal" onClick=${() => newTerminal({ dir: r.path, workspace: p.ws })}>Terminal<//></footer>`
          : html`<p class="muted">Sin descargar${r.mode === 'worktree' ? ' (enlazado)' : ''}.</p><footer><${Btn} size="sm" kind="primary" icon="download" onClick=${async () => { await download(); await st.reload(); }}>Descargar<//></footer>`}
      </article>`)}</div>
      <p class="muted small">Se descargan en <code>${list[0].path.replace(/\/[^/]+$/, '')}</code>, junto a la configuración de los asistentes, y no se suben con el proyecto: cada uno tiene su propio git.</p>`)}<//>
  </div>`;
}
