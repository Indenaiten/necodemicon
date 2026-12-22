// MCP de Necodemicon: el registro de todo lo que hacen las IA a través de él (buscar, filtrar, ordenar, ver el
// detalle y borrar), sus herramientas, y cómo conectarlo desde otras apps de este ordenador o desde la web.
import { html, useEffect, useState, ago, dateTime, plural } from '../lib.js';
import { enc } from '../api.js';
import { ClientMark, Icon } from '../icons.js';
import { Btn, Card, Copy, Dialog, Empty, Loaded, Menu, Note, PageHead, Switch, Tabs, Tag, attempt, confirm, open, toast, useLoad } from '../ui.js';
import { href } from '../state.js';
import { ListBar, byName, useList } from '../list.js';
import { DayBars } from '../bars.js';
import { Pending, Remote } from './mcp-remote.js';

const PAGE = 50;
const VIA = { stdio: 'Este ordenador', local: 'Este ordenador (HTTP)', remote: 'Remota' };

/** Los argumentos en una línea: clave=valor. */
const argLine = (a) => Object.entries(a || {}).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`).join('  ') || '—';
const ms = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${n} ms`);
const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} kB` : `${b} B`);

function Entry({ p, id, close, onRemoved }) {
  const st = useLoad(() => p.api.get(`/mcp/log/${enc(id)}`), [id]);
  const remove = async () => {
    if (!(await confirm({ title: '¿Borrar esta llamada del registro?', text: 'Desaparece del registro de este proyecto. No se puede deshacer.', yes: 'Borrar', danger: true }))) return;
    await attempt(async () => { await p.api.del(`/mcp/log?ids=${enc(id)}`); onRemoved(); close(); }, 'Llamada borrada');
  };
  return html`<${Dialog} side width=${720} icon="plug" title="Llamada al MCP" onClose=${() => close()}
    foot=${st.data && html`<${Copy} text=${JSON.stringify(st.data, null, 2)} label="Copiar como JSON" /><span class="grow" /><${Btn} kind="danger" icon="trash" onClick=${remove}>Borrar<//>`}>
    <${Loaded} from=${st} rows=${3} height=${60}>${(e) => html`
      <div class="call-head"><${ClientMark} name=${e.client?.name} size=${40} /><div class="grow"><h3 class="mono">${e.tool}</h3><small class="muted">${e.client?.name}${e.client?.version ? ` ${e.client.version}` : ''} · ${dateTime(e.at)}</small></div>${e.ok ? html`<${Tag} kind="ok" icon="check">correcta<//>` : html`<${Tag} kind="danger" icon="alert">con error<//>`}</div>
      <dl class="dl">
        <div><dt>Conexión</dt><dd>${VIA[e.via] || e.via}${e.client?.connection ? ` · ${e.client.connection}` : ''}${e.ip ? html` · <span class="mono">${e.ip}</span>` : ''}</dd></div>
        <div><dt>Duración</dt><dd>${ms(e.ms)}</dd></div>
        <div><dt>Respuesta</dt><dd>${size(e.bytes)}${e.bytes > 4000 ? ' (se guarda un extracto)' : ''}</dd></div>
        <div><dt>Identificador</dt><dd class="mono">${e.id}</dd></div>
      </dl>
      ${e.error && html`<${Note} kind="error" title="Error">${e.error}<//>`}
      <h4 class="section-title">Argumentos</h4>
      <pre class="code">${JSON.stringify(e.args, null, 2)}</pre>
      ${!e.error && html`<h4 class="section-title">Respuesta</h4><pre class="code tall">${e.preview || '(vacía)'}</pre>`}
      <p class="muted small">Los valores que parecen secretos y los secretos del proyecto se guardan tapados con ***.</p>`}<//>
  <//>`;
}

const SORTS = [{ id: 'at', name: 'Cuándo' }, { id: 'client', name: 'Cliente' }, { id: 'tool', name: 'Herramienta' }, { id: 'ms', name: 'Duración' }];
// Las mismas órdenes, dichas para el menú de ordenar.
const ORDERS = [['at', 'desc', 'Más recientes'], ['at', 'asc', 'Más antiguas'], ['ms', 'desc', 'Más lentas'], ['tool', 'asc', 'Herramienta'], ['client', 'asc', 'Cliente']].map(([sort, order, name]) => ({ id: `${sort}-${order}`, sort, order, name }));
const CLEAN = { q: '', client: '', tool: '', status: '', via: '' };

