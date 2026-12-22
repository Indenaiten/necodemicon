import { fail } from './config.js'
import { fieldByKey } from './query.js'
import { findLinkType, linkTypeNames } from './links.js'
import { readTasks, type Project } from './store.js'
import type { Issue, LinkType } from './types.js'

/*
 Traduce lo que escribe una persona (o una IA) a los identificadores del proyecto: «12» → «LUDO-12»,
 «en curso» → «progress», «me» → la persona actual, «actual» → el sprint activo… Lo usan el CLI y el MCP.
*/

export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** «14», «ludo-14» o «LUDO-14» → «LUDO-14» (debe existir). */
export function issueId(p: Project, raw: string | number | undefined) {
  if (raw === undefined || raw === '') return fail(400, `Falta el identificador de la issue (por ejemplo ${p.config().key}-12, o solo 12).`)
  const r = String(raw).trim()
  const id = /^\d+$/.test(r) ? `${p.config().key}-${r}` : r.toUpperCase()
  if (!/^[A-Z][A-Z0-9]*-\d+$/.test(id) || !p.exists(id)) fail(404, `No existe la issue ${id}.`)
  return id
}

/** Busca por id o nombre (sin tildes ni mayúsculas); un prefijo vale si solo encaja uno. */
export function pick<T extends { id: string; name?: string }>(list: T[], raw: string, what: string): T {
  const v = norm(raw)
  const exact = list.find((x) => norm(x.id) === v) ?? list.find((x) => norm(x.name ?? '') === v)
  if (exact) return exact
  const near = list.filter((x) => norm(x.name ?? '').startsWith(v) || norm(x.id).startsWith(v))
  if (near.length === 1) return near[0]
  return fail(400, `No reconozco «${raw}» (${what.toLowerCase()}). Opciones: ${list.map((x) => (x.name && x.name !== x.id ? `${x.name} (${x.id})` : x.id)).join(', ')}`)
}

const CATEGORY: Record<string, 'todo' | 'doing' | 'done'> = {
  todo: 'todo',
  pendiente: 'todo',
  doing: 'doing',
  curso: 'doing',
  progreso: 'doing',
  done: 'done',
  hecho: 'done',
  hecha: 'done',
  terminada: 'done',
  cerrada: 'done',
}
export function statusOf(p: Project, raw: string) {
  const c = p.config()
  const cat = CATEGORY[norm(raw)]
  if (cat && !c.statuses.some((s) => norm(s.id) === norm(raw))) return c.statuses.find((s) => s.category === cat)!.id
  return pick(c.statuses, raw, 'Estado').id
}
/** «me», un nombre, un id o «none» (sin asignar, devuelve ''). */
export function memberOf(p: Project, raw: string) {
  const v = norm(raw)
  if (['me', 'yo', 'mi'].includes(v)) return p.agent ? p.human() : p.me()
  if (['none', 'nadie', '-', ''].includes(v)) return ''
  const members = p.config().members
  return members.length ? pick(members, raw, 'Persona').id : raw
}
/** «S-3», un nombre, «actual» (el activo) o «none» (backlog, devuelve ''). */
export function sprintOf(p: Project, raw: string) {
  const v = norm(raw)
  if (['none', 'ninguno', 'backlog', '-', ''].includes(v)) return ''
  if (['active', 'activo', 'actual', 'current'].includes(v)) {
    const active = p.sprints().filter(s => s.state === 'active')
    if (active.length > 1) fail(400, 'Hay varios sprints activos. Indica el identificador del sprint.')
    return active[0]?.id ?? fail(400, 'No hay ningún sprint activo.')
  }
  return pick(p.sprints(), raw, 'Sprint').id
}
export function linkTypeOf(raw: string): LinkType {
  return findLinkType(raw) ?? fail(400, `Tipo de vínculo desconocido: «${raw}». Usa: ${linkTypeNames()}.`)
}
const list = (v: unknown) =>
  Array.isArray(v)
    ? v.map(String)
    : String(v)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)

