// Lo que es de este equipo: marketplaces para todos los proyectos, preferencias y novedades.
import { html, useState, ago, plural } from '../lib.js';
import { get, post, del } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Command, Empty, Loaded, Note, PageHead, Seg, Switch, Tag, attempt, confirm, useLoad } from '../ui.js';
import { checkUpdate, hub, saveSettings } from '../state.js';
import { pickFolder } from '../dialogs.js';
import { UpdateBanner } from './hub.js';

/* ---------- marketplaces ---------- */
export function marketplaces() {
  const list = useLoad(() => get('/api/hub/marketplaces'), []);
  const [ref, setRef] = useState('');
  const add = async (value) => { if (value.trim() && await attempt(() => post('/api/hub/marketplaces', { ref: value }), 'Marketplace añadido')) { setRef(''); await list.reload(); } };
  return html`<div class="page">
    <${PageHead} title="Marketplaces" desc="Colecciones de agentes, skills, reglas y plantillas que quieres tener en todos tus proyectos." />
    <${Card} icon="store" title="Añadir una colección" desc="Una carpeta de este equipo o un repositorio con la misma estructura que el marketplace de Necodemicon.">
      <form class="path-bar" onSubmit=${(e) => { e.preventDefault(); void add(ref); }}><input class="mono" value=${ref} placeholder="github:org/repo, una dirección de git o una carpeta" aria-label="Origen del marketplace" onInput=${(e) => setRef(e.target.value)} /><${Btn} icon="folder" onClick=${async () => { const f = await pickFolder({ title: 'Carpeta del marketplace' }); if (f) await add(f); }}>Carpeta…<//><${Btn} kind="primary" type="submit" disabled=${!ref.trim()} onClick=${() => add(ref)}>Añadir<//></form>
    <//>
    <${Card} icon="layers" title="Los tuyos">
      <ul class="rows"><li><${Icon} name="star" class="accent" /><div class="grow"><b>Necodemicon</b><small>El que viene de serie. Se actualiza con el programa.</small></div><${Tag} kind="ok">incluido<//></li>
      <${Loaded} from=${list} rows=${1} height=${44}>${(items) => items.filter((x) => x !== 'builtin').map((x) => html`<li key=${x}><${Icon} name=${/^(github:|https?:|git@|ssh:)/.test(x) ? 'cloud' : 'folder'} /><div class="grow"><b class="mono">${x}</b></div><${Btn} size="sm" icon="trash" title="Quitar" aria-label=${`Quitar ${x}`} onClick=${async () => { if (await confirm({ title: '¿Quitar este marketplace?', text: 'Lo que ya uses en tus proyectos dejará de encontrarse si venía de aquí.', yes: 'Quitar', danger: true })) { await del(`/api/hub/marketplaces?ref=${encodeURIComponent(x)}`); await list.reload(); } }} /></li>`)}<//></ul>
    <//>
  </div>`;
}

/* ---------- ajustes ---------- */
export const SCOPE_TAG = { true: ['ok', 'en git'], own: ['accent', 'git propio'], false: ['', 'solo aquí'] };
export const LocationRows = ({ items }) => html`<ul class="rows">${items.map((l) => html`<li key=${l.name + l.abs} class=${l.exists ? '' : 'faded'}><${Icon} name=${/\.\w+$/.test(l.path) ? 'file' : 'folder'} /><div class="grow"><b>${l.name}</b><small>${l.why}</small><code title=${l.abs}>${l.path}</code></div>${!l.exists && html`<${Tag}>sin crear<//>`}<${Tag} kind=${SCOPE_TAG[l.git][0]}>${SCOPE_TAG[l.git][1]}<//></li>`)}</ul>`;

