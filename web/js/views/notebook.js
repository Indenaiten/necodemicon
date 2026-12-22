// Notebook: páginas anidadas en Markdown (notebook/, con su git) con un editor de bloques al estilo de Notion, bases
// de datos con vista de tabla y de tablero, enlaces [[…]] entre páginas, grafo, búsqueda e historial de cada página.
import { html, useEffect, useMemo, useRef, useState, ago, cx, plural, store$ } from '../lib.js';
import { Icon } from '../icons.js';
import { Btn, Dialog, Empty, Loaded, Menu, Spinner, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { href } from '../state.js';
import { navigate, projectHref } from '../router.js';
import { appSearch } from '../own-apps.js';
import { byDate, byName, useList } from '../list.js';
import { BlockEditor } from '../blocks.js';
import { GraphView } from '../graph.js';
import { Markdown } from '../md.js';
import { Tickets } from '../tickets.js';
import { Photo } from '../people.js';
import { RemoteButton } from '../remotes.js';

const TYPE_ICON = { text: 'type', number: 'ol', select: 'down', multi: 'tag', date: 'clock', checkbox: 'check', url: 'link' };
const TYPE_NAME = { text: 'Texto', number: 'Número', select: 'Selección', multi: 'Selección múltiple', date: 'Fecha', checkbox: 'Casilla', url: 'Enlace' };
const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
const COLOR_NAME = { gray: 'Gris', brown: 'Marrón', orange: 'Naranja', yellow: 'Amarillo', green: 'Verde', blue: 'Azul', purple: 'Morado', pink: 'Rosa', red: 'Rojo' };
const EMOJIS = '📄 📘 📗 📕 📙 📓 📝 ✏️ 📌 📎 🗂️ 🗃️ 📁 📊 📈 🗓️ ✅ ☑️ 🎯 🚀 💡 🧠 🔍 🔧 🛠️ ⚙️ 🧪 🧩 🐛 🔥 ⭐ ❤️ 👋 🙌 👥 🤖 💬 📣 🔒 🔑 🌍 🏠 🏗️ 🎨 🖼️ 🎬 🎵 📦 🧾 💰 📚 🗺️ ⚡ 🌱 🧭 ⏱️ 🏁 ❓ ⚠️'.split(' ');
const TEMPLATES = [
  { id: 'meeting', icon: '🗓️', name: 'Notas de reunión', body: `**Fecha:** ${new Date().toLocaleDateString('es')}\n**Asistentes:** \n\n## Temas\n\n- \n\n## Decisiones\n\n- \n\n## Tareas\n\n- [ ] \n` },
  { id: 'adr', icon: '🧭', name: 'Decisión (ADR)', body: '> [!NOTE]\n> Estado: propuesta\n\n## Contexto\n\nQué pasa y por qué hay que decidir.\n\n## Decisión\n\nQué se decide.\n\n## Consecuencias\n\nQué implica y qué se descarta.\n' },
  { id: 'guide', icon: '🛠️', name: 'Guía paso a paso', body: '## Antes de empezar\n\n- \n\n## Pasos\n\n1. \n2. \n3. \n\n## Si algo falla\n\n> [!TIP]\n> \n' },
  { id: 'tasks', icon: '✅', name: 'Tareas (base de datos)', database: true },
];

const pageHref = (id) => href('notebook', `p/${id}`);
/** Las páginas privadas llevan «~/» delante: están solo en este ordenador (ver src/notebook.js). */
const PRIVATE = '~';
const isPrivate = (id) => String(id || '').startsWith(`${PRIVATE}/`);
/** Dónde está una página, para enseñarlo: «Arquitectura/Datos». */
const placeOf = (id) => { const s = isPrivate(id) ? id.slice(2) : String(id); return s.includes('/') ? s.slice(0, s.lastIndexOf('/')) : ''; };
const SHARE = (title) => ({ title: `¿Compartir «${title}» con el equipo?`, text: 'Pasa a notebook/ con sus subpáginas y adjuntos: la verán el equipo y la IA, y quedará en el historial de git. Sus versiones anteriores no se comparten: se borran. No se puede volver a hacer privada.', yes: 'Compartir' });
const Lock = () => html`<span class="private-mark" title="Privada: solo la ves tú, en este ordenador"><${Icon} name="lock" size=${12} /></span>`;
const titleOf = (id) => String(id).slice(String(id).lastIndexOf('/') + 1);
const flat = (nodes, out = []) => { for (const n of nodes) { out.push(n); flat(n.children || [], out); } return out; };
const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Una ruta de imagen del Markdown (relativa a la página) → la del notebook, o null si es externa. */
function resolveSrc(id, src) {
  if (/^(https?:|data:)/i.test(src)) return null;
  const parts = String(id).split('/').slice(0, -1);
  for (const seg of String(src).replace(/^<|>$/g, '').split('/')) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(decodeURIComponent(seg)); }
  return parts.join('/');
}

/* ---------- valores de las bases de datos ---------- */
function Chip({ opt, onRemove }) {
  return html`<span class=${`nb-opt c-${opt?.color || 'gray'}`}>${opt?.name}${onRemove && html`<button type="button" aria-label=${`Quitar ${opt.name}`} onClick=${(e) => { e.stopPropagation(); onRemove(); }}><${Icon} name="x" size=${11} /></button>`}</span>`;
}
function OptionPicker({ prop, value, onChange, onAddOption, close }) {
  const [q, setQ] = useState('');
  const multi = prop.type === 'multi';
  const cur = multi ? value || [] : value ? [value] : [];
  const list = prop.options.filter((o) => !q || fold(o.name).includes(fold(q)));
  const exact = prop.options.some((o) => fold(o.name) === fold(q.trim()));
  const choose = (name) => { if (multi) onChange(cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name]); else { onChange(cur[0] === name ? null : name); close(); } };
  const create = async () => { const name = q.trim(); if (!name) return; await onAddOption(name); setQ(''); if (multi) onChange([...cur, name]); else { onChange(name); close(); } };
  return html`<div class="nb-picker" onClick=${(e) => e.stopPropagation()}>
    ${cur.length > 0 && html`<div class="nb-picker-cur">${cur.map((c) => html`<${Chip} key=${c} opt=${prop.options.find((o) => o.name === c) || { name: c }} onRemove=${() => choose(c)} />`)}</div>`}
    <input value=${q} placeholder=${prop.options.length ? 'Busca o crea una opción' : 'Escribe para crear una opción'} aria-label="Opción" onInput=${(e) => setQ(e.target.value)}
      onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); if (list.length && (exact || !q.trim())) choose((list.find((o) => fold(o.name) === fold(q.trim())) || list[0]).name); else void create(); } else if (e.key === 'Escape') close(); }} />
    <div class="nb-picker-list">
      ${list.map((o) => html`<button key=${o.name} type="button" role="menuitem" class="menu-item" onClick=${() => choose(o.name)}><${Chip} opt=${o} /><span class="grow" />${cur.includes(o.name) && html`<${Icon} name="check" size=${15} />`}</button>`)}
      ${q.trim() && !exact && html`<button type="button" role="menuitem" class="menu-item" onClick=${create}><${Icon} name="plus" size=${15} /><span class="grow">Crear <${Chip} opt=${{ name: q.trim(), color: COLORS[prop.options.length % COLORS.length] }} /></span></button>`}
    </div>
  </div>`;
}

