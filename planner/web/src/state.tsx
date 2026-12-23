import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { boardKey } from '../../src/boards'
import { api } from './api'
import { at, herePath } from './base'
import type { Config, GitStatus, Issue, Sprint, TeamMember, Template } from '../../src/types'

// ───────────── Router mínimo (history API) ─────────────
export type Route = { path: string; params: URLSearchParams }
const read = (): Route => ({ path: herePath(), params: new URLSearchParams(location.search) })
const RouterCtx = createContext<{ route: Route; go: (to: string, replace?: boolean) => void }>(null!)
export function Router({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const on = () => setRoute(read())
    addEventListener('popstate', on)
    return () => removeEventListener('popstate', on)
  }, [])
  const go = useCallback((to: string, replace = false) => {
    const target = new URL(to, location.origin + herePath())
    const board = new URLSearchParams(location.search).get('board')
    if (board && !target.searchParams.has('board')) target.searchParams.set('board', board)
    if (target.searchParams.get('board') === '*') target.searchParams.delete('board')
    to = at(target.pathname + target.search)
    if (to === location.pathname + location.search) return
    if (replace) history.replaceState(null, '', to)
    else history.pushState(null, '', to)
    setRoute(read())
  }, [])
  return <RouterCtx.Provider value={{ route, go }}>{children}</RouterCtx.Provider>
}
export const useRouter = () => useContext(RouterCtx)
/** Cambia parámetros de la URL conservando la ruta. */
export function useParam(name: string): [string, (v: string | null, replace?: boolean) => void] {
  const { route, go } = useRouter()
  const set = useCallback(
    (v: string | null, replace = true) => {
      const p = new URLSearchParams(location.search)
      if (v) p.set(name, v)
      else p.delete(name)
      const s = p.toString()
      go(herePath() + (s ? '?' + s : ''), replace)
    },
    [go, name],
  )
  return [route.params.get(name) ?? '', set]
}

