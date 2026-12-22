// Buscar, filtrar, ordenar y elegir entre tarjetas y lista: la misma barra en todas las páginas con listas.
import { html, matches, store$, useMemo, useState, cx } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Empty, Menu, Search, Seg } from './ui.js';

const kept = new Map(); // lo que se buscaba en cada lista, para que al volver a la página siga ahí
export const byName = (of = (x) => x.name) => (a, b) => String(of(a) || '').localeCompare(String(of(b) || ''), 'es', { numeric: true, sensitivity: 'base' });
export const byDate = (of) => (a, b) => (Date.parse(of(b)) || Number(of(b)) || 0) - (Date.parse(of(a)) || Number(of(a)) || 0);
const VIEWS = [{ id: 'cards', name: '', icon: 'grid', title: 'En tarjetas' }, { id: 'rows', name: '', icon: 'menu', title: 'En lista' }];
const listOf = (v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);

/**
 * const l = useList('servicios', items, {
 *   text: (it) => [it.name, it.description],                      // en qué se busca
 *   filters: [{ id: 'tipo', name: 'Tipo', of: (it) => it.type, label: (v) => NOMBRES[v], seg: true }],
 *   sorts: [{ id: 'name', name: 'Nombre', cmp: byName() }],       // el primero es el de por defecto
 *   views: true,                                                  // tarjetas o lista
 * });
 * `start` son los filtros de entrada y `q0` lo que ya viene buscado (de un enlace).
 * l.bar es la barra, l.list lo que queda, l.view 'cards' | 'rows' y l.none lo que se enseña si nada coincide.
 * Un filtro con `seg` se ve entero (pocas opciones); los demás son un desplegable. `of` puede devolver varias opciones.
 */
export function useList(key, items, { text = (it) => [it.name], filters = [], sorts = [], views = false, placeholder = 'Buscar…', noun = ['resultado', 'resultados'], extra, view0 = 'cards', start = {}, q0 = '' } = {}) {
  const [s, setS] = useState(() => (!q0 && kept.get(key)) || { q: q0, f: start, sort: store$.get(`neco-list-${key}-sort`), view: store$.get(`neco-list-${key}-view`) });
  const set = (patch) => setS((x) => { const n = { ...x, ...patch }; kept.set(key, n); return n; });
  const sort = sorts.find((x) => x.id === s.sort) || sorts[0], view = s.view || view0;
  const all = items || [];
  const pass = (it, skip) => filters.every((f) => f.id === skip || !s.f[f.id] || listOf(f.of(it)).includes(s.f[f.id]));
  const found = useMemo(() => all.filter((it) => !s.q || matches(s.q, ...text(it).filter(Boolean))), [items, s.q]);
  const list = useMemo(() => { const l = found.filter((it) => pass(it)); return sort?.cmp ? [...l].sort(sort.cmp) : l; }, [found, s.f, sort?.id]);
  const active = Object.values(s.f).filter(Boolean).length;
  const clear = () => set({ q: '', f: {} });
  const pick = (id, v) => set({ f: { ...s.f, [id]: v } });
  // Las opciones de cada filtro salen de lo que hay, con cuántos quedarían al elegirlas.
  const optionsOf = (f) => {
    const n = new Map();
    for (const it of all) for (const v of listOf(f.of(it))) if (!n.has(v)) n.set(v, 0);
    for (const it of found) if (pass(it, f.id)) for (const v of listOf(f.of(it))) n.set(v, n.get(v) + 1);
    const label = (v) => f.label?.(v) ?? String(v);
    const l = [...n].map(([v, c]) => ({ v, c, label: label(v), icon: f.icon?.(v) }));
    return f.order ? l.sort((a, b) => f.order.indexOf(a.v) - f.order.indexOf(b.v)) : l.sort((a, b) => a.label.localeCompare(b.label, 'es'));
  };
  const bar = html`<div class="lbar" role="search">
    <${Search} value=${s.q} onChange=${(q) => set({ q })} placeholder=${placeholder} />
    ${filters.map((f) => {
      const opts = optionsOf(f), cur = s.f[f.id] || '';
      if (opts.length < 2 && !cur) return null;
      if (f.seg) return html`<${Seg} key=${f.id} label=${f.name} value=${cur} onChange=${(v) => pick(f.id, v)} options=${[{ id: '', name: f.all || 'Todo' }, ...opts.map((o) => ({ id: o.v, name: html`${o.label}<small class="n">${o.c}</small>` }))]} />`;
      const on = opts.find((o) => o.v === cur);
      return html`<${Menu} key=${f.id} align="start" icon=${on?.icon || 'filter'} class=${cx('lfilter', cur && 'on')} label=${cur ? on?.label || f.label?.(cur) || cur : f.name} title=${f.name} items=${() => [
        { label: f.all || 'Todo', checked: !cur, run: () => pick(f.id, '') }, '-',
        ...opts.map((o) => ({ label: o.label, icon: o.icon, hint: `${o.c}`, checked: o.v === cur, run: () => pick(f.id, o.v) }))]} />`;
    })}
    ${extra}
    <span class="grow" />
    <small class="muted lcount" aria-live="polite">${list.length === all.length ? `${all.length} ${noun[all.length === 1 ? 0 : 1]}` : `${list.length} de ${all.length}`}</small>
    ${(active > 0 || s.q) && html`<${Btn} size="sm" kind="ghost" icon="x" onClick=${clear}>Limpiar<//>`}
    ${sorts.length > 1 && html`<${Menu} icon="sort" class="lfilter" label=${sort.name} title="Ordenar por" items=${() => [{ title: 'Ordenar por' }, ...sorts.map((x) => ({ label: x.name, checked: x.id === sort.id, run: () => { store$.set(`neco-list-${key}-sort`, x.id); set({ sort: x.id }); } }))]} />`}
    ${views && html`<${Seg} label="Cómo se ve" value=${view} options=${VIEWS} onChange=${(v) => { store$.set(`neco-list-${key}-view`, v); set({ view: v }); }} />`}
  </div>`;
  const none = html`<${Empty} small icon="search" title="Nada coincide" actions=${html`<${Btn} icon="x" onClick=${clear}>Quitar la búsqueda y los filtros<//>`}>${s.q ? html`No hay nada con «${s.q}»${active ? ' y esos filtros' : ''}.` : 'No hay nada con esos filtros.'}<//>`;
  return { list, bar, none, view, q: s.q, filters: s.f, pick, clear, sort: sort?.id, empty: all.length > 0 && !list.length };
}

/** Una fila de lista: icono o logo, título, texto y acciones a la derecha. */
export const Row = ({ mark, icon, title, text, meta, actions, href, onClick, on }) => html`<li class=${cx('lrow', on && 'on')}>
  ${mark || (icon && html`<span class="lrow-ico"><${Icon} name=${icon} size=${17} /></span>`)}
  ${href ? html`<a class="lrow-main" href=${href}><b>${title}</b>${text && html`<small>${text}</small>`}</a>` : onClick ? html`<button type="button" class="lrow-main" onClick=${onClick}><b>${title}</b>${text && html`<small>${text}</small>`}</button>` : html`<div class="lrow-main"><b>${title}</b>${text && html`<small>${text}</small>`}</div>`}
  ${meta && html`<div class="lrow-meta">${meta}</div>`}
  ${actions && html`<div class="lrow-act">${actions}</div>`}
</li>`;
