import type { CSSProperties } from 'react'
import { at } from './base'
import type { Appearance } from '../../src/types'

/*
 Apariencia: piel (arcana o clásica), modo claro/oscuro, color de acento, icono, portada y mascota.
 Cada proyecto guarda la suya en necodemicon.yaml; el panel de proyectos, en ~/.necodemicon/settings.json.
 El modo claro/oscuro se puede cambiar además en cada navegador (botón de la luna), sin tocar el proyecto.
*/

export const SKINS = [
  { id: 'arcane', name: 'Arcana', hint: 'Morado y verde neón: la de Necodemi' },
  { id: 'classic', name: 'Clásica', hint: 'Sobria, azul, estilo Jira' },
] as const

/** Acentos sugeridos (el primero es el de cada piel). */
export const ACCENTS = ['#5ee87a', '#a78bfa', '#7c3aed', '#3d63dd', '#06b6d4', '#14b8a6', '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#64748b']

export const COVERS = [
  { id: 'none', name: 'Sin portada' },
  { id: 'runes', name: 'Runas' },
  { id: 'stars', name: 'Estrellas' },
  { id: 'grad:#2e1065,#14532d', name: 'Arcano' },
  { id: 'grad:#7c3aed,#ec4899', name: 'Aurora' },
  { id: 'grad:#0ea5e9,#22c55e', name: 'Laguna' },
  { id: 'grad:#f97316,#facc15', name: 'Ascuas' },
  { id: 'grad:#0f172a,#334155', name: 'Pizarra' },
]

const skinOf = (a: Appearance) => a.skin ?? 'arcane'
/** Modo guardado: la piel arcana es oscura por defecto; la clásica sigue al sistema. */
const modeOf = (a: Appearance) => a.mode ?? (skinOf(a) === 'arcane' ? 'dark' : 'auto')
const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches

const hexRgb = (h: string) => {
  const n = parseInt(h.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}
const luminance = (h: string) => {
  const [r, g, b] = hexRgb(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** Mezcla un color con blanco (t>0) o negro (t<0). */
const shade = (h: string, t: number) =>
  '#' +
  hexRgb(h)
    .map((v) => Math.round(t > 0 ? v + (255 - v) * t : v * (1 + t)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
/** Texto legible (claro u oscuro) sobre un color. */
export const readableOn = (h: string) => (luminance(h) > 0.42 ? '#14101c' : '#ffffff')

const ACCENT_VARS = ['--accent', '--accent-strong', '--accent-soft', '--accent-text', '--active', '--on-accent', '--focus']

/** Aplica una apariencia a la página. `override` es el modo elegido en este navegador. */
export function applyAppearance(a: Appearance, override?: 'light' | 'dark' | null) {
  const root = document.documentElement
  const m = modeOf(a)
  const dark = override ? override === 'dark' : m === 'auto' ? systemDark() : m === 'dark'
  root.dataset.theme = dark ? 'dark' : 'light'
  root.dataset.skin = skinOf(a)
  root.dataset.mascot = a.mascot === false ? 'off' : 'on'
  for (const v of ACCENT_VARS) root.style.removeProperty(v)
  if (a.accent) {
    const c = a.accent
    const [r, g, b] = hexRgb(c)
    const light = luminance(c) > 0.42
    root.style.setProperty('--accent', c)
    root.style.setProperty('--accent-strong', dark ? shade(c, 0.15) : shade(c, -0.15))
    root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, ${dark ? 0.15 : 0.12})`)
    root.style.setProperty('--accent-text', dark ? (light ? c : shade(c, 0.35)) : light ? shade(c, -0.45) : shade(c, -0.1))
    root.style.setProperty('--active', `rgba(${r}, ${g}, ${b}, ${dark ? 0.16 : 0.12})`)
    root.style.setProperty('--on-accent', readableOn(c))
    root.style.setProperty('--focus', `0 0 0 2px var(--surface), 0 0 0 4px rgba(${r}, ${g}, ${b}, 0.55)`)
  }
  try {
    localStorage.setItem('neco-last-appearance', JSON.stringify({ a, override }))
  } catch {}
  return dark ? 'dark' : 'light'
}

/** Al arrancar, la última apariencia usada: así no hay parpadeo hasta cargar el proyecto. */
export function restoreAppearance() {
  try {
    const last = JSON.parse(localStorage.getItem('neco-last-appearance') ?? 'null')
    applyAppearance(last?.a ?? {}, last?.override)
  } catch {
    applyAppearance({})
  }
}

export const modeKey = (scope: string) => 'neco-mode:' + scope
export function storedMode(scope: string): 'light' | 'dark' | null {
  try {
    const v = localStorage.getItem(modeKey(scope))
    return v === 'light' || v === 'dark' ? v : null
  } catch {
    return null
  }
}

// ───────────── Piezas de marca ─────────────
const EMBLEM =
  'M6 0h7v1h-7zM5 1h2v1h-2zM12 1h2v1h-2zM5 2h1v1h-1zM13 2h1v1h-1zM5 3h1v1h-1zM13 3h1v1h-1zM5 4h2v1h-2zM12 4h2v1h-2zM6 5h7v1h-7zM1 6h3v1h-3zM7 6h5v1h-5zM15 6h3v1h-3zM0 7h2v1h-2zM3 7h1v1h-1zM7 7h5v1h-5zM15 7h1v1h-1zM17 7h2v1h-2zM0 8h2v1h-2zM7 8h5v1h-5zM17 8h2v1h-2zM0 9h2v1h-2zM6 9h7v1h-7zM17 9h2v1h-2zM1 10h17v1h-17zM2 11h4v1h-4zM7 11h5v1h-5zM13 11h4v1h-4zM6 12h2v1h-2zM9 12h1v1h-1zM11 12h2v1h-2zM5 13h2v1h-2zM9 13h1v1h-1zM12 13h2v1h-2zM5 14h1v1h-1zM9 14h1v1h-1zM13 14h1v1h-1zM5 15h1v1h-1zM13 15h1v1h-1z'

/** El emblema de Necodemi (pulpo pixelado), del color del texto. */
export function Emblem({ size = 24, className, title }: { size?: number; className?: string; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="-2.5 -4 24 24" shapeRendering="crispEdges" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path fill="currentColor" d={EMBLEM} />
    </svg>
  )
}

/** El mago de Necodemi. `vortex` es la variante que invoca. */
export function Mascot({ variant = 'book', size = 120, className }: { variant?: 'book' | 'vortex'; size?: number; className?: string }) {
  return <img src={at(variant === 'vortex' ? '/brand/mago-vortice.png' : '/brand/mago.png')} alt="" width={size} className={'mascot ' + (className ?? '')} draggable={false} />
}

/** Icono de un proyecto según su apariencia. `asset` convierte un archivo de assets/ en URL. */
export function ProjectIcon({ a, name, code, size = 30, asset }: { a?: Appearance; name: string; code?: string; size?: number; asset: (file: string) => string }) {
  const icon = a?.icon ?? 'initials'
  const accent = a?.accent
  const style: CSSProperties = { width: size, height: size, fontSize: size * 0.4, ...(accent ? { background: accent, color: readableOn(accent) } : {}) }
  if (icon.startsWith('img:')) return <img className="project-icon img" src={asset(icon.slice(4))} alt="" style={{ width: size, height: size }} />
  if (icon.startsWith('emoji:'))
    return (
      <span className="project-icon emoji" style={{ ...style, fontSize: size * 0.62 }}>
        {icon.slice(6)}
      </span>
    )
  if (icon === 'emblem')
    return (
      <span className="project-icon emblem" style={style}>
        <Emblem size={size * 0.82} />
      </span>
    )
  return (
    <span className="project-icon" style={style}>
      {(code ?? name).slice(0, 2).toUpperCase()}
    </span>
  )
}

/** Estilo de fondo de una portada. */
export function coverStyle(cover: string | undefined, asset: (file: string) => string): CSSProperties | undefined {
  if (!cover || cover === 'none') return undefined
  if (cover.startsWith('img:')) return { backgroundImage: `url("${asset(cover.slice(4))}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
  if (cover.startsWith('grad:')) {
    const [x, y] = cover.slice(5).split(',')
    return { backgroundImage: `linear-gradient(120deg, ${x}, ${y})` }
  }
  return undefined
}
export const coverClass = (cover?: string) => (cover === 'runes' || cover === 'stars' ? ' cover-' + cover : '')
