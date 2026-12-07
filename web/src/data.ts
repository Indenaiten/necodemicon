import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { matcher } from './query'
import { useProject } from './state'
import type { Config, Issue } from '../../src/types'

/*
 Datos para las vistas, iguales en proyectos pequeños y grandes:
 - pequeños: todo está en memoria y se filtra aquí (instantáneo);
 - grandes: se pide al servidor solo la porción que la vista necesita, por páginas.
*/

export type SortKey = 'rank' | 'updated' | 'created' | 'priority' | 'status' | 'id' | 'due' | 'title' | 'points' | 'assignee'

/** Mismo orden que el índice del servidor. */
export function localSort(list: Issue[], config: Config, sort: string = 'rank', order?: 'asc' | 'desc') {
  const pos = (arr: { id: string }[]) => new Map(arr.map((x, k) => [x.id, k]))
  const sp = pos(config.statuses)
  const pp = pos(config.priorities)
  const num = (i: Issue) => Number(i.id.split('-')[1])
  const cmp: Record<string, (a: Issue, b: Issue) => number> = {
    rank: (a, b) => a.rank - b.rank || num(a) - num(b),
    updated: (a, b) => b.updated.localeCompare(a.updated) || num(b) - num(a),
    created: (a, b) => b.created.localeCompare(a.created) || num(b) - num(a),
    priority: (a, b) => (pp.get(a.priority) ?? 999) - (pp.get(b.priority) ?? 999) || a.rank - b.rank,
    status: (a, b) => (sp.get(a.status) ?? 999) - (sp.get(b.status) ?? 999) || a.rank - b.rank,
    id: (a, b) => num(b) - num(a),
    due: (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.rank - b.rank,
    title: (a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }),
    points: (a, b) => (b.points ?? -1) - (a.points ?? -1) || a.rank - b.rank,
    assignee: (a, b) => (a.assignee ?? '~').localeCompare(b.assignee ?? '~') || a.rank - b.rank,
  }
  const f = cmp[sort] ?? cmp.rank
  const natural: Record<string, 'asc' | 'desc'> = { updated: 'desc', created: 'desc', id: 'desc', points: 'desc' }
  const flip = order && order !== (natural[sort] ?? 'asc')
  return [...list].sort(flip ? (a, b) => f(b, a) : f)
}

/**
 * Issues que cumplen una consulta, ordenadas. En proyectos grandes llegan por páginas (`more` pide la siguiente).
 * Los elementos se leen de la caché del proyecto, así los cambios optimistas se ven al momento.
 */
export function useIssues(q: string, o: { sort?: string; order?: 'asc' | 'desc'; pageSize?: number; enabled?: boolean } = {}) {
  const P = useProject()
  const { sort = 'rank', order, pageSize = 200, enabled = true } = o
  // Proyecto pequeño: en memoria
  const local = useMemo(() => {
    if (P.large || !enabled) return null
    const test = matcher(q, { config: P.config, me: P.me, sprints: P.sprints, issues: P.issues })
    return localSort(P.issues.filter(test), P.config, sort, order)
  }, [P.large, P.issues, P.config, P.me, P.sprints, q, sort, order, enabled])
  // Proyecto grande: servidor
  const [ids, setIds] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const [capped, setCapped] = useState(false)
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)
  const { query, lookup, large, version } = P
  useEffect(() => {
    if (!large || !enabled) return
    const n = ++seq.current
    setLoading(true)
    void query(q, { sort, order, limit: pageSize })
      .then((r) => {
        if (n !== seq.current) return
        setIds(r.items.map((i) => i.id))
        setTotal(r.total)
        setCapped(!!r.capped)
        // Padres (épicas) para las etiquetas de las tarjetas
        const parents = [...new Set(r.items.map((i) => i.parent).filter((x): x is string => !!x))]
        if (parents.length) void lookup(parents)
      })
      .catch(() => {})
      .finally(() => n === seq.current && setLoading(false))
  }, [large, enabled, q, sort, order, pageSize, version, query, lookup])
  const more = useCallback(async () => {
    if (!large || ids.length >= total) return
    const r = await query(q, { sort, order, limit: pageSize, offset: ids.length })
    setTotal(r.total)
    setCapped(!!r.capped)
    setIds((prev) => {
      const seen = new Set(prev)
      return [...prev, ...r.items.map((i) => i.id).filter((id) => !seen.has(id))]
    })
  }, [large, ids.length, total, query, q, sort, order, pageSize])
  if (local) return { items: local, total: local.length, capped: false, label: fmtTotal(local.length, false), loading: false, hasMore: false, more: async () => {} }
  const items = ids.map((id) => P.byId.get(id)).filter((x): x is Issue => !!x)
  return { items, total, capped, label: fmtTotal(total, capped), loading, hasMore: items.length < total, more }
}

