// Actividad: sesiones de IA, lo que han costado, pull requests de los tickets, revisiones y evaluaciones.
import { html, useEffect, useState, ago, plural } from '../lib.js';
import { enc } from '../api.js';
import { AssistantMark, Icon } from '../icons.js';
import { Btn, Card, Dialog, Empty, Loaded, Note, PageHead, Seg, Tabs, Tag, attempt, form, open, runDialog, useLoad } from '../ui.js';
import { href, withAssistant } from '../state.js';
import { showTerminal, termSize } from '../terminal.js';
import { assistantField } from '../dialogs.js';
import { Markdown } from '../md.js';
import { Editor } from '../editor.js';

const tokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n || 0));
const money = (t) => (t.cost ? `${t.costKnown ? '' : '≥ '}${t.cost.toFixed(2)} $` : t.costKnown ? '0 $' : 'sin datos');

function Sessions({ p }) {
  const st = useLoad(() => p.api.get('/sessions?limit=100'), [p.id]);
  const resume = (s) => attempt(async () => showTerminal(await p.api.post(`/sessions/${s.id}/resume`, termSize())));
  return html`<${Loaded} from=${st} rows=${4} height=${56}>${(list) => (!list.length ? html`<${Empty} title="Aún no hay sesiones" actions=${html`<${Btn} kind="primary" icon="board" href=${href('planner')}>Ir al planner<//>`}>Cuando trabajes en un ticket con un asistente, aquí queda cuánto duró, qué commits hizo y lo que costó. Y se puede retomar.<//>`
    : html`<ul class="rows boxed">${list.map((s) => html`<li key=${s.id}><${AssistantMark} id=${s.assistant} size=${30} /><div class="grow"><b><a href=${href('planner', `issue/${s.issue}`)}>${s.issue}</a> · ${s.title}</b><small>${ago(s.started)}${s.minutes ? ` · ${s.minutes} min` : ''}${s.commits?.length ? ` · ${plural(s.commits.length, 'commit')}` : ''}${s.usage ? ` · ${tokens(s.usage.input + s.usage.output)} tokens${s.usage.cost != null ? ` · ${s.usage.cost.toFixed(2)} $` : ''}` : ''}</small></div>${!s.ended && html`<${Tag} kind="ok">en marcha<//>`}${s.resume && html`<${Btn} size="sm" icon="play" onClick=${() => resume(s)}>Seguir<//>`}</li>`)}</ul>`)}<//>`;
}

function Usage({ p }) {
  const [days, setDays] = useState('30'), st = useLoad(() => p.api.get(`/usage?days=${days === 'all' ? 0 : days}`), [p.id, days]);
  return html`<div class="toolbar"><span class="grow" /><${Seg} label="Periodo" value=${days} onChange=${setDays} options=${[{ id: '7', name: '7 días' }, { id: '30', name: '30 días' }, { id: 'all', name: 'Todo' }]} /></div>
    <${Loaded} from=${st} rows=${2} height=${90}>${(u) => { const t = u.total, daysList = Object.entries(u.byDay).sort(), max = Math.max(1, ...daysList.map(([, v]) => v.minutes)); return html`
      <div class="tiles">${[['Sesiones', t.sessions], ['Horas', (t.minutes / 60).toFixed(1)], ['Tokens', tokens(t.input + t.output)], ['Coste', money(t)]].map(([k, v]) => html`<div key=${k} class="tile"><small>${k}</small><b>${v}</b></div>`)}</div>
      ${daysList.length > 0 && html`<${Card} icon="chart" title="Minutos de trabajo por día"><div class="bars">${daysList.map(([d, v]) => html`<i key=${d} style=${`height:${Math.max(4, (v.minutes / max) * 100)}%`} title=${`${d}: ${v.minutes} min · ${plural(v.sessions, 'sesión', 'sesiones')}`} />`)}</div><//>`}
      <div class="halves">${[['Por asistente', u.byAssistant, (k) => html`<${AssistantMark} id=${k} size=${22} />`], ['Por ticket', u.byIssue, () => html`<${Icon} name="ticket" />`]].map(([title, map, mark]) => html`<${Card} key=${title} title=${title}>${Object.keys(map).length ? html`<ul class="rows">${Object.entries(map).sort((a, b) => b[1].minutes - a[1].minutes).slice(0, 12).map(([k, v]) => html`<li key=${k}>${mark(k)}<div class="grow"><b>${k}</b><small>${plural(v.sessions, 'sesión', 'sesiones')} · ${v.minutes} min · ${tokens(v.input + v.output)} tokens</small></div><span class="muted small">${money(v)}</span></li>`)}</ul>` : html`<p class="muted">Sin datos en este periodo.</p>`}<//>`)}</div>
      <p class="muted small">El coste se calcula con los tokens que informa cada asistente y los precios públicos de sus modelos. Es orientativo.</p>`; }}<//>`;
}