/** El valor de una propiedad, editable. */
function Cell({ prop, value, onChange, onAddOption, compact }) {
  const [v, setV] = useState(value ?? '');
  useEffect(() => setV(value ?? ''), [value]);
  const commit = (x) => { if ((x ?? '') !== (value ?? '')) onChange(x === '' ? null : x); };
  switch (prop.type) {
    case 'checkbox': return html`<input type="checkbox" class="nb-cb" checked=${!!value} aria-label=${prop.name} onChange=${(e) => onChange(e.target.checked)} />`;
    case 'date': return html`<input type="date" class="nb-cell-in" value=${v || ''} aria-label=${prop.name} onChange=${(e) => commit(e.target.value)} />`;
    case 'number': return html`<input type="number" class="nb-cell-in num" value=${v} aria-label=${prop.name} onInput=${(e) => setV(e.target.value)} onBlur=${() => commit(v === '' ? '' : Number(v))} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />`;
    case 'select': case 'multi': {
      const vals = prop.type === 'multi' ? value || [] : value ? [value] : [];
      return html`<${Menu} class="nb-cell-pick" align="start" title=${`Elegir ${prop.name}`} items=${(close) => [{ render: (c) => html`<${OptionPicker} prop=${prop} value=${value} onChange=${onChange} onAddOption=${onAddOption} close=${c || close} />` }]}>
        ${vals.length ? vals.map((x) => html`<${Chip} key=${x} opt=${prop.options.find((o) => o.name === x) || { name: x }} />`) : html`<span class="nb-empty-val">${compact ? '' : 'Vacío'}</span>`}<//>`;
    }
    case 'url': return html`<span class="nb-url"><input type="url" class="nb-cell-in" value=${v} placeholder=${compact ? '' : 'https://…'} aria-label=${prop.name} onInput=${(e) => setV(e.target.value)} onBlur=${() => commit(v.trim())} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />${value && html`<a class="icon-btn sm" href=${value} target="_blank" rel="noopener noreferrer" title="Abrir el enlace"><${Icon} name="external" size=${13} /></a>`}</span>`;
    default: return html`<input class="nb-cell-in" value=${v} placeholder=${compact ? '' : 'Vacío'} aria-label=${prop.name} onInput=${(e) => setV(e.target.value)} onBlur=${() => commit(v)} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />`;
  }
}

/* ---------- bases de datos ---------- */
function useDb(p, page, setPage) {
  const db = page.database;
  const save = async (patch) => { const r = await attempt(() => p.api.put('/notebook/database', { id: page.id, ...patch })); if (r) setPage(r); return r; };
  const setValue = async (row, name, value) => {
    setPage((pg) => ({ ...pg, database: { ...pg.database, rows: pg.database.rows.map((r) => (r.id === row.id ? { ...r, values: { ...r.values, [name]: value } } : r)) } }));
    await attempt(() => p.api.put('/notebook/page', { id: row.id, values: { [name]: value } }));
  };
  const addOption = (prop) => async (name) => save({ properties: db.properties.map((x) => (x.name === prop.name ? { ...x, options: [...x.options, { name, color: COLORS[x.options.length % COLORS.length] }] } : x)) });
  const addRow = async (values = {}) => { const r = await attempt(() => p.api.post('/notebook/pages', { parent: page.id, title: 'Sin título', values })); if (r) { const pg = await p.api.get(`/notebook/page?id=${encodeURIComponent(page.id)}`); setPage(pg); } return r; };
  const removeRow = async (row) => { if (await confirm({ title: `¿Borrar «${row.title}»?`, text: isPrivate(row.id) ? 'Se borran la fila, su página y su historial: es privada y no se podrá recuperar.' : 'Se borra la fila y su página. Queda en el historial del notebook.', yes: 'Borrar', danger: true }) && await attempt(() => p.api.del(`/notebook/page?id=${encodeURIComponent(row.id)}`))) setPage((pg) => ({ ...pg, database: { ...pg.database, rows: pg.database.rows.filter((r) => r.id !== row.id) } })); };
  const renameRow = async (row, title) => { if (!title.trim() || title === row.title) return; const r = await attempt(() => p.api.post('/notebook/rename', { id: row.id, title })); if (r) setPage((pg) => ({ ...pg, database: { ...pg.database, rows: pg.database.rows.map((x) => (x.id === row.id ? { ...x, id: r.id, title: r.title } : x)) } })); };
  const propMenu = (prop, view) => [
    { label: 'Renombrar', icon: 'edit', run: () => form({ title: `Renombrar ${prop.name}`, icon: 'edit', submit: 'Renombrar', fields: [{ name: 'to', label: 'Nombre', value: prop.name, required: true }], onSubmit: async (v) => { const to = v.to.trim(); const r = await p.api.put('/notebook/database', { id: page.id, properties: db.properties.map((x) => (x.name === prop.name ? { ...x, name: to } : x)), rename: { from: prop.name, to } }); setPage(r); } }) },
    { title: 'Tipo' }, ...Object.entries(TYPE_NAME).map(([t, name]) => ({ label: name, icon: TYPE_ICON[t], checked: prop.type === t, run: () => save({ properties: db.properties.map((x) => (x.name === prop.name ? { ...x, type: t, options: x.options || [] } : x)) }) })),
    '-',
    { label: 'Ordenar de menor a mayor', icon: 'up', run: () => save({ views: db.views.map((x) => (x.id === view.id ? { ...x, sort: { prop: prop.name, dir: 'asc' } } : x)) }) },
    { label: 'Ordenar de mayor a menor', icon: 'down', run: () => save({ views: db.views.map((x) => (x.id === view.id ? { ...x, sort: { prop: prop.name, dir: 'desc' } } : x)) }) },
    { label: 'Ocultar en esta vista', icon: 'eyeOff', run: () => save({ views: db.views.map((x) => (x.id === view.id ? { ...x, hidden: [...(x.hidden || []), prop.name] } : x)) }) },
    '-',
    { label: 'Borrar la columna', icon: 'trash', danger: true, run: async () => { if (await confirm({ title: `¿Borrar la columna ${prop.name}?`, text: 'Se quita su valor de todas las filas.', yes: 'Borrar', danger: true })) await save({ properties: db.properties.filter((x) => x.name !== prop.name) }); } },
  ];
  const addProp = () => form({ title: 'Nueva columna', icon: 'plus', submit: 'Añadir', fields: [{ name: 'name', label: 'Nombre', required: true, placeholder: 'Prioridad' }, { name: 'type', label: 'Tipo', type: 'select', value: 'select', options: Object.entries(TYPE_NAME).map(([value, label]) => ({ value, label })) }], onSubmit: async (v) => { const r = await p.api.put('/notebook/database', { id: page.id, properties: [...db.properties, { name: v.name.trim(), type: v.type, options: [] }] }); setPage(r); } });
  return { db, save, setValue, addOption, addRow, removeRow, renameRow, propMenu, addProp };
}

function sortRows(rows, view, props) {
  const s = view.sort;
  if (!s) return rows;
  const prop = props.find((x) => x.name === s.prop);
  const key = (r) => { const v = s.prop === 'title' ? r.title : r.values[s.prop]; if (v == null || v === '') return null; if (prop?.type === 'number') return Number(v); if (prop?.type === 'select') return prop.options.findIndex((o) => o.name === v); if (Array.isArray(v)) return v.join(','); return String(v).toLowerCase(); };
  return [...rows].sort((a, b) => { const x = key(a), y = key(b); if (x === y) return 0; if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : 1) * (s.dir === 'desc' ? -1 : 1); });
}

