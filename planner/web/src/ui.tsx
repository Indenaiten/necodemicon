import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { Emblem } from './appearance'
import { at } from './base'
import { I, PriorityGlyph, TypeGlyph } from './icons'
import { inTeam, useLookups, useProject, useToast } from './state'
import { calloutOf, calloutsOf, langName, normLang } from './callouts'
import type { Issue, TeamMember } from '../../src/types'

// ───────────── Personas ─────────────
const palette = ['#2f6fed', '#d6457a', '#1f9d6b', '#d97706', '#7c3aed', '#0e7490', '#b91c1c', '#4d7c0f']
export const colorFor = (id: string) => palette[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % palette.length]
export const initials = (name: string) =>
  name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?'

export function Avatar({ id, size = 24, title }: { id?: string; size?: number; title?: boolean }) {
  const { member } = useLookups()
  const [bad, setBad] = useState('')
  if (!id)
    return (
      <span className="avatar avatar-empty" style={{ width: size, height: size }} title={title ? 'Sin asignar' : undefined}>
        <I.user size={size * 0.6} />
      </span>
    )
  if (id.startsWith('ia-') && !member.has(id))
    return (
      <span className="avatar avatar-ai" style={{ width: size, height: size }} title={title ? agentName(id) + ' (IA)' : undefined}>
        <Emblem size={size * 0.78} />
      </span>
    )
  const m: TeamMember = member.get(id) ?? { id, name: id }
  // La foto que tiene en Necodemicon; en un tablero suelto, la suya de avatars/.
  const src = m.photo ? at('/api/people/' + m.photo) : m.avatar ? at('/api/avatars/' + encodeURIComponent(m.avatar)) : ''
  if (src && src !== bad)
    return (
      <img
        className="avatar avatar-img"
        src={src}
        onError={() => setBad(src)}
        alt={title ? m.name : ''}
        title={title ? m.name : undefined}
        width={size}
        height={size}
        loading="lazy"
        draggable={false}
      />
    )
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: m.color ?? colorFor(id), fontSize: size * 0.4 }}
      title={title ? m.name : undefined}
    >
      {initials(m.name)}
    </span>
  )
}
/** «ia-claude-code» → «Claude Code». */
export const agentName = (id: string) =>
  id
    .replace(/^ia-/, '')
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
export function MemberName({ id }: { id?: string }) {
  const { member } = useLookups()
  if (id?.startsWith('ia-') && !member.has(id)) return <>{agentName(id)}</>
  return <>{id ? (member.get(id)?.name ?? id) : 'Sin asignar'}</>
}
/** Distintivo de lo hecho por una IA, con la persona para la que trabajaba. */
export function AgentBadge({ agent, forId }: { agent?: string; forId?: string }) {
  const { member } = useLookups()
  if (!agent) return null
  return (
    <span className="ai-badge" title={`Hecho por ${agent} (IA)${forId ? ' para ' + (member.get(forId)?.name ?? forId) : ''}`}>
      IA{forId ? <> · para {member.get(forId)?.name ?? forId}</> : null}
    </span>
  )
}

// ───────────── Chips ─────────────
export function TypeIcon({ id, size = 16 }: { id: string; size?: number }) {
  const { type } = useLookups()
  const t = type.get(id)
  return <TypeGlyph icon={t?.icon ?? 'task'} color={t?.color ?? '#8590a2'} size={size} title={t?.name ?? id} />
}
export function PriorityIcon({ id, size = 16 }: { id: string; size?: number }) {
  const { priority } = useLookups()
  const p = priority.get(id)
  return <PriorityGlyph icon={p?.icon ?? 'medium'} color={p?.color ?? '#8590a2'} size={size} title={'Prioridad: ' + (p?.name ?? id)} />
}
export function StatusPill({ id, onClick, caret }: { id: string; onClick?: () => void; caret?: boolean }) {
  const { status } = useLookups()
  const s = status.get(id)
  const Tag = onClick ? 'button' : 'span'
  return (
    <Tag
      className={'status-pill cat-' + (s?.category ?? 'todo')}
      style={{ '--c': s?.color ?? '#8590a2' } as React.CSSProperties}
      onClick={onClick}
      type={onClick ? 'button' : undefined}
    >
      {s?.name ?? id + ' (desconocido)'}
      {caret && <I.chevronDown size={13} />}
    </Tag>
  )
}
export function LabelChip({ id, onRemove }: { id: string; onRemove?: () => void }) {
  const { label } = useLookups()
  const color = label.get(id)?.color ?? colorFor(id)
  return (
    <span className="label-chip" style={{ '--c': color } as React.CSSProperties}>
      {id}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={'Quitar etiqueta ' + id}>
          <I.close size={11} />
        </button>
      )}
    </span>
  )
}
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}
export function IssueKey({ issue, strike }: { issue: Issue; strike?: boolean }) {
  return <span className={'issue-key' + (strike ? ' done' : '')}>{issue.id}</span>
}

