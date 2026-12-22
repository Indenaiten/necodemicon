// Documentación del proyecto: la de docs/ (páginas en Markdown, su editor y la web con Docusaurus) y la del resto del
// proyecto (los Markdown de la raíz, y el README y las carpetas de docs de cada repositorio o app), por pestañas.
import { html, useEffect, useState, cx, matches } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Empty, Loaded, Menu, Note, PageHead, Search, Spinner, Tabs, Tag, attempt, confirm, runDialog, toast, useLoad } from '../ui.js';
import { change, href, openFolder } from '../state.js';
import { navigate } from '../router.js';
import { newDoc } from '../dialogs.js';
import { Editor } from '../editor.js';
import { Markdown } from '../md.js';
import { Tickets } from '../tickets.js';

const dirOf = (f) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '');
/** Ruta de un enlace relativo a la página `from`. */
const join = (from, to) => { const at = dirOf(from).split('/').filter(Boolean); for (const s of to.split('/')) if (s === '..') at.pop(); else if (s && s !== '.') at.push(s); return at.join('/'); };
const GROUPS = { decisions: 'Decisiones', guides: 'Guías', guias: 'Guías', reference: 'Referencia', referencia: 'Referencia', docs: 'Documentación', doc: 'Documentación' };
/** Dirección de una página de un conjunto (la de docs/ no lleva `set`). */
const linkTo = (set, file = '', extra = '') => href('docs', file, [!set.main && `set=${enc(set.id)}`, extra].filter(Boolean).join('&'));
const setQuery = (set, sep = '&') => (set.main ? '' : `${sep}set=${enc(set.id)}`);