function TableView({ d, view, rows }) {
  const props = d.db.properties.filter((x) => !(view.hidden || []).includes(x.name));
  return html`<div class="nb-table-wrap"><table class="nb-table">
    <thead><tr>
      <th class="nb-th-title"><span><${Icon} name="type" size=${13} />Nombre</span></th>
      ${props.map((x) => html`<th key=${x.name}><${Menu} class="nb-th" align="start" title=${`Opciones de ${x.name}`} items=${() => d.propMenu(x, view)}><${Icon} name=${TYPE_ICON[x.type]} size=${13} /><span>${x.name}</span>${view.sort?.prop === x.name && html`<${Icon} name=${view.sort.dir === 'desc' ? 'down' : 'up'} size=${12} />`}<//></th>`)}
      <th class="nb-th-add"><button type="button" class="icon-btn sm" title="Añadir una columna" aria-label="Añadir una columna" onClick=${d.addProp}><${Icon} name="plus" size=${15} /></button></th>
    </tr></thead>
    <tbody>${rows.map((r) => html`<tr key=${r.id}>
      <td class="nb-td-title"><div class="nb-td-in"><span class="nb-row-ico">${r.icon || html`<${Icon} name="file" size=${14} />`}</span><${RowTitle} row=${r} d=${d} />
        <a class="nb-open" href=${pageHref(r.id)} title="Abrir la página"><${Icon} name="arrowUpRight" size=${13} /><span>Abrir</span></a>
        <${Menu} size="sm" kind="ghost" class="nb-row-menu" title=${`Más opciones de ${r.title}`} items=${() => [{ label: 'Abrir', icon: 'arrowUpRight', run: () => navigate(pageHref(r.id)) }, '-', { label: 'Borrar', icon: 'trash', danger: true, run: () => d.removeRow(r) }]} /></div></td>
      ${props.map((x) => html`<td key=${x.name} class=${`t-${x.type}`}><${Cell} prop=${x} value=${r.values[x.name]} compact onChange=${(v) => d.setValue(r, x.name, v)} onAddOption=${d.addOption(x)} /></td>`)}
      <td />
    </tr>`)}</tbody>
  </table>
  <button type="button" class="nb-add-row" onClick=${() => d.addRow()}><${Icon} name="plus" size=${14} />Nueva fila</button></div>`;
}
function RowTitle({ row, d }) {
  const [v, setV] = useState(row.title);
  useEffect(() => setV(row.title), [row.title]);
  return html`<input class="nb-cell-in nb-row-title" value=${v} aria-label="Nombre" onInput=${(e) => setV(e.target.value)} onBlur=${() => d.renameRow(row, v)} onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { setV(row.title); e.target.blur(); } }} />`;
}

function BoardView({ d, view, rows }) {
  const [over, setOver] = useState(null);
  const group = d.db.properties.find((x) => x.name === view.groupBy && x.type === 'select') || d.db.properties.find((x) => x.type === 'select');
  if (!group) return html`<${Empty} small icon="board" title="Falta una columna de selección" actions=${html`<${Btn} icon="plus" onClick=${d.addProp}>Añadir una columna<//>`}>El tablero agrupa las filas por una columna de tipo «Selección» (por ejemplo, Estado).<//>`;
  const cols = [...group.options.map((o) => ({ key: o.name, opt: o })), { key: '', opt: null }];
  const shown = d.db.properties.filter((x) => x.name !== group.name && !(view.hidden || []).includes(x.name));
  return html`<div class="nb-board">${cols.map(({ key, opt }) => {
    const list = rows.filter((r) => (r.values[group.name] || '') === key);
    if (!opt && !list.length) return null;
    return html`<section key=${key} class=${cx('nb-col', over === key && 'over')} onDragOver=${(e) => { e.preventDefault(); setOver(key); }} onDragLeave=${(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
        onDrop=${(e) => { e.preventDefault(); setOver(null); const r = rows.find((x) => x.id === e.dataTransfer.getData('text/x-nb-row')); if (r && (r.values[group.name] || '') !== key) void d.setValue(r, group.name, key || null); }}>
      <header>${opt ? html`<${Chip} opt=${opt} />` : html`<span class="nb-opt c-gray">Sin ${group.name.toLowerCase()}</span>`}<span class="count">${list.length}</span></header>
      ${list.map((r) => html`<a key=${r.id} class="nb-card" href=${pageHref(r.id)} draggable="true" onDragStart=${(e) => { e.dataTransfer.setData('text/x-nb-row', r.id); e.dataTransfer.effectAllowed = 'move'; }}>
        <b>${r.icon && html`<span class="nb-row-ico">${r.icon}</span>`}${r.title}</b>
        ${shown.filter((x) => r.values[x.name] != null && r.values[x.name] !== '' && !(Array.isArray(r.values[x.name]) && !r.values[x.name].length)).slice(0, 4).map((x) => html`<div key=${x.name} class="nb-card-prop">${x.type === 'select' || x.type === 'multi' ? [].concat(r.values[x.name]).map((n) => html`<${Chip} key=${n} opt=${x.options.find((o) => o.name === n) || { name: n }} />`) : x.type === 'checkbox' ? html`<span class="muted"><${Icon} name="check" size=${12} /> ${x.name}</span>` : html`<small class="muted">${x.type === 'date' ? new Date(`${r.values[x.name]}T00:00`).toLocaleDateString('es', { day: 'numeric', month: 'short' }) : String(r.values[x.name])}</small>`}</div>`)}
      </a>`)}
      <button type="button" class="nb-add-row" onClick=${() => d.addRow(key ? { [group.name]: key } : {})}><${Icon} name="plus" size=${14} />Nueva</button>
    </section>`;
  })}</div>`;
}

function DatabaseView({ p, page, setPage }) {
  const d = useDb(p, page, setPage);
  const key = `neco-nb-view-${p.id}-${page.id}`;
  const [viewId, setViewId] = useState(() => store$.get(key));
  const [q, setQ] = useState('');
  const view = d.db.views.find((v) => v.id === viewId) || d.db.views[0];
  useEffect(() => store$.set(key, view.id), [view.id]);
  const rows = useMemo(() => sortRows(d.db.rows.filter((r) => !q || fold(`${r.title} ${Object.values(r.values).flat().join(' ')}`).includes(fold(q))), view, d.db.properties), [d.db.rows, q, view]);
  const viewMenu = (v) => [
    { label: 'Renombrar la vista', icon: 'edit', run: () => form({ title: 'Renombrar la vista', icon: 'edit', submit: 'Renombrar', fields: [{ name: 'name', label: 'Nombre', value: v.name, required: true }], onSubmit: async (x) => { const r = await p.api.put('/notebook/database', { id: page.id, views: d.db.views.map((y) => (y.id === v.id ? { ...y, name: x.name } : y)) }); setPage(r); } }) },
    ...(v.type === 'board' ? [{ title: 'Agrupar por' }, ...d.db.properties.filter((x) => x.type === 'select').map((x) => ({ label: x.name, checked: (v.groupBy || d.db.properties.find((y) => y.type === 'select')?.name) === x.name, run: () => d.save({ views: d.db.views.map((y) => (y.id === v.id ? { ...y, groupBy: x.name } : y)) }) }))] : []),
    ...(v.sort ? [{ label: 'Quitar el orden', icon: 'x', run: () => d.save({ views: d.db.views.map((y) => (y.id === v.id ? { ...y, sort: undefined } : y)) }) }] : []),
    ...((v.hidden || []).length ? [{ title: 'Columnas ocultas' }, ...v.hidden.map((h) => ({ label: `Mostrar ${h}`, icon: 'eye', run: () => d.save({ views: d.db.views.map((y) => (y.id === v.id ? { ...y, hidden: y.hidden.filter((z) => z !== h) } : y)) }) }))] : []),
    ...(d.db.views.length > 1 ? ['-', { label: 'Borrar la vista', icon: 'trash', danger: true, run: () => d.save({ views: d.db.views.filter((y) => y.id !== v.id) }) }] : []),
  ];
  const addView = (type) => { const id = `${type}-${Date.now().toString(36)}`; void d.save({ views: [...d.db.views, { id, name: type === 'board' ? 'Tablero' : 'Tabla', type, groupBy: type === 'board' ? d.db.properties.find((x) => x.type === 'select')?.name : undefined }] }).then((r) => r && setViewId(id)); };
  return html`<div class="nb-db">
    <div class="nb-db-bar">
      <div class="nb-views" role="tablist">${d.db.views.map((v) => html`<span key=${v.id} class=${cx('nb-view', v.id === view.id && 'on')}>
        <button type="button" role="tab" aria-selected=${v.id === view.id} onClick=${() => setViewId(v.id)}><${Icon} name=${v.type === 'board' ? 'board' : 'grid'} size=${14} />${v.name}</button>
        ${v.id === view.id && html`<${Menu} size="sm" kind="ghost" title=${`Opciones de la vista ${v.name}`} items=${() => viewMenu(v)} />`}</span>`)}
        <${Menu} size="sm" kind="ghost" icon="plus" title="Añadir una vista" items=${[{ label: 'Tabla', icon: 'grid', run: () => addView('table') }, { label: 'Tablero', icon: 'board', run: () => addView('board') }]} /></div>
      <span class="grow" />
      <label class="search nb-db-search"><${Icon} name="search" size=${14} /><input type="search" value=${q} placeholder="Buscar en la tabla" aria-label="Buscar en la base de datos" onInput=${(e) => setQ(e.target.value)} /></label>
      <${Btn} kind="primary" size="sm" icon="plus" onClick=${() => d.addRow()}>Nueva<//>
    </div>
    ${view.type === 'board' ? html`<${BoardView} d=${d} view=${view} rows=${rows} />` : html`<${TableView} d=${d} view=${view} rows=${rows} />`}
    ${d.db.rows.length === 0 && html`<p class="muted nb-db-hint">Cada fila es una página: ábrela para escribir dentro. Las columnas son sus propiedades.</p>`}
  </div>`;
}

/* ---------- una página ---------- */
function IconPicker({ value, onPick, close }) {
  const [custom, setCustom] = useState('');
  return html`<div class="nb-emoji">
    <div class="nb-emoji-grid">${EMOJIS.map((e) => html`<button key=${e} type="button" role="menuitem" class=${cx(value === e && 'on')} onClick=${() => { onPick(e); close(); }}>${e}</button>`)}</div>
    <form class="nb-emoji-own" onSubmit=${(e) => { e.preventDefault(); if (custom.trim()) { onPick(custom.trim()); close(); } }}><input value=${custom} maxlength="8" placeholder="Pega otro emoji" aria-label="Otro emoji" onInput=${(e) => setCustom(e.target.value)} /><${Btn} size="sm">Usar<//></form>
    ${value && html`<button type="button" class="menu-item danger" onClick=${() => { onPick(null); close(); }}><${Icon} name="x" size=${15} /><span class="grow">Quitar el icono</span></button>`}
  </div>`;
}

function History({ close, p, id, onRestored }) {
  const st = useLoad(() => p.api.get(`/notebook/history?id=${encodeURIComponent(id)}`), [id]);
  const [sel, setSel] = useState(null), [body, setBody] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (st.data?.length && !sel) setSel(st.data[0].hash); }, [st.data]);
  useEffect(() => { if (!sel) return; setBody(null); void p.api.get(`/notebook/version?id=${encodeURIComponent(id)}&hash=${sel}`).then((r) => setBody(r.body), () => setBody('')); }, [sel]);
  const restore = async () => { setBusy(true); const r = await attempt(() => p.api.post('/notebook/restore', { id, hash: sel }), 'Página restaurada'); setBusy(false); if (r) { onRestored(r); close(); } };
  return html`<${Dialog} icon="history" title=${`Historial de ${titleOf(id)}`} width=${980} onClose=${close} class="nb-history"
      foot=${html`<small class="muted">${isPrivate(id) ? 'Este historial está solo en este ordenador: no se sube ni lo lee la IA.' : 'Volver a una versión crea un cambio nuevo: lo de después sigue aquí.'}</small><span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cerrar<//><${Btn} kind="primary" icon="undo" busy=${busy} disabled=${!sel || sel === st.data?.[0]?.hash} onClick=${restore}>Volver a esta versión<//>`}>
    <${Loaded} from=${st} rows=${4}>${(list) => (list.length ? html`<div class="nb-hist">
      <ul class="nb-hist-list">${list.map((v, i) => html`<li key=${v.hash}><button type="button" class=${cx(sel === v.hash && 'on')} onClick=${() => setSel(v.hash)}><b>${i === 0 ? 'Ahora' : ago(v.date)}</b><small>${new Date(v.date).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}</small>${v.author && html`<small class="nb-hist-who"><${Photo} name=${v.author} email=${v.email} size=${18} />${v.author}</small>`}<small class="muted">${v.subject}</small></button></li>`)}</ul>
      <div class="nb-hist-view">${body == null ? html`<${Spinner} />` : body.trim() ? html`<${Markdown} text=${body} />` : html`<p class="muted">Página vacía en esta versión.</p>`}</div>
    </div>` : html`<${Empty} small icon="history" title="Aún sin historial">Cada versión se guarda unos segundos después de escribir.<//>`)}<//>
  <//>`;
}

