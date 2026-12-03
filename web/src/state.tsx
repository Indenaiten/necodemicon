import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api } from './api'
import type { Config, GitStatus, Issue, Sprint, Template } from '../../src/types'

// ───────────── Router mínimo (history API) ─────────────
export type Route = { path: string; params: URLSearchParams }
const read = (): Route => ({ path: location.pathname, params: new URLSearchParams(location.search) })
const RouterCtx = createContext<{ route: Route; go: (to: string, replace?: boolean) => void }>(null!)
export function Router({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const on = () => setRoute(read())
    addEventListener('popstate', on)
    return () => removeEventListener('popstate', on)
  }, [])
  const go = useCallback((to: string, replace = false) => {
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
      go(location.pathname + (s ? '?' + s : ''), replace)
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
}
const ProjectCtx = createContext<ProjectState | null>(null)
export const useProject = () => useContext(ProjectCtx)!

export function ProjectProvider({ children, onMissing }: { children: ReactNode; onMissing: () => void }) {
  const [state, setState] = useState<Omit<ProjectState, 'byId' | 'reload' | 'reloadGit' | 'patch' | 'create' | 'run'> | null>(null)
  const { toast } = useToast()
  const busy = useRef(0)
  const load = useCallback(async () => {
    try {
      const [p, issues, sprints, templates] = await Promise.all([
        api<{ root: string; config: Config; me: string; user: string }>('project'),
        api<Issue[]>('issues'),
        api<Sprint[]>('sprints'),
        api<Template[]>('templates'),
      ])
      setState((s) => ({ ...p, issues, sprints, templates, git: s?.git ?? null, version: (s?.version ?? 0) + 1 }))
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
    const es = new EventSource('/api/events')
    let t: ReturnType<typeof setTimeout>
    es.addEventListener('change', () => {
      clearTimeout(t)
      t = setTimeout(() => {
        if (busy.current) return
        void load()
        void reloadGit()
      }, 150)
    })
    es.addEventListener('project', () => location.assign('/board'))
    return () => es.close()
  }, [load, reloadGit])

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, ok?: string) => {
      busy.current++
      try {
        const r = await fn()
        if (ok) toast(ok)
        return r
      } catch (e) {
        toast((e as Error).message, 'error')
        return undefined
      } finally {
        busy.current--
        await load()
        void reloadGit()
      }
    },
    [load, reloadGit, toast],
  )
  const patch = useCallback(
    async (id: string, p: Partial<Issue>) => {
      setState((s) => (s ? { ...s, issues: s.issues.map((i) => (i.id === id ? { ...i, ...p } : i)) } : s))
      return run(() => api<Issue>('issues/' + id, 'PATCH', p))
    },
    [run],
  )
  const create = useCallback((input: Partial<Issue> & { title: string; template?: string }) => run(() => api<Issue>('issues', 'POST', input)), [run])
  const value = useMemo<ProjectState | null>(
    () =>
      state && {
        ...state,
        byId: new Map(state.issues.map((i) => [i.id, i])),
        reload: load,
        reloadGit,
        patch,
        create,
        run,
      },
    [state, load, reloadGit, patch, create, run],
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
export function useLookups() {
  const { config } = useProject()
  return useMemo(() => {
    const status = new Map(config.statuses.map((s) => [s.id, s]))
    const type = new Map(config.types.map((s) => [s.id, s]))
    const priority = new Map(config.priorities.map((s) => [s.id, s]))
    const member = new Map(config.members.map((s) => [s.id, s]))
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
