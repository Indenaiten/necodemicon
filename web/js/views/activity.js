// Actividad: sesiones de IA, lo que han costado, pull requests de los tickets, revisiones y evaluaciones.
import { html, useEffect, useState, ago, cx, plural } from '../lib.js';
import { enc } from '../api.js';
import { AssistantMark, Icon } from '../icons.js';
import { Btn, Card, Dialog, Empty, Loaded, Note, PageHead, Seg, Tabs, Tag, attempt, form, open, runDialog, useLoad } from '../ui.js';
import { ASSISTANT_NAMES } from './office.js';
import { href, withAssistant } from '../state.js';
import { showTerminal, termSize } from '../terminal.js';
import { assistantField } from '../dialogs.js';
import { Markdown } from '../md.js';
import { Editor } from '../editor.js';
import { ListBar, byDate, byName, useList } from '../list.js';
import { DayBars } from '../bars.js';
import { Photo } from '../people.js';

/** Una lista en filas con su barra de buscar, filtrar y ordenar. */
function Rows({ id, items, opts, children }) {
  const l = useList(`act-${id}`, items, opts);
  return html`${l.bar}${l.empty ? l.none : html`<ul class="rows boxed">${l.list.map(children)}</ul>`}`;
}
const SESSION_LIST = {
  noun: ['sesión', 'sesiones'], placeholder: 'Buscar un ticket o su título', text: (s) => [s.issue, s.title, s.assistant],
  filters: [{ id: 'state', name: 'Estado', of: (s) => (s.ended ? 'done' : 'on'), label: (v) => (v === 'on' ? 'En marcha' : 'Terminadas') }, { id: 'assistant', name: 'Asistente', of: (s) => s.assistant, label: (v) => ASSISTANT_NAMES[v] || v }],
  sorts: [{ id: 'date', name: 'Más recientes', cmp: byDate((s) => s.started) }, { id: 'min', name: 'Más largas', cmp: (a, b) => (b.minutes || 0) - (a.minutes || 0) }, { id: 'issue', name: 'Ticket', cmp: byName((s) => s.issue) }],
};
const PR_LIST = {
  noun: ['branch', 'branches'], placeholder: 'Buscar un ticket o una branch', text: (r) => [r.issue, r.title, r.branch],
  filters: [{ id: 'state', name: 'Estado', of: (r) => (r.prs?.length ? r.prs.map((x) => x.state) : 'none'), label: (v) => ({ OPEN: 'Open', MERGED: 'Merged', CLOSED: 'Closed', pending: 'Falta abrirlo', none: 'Sin pull request' })[v] || v }],
  sorts: [{ id: 'issue', name: 'Ticket', cmp: byName((r) => r.issue) }, { id: 'branch', name: 'Branch', cmp: byName((r) => r.branch) }],
};
const REVIEW_LIST = { noun: ['revisión', 'revisiones'], placeholder: 'Buscar una revisión', text: (r) => [r.title, r.file], sorts: [{ id: 'date', name: 'Más recientes', cmp: (a, b) => b.file.localeCompare(a.file) }, { id: 'name', name: 'Título', cmp: byName((r) => r.title) }] };
const EVAL_LIST = {
  noun: ['evaluación', 'evaluaciones'], placeholder: 'Buscar una evaluación', text: (e) => [e.name, e.description, e.target],
  filters: [{ id: 'state', name: 'Resultado', of: (e) => (!e.last ? 'never' : e.last.passed === e.last.total ? 'ok' : 'bad'), label: (v) => ({ ok: 'Pasan todos', bad: 'Con fallos', never: 'Sin ejecutar' })[v] }],
  sorts: [{ id: 'name', name: 'Nombre', cmp: byName() }],
};

const tokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n || 0));
const money = (t) => (t.cost ? `${t.costKnown ? '' : '≥ '}${t.cost.toFixed(2)} $` : t.costKnown ? '0 $' : 'sin datos');