function PageView({ p, id, nb }) {
  const st = useLoad(() => p.api.get(`/notebook/page?id=${encodeURIComponent(id)}`), [id]);
  return html`<${Loaded} from=${st} rows=${5} height=${40}>${(page) => html`<${Page} key=${page.id} p=${p} page=${page} setPage=${st.set} nb=${nb} reload=${st.reload} />`}<//>`;
}

function Page({ p, page, setPage, nb, reload }) {
  const [title, setTitle] = useState(page.title), [status, setStatus] = useState('saved');
  const pendingBody = useRef(null), timer = useRef(null), base = useRef(page.updated), titleRef = useRef();
  useEffect(() => { setTitle(page.title); }, [page.title]);
  const saveNow = async () => {
    clearTimeout(timer.current);
    const body = pendingBody.current;
    if (body == null) return;
    pendingBody.current = null;
    setStatus('saving');
    try {
      const r = await p.api.put('/notebook/page', { id: page.id, body, base: base.current });
      base.current = r.updated; setStatus('saved');
      setPage((pg) => ({ ...pg, updated: r.updated, backlinks: r.backlinks, children: r.children }));
    } catch (e) {
      pendingBody.current = pendingBody.current ?? body;
      setStatus(/ha cambiado/.test(e.message) ? 'conflict' : 'error');
    }
  };
  const onChange = (md) => { pendingBody.current = md; setStatus('dirty'); clearTimeout(timer.current); timer.current = setTimeout(saveNow, 700); };
  // Al salir de la página (o cerrar la pestaña) se guarda lo pendiente.
  useEffect(() => {
    const flushOut = () => { if (pendingBody.current == null) return; void fetch(p.api.url('/notebook/page'), { method: 'PUT', keepalive: true, headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: JSON.stringify({ id: page.id, body: pendingBody.current, base: base.current }) }); pendingBody.current = null; };
    addEventListener('pagehide', flushOut);
    return () => { removeEventListener('pagehide', flushOut); clearTimeout(timer.current); flushOut(); };
  }, [page.id]);
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void saveNow(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  useEffect(() => { const t = titleRef.current; if (t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; } }, [title]);

  const rename = async () => {
    const t = title.trim();
    if (!t) { setTitle(page.title); return; }
    if (t === page.title) return;
    await saveNow();
    const r = await attempt(() => p.api.post('/notebook/rename', { id: page.id, title: t }));
    if (r) { await nb.reload(); navigate(pageHref(r.id), { replace: true }); } else setTitle(page.title);
  };
  const setIcon = async (icon) => { const r = await attempt(() => p.api.put('/notebook/page', { id: page.id, icon: icon || '' })); if (r) { base.current = r.updated; setPage((pg) => ({ ...pg, icon: r.icon, updated: r.updated })); void nb.reload(); } };
  const setValue = async (name, value) => { setPage((pg) => ({ ...pg, row: { ...pg.row, values: { ...pg.row.values, [name]: value } } })); const r = await attempt(() => p.api.put('/notebook/page', { id: page.id, values: { [name]: value } })); if (r) base.current = r.updated; };
  const addRowOption = (prop) => async (name) => { const dbp = await p.api.get(`/notebook/page?id=${encodeURIComponent(page.row.database)}`); const r = await attempt(() => p.api.put('/notebook/database', { id: page.row.database, properties: dbp.database.properties.map((x) => (x.name === prop.name ? { ...x, options: [...x.options, { name, color: COLORS[x.options.length % COLORS.length] }] } : x)) })); if (r) setPage((pg) => ({ ...pg, row: { ...pg.row, properties: r.database.properties } })); };
  const upload = async (file) => {
    const res = await fetch(p.api.url(`/notebook/upload?name=${encodeURIComponent(file.name || 'imagen.png')}&page=${encodeURIComponent(page.id)}`), { method: 'PUT', headers: { 'x-neco': '1', 'content-type': file.type || 'application/octet-stream' }, body: file });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { toast(j.error || 'No se pudo subir', 'error'); throw new Error(j.error); }
    return `${'../'.repeat(page.id.split('/').length - (page.private ? 2 : 1))}${j.path}`;
  };
  const imageUrl = (src) => { const r = resolveSrc(page.id, src); return r === null ? src : p.api.url(`/notebook/file?path=${encodeURIComponent(r)}`); };
  const createSub = async (t, opts = {}) => { const r = await attempt(() => p.api.post('/notebook/pages', { parent: page.id, title: t || (opts.database ? 'Base de datos' : 'Sin título'), database: opts.database || undefined })); if (r) { void nb.reload(); return { id: r.id, title: r.title }; } return null; };
  const applyTemplate = async (t) => {
    if (t.database) { const r = await attempt(() => p.api.post('/notebook/make-database', { id: page.id })); if (r) { if (!page.icon) await setIcon(t.icon); setPage(r); void nb.reload(); } return; }
    if (!page.icon) await setIcon(t.icon);
    onChange(t.body); setPage((pg) => ({ ...pg, body: t.body })); void saveNow();
  };
  const menu = () => [
    { label: 'Copiar el enlace [[…]]', icon: 'link', hint: 'Para pegarlo en otra página', run: async () => { await navigator.clipboard?.writeText(`[[${page.title}]]`); toast('Enlace copiado'); } },
    ...(page.private ? [{ label: 'Compartir con el equipo', icon: 'users', run: () => share(p, page, nb) }] : []),
    { label: 'Historial', icon: 'history', run: () => open(History, { p, id: page.id, onRestored: (r) => { base.current = r.updated; setPage(r); } }) },
    { label: 'Duplicar', icon: 'copy', run: async () => { const r = await attempt(() => p.api.post('/notebook/duplicate', { id: page.id })); if (r) { await nb.reload(); navigate(pageHref(r.id)); } } },
    { label: 'Mover a…', icon: 'folder', run: () => moveDialog(p, page.id, nb) },
    ...(!page.database && !page.row ? [{ label: 'Convertir en base de datos', icon: 'grid', hint: 'Sus subpáginas pasan a ser filas', run: async () => { const r = await attempt(() => p.api.post('/notebook/make-database', { id: page.id })); if (r) { setPage(r); void nb.reload(); } } }] : []),
    '-', { label: 'Borrar la página', icon: 'trash', danger: true, run: () => deletePage(p, page, nb) },
  ].filter(Boolean);
  const linked = new Set([...String(page.body).matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim().toLowerCase()));
  const loose = page.children.filter((c) => !linked.has(c.title.toLowerCase()) && !linked.has(c.id.toLowerCase()));
  const statusText = { saved: `Guardado · ${ago(page.updated)}`, dirty: 'Sin guardar…', saving: 'Guardando…', error: 'No se ha podido guardar: se reintentará', conflict: 'Ha cambiado fuera de aquí' }[status];
  const blank = !String(page.body).trim() && !page.database && !page.row && !page.children.length;

  return html`<article class=${cx('nb-page', page.database && 'is-db')}>
    <header class="nb-head">
      <nav class="nb-crumbs" aria-label="Ruta"><a href=${href('notebook')} title="Todas las páginas"><${Icon} name="home" size=${14} /></a><${Icon} name="right" size=${12} />${page.crumbs.map((c) => html`<a key=${c.id} href=${pageHref(c.id)}>${c.icon && html`<span>${c.icon}</span>`}${c.title}</a><${Icon} name="right" size=${12} />`)}<span aria-current="page">${page.icon && html`<span>${page.icon}</span>`}${page.title}</span>${page.private && html`<span class="private-pill" title="Se guarda solo en este ordenador, con su historial: no va a git y no la ven ni el equipo ni la IA"><${Icon} name="lock" size=${12} />Privada</span>`}</nav>
      <span class="grow" />
      <span class=${cx('nb-status', `s-${status}`)} role="status">${status === 'saving' && html`<${Spinner} />`}${statusText}</span>
      ${status === 'conflict' && html`<${Btn} size="sm" icon="refresh" onClick=${() => { pendingBody.current = null; reload(); }}>Cargar la de fuera<//><${Btn} size="sm" kind="danger" onClick=${() => { base.current = null; setStatus('dirty'); void saveNow(); }}>Guardar la mía<//>`}
      ${!page.private && html`<${Tickets} p=${p} refId=${`note:${page.id}`} about=${page.title} />`}
      <button type="button" class="icon-btn" title="Historial de la página" aria-label="Historial de la página" onClick=${() => open(History, { p, id: page.id, onRestored: (r) => { base.current = r.updated; setPage(r); } })}><${Icon} name="history" size=${17} /></button>
      <${Menu} title="Más opciones de la página" items=${menu} />
    </header>
    <div class="nb-doc">
      <div class="nb-title-row">
        <${Menu} class=${cx('nb-icon', !page.icon && 'none')} align="start" title=${page.icon ? 'Cambiar el icono' : 'Añadir un icono'} items=${() => [{ render: (close) => html`<${IconPicker} value=${page.icon} onPick=${setIcon} close=${close} />` }]}>${page.icon || html`<${Icon} name="plus" size=${16} /><span>Icono</span>`}<//>
        <textarea ref=${titleRef} class="nb-title" rows="1" value=${title} placeholder="Sin título" aria-label="Título de la página" spellcheck="true"
          onInput=${(e) => setTitle(e.target.value.replace(/\n/g, ''))} onBlur=${rename}
          onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); setTimeout(() => document.querySelector('.blocks .blk-text')?.focus(), 50); } if (e.key === 'Escape') { setTitle(page.title); e.target.blur(); } }} />
      </div>
      ${page.row && html`<dl class="nb-props">${page.row.properties.map((x) => html`<div key=${x.name} class="nb-prop"><dt><${Icon} name=${TYPE_ICON[x.type]} size=${14} />${x.name}</dt><dd><${Cell} prop=${x} value=${page.row.values[x.name]} onChange=${(v) => setValue(x.name, v)} onAddOption=${addRowOption(x)} /></dd></div>`)}
        <a class="nb-prop-db" href=${pageHref(page.row.database)}><${Icon} name="grid" size=${13} />En ${titleOf(page.row.database)}</a></dl>`}
      ${page.database ? html`<${DatabaseView} p=${p} page=${page} setPage=${setPage} />` : html`
        <${BlockEditor} value=${page.body} onChange=${onChange} pages=${nb.pages} onOpenRef=${(t) => nb.openRef(t, page.id)} onCreatePage=${createSub} onUpload=${upload} imageUrl=${imageUrl} />
        ${blank && html`<div class="nb-start"><small class="muted">Empezar con</small><div>${TEMPLATES.map((t) => html`<button key=${t.id} type="button" class="nb-tpl" onClick=${() => applyTemplate(t)}><span>${t.icon}</span>${t.name}</button>`)}</div></div>`}`}
      ${loose.length > 0 && !page.database && html`<section class="nb-sub"><h4>Subpáginas</h4>${loose.map((c) => html`<a key=${c.id} class="blk-page" href=${pageHref(c.id)}><span class="blk-page-ico">${c.icon || html`<${Icon} name="file" size=${17} />`}</span><span class="grow">${c.title}</span></a>`)}</section>`}
      ${page.backlinks.length > 0 && html`<section class="nb-back"><h4><${Icon} name="link" size=${14} />Enlazada desde ${plural(page.backlinks.length, 'página')}</h4><div>${page.backlinks.map((b) => html`<a key=${b.id} href=${pageHref(b.id)}>${b.title}</a>`)}</div></section>`}
    </div>
  </article>`;
}

function moveDialog(p, id, nb) {
  // Las del equipo no pueden pasar a privadas: seguirían en el historial de git.
  const mine = isPrivate(id), indent = (x) => '  '.repeat(x.id.split('/').length - (isPrivate(x.id) ? 2 : 1));
  const options = [mine ? { value: PRIVATE, label: '(Entre tus páginas privadas)' } : { value: '', label: '(Raíz del notebook)' }, ...nb.pages.filter((x) => x.id !== id && !x.id.startsWith(`${id}/`) && !x.db && isPrivate(x.id) === mine).map((x) => ({ value: x.id, label: `${indent(x)}${x.icon ? `${x.icon} ` : ''}${x.title}` }))];
  return form({ title: `Mover «${titleOf(id)}»`, icon: 'folder', submit: 'Mover', fields: [{ name: 'parent', label: 'Dentro de', type: 'select', value: id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '', options }], onSubmit: async (v) => { const r = await p.api.post('/notebook/move', { id, parent: v.parent }); await nb.reload(); navigate(pageHref(r.id), { replace: true }); } });
}
async function share(p, page, nb) {
  if (!(await confirm(SHARE(page.title)))) return;
  const r = await attempt(() => p.api.post('/notebook/move', { id: page.id, parent: '' }), 'Compartida con el equipo');
  if (r) { await nb.reload(); navigate(pageHref(r.id), { replace: true }); }
}
async function deletePage(p, page, nb) {
  const subs = nb.pages.filter((x) => x.id.startsWith(`${page.id}/`)).length;
  if (!(await confirm({ title: `¿Borrar «${page.title}»?`, text: `${subs ? `También sus ${plural(subs, 'subpágina')}. ` : ''}${isPrivate(page.id) ? 'Es privada: se borra también su historial y no se podrá recuperar.' : 'Queda en el historial de git del notebook, por si hay que recuperarla.'}`, yes: 'Borrar', danger: true }))) return;
  if (await attempt(() => p.api.del(`/notebook/page?id=${encodeURIComponent(page.id)}`), 'Página borrada')) { await nb.reload(); const parent = placeOf(page.id) ? page.id.slice(0, page.id.lastIndexOf('/')) : null; navigate(parent ? pageHref(parent) : href('notebook'), { replace: true }); }
}

/* ---------- el árbol ---------- */
function TreeNode({ n, depth, cur, openSet, toggle, nb, p, dragId }) {
  const [over, setOver] = useState(false), mine = isPrivate(n.id);
  const isOpen = openSet.has(n.id), has = n.children.length > 0;
  const on = cur === n.id;
  const add = async () => { const r = await attempt(() => p.api.post('/notebook/pages', { parent: n.id, title: 'Sin título' })); if (r) { toggle(n.id, true); await nb.reload(); navigate(pageHref(r.id)); setTimeout(() => document.querySelector('.nb-title')?.select(), 300); } };
  return html`<li class=${cx('nb-node', on && 'on', over && 'over')} role="treeitem" aria-expanded=${has ? isOpen : undefined} aria-selected=${on}>
    <div class="nb-node-row" style=${`--d:${depth}`} draggable="true"
      onDragStart=${(e) => { dragId.current = n.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', n.title); }} onDragEnd=${() => { dragId.current = null; }}
      onDragOver=${(e) => { if (dragId.current && isPrivate(dragId.current) === mine && dragId.current !== n.id && !n.id.startsWith(`${dragId.current}/`) && !n.db) { e.preventDefault(); setOver(true); } }} onDragLeave=${() => setOver(false)}
      onDrop=${async (e) => { e.preventDefault(); setOver(false); const from = dragId.current; dragId.current = null; if (!from || from === n.id) return; const r = await attempt(() => p.api.post('/notebook/move', { id: from, parent: n.id }), `Movida a «${n.title}»`); if (r) { toggle(n.id, true); await nb.reload(); if (cur === from || cur?.startsWith(`${from}/`)) navigate(pageHref(r.id), { replace: true }); } }}>
      <button type="button" class=${cx('nb-chev', !has && 'leaf')} tabindex="-1" aria-label=${isOpen ? 'Plegar' : 'Desplegar'} onClick=${() => has && toggle(n.id)}>${has ? html`<${Icon} name=${isOpen ? 'down' : 'right'} size=${13} />` : html`<span class="nb-dot" />`}</button>
      <a href=${pageHref(n.id)} class="nb-node-link" aria-current=${on ? 'page' : undefined}><span class="nb-node-ico">${n.icon || html`<${Icon} name=${n.db ? 'grid' : 'file'} size=${15} />`}</span><span class="grow">${n.title}</span>${n.db && n.rows > 0 && html`<small class="muted">${n.rows}</small>`}</a>
      <span class="nb-node-act">
        <${Menu} size="sm" kind="ghost" title=${`Opciones de ${n.title}`} items=${() => [
          { label: 'Añadir una subpágina', icon: 'plus', run: add },
          { label: 'Renombrar', icon: 'edit', run: () => form({ title: `Renombrar «${n.title}»`, icon: 'edit', submit: 'Renombrar', fields: [{ name: 'title', label: 'Título', value: n.title, required: true }], onSubmit: async (v) => { const r = await p.api.post('/notebook/rename', { id: n.id, title: v.title }); await nb.reload(); if (cur === n.id || cur?.startsWith(`${n.id}/`)) navigate(pageHref(r.id + (cur.slice(n.id.length) || '')), { replace: true }); } }) },
          { label: 'Duplicar', icon: 'copy', run: async () => { const r = await attempt(() => p.api.post('/notebook/duplicate', { id: n.id })); if (r) { await nb.reload(); navigate(pageHref(r.id)); } } },
          { label: 'Mover a…', icon: 'folder', run: () => moveDialog(p, n.id, nb) },
          ...(mine ? [{ label: 'Compartir con el equipo', icon: 'users', run: () => share(p, n, nb) }] : []),
          '-', { label: 'Borrar', icon: 'trash', danger: true, run: () => deletePage(p, { id: n.id, title: n.title }, nb) },
        ]} />
        ${!n.db && html`<button type="button" class="icon-btn sm" title="Añadir una subpágina" aria-label=${`Añadir una subpágina a ${n.title}`} onClick=${add}><${Icon} name="plus" size=${14} /></button>`}
      </span>
    </div>
    ${has && isOpen && html`<ul role="group">${n.children.map((c) => html`<${TreeNode} key=${c.id} n=${c} depth=${depth + 1} cur=${cur} openSet=${openSet} toggle=${toggle} nb=${nb} p=${p} dragId=${dragId} />`)}</ul>`}
  </li>`;
}

function Sidebar({ p, tree, cur, nb, section, show, setShow }) {
  const key = `neco-nb-open-${p.id}`;
  const [openSet, setOpen] = useState(() => new Set(JSON.parse(store$.get(key) || '[]')));
  const [q, setQ] = useState('');
  const dragId = useRef(null);
  // Se despliega la rama de la página abierta.
  useEffect(() => { if (!cur) return; const parts = cur.split('/'); const need = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/')).filter((x) => !openSet.has(x)); if (need.length) setOpen((s) => new Set([...s, ...need])); }, [cur]);
  useEffect(() => store$.set(key, JSON.stringify([...openSet])), [openSet]);
  const toggle = (id, force) => setOpen((s) => { const n = new Set(s); if (force === true || (force === undefined && !n.has(id))) n.add(id); else n.delete(id); return n; });
  const add = (extra) => nb.create(extra).then(() => setShow(false));
  const input = useRef();
  useEffect(() => { appSearch.set({ open: () => { setShow(true); input.current?.focus(); } }); return () => appSearch.set({ open: null }); }, []);
  // Las privadas empiezan desplegadas aunque no haya ninguna, para que se sepa que existen.
  const [closed, setClosed] = useState(() => store$.get('neco-nb-private-closed') === '1');
  const fold2 = () => { store$.set('neco-nb-private-closed', closed ? null : '1'); setClosed(!closed); };
  const hits = q.trim() ? nb.pages.filter((x) => fold(x.title).includes(fold(q))).slice(0, 40) : null;
  return html`<aside class=${cx('nb-side', show && 'show')} aria-label="Páginas del notebook">
    <div class="nb-side-top">
      <label class="search"><${Icon} name="search" size=${14} /><input ref=${input} type="search" value=${q} placeholder="Buscar páginas" aria-label="Buscar páginas por título" onInput=${(e) => setQ(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && q.trim()) { navigate(href('notebook', 'buscar', new URLSearchParams({ q }).toString())); setShow(false); } }} /></label>
      <${Btn} kind="primary" size="sm" icon="plus" title="Nueva página" onClick=${() => add()}>Nueva<//>
    </div>
    <nav class="nb-side-links">
      <a href=${href('notebook')} class=${cx(!section && 'on')} onClick=${() => setShow(false)}><${Icon} name="home" size=${15} />Inicio</a>
      <a href=${href('notebook', 'buscar')} class=${cx(section === 'buscar' && 'on')} onClick=${() => setShow(false)}><${Icon} name="search" size=${15} />Buscar en el contenido</a>
      <a href=${href('notebook', 'grafo')} class=${cx(section === 'grafo' && 'on')} onClick=${() => setShow(false)}><${Icon} name="graph" size=${15} />Grafo</a>
    </nav>
    <h4>${hits ? 'Resultados' : 'Páginas del equipo'}</h4>
    ${hits ? html`<ul class="nb-hits">${hits.map((x) => html`<li key=${x.id}><a href=${pageHref(x.id)} class=${cx(cur === x.id && 'on')} onClick=${() => setShow(false)}><span class="nb-node-ico">${x.icon || html`<${Icon} name=${x.db ? 'grid' : 'file'} size=${15} />`}</span><span class="grow">${x.title}${isPrivate(x.id) && html`<${Lock} />`}${placeOf(x.id) && html`<small>${placeOf(x.id)}</small>`}</span></a></li>`)}${!hits.length && html`<li class="muted nb-hint">Ningún título coincide. Pulsa Intro para buscar en el contenido.</li>`}</ul>`
    : html`<ul class="nb-tree" role="tree" onClick=${(e) => { if (e.target.closest('a')) setShow(false); }}
        onDragOver=${(e) => { if (dragId.current && e.target === e.currentTarget) e.preventDefault(); }}
        onDrop=${async (e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); const from = dragId.current; dragId.current = null; if (from && from.includes('/') && !isPrivate(from)) { const r = await attempt(() => p.api.post('/notebook/move', { id: from, parent: '' }), 'Movida a la raíz'); if (r) { await nb.reload(); if (cur === from) navigate(pageHref(r.id), { replace: true }); } } }}>
      ${tree.pages.map((n) => html`<${TreeNode} key=${n.id} n=${n} depth=${0} cur=${cur} openSet=${openSet} toggle=${toggle} nb=${nb} p=${p} dragId=${dragId} />`)}
    </ul>
    <h4 class="nb-mine"><button type="button" aria-expanded=${!closed} onClick=${fold2}><${Icon} name=${closed ? 'right' : 'down'} size=${12} /><${Icon} name="lock" size=${12} />Privadas</button><button type="button" class="icon-btn sm" title="Nueva página privada" aria-label="Nueva página privada" onClick=${() => add({ private: true })}><${Icon} name="plus" size=${14} /></button></h4>
    ${!closed && (tree.private?.length ? html`<ul class="nb-tree" role="tree" onClick=${(e) => { if (e.target.closest('a')) setShow(false); }}>${tree.private.map((n) => html`<${TreeNode} key=${n.id} n=${n} depth=${0} cur=${cur} openSet=${openSet} toggle=${toggle} nb=${nb} p=${p} dragId=${dragId} />`)}</ul>`
      : html`<p class="muted nb-hint">Solo para ti: se guardan en este ordenador y no las ven ni el equipo ni la IA.</p>`)}`}
    <div class="own-git"><p class="nb-git muted"><${Icon} name="git" size=${13} />${tree.git ? 'Cada cambio queda en el git de notebook/' : 'notebook/ se versiona en cuanto haya git'}</p>${tree.git && html`<${RemoteButton} p=${p} id="notebook" onSynced=${nb.reload} />`}</div>
  </aside>`;
}

/* ---------- buscar y grafo ---------- */
function SearchView({ p, route }) {
  const [q, setQ] = useState(route.query?.get?.('q') || '');
  const [res, setRes] = useState(null);
  useEffect(() => { if (!q.trim()) { setRes(null); return undefined; } const t = setTimeout(() => { void p.api.get(`/notebook/search?q=${encodeURIComponent(q)}`).then(setRes, () => setRes([])); }, 220); return () => clearTimeout(t); }, [q]);
  const mark = (text) => { const words = q.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); if (!words.length) return text; const parts = String(text).split(new RegExp(`(${words.join('|')})`, 'gi')); return parts.map((x, i) => (i % 2 ? html`<mark key=${i}>${x}</mark>` : x)); };
  return html`<div class="nb-search">
    <h2 class="nb-h">Buscar en el notebook</h2>
    <label class="search nb-search-box"><${Icon} name="search" size=${16} /><input type="search" autofocus value=${q} placeholder="Palabras que aparezcan en el título o en el texto" aria-label="Buscar en el notebook" onInput=${(e) => setQ(e.target.value)} /></label>
    ${res === null ? html`<p class="muted">Busca en todas las páginas, también en las filas de las bases de datos.</p>`
    : res.length === 0 ? html`<${Empty} small icon="search" title="Nada por aquí">Prueba con otras palabras.<//>`
    : html`<ul class="nb-results">${res.map((r) => html`<li key=${r.id}><a href=${pageHref(r.id)}><b><span class="nb-node-ico">${r.icon || html`<${Icon} name="file" size=${15} />`}</span>${mark(r.title)}</b>${isPrivate(r.id) && html`<${Lock} />`}${placeOf(r.id) && html`<small class="muted">${placeOf(r.id)}</small>`}${r.snippet && html`<p>${mark(r.snippet)}</p>`}</a></li>`)}</ul>`}
  </div>`;
}
function GraphPage({ p, nb }) {
  const st = useLoad(() => p.api.get('/notebook/graph'), [nb.version]);
  return html`<div class="nb-graph"><h2 class="nb-h">Grafo del notebook</h2><p class="muted">Cada punto es una página; las líneas, sus enlaces <code>[[…]]</code> y sus subpáginas. Pulsa una para abrirla.</p>
    <${Loaded} from=${st} rows=${1} height=${420}>${(g) => (g.nodes.length ? html`<${GraphView} data=${g} label="Grafo del notebook" height=${Math.max(460, Math.min(780, innerHeight - 250))} onOpen=${(n) => nb.openRef(n.missing ? n.label : n.id)} />` : html`<${Empty} small icon="graph" title="Aún no hay páginas" />`)}<//></div>`;
}

