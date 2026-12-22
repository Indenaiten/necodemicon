// TODOs: los TODO, FIXME, HACK… de todas las apps del proyecto, para buscarlos, filtrarlos, ordenarlos, abrirlos en el
// editor en su línea o copiar la referencia para dársela a la IA. El servidor los busca con git grep (src/workspace.js).
import { html, useMemo, useState, cx, copy, plural, store$ } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Empty, Loaded, Menu, Note, PageHead, Search, Seg, Tag, attempt, toast, useLoad } from '../ui.js';
import { href } from '../state.js';
import { navigate } from '../router.js';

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

export function TodoList({ p, data, app: fixedApp }) {
  const [q, setQ] = useState(''), [kinds, setKinds] = useState(() => new Set()), [app, setApp] = useState(''), [sort, setSort] = useState('file'), [where, setWhere] = useState(() => store$.get(WHERE, 'web'));
  const pickWhere = (w) => { store$.set(WHERE, w); setWhere(w); };
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = data.items.filter((t) => (!kinds.size || kinds.has(t.kind)) && (!app || t.app === app) && (!needle || `${t.text} ${t.path} ${t.author || ''}`.toLowerCase().includes(needle)));
    const by = { file: (a, b) => a.path.localeCompare(b.path) || a.line - b.line, kind: (a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.path.localeCompare(b.path) || a.line - b.line, author: (a, b) => (a.author || '~').localeCompare(b.author || '~') || a.path.localeCompare(b.path) };
    return out.sort(by[sort]);
  }, [data, q, kinds, app, sort]);
  // Agrupados por fichero, en el orden de la lista.
  const groups = useMemo(() => {
    if (sort !== 'file') return [{ file: null, items: list }];
    const m = new Map();
    for (const t of list) { if (!m.has(t.path)) m.set(t.path, { file: t.path, app: t.appName, items: [] }); m.get(t.path).items.push(t); }
    return [...m.values()];
  }, [list, sort]);
  const toggle = (k) => setKinds((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const copyAll = async () => { await copy(list.map(reference).join('\n')); toast(`${plural(list.length, 'referencia copiada', 'referencias copiadas')}: pégalas en el chat de la IA`); };

  if (!data.items.length) return html`<${Empty} icon="check" title="Ningún TODO en el código">Cuando dejes un comentario <code>// TODO: …</code>, <code>FIXME</code>, <code>HACK</code>, <code>XXX</code>, <code>BUG</code> o <code>NOTE</code> en cualquier app, aparecerá aquí.<//>`;
  const row = (t) => html`<li key=${`${t.path}:${t.line}`} class="todo">
    <${Tag} kind=${KINDS[t.kind]?.kind} title=${KINDS[t.kind]?.hint}>${t.kind}<//>
    <button type="button" class="todo-text" title=${`Abrir ${t.path} en la línea ${t.line}`} onClick=${() => openAt(p, t.path, t.line, where)}>
      <span>${t.text}</span>
      <small class="mono">${sort === 'file' ? `línea ${t.line}` : `${t.path}:${t.line}`}${t.author ? html` · <${Icon} name="user" size=${11} /> ${t.author}` : ''}</small>
    </button>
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
    <div class="todo-tools">
      <${Search} value=${q} onChange=${setQ} placeholder="Buscar en los TODO, ficheros o autores" />
      ${!fixedApp && data.apps.length > 1 && html`<select value=${app} aria-label="App" onChange=${(e) => setApp(e.currentTarget.value)}>
        <option value="">Todas las apps</option>${data.apps.filter((a) => a.n).map((a) => html`<option key=${a.id} value=${a.id}>${a.name} (${a.n})</option>`)}
      </select>`}
      <${Seg} value=${sort} onChange=${setSort} label="Ordenar" options=${[{ id: 'file', name: 'Por fichero' }, { id: 'kind', name: 'Por tipo' }, { id: 'author', name: 'Por autor' }]} />
      <span class="grow" />
      <${Menu} icon="settings" label=${where === 'desktop' ? 'VS Code de escritorio' : 'VS Code web'} title="Dónde se abren" items=${[
        { label: 'VS Code web (en el dashboard)', icon: 'code', checked: where === 'web', run: () => pickWhere('web') },
        { label: 'VS Code de escritorio', icon: 'external', checked: where === 'desktop', run: () => pickWhere('desktop') },
      ]} />
      <${Btn} icon="copy" disabled=${!list.length} onClick=${copyAll} title="Copia todas las referencias de la lista, para pedirle a la IA que las resuelva">Copiar ${list.length === data.items.length ? 'todas' : `estas ${list.length}`}<//>
    </div>
    ${data.truncated && html`<${Note} kind="warn">Hay tantos que solo se enseñan los primeros 3000 de cada app.<//>`}
    ${!list.length ? html`<${Empty} icon="search" title="Nada coincide">Prueba con otras palabras o quita algún filtro.<//>` : html`<div class="todo-groups">
      ${groups.map((g) => html`<section key=${g.file || 'all'} class="todo-group card">
        ${g.file && html`<header><${Icon} name="file" size=${15} /><code title=${g.file}>${g.file}</code>${!fixedApp && html`<span class="muted small">${g.app}</span>`}<span class="grow" /><span class="muted small">${g.items.length}</span></header>`}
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