// ───────────── Popover genérico ─────────────
export function Popover({
  anchor,
  onClose,
  children,
  align = 'start',
  width,
}: {
  anchor: HTMLElement | null
  onClose: () => void
  children: ReactNode
  align?: 'start' | 'end'
  width?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; maxH: number } | null>(null)
  useLayoutEffect(() => {
    if (!anchor) return
    const place = () => {
      const r = anchor.getBoundingClientRect()
      const w = ref.current?.offsetWidth ?? width ?? 260
      const h = ref.current?.offsetHeight ?? 300
      let left = align === 'end' ? r.right - w : r.left
      left = Math.max(8, Math.min(left, innerWidth - w - 8))
      const below = innerHeight - r.bottom - 8
      const top = below >= Math.min(h, 320) || below > r.top ? r.bottom + 4 : Math.max(8, r.top - 4 - h)
      setPos({ top, left, maxH: Math.max(160, top > r.top ? below - 4 : r.top - 12) })
    }
    place()
    addEventListener('resize', place)
    addEventListener('scroll', place, true)
    return () => {
      removeEventListener('resize', place)
      removeEventListener('scroll', place, true)
    }
  }, [anchor, align, width])
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
        anchor?.focus()
      }
    }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key, true)
    }
  }, [anchor, onClose])
  return createPortal(
    <div ref={ref} className="popover" style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width, maxHeight: pos?.maxH }} role="dialog">
      {children}
    </div>,
    document.body,
  )
}

export type Option = { value: string; label: string; icon?: ReactNode; hint?: string; group?: string }

/** Selector con búsqueda y teclado (único o múltiple). */
export function Picker({
  anchor,
  options,
  value,
  multi,
  onChange,
  onClose,
  placeholder = 'Buscar…',
  create,
  width = 260,
  onQuery,
}: {
  anchor: HTMLElement | null
  options: Option[]
  value: string | string[] | undefined
  multi?: boolean
  onChange: (v: string) => void
  onClose: () => void
  placeholder?: string
  create?: (q: string) => void
  width?: number
  /** Búsqueda en el servidor: las opciones ya llegan filtradas. */
  onQuery?: (q: string) => void
}) {
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  useEffect(() => onQuery?.(q), [q, onQuery])
  const list = onQuery ? options : options.filter((o) => n(o.label + ' ' + o.value + ' ' + (o.hint ?? '')).includes(n(q)))
  const selected = (v: string) => (Array.isArray(value) ? value.includes(v) : value === v)
  const canCreate = create && q.trim() && !options.some((o) => n(o.label) === n(q.trim()))
  const total = list.length + (canCreate ? 1 : 0)
  const pick = (i: number) => {
    if (i === list.length && canCreate) {
      create!(q.trim())
      setQ('')
      if (!multi) onClose()
      return
    }
    const o = list[i]
    if (!o) return
    onChange(o.value)
    if (!multi) onClose()
  }
  useEffect(() => setActive(0), [q])
  return (
    <Popover anchor={anchor} onClose={onClose} width={width}>
      <div className="picker">
        <input
          autoFocus
          className="picker-search"
          placeholder={placeholder}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(total - 1, a + 1)))
            else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(0, a - 1)))
            else if (e.key === 'Enter') (e.preventDefault(), pick(active))
          }}
        />
        <div className="picker-list" role="listbox" aria-multiselectable={multi}>
          {list.map((o, i) => (
            <div key={o.value}>
              {o.group && o.group !== list[i - 1]?.group && <div className="picker-group">{o.group}</div>}
              <button
                type="button"
                role="option"
                aria-selected={selected(o.value)}
                className={'picker-item' + (i === active ? ' active' : '')}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(i)}
              >
                {multi && <span className={'check' + (selected(o.value) ? ' on' : '')}>{selected(o.value) && <I.check size={12} />}</span>}
                {o.icon}
                <span className="picker-label">{o.label}</span>
                {o.hint && <span className="picker-hint">{o.hint}</span>}
                {!multi && selected(o.value) && <I.check size={14} className="picker-tick" />}
              </button>
            </div>
          ))}
          {canCreate && (
            <button
              type="button"
              className={'picker-item' + (active === list.length ? ' active' : '')}
              onMouseEnter={() => setActive(list.length)}
              onClick={() => pick(list.length)}
            >
              <I.plus size={14} /> Crear «{q.trim()}»
            </button>
          )}
          {!total && <div className="picker-empty">Sin resultados</div>}
        </div>
      </div>
    </Popover>
  )
}

