// Buscador general (Ctrl+K): vistas, acciones, proyectos y el contenido del proyecto (tickets, documentos, memoria…).
import { html, useState, useEffect, useMemo, useRef, matches, cx } from './lib.js';
import { Icon, KINDS } from './icons.js';
import { Dialog, Kbd, open, attempt } from './ui.js';
import { navigate, projectHref } from './router.js';
import { hub, project, href } from './state.js';

const HIT = {
  ticket: (h) => ({ icon: 'ticket', group: 'Tickets', run: () => navigate(href('planner', `issue/${h.id}`)) }),
  resource: (h) => ({ icon: KINDS[h.kind].icon, group: 'Recursos', run: () => navigate(href('resources', [h.kind, h.id])) }),
  doc: (h) => ({ icon: 'docs', group: 'Documentación', run: () => navigate(href('docs', h.id)) }),
  memory: (h) => ({ icon: 'memory', group: 'Memoria', run: () => navigate(href('memory', ['pages', h.id])) }),
};

/** `find(q)` devuelve los resultados de otro sitio (la documentación); sin él, los del proyecto. */
function Palette({ close, commands, find, placeholder }) {
  const [q, setQ] = useState(''), [hits, setHits] = useState([]), [at, setAt] = useState(0), [busy, setBusy] = useState(false);
  const list = useRef();
  const { api } = project.get(), look = find || (api && ((s) => api.w.get(`/search?q=${encodeURIComponent(s)}`).then((r) => r.map((x) => ({ label: x.title, hint: x.hint, ...HIT[x.type](x) })))));
  useEffect(() => {
    if (!look || q.trim().length < 2) { setHits([]); setBusy(false); return undefined; }
    setBusy(true);
    let off = false;
    const t = setTimeout(() => look(q).then((r) => { if (!off) setHits(r); }, () => {}).finally(() => { if (!off) setBusy(false); }), 180);
    return () => { off = true; clearTimeout(t); };
  }, [q]);
  const items = useMemo(() => {
    const here = project.get().id;
    const projects = find ? [] : (hub.get().data?.projects || []).filter((p) => !p.missing && p.kind === 'project' && p.id !== here).map((p) => ({ group: 'Proyectos', icon: 'folder', label: p.name, hint: p.path, run: () => navigate(projectHref(p.id, 'root')) }));
    const fixed = [...commands, ...projects].filter((c) => (q.trim() ? matches(q, c.label, c.group, c.hint, c.words) : c.group !== 'Proyectos' || projects.length < 8));
    return [...fixed.slice(0, q ? 12 : 40), ...hits];
  }, [q, hits]);
  useEffect(() => setAt(0), [q]);
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const run = (it) => { close(); if (it) void attempt(async () => { await it.run(); }); };
  const key = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (items.length) setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length); } else if (e.key === 'Enter') { e.preventDefault(); run(items[at]); }
  };
  let group = null;
  return html`<${Dialog} title="Buscar" bare width=${640} class="palette" onClose=${() => close()}>
    <label class="palette-input"><${Icon} name="search" size=${19} /><input autofocus value=${q} placeholder=${placeholder || (api ? 'Busca tickets, documentos, recursos o acciones…' : 'Busca proyectos o acciones…')} aria-label="Buscar" role="combobox" aria-expanded="true" aria-controls="palette-list" onInput=${(e) => setQ(e.target.value)} onKeyDown=${key} />${busy && html`<span class="spin" />`}<${Kbd}>Esc<//></label>
    <div class="palette-list" id="palette-list" role="listbox" ref=${list}>
      ${items.map((it, i) => {
        const head = it.group !== group && (group = it.group);
        return html`${head && html`<div class="palette-group" key=${`g${head}${i}`}>${head}</div>`}<button key=${i} type="button" role="option" aria-selected=${i === at} class=${cx(i === at && 'on')} onPointerMove=${() => at !== i && setAt(i)} onClick=${() => run(it)}><${Icon} name=${it.icon} size=${17} /><span class="grow"><b>${it.label}</b>${it.hint && html`<small>${it.hint}</small>`}</span>${it.kbd && html`<${Kbd}>${it.kbd}<//>`}</button>`;
      })}
      ${!items.length && !busy && html`<p class="muted pad">Nada coincide con «${q}».</p>`}
    </div>
  <//>`;
}
let shown = false;
export async function openPalette(commands, opts = {}) {
  if (shown) return;
  shown = true;
  await open(Palette, { commands, ...opts });
  shown = false;
}