function Sessions({ p }) {
  const st = useLoad(() => p.api.get('/sessions?limit=100'), [p.id]);
  const resume = (s) => attempt(async () => showTerminal(await p.api.post(`/sessions/${s.id}/resume`, termSize())));
  return html`<${Loaded} from=${st} rows=${4} height=${56}>${(list) => (!list.length ? html`<${Empty} title="Aún no hay sesiones" actions=${html`<${Btn} kind="primary" icon="board" href=${href('planner')}>Ir al planner<//>`}>Cuando trabajes en un ticket con un asistente, aquí queda cuánto duró, qué commits hizo y lo que costó. Y se puede retomar.<//>`
    : html`<${Rows} id="sessions" items=${list} opts=${SESSION_LIST}>${(s) => html`<li key=${s.id}><${AssistantMark} id=${s.assistant} size=${30} /><div class="grow"><b><a href=${href('planner', `issue/${s.issue}`)}>${s.issue}</a> · ${s.title}</b><small>${ago(s.started)}${s.minutes ? ` · ${s.minutes} min` : ''}${s.commits?.length ? ` · ${plural(s.commits.length, 'commit')}` : ''}${s.usage ? ` · ${tokens(s.usage.input + s.usage.output)} tokens${s.usage.cost != null ? ` · ${s.usage.cost.toFixed(2)} $` : ''}` : ''}</small></div>${!s.ended && html`<${Tag} kind="ok">en marcha<//>`}${s.resume && html`<${Btn} size="sm" icon="play" onClick=${() => resume(s)}>Seguir<//>`}</li>`}<//>`)}<//>`;
}

function Usage({ p }) {
  const [days, setDays] = useState('30'), st = useLoad(() => p.api.get(`/usage?days=${days === 'all' ? 0 : days}`), [p.id, days]);
  return html`<div class="toolbar"><span class="grow" /><${Seg} label="Periodo" value=${days} onChange=${setDays} options=${[{ id: '7', name: '7 días' }, { id: '30', name: '30 días' }, { id: 'all', name: 'Todo' }]} /></div>
    <${Loaded} from=${st} rows=${2} height=${90}>${(u) => { const t = u.total; return html`
      <div class="tiles">${[['Sesiones', t.sessions], ['Horas', (t.minutes / 60).toFixed(1)], ['Tokens', tokens(t.input + t.output)], ['Coste', money(t)]].map(([k, v]) => html`<div key=${k} class="tile"><small>${k}</small><b>${v}</b></div>`)}</div>
      ${t.sessions > 0 && html`<${Card} icon="chart" title="Minutos de trabajo por día"><${DayBars} byDay=${u.byDay} days=${days === 'all' ? 0 : +days} label="Minutos de trabajo con IA por día" value=${(v) => v.minutes} say=${(v) => `${v.minutes} min en ${plural(v.sessions, 'sesión', 'sesiones')}`} /><//>`}
      <div class="halves">${[['Por asistente', u.byAssistant, (k) => html`<${AssistantMark} id=${k} size=${22} />`, (k) => who(k)], ['Por ticket', u.byIssue, () => html`<${Icon} name="ticket" />`, (k) => (/-\d+$/.test(k) ? html`<a href=${href('planner', `issue/${k}`)}>${k}${u.titles?.[k] ? ` · ${u.titles[k]}` : ''}</a>` : k)]].map(([title, map, mark, name]) => html`<${Card} key=${title} title=${title}>${Object.keys(map).length ? html`<ul class="rows">${Object.entries(map).sort((a, b) => b[1].minutes - a[1].minutes).slice(0, 12).map(([k, v]) => html`<li key=${k}>${mark(k)}<div class="grow"><b>${name(k)}</b><small>${plural(v.sessions, 'sesión', 'sesiones')} · ${v.minutes} min · ${tokens(v.input + v.output)} tokens</small></div><span class="muted small">${money(v)}</span></li>`)}</ul>` : html`<p class="muted">Sin datos en este periodo.</p>`}<//>`)}</div>
      <p class="muted small">El coste se calcula con los tokens que informa cada asistente y los precios públicos de sus modelos. Es orientativo.</p>`; }}<//>`;
}

