// Lo que es de este ordenador: marketplaces para todos los proyectos, preferencias y novedades.
import { html, plural, useState } from '../lib.js';
import { ChangelogView } from '../app-changelog.js';
import { get, post, del } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Command, Dialog, Empty, Loaded, Menu, Note, PageHead, Seg, Switch, Tag, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { Row, byName, useList } from '../list.js';
import { ALL, Contents, Mark, about, nameOf } from './market.js';
import { checkUpdate, hub, saveSettings } from '../state.js';
import { pickFolder } from '../dialogs.js';
import { UpdateBanner } from './hub.js';
import { Appearance } from '../themes.js';

/* ---------- marketplaces ---------- */
const isGit = (ref) => /^(github:|https?:|git@|ssh:)/.test(ref);
const colName = (ref) => (ref === 'builtin' ? 'Necodemicon' : ref.replace(/[\\/]+$/, '').split(/[\\/:]/).pop().replace(/\.git$/, ''));
const kindsOf = (items) => items.reduce((m, i) => ({ ...m, [i.kind]: (m[i.kind] || 0) + 1 }), {});
const COLLECTIONS = {
  noun: ['colección', 'colecciones'], placeholder: 'Buscar una colección o algo de lo que trae', views: true, text: (c) => [colName(c.ref), c.ref, ...c.items.map((i) => i.name)],
  filters: [{ id: 'from', name: 'De dónde', of: (c) => (c.ref === 'builtin' ? 'own' : isGit(c.ref) ? 'git' : 'folder'), label: (v) => ({ own: 'De serie', git: 'Repositorio', folder: 'Carpeta' })[v] }],
  sorts: [{ id: 'own', name: 'Como se añadieron' }, { id: 'name', name: 'Nombre', cmp: byName((c) => colName(c.ref)) }, { id: 'size', name: 'Con más recursos', cmp: (a, b) => b.items.length - a.items.length }],
};
const INSIDE = {
  noun: ['recurso', 'recursos'], placeholder: 'Buscar en la colección', text: (i) => [i.name, nameOf(i), i.description, i.category],
  filters: [{ id: 'kind', name: 'Tipo', of: (i) => i.kind, label: (v) => ALL[v].name, icon: (v) => ALL[v].icon, order: Object.keys(ALL) }],
  sorts: [{ id: 'kind', name: 'Tipo' }, { id: 'name', name: 'Nombre', cmp: byName(nameOf) }],
};
/** Lo que trae una colección, para mirarlo sin abrir un proyecto. */
function Inside({ c, close }) {
  const l = useList(`marketplace-${c.ref}`, c.items.map((i) => ({ ...i, source: c.ref })), INSIDE);
  return html`<${Dialog} side width=${640} icon="store" title=${colName(c.ref)} onClose=${() => close()}>
    <p class="muted small">Para usar algo, entra en un proyecto y añádelo desde su Marketplace.</p>
    ${l.bar}${l.empty ? l.none : html`<ul class="lrows">${l.list.map((i) => html`<${Row} key=${i.kind + i.name} mark=${html`<${Mark} it=${i} size=${34} />`} title=${nameOf(i)} text=${about(i)} meta=${html`<${Tag} icon=${ALL[i.kind].icon}>${ALL[i.kind].one}<//>`} />`)}</ul>`}
  <//>`;
}
export function marketplaces() {
  const st = useLoad(() => get('/api/hub/marketplaces/contents'), []), l = useList('marketplaces', st.data, COLLECTIONS);
  const add = async () => {
    const r = await form({ title: 'Añadir una colección', icon: 'store', submit: 'Añadir', intro: 'Una carpeta de este ordenador o un repositorio con la misma estructura que el marketplace de Necodemicon: agents/, skills/, mcps/, templates/… Se ofrece en todos tus proyectos.',
      fields: [{ name: 'ref', label: 'De dónde sale', required: true, mono: true, placeholder: 'github:org/repo, una dirección de git o una carpeta', end: (_, set) => html`<${Btn} icon="folder" title="Elegir una carpeta" aria-label="Elegir una carpeta" onClick=${async () => { const f = await pickFolder({ title: 'Carpeta de la colección' }); if (f) set(f); }} />` }],
      onSubmit: (v) => post('/api/hub/marketplaces', v) });
    if (r) { await st.reload(); toast('Colección añadida'); }
  };
  const drop = async (c) => { if (await confirm({ title: `¿Quitar «${colName(c.ref)}»?`, text: 'Deja de ofrecerse en los proyectos que no la tengan añadida. No se borra nada de donde está.', yes: 'Quitar', danger: true }) && await attempt(() => del(`/api/hub/marketplaces?ref=${encodeURIComponent(c.ref)}`), 'Colección quitada')) await st.reload(); };
  const show = (c) => { void open(Inside, { c }); };
  const menu = (c) => c.ref !== 'builtin' && html`<${Menu} title=${`Opciones de ${colName(c.ref)}`} items=${[{ label: 'Quitar', icon: 'trash', danger: true, run: () => drop(c) }]} />`;
  const what = (c) => (c.ref === 'builtin' ? 'La que viene de serie. Se actualiza con el programa.' : c.ref), icon = (c) => (c.ref === 'builtin' ? 'star' : isGit(c.ref) ? 'cloud' : 'folder');
  return html`<div class="page wide">
    <${PageHead} title="Marketplaces" icon="store" desc="Colecciones de agentes, skills, reglas, MCP y plantillas que quieres tener en todos tus proyectos."><${Btn} kind="primary" icon="plus" onClick=${add}>Añadir una colección<//><//>
    <${Loaded} from=${st} rows=${2} height=${130}>${() => html`${l.bar}${l.empty ? l.none : l.view === 'rows'
      ? html`<ul class="lrows">${l.list.map((c) => html`<${Row} key=${c.ref} icon=${icon(c)} title=${colName(c.ref)} text=${c.error || what(c)} onClick=${() => show(c)} meta=${html`<${Contents} of=${kindsOf(c.items)} />`} actions=${menu(c)} />`)}</ul>`
      : html`<div class="repo-grid">${l.list.map((c) => html`<article key=${c.ref} class="card mp"><header><span class="lrow-ico"><${Icon} name=${icon(c)} size=${17} /></span><div class="grow"><h2>${colName(c.ref)}</h2><small class="muted">${plural(c.items.length, 'recurso')}</small></div>${menu(c)}</header>
          <p class=${c.ref === 'builtin' ? '' : 'mono'}>${what(c)}</p>${c.error ? html`<${Note} kind="warn">${c.error}<//>` : html`<${Contents} of=${kindsOf(c.items)} />`}
          <footer><${Btn} kind="primary" size="sm" disabled=${!c.items.length} onClick=${() => show(c)}>Ver lo que trae<//></footer></article>`)}
        <button type="button" class="project-new" onClick=${add}><${Icon} name="plus" size=${24} /><b>Añadir una colección</b><small>Una carpeta o un repositorio vuestro</small></button></div>`}`}<//>
  </div>`;
}

/* ---------- ajustes ---------- */
export const SCOPE_TAG = { true: ['ok', 'en git'], own: ['accent', 'git propio'], false: ['', 'solo aquí'] };
export const LocationRows = ({ items }) => html`<ul class="rows">${items.map((l) => html`<li key=${l.name + l.abs} class=${l.exists ? '' : 'faded'}><${Icon} name=${/\.\w+$/.test(l.path) ? 'file' : 'folder'} /><div class="grow"><b>${l.name}</b><small>${l.why}</small><code title=${l.abs}>${l.path}</code></div>${!l.exists && html`<${Tag}>sin crear<//>`}<${Tag} kind=${SCOPE_TAG[l.git][0]}>${SCOPE_TAG[l.git][1]}<//></li>`)}</ul>`;

export function settings() {
  const { data, update } = hub.use(), s = data.settings;
  const places = useLoad(() => get('/api/hub/locations'), []);
  return html`<div class="page">
    <${PageHead} title="Ajustes" icon="settings" desc="Preferencias de este ordenador. Las de cada proyecto están dentro del proyecto." />
    <div class="halves"><div class="stack"><${Appearance} s=${s} />
    <${Card} icon="info" title=${`Necodemicon ${data.version}`} actions=${html`<${Btn} icon="refresh" onClick=${checkUpdate}>Buscar actualizaciones<//>`}>
      <${UpdateBanner} />
      ${update?.state === 'current' && html`<${Note} kind="ok">Tienes la última versión.<//>`}
      ${update?.state === 'source' && html`<${Note}>Se está ejecutando desde el código fuente: se actualiza con <code>git pull</code> y <code>npm run setup</code>.<//>`}
      ${update?.state === 'unknown' && html`<${Note}>No se sabe qué versión hay instalada. Si quieres asegurarte, reinstálala:<${Command}>${update.command}<//><//>`}
      ${update?.state === 'error' && html`<${Note} kind="warn">No se ha podido consultar si hay una versión nueva: ${update.error}<//>`}
      <div class="setting"><div class="grow"><b>Cerrar Necodemicon</b><small>Apaga el dashboard y las terminales abiertas. Se vuelve a abrir con <code>neco</code>.</small></div><${Btn} icon="power" onClick=${async () => { if (await confirm({ title: '¿Cerrar Necodemicon?', text: 'Se cerrarán también las terminales que tengas abiertas aquí.', yes: 'Cerrar' })) await post('/api/hub/quit', {}); }}>Cerrar<//></div>
    <//></div><div class="stack"><${Card} icon="bot" title="Trabajo">
      <div class="setting"><div class="grow"><b>Dónde se abren los asistentes</b><small>En la terminal del dashboard o en una ventana de tu sistema.</small></div><${Seg} label="Dónde se abren los asistentes" value=${s.launchMode} options=${[{ id: 'integrated', name: 'Aquí', icon: 'terminal' }, { id: 'external', name: 'Otra ventana', icon: 'external' }]} onChange=${(launchMode) => attempt(() => saveSettings({ launchMode }))} /></div>
      <div class="setting"><div class="grow"><b>Aplicar los cambios al momento</b><small>Al tocar recursos o ajustes, los asistentes los ven sin pulsar nada. Si lo apagas, aparece un botón arriba.</small></div><${Switch} label="Aplicar los cambios al momento" checked=${s.autoApply} onChange=${(autoApply) => attempt(() => saveSettings({ autoApply }))} /></div>
      <div class="setting"><div class="grow"><b>Carpeta para proyectos nuevos</b><small class="mono">${data.projectsDir}</small></div><${Btn} icon="folder" onClick=${async () => { const dir = await pickFolder({ title: 'Carpeta para proyectos nuevos', start: data.projectsDir }); if (dir) { await saveSettings({ projectsDir: dir }); hub.set((x) => ({ data: { ...x.data, projectsDir: dir } })); } }}>Cambiar…<//></div>
    <//>
    <${Card} icon="folder" title="Lo que se guarda en este ordenador" desc=${html`Está en <code>${data.home}</code>, fuera de tus proyectos y de la carpeta del programa, que se sustituye al actualizar.`} actions=${html`<${Btn} icon="folderOpen" onClick=${() => post('/api/hub/home/open', {})}>Abrir<//>`}><${Loaded} from=${places} rows=${3} height=${48}>${(d) => html`<${LocationRows} items=${d.items} />`}<//><//>
    </div></div>
  </div>`;
}

/* ---------- novedades ---------- */
// El historial de Necodemicon con el mismo aspecto que el CHANGELOG de una app: los commits se reparten por tipos.
const SECTION = { feat: 'added', fix: 'fixed', perf: 'changed', refactor: 'changed', style: 'changed', docs: 'changed' };
const NAMES = { added: 'Añadido', fixed: 'Corregido', changed: 'Cambiado', other: 'Interno' };
function asChangelog(d, all) {
  const versions = d.releases.map((r) => {
    const by = new Map();
    for (const c of r.commits) {
      const main = c.type === 'feat' || c.type === 'fix' || c.breaking, type = SECTION[c.type] || 'other';
      if (!main && !all) continue;
      if (!by.has(type)) by.set(type, []);
      by.get(type).push(`${c.breaking ? '**Rompe lo anterior.** ' : ''}${c.scope && !c.subject.startsWith(c.scope) ? `**${c.scope}**: ` : ''}${c.subject}`);
    }
    return { version: r.version, unreleased: !!r.unreleased, date: String(r.date || '').slice(0, 10) || null, sections: ['added', 'changed', 'fixed', 'other'].filter((t) => by.has(t)).map((t) => ({ type: t, name: NAMES[t], items: by.get(t) })) };
  }).filter((v) => v.sections.length);
  return { versions, warnings: [] };
}
export function changelog() {
  const log = useLoad(() => get('/api/hub/changelog'), []);
  const [all, setAll] = useState(false);
  return html`<div class="page">
    <${PageHead} title="Novedades" icon="gift" desc=${`Qué ha cambiado en cada versión de Necodemicon.${log.data ? ` Tienes la ${log.data.version}.` : ''}`}><${Seg} label="Qué se muestra" value=${all ? 'all' : 'main'} options=${[{ id: 'main', name: 'Lo importante' }, { id: 'all', name: 'Todo' }]} onChange=${(x) => setAll(x === 'all')} /><//>
    <${UpdateBanner} />
    <${Loaded} from=${log} rows=${3} height=${160}>${(d) => (d.releases.length ? html`<${ChangelogView} data=${asChangelog(d, all)} compact />` : html`<${Empty} title="Sin historial">Esta copia no incluye el registro de cambios.<//>`)}<//>
  </div>`;
}