// ───────────── Avisos ─────────────
export type Toast = { id: number; text: string; kind: 'ok' | 'error' | 'info'; action?: { label: string; run: () => void } }
const ToastCtx = createContext<{
  toasts: Toast[]
  toast: (text: string, kind?: Toast['kind'], action?: Toast['action']) => void
  dismiss: (id: number) => void
}>(null!)
export function Toasts({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const seq = useRef(0)
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const toast = useCallback(
    (text: string, kind: Toast['kind'] = 'ok', action?: Toast['action']) => {
      const id = ++seq.current
      setToasts((t) => [...t.slice(-3), { id, text, kind, action }])
      setTimeout(() => dismiss(id), kind === 'error' ? 8000 : 4000)
    },
    [dismiss],
  )
  return <ToastCtx.Provider value={{ toasts, toast, dismiss }}>{children}</ToastCtx.Provider>
}
export const useToast = () => useContext(ToastCtx)

// ───────────── Datos del proyecto ─────────────
type ProjectState = {
  workspaces: string[]
  root: string
  config: Config
  me: string
  user: string
  issues: Issue[]
  sprints: Sprint[]
  templates: Template[]
  git: GitStatus | null
  byId: Map<string, Issue>
  reload: () => Promise<void>
  reloadGit: () => Promise<void>
  /** Actualiza una issue con respuesta optimista. */
  patch: (id: string, patch: Partial<Issue>) => Promise<Issue | undefined>
  create: (input: Partial<Issue> & { title: string; template?: string }) => Promise<Issue | undefined>
  run: <T>(fn: () => Promise<T>, ok?: string) => Promise<T | undefined>
  version: number
  /**
   * Proyecto grande: la web no carga todas las issues. `issues` queda vacío y cada vista pide lo suyo con
   * `query` (o el hook useIssues); `byId` es una caché con lo ya visto.
   */
  large: boolean
  count?: number
  indexing?: { phase: string; done: number; total: number }
  query: (q: string, o?: { sort?: string; order?: 'asc' | 'desc'; limit?: number; offset?: number }) => Promise<{ total: number; capped?: boolean; items: Issue[] }>
  counts: (q: string, by: string, points?: boolean) => Promise<Record<string, { count: number; points: number }>>
  lookup: (ids: string[]) => Promise<Issue[]>
}
const ProjectCtx = createContext<ProjectState | null>(null)
export const useProject = () => useContext(ProjectCtx)!

export function ProjectProvider({ children, onMissing }: { children: ReactNode; onMissing: () => void }) {
  type Base = Omit<ProjectState, 'workspaces' | 'byId' | 'reload' | 'reloadGit' | 'patch' | 'create' | 'run' | 'query' | 'counts' | 'lookup'>
  const [state, setState] = useState<Base | null>(null)
  const requested = useRouter().route.params.get('board')
  const workspaces = useMemo(() => {
    const config = state?.config
    if (!requested || !config) return []
    const keys = [config.key, ...(config.boards ?? []).map(b => b.key)]
    return keys.filter(key => requested.split(',').includes(key))
  }, [requested, state?.config])
  const scopeQuery = useCallback((q: string) => workspaces.length ? `board:${workspaces.join(',')} ${q}`.trim() : q, [workspaces])
  const { toast } = useToast()
  const busy = useRef(0)
  // Cuántas veces ha empezado o terminado un cambio: lo que se pidió antes del último ya no vale (detrás viene otra recarga).
  const turn = useRef(0)
  // Caché de issues vistas (modo grande)
  const cache = useRef(new Map<string, Issue>())
  const [cacheVer, setCacheVer] = useState(0)
  const remember = useCallback((items: Issue[]) => {
    if (!items.length) return
    for (const i of items) cache.current.set(i.id, i)
    setCacheVer((v) => v + 1)
  }, [])
  const load = useCallback(async () => {
    const asked = turn.current
    try {
      const [p, sprints, templates] = await Promise.all([
        api<{ root: string; config: Config; me: string; user: string; count?: number; large?: boolean; indexing?: Base['indexing'] }>('project'),
        api<Sprint[]>('sprints'),
        api<Template[]>('templates'),
      ])
      const issues = p.large ? [] : await api<Issue[]>('issues')
      if (busy.current || asked !== turn.current) return
      setState((s) => ({ ...p, large: !!p.large, issues, sprints, templates, git: s?.git ?? null, version: (s?.version ?? 0) + 1 }))
    } catch (e) {
      if ((e as { status?: number }).status === 409) onMissing()
      else toast((e as Error).message, 'error')
    }
  }, [onMissing, toast])
  const reloadGit = useCallback(async () => {
    try {
      const git = await api<GitStatus>('git')
      setState((s) => (s ? { ...s, git } : s))
    } catch {}
  }, [])
  useEffect(() => {
    void load().then(reloadGit)
  }, [load, reloadGit])
  // Cambios en disco (otro editor, git pull…) → recarga
  useEffect(() => {
    let es: EventSource | undefined, t: ReturnType<typeof setTimeout>, idle: ReturnType<typeof setTimeout>
    const listen = () => {
      es = new EventSource(at('/api/events'))
      es.addEventListener('change', () => {
        clearTimeout(t)
        t = setTimeout(() => {
          if (busy.current) return
          void load()
          void reloadGit()
        }, 150)
      })
      es.addEventListener('project', () => location.assign(at('/board')))
      es.addEventListener('index', (ev) => {
        const pr = JSON.parse((ev as MessageEvent).data) as { phase: string; done: number; total: number }
        setState((s) => (s ? { ...s, indexing: pr.phase === 'done' ? undefined : pr } : s))
        if (pr.phase === 'done') void load()
      })
    }
    // El navegador solo permite seis conexiones a la vez con la misma dirección. Una página de la que se ha salido (se queda
    // guardada para «Atrás») suelta la suya enseguida, y una pestaña que no se ve, al rato. Al volver se ponen al día.
    const quiet = () => { clearTimeout(idle); es?.close(); es = undefined }
    const seen = () => {
      clearTimeout(idle)
      if (document.hidden) idle = setTimeout(quiet, 10_000)
      else if (!es) { listen(); void load(); void reloadGit() }
    }
    const events = [[document, 'visibilitychange', seen], [window, 'pageshow', seen], [window, 'pagehide', quiet]] as const
    listen()
    for (const [on, name, fn] of events) on.addEventListener(name, fn)
    return () => { for (const [on, name, fn] of events) on.removeEventListener(name, fn); quiet() }
  }, [load, reloadGit])

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, ok?: string) => {
      busy.current++
      turn.current++
      try {
        const r = await fn()
        if (ok) toast(ok)
        return r
      } catch (e) {
        toast((e as Error).message, 'error')
        return undefined
      } finally {
        busy.current--
        turn.current++
        await load()
        void reloadGit()
      }
    },
    [load, reloadGit, toast],
  )
  const patch = useCallback(
    async (id: string, p: Partial<Issue>) => {
      setState((s) => (s ? { ...s, issues: s.issues.map((i) => (i.id === id ? { ...i, ...p } : i)) } : s))
      const cur = cache.current.get(id)
      if (cur) remember([{ ...cur, ...p }])
      const r = await run(() => api<Issue>('issues/' + id, 'PATCH', p))
      if (r) remember([r])
      return r
    },
    [run, remember],
  )
  const query = useCallback(
    async (q: string, o: { sort?: string; order?: 'asc' | 'desc'; limit?: number; offset?: number } = {}) => {
      const sp = new URLSearchParams({ q: scopeQuery(q), limit: String(o.limit ?? 100), offset: String(o.offset ?? 0) })
      if (o.sort) sp.set('sort', o.sort)
      if (o.order) sp.set('order', o.order)
      const r = await api<{ total: number; items: Issue[] }>('issues?' + sp)
      remember(r.items)
      return r
    },
    [remember, scopeQuery],
  )
  const counts = useCallback((q: string, by: string, points?: boolean) => api<Record<string, { count: number; points: number }>>(`issues/_counts?q=${encodeURIComponent(scopeQuery(q))}&by=${by}${points ? '&points=1' : ''}`), [scopeQuery])
  const lookup = useCallback(
    async (ids: string[]) => {
      const missing = [...new Set(ids)].filter((id) => id && !cache.current.has(id))
      if (missing.length) remember(await api<Issue[]>('issues/_lookup?ids=' + encodeURIComponent(missing.join(','))))
      return ids.map((id) => cache.current.get(id)).filter((x): x is Issue => !!x)
    },
    [remember],
  )
  const create = useCallback((input: Partial<Issue> & { title: string; template?: string }) => run(() => api<Issue>('issues', 'POST', input)), [run])
  const issues = useMemo(() => workspaces.length && state && !state.large
    ? state.issues.filter(i => workspaces.includes(boardKey(state.config, i.id))) : state?.issues ?? [], [state, workspaces])
  const sprints = useMemo(() => workspaces.length && state
    ? state.sprints.filter(s => workspaces.includes(s.board ?? state.config.key)) : state?.sprints ?? [], [state, workspaces])
  const value = useMemo<ProjectState | null>(
    () =>
      state && {
        ...state,
        workspaces,
        issues,
        sprints,
        byId: state.large ? new Map(cache.current) : new Map(state.issues.map((i) => [i.id, i])),
        reload: load,
        reloadGit,
        patch,
        create,
        run,
        query,
        counts,
        lookup,
      },
    [state, workspaces, issues, sprints, load, reloadGit, patch, create, run, query, counts, lookup, cacheVer], // eslint-disable-line react-hooks/exhaustive-deps
  )
  if (!value)
    return (
      <div className="splash">
        <div className="spinner" />
      </div>
    )
  return <ProjectCtx.Provider value={value}>{children}</ProjectCtx.Provider>
}