/* ---------- Registro: lo que han hecho la IA y las personas, día a día ---------- */
const EVENTS = { tool: ['tool', 'Herramienta'], prompt: ['chat', 'Mensaje'], waiting: ['alert', 'Espera'], 'turn-end': ['check', 'Fin de turno'], 'session-start': ['play', 'Sesión'], 'session-end': ['stop', 'Cierre'], commit: ['commit', 'Commit'] };
const who = (id) => ASSISTANT_NAMES[id] || (id ? id[0].toUpperCase() + id.slice(1) : 'IA');
const sameDay = (a, b) => a.toDateString() === b.toDateString();
function dayLabel(iso) {
  const d = new Date(iso);
  if (sameDay(d, new Date())) return 'Hoy';
  if (sameDay(d, new Date(Date.now() - 864e5))) return 'Ayer';
  return d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
}
const hour = (iso) => new Date(iso).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const Person = ({ name, size = 28 }) => html`<span title=${name}><${Photo} name=${name || '?'} size=${size} /></span>`;
function says(e) {
  if (e.event === 'tool') return html`usó <b class="mono">${e.tool}</b>`;
  if (e.event === 'prompt') return 'recibió un mensaje';
  if (e.event === 'waiting') return 'te esperaba';
  if (e.event === 'turn-end') return 'terminó su turno';
  if (e.event === 'session-start') return 'empezó una sesión';
  if (e.event === 'session-end') return 'cerró la sesión';
  if (e.event === 'commit') return e.by === 'ai' ? `hizo un commit${e.source === 'coauthor' ? ' en coautoría' : e.source === 'git-ai' ? ` (${e.ai} de ${e.added} líneas de IA)` : ''}` : 'hizo un commit';
  return e.event;
}

function Log({ p }) {
  const [f, setF] = useState({ q: '', by: '', assistant: '', event: '', days: '7' });
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setF((x) => (x.q === q ? x : { ...x, q })), 250); return () => clearTimeout(t); }, [q]);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const st = useLoad(() => p.api.get(`/activity/log?${qs}`), [p.id, qs]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const filtered = f.q || f.by || f.assistant || f.event, reset = () => { setQ(''); setF((x) => ({ q: '', by: '', assistant: '', event: '', days: x.days })); };
  const used = new Set(p.data.assistants.filter((a) => a.active || a.installed).map((a) => a.id));
  const groups = (items) => items.reduce((acc, e) => { const k = new Date(e.at).toDateString(); const g = acc.find((x) => x[0] === k); if (g) g[1].push(e); else acc.push([k, [e]]); return acc; }, []);
  return html`
    <${ListBar} q=${q} onSearch=${setQ} placeholder="Buscar en ficheros, órdenes, mensajes y commits" count=${st.data && plural(st.data.total, 'evento')} onClear=${filtered && reset}
      filters=${[
        { id: 'by', name: 'Quién', all: 'Todos', seg: true, value: f.by, options: [{ v: 'ai', label: 'IA' }, { v: 'human', label: 'Personas' }], pick: (v) => setF((x) => ({ ...x, by: v, assistant: v === 'human' ? '' : x.assistant })) },
        f.by !== 'human' && { id: 'assistant', name: 'Asistente', all: 'Todos los asistentes', value: f.assistant, options: Object.entries(ASSISTANT_NAMES).filter(([id]) => used.has(id) || id === f.assistant).map(([id, n]) => ({ v: id, label: n })), pick: (v) => set('assistant', v) },
        { id: 'event', name: 'Tipo', value: f.event, options: Object.entries(EVENTS).map(([id, [icon, n]]) => ({ v: id, label: n, icon })), pick: (v) => set('event', v) }].filter(Boolean)}
      end=${html`<${Seg} label="Periodo" value=${f.days} onChange=${(v) => set('days', v)} options=${[{ id: '1', name: 'Hoy' }, { id: '7', name: '7 días' }, { id: '30', name: '30 días' }]} />`} />
    <${Loaded} from=${st} rows=${6} height=${46}>${(d) => (!d.items.length ? html`<${Empty} small icon="history" title=${filtered ? 'Nada con estos filtros' : 'Sin actividad en este periodo'} actions=${filtered && html`<${Btn} onClick=${reset}>Quitar los filtros<//>`}>${filtered ? 'Prueba con otro texto u otro periodo.' : 'Aquí aparece lo que hacen los asistentes (cada herramienta, mensaje y espera) y los commits de la IA y de las personas.'}<//>`
      : html`<div class="timeline">${groups(d.items).map(([k, items]) => html`<section key=${k}><h3>${dayLabel(items[0].at)} <span class="muted">· ${plural(items.length, 'evento')}</span></h3>
        <ul class="rows boxed">${items.map((e, i) => html`<li key=${i} class=${cx('event', `ev-${e.event}`)}>
          <time class="ev-time" datetime=${e.at}>${hour(e.at)}</time>
          ${e.by === 'human' ? html`<${Person} name=${e.author} />` : html`<${AssistantMark} id=${e.assistant} size=${28} />`}
          <div class="grow ev-body"><span><b>${e.by === 'human' ? e.author || 'Una persona' : who(e.assistant)}</b> ${says(e)}${e.target ? html` <code title=${e.target}>${e.target}</code>` : ''}</span>${e.text && html`<small class="ev-text">${e.event === 'prompt' ? `«${e.text}»` : e.text}</small>`}</div>
          ${e.event === 'commit' && html`<span class="ev-lines mono"><span class="ok">+${e.added}</span> <span class="err">−${e.removed}</span></span>`}
          <${Tag} icon=${(EVENTS[e.event] || ['activity'])[0]}>${(EVENTS[e.event] || [0, e.event])[1]}<//>
        </li>`)}</ul></section>`)}${d.total > d.items.length && html`<p class="muted small">Se ven los ${d.items.length} más recientes de ${d.total}. Acota con el buscador o los filtros.</p>`}</div>`)}<//>`;
}