/** Botón que abre un Picker. */
export function PickerButton({
  children,
  className = 'field-button',
  label,
  ...picker
}: Omit<Parameters<typeof Picker>[0], 'anchor' | 'onClose'> & { children: ReactNode; className?: string; label: string }) {
  const [el, setEl] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        ref={setEl}
        className={className}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {children}
      </button>
      {open && <Picker anchor={el} onClose={() => setOpen(false)} {...picker} />}
    </>
  )
}

/** Menú de acciones. */
export function Menu({
  items,
  label = 'Más acciones',
  icon,
}: {
  items: ({ label: string; icon?: ReactNode; danger?: boolean; run: () => void } | null)[]
  label?: string
  icon?: ReactNode
}) {
  const [el, setEl] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" ref={setEl} className="icon-button" aria-label={label} title={label} onClick={() => setOpen((o) => !o)}>
        {icon ?? <I.more />}
      </button>
      {open && (
        <Popover anchor={el} onClose={() => setOpen(false)} align="end" width={220}>
          <div className="menu" role="menu">
            {items.filter(Boolean).map((it) => (
              <button
                key={it!.label}
                role="menuitem"
                type="button"
                className={'picker-item' + (it!.danger ? ' danger' : '')}
                onClick={() => {
                  setOpen(false)
                  it!.run()
                }}
              >
                {it!.icon}
                {it!.label}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  )
}

// ───────────── Modal ─────────────
export function Modal({
  title,
  onClose,
  children,
  width = 640,
  footer,
  className = '',
}: {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  width?: number
  footer?: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        onClose()
      }
      if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
        if (!f.length) return
        const first = f[0],
          last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus())
        else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus())
      }
    }
    document.addEventListener('keydown', key)
    if (!ref.current?.contains(document.activeElement)) ref.current?.querySelector<HTMLElement>('[autofocus], input, textarea, button')?.focus()
    return () => {
      document.removeEventListener('keydown', key)
      prev?.focus?.()
    }
  }, [onClose])
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        className={'modal ' + className}
        style={{ width }}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
      >
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
            <I.close />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export function useConfirm() {
  const [state, setState] = useState<{ text: string; ok: string; resolve: (v: boolean) => void } | null>(null)
  const confirm = useCallback((text: string, ok = 'Eliminar') => new Promise<boolean>((resolve) => setState({ text, ok, resolve })), [])
  const node = state && (
    <Modal
      title="¿Seguro?"
      width={420}
      onClose={() => (state.resolve(false), setState(null))}
      footer={
        <>
          <button type="button" className="btn" onClick={() => (state.resolve(false), setState(null))}>
            Cancelar
          </button>
          <button type="button" className="btn btn-danger" autoFocus onClick={() => (state.resolve(true), setState(null))}>
            {state.ok}
          </button>
        </>
      }
    >
      <p>{state.text}</p>
    </Modal>
  )
  return [confirm, node] as const
}

