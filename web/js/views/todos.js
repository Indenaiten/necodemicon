// TODOs: los TODO, FIXME, HACK… de todas las apps del proyecto, para buscarlos, filtrarlos, ordenarlos, abrirlos en el
// editor en su línea o copiar la referencia para dársela a la IA. El servidor los busca con git grep (src/workspace.js).
import { html, useMemo, useState, cx, copy, plural, store$ } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Empty, Loaded, Menu, Note, PageHead, Tag, attempt, toast, useLoad } from '../ui.js';
import { href } from '../state.js';
import { navigate } from '../router.js';
import { useList } from '../list.js';

export const KINDS = {
  FIXME: { name: 'FIXME', kind: 'danger', hint: 'Algo que falla y hay que arreglar' },
  BUG: { name: 'BUG', kind: 'danger', hint: 'Un fallo conocido' },
  TODO: { name: 'TODO', kind: 'accent', hint: 'Algo pendiente de hacer' },
  HACK: { name: 'HACK', kind: 'warn', hint: 'Un apaño que conviene rehacer' },
  XXX: { name: 'XXX', kind: 'warn', hint: 'Algo que revisar' },
  NOTE: { name: 'NOTE', kind: '', hint: 'Una nota para quien lea el código' },
};
const ORDER = Object.keys(KINDS);
const WHERE = 'neco-todo-editor'; // 'web' o 'desktop': dónde abrir, se recuerda

/** La referencia que entiende la IA: «ruta:línea» y lo que dice. */
export const reference = (t) => `${t.path}:${t.line} — ${t.kind}${t.author ? `(${t.author})` : ''}: ${t.text}`;

/** Abre un fichero del proyecto en su línea: en VS Code web (dentro del dashboard) o en el de escritorio. */
export function openAt(p, path, line, where = store$.get(WHERE, 'web')) {
  if (where === 'desktop') return attempt(() => p.api.post('/open-in-editor', { path, line }), `Abriendo ${path.split('/').pop()} en VS Code`);
  navigate(href('code', '', `open=${enc(path)}&line=${line}`));
  return Promise.resolve();
}