/* ---------- Código: cuánto ha escrito la IA y cuánto las personas ---------- */
const num = (n) => Number(n || 0).toLocaleString('es');
const SOURCE = { 'git-ai': ['ok', 'Git AI'], session: ['accent', 'sesión'], coauthor: ['', 'coautoría'], bot: ['', 'bot'], human: ['', 'persona'] };
const Split = ({ ai, human }) => { const t = ai + human || 1; return html`<span class="ratio" title=${`${num(ai)} de IA · ${num(human)} de personas`}><i class="ai" style=${`width:${(ai / t) * 100}%`} /><i class="human" style=${`width:${(human / t) * 100}%`} /></span>`; };

function Code({ p }) {
  const [days, setDays] = useState('90');
  const st = useLoad(() => p.api.get(`/activity/code?days=${days}`), [p.id, days]);
  const cfg = useLoad(() => p.api.get('/activity/settings'), [p.id]);
  const gitAi = cfg.data?.gitAi;
  return html`<div class="toolbar"><p class="muted grow">Líneas añadidas en los repositorios del proyecto, de la IA y de las personas.</p><${Seg} label="Periodo" value=${days} onChange=${setDays} options=${[{ id: '30', name: '30 días' }, { id: '90', name: '90 días' }, { id: '365', name: 'Un año' }]} /></div>
    <${Loaded} from=${st} rows=${3} height=${90}>${(a) => {
      const t = a.total;
      if (!t.commits) return html`<${Empty} icon="commit" title="Sin commits en este periodo">Cuando haya commits en el proyecto o en sus repositorios, aquí verás cuánto código ha escrito la IA y cuánto las personas.<//>`;
      const pct = t.added ? Math.round((t.ai / t.added) * 100) : 0;
      // Todos los días del periodo, también los que no tienen commits, para ver el ritmo.
      const daysList = [];
      for (let i = Math.min(Number(days), 365) - 1; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; daysList.push([k, a.byDay[k] || { ai: 0, human: 0 }]); }
      const max = Math.max(1, ...daysList.map(([, v]) => v.ai + v.human));
      return html`
        ${!a.notes && html`<${Note} kind="info" title=${gitAi?.installed ? 'Git AI está instalado' : 'Cifras estimadas'} actions=${!gitAi?.installed && html`<${Btn} size="sm" icon="download" href="/services/catalogo">Instalar Git AI<//>`}>${gitAi?.installed ? 'Registrará qué líneas escribe la IA a partir de los próximos commits. Hasta entonces, se estima por commits enteros.' : 'Se atribuye a la IA el commit entero cuando lo hizo un asistente (sesiones del planner o coautoría). Con Git AI se sabe exactamente qué líneas escribió cada uno.'}<//>`}
        <div class="tiles">
          <div class="tile"><small>Líneas de la IA</small><b>${num(t.ai)}</b><span class="muted small">${pct} % del total</span></div>
          <div class="tile"><small>Líneas de personas</small><b>${num(t.human)}</b><span class="muted small">${100 - pct} % del total</span></div>
          <div class="tile"><small>Commits con IA</small><b>${t.aiCommits} de ${t.commits}</b><span class="muted small">${plural(a.repos.length, 'repositorio')}</span></div>
          <div class="tile"><small>Precisión</small><b>${t.exact ? 'Exacta' : 'Estimada'}</b><span class="muted small">${t.exact ? `${num(t.exact)} líneas con Git AI` : 'por commits enteros'}</span></div>
        </div>
        <${Card} icon="chart" title="Líneas por día" actions=${html`<span class="legend"><i class="ai" />IA<i class="human" />Personas</span>`}>
          <div class="stack-bars" role="img" aria-label=${`${num(t.ai)} líneas de IA y ${num(t.human)} de personas en ${daysList.length} días`}>${daysList.map(([d, v]) => html`<div key=${d} class="col" title=${`${d}: ${num(v.ai)} de IA · ${num(v.human)} de personas`}><i class="ai" style=${`height:${(v.ai / max) * 100}%`} /><i class="human" style=${`height:${(v.human / max) * 100}%`} /></div>`)}</div>
        <//>
        <div class="halves">
          <${Card} icon="bot" title="Por asistente">${Object.keys(a.byAssistant).length ? html`<ul class="rows">${Object.entries(a.byAssistant).sort((x, y) => y[1].lines - x[1].lines).map(([id, v]) => html`<li key=${id}><${AssistantMark} id=${id} size=${28} /><div class="grow"><b>${who(id)}</b><small>${plural(v.commits, 'commit')}${Object.keys(v.models).length ? ` · ${Object.entries(v.models).sort((x, y) => y[1] - x[1]).map(([m]) => m).join(', ')}` : ''}</small></div><span class="mono">${num(v.lines)}</span></li>`)}</ul>` : html`<p class="muted">Ningún commit de IA en este periodo.</p>`}<//>
          <${Card} icon="user" title="Por persona">${html`<ul class="rows">${Object.entries(a.byAuthor).sort((x, y) => y[1].ai + y[1].human - (x[1].ai + x[1].human)).slice(0, 12).map(([name, v]) => html`<li key=${name}><${Person} name=${name} /><div class="grow"><b>${name}</b><small>${plural(v.commits, 'commit')} · ${num(v.ai + v.human)} líneas</small><${Split} ai=${v.ai} human=${v.human} /></div></li>`)}</ul>`}<//>
        </div>
        ${a.files.length > 0 && html`<${Card} icon="file" title="Ficheros con más código de IA"><ul class="rows">${a.files.map((f) => html`<li key=${f.file}><code class="grow ellipsis" title=${f.file}>${f.file}</code><${Split} ai=${f.ai} human=${f.human} /><span class="mono small nowrap">${num(f.ai)} / ${num(f.ai + f.human)}</span></li>`)}</ul><//>`}
        <${Card} icon="commit" title="Commits recientes"><ul class="rows">${a.commits.slice(0, 30).map((c) => html`<li key=${c.sha}>${c.ai ? html`<${AssistantMark} id=${c.assistant} size=${26} />` : html`<${Person} name=${c.author} size=${26} />`}<div class="grow"><b>${c.subject}</b><small><span class="mono">${c.short}</span>${c.repo !== 'proyecto' ? ` · ${c.repo}` : ''} · ${c.author} · ${ago(c.date)}</small></div><span class="ev-lines mono"><span class="ok">+${c.added}</span></span><${Tag} kind=${SOURCE[c.source][0]}>${SOURCE[c.source][1]}<//></li>`)}</ul><//>`;
    }}<//>`;
}

