// Visor de README: índice lateral, búsqueda que resalta y filtra secciones, secciones que se pliegan y botón de copiar
// en cada bloque de código. Lo usan el Workspace (README de cada app) y cualquier página con un Markdown largo.
import { html, useEffect, useMemo, useRef, useState, cx, copy } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Search, Tag, toast } from './ui.js';
import { toHtml } from './md.js';

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Las secciones de un HTML ya generado: cada título h2-h4 con lo que cuelga de él. */
function headings(root) {
  return [...root.querySelectorAll('h1, h2, h3, h4')].map((h) => ({ id: h.id, level: Number(h.tagName[1]), text: h.textContent }));
}

/** `aside`: lo que va en la columna de al lado, encima del índice. */
export function ReadmeView({ text, image, onRef, empty, aside }) {
  const ref = useRef();
  const [q, setQ] = useState(''), [folded, setFolded] = useState(() => new Set()), [toc, setToc] = useState([]), [hits, setHits] = useState(null), [active, setActive] = useState(null);
  const [only, setOnly] = useState(false);
  const body = useMemo(() => toHtml(text || '', { image }), [text, image]);

  // Tras pintar el HTML: índice y botones de copiar en el código.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setToc(headings(el).filter((h) => h.level > 1 || headings(el).filter((x) => x.level === 1).length > 1));
    for (const pre of el.querySelectorAll('pre')) {
      if (pre.querySelector('.copy-code')) continue;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'copy-code'; b.title = 'Copiar'; b.setAttribute('aria-label', 'Copiar el código');
      b.textContent = 'Copiar';
      b.onclick = async () => { await copy(pre.querySelector('code')?.textContent || pre.textContent); b.textContent = 'Copiado'; b.classList.add('done'); setTimeout(() => { b.textContent = 'Copiar'; b.classList.remove('done'); }, 1400); };
      pre.appendChild(b);
    }
  }, [body]);

  // Plegar: oculta lo que hay entre un título y el siguiente de su nivel o superior.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let hide = 0;
    for (const node of el.children) {
      const lvl = /^H([1-6])$/.exec(node.tagName)?.[1];
      if (lvl) {
        if (hide && Number(lvl) <= hide) hide = 0;
        node.classList.toggle('folded', folded.has(node.id));
        node.hidden = !!hide;
        if (!hide && folded.has(node.id)) hide = Number(lvl);
        continue;
      }
      node.hidden = !!hide;
    }
  }, [body, folded]);

  // Buscar: resalta con <mark> y, si se pide, deja solo las secciones con coincidencias.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    for (const m of el.querySelectorAll('mark.hit')) m.replaceWith(document.createTextNode(m.textContent));
    el.normalize();
    for (const s of el.querySelectorAll('[data-miss]')) s.removeAttribute('data-miss');
    const needle = q.trim();
    if (!needle) { setHits(null); return; }
    const re = new RegExp(escRe(needle), 'gi');
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('.copy-code') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = [];
    while (walker.nextNode()) if (re.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
    let n = 0;
    for (const t of nodes) {
      const frag = document.createDocumentFragment();
      let last = 0;
      t.nodeValue.replace(re, (m, at) => { frag.append(t.nodeValue.slice(last, at)); const mk = document.createElement('mark'); mk.className = 'hit'; mk.textContent = m; frag.append(mk); last = at + m.length; n++; return m; });
      frag.append(t.nodeValue.slice(last));
      t.replaceWith(frag);
    }
    // Secciones (de título a título) sin ninguna coincidencia.
    if (only) {
      let group = [], has = false;
      const end = () => { if (!has) for (const g of group) g.setAttribute('data-miss', ''); group = []; has = false; };
      for (const node of el.children) {
        if (/^H[1-6]$/.test(node.tagName)) end();
        group.push(node);
        if (node.querySelector('mark.hit') || node.matches('mark.hit')) has = true;
      }
      end();
    }
    setHits(n);
    el.querySelector('mark.hit')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [q, body, only]);

  // La sección que se está leyendo, para marcarla en el índice.
  useEffect(() => {
    const el = ref.current;
    if (!el || !toc.length) return undefined;
    const io = new IntersectionObserver((es) => { const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (vis) setActive(vis.target.id); }, { rootMargin: '0px 0px -70% 0px' });
    for (const h of el.querySelectorAll('h1, h2, h3, h4')) io.observe(h);
    return () => io.disconnect();
  }, [toc]);

  const toggle = (id) => setFolded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = toc.filter((h) => h.level <= 3).map((h) => h.id);
  const go = (id) => { if (folded.size) setFolded(new Set()); requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };

  if (!text?.trim()) return empty || null;
  return html`<div class="readme">
    ${(toc.length > 2 || text.length > 2000) && html`<div class="readme-tools">
      <${Search} value=${q} onChange=${setQ} placeholder="Buscar en el README" />
      ${hits !== null && html`<span class=${cx('muted small', !hits && 'warn')}>${hits ? `${hits} ${hits === 1 ? 'coincidencia' : 'coincidencias'}` : 'Sin coincidencias'}</span>`}
      <label class="inline-check"><input type="checkbox" checked=${only} disabled=${!q.trim()} onChange=${(e) => setOnly(e.currentTarget.checked)} /> Solo las secciones que lo tienen</label>
      <span class="grow" />
      ${ids.length > 1 && html`<${Btn} size="sm" kind="ghost" icon=${folded.size ? 'down' : 'up'} onClick=${() => setFolded(folded.size ? new Set() : new Set(toc.filter((h) => h.level === 2).map((h) => h.id)))}>${folded.size ? 'Desplegar todo' : 'Plegar todo'}<//>`}
    </div>`}
    <div class=${cx('readme-body', (aside || toc.length > 2) && 'with-toc', aside && 'with-aside')}>
      ${(aside || toc.length > 2) && html`<div class="readme-side">${aside}
        ${toc.length > 2 && html`<nav class="readme-toc" aria-label="Índice">
          <b>Índice</b>
          ${toc.map((h) => html`<a key=${h.id} href=${`#${h.id}`} class=${cx(`toc-l${h.level}`, active === h.id && 'on')} onClick=${(e) => { e.preventDefault(); go(h.id); }}>${h.text}</a>`)}
        </nav>`}</div>`}
      <article ref=${ref} class="md paper readme-md" dangerouslySetInnerHTML=${{ __html: body }}
        onClick=${(e) => {
          const h = e.target.closest('h1, h2, h3, h4');
          if (h && ref.current.contains(h) && h.id) { toggle(h.id); return; }
          const a = e.target.closest('a[data-ref]');
          if (!a) return;
          e.preventDefault();
          const to = a.dataset.ref;
          if (to.startsWith('#')) go(to.slice(1)); else onRef?.(to);
        }} />
    </div>
  </div>`;
}

/** Etiqueta de la versión del README o del CHANGELOG, para cabeceras. */
export const VersionTag = ({ version }) => (version ? html`<${Tag} icon="tag">v${version}<//>` : null);
export { Icon, toast };