// Los TODO suelen llevar entre paréntesis quién los dejó o el ticket del que salen.
const TICKET = /^[A-Z][A-Z\d]*-\d+$/;
const SORTS = [
  { id: 'file', name: 'Por fichero', cmp: (a, b) => a.path.localeCompare(b.path) || a.line - b.line },
  { id: 'kind', name: 'Lo más urgente', cmp: (a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.path.localeCompare(b.path) || a.line - b.line },
  { id: 'author', name: 'Por autor o ticket', cmp: (a, b) => (a.author || '~').localeCompare(b.author || '~') || a.path.localeCompare(b.path) },
];
export function TodoList({ p, data, app: fixedApp }) {
  const [kinds, setKinds] = useState(() => new Set()), [where, setWhere] = useState(() => store$.get(WHERE, 'web'));
  const pickWhere = (w) => { store$.set(WHERE, w); setWhere(w); };
  const names = useMemo(() => Object.fromEntries(data.apps.map((a) => [a.id, a.name])), [data]);
  const items = useMemo(() => (kinds.size ? data.items.filter((t) => kinds.has(t.kind)) : data.items), [data, kinds]);
  const copyAll = async () => { await copy(list.map(reference).join('\n')); toast(`${plural(list.length, 'referencia copiada', 'referencias copiadas')}: pégalas en el chat de la IA`); };
  const l = useList(`todos-${fixedApp || p.id}`, items, {
    text: (t) => [t.text, t.path, t.author, t.kind], placeholder: 'Buscar en los TODO, ficheros o autores', noun: ['pendiente', 'pendientes'], sorts: SORTS,
    filters: [!fixedApp && { id: 'app', name: 'App', all: 'Todas las apps', of: (t) => t.app, label: (v) => names[v] || v }, { id: 'author', name: 'Autor o ticket', all: 'De cualquiera', of: (t) => t.author }].filter(Boolean),
    extra: html`<${Menu} align="start" icon=${where === 'desktop' ? 'external' : 'code'} class="lfilter" label=${where === 'desktop' ? 'Abrir en VS Code de escritorio' : 'Abrir en VS Code web'} title="Dónde se abren" items=${[
      { label: 'VS Code web (en el dashboard)', icon: 'code', checked: where === 'web', run: () => pickWhere('web') },
      { label: 'VS Code de escritorio', icon: 'external', checked: where === 'desktop', run: () => pickWhere('desktop') },
    ]} />`,
    end: (x) => html`<${Btn} icon="copy" disabled=${!x.length} onClick=${copyAll} title="Copia todas las referencias de la lista, para pedirle a la IA que las resuelva">Copiar ${x.length === data.items.length ? 'todas' : `estas ${x.length}`}<//>`,
  });
  const list = l.list, sort = l.sort;
  // Agrupados por fichero, en el orden de la lista.
  const groups = useMemo(() => {
    if (sort !== 'file') return [{ file: null, items: list }];
    const m = new Map();
    for (const t of list) { if (!m.has(t.path)) m.set(t.path, { file: t.path, app: t.appName, items: [] }); m.get(t.path).items.push(t); }
    return [...m.values()];
  }, [list, sort]);
  const toggle = (k) => setKinds((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  if (!data.items.length) return html`<${Empty} icon="check" title="Ningún TODO en el código">Cuando dejes un comentario <code>// TODO: …</code>, <code>FIXME</code>, <code>HACK</code>, <code>XXX</code>, <code>BUG</code> o <code>NOTE</code> en cualquier app, aparecerá aquí.<//>`;
  const row = (t) => html`<li key=${`${t.path}:${t.line}`} class="todo">
    <${Tag} kind=${KINDS[t.kind]?.kind} title=${KINDS[t.kind]?.hint}>${t.kind}<//>
    <button type="button" class="todo-text" title=${`Abrir ${t.path} en la línea ${t.line}`} onClick=${() => openAt(p, t.path, t.line, where)}>
      <span>${t.text}</span>
      <small class="mono">${sort === 'file' ? `línea ${t.line}` : `${t.path}:${t.line}`}${t.author && !TICKET.test(t.author) ? html` · <${Icon} name="user" size=${11} /> ${t.author}` : ''}</small>
    </button>
    ${t.author && TICKET.test(t.author) && html`<a class="tag" href=${href('planner', `issue/${t.author}`)} title=${`Abrir ${t.author} en el planner`}><${Icon} name="ticket" size=${12} />${t.author}</a>`}
    <${Btn} size="sm" kind="ghost" icon="copy" title="Copiar la referencia para la IA" aria-label="Copiar la referencia para la IA" onClick=${async () => { await copy(reference(t)); toast('Referencia copiada'); }} />
    <${Menu} size="sm" title=${`Más opciones de ${t.path}:${t.line}`} items=${[
      { label: 'Abrir en VS Code web', icon: 'code', run: () => openAt(p, t.path, t.line, 'web') },
      { label: 'Abrir en VS Code de escritorio', icon: 'external', run: () => openAt(p, t.path, t.line, 'desktop') },
      '-', { label: 'Copiar la referencia', hint: `${t.path}:${t.line}`, icon: 'copy', run: async () => { await copy(`${t.path}:${t.line}`); toast('Copiado'); } },
      { label: 'Copiar la línea y lo que dice', icon: 'copy', run: async () => { await copy(reference(t)); toast('Copiado'); } },
    ]} />
  </li>`;
  return html`<div class="todos">
    <div class="kind-tiles" role="group" aria-label="Filtrar por tipo">
      ${ORDER.filter((k) => data.kinds[k]).map((k) => html`<button key=${k} type="button" class=${cx('kind-tile', `k-${KINDS[k].kind || 'plain'}`, kinds.has(k) && 'on')} aria-pressed=${kinds.has(k)} title=${KINDS[k].hint} onClick=${() => toggle(k)}><b>${data.kinds[k]}</b><span>${k}</span></button>`)}
    </div>
    ${l.bar}
    ${data.truncated && html`<${Note} kind="warn">Hay tantos que solo se enseñan los primeros 3000 de cada app.<//>`}
    ${!list.length ? (l.empty ? l.none : html`<${Empty} small icon="search" title="Nada de ese tipo" />`) : html`<div class=${cx('todo-groups', groups.length > 1 && 'cols')}>
      ${groups.map((g) => html`<section key=${g.file || 'all'} class="todo-group card">
        ${g.file && html`<header><${Icon} name="file" size=${15} /><code title=${g.file}>${g.file.replace(/^workspace\/[^/]+\//, '')}</code>${!fixedApp && html`<span class="muted small">${g.app}</span>`}<span class="grow" /><span class="muted small">${g.items.length}</span></header>`}
        <ul>${g.items.map(row)}</ul>
      </section>`)}
    </div>`}
  </div>`;
}

export function todos({ p }) {
  const st = useLoad(() => p.api.w.get('/todos'), [p.id, p.ws]);
  return html`<div class="page wide">
    <${PageHead} title="TODOs" icon="todo" desc="Lo que queda pendiente en el código de todas las apps del proyecto: ábrelo en su línea o pásaselo a la IA para que lo resuelva.">
      <${Btn} icon="refresh" onClick=${() => st.reload()}>Volver a buscar<//>
    <//>
    <${Loaded} from=${st} rows=${4} height=${64}>${(d) => html`<${TodoList} p=${p} data=${d} />`}<//>
  </div>`;
}
