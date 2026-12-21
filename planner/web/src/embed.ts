/*
 El planner dentro del dashboard de Necodemicon (en un iframe): sin barra lateral propia, con el tema del panel y
 avisándole de la página abierta, para que la dirección del navegador lleve hasta ella.
*/
type Theme = 'light' | 'dark'

export const embedded = window.parent !== window && document.documentElement.dataset.standalone === 'true'
if (embedded) document.documentElement.dataset.embedded = 'true'

const asTheme = (v: unknown): Theme | null => (v === 'light' || v === 'dark' ? v : null)
// El dashboard está en otro puerto de este mismo equipo: no se acepta ningún otro origen.
const local = (origin: string) => /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(origin)

/** Tema del panel. Llega en la dirección al abrir y después por mensaje. */
export let hostTheme: Theme | null = embedded ? asTheme(new URLSearchParams(location.search).get('theme')) : null

/** Avisa al panel: página abierta, terminal nueva o cambio de tema. */
export const tellHost = (message: { type: 'route'; path: string } | { type: 'terminal'; id: string } | { type: 'theme'; theme: Theme }) => {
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