// ───────────── Markdown ─────────────
marked.setOptions({ gfm: true, breaks: true })
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})
const ISSUE_REF = /(^|[\s(])([A-Z][A-Z0-9]{0,9}-\d+)\b/g

/** Convierte rutas relativas de adjuntos (LUDO-3/attachments/x.png) en URLs del servidor. */
/** URL real de un enlace del Markdown (los adjuntos se guardan con rutas relativas a la carpeta de issues). */
export function resolveUrl(url: string) {
  let u = url
  try {
    u = decodeURI(url)
  } catch {}
  const a = /^(?:\.\/)?(?:issues\/)?([A-Z][A-Z0-9]*-\d+)\/attachments\/(.+)$/.exec(u)
  return a ? at(`/api/issues/${encodeURIComponent(a[1])}/attachments/${encodeURIComponent(a[2])}`) : url
}
const RichEditor = lazy(() => import('./editor/RichEditor'))
const FileLibrary = lazy(() => import('./views/Files').then((m) => ({ default: m.FileLibraryPicker })))
type EditorMode = 'visual' | 'markdown' | 'preview'

function rewriteSrc(html: string) {
  return html.replace(/(src|href)="([^"]+)"/g, (m, attr, url: string) => {
    const a = /^(?:\.\/)?(?:issues\/)?([A-Z][A-Z0-9]*-\d+)\/attachments\/(.+)$/.exec(decodeURI(url))
    return a ? `${attr}="${at(`/api/issues/${encodeURIComponent(a[1])}/attachments/${encodeURIComponent(a[2])}`)}"` : m
  })
}

