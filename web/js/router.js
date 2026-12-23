// Direcciones: «/», «/new», «/assistants»… para este ordenador y /p/<proyecto>/<vista>/<detalle> para un proyecto.
import { store } from './lib.js';

// Hasta la 2.6 llevaban en medio el workspace (/p/<proyecto>/main/<vista>) y el editor se llamaba «code».
const modern = (path) => path.replace(/^(\/p\/[^/]+)\/(?:main|root)(?=\/|$)/, '$1').replace(/^(\/p\/[^/]+)\/code(?=\/?$)/, '$1/editor');
if (modern(location.pathname) !== location.pathname) history.replaceState(null, '', modern(location.pathname) + location.search + location.hash);

function read() {
  const parts = location.pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const query = new URLSearchParams(location.search);
  if (parts[0] === 'p' && parts[1]) { const at = parts[2] === 'app' ? 3 : 2; return { scope: 'project', id: parts[1], view: parts[at] || 'home', sub: parts.slice(at + 1), query }; }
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
  if (!replace && elsewhere(to)) return true;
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

const address = (id, view, sub, query) => {
  const tail = (Array.isArray(sub) ? sub : [sub]).filter((s) => s !== '' && s != null).map((s) => String(s).split('/').map(encodeURIComponent).join('/')).join('/');
  return `/p/${id}${view === 'home' && !tail ? '' : `/${view}`}${tail ? `/${tail}` : ''}${query ? `?${query}` : ''}`;
};
/** Una página del proyecto. En la pestaña propia del Notebook o de Pocket, las suyas siguen en esa pestaña. */
export const projectHref = (id, view = 'home', sub = '', query = '') => address(id, OWN_APPS.includes(view) && appOf() === view ? `app/${view}` : view, sub, query);
/** El planner, el Notebook o Pocket en una pestaña para ellos solos. */
export const tabHref = (id, view, sub = '', query = '') => (view === 'planner' ? plannerUrl(id, `/${[sub].flat().join('/')}`) : address(id, `app/${view}`, sub, query));

/** El planner en su propia pestaña: esta dirección lo arranca y lleva a `path` (por ejemplo, /issue/WEB-12). */
export const plannerUrl = (id, path = '/') => `/p/${id}/api/planner/go?${new URLSearchParams({ path: path || '/', theme: document.documentElement.dataset.theme || 'dark' })}`;
const PLANNER = /^\/p\/([^/]+)\/planner(\/.*)?$/;
/** Notebook y Pocket se ven dentro del dashboard y también solos, en /p/<proyecto>/app/<vista>. */
export const OWN_APPS = ['notebook', 'pocket'];
/** Lo que ocupa una pestaña entera, sin el menú del proyecto (Notebook, Pocket, un diagrama, la terminal, la documentación de Necodemicon): cuál se ve en una dirección, o null. */
export const appOf = (pathname = location.pathname) => {
  const [p, , view, app] = modern(pathname).split('/').filter(Boolean);
  if (p === 'terminal' || p === 'docs') return p;
  return p !== 'p' ? null : view === 'app' && OWN_APPS.includes(app) ? app : view === 'terminal' || view === 'diagram' ? view : null;
};
/** Una pestaña entera es solo para lo suyo: lo que lleva a otra parte se abre en otra. Dice si lo ha hecho. */
function elsewhere(to) {
  const { pathname } = new URL(to, location.origin), here = appOf();
  if (appOf(pathname) === here) return false;
  const pl = here && PLANNER.exec(modern(pathname));
  window.open(pl ? plannerUrl(pl[1], pl[2] ? decodeURI(pl[2]) : '/') : to, '_blank', 'noopener');
  return true;
}

// Los enlaces internos no recargan la página.
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.('a[href]');
  if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin || /^\/(p\/[^/]+\/)?(api|code|planner-app)\//.test(a.pathname)) return;
  e.preventDefault();
  if (elsewhere(a.pathname + a.search + a.hash)) return;
  void navigate(a.pathname + a.search + (appOf() === 'docs' ? a.hash : ''));
});

/** La documentación de Necodemicon (se abre en su pestaña). */
export const helpHref = (page = '') => `/docs${page ? `/${page}` : ''}`;
