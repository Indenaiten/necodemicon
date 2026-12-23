// Direcciones: «/», «/new», «/assistants»… para este ordenador y /p/<proyecto>/<vista>/<detalle> para un proyecto.
import { store } from './lib.js';

// Hasta la 2.6 llevaban en medio el workspace (/p/<proyecto>/main/<vista>) y el editor se llamaba «code».
const modern = (path) => path.replace(/^(\/p\/[^/]+)\/(?:main|root)(?=\/|$)/, '$1').replace(/^(\/p\/[^/]+)\/code(?=\/?$)/, '$1/editor');
if (modern(location.pathname) !== location.pathname) history.replaceState(null, '', modern(location.pathname) + location.search + location.hash);

function read() {
  const parts = location.pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const query = new URLSearchParams(location.search);
  if (parts[0] === 'p' && parts[1]) return { scope: 'project', id: parts[1], view: parts[2] || 'home', sub: parts.slice(3), query };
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
  to = modern(to);
  // Un botón que lleva a otra aplicación la abre en su pestaña.
  if (!replace && appOf(new URL(to, location.origin).pathname) !== appOf()) { window.open(to, '_blank', 'noopener'); return true; }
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

export const projectHref = (id, view = 'home', sub = '', query = '') => {
  const tail = (Array.isArray(sub) ? sub : [sub]).filter((s) => s !== '' && s != null).map((s) => String(s).split('/').map(encodeURIComponent).join('/')).join('/');
  return `/p/${id}${view === 'home' && !tail ? '' : `/${view}`}${tail ? `/${tail}` : ''}${query ? `?${query}` : ''}`;
};

/** El planner se abre en su propia pestaña: esta dirección lo arranca y lleva a `path` (por ejemplo, /issue/WEB-12). */
export const plannerUrl = (id, path = '/') => `/p/${id}/api/planner/go?${new URLSearchParams({ path: path || '/', theme: document.documentElement.dataset.theme || 'dark' })}`;
const PLANNER = /^\/p\/([^/]+)\/planner(\/.*)?$/;
/** Notebook, Pocket, un diagrama, la terminal y la documentación de Necodemicon van en su propia pestaña, sin el menú del proyecto: cuál se ve en una dirección, o null. */
export const OWN_APPS = ['notebook', 'pocket'];
export const appOf = (pathname = location.pathname) => { const [p, , view] = modern(pathname).split('/').filter(Boolean); return p === 'terminal' || p === 'docs' ? p : p === 'p' && (OWN_APPS.includes(view) || view === 'terminal' || view === 'diagram') ? view : null; };

// Los enlaces internos no recargan la página; los que llevan a otra aplicación (planner, Notebook, Pocket) abren su
// pestaña, y desde una de ellas también los del dashboard. El planner se puede ver dentro, con ?aqui=1.
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.('a[href]');
  if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin || /^\/(p\/[^/]+\/)?(api|code|planner-app)\//.test(a.pathname)) return;
  e.preventDefault();
  const pl = PLANNER.exec(modern(a.pathname));
  if (pl && !/[?&]aqui=1/.test(a.search)) { window.open(plannerUrl(pl[1], pl[2] ? decodeURI(pl[2]) : '/'), '_blank', 'noopener'); return; }
  if (appOf(a.pathname) !== appOf()) { window.open(a.href, '_blank', 'noopener'); return; }
  void navigate(a.pathname + a.search + (appOf() === 'docs' ? a.hash : ''));
});

/** La documentación de Necodemicon (se abre en su pestaña). */
export const helpHref = (page = '') => `/docs${page ? `/${page}` : ''}`;
