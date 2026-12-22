/*
 Prefijo de las direcciones cuando el planner se sirve dentro de otra web: el dashboard de Necodemicon lo enseña en
 /p/<proyecto>/planner-app, con su misma dirección, para que funcione igual desde otro dispositivo. Suelto, está vacío.
*/
export const BASE = document.documentElement.dataset.base ?? ''
/** Dirección real de una ruta del planner («/issue/A-1», «/api/…»). */
export const at = (path: string) => BASE + path
/** Ruta del planner que se está viendo, sin el prefijo. */
export const herePath = () => (location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : location.pathname) || '/'
/** El servidor de Necodemicon exige esta cabecera en los cambios: otra web no puede mandarla. */
export const NECO = { 'X-Neco': '1' }