/* ---------- inicio ---------- */
function PageCard({ x, big }) {
  return html`<a class=${cx('nb-tile', big && 'big')} href=${pageHref(x.id)}>
    <span class="nb-tile-ico">${x.icon || html`<${Icon} name=${x.db ? 'grid' : 'file'} size=${20} />`}</span>
    <b>${x.title}${isPrivate(x.id) && html`<${Lock} />`}</b>
    <p>${x.db ? plural(x.rows || 0, 'fila') : x.excerpt || 'Página vacía'}</p>
    <small class="muted">${[placeOf(x.id), x.updated && ago(x.updated)].filter(Boolean).join(' · ')}</small>
  </a>`;
}
function Home({ p, nb, seen }) {
  const recent = seen.map((id) => nb.pages.find((x) => x.id === id)).filter(Boolean).slice(0, 4);
  const l = useList('notebook', nb.pages, {
    text: (x) => `${x.title} ${placeOf(x.id)} ${x.excerpt || ''}`, placeholder: 'Buscar por título o contenido', noun: ['página', 'páginas'], views: ['cards', 'rows'],
    filters: [
      { id: 'who', name: 'De quién', of: (x) => (isPrivate(x.id) ? 'mine' : 'team'), label: (v) => (v === 'mine' ? 'Privadas' : 'Del equipo'), seg: true, all: 'Todas' },
      { id: 'kind', name: 'Tipo', of: (x) => (x.db ? 'db' : 'page'), label: (v) => (v === 'db' ? 'Bases de datos' : 'Páginas') },
      { id: 'in', name: 'Sección', of: (x) => placeOf(x.id).split('/')[0] || null },
    ],
    sorts: [{ id: 'updated', name: 'Últimas cambiadas', cmp: byDate((x) => x.updated) }, { id: 'name', name: 'Título', cmp: byName((x) => x.title) }],
  });
  return html`<div class="nb-home">
    <header class="nb-hello"><h1>Notebook</h1><p>Notas, decisiones, guías y reuniones${p.info?.name ? ` de ${p.info.name}` : ''}, en páginas de Markdown que se enlazan entre sí.</p></header>
    <div class="nb-new" aria-label="Crear una página">
      <button type="button" class="main" onClick=${() => nb.create()}><${Icon} name="plus" size=${18} />Página en blanco</button>
      ${TEMPLATES.map((t) => html`<button key=${t.id} type="button" onClick=${() => nb.create({ template: t })}><span>${t.icon}</span>${t.name}</button>`)}
      <button type="button" onClick=${() => nb.create({ private: true })} title="Se guarda solo en este ordenador"><${Icon} name="lock" size=${16} />Página privada</button>
    </div>
    ${recent.length > 0 && html`<section><h2>Sigue donde lo dejaste</h2><div class="nb-tiles recent">${recent.map((x) => html`<${PageCard} key=${x.id} x=${x} big />`)}</div></section>`}
    <section><h2>Todas las páginas</h2>${l.bar}${l.empty ? l.none : l.view === 'rows' ? html`<ul class="nb-rows">${l.list.map((x) => html`<li key=${x.id}><a href=${pageHref(x.id)}><span class="nb-node-ico">${x.icon || html`<${Icon} name=${x.db ? 'grid' : 'file'} size=${16} />`}</span><b>${x.title}${isPrivate(x.id) && html`<${Lock} />`}</b><span class="muted grow">${placeOf(x.id)}</span><small class="muted">${x.updated ? ago(x.updated) : ''}</small></a></li>`)}</ul>`
      : html`<div class="nb-tiles">${l.list.map((x) => html`<${PageCard} key=${x.id} x=${x} />`)}</div>`}</section>
  </div>`;
}

