// Direcciones: «/», «/new», «/assistants»… para el equipo y /p/<proyecto>/<workspace>/<vista>/<detalle> para un proyecto.
import { store } from './lib.js';

function read() {
  const parts = location.pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const query = new URLSearchParams(location.search);
  if (parts[0] === 'p' && parts[1]) return { scope: 'project', id: parts[1], ws: parts[2] || 'root', view: parts[3] || 'home', sub: parts.slice(4), query };
  return { scope: 'hub', view: parts[0] || 'projects', sub: parts.slice(1), query };
}

const route = store(read());
let at = location.pathname + location.search;
route.subscribe(() => { at = location.pathname + location.search; });
export const currentRoute = route.get;
export const useRoute = route.use;

// Una vista con cambios sin guardar puede pedir confirmación antes de salir.
let guard = null;
export const setGuard = (fn) => { guard = fn; };

export async function navigate(to, { replace = false } = {}) {
  if (to === location.pathname + location.search) return true;
  if (guard && !replace && !(await guard())) return false;
  if (!replace) guard = null;
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  route.set(read());
  return true;
}
addEventListener('popstate', async () => {
  if (!guard) { route.set(read()); return; }
  // Atrás o adelante con cambios sin guardar: se deshace el salto y se pregunta.
  const to = location.pathname + location.search;
  history.pushState(null, '', at);
  if (await guard()) { guard = null; void navigate(to); }
});
addEventListener('beforeunload', (e) => { if (guard) { e.preventDefault(); e.returnValue = ''; } });

export const projectHref = (id, ws, view = 'home', sub = '', query = '') => {
  const tail = (Array.isArray(sub) ? sub : [sub]).filter((s) => s !== '' && s != null).map((s) => String(s).split('/').map(encodeURIComponent).join('/')).join('/');
  return `/p/${id}/${encodeURIComponent(ws)}${view === 'home' && !tail ? '' : `/${view}`}${tail ? `/${tail}` : ''}${query ? `?${query}` : ''}`;
};

/** El planner se abre en su propia pestaña: esta dirección lo arranca y lleva a `path` (por ejemplo, /issue/WEB-12). */
export const plannerUrl = (id, ws, path = '/') => `/p/${id}/api/planner/go?${new URLSearchParams({ ws, path: path || '/', theme: document.documentElement.dataset.theme || 'dark' })}`;
const PLANNER = /^\/p\/([^/]+)\/([^/]+)\/planner(\/.*)?$/;

// Los enlaces internos no recargan la página; los del planner abren su pestaña (salvo «verlo aquí», con ?aqui=1).
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.('a[href]');
  if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin || /^\/(p\/[^/]+\/)?(api|code)\//.test(a.pathname)) return;
  e.preventDefault();
  const pl = PLANNER.exec(a.pathname);
  if (pl && !/[?&]aqui=1/.test(a.search)) { window.open(plannerUrl(pl[1], decodeURIComponent(pl[2]), pl[3] ? decodeURI(pl[3]) : '/'), '_blank', 'noopener'); return; }
  void navigate(a.pathname + a.search);
});