export function Markdown({ text, onToggleTask, empty }: { text: string; onToggleTask?: (index: number, checked: boolean) => void; empty?: ReactNode }) {
  const { byId, large, config } = useProject()
  // En proyectos grandes no están todas en memoria: se enlaza cualquier clave del proyecto.
  const known = (id: string) => byId.has(id) || (large && id.startsWith(config.key + '-'))
  const html = useMemo(() => {
    const raw = marked.parse(text ?? '', { async: false }) as string
    const clean = DOMPurify.sanitize(embedMedia(rewriteSrc(raw)), { ADD_ATTR: ['target', 'controls', 'preload'], ADD_TAGS: ['video', 'audio'] })
    // Enlaza referencias a issues (LUDO-12) fuera de etiquetas y código.
    return clean.replace(/(<code[\s\S]*?<\/code>|<a [\s\S]*?<\/a>|<[^>]+>)|([^<]+)/g, (m, tag, txt) =>
      tag
        ? tag
        : txt.replace(ISSUE_REF, (all: string, pre: string, id: string) =>
            known(id) ? `${pre}<a href="${at(`/issue/${id}`)}" data-issue="${id}" class="issue-ref">${id}</a>` : all,
          ),
    )
  }, [text, byId, large, config.key])  // eslint-disable-line react-hooks/exhaustive-deps
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const boxes = ref.current?.querySelectorAll<HTMLInputElement>('input[type=checkbox]') ?? []
    boxes.forEach((b, i) => {
      b.disabled = !onToggleTask
      b.onclick = (e) => {
        e.stopPropagation()
        onToggleTask?.(i, b.checked)
      }
      b.closest('li')?.classList.add('task-item')
    })
  }, [html, onToggleTask])
  // Avisos (citas que empiezan por su emoji o por «[!TIP]») y resaltado de los bloques de código.
  useEffect(() => {
    const root = ref.current
    if (!root) return
    for (const q of root.querySelectorAll<HTMLElement>('blockquote')) {
      const c = calloutOf(q.textContent ?? '', calloutsOf(config))
      if (!c) continue
      q.classList.add('callout', 'callout-' + c.id)
      q.style.setProperty('--co', c.color)
      // Alerta al estilo GitHub: «[!TIP]» se sustituye por el emoji y el título.
      const first = q.querySelector('p')
      if (first && /^\s*\[!\w+\]/.test(first.textContent ?? '')) {
        const walker = document.createTreeWalker(first, NodeFilter.SHOW_TEXT)
        const t = walker.nextNode() as Text | null
        if (t) t.textContent = (t.textContent ?? '').replace(/^\s*\[!\w+\]\s*/, '')
        const title = document.createElement('strong')
        title.textContent = `${c.emoji} ${c.label}`
        title.className = 'callout-title'
        first.prepend(title)
      }
    }
    const blocks = [...root.querySelectorAll<HTMLElement>('pre > code')]
    if (!blocks.length) return
    let live = true
    void import('highlight.js/lib/common').then(({ default: hljs }) => {
      if (!live) return
      for (const code of blocks) {
        const lang = normLang(/language-([\w#+-]+)/.exec(code.className)?.[1])
        if (lang) code.parentElement?.setAttribute('data-lang', langName(lang))
        if (lang && hljs.getLanguage(lang) && !code.dataset.highlighted) {
          code.innerHTML = hljs.highlight(code.textContent ?? '', { language: lang, ignoreIllegals: true }).value
          code.dataset.highlighted = 'yes'
          code.classList.add('hljs')
        }
      }
    })
    return () => {
      live = false
    }
  }, [html, config.callouts])
  if (!text?.trim()) return <>{empty}</>
  return (
    <div
      ref={ref}
      className="markdown"
      onClick={(e) => {
        const a = (e.target as HTMLElement).closest('a[data-issue]') as HTMLAnchorElement | null
        if (a && !e.ctrlKey && !e.metaKey) {
          e.preventDefault()
          dispatchEvent(new CustomEvent('neco:open-issue', { detail: a.dataset.issue }))
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

/** ![nombre](vídeo.mp4) se ve como vídeo y ![nombre](audio.mp3) como audio; los adjuntos enlazados, como ficha de archivo. */
function embedMedia(html: string) {
  return html
    .replace(/<img ([^>]*?)src="([^"]+\.(mp4|webm|mov|m4v|ogv))"([^>]*)>/gi, '<video src="$2" controls preload="metadata" class="md-video"></video>')
    .replace(/<img ([^>]*?)src="([^"]+\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba))"([^>]*)>/gi, '<audio src="$2" controls preload="metadata" class="md-audio"></audio>')
    .replace(/<a href="(\/api\/issues\/[^"]+\/attachments\/[^"]+)"/g, '<a href="$1" class="md-file" target="_blank"')
}

/** Cambia la casilla n-ésima de la lista de tareas en el texto Markdown. */
export function toggleTask(text: string, index: number, checked: boolean) {
  let n = -1
  return text.replace(/^(\s*[-*+] \[)( |x|X)(\] )/gm, (m, a, _b, c) => (++n === index ? a + (checked ? 'x' : ' ') + c : m))
}

export function MarkdownEditor({
  value,
  onChange,
  onSave,
  onCancel,
  onUpload,
  placeholder,
  autoFocus,
  minRows = 6,
  saveLabel = 'Guardar',
}: {
  value: string
  onChange: (v: string) => void
  onSave?: () => void
  onCancel?: () => void
  onUpload?: (files: File[]) => Promise<string[]>
  placeholder?: string
  autoFocus?: boolean
  minRows?: number
  saveLabel?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  // Texto más reciente: lo que llega tarde (subidas, grabaciones) se añade a lo escrito mientras tanto, no a una versión vieja.
  const latest = useRef(value)
  latest.current = value
  const append = (md: string[]) => {
    if (!md.length) return
    const v = latest.current
    onChange(v + (v.endsWith('\n') || !v ? '' : '\n\n') + md.join('\n\n'))
  }
  const [mode, setModeState] = useState<EditorMode>(() => {
    try {
      const m = localStorage.getItem('neco-editor-mode')
      return m === 'markdown' || m === 'visual' ? m : 'visual'
    } catch {
      return 'visual'
    }
  })
  const setMode = (m: EditorMode) => {
    setModeState(m)
    if (m !== 'preview')
      try {
        localStorage.setItem('neco-editor-mode', m)
      } catch {}
  }
  const preview = mode === 'preview'
  const [drag, setDrag] = useState(false)
  const [library, setLibrary] = useState<((md: string | undefined) => void) | null>(null)
  const { toast } = useToast()
  const P = useProject()
  const pickFile = () => new Promise<string | undefined>((resolve) => setLibrary(() => resolve))
  const hooks = useMemo(
    () => ({
      onUpload: onUpload && (async (f: File[]) => (await onUpload(f).catch((e) => (toast((e as Error).message, 'error'), []))) as string[]),
      pickFile,
      people: inTeam(P.config),
      callouts: calloutsOf(P.config),
      issues: () => P.issues,
      resolve: resolveUrl,
    }),
    [onUpload, P.config.members, P.config.callouts, P.issues], // eslint-disable-line react-hooks/exhaustive-deps
  )
  useLayoutEffect(() => {
    const t = ref.current
    if (!t) return
    t.style.height = 'auto'
    t.style.height = Math.min(640, t.scrollHeight + 2) + 'px'
  }, [value, mode])
  const wrap = (before: string, after = before, placeholderText = '') => {
    const t = ref.current!
    const { selectionStart: s, selectionEnd: e } = t
    const sel = value.slice(s, e) || placeholderText
    const next = value.slice(0, s) + before + sel + after + value.slice(e)
    onChange(next)
    requestAnimationFrame(() => {
      t.focus()
      t.setSelectionRange(s + before.length, s + before.length + sel.length)
    })
  }
  const linePrefix = (prefix: string) => {
    const t = ref.current!
    const s = value.lastIndexOf('\n', t.selectionStart - 1) + 1
    const next = value.slice(0, s) + prefix + value.slice(s)
    onChange(next)
    requestAnimationFrame(() => {
      t.focus()
      t.setSelectionRange(t.selectionStart + prefix.length, t.selectionStart + prefix.length)
    })
  }
  const insert = (text: string) => {
    const t = ref.current
    const v = latest.current
    const s = t?.selectionStart ?? v.length
    const e = t?.selectionEnd ?? v.length
    onChange(v.slice(0, s) + text + v.slice(e))
  }
  const doUpload = async (files: File[]) => {
    if (!onUpload || !files.length) return
    try {
      const md = await onUpload(files)
      insert(md.join('\n'))
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const tools: [string, ReactNode, () => void][] = [
    ['Negrita (Ctrl+B)', <b>B</b>, () => wrap('**', '**', 'texto')],
    ['Cursiva (Ctrl+I)', <i>I</i>, () => wrap('_', '_', 'texto')],
    ['Encabezado', <span>H</span>, () => linePrefix('## ')],
    ['Lista', <I.list size={15} />, () => linePrefix('- ')],
    ['Casilla de verificación', <I.checklist size={15} />, () => linePrefix('- [ ] ')],
    ['Código', <span className="mono">{'</>'}</span>, () => wrap('`', '`', 'código')],
    ['Enlace', <I.link size={15} />, () => wrap('[', '](https://)', 'texto')],
    ['Cita', <span>❝</span>, () => linePrefix('> ')],
  ]
  return (
    <div
      className={'md-editor mode-' + mode + (drag ? ' drag' : '')}
      onDragOver={(e) => {
        if (mode !== 'visual' && onUpload && e.dataTransfer.types.includes('Files')) (e.preventDefault(), setDrag(true))
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        if (mode === 'visual' || !onUpload || !e.dataTransfer.files.length) return
        e.preventDefault()
        setDrag(false)
        void doUpload([...e.dataTransfer.files])
      }}
    >
      <div className="md-toolbar">
        <div className="seg" role="group" aria-label="Modo del editor">
          <button type="button" aria-pressed={mode === 'visual'} onClick={() => setMode('visual')} title="Editor visual: «/» para insertar bloques">
            Visual
          </button>
          <button type="button" aria-pressed={mode === 'markdown'} onClick={() => setMode('markdown')} title="Escribir el Markdown directamente">
            Markdown
          </button>
          <button type="button" aria-pressed={preview} onClick={() => setMode('preview')}>
            Vista previa
          </button>
        </div>
        {mode === 'visual' && (
          <div className="md-tools">
            <span className="muted small md-hint">
              <Kbd>/</Kbd> bloques · <Kbd>@</Kbd> personas · <Kbd>#</Kbd> issues
            </span>
            {onUpload && (
              <label className="md-attach" title="Subir archivos (también puedes pegarlos o arrastrarlos)">
                <I.upload size={15} />
                <input
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])]
                    e.target.value = ''
                    if (files.length)
                      void onUpload(files)
                        .then(append)
                        .catch((err) => toast((err as Error).message, 'error'))
                  }}
                />
              </label>
            )}
            <button type="button" title="Insertar de la biblioteca de archivos" aria-label="Biblioteca de archivos" onClick={() => void pickFile().then((md) => md && onChange(value + (value.endsWith('\n') || !value ? '' : '\n\n') + md))}>
              <I.folderOpen size={15} />
            </button>
            {onUpload && <Recorder compact onDone={(f) => void onUpload([f]).then(append).catch((err) => toast((err as Error).message, 'error'))} />}
          </div>
        )}
        {mode === 'markdown' && (
          <div className="md-tools">
            {tools.map(([t, icon, fn]) => (
              <button key={t} type="button" title={t} aria-label={t} onClick={fn}>
                {icon}
              </button>
            ))}
            {onUpload && (
              <label className="md-attach" title="Adjuntar archivo (o arrastra / pega)">
                <I.paperclip size={15} />
                <input type="file" multiple hidden onChange={(e) => (void doUpload([...(e.target.files ?? [])]), (e.target.value = ''))} />
              </label>
            )}
            <button type="button" title="Insertar de la biblioteca de archivos" aria-label="Biblioteca de archivos" onClick={() => void pickFile().then((md) => md && insert(md))}>
              <I.folderOpen size={15} />
            </button>
            {onUpload && <Recorder compact onDone={(f) => void doUpload([f])} />}
          </div>
        )}
      </div>
      {mode === 'visual' ? (
        <Suspense fallback={<div className="ed-loading" style={{ minHeight: minRows * 22 }} />}>
          <RichEditor value={value} onChange={onChange} onSave={onSave} onCancel={onCancel} placeholder={placeholder} autoFocus={autoFocus} hooks={hooks} minHeight={minRows * 22} />
        </Suspense>
      ) : preview ? (
        <div className="md-preview">
          <Markdown text={value} empty={<p className="muted">Nada que previsualizar.</p>} />
        </div>
      ) : (
        <textarea
          ref={ref}
          value={value}
          rows={minRows}
          autoFocus={autoFocus}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => {
            const files = [...e.clipboardData.files]
            if (files.length && onUpload) {
              e.preventDefault()
              void doUpload(files)
            }
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') (e.preventDefault(), onSave?.())
            else if (e.key === 'Escape' && onCancel) (e.preventDefault(), e.stopPropagation(), onCancel())
            else if ((e.ctrlKey || e.metaKey) && e.key === 'b') (e.preventDefault(), wrap('**'))
            else if ((e.ctrlKey || e.metaKey) && e.key === 'i') (e.preventDefault(), wrap('_'))
            else if (e.key === 'Enter' && !e.shiftKey) {
              // Continúa listas automáticamente
              const t = e.currentTarget
              const s = value.lastIndexOf('\n', t.selectionStart - 1) + 1
              const line = value.slice(s, t.selectionStart)
              const m = /^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)\. )/.exec(line)
              if (m) {
                e.preventDefault()
                if (line.trim() === m[2].trim()) {
                  onChange(value.slice(0, s) + value.slice(t.selectionStart))
                  return
                }
                const bullet = m[3] ? Number(m[3]) + 1 + '. ' : m[2].replace(/\[[xX]\]/, '[ ]')
                insert('\n' + m[1] + bullet)
                const pos = t.selectionStart + 1 + m[1].length + bullet.length
                requestAnimationFrame(() => t.setSelectionRange(pos, pos))
              }
            }
          }}
        />
      )}
      {library && (
        <Suspense fallback={null}>
          <FileLibrary
            onClose={() => (library(undefined), setLibrary(null))}
            onPick={(md) => (library(md), setLibrary(null))}
          />
        </Suspense>
      )}
      {(onSave || onCancel) && (
        <div className="md-actions">
          <span className="muted small">Ctrl+Enter para guardar{onUpload ? ' · pega o arrastra archivos' : ''}</span>
          {onCancel && (
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancelar
            </button>
          )}
          {onSave && (
            <button type="button" className="btn btn-primary" onClick={onSave}>
              {saveLabel}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <img className="mascot" src={at('/brand/mago.png')} alt="" width={104} draggable={false} />
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <div className="empty-body">{children}</div>}
    </div>
  )
}

export function ToastRegion() {
  const { toasts, dismiss } = useToast()
  return createPortal(
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={'toast toast-' + t.kind}>
          <span>{t.text}</span>
          {t.action && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (t.action!.run(), dismiss(t.id))}>
              {t.action.label}
            </button>
          )}
          <button type="button" className="icon-button" aria-label="Cerrar aviso" onClick={() => dismiss(t.id)}>
            <I.close size={14} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  )
}