const PR = { OPEN: ['ok', 'abierto'], MERGED: ['accent', 'fusionado'], CLOSED: ['', 'cerrado'], pending: ['warn', 'falta abrirlo'], empty: ['', 'sin commits'], error: ['danger', 'error'] };
function Prs({ p }) {
  const st = useLoad(() => p.api.w.get('/prs'), [p.id, p.ws]);
  const sync = () => attempt(async () => st.set(await p.api.w.get('/prs?refresh=1')), 'Estado de los pull requests actualizado');
  const make = (r, draft) => attempt(async () => { await p.api.w.post(`/prs/${enc(r.issue)}`, { draft }); await st.reload(); }, 'Pull request creado');
  return html`<div class="toolbar"><p class="muted grow">Las ramas de los tickets y sus pull requests. Al fusionarse, el ticket pasa solo a «Hecho».</p><${Btn} icon="refresh" onClick=${sync}>Consultar en GitHub<//></div>
    <${Loaded} from=${st} rows=${3} height=${56}>${(list) => (!list.length ? html`<${Empty} small icon="pr" title="Ninguna rama de ticket">Aparecen al trabajar en un ticket con «Trabajar en una rama del ticket».<//>`
      : html`<ul class="rows boxed">${list.map((r) => html`<li key=${r.issue}><${Icon} name="pr" /><div class="grow"><b><a href=${href('planner', `issue/${r.issue}`)}>${r.issue}</a> · ${r.title}</b><small class="mono">${r.branch}</small></div>
        ${(r.prs || []).map((x, i) => html`<span key=${i} class="facts">${x.url ? html`<a href=${x.url} target="_blank" rel="noopener"><${Tag} kind=${(PR[x.state] || PR.OPEN)[0]}>${x.repo !== '.' ? `${x.repo} · ` : ''}${x.number ? `#${x.number} ` : ''}${(PR[x.state] || [0, x.state])[1]}<//></a>` : html`<${Tag} kind=${(PR[x.state] || PR.error)[0]} title=${x.note}>${(PR[x.state] || [0, x.state])[1]}<//>`}</span>`)}
        ${!(r.prs || []).some((x) => x.url) && html`<${Btn} size="sm" onClick=${() => make(r, false)}>Abrir pull request<//>`}</li>`)}</ul>`)}<//>`;
}