/* ---------- crear una nota desde el dashboard ---------- */
/** El editor del notebook en una ventana: título, sitio, si es privada y el contenido. → la página creada. */
function NoteForm({ close, p, tree, preset }) {
  const [v, setV] = useState({ title: preset.title || '', icon: null, parent: preset.parent || '', private: !!preset.private }), [busy, setBusy] = useState(false), [tpl, setTpl] = useState(0), [fixed, setFixed] = useState(false);
  const body = useRef(preset.body || ''), set = (k, x) => setV((s) => ({ ...s, [k]: x }));
  const pages = flat(tree.pages), database = useRef(false);
  const use = (t) => { database.current = !!t.database; body.current = t.body || ''; setV((s) => ({ ...s, icon: s.icon || t.icon })); setTpl((n) => n + 1); };
  // Las imágenes se suben al sitio de la nota: después de la primera ya no se puede cambiar si es privada.
  const base = v.private ? `${PRIVATE}/` : '';
  const upload = async (file) => {
    const res = await fetch(p.api.url(`/notebook/upload?name=${encodeURIComponent(file.name || 'imagen.png')}&page=${encodeURIComponent(`${base}x`)}`), { method: 'PUT', headers: { 'x-neco': '1', 'content-type': file.type || 'application/octet-stream' }, body: file }), j = await res.json().catch(() => ({}));
    if (!res.ok) { toast(j.error || 'No se pudo subir', 'error'); throw new Error(j.error); }
    setFixed(true);
    return j.path;
  };
  const save = async () => {
    if (busy) return;
    if (!v.title.trim()) { toast('Ponle un título a la nota', 'error'); document.querySelector('.note-form .nb-title')?.focus(); return; }
    setBusy(true);
    const r = await attempt(() => p.api.post('/notebook/pages', { title: v.title, icon: v.icon || undefined, parent: v.private ? '' : v.parent, private: v.private, body: v.parent && !v.private ? body.current.replace(/\]\(adjuntos\//g, `](${'../'.repeat(v.parent.split('/').length)}adjuntos/`) : body.current, database: database.current || undefined }));
    setBusy(false);
    if (!r) return;
    toast(`«${r.title}» creada`, 'ok', { label: 'Abrirla', run: () => window.open(projectHref(p.id, p.ws, 'notebook', `p/${r.id}`), '_blank', 'noopener') });
    close(r);
  };
  return html`<${Dialog} icon="notebook" title="Nueva nota" width=${860} class="note-form" onClose=${async () => { if (busy) return; if (!body.current.trim() && !v.title.trim()) { close(); return; } if (await confirm({ title: '¿Descartar la nota?', text: 'Lo que has escrito no se ha guardado.', yes: 'Descartar', danger: true })) close(); }}
      foot=${html`<label class="check private-check" title="Se guarda solo en este ordenador, con su historial: no va a git y no la ven ni el equipo ni la IA"><input type="checkbox" checked=${v.private} disabled=${fixed} onChange=${(e) => set('private', e.target.checked)} /><${Icon} name="lock" size=${14} />Privada</label>
        ${!v.private && html`<select class="note-where" aria-label="Dentro de" value=${v.parent} onChange=${(e) => set('parent', e.target.value)}><option value="">En la raíz del notebook</option>${pages.filter((x) => !x.db).map((x) => html`<option key=${x.id} value=${x.id}>En ${x.icon ? `${x.icon} ` : ''}${x.id}</option>`)}</select>`}
        <span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" busy=${busy} onClick=${save}>Crear nota<//>`}>
    <div class="nb-title-row">
      <${Menu} class=${cx('nb-icon', !v.icon && 'none')} align="start" title=${v.icon ? 'Cambiar el icono' : 'Añadir un icono'} items=${() => [{ render: (c) => html`<${IconPicker} value=${v.icon} onPick=${(i) => set('icon', i)} close=${c} />` }]}>${v.icon || html`<${Icon} name="plus" size=${16} /><span>Icono</span>`}<//>
      <textarea class="nb-title" rows="1" autofocus value=${v.title} placeholder="Título" aria-label="Título de la nota" onInput=${(e) => set('title', e.target.value.replace(/\n/g, ''))} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); document.querySelector('.note-form .blk-text')?.focus(); } }} />
    </div>
    ${database.current ? html`<p class="muted">Se crea una base de datos con las columnas Estado, Etiquetas y Fecha. Después se cambian como quieras.</p>`
    : html`<${BlockEditor} key=${tpl} value=${body.current} onChange=${(md) => { body.current = md; }} pages=${pages} onOpenRef=${() => {}} onUpload=${upload} onCreatePage=${async () => { toast('Crea antes la nota: las subpáginas se añaden dentro', 'info'); return null; }} imageUrl=${(s) => (/^(https?:|data:)/i.test(s) ? s : p.api.url(`/notebook/file?path=${encodeURIComponent(base + s)}`))} />`}
    ${!body.current.trim() && html`<div class="nb-start"><small class="muted">Empezar con</small><div>${TEMPLATES.map((t) => html`<button key=${t.id} type="button" class="nb-tpl" onClick=${() => use(t)}><span>${t.icon}</span>${t.name}</button>`)}</div></div>`}
  <//>`;
}
export async function noteDialog(p, preset = {}) {
  const tree = await attempt(() => p.api.get('/notebook'));
  return tree ? open(NoteForm, { p, tree, preset }) : undefined;
}