/** Barra de progreso de checklist. */
export function Progress({ done, total, compact }: { done: number; total: number; compact?: boolean }) {
  if (!total) return null
  const pct = Math.round((done / total) * 100)
  return (
    <span className={'progress' + (compact ? ' compact' : '')} title={`${done} de ${total} completadas`}>
      <span className="progress-bar">
        <span style={{ width: pct + '%' }} className={pct === 100 ? 'full' : ''} />
      </span>
      <span className="progress-text">
        {done}/{total}
      </span>
    </span>
  )
}

export const useOptions = () => {
  const { config, sprints } = useProject()
  return useMemo(
    () => ({
      status: config.statuses.map<Option>((s) => ({
        value: s.id,
        label: s.name,
        icon: <span className="dot" style={{ background: s.color ?? '#8590a2' }} />,
        group: { todo: 'Por hacer', doing: 'En curso', done: 'Hecho' }[s.category],
      })),
      type: config.types.map<Option>((t) => ({ value: t.id, label: t.name, icon: <TypeGlyph icon={t.icon} color={t.color} /> })),
      priority: config.priorities.map<Option>((p) => ({ value: p.id, label: p.name, icon: <PriorityGlyph icon={p.icon} color={p.color} /> })),
      member: [
        { value: '', label: 'Sin asignar', icon: <Avatar size={20} /> },
        ...inTeam(config).map<Option>((m) => ({ value: m.id, label: m.name, icon: <Avatar id={m.id} size={20} />, hint: m.role ?? m.email })),
      ],
      sprint: [
        { value: '', label: 'Backlog (sin sprint)', icon: <I.inbox size={15} /> },
        ...sprints
          .filter((s) => s.state !== 'closed')
          .map<Option>((s) => ({ value: s.id, label: s.name, icon: <I.sprint size={15} />, hint: s.state === 'active' ? 'activo' : '' })),
      ],
      points: config.points.map<Option>((p) => ({ value: String(p), label: String(p) })),
    }),
    [config, sprints],
  )
}

