import { boardKey } from './boards.js'
import type { Config, FieldDef, Issue, Sprint } from './types.js'
import { fieldMatches, fieldsSearchText } from './fields.js'

/*
 Lenguaje de búsqueda (inspirado en JQL, pero más corto):
   texto libre               busca en id, título, descripción y etiquetas
   status:progress           también status:"En curso" (nombre)  ·  varios: status:todo,progress
   assignee:me / none        type:bug  priority:high  label:ui  sprint:S-3 / active / none
   epic:LUDO-2  parent:LUDO-2  reporter:ana
   is:open  is:done  is:overdue  is:blocked  is:unassigned  is:epic
   due:<2026-12-31  due:<+7d  updated:>-7d  created:>2026-11-01  points:>3
   -label:ui                 niega cualquier filtro
*/

export type Term = { neg: boolean; key: string; op: string; value: string }

export function parseQuery(q: string): Term[] {
  const out: Term[] = []
  const re = /(-?)(?:([\p{L}\p{N}_][\p{L}\p{N}_-]*):(<=|>=|<|>|=)?("[^"]*"|\S+)|("[^"]*"|\S+))/gu
  let m: RegExpExecArray | null
  while ((m = re.exec(q))) {
    const unq = (s: string) => s.replace(/^"|"$/g, '')
    if (m[2]) out.push({ neg: !!m[1], key: m[2].toLowerCase(), op: m[3] ?? '', value: unq(m[4]) })
    else out.push({ neg: !!m[1], key: 'text', op: '', value: unq(m[5]) })
  }
  return out
}

/** Campo personalizado por su id, su nombre o su nombre sin espacios («fecha-entrega», «entrega», «fechaentrega»). */
export function fieldByKey(fields: FieldDef[], key: string) {
  const k = norm(key)
  const flat = (x: string) => norm(x).replace(/[^\p{L}\p{N}]+/gu, '')
  return fields.find((f) => norm(f.id) === k) ?? fields.find((f) => norm(f.name) === k || flat(f.name) === flat(k) || flat(f.id) === flat(k))
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Resuelve fechas absolutas (AAAA-MM-DD) o relativas (+7d, -2w, today). */
function dateOf(v: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  if (v === 'today' || v === 'hoy') return new Date().toISOString().slice(0, 10)
  const m = /^([+-]?\d+)([dwm])$/.exec(v)
  if (!m) return null
  const n = Number(m[1]) * (m[2] === 'w' ? 7 : m[2] === 'm' ? 30 : 1)
  return new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10)
}
const compare = (a: string | number | undefined, op: string, b: string | number) => {
  if (a === undefined || a === '') return false
  switch (op) {
    case '<':
      return a < b
    case '>':
      return a > b
    case '<=':
      return a <= b
    case '>=':
      return a >= b
    default:
      return a === b
  }
}

export type Ctx = { config: Config; me: string; sprints: Sprint[]; issues: Issue[] }

