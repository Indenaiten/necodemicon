/*
 Arrastrar y soltar con eventos de puntero (ratón, táctil y lápiz), en lugar del arrastre nativo de HTML5:
 - empieza tras moverse unos píxeles (con ratón) o tras una pulsación larga (táctil), así los clics y el scroll siguen funcionando;
 - un «fantasma» sigue al puntero y el original se queda marcado en su sitio;
 - hace scroll automático al acercarse a los bordes de cualquier contenedor desplazable;
 - Escape cancela; tras soltar se anula el clic que vendría después.
 Cada vista decide qué es un destino (data-drop) y qué pasa al soltar.
*/

export type DragHandlers<T> = {
  /** Se llama al empezar de verdad el arrastre. */
  onStart: (item: T) => void
  /** Posición del puntero y el elemento que hay debajo (el fantasma no cuenta). */
  onMove: (x: number, y: number, under: Element | null) => void
  onDrop: () => void
  onCancel: () => void
}

const INTERACTIVE = 'input, textarea, select, button, a, [contenteditable="true"], .no-drag'

/** Elementos con scroll entre `el` y la raíz, de dentro afuera. */
function scrollers(el: Element | null) {
  const out: HTMLElement[] = []
  for (let n = el as HTMLElement | null; n; n = n.parentElement) {
    const s = getComputedStyle(n)
    if ((/(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth) || (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight)) out.push(n)
  }
  out.push(document.scrollingElement as HTMLElement)
  return out
}

/**
 * Empieza a seguir un posible arrastre desde un `pointerdown`. Devuelve enseguida: el arrastre solo arranca si el
 * puntero se mueve lo suficiente (o se mantiene pulsado en táctil).
 */
export function beginDrag<T>(e: React.PointerEvent<HTMLElement>, item: T, h: DragHandlers<T>, o: { ghost?: HTMLElement; axis?: 'y' } = {}) {
  if (e.button !== 0 || (e.target as Element).closest(INTERACTIVE) !== null && (e.target as Element).closest(INTERACTIVE) !== e.currentTarget) return
  const source = o.ghost ?? e.currentTarget
  const touch = e.pointerType === 'touch'
  const sx = e.clientX
  const sy = e.clientY
  let x = sx
  let y = sy
  let active = false
  let ghost: HTMLElement | null = null
  let dx = 0
  let dy = 0
  let raf = 0
  let timer = 0
  const id = e.pointerId

  const activate = () => {
    active = true
    const r = source.getBoundingClientRect()
    dx = sx - r.left
    dy = sy - r.top
    ghost = source.cloneNode(true) as HTMLElement
    ghost.classList.add('drag-ghost')
    ghost.removeAttribute('id')
    Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px', left: '0px', top: '0px' })
    document.body.appendChild(ghost)
    document.body.classList.add('is-dragging')
    getSelection()?.removeAllRanges()
    navigator.vibrate?.(8)
    place()
    h.onStart(item)
    h.onMove(x, y, document.elementFromPoint(x, y))
    raf = requestAnimationFrame(autoscroll)
  }
  const place = () => ghost && (ghost.style.transform = `translate(${(o.axis === 'y' ? sx : x) - dx}px, ${y - dy}px) rotate(${o.axis === 'y' ? 0 : 1.5}deg)`)
  // Desplaza los contenedores bajo el puntero cuando este se acerca a sus bordes.
  const autoscroll = () => {
    if (!active) return
    const zone = 56
    for (const s of scrollers(document.elementFromPoint(x, y))) {
      const r = s === document.scrollingElement ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : s.getBoundingClientRect()
      const speed = (d: number) => Math.ceil(((zone - d) / zone) * 18)
      let vx = 0
      let vy = 0
      if (x - r.left < zone) vx = -speed(x - r.left)
      else if (r.right - x < zone) vx = speed(r.right - x)
      if (y - r.top < zone) vy = -speed(y - r.top)
      else if (r.bottom - y < zone) vy = speed(r.bottom - y)
      const before = s.scrollLeft + s.scrollTop
      if (vx || vy) s.scrollBy(vx, vy)
      if (s.scrollLeft + s.scrollTop !== before) {
        h.onMove(x, y, document.elementFromPoint(x, y))
        break
      }
    }
    raf = requestAnimationFrame(autoscroll)
  }
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return
    x = ev.clientX
    y = ev.clientY
    if (!active) {
      const far = Math.hypot(x - sx, y - sy) > (touch ? 10 : 5)
      if (touch && far) return cleanup() // era un scroll
      if (!touch && far) activate()
      return
    }
    ev.preventDefault()
    getSelection()?.removeAllRanges()
    place()
    h.onMove(x, y, document.elementFromPoint(x, y))
  }
  const noScroll = (ev: TouchEvent) => active && ev.cancelable && ev.preventDefault()
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return
    const was = active
    cleanup()
    if (!was) return
    // El clic que sigue a soltar no debe abrir la tarjeta.
    const stop = (c: Event) => (c.stopPropagation(), c.preventDefault())
    addEventListener('click', stop, { capture: true, once: true })
    setTimeout(() => removeEventListener('click', stop, { capture: true }), 0)
    h.onDrop()
  }
  const cancel = () => {
    const was = active
    cleanup()
    if (was) h.onCancel()
  }
  const key = (ev: KeyboardEvent) => ev.key === 'Escape' && (ev.preventDefault(), cancel())
  function cleanup() {
    clearTimeout(timer)
    cancelAnimationFrame(raf)
    active && ghost?.remove()
    active = false
    document.body.classList.remove('is-dragging')
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', cancel)
    removeEventListener('keydown', key, true)
    removeEventListener('touchmove', noScroll)
  }
  addEventListener('pointermove', move, { passive: false })
  addEventListener('pointerup', up)
  addEventListener('pointercancel', cancel)
  addEventListener('keydown', key, true)
  addEventListener('touchmove', noScroll, { passive: false })
  if (touch) timer = window.setTimeout(activate, 280)
}

/** Posición de inserción en una lista vertical según la altura del puntero. */
export function indexAt(container: Element, selector: string, y: number) {
  const items = [...container.querySelectorAll<HTMLElement>(selector)]
  for (let k = 0; k < items.length; k++) {
    const r = items[k].getBoundingClientRect()
    if (y < r.top + r.height / 2) return k
  }
  return items.length
}