/** Grabar una nota de voz con el micrófono. `compact`: solo icono (barras de herramientas del editor). */
export function Recorder({ onDone, compact }: { onDone: (f: File) => void; compact?: boolean }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null)
  const [secs, setSecs] = useState(0)
  const { toast } = useToast()
  useEffect(() => {
    if (!rec) return
    const t = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [rec])
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices) return null
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream)
      const chunks: Blob[] = []
      r.ondataavailable = (e) => chunks.push(e.data)
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        const type = r.mimeType || 'audio/webm'
        const ext = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm'
        onDone(new File(chunks, `nota-de-voz-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${ext}`, { type }))
      }
      r.start()
      setSecs(0)
      setRec(r)
    } catch {
      toast('No se pudo acceder al micrófono.', 'error')
    }
  }
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  if (compact)
    return rec ? (
      <button type="button" className="md-rec recording" title="Detener la grabación e insertarla" aria-label={'Detener la grabación (' + time + ')'} onClick={() => (rec.stop(), setRec(null))}>
        <I.stop size={13} /> {time}
      </button>
    ) : (
      <button type="button" className="md-rec" title="Grabar una nota de voz e insertarla" aria-label="Grabar audio" onClick={start}>
        <I.mic size={15} />
      </button>
    )
  return rec ? (
    <button type="button" className="btn btn-sm btn-rec" onClick={() => (rec.stop(), setRec(null))}>
      <I.stop size={14} /> Detener · {time}
    </button>
  ) : (
    <button type="button" className="btn btn-sm" onClick={start}>
      <I.mic size={14} /> Nota de voz
    </button>
  )
}