/** Recuentos agrupados (estado, persona, sprint, tipo, prioridad o padre) para una consulta. */
export function useCounts(q: string, by: 'status' | 'assignee' | 'sprint' | 'type' | 'priority' | 'parent', enabled = true, points = false) {
  const P = useProject()
  const local = useMemo(() => {
    if (P.large || !enabled) return null
    const test = matcher(q, { config: P.config, me: P.me, sprints: P.sprints, issues: P.issues })
    const out: Record<string, { count: number; points: number }> = {}
    for (const i of P.issues)
      if (test(i)) {
        const k = (i[by] as string | undefined) ?? ''
        out[k] ??= { count: 0, points: 0 }
        out[k].count++
        out[k].points += i.points ?? 0
      }
    return out
  }, [P.large, P.issues, P.config, P.me, P.sprints, q, by, enabled])
  const [remote, setRemote] = useState<Record<string, { count: number; points: number }>>({})
  const { counts, large, version } = P
  useEffect(() => {
    if (!large || !enabled) return
    let live = true
    void counts(q, by, points)
      .then((r) => live && setRemote(r))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [large, enabled, q, by, version, counts, points])
  return local ?? remote
}

/**
 * Opciones de issue para un selector (padre, vínculo…). En proyectos grandes busca en el servidor mientras se escribe.
 * `base` restringe (p. ej. «is:epic»); `skip` quita una issue (la propia).
 */
export function useIssueOptions(base: string, skip?: string) {
  const P = useProject()
  const [text, setText] = useState('')
  const [found, setFound] = useState<Issue[]>([])
  const { large, query } = P
  useEffect(() => {
    if (!large) return
    const t = setTimeout(() => void query(`${base} ${text}`.trim(), { limit: 50, sort: 'updated' }).then((r) => setFound(r.items)), text ? 150 : 0)
    return () => clearTimeout(t)
  }, [large, base, text, query])
  const local = useMemo(() => {
    if (large) return null
    const test = matcher(base, { config: P.config, me: P.me, sprints: P.sprints, issues: P.issues })
    return P.issues.filter(test)
  }, [large, base, P.issues, P.config, P.me, P.sprints])
  return { issues: (local ?? found).filter((i) => i.id !== skip), onQuery: large ? setText : undefined }
}

/**
 * Ventana de filas visibles para listas muy largas: solo se pintan las que se ven (más un margen).
 * `ref` es el primer elemento de la lista; el contenedor con scroll es la vista.
 */
export function useWindowed(count: number, ref: React.RefObject<HTMLElement | null>, estimate = 41, overscan = 15) {
  const [range, setRange] = useState({ start: 0, end: Math.min(count, 80) })
  const [rowH, setRowH] = useState(estimate)
  // Altura real de una fila (la primera pintada)
  useLayoutEffect(() => {
    const row = ref.current?.querySelector<HTMLElement>(':scope > tr:not([aria-hidden]):not(.group-row)')
    const h = row?.offsetHeight
    if (h && Math.abs(h - rowH) > 1) setRowH(h)
  })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const scroller = (el.closest('.view') as HTMLElement | null) ?? (document.scrollingElement as HTMLElement)
    const update = () => {
      const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top
      const first = Math.floor(Math.max(0, -top) / rowH)
      const visible = Math.ceil(scroller.clientHeight / rowH)
      const start = Math.max(0, first - overscan)
      const end = Math.min(count, first + visible + overscan)
      setRange((r) => (r.start === start && r.end === end ? r : { start, end }))
    }
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    addEventListener('resize', update)
    return () => {
      scroller.removeEventListener('scroll', update)
      removeEventListener('resize', update)
    }
  }, [count, rowH, overscan, ref])
  const end = Math.min(range.end, count)
  return { start: Math.min(range.start, end), end, padTop: Math.min(range.start, end) * rowH, padBottom: Math.max(0, count - end) * rowH }
}

/** «1.234» o, si el servidor dejó de contar, «10.000+». */
export function fmtTotal(n: number, capped?: boolean) {
  return n.toLocaleString('es') + (capped ? '+' : '')
}
