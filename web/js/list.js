// Buscar, filtrar, ordenar y elegir entre tarjetas y lista: la misma barra en todas las páginas con listas.
import { html, matches, store$, useMemo, useState, cx } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Dialog, Empty, Menu, Search, Seg } from './ui.js';

const kept = new Map(); // lo que se buscaba en cada lista, para que al volver a la página siga ahí
export const byName = (of = (x) => x.name) => (a, b) => String(of(a) || '').localeCompare(String(of(b) || ''), 'es', { numeric: true, sensitivity: 'base' });
export const byDate = (of) => (a, b) => (Date.parse(of(b)) || Number(of(b)) || 0) - (Date.parse(of(a)) || Number(of(a)) || 0);
const VIEWS = [{ id: 'cards', name: '', icon: 'grid', title: 'En tarjetas' }, { id: 'rows', name: '', icon: 'menu', title: 'En lista' }];
const listOf = (v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);

/**
 * La barra en sí: buscar y filtrar a la izquierda; cuántos hay, orden y vista a la derecha. useList la pinta sola; las
 * listas que se piden por partes al servidor (registros) la usan directamente.
 *   filters: [{ id, name, all, seg, value, options: [{ v, label, icon, c }], pick }]
 */
export function ListBar({ q, onSearch, placeholder, filters = [], extra, end, count, onClear, sorts = [], sort, onSort, view, onView }) {
  const by = sorts.find((x) => x.id === sort) || sorts[0], [panel, setPanel] = useState(false);
  const useful = filters.filter((f) => f.options.length > 1 || f.value), on = useful.filter((f) => f.value && f.all !== false).length;
  return html`<div class="lbar" role="search">
    <div class="lbar-main">
      <${Search} value=${q} onChange=${onSearch} placeholder=${placeholder} />
      ${(useful.some((f) => !f.seg) || sorts.length > 1 || view) && html`<button type="button" class=${cx('btn', 'lbar-more', on > 0 && 'on')} aria-haspopup="dialog" aria-label=${on ? `Filtrar y ordenar: ${on} puestos` : 'Filtrar y ordenar'} onClick=${() => setPanel(true)}><${Icon} name="sliders" size=${16} />${on > 0 && html`<b>${on}</b>`}</button>`}
      <div class="lbar-filters">${filters.map((f) => {
        if (f.options.length < 2 && !f.value) return null;
        if (f.seg) return html`<${Seg} key=${f.id} label=${f.name} value=${f.value} onChange=${f.pick} options=${[...(f.all === false ? [] : [{ id: '', name: f.all || 'Todo' }]), ...f.options.map((o) => ({ id: o.v, name: html`${o.label}${o.c != null && html`<small class="n">${o.c}</small>`}` }))]} />`;
        const on = f.options.find((o) => o.v === f.value);
        return html`<${Menu} key=${f.id} align="start" icon=${on?.icon || 'filter'} class=${cx('lfilter', f.value && 'on')} label=${f.value ? on?.label || f.label?.(f.value) || f.value : f.name} title=${f.name} items=${() => [
          { label: f.all || 'Todo', checked: !f.value, run: () => f.pick('') }, '-',
          ...f.options.map((o) => ({ label: o.label, icon: o.icon, hint: o.c == null ? undefined : `${o.c}`, checked: o.v === f.value, run: () => f.pick(o.v) }))]} />`;
      })}
      ${onClear && html`<${Btn} size="sm" kind="ghost" icon="x" onClick=${onClear}>Limpiar<//>`}
      ${extra}</div>
    </div>
    <div class="lbar-end">
      ${count && html`<small class="muted lcount" aria-live="polite">${count}</small>`}
      ${sorts.length > 1 && html`<${Menu} icon="sort" class="lfilter" label=${by.name} title="Ordenar por" items=${() => [{ title: 'Ordenar por' }, ...sorts.map((x) => ({ label: x.name, checked: x.id === by.id, run: () => onSort(x.id) }))]} />`}
      ${view && html`<${Seg} label="Cómo se ve" value=${view} options=${VIEWS} onChange=${onView} />`}
      ${end}
    </div>
    ${panel && html`<${Panel} filters=${useful} sorts=${sorts} by=${by} onSort=${onSort} view=${view} onView=${onView} count=${count} onClear=${onClear} close=${() => setPanel(false)} />`}
  </div>`;
}

/** Con poco ancho, los filtros, el orden y la vista van en un panel: todo a la vez y con sitio para el dedo. */
function Panel({ filters, sorts, by, onSort, view, onView, count, onClear, close }) {
  const Group = ({ name, value, options, pick }) => html`<section class="lpanel"><h3>${name}</h3><div class="chips" role="radiogroup" aria-label=${name}>${options.map((o) => html`<button key=${o.v} type="button" role="radio" aria-checked=${value === o.v} onClick=${() => pick(o.v)}>${o.icon && html`<${Icon} name=${o.icon} size=${14} />`}${o.label}${o.c != null && html`<b>${o.c}</b>`}</button>`)}</div></section>`;
  return html`<${Dialog} title="Filtrar y ordenar" icon="sliders" width=${460} onClose=${close} foot=${html`${onClear && html`<${Btn} icon="x" onClick=${onClear}>Limpiar<//>`}<span class="grow" /><${Btn} kind="primary" onClick=${close}>${count ? html`Ver ${count}` : 'Listo'}<//>`}>
    ${filters.map((f) => html`<${Group} key=${f.id} name=${f.name} value=${f.value || ''} pick=${f.pick} options=${[...(f.all === false ? [] : [{ v: '', label: f.all || 'Todo' }]), ...f.options]} />`)}
    ${sorts.length > 1 && html`<${Group} name="Ordenar por" value=${by.id} pick=${onSort} options=${sorts.map((x) => ({ v: x.id, label: x.name }))} />`}
    ${view && html`<${Group} name="Cómo se ve" value=${view} pick=${onView} options=${[{ v: 'cards', label: 'En tarjetas', icon: 'grid' }, { v: 'rows', label: 'En lista', icon: 'menu' }]} />`}
  <//>`;
}

/**
 * const l = useList('servicios', items, {
 *   text: (it) => [it.name, it.description],                      // en qué se busca
 *   filters: [{ id: 'tipo', name: 'Tipo', of: (it) => it.type, label: (v) => NOMBRES[v], seg: true }],
 *   sorts: [{ id: 'name', name: 'Nombre', cmp: byName() }],       // el primero es el de por defecto
 *   views: true,                                                  // tarjetas o lista
 *   end: (list) => html`…`,                                       // botones al final de la barra
 * });
 * `start` son los filtros de entrada y `q0` lo que ya viene buscado (de un enlace).
 * l.bar es la barra, l.list lo que queda, l.view 'cards' | 'rows' y l.none lo que se enseña si nada coincide.
 * Un filtro con `seg` se ve entero (pocas opciones); los demás son un desplegable. `of` puede devolver varias opciones.
 */
export function useList(key, items, { text = (it) => [it.name], filters = [], sorts = [], views = false, placeholder = 'Buscar…', noun = ['resultado', 'resultados'], extra, end, view0 = 'cards', start = {}, q0 = '' } = {}) {
  const [s, setS] = useState(() => (!q0 && kept.get(key)) || { q: q0, f: start, sort: store$.get(`neco-list-${key}-sort`), view: store$.get(`neco-list-${key}-view`) });
  const set = (patch) => setS((x) => { const n = { ...x, ...patch }; kept.set(key, n); return n; });
  const sort = sorts.find((x) => x.id === s.sort) || sorts[0], view = s.view || view0;
  const all = items || [];
  const pass = (it, skip) => filters.every((f) => f.id === skip || !s.f[f.id] || listOf(f.of(it)).includes(s.f[f.id]));
  const found = useMemo(() => all.filter((it) => !s.q || matches(s.q, ...text(it).filter(Boolean))), [items, s.q]);
  const list = useMemo(() => { const l = found.filter((it) => pass(it)); return sort?.cmp ? [...l].sort(sort.cmp) : l; }, [found, s.f, sort?.id]);
  const active = Object.values(s.f).filter(Boolean).length, touched = filters.some((f) => (s.f[f.id] || '') !== (start[f.id] || ''));
  const clear = () => set({ q: '', f: {} }), back = () => set({ q: '', f: start }); // quitarlo todo, o dejarlo como al entrar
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
  const bar = html`<${ListBar} q=${s.q} onSearch=${(q) => set({ q })} placeholder=${placeholder} extra=${extra} end=${end?.(list)} sorts=${sorts} sort=${sort?.id} onSort=${(id) => { store$.set(`neco-list-${key}-sort`, id); set({ sort: id }); }}
    filters=${filters.map((f) => ({ ...f, value: s.f[f.id] || '', options: optionsOf(f), pick: (v) => pick(f.id, v) }))} onClear=${(touched || s.q) && back}
    count=${list.length === all.length ? `${all.length} ${noun[all.length === 1 ? 0 : 1]}` : `${list.length} de ${all.length}`} view=${views && view} onView=${(v) => { store$.set(`neco-list-${key}-view`, v); set({ view: v }); }} />`;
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
