// Documentación del proyecto (docs/): páginas en Markdown, su editor y la web con Docusaurus.
import { html, useEffect, useState, cx, matches } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Empty, Loaded, Menu, Note, PageHead, Search, Spinner, Tag, attempt, confirm, runDialog, toast, useLoad } from '../ui.js';
import { change, href, openFolder } from '../state.js';
import { navigate } from '../router.js';
import { newDoc } from '../dialogs.js';
import { Editor } from '../editor.js';
import { Markdown } from '../md.js';

const dirOf = (f) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '');
/** Ruta de un enlace relativo a la página `from`. */
const join = (from, to) => { const at = dirOf(from).split('/').filter(Boolean); for (const s of to.split('/')) if (s === '..') at.pop(); else if (s && s !== '.') at.push(s); return at.join('/'); };

function Page({ p, d, file, edit, reload }) {
  const st = useLoad(() => p.api.get(`/docs/file?path=${enc(file)}`), [file]);
  const go = (to) => { const t = join(file, to.replace(/#.*$/, '')), hit = [t, `${t}.md`, `${t}.mdx`, `${t}/index.md`].find((x) => d.pages.includes(x)); if (hit) void navigate(href('docs', hit)); else toast(`No existe la página ${to}`, 'info'); };
  const image = (src) => (/^https?:/.test(src) ? null : p.api.url(`/docs/asset/${join(file, src).split('/').map(enc).join('/')}`));
  const drop = async () => { if (await confirm({ title: `¿Eliminar «${d.titles[file] || file}»?`, text: 'Va a la papelera del proyecto (.necodemicon/cache/papelera).', yes: 'Eliminar', danger: true }) && await attempt(() => p.api.del(`/docs/file?path=${enc(file)}`), 'Página eliminada')) { await reload(); void navigate(href('docs')); } };
  return html`<header class="detail-head"><a class="icon-btn only-narrow" href=${href('docs')} aria-label="Volver a la lista"><${Icon} name="left" /></a>
      <div class="grow"><h2>${d.titles[file] || file}</h2><div class="facts"><span class="muted small mono">${d.content}/${file}</span></div></div>
      <div class="actions">${!edit && html`<${Btn} icon="edit" href=${href('docs', file, 'edit=1')}>Editar<//>`}<${Menu} title="Más opciones" items=${[{ label: 'Nueva página aquí', icon: 'plus', run: () => newDoc(dirOf(file)) }, { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(`${d.content}/${file}`) }, '-', { label: 'Eliminar', icon: 'trash', danger: true, run: drop }]} /></div></header>
    <${Loaded} from=${st} rows=${1} height=${260}>${(f) => (edit ? html`<${Editor} value=${f.content} preview=${{ image, onRef: go }} label=${file} onClose=${() => navigate(href('docs', file))} onSave=${async (content) => { await p.api.put(`/docs/file?path=${enc(file)}`, { content }); await st.reload(); await reload(); toast('Página guardada'); }} />`
      : html`<div class="paper"><${Markdown} text=${f.content} image=${image} onRef=${go} /></div>`)}<//>`;
}

function Web({ p, d, reload }) {
  const w = d.web, busy = w.state === 'installing' || w.state === 'starting';
  useEffect(() => { if (!busy) return undefined; const t = setInterval(reload, 1500); return () => clearInterval(t); }, [busy]);
  const build = () => runDialog({ title: 'Generar la web', icon: 'docs', okText: 'Web generada', run: (onLine) => p.api.stream('/docs/build', {}, onLine), actions: (end) => end.ok && html`<${Btn} icon="folderOpen" onClick=${() => openFolder(end.path || d.site)}>Abrir la carpeta<//>` });
  return html`<div class="docs-web">
    ${w.state === 'running' ? html`<${Tag} kind="ok" icon="check">web en marcha<//><a class="btn btn-sm" href=${w.url} target="_blank" rel="noopener"><${Icon} name="external" size=${15} /><span>Abrir la web</span></a><${Btn} size="sm" kind="ghost" icon="stop" onClick=${async () => { await p.api.post('/docs/stop'); await reload(); }}>Parar<//>`
      : busy ? html`<${Spinner} label=${w.state === 'installing' ? 'Instalando Docusaurus (la primera vez tarda)…' : 'Arrancando la web…'} />`
      : html`<${Btn} size="sm" icon="play" title="Docusaurus en este equipo, con recarga al guardar" onClick=${async () => { await attempt(() => p.api.post('/docs/start')); await reload(); }}>Ver como web<//>`}
    <${Btn} size="sm" kind="ghost" icon="download" title="HTML estático para publicarlo donde quieras" onClick=${build}>Generar<//>
    ${w.state === 'error' && html`<${Note} kind="error" title="La web no ha arrancado.">${w.log.slice(-3).join(' ')}<//>`}
  </div>`;
}

export function docs({ route, p }) {
  const st = useLoad(() => p.api.get('/docs'), [p.id]), [q, setQ] = useState('');
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  const d = st.data, wanted = route.sub.join('/');
  return html`<div class="page wide">
    <${PageHead} title="Documentación" desc="Lo que tu equipo y la IA necesitan saber del proyecto, en docs/: se versiona con el código y se publica como web.">
      ${d?.created && d.pages.length > 0 && html`<${Btn} kind="primary" icon="plus" onClick=${() => newDoc(dirOf(wanted))}>Nueva página<//>`}
    <//>
    <${Loaded} from=${st} rows=${3} height=${100}>${() => {
      if (!d.created) return html`<${Empty} title="Sin documentación" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => change((api) => api.post('/docs/init'), 'Documentación creada')}>Crear la documentación<//>`}>Crea <code>docs/</code> con una portada y la estructura para guías, referencia y decisiones. Se puede ver como web con Docusaurus.<//>`;
      const file = d.pages.includes(wanted) ? wanted : d.pages.find((x) => /^(index|intro|readme)\.mdx?$/i.test(x)) || d.pages[0];
      const list = d.pages.filter((x) => matches(q, x, d.titles[x])), groups = [...new Set(list.map(dirOf))].sort();
      return html`${d.legacy && html`<${Note} kind="warn" title="La documentación está dentro de .necodemicon." actions=${html`<${Btn} size="sm" kind="primary" onClick=${() => change((api) => api.post('/docs/move'), 'Documentación movida a docs/')}>Moverla a docs/<//>`}>En la raíz del proyecto la ve todo el equipo y se versiona con el código.<//>`}
        <${Web} p=${p} d=${d} reload=${st.reload} />
        ${!d.pages.length ? html`<${Empty} small icon="docs" title="Sin páginas" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => newDoc()}>Nueva página<//>`} />` : html`<div class=${cx('master', wanted && 'open')}>
          <nav class="master-list" aria-label="Páginas">${d.pages.length > 8 && html`<${Search} value=${q} onChange=${setQ} placeholder="Buscar una página" />`}
            ${groups.map((g) => html`${g && html`<div class="item-group" key=${g}>${g.split('/').map((x) => ({ decisions: 'Decisiones', guides: 'Guías', guias: 'Guías', reference: 'Referencia', referencia: 'Referencia' }[x] || x)).join(' / ')}</div>`}${list.filter((x) => dirOf(x) === g).map((x) => html`<a key=${x} class="item" href=${href('docs', x)} aria-current=${x === file ? 'true' : undefined}><${Icon} name="file" size=${17} /><div class="grow"><b>${d.titles[x] || x}</b></div></a>`)}`)}</nav>
          <section class="detail">${file && html`<${Page} key=${file} p=${p} d=${d} file=${file} edit=${route.query.get('edit') === '1'} reload=${st.reload} />`}</section>
        </div>`}`;
    }}<//>
  </div>`;
}