/* ---------- la página Notebook ---------- */
export function notebook({ p, route }) {
  const st = useLoad(() => p.api.get('/notebook'), [p.id]);
  const [version, setVersion] = useState(0), [show, setShow] = useState(false);
  const [section, ...rest] = route.sub;
  const cur = section === 'p' ? rest.join('/') : null;
  const pages = useMemo(() => flat([...(st.data?.pages || []), ...(st.data?.private || [])]), [st.data]);
  const nb = {
    pages, version,
    create: async ({ template, ...extra } = {}) => {
      const r = await attempt(() => p.api.post('/notebook/pages', { title: template ? template.name.replace(/ \(.*\)$/, '') : 'Sin título', icon: template?.icon, body: template?.body, database: template?.database, ...extra }));
      if (r) { await nb.reload(); navigate(pageHref(r.id)); setTimeout(() => document.querySelector('.nb-title')?.select(), 300); }
    },
    reload: async () => { await st.reload(); setVersion((v) => v + 1); },
    openRef: async (target, from = '') => {
      const t = String(target).trim();
      const exact = pages.find((x) => x.id.toLowerCase() === t.toLowerCase());
      const byTitle = pages.filter((x) => x.title.toLowerCase() === t.split('/').pop().toLowerCase());
      const hit = exact || byTitle.sort((a, b) => Number(!a.id.startsWith(from.split('/').slice(0, -1).join('/'))) - Number(!b.id.startsWith(from.split('/').slice(0, -1).join('/'))))[0];
      if (hit) { navigate(pageHref(hit.id)); return; }
      // Si no existe se crea, como en Obsidian.
      const r = await attempt(() => p.api.post('/notebook/pages', { title: t.split('/').pop() }), `Página «${t.split('/').pop()}» creada`);
      if (r) { await nb.reload(); navigate(pageHref(r.id)); }
    },
  };
  // Las últimas abiertas aquí, para volver a ellas desde el inicio.
  const seenKey = `neco-nb-seen-${p.id}`;
  useEffect(() => { if (cur) store$.set(seenKey, JSON.stringify([cur, ...JSON.parse(store$.get(seenKey) || '[]').filter((x) => x !== cur)].slice(0, 12))); }, [cur]);
  useEffect(() => { const page = cur && pages.find((x) => x.id === cur); if (page) document.title = `${page.title} · Notebook · ${p.info?.name || ''}`; }, [cur, pages]);

  return html`<div class="page wide notebook">
    <${Loaded} from=${st} rows=${4} height=${36}>${(tree) => html`<div class=${cx('nb', show && 'side-open')}>
      <button type="button" class="btn nb-side-toggle" aria-expanded=${show} onClick=${() => setShow(!show)}><${Icon} name="notebook" size=${16} />Páginas<${Icon} name=${show ? 'up' : 'down'} size=${14} /></button>
      <${Sidebar} p=${p} tree=${tree} cur=${cur} nb=${nb} section=${section} show=${show} setShow=${setShow} />
      <main class="nb-main">
        ${section === 'p' && cur ? html`<${PageView} key=${cur} p=${p} id=${cur} nb=${nb} />`
        : section === 'grafo' ? html`<${GraphPage} p=${p} nb=${nb} />`
        : section === 'buscar' ? html`<${SearchView} p=${p} route=${route} />`
        : html`<${Home} p=${p} nb=${nb} seen=${JSON.parse(store$.get(seenKey) || '[]')} />`}
      </main>
    </div>`}<//>
  </div>`;
}
