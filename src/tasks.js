// Tareas: lo que tarda (instalar un programa, descargar imágenes de Docker, clonar, compilar…). Viven en el servidor, así
// que siguen aunque se cierre su diálogo o se recargue la página, y el dashboard las enseña en el panel «Tareas».
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn } from 'node:child_process';
import { NecoError } from './util.js';

const KEEP = 40, MAX_LINES = 4000;
const all = new Map(); // id → tarea, de la más antigua a la más nueva
const lanes = new Map(); // carril → promesa de la última: las del mismo carril van de una en una
const current = new AsyncLocalStorage();

/** Apunta un proceso hijo en la tarea que lo lanza, para poder cancelarla. Devuelve el mismo proceso. */
export function track(child) {
  const t = current.getStore();
  if (t) { t.children.add(child); child.once('close', () => t.children.delete(child)); if (t.canceled) kill(child); }
  return child;
}
function kill(child) {
  if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
  else child.kill('SIGTERM');
}

const view = (t) => ({
  id: t.id, title: t.title, icon: t.icon, project: t.project, state: t.state, error: t.error, started: t.started, ended: t.ended,
  last: t.lines.at(-1)?.line?.slice(0, 200) || '', lines: t.dropped + t.lines.length, cancelable: t.state === 'queued' || (t.state === 'running' && t.children.size > 0),
});
const tell = (t, msg) => { for (const f of t.followers) f(msg); };

/**
 * Empieza una tarea. `fn(onOutput)` cuenta lo que hace con onOutput(stream, línea) y devuelve { ok, … }; un fallo se
 * apunta como línea. Con `lane`, espera a que terminen las de su carril (dos npm globales a la vez se pisan).
 */
export function startTask({ title = 'Tarea', icon = 'terminal', project = null, lane = null } = {}, fn) {
  const t = { id: crypto.randomBytes(6).toString('hex'), title: String(title).slice(0, 120), icon: String(icon).slice(0, 30), project, state: 'running', error: null, started: new Date().toISOString(), ended: null, lines: [], dropped: 0, result: null, children: new Set(), followers: new Set(), canceled: false };
  all.set(t.id, t);
  for (const old of [...all.values()]) { if (all.size <= KEEP) break; if (old.ended) all.delete(old.id); }
  const push = (stream, line) => {
    const l = { stream, line: String(line ?? '') };
    t.lines.push(l);
    if (t.lines.length > MAX_LINES) { t.lines.splice(0, 1000); t.dropped += 1000; }
    tell(t, l);
  };
  const before = lane && lanes.get(lane);
  t.done = (async () => {
    if (before) { t.state = 'queued'; push('info', 'En cola: espera a que termine otra instalación…'); await before; if (!t.canceled) t.state = 'running'; }
    let r;
    if (t.canceled) r = { ok: false, error: 'Cancelada' };
    else {
      try { r = (await current.run(t, () => fn(push))) || {}; } catch (e) { push('stderr', e.message); r = { ok: false, error: e.message }; }
      if (t.canceled) r = { ...r, ok: false, error: 'Cancelada' };
    }
    t.result = { ...r, ok: r.ok !== false };
    t.state = t.canceled ? 'canceled' : t.result.ok ? 'ok' : 'error';
    t.error = t.result.ok ? null : r.error || (r.code ? `Terminó con el código ${r.code}` : 'No ha terminado bien');
    t.ended = new Date().toISOString();
    tell(t, { ...t.result, done: true });
    return t.result;
  })();
  if (lane) { const mine = t.done.then(() => {}, () => {}); lanes.set(lane, mine); void mine.then(() => { if (lanes.get(lane) === mine) lanes.delete(lane); }); }
  return t;
}

/** Las tareas, de la más nueva a la más antigua. Las que acabaron bien al momento no se guardan: no aportan nada. */
export const listTasks = () => [...all.values()].filter((t) => !t.ended || t.state !== 'ok' || Date.parse(t.ended) - Date.parse(t.started) > 1500).reverse().map(view);

function get(id) {
  const t = all.get(id);
  if (!t) throw new NecoError('Esa tarea ya no está en la lista');
  return t;
}
/** Sigue una tarea: `send` recibe lo que ya ha escrito, lo que vaya escribiendo y, al final, { done, ok, … }. */
export function followTask(id, send, onClose = () => {}) {
  const t = get(id);
  for (const l of t.lines) send(l);
  if (t.ended) { send({ ...t.result, done: true }); return null; }
  const f = (m) => { send(m); if (m.done) { t.followers.delete(f); onClose(); } };
  t.followers.add(f);
  return () => t.followers.delete(f);
}
export const taskView = (id) => view(get(id));
export function cancelTask(id) {
  const t = get(id);
  if (t.ended) return view(t);
  t.canceled = true;
  for (const c of t.children) kill(c);
  return view(t);
}
/** Quita de la lista las terminadas (o solo una). */
export function clearTasks(id) { for (const t of [...all.values()]) if (t.ended && (!id || t.id === id)) all.delete(t.id); }
