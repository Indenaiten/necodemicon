/*
 El planner dentro del dashboard de Necodemicon (en un iframe): sin barra lateral propia, con el tema del panel y
 avisándole de la página abierta, para que la dirección del navegador lleve hasta ella.
*/
import { BASE, herePath } from './base'

type Theme = 'light' | 'dark'

export const embedded = window.parent !== window && document.documentElement.dataset.standalone === 'true'
if (embedded) document.documentElement.dataset.embedded = 'true'

const asTheme = (v: unknown): Theme | null => (v === 'light' || v === 'dark' ? v : null)
// El dashboard es la misma web, o está en otro puerto de este ordenador: no se acepta ningún otro origen.
const local = (origin: string) => (BASE !== '' && origin === location.origin) || /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(origin)

// Abierto en su propia pestaña desde el dashboard: llega ?theme=<tema>, que se quita de la dirección. El planner es una
// aplicación como las demás: no enlaza de vuelta al dashboard.
const params = new URLSearchParams(location.search)
/** Tema del panel. Llega en la dirección al abrir y después por mensaje. */
export let hostTheme: Theme | null = asTheme(params.get('theme'))

if (!embedded && params.has('theme')) {
  params.delete('theme')
  const rest = params.toString()
  history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash)
}

/** Solo el formulario de crear, sin el resto de la aplicación: así lo enseña el botón «Crear» de Necodemicon. */
export const onlyCreate = embedded && herePath() === '/new'
if (onlyCreate) document.documentElement.dataset.only = 'create'

/** Avisa al panel: página abierta, terminal nueva, cambio de tema, o lo que ha pasado en el formulario de crear. */
export const tellHost = (message: { type: 'route'; path: string } | { type: 'terminal'; id: string } | { type: 'theme'; theme: Theme } | { type: 'created'; id: string; title: string } | { type: 'close' }) => {
  if (embedded) window.parent.postMessage({ source: 'necodemicon-planner', ...message }, '*')
}

/** Órdenes del panel: cambiar de tema o ir a una página. */
export function onHost(handlers: { theme: (t: Theme) => void; go: (path: string) => void }) {
  if (!embedded) return () => {}
  const on = (e: MessageEvent) => {
    if (e.source !== window.parent || !local(e.origin) || e.data?.source !== 'necodemicon') return
    const theme = asTheme(e.data.theme)
    if (theme) handlers.theme((hostTheme = theme))
    if (typeof e.data.go === 'string' && e.data.go.startsWith('/')) handlers.go(e.data.go)
  }
  addEventListener('message', on)
  return () => removeEventListener('message', on)
}