const PR = { OPEN: ['ok', 'open'], MERGED: ['accent', 'merged'], CLOSED: ['', 'closed'], pending: ['warn', 'falta abrirlo'], empty: ['', 'sin commits'], error: ['danger', 'error'] };
function Prs({ p }) {
  const st = useLoad(() => p.api.w.get('/prs'), [p.id, p.ws]);
  const sync = () => attempt(async () => st.set(await p.api.w.get('/prs?refresh=1')), 'Estado de los pull requests actualizado');
  const make = (r, draft) => attempt(async () => { await p.api.w.post(`/prs/${enc(r.issue)}`, { draft }); await st.reload(); }, 'Pull request creado');
  return html`<div class="toolbar"><p class="muted grow">Las branches de los tickets y sus pull requests. Al hacer merge, el ticket pasa solo a «Hecho».</p><${Btn} icon="refresh" onClick=${sync}>Consultar en GitHub<//></div>
    <${Loaded} from=${st} rows=${3} height=${56}>${(list) => (!list.length ? html`<${Empty} small icon="pr" title="Ninguna branch de ticket">Aparecen al trabajar en un ticket con «Trabajar en una branch del ticket».<//>`
      : html`<${Rows} id="prs" items=${list} opts=${PR_LIST}>${(r) => html`<li key=${r.issue}><${Icon} name="pr" /><div class="grow"><b><a href=${href('planner', `issue/${r.issue}`)}>${r.issue}</a> · ${r.title}</b><small class="mono">${r.branch}</small></div>
        ${(r.prs || []).map((x, i) => html`<span key=${i} class="facts">${x.url ? html`<a href=${x.url} target="_blank" rel="noopener"><${Tag} kind=${(PR[x.state] || PR.OPEN)[0]}>${x.repo !== '.' ? `${x.repo} · ` : ''}${x.number ? `#${x.number} ` : ''}${(PR[x.state] || [0, x.state])[1]}<//></a>` : html`<${Tag} kind=${(PR[x.state] || PR.error)[0]} title=${x.note}>${(PR[x.state] || [0, x.state])[1]}<//>`}</span>`)}
        ${!(r.prs || []).some((x) => x.url) && html`<${Btn} size="sm" onClick=${() => make(r, false)}>Abrir pull request<//>`}</li>`}<//>`)}<//>`;
}

