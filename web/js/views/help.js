// Ayuda: las guías de Necodemicon dentro del dashboard, con buscador. Cada página tiene un acceso directo a la suya.
import { html, cx, useEffect, useState } from '../lib.js';
import { get, enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Loaded, Note, PageHead, Search, useLoad } from '../ui.js';
import { Markdown } from '../md.js';
import { navigate } from '../router.js';

const pageHref = (id) => `/help/${id}`;
/** Enlace relativo entre guías → id. */
const resolve = (from, to) => {
  const [file, hash] = to.split('#'), parts = from.split('/').slice(0, -1);
  for (const s of file.split('/')) if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s);
  return [parts.join('/').replace(/\.mdx?$/, ''), hash];
};

function Guide({ id }) {
  const st = useLoad(() => get(`/api/hub/help/page?id=${enc(id)}`), [id]);
  useEffect(() => { document.querySelector('.view')?.scrollTo(0, 0); }, [id]);
  const go = (to) => { const [page, hash] = resolve(id, to); void navigate(pageHref(page) + (hash ? `#${hash}` : '')); };
  return html`<${Loaded} from=${st} rows=${1} height=${400}>${(g) => html`<article class="paper help-page">
    <h1>${g.title}</h1>
    <${Markdown} text=${g.body.replace(/^\s*# .*\n/, '')} onRef=${go} />
    <nav class="help-next" aria-label="Otras guías">${g.prev ? html`<a href=${pageHref(g.prev.id)}><small>Anterior</small><b>${g.prev.title}</b></a>` : html`<span />`}${g.next && html`<a href=${pageHref(g.next.id)}><small>Siguiente</small><b>${g.next.title}</b></a>`}</nav>
  </article>`}<//>`;
}

export function help({ route }) {
  const st = useLoad(() => get('/api/hub/help'), []);
  const [q, setQ] = useState(''), [hits, setHits] = useState(null);
  const id = route.sub.join('/') || 'intro';
  useEffect(() => {
    if (q.trim().length < 2) { setHits(null); return undefined; }
    let live = true;
    const t = setTimeout(() => get(`/api/hub/help/search?q=${enc(q)}`).then((r) => live && setHits(r), () => {}), 150);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  useEffect(() => { setQ(''); }, [id]);
  return html`<div class="page wide">
    <${PageHead} title="Ayuda" icon="docs" desc="Cómo funciona cada parte de Necodemicon.">
      ${st.data && html`<${Btn} icon="external" onClick=${() => window.open(st.data.repo, '_blank', 'noopener')}>Repositorio en GitHub<//><${Btn} icon="alert" title="Cuenta un fallo o pide una mejora" onClick=${() => window.open(`${st.data.repo}/issues`, '_blank', 'noopener')}>Avisar de un problema<//>`}
    <//>
    <${Loaded} from=${st} rows=${3} height=${80}>${(d) => (!d.groups.length ? html`<${Note} kind="info">Esta instalación no incluye las guías. Están en <a href=${d.repo} target="_blank" rel="noopener noreferrer">el repositorio</a>.<//>` : html`<div class="help">
      <aside class="help-side" aria-label="Guías"><${Search} value=${q} onChange=${setQ} placeholder="Buscar en la ayuda" />
        <nav>${d.groups.map((g) => html`<details key=${g.name} open=${g.pages.some((x) => x.id === id) || undefined}><summary>${g.name}<${Icon} name="down" size=${12} /></summary>${g.pages.map((x) => html`<a key=${x.id} href=${pageHref(x.id)} title=${x.description} aria-current=${x.id === id ? 'page' : undefined}>${x.title}</a>`)}</details>`)}</nav></aside>
      <section class=${cx('help-main', hits && 'found')}>${hits ? html`<h2 class="sub">${hits.length ? `Resultados de «${q}»` : `Nada sobre «${q}»`}</h2><ul class="rows">${hits.map((h) => html`<li key=${h.id}><${Icon} name="docs" /><a class="grow" href=${pageHref(h.id)}><b>${h.title}</b><small>${h.text}</small></a></li>`)}</ul>` : html`<${Guide} id=${id} />`}</section>
    </div>`)}<//>
  </div>`;
}