export function settings() {
  const { data, update } = hub.use(), s = data.settings;
  const places = useLoad(() => get('/api/hub/locations'), []);
  return html`<div class="page">
    <${PageHead} title="Ajustes" desc="Preferencias de este equipo. Las de cada proyecto están dentro del proyecto." />
    <${Card} icon="sun" title="Aspecto"><div class="setting"><div class="grow"><b>Tema</b><small>La piel arcana, de noche o de día.</small></div><${Seg} label="Tema" value=${s.theme} options=${[{ id: 'dark', name: 'Oscuro', icon: 'moon' }, { id: 'light', name: 'Claro', icon: 'sun' }, { id: 'auto', name: 'Sistema', icon: 'settings' }]} onChange=${(theme) => attempt(() => saveSettings({ theme }))} /></div><//>
    <${Card} icon="bot" title="Trabajo">
      <div class="setting"><div class="grow"><b>Dónde se abren los asistentes</b><small>En la terminal del dashboard o en una ventana de tu sistema.</small></div><${Seg} label="Dónde se abren los asistentes" value=${s.launchMode} options=${[{ id: 'integrated', name: 'Aquí', icon: 'terminal' }, { id: 'external', name: 'Otra ventana', icon: 'external' }]} onChange=${(launchMode) => attempt(() => saveSettings({ launchMode }))} /></div>
      <div class="setting"><div class="grow"><b>Aplicar los cambios al momento</b><small>Al tocar recursos o ajustes, los asistentes los ven sin pulsar nada. Si lo apagas, aparece un botón arriba.</small></div><${Switch} label="Aplicar los cambios al momento" checked=${s.autoApply} onChange=${(autoApply) => attempt(() => saveSettings({ autoApply }))} /></div>
      <div class="setting"><div class="grow"><b>Carpeta para proyectos nuevos</b><small class="mono">${data.projectsDir}</small></div><${Btn} icon="folder" onClick=${async () => { const dir = await pickFolder({ title: 'Carpeta para proyectos nuevos', start: data.projectsDir }); if (dir) { await saveSettings({ projectsDir: dir }); hub.set((x) => ({ data: { ...x.data, projectsDir: dir } })); } }}>Cambiar…<//></div>
    <//>
    <${Card} icon="folder" title="Lo que se guarda en este equipo" desc=${html`Está en <code>${data.home}</code>, fuera de tus proyectos y de la carpeta del programa, que se sustituye al actualizar.`} actions=${html`<${Btn} icon="folderOpen" onClick=${() => post('/api/hub/home/open', {})}>Abrir<//>`}><${Loaded} from=${places} rows=${3} height=${48}>${(d) => html`<${LocationRows} items=${d.items} />`}<//><//>
    <${Card} icon="info" title=${`Necodemicon ${data.version}`} actions=${html`<${Btn} icon="refresh" onClick=${checkUpdate}>Buscar actualizaciones<//>`}>
      <${UpdateBanner} />
      ${update?.state === 'current' && html`<${Note} kind="ok">Tienes la última versión.<//>`}
      ${update?.state === 'source' && html`<${Note}>Se está ejecutando desde el código fuente: se actualiza con <code>git pull</code> y <code>npm run setup</code>.<//>`}
      ${update?.state === 'unknown' && html`<${Note}>No se sabe qué versión hay instalada. Si quieres asegurarte, reinstálala:<${Command}>${update.command}<//><//>`}
      ${update?.state === 'error' && html`<${Note} kind="warn">No se ha podido consultar si hay una versión nueva: ${update.error}<//>`}
      <div class="setting"><div class="grow"><b>Cerrar Necodemicon</b><small>Apaga el dashboard y las terminales abiertas. Se vuelve a abrir con <code>neco</code>.</small></div><${Btn} icon="power" onClick=${async () => { if (await confirm({ title: '¿Cerrar Necodemicon?', text: 'Se cerrarán también las terminales que tengas abiertas aquí.', yes: 'Cerrar' })) await post('/api/hub/quit', {}); }}>Cerrar<//></div>
    <//>
  </div>`;
}

/* ---------- novedades ---------- */
const TYPE = { feat: ['ok', 'Nuevo'], fix: ['warn', 'Arreglo'], perf: ['accent', 'Más rápido'], refactor: ['', 'Interno'], docs: ['', 'Docs'], style: ['', 'Aspecto'] };
export function changelog() {
  const log = useLoad(() => get('/api/hub/changelog'), []);
  const [all, setAll] = useState(false);
  return html`<div class="page">
    <${PageHead} title="Novedades" desc="Qué ha cambiado en cada versión de Necodemicon." ><${Seg} label="Qué se muestra" value=${all ? 'all' : 'main'} options=${[{ id: 'main', name: 'Lo importante' }, { id: 'all', name: 'Todo' }]} onChange=${(x) => setAll(x === 'all')} /><//>
    <${UpdateBanner} />
    <${Loaded} from=${log} rows=${3} height=${160}>${(d) => d.releases.length ? d.releases.map((r) => {
      const list = r.commits.filter((c) => all || c.type === 'feat' || c.type === 'fix' || c.breaking);
      return list.length > 0 && html`<section class="release" key=${r.version}><header><h2>${r.version}</h2>${r.unreleased ? html`<${Tag} kind="warn">sin publicar<//>` : r.version === d.version && html`<${Tag} kind="accent">la tuya<//>`}<time>${ago(r.date)}</time><span class="grow" /><span class="muted small">${plural(list.length, 'cambio')}</span></header>
        <ul>${list.map((c) => { const [kind, name] = TYPE[c.type] || ['', c.type === 'other' ? 'Cambio' : c.type]; return html`<li key=${c.hash}><${Tag} kind=${c.breaking ? 'danger' : kind}>${c.breaking ? 'Rompe' : name}<//><details open=${false}><summary>${c.subject}</summary>${c.body && html`<p>${c.body}</p>`}</details></li>`; })}</ul></section>`;
    }) : html`<${Empty} title="Sin historial">Esta copia no incluye el registro de cambios.<//>`}<//>
  </div>`;
}
