// La documentación de Necodemicon, en su propia pestaña (/docs): la portada, las guías con su índice y un buscador que lleva
// al apartado exacto. Son los Markdown de website/docs, que van dentro del paquete: funciona sin internet. Desde el
// dashboard, el «?» de cada página abre su guía al lado, sin salir de donde se está.
import { html, cx, fold, useEffect, useRef, useState } from '../lib.js';
import { get, enc } from '../api.js';
import { Emblem, Icon, Mage } from '../icons.js';
import { Btn, Dialog, Empty, Kbd, Loaded, Menu, open, useLoad } from '../ui.js';
import { Markdown } from '../md.js';
import { helpHref, navigate } from '../router.js';
import { hub, saveSettings } from '../state.js';
import { openPalette } from '../palette.js';
import { appSearch } from '../own-apps.js';

const plain = (h) => fold(decodeURIComponent(h)).replace(/-+/g, '-');
/** Enlace relativo entre guías → [id, ancla]. Las anclas van sin acentos, como los títulos que las llevan (md.js). */
const resolve = (from, to) => {
  const [file, h] = to.split('#'), hash = h && plain(h), parts = from.split('/').slice(0, -1);
  if (!file) return [from, hash];
  for (const s of file.split('/')) if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s);
  return [parts.join('/').replace(/\.mdx?$/, ''), hash];
};
const at = (id, hash) => helpHref(id) + (hash ? `#${hash}` : '');
const image = (src) => (src.startsWith('/img/') ? `/api/hub/help/img?file=${enc(src.slice(5))}` : null);
const search = (repo) => openPalette([], {
  placeholder: 'Busca en la documentación: instalar, tickets, secretos…',
  find: (q) => get(`/api/hub/help/search?q=${enc(q)}`).then((r) => r.map((h) => ({ group: h.title, icon: h.section ? 'docs' : 'file', label: h.section || h.title, hint: h.text, run: () => navigate(at(h.id, h.anchor)) }))),
  repo,
});

/* ---------- al lado de una página del dashboard ---------- */
function Beside({ id, close }) {
  const [[cur, hash], setCur] = useState(id.split('#')), st = useLoad(() => get(`/api/hub/help/page?id=${enc(cur)}`), [cur]), box = useRef();
  useEffect(() => { const el = hash && box.current?.querySelector(`[id="${CSS.escape(hash)}"]`); if (el) el.scrollIntoView({ block: 'start' }); else box.current?.closest('.dialog-body')?.scrollTo(0, 0); }, [cur, hash, st.data]);
  return html`<${Dialog} title=${st.data?.title || 'Guía'} icon="help" side width=${620} onClose=${() => close()} foot=${html`${cur !== id.split('#')[0] && html`<${Btn} kind="ghost" icon="left" onClick=${() => setCur(id.split('#'))}>Volver<//>`}<span class="grow" /><${Btn} icon="external" href=${helpHref(cur)} target="_blank">Abrir la documentación<//>`}>
    <div ref=${box}><${Loaded} from=${st} rows=${1} height=${360}>${(g) => html`${g.description && html`<p class="gd-lead">${g.description}</p>`}<${Markdown} class="gd-md" text=${g.body.replace(/^\s*# .*\n/, '')} image=${image} onRef=${(to) => setCur(resolve(cur, to))} />`}<//></div>
  <//>`;
}
export const openGuide = (id) => open(Beside, { id });