function Page({ p, set, titles, file, edit, reload }) {
  const st = useLoad(() => p.api.get(`/docs/file?path=${enc(file)}${setQuery(set)}`), [file, set.id]);
  const go = (to) => { const t = join(file, to.replace(/#.*$/, '')), hit = [t, `${t}.md`, `${t}.mdx`, `${t}/index.md`, `${t}/README.md`].find((x) => set.pages.includes(x)); if (hit) void navigate(linkTo(set, hit)); else toast(`No existe la página ${to}`, 'info'); };
  const image = (src) => (/^https?:/.test(src) ? null : p.api.url(`/docs/asset/${join(file, src).split('/').map(enc).join('/')}${setQuery(set, '?')}`));
  const where = `${set.dir === '.' ? '' : `${set.dir}/`}${file}`;
  const drop = async () => { if (await confirm({ title: `¿Eliminar «${titles[file] || file}»?`, text: 'Va a la papelera del proyecto (.necodemicon/cache/papelera).', yes: 'Eliminar', danger: true }) && await attempt(() => p.api.del(`/docs/file?path=${enc(file)}${setQuery(set)}`), 'Página eliminada')) { await reload(); void navigate(linkTo(set)); } };
  return html`<header class="detail-head"><a class="icon-btn only-narrow" href=${linkTo(set)} aria-label="Volver a la lista"><${Icon} name="left" /></a>
      <div class="grow"><h2>${titles[file] || file}</h2><div class="facts"><span class="muted small mono">${where}</span></div></div>
      <div class="actions">${!edit && html`<${Tickets} p=${p} refId=${`doc:${where}`} about=${titles[file] || file} />`}${!edit && html`<${Btn} icon="edit" href=${linkTo(set, file, 'edit=1')}>Editar<//>`}<${Menu} title="Más opciones" items=${[{ label: 'Nueva página aquí', icon: 'plus', run: () => newDoc(dirOf(file), set) }, { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(where) }, '-', { label: 'Eliminar', icon: 'trash', danger: true, run: drop }]} /></div></header>
    <${Loaded} from=${st} rows=${1} height=${260}>${(f) => (edit ? html`<${Editor} value=${f.content} preview=${{ image, onRef: go }} label=${file} onClose=${() => navigate(linkTo(set, file))} onSave=${async (content) => { await p.api.put(`/docs/file?path=${enc(file)}${setQuery(set)}`, { content }); await st.reload(); await reload(); toast('Página guardada'); }} />`
      : html`<div class="paper"><${Markdown} text=${f.content} image=${image} onRef=${go} /></div>`)}<//>`;
}

function Web({ p, d, reload }) {
  const w = d.web, busy = w.state === 'installing' || w.state === 'starting';
  useEffect(() => { if (!busy) return undefined; const t = setInterval(reload, 1500); return () => clearInterval(t); }, [busy]);
  const build = () => runDialog({ title: 'Generar la web', icon: 'docs', okText: 'Web generada', run: (onLine) => p.api.stream('/docs/build', {}, onLine), actions: (end) => end.ok && html`<${Btn} icon="folderOpen" onClick=${() => openFolder(end.path || d.site)}>Abrir la carpeta<//>` });
  return html`<div class="docs-web">
    ${w.state === 'running' ? html`<${Tag} kind="ok" icon="check">web en marcha<//><a class="btn btn-sm" href=${w.url} target="_blank" rel="noopener"><${Icon} name="external" size=${15} /><span>Abrir la web</span></a><${Btn} size="sm" kind="ghost" icon="stop" onClick=${async () => { await p.api.post('/docs/stop'); await reload(); }}>Parar<//>`
      : busy ? html`<${Spinner} label=${w.state === 'installing' ? 'Instalando Docusaurus (la primera vez tarda)…' : 'Arrancando la web…'} />`
      : html`<${Btn} size="sm" icon="play" title="Docusaurus en este ordenador, con recarga al guardar" onClick=${async () => { await attempt(() => p.api.post('/docs/start')); await reload(); }}>Ver como web<//>`}
    <${Btn} size="sm" kind="ghost" icon="download" title="HTML estático para publicarlo donde quieras" onClick=${build}>Generar<//>
    ${w.state === 'error' && html`<${Note} kind="error" title="La web no ha arrancado.">${w.log.slice(-3).join(' ')}<//>`}
  </div>`;
}

export function docs({ route, p }) {
  const st = useLoad(() => p.api.get('/docs'), [p.id]), [q, setQ] = useState('');
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  const d = st.data, wanted = route.sub.join('/'), asked = route.query.get('set');
  // Sin `set`, la de docs/; si aún no tiene páginas, la primera documentación que sí tenga.
  const set = d && ((asked != null ? d.sets.find((s) => s.id === asked) : !d.sets[0].pages.length && d.sets.find((s) => s.pages.length)) || d.sets[0]);
  useEffect(() => setQ(''), [set?.id]);
  const canAdd = set && set.pages.length > 0 && (!set.main || d.created);
  return html`<div class="page wide">
    <${PageHead} title="Documentación" icon="docs" desc="Toda la del proyecto: la de docs/, que se versiona con el código y se publica como web, y la de cada repositorio o app.">
      ${canAdd && html`<${Btn} kind="primary" icon="plus" onClick=${() => newDoc(dirOf(wanted), set)}>Nueva página<//>`}
    <//>
    <${Loaded} from=${st} rows=${3} height=${100}>${() => {
      const titles = set.main ? d.titles : set.titles;
      const tabs = d.sets.length > 1 && html`<${Tabs} value=${set.id} href=${(id) => linkTo(d.sets.find((s) => s.id === id))} tabs=${d.sets.map((s) => ({ id: s.id, name: s.main ? 'Proyecto' : s.name, icon: s.main ? 'docs' : s.id === '.' ? 'home' : 'repo', count: s.pages.length }))} />`;
      if (set.main && !d.created && !set.pages.length) return html`${tabs}<${Empty} title="El proyecto aún no tiene documentación propia" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => change((api) => api.post('/docs/init'), 'Documentación creada')}>Crear la documentación<//>`}>Crea <code>docs/</code> con una portada: se versiona con el código, la lee la IA y se puede ver como web con Docusaurus.${d.sets.length > 1 ? ' La que ya hay en el resto del proyecto está en las otras pestañas.' : ''}<//>`;
      const file = set.pages.includes(wanted) ? wanted : set.pages.find((x) => /^(index|intro|readme)\.mdx?$/i.test(x)) || set.pages[0];
      const list = set.pages.filter((x) => matches(q, x, titles[x])), groups = [...new Set(list.map(dirOf))].sort();
      return html`${tabs}
        ${set.main && d.legacy && html`<${Note} kind="warn" title="La documentación está dentro de .necodemicon." actions=${html`<${Btn} size="sm" kind="primary" onClick=${() => change((api) => api.post('/docs/move'), 'Documentación movida a docs/')}>Moverla a docs/<//>`}>En la raíz del proyecto la ve todo el equipo y se versiona con el código.<//>`}
        ${set.main ? d.created && html`<${Web} p=${p} d=${d} reload=${st.reload} />` : html`<p class="muted small">En <code>${set.dir === '.' ? 'la raíz del proyecto' : `${set.dir}/`}</code>: los Markdown de la carpeta y los de sus carpetas de documentación.</p>`}
        ${!set.pages.length ? html`<${Empty} small icon="docs" title="Sin páginas" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => newDoc('', set)}>Nueva página<//>`} />` : html`<div class=${cx('master', wanted && 'open')}>
          <nav class="master-list" aria-label="Páginas">${set.pages.length > 8 && html`<${Search} value=${q} onChange=${setQ} placeholder="Buscar una página" />`}
            ${groups.map((g) => html`${g && html`<div class="item-group" key=${g}>${g.split('/').map((x) => GROUPS[x] || x).join(' / ')}</div>`}${list.filter((x) => dirOf(x) === g).map((x) => html`<a key=${x} class="item" href=${linkTo(set, x)} aria-current=${x === file ? 'true' : undefined}><${Icon} name="file" size=${17} /><div class="grow"><b>${titles[x] || x}</b>${!set.main && titles[x] && html`<small class="muted">${x.split('/').pop()}</small>`}</div></a>`)}`)}</nav>
          <section class="detail">${file && html`<${Page} key=${`${set.id}:${file}`} p=${p} set=${set} titles=${titles} file=${file} edit=${route.query.get('edit') === '1'} reload=${st.reload} />`}</section>
        </div>`}`;
    }}<//>
  </div>`;
}
