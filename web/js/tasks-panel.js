// El botón «En marcha» de la barra superior y su panel: tareas, terminales y servicios que están funcionando, para verlos,
// entrar en ellos o pararlos. Las tareas terminadas se quedan debajo, con su salida.
import { html, useEffect, cx, ago, LOCAL } from './lib.js';
import { get, post, stream } from './api.js';
import { Icon } from './icons.js';
import { Btn, Dialog, Tag, attempt, open, runView, toast, useLoad } from './ui.js';
import { cancelTask, clearTasks, followTask, loadTasks, running, setPanel, tasks, whenTaskEnds } from './tasks.js';
import { closeTerminal, showTerminal, term } from './terminal.js';
import { enterService } from './containers.js';
import { titleOf } from './pieces.js';

const STATE = { running: ['accent', 'en marcha'], queued: ['', 'en cola'], ok: ['ok', 'terminada'], error: ['danger', 'ha fallado'], canceled: ['', 'cancelada'] };
export const openTask = (t) => runView({ title: t.title, icon: t.icon, id: t.id, started: Date.parse(t.started), run: (onLine) => followTask(t.id, onLine) });
whenTaskEnds((t) => { if (t.state !== 'canceled') toast(t.state === 'ok' ? `${t.title}: terminado` : `${t.title}: ${t.error}`, t.state === 'ok' ? 'ok' : 'error', { label: 'Ver', run: () => openTask(t) }); });