/* ---------- portada ---------- */
const RUNES = 'ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ᚷ ᚹ ᚺ ᚾ ᛁ ᛃ ᛇ ᛈ ᛉ ᛊ ᛏ ᛒ ᛖ ᛗ ᛚ ᛜ ᛞ ᛟ ';
const Seal = () => html`<div class="gd-seal" aria-hidden="true">
  <svg viewBox="0 0 400 400"><defs><path id="gd-r1" d="M200 200m-172 0a172 172 0 1 1 344 0a172 172 0 1 1 -344 0" /><path id="gd-r2" d="M200 200m-128 0a128 128 0 1 1 256 0a128 128 0 1 1 -256 0" /></defs>
    <g class="gd-spin"><circle cx="200" cy="200" r="192" /><circle cx="200" cy="200" r="160" /><text><textPath href="#gd-r1" textLength="1070">${RUNES}${RUNES}</textPath></text></g>
    <g class="gd-spin back"><circle cx="200" cy="200" r="148" /><circle cx="200" cy="200" r="117" /><text class="sm"><textPath href="#gd-r2" textLength="795">${RUNES}${RUNES}</textPath></text><path d="M200 83 301 258H99zM200 317 99 142h202z" /></g></svg>
  <${Mage} vortex size=${190} /></div>`;
const FIRST = [
  ['1', 'Instala', 'Un comando y Node 20 o posterior. Nada más.', 'instalacion', 'npm install -g github:Indenaiten/necodemicon#release'],
  ['2', 'Invoca', 'Abre el dashboard y crea un proyecto, o trae el de tu equipo.', 'primeros-pasos', 'neco'],
  ['3', 'Trabaja', 'Elige un ticket y deja que tu asistente empiece con todo el contexto.', 'guias/ticket-pr', 'neco work TIEN-12'],
];
const WANT = [
  ['Crear un proyecto o traer el del equipo', 'wand', 'guias/invocar'], ['Que la IA trabaje en un ticket y abra la PR', 'ticket', 'guias/ticket-pr'], ['Compartir reglas, agentes y skills con el equipo', 'users', 'guias/config-sync'],
  ['Levantar una base de datos o Penpot', 'server', 'guias/servicios'], ['Instalar Node, Java o Python y fijar su versión', 'stack', 'guias/tecnologias'], ['Guardar claves sin que lleguen a git ni a la IA', 'key', 'guias/secretos'],
  ['Conectar una IA de fuera con el proyecto', 'plug', 'guias/mcp-necodemicon'], ['Saber cuánto gastan mis asistentes', 'chart', 'guias/uso-coste'], ['Entrar desde el móvil u otro ordenador', 'globe', 'guias/otro-dispositivo'],
  ['Escribir notas que no salgan de mi ordenador', 'eyeOff', 'guias/privado'], ['Ver y gestionar las branches de todos los repos', 'git', 'guias/git'], ['Arreglar algo que no funciona', 'heart', 'problemas'],
];
function Home({ d }) {
  const has = new Set(d.groups.flatMap((g) => g.pages.map((p) => p.id))), total = has.size;
  return html`<div class="gd-home">
    <section class="gd-hero"><div class="gd-hero-text"><p class="gd-eyebrow">Documentación de Necodemicon</p><h1>Invoca orden<br /><em>en el caos</em></h1>
        <p>Un framework de desarrollo con IA para que tus asistentes, tus repositorios, tus tickets y tu equipo trabajen con el mismo contexto. Aquí está todo lo que hace y cómo se usa.</p>
        <button type="button" class="gd-search" onClick=${() => search(d.repo)}><${Icon} name="search" size=${19} /><span>¿Qué quieres hacer?</span><${Kbd}>Ctrl K<//></button>
        <div class="actions"><${Btn} kind="primary" size="lg" iconEnd="right" href=${helpHref('primeros-pasos')}>Primeros pasos<//><${Btn} size="lg" href=${helpHref('intro')}>Qué es Necodemicon<//></div></div><${Seal} /></section>
    <ol class="gd-steps">${FIRST.map(([n, title, text, id, cmd]) => html`<li key=${n}><a href=${helpHref(id)}><span class="gd-n">${n}</span><b>${title}</b><p>${text}</p></a><code><i>$</i> ${cmd}</code></li>`)}</ol>
    <section><h2>Quiero…</h2><ul class="gd-want">${WANT.filter(([, , id]) => has.has(id)).map(([label, icon, id]) => html`<li key=${label}><a href=${helpHref(id)}><${Icon} name=${icon} size=${18} /><span>${label}</span><${Icon} name="right" size=${14} /></a></li>`)}</ul></section>
    <section><h2>Todas las guías <small>${total}</small></h2><div class="gd-books">${d.groups.map((g) => html`<article key=${g.name} class="gd-book"><header><span class="page-icon"><${Icon} name=${g.icon || 'docs'} size=${19} /></span><div><h3>${g.name}</h3>${g.text && html`<p>${g.text}</p>`}</div></header>
      <ul>${g.pages.map((p) => html`<li key=${p.id}><a href=${helpHref(p.id)} title=${p.description}>${p.title}</a></li>`)}</ul></article>`)}</div></section>
    <footer class="gd-foot"><${Emblem} size=${20} /><span>Esta documentación viaja con tu Necodemicon${d.version ? ` ${d.version}` : ''}: siempre es la de tu versión y funciona sin internet.</span><span class="grow" /><a href=${d.repo} target="_blank" rel="noopener">Repositorio</a><a href=${`${d.repo}/issues`} target="_blank" rel="noopener">Avisar de un problema</a></footer>
  </div>`;
}

