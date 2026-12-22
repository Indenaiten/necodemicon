// Las tareas en segundo plano (src/tasks.js): cuáles hay, cómo van y qué han escrito. El panel está en tasks-panel.js.
import { store } from './lib.js';
import { get, post, del, stream } from './api.js';

export const tasks = store({ list: [], open: false });
const shown = new Set(); // las que se están viendo en un diálogo: de esas no hace falta avisar al terminar
const known = new Map(); // id → estado, para notar cuándo acaba cada una
let timer = null, onEnd = () => {};
export const whenTaskEnds = (fn) => { onEnd = fn; };
/** Abre el panel (lo pone tasks-panel.js, que depende de los diálogos). */
let panel = () => {};
export const setPanel = (fn) => { panel = fn; };
export const showPanel = () => panel();
export const showing = (id, on) => { if (on) shown.add(id); else shown.delete(id); };

const active = (t) => t.state === 'running' || t.state === 'queued';
export async function loadTasks() {
  clearTimeout(timer);
  const list = await get('/api/hub/tasks').catch(() => null);
  if (list) {
    for (const t of list) { const was = known.get(t.id); known.set(t.id, t.state); if ((was === 'running' || was === 'queued') && !active(t) && !shown.has(t.id)) onEnd(t); }
    tasks.set({ list });
  }
  clearTimeout(timer);
  // Solo se pregunta a menudo mientras hay algo en marcha.
  if (tasks.get().list.some(active)) timer = setTimeout(loadTasks, 2000);
}
export const running = (list = tasks.get().list) => list.filter(active);
export const cancelTask = async (id) => { await post(`/api/hub/tasks/${id}/cancel`, {}); await loadTasks(); };
export const clearTasks = async (id) => { await del(`/api/hub/tasks${id ? `?id=${id}` : ''}`); await loadTasks(); };
export const followTask = (id, onLine) => stream('GET', `/api/hub/tasks/${id}`, undefined, onLine);
