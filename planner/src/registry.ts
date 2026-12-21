import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gitStatus } from './git.js'
import { normalizeAppearance } from './config.js'
import { isProject, Project } from './store.js'
import type { Appearance, Repo } from './types.js'

/** Registro de los proyectos de Necodemicon de este equipo (~/.necodemicon/projects.json). */
export const necoHome = () => process.env.NECO_HOME || path.join(os.homedir(), '.necodemicon')
const file = () => path.join(necoHome(), 'projects.json')

export type Entry = { path: string; name: string; opened?: string; added: string; pinned?: boolean }

const same = (a: string, b: string) => {
  const r = (p: string) => path.resolve(p)
  return process.platform === 'win32' ? r(a).toLowerCase() === r(b).toLowerCase() : r(a) === r(b)
}

export function registry(): Entry[] {
  let list: Entry[] = []
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8'))
    if (Array.isArray(raw)) list = raw.filter((r) => r && typeof r.path === 'string')
  } catch {
    // Primera vez: se importan los «recientes» de versiones anteriores.
    try {
      const old = JSON.parse(fs.readFileSync(path.join(necoHome(), 'recent.json'), 'utf8'))
      if (Array.isArray(old)) list = old.filter((r) => r && typeof r.path === 'string').map((r) => ({ path: r.path, name: r.name, opened: r.opened, added: r.opened }))
    } catch {}
  }
  return list
}
function save(list: Entry[]) {
  fs.mkdirSync(necoHome(), { recursive: true })
  const tmp = file() + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2))
  fs.renameSync(tmp, file())
}

/** Añade (o refresca) un proyecto. `opened` marca que se acaba de abrir. */
export function register(root: string, o: { opened?: boolean; name?: string } = {}) {
  try {
    const list = registry()
    const at = new Date().toISOString()
    let e = list.find((x) => same(x.path, root))
    if (!e) list.push((e = { path: path.resolve(root), name: o.name ?? path.basename(root), added: at }))
    if (o.name) e.name = o.name
    if (o.opened) e.opened = at
    save(list)
  } catch {
    // El registro es una comodidad: nunca debe impedir trabajar.
  }
}
export function unregister(root: string) {
  save(registry().filter((x) => !same(x.path, root)))
}
export function pin(root: string, pinned: boolean) {
  const list = registry()
  const e = list.find((x) => same(x.path, root))
  if (e) e.pinned = pinned || undefined
  save(list)
}

export type Summary = Entry & {
  missing?: boolean
  key?: string
  description?: string
  repos?: Repo[]
  appearance?: Appearance
  issues?: number
  open?: number
  mine?: number
  overdue?: number
  inProgress?: number
  sprint?: { name: string; done: number; total: number; end?: string }
  updated?: string
  git?: { branch?: string; changes: number; ahead: number; behind: number; remote: boolean } | null
  error?: string
}

/** Resumen de cada proyecto registrado, para el panel de proyectos. */
export async function summaries(): Promise<Summary[]> {
  const list = registry()
  const out = await Promise.all(
    list.map(async (e): Promise<Summary> => {
      if (!isProject(e.path)) return { ...e, missing: true }
      try {
        const p = new Project(e.path)
        const c = p.config()
        const cat = (s: string) => c.statuses.find((x) => x.id === s)?.category
        // Con el índice (si este Node lo tiene) no se leen todas las issues; si nunca se indexó, se indexa ahora.
        const ix = p.useIndex()
        if (ix && (ix.count() === 0 || !ix.isFresh(10 * 60_000))) await ix.sync()
        const g = await gitStatus(p.root).catch(() => null)
        try {
          const byStatus = p.countBy('', 'status')
          const sum = (f: (k: string) => boolean) => Object.entries(byStatus).reduce((n, [k, x]) => n + (f(k) ? x.count : 0), 0)
          const sp = p.sprints().find((s) => s.state === 'active')
          const sc = sp ? p.countBy('sprint:' + sp.id, 'status') : {}
          const scN = (f: (k: string) => boolean) => Object.entries(sc).reduce((n, [k, x]) => n + (f(k) ? x.count : 0), 0)
          const last = p.search('', { sort: 'updated', limit: 1 }).items[0]
          if (c.name !== e.name) register(e.path, { name: c.name })
          return {
            ...e,
            name: c.name,
            key: c.key,
            description: c.description,
            repos: c.repos,
            appearance: c.appearance,
            issues: sum(() => true),
            open: sum((k) => cat(k) !== 'done'),
            mine: p.search('assignee:me is:open', { limit: 0 }).total,
            overdue: p.search('is:overdue', { limit: 0 }).total,
            inProgress: sum((k) => cat(k) === 'doing'),
            sprint: sp ? { name: sp.name, done: scN((k) => cat(k) === 'done'), total: scN(() => true), end: sp.end } : undefined,
            updated: last?.updated ?? '',
            git: g?.repo ? { branch: g.branch, changes: g.changes.length, ahead: g.ahead, behind: g.behind, remote: !!g.remote } : null,
          }
        } finally {
          ix?.close()
        }
      } catch (err) {
        return { ...e, error: (err as Error).message }
      }
    }),
  )
  return out
}

const SKIP = new Set(['node_modules', '.git', 'AppData', 'Library', 'Application Data', '$Recycle.Bin', 'Windows', 'Program Files', 'Program Files (x86)', 'ProgramData', 'dist', 'build', 'target', 'vendor'])

/** Busca proyectos (carpetas con necodemicon.yaml) bajo `root`, hasta `depth` niveles, y los registra. */
export function scan(root = os.homedir(), depth = 4, ms = 8000) {
  const found: string[] = []
  const end = Date.now() + ms
  const walk = (dir: string, d: number) => {
    if (Date.now() > end) return
    if (isProject(dir)) {
      found.push(dir)
      return // no se buscan proyectos dentro de otro proyecto
    }
    if (d >= depth) return
    let entries: fs.Dirent[] = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name)) walk(path.join(dir, e.name), d + 1)
  }
  walk(path.resolve(root), 0)
  const known = registry()
  const fresh = found.filter((f) => !known.some((k) => same(k.path, f)))
  for (const f of fresh) {
    let name = path.basename(f)
    try {
      name = new Project(f).config().name
    } catch {}
    register(f, { name })
  }
  return { found: found.length, added: fresh, timedOut: Date.now() > end }
}

/** Preferencias del panel de proyectos (~/.necodemicon/settings.json). */
export type HubSettings = { appearance: Appearance }
const settingsFile = () => path.join(necoHome(), 'settings.json')
export function hubSettings(): HubSettings {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))
    return { appearance: normalizeAppearance(raw?.appearance) }
  } catch {
    return { appearance: {} }
  }
}
export function saveHubSettings(next: Partial<HubSettings>) {
  const s = { ...next, appearance: normalizeAppearance(next.appearance ?? hubSettings().appearance) }
  // El fichero lo comparte con el dashboard de Necodemicon: se conservan sus preferencias.
  let all = {}
  try {
    all = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))
  } catch {}
  fs.mkdirSync(necoHome(), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify({ ...all, ...s }, null, 2))
  return s
}
/** Ruta de una imagen de apariencia de un proyecto registrado (para el panel). */
export function projectAsset(root: string, file: string) {
  if (!registry().some((e) => same(e.path, root))) return undefined
  return new Project(root).assetPath(file)
}