function Review({ p, file, close }) {
  const st = useLoad(() => p.api.get(`/reviews/${enc(file)}`), []);
  return html`<${Dialog} side width=${760} icon="eye" title=${file.slice(11, -3)} onClose=${() => close()}><${Loaded} from=${st} rows=${2} height=${140}>${(r) => html`<div class="paper"><${Markdown} text=${r.content} /></div>`}<//><//>`;
}
function Reviews({ p }) {
  const st = useLoad(() => p.api.get('/reviews'), [p.id]);
  const run = async () => {
    const v = await form({ title: 'Revisión con IA', icon: 'eye', submit: 'Revisar', intro: 'Un asistente revisa los cambios buscando errores, riesgos y desviaciones de las reglas del proyecto, y deja un informe.', fields: [{ name: 'what', label: 'Qué revisar', type: 'choice', value: 'changes', options: [{ value: 'changes', label: 'Mis cambios', hint: 'Lo que aún no está en un commit', icon: 'edit' }, { value: 'staged', label: 'Lo preparado', hint: 'Lo que entra en el próximo commit', icon: 'check' }, { value: 'issue', label: 'La branch de un ticket', hint: 'Frente a la branch principal', icon: 'ticket' }] }, { name: 'issue', label: 'Ticket', placeholder: 'TALL-12', when: (x) => x.what === 'issue', required: true }, { name: 'commentPr', label: 'Comentar el resultado en su pull request', type: 'checkbox', when: (x) => x.what === 'issue' }, assistantField()], onSubmit: (x) => x });
    if (!v) return;
    await withAssistant(v.assistant, async () => {
      const r = await runDialog({ title: 'Revisión con IA', icon: 'eye', okText: 'Revisión lista', run: (onLine) => p.api.w.stream('/review', { assistant: v.assistant, staged: v.what === 'staged', issue: v.what === 'issue' ? v.issue.trim() : undefined, commentPr: v.commentPr }, onLine), actions: (end) => end.file && html`<${Btn} kind="primary" onClick=${() => open(Review, { p, file: end.file })}>Ver el informe<//>` });
      await st.reload();
      return r;
    });
  };
  return html`<div class="toolbar"><p class="muted grow">Informes de revisión hechos por la IA. Se guardan en <code>.necodemicon/reviews</code>.</p><${Btn} kind="primary" icon="eye" onClick=${run}>Nueva revisión<//></div>
    <${Loaded} from=${st} rows=${3} height=${50}>${(list) => (!list.length ? html`<${Empty} small icon="eye" title="Sin revisiones">Pide una antes de un commit o de abrir un pull request.<//>` : html`<${Rows} id="reviews" items=${list} opts=${REVIEW_LIST}>${(r) => html`<li key=${r.file}><${Icon} name="file" /><button type="button" class="grow linkish" onClick=${() => open(Review, { p, file: r.file })}><b>${r.title}</b><small>${r.date}</small></button></li>`}<//>`)}<//>`;
}

