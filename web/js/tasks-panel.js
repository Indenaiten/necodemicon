// El botón «Tareas» de la barra superior y su panel: lo que está en marcha, lo que ha terminado y su salida.
import { html, useEffect, cx, ago } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Dialog, Empty, Tag, attempt, open, runView, toast } from './ui.js';
import { cancelTask, clearTasks, followTask, loadTasks, running, tasks, whenTaskEnds } from './tasks.js';

const STATE = { running: ['accent', 'en marcha'], queued: ['', 'en cola'], ok: ['ok', 'terminada'], error: ['danger', 'ha fallado'], canceled: ['', 'cancelada'] };
export const openTask = (t) => runView({ title: t.title, icon: t.icon, id: t.id, started: Date.parse(t.started), run: (onLine) => followTask(t.id, onLine) });
whenTaskEnds((t) => { if (t.state !== 'canceled') toast(t.state === 'ok' ? `${t.title}: terminado` : `${t.title}: ${t.error}`, t.state === 'ok' ? 'ok' : 'error', { label: 'Ver', run: () => openTask(t) }); });

const took = (t) => { const s = Math.round((Date.parse(t.ended || new Date()) - Date.parse(t.started)) / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
function Row({ t, close }) {
  const [kind, label] = STATE[t.state] || ['', t.state], on = t.state === 'running';
  return html`<li class=${cx('task', `task-${t.state}`)}>
    <span class="task-ico">${on ? html`<span class="spin" />` : html`<${Icon} name=${t.state === 'ok' ? 'check' : t.state === 'error' ? 'alert' : t.icon} size=${16} />`}</span>
    <button type="button" class="grow task-main" onClick=${() => { close(); openTask(t); }}>
      <b>${t.title}</b><small class="muted">${on || t.state === 'queued' ? t.last || 'Empezando…' : t.error || `${ago(t.ended)} · ${took(t)}`}</small></button>
    <${Tag} kind=${kind}>${on ? took(t) : label}<//>
    ${t.cancelable ? html`<${Btn} icon="stop" size="sm" title="Cancelar" aria-label=${`Cancelar ${t.title}`} onClick=${() => cancelTask(t.id)} />` : t.ended && html`<${Btn} icon="x" size="sm" title="Quitar de la lista" aria-label=${`Quitar ${t.title}`} onClick=${() => clearTasks(t.id)} />`}
  </li>`;
}
function Panel({ close }) {
  const { list } = tasks.use(), live = running(list), past = list.filter((t) => t.ended);
  useEffect(() => { void loadTasks(); }, []);
  return html`<${Dialog} title="Tareas en segundo plano" icon="activity" side width=${460} onClose=${() => close()} foot=${past.length > 0 && html`<span class="grow" /><${Btn} kind="ghost" icon="trash" onClick=${() => attempt(() => clearTasks())}>Limpiar las terminadas<//>`}>
    ${!list.length ? html`<${Empty} small icon="activity" title="No hay nada en marcha">Las instalaciones, las descargas y todo lo que tarda sigue aquí aunque cierres su ventana.<//>` : html`
      ${live.length > 0 && html`<section><h3 class="task-h">En marcha</h3><ul class="tasks">${live.map((t) => html`<${Row} key=${t.id} t=${t} close=${close} />`)}</ul></section>`}
      ${past.length > 0 && html`<section><h3 class="task-h">Terminadas</h3><ul class="tasks">${past.map((t) => html`<${Row} key=${t.id} t=${t} close=${close} />`)}</ul></section>`}`}
  <//>`;
}
export const openTasks = () => open(Panel);

export function TasksButton() {
  const { list } = tasks.use(), live = running(list), failed = list.some((t) => t.state === 'error');
  useEffect(() => { void loadTasks(); const f = () => { if (!document.hidden) void loadTasks(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const title = live.length ? (live.length === 1 ? `${live[0].title} · en marcha` : `${live.length} tareas en marcha`) : 'Tareas en segundo plano';
  return html`<button type="button" class=${cx('icon-btn', 'task-toggle', live.length && 'on')} title=${title} aria-label=${title} onClick=${openTasks}>${live.length ? html`<span class="spin" />` : html`<${Icon} name="activity" />`}${live.length > 0 ? html`<b class="count">${live.length}</b>` : failed && html`<i class="alert-dot" />`}</button>`;
}