/* ---------- una guía ---------- */
function Guide({ id, group, route }) {
  const st = useLoad(() => get(`/api/hub/help/page?id=${enc(id)}`), [id]), body = useRef(), [toc, setToc] = useState([]), [now, setNow] = useState('');
  const g = st.data?.id === id ? st.data : null;
  // El índice de la derecha sale de los títulos ya pintados, que además llevan un enlace para compartirlos.
  useEffect(() => {
    if (!g || !body.current) return undefined;
    const heads = [...body.current.querySelectorAll('h2[id], h3[id]')], view = body.current.closest('.view');
    setToc(heads.map((h) => ({ id: h.id, text: h.textContent.replace(/#$/, ''), level: Number(h.tagName[1]) })));
    for (const h of heads) if (!h.querySelector('.gd-anchor')) h.append(Object.assign(document.createElement('a'), { className: 'gd-anchor', href: `${helpHref(id)}#${h.id}`, textContent: '#', ariaLabel: 'Enlace a este apartado' }));
    const spy = () => { const top = view.getBoundingClientRect().top + 90; setNow((heads.filter((h) => h.getBoundingClientRect().top <= top).at(-1) || heads[0])?.id || ''); };
    spy();
    view.addEventListener('scroll', spy, { passive: true });
    return () => view.removeEventListener('scroll', spy);
  }, [g]);
  useEffect(() => { if (!g) return; const h = plain(location.hash.slice(1)), el = h && document.getElementById(h); if (el) el.scrollIntoView({ block: 'start' }); else body.current?.closest('.view')?.scrollTo(0, 0); }, [g, route]);
  useEffect(() => { if (g) document.title = `${g.title} · Documentación de Necodemicon`; }, [g]);
  const go = (to) => { const [page, hash] = resolve(id, to); void navigate(at(page, hash)); };
  return html`<${Loaded} from=${st} rows=${1} height=${500}>${(p) => html`<div class="gd-page">
    <article class="gd-article"><p class="gd-crumbs"><a href=${helpHref()}>Documentación</a><${Icon} name="right" size=${12} /><span>${group}</span></p><h1>${p.title}</h1>${p.description && html`<p class="gd-lead">${p.description}</p>`}
      <div ref=${body} onClick=${(e) => { if (e.target.tagName === 'IMG') window.open(e.target.src, '_blank', 'noopener'); }}><${Markdown} class="gd-md" text=${p.body.replace(/^\s*# .*\n/, '')} image=${image} onRef=${go} /></div>
      <nav class="gd-next" aria-label="Otras guías">${p.prev ? html`<a href=${helpHref(p.prev.id)}><small><${Icon} name="left" size=${12} /> Anterior</small><b>${p.prev.title}</b></a>` : html`<span />`}${p.next && html`<a href=${helpHref(p.next.id)}><small>Siguiente <${Icon} name="right" size=${12} /></small><b>${p.next.title}</b></a>`}</nav></article>
    ${toc.length > 1 && html`<aside class="gd-toc" aria-label="En esta página"><h2>En esta página</h2>${toc.map((h) => html`<a key=${h.id} href=${`${helpHref(id)}#${h.id}`} class=${cx(`l${h.level}`, now === h.id && 'on')}>${h.text}</a>`)}</aside>`}
  </div>`}<//>`;
}

export function docs({ route }) {
  const st = useLoad(() => get('/api/hub/help'), []), id = route.sub.join('/'), [side, setSide] = useState(false), nav = useRef();
  const theme = hub.use().data?.settings?.theme || 'dark', d = st.data, group = d?.groups.find((g) => g.pages.some((p) => p.id === id));
  useEffect(() => { appSearch.set({ open: () => search(d?.repo) }); return () => appSearch.set({ open: null }); }, [d]);
  useEffect(() => { setSide(false); if (!id) document.title = 'Documentación de Necodemicon'; nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [id, d]);
  return html`<header class="own-bar gd-bar">
      ${id && html`<button type="button" class="icon-btn gd-menu" aria-label="Guías" aria-expanded=${side} onClick=${() => setSide(!side)}><${Icon} name="menu" /></button>`}
      <a class="own-brand" href=${helpHref()}><span class="own-logo"><${Emblem} size=${20} /></span><b>Necodemicon</b><span class="gd-tag">Documentación</span></a><span class="grow" />
      <button type="button" class="searchbox" aria-label="Buscar en la documentación" onClick=${() => search(d?.repo)}><${Icon} name="search" size=${16} /><span>Buscar en la documentación…</span><${Kbd}>Ctrl K<//></button><span class="grow" />
      ${d && html`<a class="icon-btn" href=${d.repo} target="_blank" rel="noopener" title="Repositorio en GitHub" aria-label="Repositorio en GitHub"><${Icon} name="github" size=${18} /></a>`}
      <${Menu} icon=${theme === 'light' ? 'sun' : 'moon'} title="Tema" items=${[['dark', 'Oscuro', 'moon'], ['light', 'Claro', 'sun'], ['auto', 'El del sistema', 'settings']].map(([x, l, i]) => ({ label: l, icon: i, checked: theme === x, run: () => saveSettings({ theme: x }) }))} />
    </header>
    <div class=${cx('gd', id && 'has-side')}>
      ${id && d && html`<aside class=${cx('gd-side', side && 'open')} ref=${nav} aria-label="Guías">${d.groups.map((g) => html`<details key=${g.name} open=${g === group || g === d.groups[0] || undefined}><summary><${Icon} name=${g.icon || 'docs'} size=${15} /><span>${g.name}</span><${Icon} name="right" size=${12} /></summary>${g.pages.map((p) => html`<a key=${p.id} href=${helpHref(p.id)} aria-current=${p.id === id ? 'page' : undefined}>${p.title}</a>`)}</details>`)}</aside>`}
      ${side && html`<div class="scrim" onClick=${() => setSide(false)} />`}
      <main class="view" tabindex="-1"><${Loaded} from=${st} rows=${2} height=${220}>${() => (!d.groups.length ? html`<${Empty} title="Esta instalación no incluye las guías" actions=${html`<${Btn} href=${d.repo} target="_blank" icon="external">Verlas en el repositorio<//>`} />`
        : !id ? html`<${Home} d=${d} />` : group ? html`<${Guide} key=${id} id=${id} group=${group.name} route=${route} />`
        : html`<${Empty} title="Esa guía no existe" actions=${html`<${Btn} kind="primary" href=${helpHref()}>Ir a la portada<//>`}>Puede que haya cambiado de nombre: búscala con <code>Ctrl K</code>.<//>`)}<//></main>
    </div>`;
}