function Eval({ p, name, close }) {
  const st = useLoad(() => p.api.get(`/evals/${enc(name)}`), []), [edit, setEdit] = useState(false);
  const run = async () => { const v = await form({ title: `Ejecutar ${name}`, icon: 'flask', submit: 'Ejecutar', fields: [assistantField()], onSubmit: (x) => x }); if (v) await withAssistant(v.assistant, async () => { const r = await runDialog({ title: `Evaluación ${name}`, icon: 'flask', okText: 'Todos los casos pasan', failText: 'Hay casos que fallan', run: (onLine) => p.api.w.stream(`/evals/${enc(name)}/run`, { assistant: v.assistant }, onLine) }); await st.reload(); return r; }); };
  return html`<${Dialog} side width=${760} icon="flask" title=${name} onClose=${() => close()} foot=${html`<${Btn} icon="edit" onClick=${() => setEdit(!edit)}>${edit ? 'Ver resultados' : 'Editar los casos'}<//><span class="grow" /><${Btn} kind="primary" icon="play" onClick=${run}>Ejecutar<//>`}>
    <${Loaded} from=${st} rows=${3} height=${60}>${(e) => (edit ? html`<${Editor} value=${e.yaml} label="Casos de la evaluación" hint="YAML" onSave=${async (yaml) => { await p.api.put(`/evals/${enc(name)}`, { yaml }); await st.reload(); }} />` : html`
      ${e.changes.length > 0 && html`<${Note} kind="warn" title="Cambios respecto a la ejecución anterior">${e.changes.map((c) => html`<div key=${c.case}>${c.case}: ${c.from ? 'pasaba' : 'fallaba'} → ${c.to ? 'pasa' : 'falla'}${c.hashChanged ? ' (cambió la configuración)' : ''}${c.assistantChanged ? ' (otro asistente)' : ''}</div>`)}<//>`}
      ${!e.runs.length ? html`<p class="muted">Aún no se ha ejecutado. Tiene ${plural(e.cases.length, 'caso')}.</p>` : html`<ul class="rows">${e.runs.slice().reverse().slice(0, 15).map((r) => html`<li key=${r.started}><${Icon} name=${r.passed === r.total ? 'check' : 'alert'} class=${r.passed === r.total ? 'ok' : 'warn'} /><div class="grow"><b>${r.passed} de ${r.total}</b><small>${ago(r.started)} · ${r.assistant} · configuración ${r.hash}</small></div></li>`)}</ul>`}`)}<//>
  <//>`;
}
function Evals({ p }) {
  const st = useLoad(() => p.api.get('/evals'), [p.id]);
  const create = async () => { const v = await form({ title: 'Nueva evaluación', icon: 'flask', submit: 'Crear', intro: 'Casos con lo que se le pide al asistente y lo que debe cumplir la respuesta, para saber si un cambio en las reglas o los agentes lo mejora o lo empeora. Sin IA de juez: se comprueba con reglas.', fields: [{ name: 'name', label: 'Nombre', required: true, mono: true, placeholder: 'respuestas-api' }, { name: 'target', label: 'Qué se evalúa', placeholder: 'agente o prompt (opcional)' }, st.data.examples.length > 0 && { name: 'example', label: 'Empezar desde un ejemplo', type: 'select', options: [{ value: '', label: 'Vacía' }, ...st.data.examples.map((x) => ({ value: x.name || x, label: x.description || x.name || x }))] }], onSubmit: (x) => p.api.post('/evals', x).then(() => x) }); if (v) { await st.reload(); void open(Eval, { p, name: v.name }); } };
  return html`<div class="toolbar"><p class="muted grow">Comprueban que los asistentes siguen respondiendo bien cuando cambias reglas, agentes o modelos.</p><${Btn} kind="primary" icon="plus" onClick=${create}>Nueva evaluación<//></div>
    <${Loaded} from=${st} rows=${3} height=${50}>${(d) => (!d.items.length ? html`<${Empty} small icon="flask" title="Sin evaluaciones">Crea una con unos pocos casos y ejecútala después de cada cambio importante.<//>` : html`<${Rows} id="evals" items=${d.items} opts=${EVAL_LIST}>${(e) => html`<li key=${e.name}><${Icon} name="flask" /><button type="button" class="grow linkish" onClick=${async () => { await open(Eval, { p, name: e.name }); await st.reload(); }}><b>${e.name}</b><small>${e.description || e.target || ''} · ${plural(e.cases, 'caso')}</small></button>${e.last ? html`<${Tag} kind=${e.last.passed === e.last.total ? 'ok' : 'warn'}>${e.last.passed}/${e.last.total}<//>` : html`<${Tag}>sin ejecutar<//>`}</li>`}<//>`)}<//>`;
}

const TABS = [{ id: 'log', name: 'Registro', icon: 'history' }, { id: 'code', name: 'Código', icon: 'code' }, { id: 'sessions', name: 'Sesiones', icon: 'ticket' }, { id: 'usage', name: 'Uso y coste', icon: 'chart' }, { id: 'prs', name: 'Pull requests', icon: 'pr' }, { id: 'reviews', name: 'Revisiones', icon: 'eye' }, { id: 'evals', name: 'Evaluaciones', icon: 'flask' }];
const VIEWS = { log: Log, code: Code, sessions: Sessions, usage: Usage, prs: Prs, reviews: Reviews, evals: Evals };

export function activity({ route, p }) {
  const tab = VIEWS[route.sub[0]] ? route.sub[0] : 'log';
  const View = VIEWS[tab];
  return html`<div class="page wide">
    <${PageHead} title="Actividad" icon="activity" desc="Qué han hecho la IA y las personas en este proyecto, cuánto código ha escrito cada una, lo que ha costado y con qué calidad.">
      <${Btn} icon="office" href=${href('office')}>Ver la oficina<//>
    <//>
    <${Tabs} value=${tab} href=${(id) => href('activity', id === 'log' ? '' : id)} tabs=${TABS} />
    <${View} p=${p} />
  </div>`;
}