export function matcher(q: string, ctx: Ctx) {
  const terms = parseQuery(q.trim())
  if (!terms.length) return () => true
  const { config, me, sprints } = ctx
  const cat = (s: string) => config.statuses.find((x) => x.id === s)?.category
  const active = sprints.filter((s) => s.state === 'active').map(s => s.id)
  const blocked = new Set<string>()
  const open = new Set(ctx.issues.filter((i) => cat(i.status) !== 'done').map((i) => i.id))
  for (const i of ctx.issues) if (open.has(i.id)) for (const l of i.links) if (l.type === 'blocks') blocked.add(l.id)
  const today = new Date().toISOString().slice(0, 10)
  const byName = <T extends { id: string; name?: string }>(list: T[], v: string) => list.find((x) => x.id === v || norm(x.name ?? '') === norm(v))?.id ?? v
  const multi = (v: string) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  const test = (i: Issue, t: Term): boolean => {
    const v = t.value
    switch (t.key) {
      case 'text': {
        const n = norm(v)
        return (
          norm(i.id).includes(n) ||
          norm(i.title).includes(n) ||
          norm(i.body).includes(n) ||
          i.labels.some((l) => norm(l).includes(n)) ||
          (i.repos ?? []).some((r) => norm(r).includes(n)) ||
          (i.tasks ?? []).some((t) => norm(t.text).includes(n)) ||
          norm(fieldsSearchText(config, i.fields ?? {})).includes(n)
        )
      }
      case 'board':
        return multi(v).some(key => boardKey(config, i.id) === key.toUpperCase())
      case 'status':
      case 'estado':
        return multi(v).some((x) => i.status === byName(config.statuses, x) || cat(i.status) === x)
      case 'type':
      case 'tipo':
        return multi(v).some((x) => i.type === byName(config.types, x))
      case 'priority':
      case 'prioridad':
        return multi(v).some((x) => i.priority === byName(config.priorities, x))
      case 'assignee':
      case 'asignada':
        return multi(v).some((x) => (x === 'none' || x === 'nadie' ? !i.assignee : i.assignee === (x === 'me' || x === 'yo' ? me : byName(config.members, x))))
      case 'reporter':
        return i.reporter === (v === 'me' ? me : byName(config.members, v))
      case 'label':
      case 'etiqueta':
        return multi(v).some((x) => i.labels.some((l) => norm(l) === norm(x)))
      case 'repo':
      case 'repos':
      case 'repositorio':
        return multi(v).some((x) =>
          x === 'none' || x === 'ninguno'
            ? !i.repos?.length
            : (i.repos ?? []).some((r) => norm(r) === norm(x) || norm(config.repos?.find((c) => c.id === r)?.name ?? '') === norm(x)),
        )
      case 'sprint':
        return multi(v).some((x) =>
          x === 'none' || x === 'backlog'
            ? !i.sprint
            : x === 'active' || x === 'activo'
              ? !!i.sprint && active.includes(i.sprint)
              : i.sprint === x || norm(sprints.find((s) => s.id === i.sprint)?.name ?? '') === norm(x),
        )
      case 'epic':
      case 'parent':
        return multi(v).some((x) => (x === 'none' ? !i.parent : i.parent === x.toUpperCase()))
      case 'is':
        switch (v) {
          case 'open':
          case 'abierta':
            return cat(i.status) !== 'done'
          case 'done':
          case 'hecha':
            return cat(i.status) === 'done'
          case 'doing':
            return cat(i.status) === 'doing'
          case 'overdue':
          case 'vencida':
            return !!i.due && i.due < today && cat(i.status) !== 'done'
          case 'blocked':
          case 'bloqueada':
            return blocked.has(i.id)
          case 'unassigned':
            return !i.assignee
          case 'epic':
            return config.types.find((x) => x.id === i.type)?.kind === 'epic'
          case 'private':
          case 'privada':
            return !!i.private
          case 'estimated':
            return i.points !== undefined
        }
        return false
      case 'due':
      case 'start': {
        const d = dateOf(v)
        return d ? compare(i[t.key], t.op, d) : false
      }
      case 'updated':
      case 'created':
      case 'resolved': {
        const d = dateOf(v)
        return d ? compare(i[t.key]?.slice(0, 10), t.op, d) : false
      }
      case 'points':
        return compare(i.points, t.op, Number(v))
      default: {
        // Campos personalizados: cliente:Tienda
        const f = fieldByKey(config.fields, t.key)
        if (f) return fieldMatches(f, i.fields?.[f.id], t.op, v, config, me)
        return norm(i.title).includes(norm(t.key + ':' + v))
      }
    }
  }
  return (i: Issue) => terms.every((t) => test(i, t) !== t.neg)
}

/** Añade o quita un término sencillo (clave:valor) en una consulta. */
export function toggleTerm(q: string, key: string, value: string) {
  const terms = parseQuery(q)
  const has = terms.some((t) => t.key === key && t.value === value && !t.neg)
  const rest = q.split(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/).filter((part) => part && part !== `${key}:${value}`)
  return (has ? rest : [...rest, `${key}:${value}`]).join(' ').trim()
}
export const hasTerm = (q: string, key: string, value: string) => parseQuery(q).some((t) => t.key === key && t.value === value && !t.neg)