// ───────────── Utilidades de presentación ─────────────
/** El tablero es de un proyecto de Necodemicon: su equipo y sus fotos se gestionan allí. */
export const managed = document.documentElement.dataset.standalone === 'true'
/** Quienes están en el equipo. En `members` hay además quien ya no está, para que sus tickets sigan con su nombre. */
export const inTeam = (c: Config) => (c.members as TeamMember[]).filter((m) => !m.out)
export function useLookups() {
  const { config } = useProject()
  return useMemo(() => {
    const status = new Map(config.statuses.map((s) => [s.id, s]))
    const type = new Map(config.types.map((s) => [s.id, s]))
    const priority = new Map(config.priorities.map((s) => [s.id, s]))
    const member = new Map((config.members as TeamMember[]).map((s) => [s.id, s]))
    const label = new Map(config.labels.map((s) => [s.id, s]))
    return {
      status,
      type,
      priority,
      member,
      label,
      category: (s: string) => status.get(s)?.category ?? 'todo',
      isEpic: (i: Issue) => type.get(i.type)?.kind === 'epic',
      isSubtask: (i: Issue) => type.get(i.type)?.kind === 'subtask',
    }
  }, [config])
}

export function useLocalStorage<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(key)
      return s ? (JSON.parse(s) as T) : initial
    } catch {
      return initial
    }
  })
  const set = useCallback(
    (x: T) => {
      setV(x)
      try {
        localStorage.setItem(key, JSON.stringify(x))
      } catch {}
    },
    [key],
  )
  return [v, set]
}

export const relTime = (iso?: string) => {
  if (!iso) return ''
  const s = (Date.now() - Date.parse(iso)) / 1000
  const f = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })
  if (Math.abs(s) < 60) return 'ahora mismo'
  if (Math.abs(s) < 3600) return f.format(-Math.round(s / 60), 'minute')
  if (Math.abs(s) < 86400) return f.format(-Math.round(s / 3600), 'hour')
  if (Math.abs(s) < 86400 * 30) return f.format(-Math.round(s / 86400), 'day')
  return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })
}
export const fmtDate = (d?: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('es', opts) : ''
export const fmtDateTime = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('es', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
export const today = () => new Date().toISOString().slice(0, 10)