function Review({ p, file, close }) {
  const st = useLoad(() => p.api.get(`/reviews/${enc(file)}`), []);
  return html`<${Dialog} side width=${760} icon="eye" title=${file.slice(11, -3)} onClose=${() => close()}><${Loaded} from=${st} rows=${2} height=${140}>${(r) => html`<div class="paper"><${Markdown} text=${r.content} /></div>`}<//><//>`;
}
function Reviews({ p }) {
  const st = useLoad(() => p.api.get('/reviews'), [p.id]);
  const run = async () => {
    const v = await form({ title: 'Revisión con IA', icon: 'eye', submit: 'Revisar', intro: 'Un asistente revisa los cambios buscando errores, riesgos y desviaciones de las reglas del proyecto, y deja un informe.', fields: [{ name: 'what', label: 'Qué revisar', type: 'choice', value: 'changes', options: [{ value: 'changes', label: 'Mis cambios', hint: 'Lo que aún no está en un commit', icon: 'edit' }, { value: 'staged', label: 'Lo preparado', hint: 'Lo que entra en el próximo commit', icon: 'check' }, { value: 'issue', label: 'La rama de un ticket', hint: 'Frente a la rama principal', icon: 'ticket' }] }, { name: 'issue', label: 'Ticket', placeholder: 'TALL-12', when: (x) => x.what === 'issue', required: true }, { name: 'commentPr', label: 'Comentar el resultado en su pull request', type: 'checkbox', when: (x) => x.what === 'issue' }, assistantField()], onSubmit: (x) => x });
    if (!v) return;
    await withAssistant(v.assistant, async () => {
      const r = await runDialog({ title: 'Revisión con IA', icon: 'eye', okText: 'Revisión lista', run: (onLine) => p.api.w.stream('/review', { assistant: v.assistant, staged: v.what === 'staged', issue: v.what === 'issue' ? v.issue.trim() : undefined, commentPr: v.commentPr }, onLine), actions: (end) => end.file && html`<${Btn} kind="primary" onClick=${() => open(Review, { p, file: end.file })}>Ver el informe<//>` });
      await st.reload();
      return r;
    });
  };
  return html`<div class="toolbar"><p class="muted grow">Informes de revisión hechos por la IA. Se guardan en <code>.necodemicon/reviews</code>.</p><${Btn} kind="primary" icon="eye" onClick=${run}>Nueva revisión<//></div>
    <${Loaded} from=${st} rows=${3} height=${50}>${(list) => (!list.length ? html`<${Empty} small icon="eye" title="Sin revisiones">Pide una antes de un commit o de abrir un pull request.<//>` : html`<ul class="rows boxed">${list.map((r) => html`<li key=${r.file}><${Icon} name="file" /><button type="button" class="grow linkish" onClick=${() => open(Review, { p, file: r.file })}><b>${r.title}</b><small>${r.date}</small></button></li>`)}</ul>`)}<//>`;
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
    <${Loaded} from=${st} rows=${3} height=${50}>${(d) => (!d.items.length ? html`<${Empty} small icon="flask" title="Sin evaluaciones">Crea una con unos pocos casos y ejecútala después de cada cambio importante.<//>` : html`<ul class="rows boxed">${d.items.map((e) => html`<li key=${e.name}><${Icon} name="flask" /><button type="button" class="grow linkish" onClick=${async () => { await open(Eval, { p, name: e.name }); await st.reload(); }}><b>${e.name}</b><small>${e.description || e.target || ''} · ${plural(e.cases, 'caso')}</small></button>${e.last ? html`<${Tag} kind=${e.last.passed === e.last.total ? 'ok' : 'warn'}>${e.last.passed}/${e.last.total}<//>` : html`<${Tag}>sin ejecutar<//>`}</li>`)}</ul>`)}<//>`;
}

export function activity({ route, p }) {
  const tab = ['usage', 'prs', 'reviews', 'evals'].includes(route.sub[0]) ? route.sub[0] : 'sessions';
  useEffect(() => {}, [tab]);
  return html`<div class="page wide">
    <${PageHead} title="Actividad" desc="Qué ha hecho la IA en este proyecto, cuánto ha costado y con qué calidad." />
    <${Tabs} value=${tab} href=${(id) => href('activity', id === 'sessions' ? '' : id)} tabs=${[{ id: 'sessions', name: 'Sesiones', icon: 'history' }, { id: 'usage', name: 'Uso y coste', icon: 'chart' }, { id: 'prs', name: 'Pull requests', icon: 'pr' }, { id: 'reviews', name: 'Revisiones', icon: 'eye' }, { id: 'evals', name: 'Evaluaciones', icon: 'flask' }]} />
    ${tab === 'usage' ? html`<${Usage} p=${p} />` : tab === 'prs' ? html`<${Prs} p=${p} />` : tab === 'reviews' ? html`<${Reviews} p=${p} />` : tab === 'evals' ? html`<${Evals} p=${p} />` : html`<${Sessions} p=${p} />`}
  </div>`;
}