/** Campos de issue a partir de valores escritos por personas o IA (todos opcionales). */
export type FieldInput = {
  title?: string
  body?: string
  type?: string
  priority?: string
  status?: string
  assignee?: string
  sprint?: string
  labels?: string | string[]
  repos?: string | string[]
  /** Lo que enlaza del proyecto, como «tipo:id». */
  refs?: string[]
  points?: number | string | null
  parent?: string
  due?: string | null
  start?: string | null
  /** Checklist: «[x] texto», «texto» o { text, done } (sustituye las que haya). */
  tasks?: unknown[]
  /** Campos personalizados por id o nombre: { cliente: "Acme", entrega: "2026-12-20" }. Solo cambia los que se den; vacío los quita. */
  fields?: Record<string, unknown>
}
/** Campos personalizados (por id o nombre) mezclados con los que ya tenía la issue. */
export function customFields(p: Project, given: Record<string, unknown>, base: Record<string, unknown> = {}) {
  const c = p.config()
  const out = { ...base }
  for (const [k, v] of Object.entries(given)) {
    const f = fieldByKey(c.fields, k)
    if (!f) fail(400, `No hay ningún campo «${k}». Campos: ${c.fields.map((x) => `${x.id} (${x.type})`).join(', ') || 'ninguno'}.`)
    out[f!.id] = v
  }
  return out
}
export function fieldsFrom(p: Project, f: FieldInput, base: Record<string, unknown> = {}) {
  const c = p.config()
  const out: Partial<Issue> = {}
  if (f.title !== undefined) out.title = String(f.title)
  if (f.body !== undefined) out.body = String(f.body)
  if (f.type) out.type = pick(c.types, f.type, 'Tipo').id
  if (f.priority) out.priority = pick(c.priorities, f.priority, 'Prioridad').id
  if (f.status) out.status = statusOf(p, f.status)
  if (f.assignee !== undefined) out.assignee = memberOf(p, f.assignee)
  if (f.sprint !== undefined) out.sprint = sprintOf(p, f.sprint)
  if (f.labels !== undefined) out.labels = list(f.labels)
  if (f.repos !== undefined) out.repos = list(f.repos).map((r) => pick(c.repos, r, 'Repositorio').id)
  if (f.points !== undefined) out.points = f.points === null || f.points === '' ? undefined : Number(f.points)
  if (f.parent !== undefined) out.parent = f.parent ? issueId(p, f.parent) : undefined
  if (f.due !== undefined) out.due = f.due || undefined
  if (f.start !== undefined) out.start = f.start || undefined
  if (f.refs !== undefined) out.refs = list(f.refs)
  if (f.tasks !== undefined) out.tasks = readTasks(f.tasks)
  if (f.fields && typeof f.fields === 'object') out.fields = customFields(p, f.fields, base)
  return out
}

/** Resumen compacto de una issue (para listas en la terminal o para una IA). */
export function brief(p: Project, i: Issue) {
  const c = p.config()
  return {
    id: i.id,
    title: i.title,
    type: c.types.find((t) => t.id === i.type)?.name ?? i.type,
    status: c.statuses.find((s) => s.id === i.status)?.name ?? i.status,
    priority: c.priorities.find((x) => x.id === i.priority)?.name ?? i.priority,
    assignee: i.assignee ?? null,
    sprint: i.sprint ?? null,
    parent: i.parent ?? null,
    labels: i.labels,
    repos: i.repos?.length ? i.repos : undefined,
    points: i.points ?? null,
    due: i.due ?? null,
    tasks: i.tasks?.length ? `${i.tasks.filter((t) => t.done).length}/${i.tasks.length}` : undefined,
    fields: Object.keys(i.fields ?? {}).length ? i.fields : undefined,
    updated: i.updated,
  }
}