function Log({ p }) {
  const [f, setF] = useState({ ...CLEAN, sort: 'at', order: 'desc' });
  const [q, setQ] = useState('');
  const [items, setItems] = useState(null), [total, setTotal] = useState(0), [meta, setMeta] = useState({ clients: [], tools: [], vias: [], errors: 0 }), [error, setError] = useState(null);
  const sum = useLoad(() => p.api.get('/mcp/summary?days=30'), [p.id]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => { const t = setTimeout(() => set('q', q), 250); return () => clearTimeout(t); }, [q]);
  const url = (offset) => `/mcp/log?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), limit: PAGE, offset })}`;
  const load = async (more = false) => {
    try {
      const r = await p.api.get(url(more ? items.length : 0));
      setItems((x) => (more ? [...x, ...r.items] : r.items)); setTotal(r.total); setMeta({ clients: r.clients, tools: r.tools, vias: r.vias || [], errors: r.errors }); setError(null);
    } catch (e) { setError(e); }
  };
  useEffect(() => { void load(); }, [p.id, f]);
  const reload = () => { void load(); void sum.reload(); };
  const sortBy = (id) => setF((x) => ({ ...x, sort: id, order: x.sort === id && x.order === 'desc' ? 'asc' : 'desc' }));
  /** Cabecera que ordena al pulsarla (otra vez, al revés). */
  const th = (id, cls = '') => html`<th key=${id} class=${cls} aria-sort=${f.sort === id ? (f.order === 'asc' ? 'ascending' : 'descending') : 'none'}><button type="button" onClick=${() => sortBy(id)}>${SORTS.find((s) => s.id === id).name}${f.sort === id && html`<${Icon} name="down" size=${13} class=${f.order === 'asc' ? 'flip' : ''} />`}</button></th>`;
  const clear = async (label, query) => {
    if (!(await confirm({ title: `¿${label}?`, text: 'Las llamadas borradas no se pueden recuperar.', yes: 'Borrar', danger: true }))) return;
    await attempt(async () => { const r = await p.api.del(`/mcp/log?${query}`); toast(`${plural(r.removed, 'llamada borrada', 'llamadas borradas')}`); reload(); });
  };
  const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();
  const filtered = f.q || f.client || f.tool || f.status || f.via, reset = () => { setQ(''); setF((x) => ({ ...x, ...CLEAN })); };
  const count = total === sum.data?.calls || !filtered ? plural(total, 'llamada') : `${total} con estos filtros`;

  if (error && !items) return html`<${Empty} title="No se ha podido leer el registro" actions=${html`<${Btn} icon="refresh" onClick=${reload}>Reintentar<//>`}>${error.message}<//>`;
  return html`
    ${sum.data && html`<div class="tiles">${[['Llamadas · 30 días', sum.data.calls], ['Con error', sum.data.errors], ['Tiempo medio', ms(sum.data.avgMs)], ['Clientes', meta.clients.length]].map(([k, v]) => html`<div key=${k} class="tile"><small>${k}</small><b>${v}</b></div>`)}</div>`}
    ${sum.data?.calls > 0 && html`<${Card} icon="chart" title="Llamadas por día"><${DayBars} byDay=${sum.data.byDay} days=${30} label="Llamadas al MCP por día, en 30 días" value=${(v) => v.calls} bad=${(v) => v.errors} say=${(v) => `${plural(v.calls, 'llamada')}${v.errors ? `, ${v.errors} con error` : ''}`} /><//>`}
    <${ListBar} q=${q} onSearch=${setQ} placeholder="Buscar en herramientas, argumentos y respuestas" count=${items && count} onClear=${filtered && reset}
      filters=${[
        { id: 'status', name: 'Resultado', seg: true, all: 'Todas', value: f.status, options: [{ v: 'ok', label: 'Correctas' }, { v: 'error', label: 'Con error' }], pick: (v) => set('status', v) },
        { id: 'client', name: 'Cliente', all: 'Todos los clientes', value: f.client, options: meta.clients.map((c) => ({ v: c.name, label: c.name, c: c.n })), pick: (v) => set('client', v) },
        { id: 'tool', name: 'Herramienta', all: 'Todas las herramientas', value: f.tool, options: meta.tools.map((t) => ({ v: t.name, label: t.name, c: t.n })), pick: (v) => set('tool', v) },
        { id: 'via', name: 'Conexión', all: 'Locales y remotas', value: f.via, options: meta.vias.map((x) => ({ v: x.name, label: x.name === 'remote' ? 'Remotas' : 'Este ordenador', c: x.n })), pick: (v) => set('via', v) }]}
      sorts=${ORDERS} sort=${`${f.sort}-${f.order}`} onSort=${(id) => { const o = ORDERS.find((x) => x.id === id); setF((x) => ({ ...x, sort: o.sort, order: o.order })); }}
      end=${html`<${Btn} kind="ghost" icon="refresh" title="Actualizar" aria-label="Actualizar" onClick=${reload} /><${Menu} title="Gestionar el registro" items=${[
        { label: 'Borrar lo de hace más de 7 días', icon: 'clock', run: () => clear('Borrar las llamadas de hace más de 7 días', `before=${enc(daysAgo(7))}`) },
        { label: 'Borrar lo de hace más de 30 días', icon: 'clock', run: () => clear('Borrar las llamadas de hace más de 30 días', `before=${enc(daysAgo(30))}`) },
        '-',
        { label: 'Borrar todo el registro', icon: 'trash', danger: true, run: () => clear('Borrar todo el registro del MCP', 'all=1') },
      ]} />`} />
    ${items === null ? html`<div class="skeletons"><div class="skeleton" style="height:240px" /></div>` : !items.length ? html`<${Empty} icon="plug" title=${filtered ? 'Nada coincide con los filtros' : 'Aún no hay llamadas'} actions=${filtered ? html`<${Btn} onClick=${reset}>Quitar los filtros<//>` : html`<${Btn} kind="primary" icon="link" href=${href('mcp', 'connect')}>Cómo conectar una IA<//>`}>${filtered ? 'Prueba con otra búsqueda o quita algún filtro.' : 'Cuando una IA use el MCP de Necodemicon, cada llamada aparecerá aquí con quién la hizo, qué pidió, qué recibió y cuánto tardó.'}<//>` : html`
      <div class="table-scroll">
        <table class="data-table" aria-label="Llamadas al MCP">
          <thead><tr>${th('at')}${th('client')}${th('tool')}<th>Argumentos</th>${th('ms', 'num')}<th><span class="sr-only">Resultado</span></th></tr></thead>
          <tbody>${items.map((e) => html`<tr key=${e.id} tabindex="0" class=${e.ok ? '' : 'row-error'} onClick=${() => open(Entry, { p, id: e.id, onRemoved: reload })} onKeyDown=${(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); void open(Entry, { p, id: e.id, onRemoved: reload }); } }}>
            <td title=${dateTime(e.at)} class="nowrap">${ago(e.at)}</td>
            <td><span class="cell-client"><${ClientMark} name=${e.client?.name} size=${22} /><span>${e.client?.name}${e.via === 'remote' ? html` <${Tag} kind="accent">remota<//>` : ''}</span></span></td>
            <td class="mono">${e.tool}</td>
            <td class="mono muted ellipsis" title=${argLine(e.args)}>${argLine(e.args)}</td>
            <td class="num nowrap">${ms(e.ms)}</td>
            <td>${e.ok ? html`<span class="ok" title="Correcta"><${Icon} name="check" /></span>` : html`<span class="err" title=${e.error}><${Icon} name="alert" /></span>`}</td>
          </tr>`)}</tbody>
        </table>
      </div>
      <div class="toolbar"><span class="muted small grow">${items.length < total ? `${items.length} de ${total}` : plural(total, 'llamada')}${meta.errors ? ` · ${meta.errors} con error` : ''}</span>${items.length < total && html`<${Btn} onClick=${() => load(true)}>Cargar más<//>`}</div>`}`;
}

const GROUP = { proyecto: 'Proyecto', planner: 'Planner' };
const TOOLS = {
  noun: ['herramienta', 'herramientas'], placeholder: 'Buscar una herramienta', text: (t) => [t.name, t.description],
  filters: [{ id: 'group', name: 'De qué', seg: true, of: (t) => t.group, order: ['proyecto', 'planner'], label: (v) => GROUP[v] || v }, { id: 'write', name: 'Qué puede hacer', of: (t) => (t.write ? 'write' : 'read'), label: (v) => (v === 'write' ? 'Cambia el proyecto' : 'Solo lee') }],
  sorts: [{ id: 'own', name: 'Como en el MCP' }, { id: 'name', name: 'Nombre', cmp: byName() }],
};
function Tools({ info }) {
  const l = useList('mcp-tools', info.tools, TOOLS);
  return html`${l.bar}${l.empty ? l.none : html`<ul class="rows boxed two">${l.list.map((t) => html`<li key=${t.name}><${Icon} name=${t.write ? 'edit' : 'eye'} class=${t.write ? 'accent' : ''} /><div class="grow"><b class="mono">${t.name}</b><small>${t.description}</small></div>${t.write ? html`<${Tag} kind="warn">cambia el proyecto<//>` : html`<${Tag}>solo lee<//>`}${t.localOnly && html`<${Tag}>solo en este ordenador<//>`}</li>`)}</ul>`}`;
}

function Connect({ p, info, reload }) {
  const [ro, setRo] = useState(false);
  const toggle = (on) => attempt(async () => { await p.api.put('/mcp', { enabled: on }); await reload(); }, on ? 'Los asistentes del proyecto ya tienen el MCP de Necodemicon' : 'MCP de Necodemicon quitado de los asistentes del proyecto');
  const args = [...info.command.args, ...(ro ? ['--read-only'] : [])];
  // Los argumentos en una línea: más fácil de leer y de pegar.
  const desktop = `{\n  "mcpServers": {\n    "necodemicon": {\n      "command": ${JSON.stringify(info.command.command)},\n      "args": [${args.map((a) => JSON.stringify(a)).join(', ')}]\n    }\n  }\n}`;
  return html`
    <${Card} icon="bot" title="Asistentes de este proyecto" actions=${html`<${Switch} label="Ofrecer el MCP de Necodemicon a los asistentes del proyecto" checked=${info.enabled} onChange=${toggle} />`}>
      <p>${info.enabled ? html`Claude Code, OpenCode, Codex, Gemini y el resto de asistentes del proyecto lo tienen configurado como <code>necodemicon</code>. No hay que hacer nada más.` : 'Apagado: los asistentes del proyecto no lo tienen. Al encenderlo se regenera su configuración.'}</p>
    <//>
    <${Remote} p=${p} />
    <${Card} icon="plug" title="Otras apps de este ordenador" desc="Claude Desktop, Cursor, Windsurf, LM Studio… cualquier app que admita servidores MCP por stdio.">
      <div class="toolbar"><label class="check-line"><input type="checkbox" checked=${ro} onChange=${(e) => setRo(e.target.checked)} /> Solo lectura (no podrá crear tickets ni escribir ficheros)</label></div>
      <p class="muted small">Añade esto a la configuración de MCP de la app:</p>
      <div class="code-copy"><pre class="code">${desktop}</pre><${Copy} text=${desktop} label="Copiar la configuración" /></div>
      <p class="muted small">Necesita <code>neco</code> en el PATH. Cada llamada queda en el registro de este proyecto.</p>
    <//>`;
}

export function mcp({ route, p }) {
  const tab = ['tools', 'connect'].includes(route.sub[0]) ? route.sub[0] : 'log';
  const info = useLoad(() => p.api.get('/mcp'), [p.id]);
  return html`<div class="page wide">
    <${PageHead} title="MCP de Necodemicon" icon="plug" desc="Da a cualquier IA acceso a este proyecto, con herramientas para el código, la documentación, la memoria y el planner, y registra cada llamada." />
    <${Pending} p=${p} />
    <${Tabs} value=${tab} href=${(id) => href('mcp', id === 'log' ? '' : id)} tabs=${[{ id: 'log', name: 'Registro', icon: 'history' }, { id: 'tools', name: 'Herramientas', icon: 'tool' }, { id: 'connect', name: 'Conectar', icon: 'link' }]} />
    ${tab === 'log' ? html`<${Log} p=${p} />` : html`<${Loaded} from=${info} rows=${3} height=${80}>${(i) => (tab === 'tools' ? html`<${Tools} info=${i} />` : html`<${Connect} p=${p} info=${i} reload=${info.reload} />`)}<//>`}
  </div>`;
}