const took = (t) => { const s = Math.round((Date.parse(t.ended || new Date()) - Date.parse(t.started)) / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
function Row({ t, close }) {
  const [kind, label] = STATE[t.state] || ['', t.state], on = t.state === 'running';
  return html`<li class=${cx('task', `task-${t.state}`)}>
    <span class="task-ico">${on ? html`<span class="spin" />` : html`<${Icon} name=${t.state === 'ok' ? 'check' : t.state === 'error' ? 'alert' : t.icon} size=${16} />`}</span>
    <button type="button" class="grow task-main" title="Ver lo que hace" onClick=${() => { close(); openTask(t); }}>
      <b>${t.title}</b><small class="muted">${on || t.state === 'queued' ? t.last || 'Empezando…' : t.error || `${ago(t.ended)} · ${took(t)}`}</small></button>
    <${Tag} kind=${kind}>${on ? took(t) : label}<//>
    ${t.cancelable ? html`<${Btn} icon="stop" size="sm" title="Cancelar" aria-label=${`Cancelar ${t.title}`} onClick=${() => cancelTask(t.id)} />` : t.ended && html`<${Btn} icon="x" size="sm" title="Quitar de la lista" aria-label=${`Quitar ${t.title}`} onClick=${() => clearTasks(t.id)} />`}
  </li>`;
}
function Services({ close }) {
  const { base } = term.use(), st = useLoad(() => get(`${base}/services`), [base]), up = (st.data?.services || []).filter((s) => ['running', 'partial', 'restarting'].includes(s.state));
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void st.reload(); }, 6000); return () => clearInterval(t); }, [base]);
  const name = (s) => (s.kind === 'catalog' ? titleOf(s) : s.name);
  const stop = async (s) => { close(); await runView({ title: `Parar ${name(s)}`, icon: 'cube', autoClose: true, run: (onLine) => stream('POST', `${base}/services/run`, { id: s.id, action: 'stop' }, onLine) }); };
  if (!st.data) return html`<div class="skeleton" style="height: 48px" />`;
  if (!up.length) return null;
  return html`<section><h3 class="task-h">Servicios</h3><ul class="tasks">${up.map((s) => html`<li key=${s.id} class="task"><span class="task-ico"><i class=${cx('dot', s.health === 'unhealthy' ? 'dot-danger' : s.state === 'running' ? 'dot-ok' : 'dot-warn')} /></span>
    <div class="grow task-main"><b>${name(s)}</b><small class="muted">${s.scope === 'global' ? 'Global' : 'De este proyecto'}${s.containers?.length > 1 ? ` · ${s.running || 0} de ${s.containers.length} contenedores` : ''}${s.ports?.length ? ` · ${s.ports.slice(0, 3).join(', ')}` : ''}</small></div>
    ${s.url && html`<${Btn} size="sm" icon="external" href=${s.url} target="_blank" title="Abrir" aria-label=${`Abrir ${name(s)}`} />`}<${Btn} size="sm" icon="terminal" title="Entrar en su terminal" aria-label=${`Terminal de ${name(s)}`} onClick=${() => { close(); void enterService(s); }} /><${Btn} size="sm" icon="stop" title="Parar" aria-label=${`Parar ${name(s)}`} onClick=${() => stop(s)} /></li>`)}</ul></section>`;
}
/** Las webs de documentación del proyecto que están arrancadas. */
function Docs({ base }) {
  const st = useLoad(() => get(`${base}/docs/web`), [base]), up = Object.entries(st.data || {}).filter(([, w]) => ['installing', 'starting', 'running'].includes(w.state));
  return up.length > 0 && html`<section><h3 class="task-h">Webs de documentación</h3><ul class="tasks">${up.map(([id, w]) => html`<li key=${id} class="task"><span class="task-ico"><i class=${cx('dot', w.state === 'running' ? 'dot-ok' : 'dot-warn')} /></span>
    <div class="grow task-main"><b>${w.name}</b><small class="muted">${w.tool}${w.url ? ` · ${w.url}` : ' · arrancando…'}</small></div>
    ${w.url && LOCAL && html`<${Btn} size="sm" icon="external" href=${w.url} target="_blank" title="Abrir" aria-label=${`Abrir ${w.name}`} />`}<${Btn} size="sm" icon="stop" title="Parar" aria-label=${`Parar ${w.name}`} onClick=${async () => { await attempt(() => post(`${base}/docs/stop`, { set: id })); await st.reload(); }} /></li>`)}</ul></section>`;
}
function Panel({ close }) {
  const { list } = tasks.use(), live = running(list), past = list.filter((t) => t.ended), { tabs, base } = term.use(), terms = tabs.filter((t) => !t.exited);
  useEffect(() => { void loadTasks(); }, []);
  return html`<${Dialog} title="En marcha" icon="activity" side width=${480} onClose=${() => close()} foot=${past.length > 0 && html`<span class="grow" /><${Btn} kind="ghost" icon="trash" onClick=${() => attempt(() => clearTasks())}>Limpiar las terminadas<//>`}>
    <div class="running">
      <section><h3 class="task-h">Tareas</h3>${live.length ? html`<ul class="tasks">${live.map((t) => html`<${Row} key=${t.id} t=${t} close=${close} />`)}</ul>` : html`<p class="muted small">Ninguna ahora mismo. Las instalaciones, las descargas y todo lo que tarda sigue aquí aunque cierres su panel.</p>`}</section>
      ${terms.length > 0 && html`<section><h3 class="task-h">Terminales</h3><ul class="tasks">${terms.map((t) => html`<li key=${t.id} class="task"><span class="task-ico"><${Icon} name="terminal" size=${16} /></span><button type="button" class="grow task-main" onClick=${() => { close(); showTerminal(t); }}><b>${t.title}</b><small class="muted">${t.command || 'Abierta'}</small></button><${Btn} size="sm" icon="x" title="Cerrar" aria-label=${`Cerrar ${t.title}`} onClick=${() => closeTerminal(t.id)} /></li>`)}</ul></section>`}
      ${base.startsWith('/p/') && html`<${Docs} base=${base} />`}
      <${Services} close=${close} />
      ${past.length > 0 && html`<section><h3 class="task-h">Terminadas</h3><ul class="tasks">${past.map((t) => html`<${Row} key=${t.id} t=${t} close=${close} />`)}</ul></section>`}
    </div>
  <//>`;
}
export const openTasks = () => open(Panel);
setPanel(openTasks);

export function TasksButton() {
  const { list } = tasks.use(), live = running(list), failed = list.some((t) => t.state === 'error');
  useEffect(() => { void loadTasks(); const f = () => { if (!document.hidden) void loadTasks(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const title = live.length ? (live.length === 1 ? `${live[0].title} · en marcha` : `${live.length} tareas en marcha`) : 'En marcha: tareas, terminales y servicios';
  return html`<button type="button" class=${cx('icon-btn', 'task-toggle', live.length && 'on')} title=${title} aria-label=${title} onClick=${openTasks}>${live.length ? html`<span class="spin" />` : html`<${Icon} name="activity" />`}${live.length > 0 ? html`<b class="count">${live.length}</b>` : failed && html`<i class="alert-dot" />`}</button>`;
}
