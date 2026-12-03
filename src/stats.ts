import type { Project } from './store.js'
import type { Issue } from './types.js'

const DAY = 86400e3
const dayOf = (iso: string) => iso.slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10)

/** Estadísticas para los informes: burndown, velocidad, flujo acumulado y tiempos. */
export function stats(p: Project, sprintId?: string) {
  const c = p.config()
  const issues = p.issues()
  const sprints = p.sprints()
  const cat = (s: string) => c.statuses.find((x) => x.id === s)?.category ?? 'todo'
  const histories = new Map(issues.map((i) => [i.id, p.history(i.id)]))
  const today = new Date().toISOString().slice(0, 10)

  /** Valor de un campo de la issue al final de un día, reconstruido desde el historial. */
  const valueAt = (i: Issue, field: 'status' | 'sprint' | 'points', d: string): unknown => {
    const h = histories.get(i.id) ?? []
    if (dayOf(i.created) > d) return undefined
    // Recorremos los cambios hacia atrás desde el estado actual.
    let v: unknown = i[field]
    for (let k = h.length - 1; k >= 0; k--) {
      const e = h[k]
      if (e.field !== field) continue
      if (dayOf(e.at) <= d) break
      v = e.from
    }
    return v
  }

  // Burndown del sprint (activo o el pedido)
  const sprint = sprintId ? sprints.find((s) => s.id === sprintId) : sprints.find((s) => s.state === 'active')
  let burndown: { day: string; remaining: number; ideal: number; scope: number }[] = []
  let burnUnit: 'points' | 'issues' = 'points'
  if (sprint?.start) {
    const end = sprint.end ?? addDays(sprint.start, 13)
    const last = sprint.state === 'closed' && sprint.closed ? dayOf(sprint.closed) : today < end ? today : end
    const inSprint = (i: Issue, d: string) => valueAt(i, 'sprint', d) === sprint.id
    const scopeIssues = issues.filter(
      (i) => i.sprint === sprint.id || (histories.get(i.id) ?? []).some((e) => e.field === 'sprint' && (e.from === sprint.id || e.to === sprint.id)),
    )
    const usePoints = scopeIssues.some((i) => (i.points ?? 0) > 0)
    burnUnit = usePoints ? 'points' : 'issues'
    const weight = (i: Issue, d: string) => (usePoints ? Number(valueAt(i, 'points', d) ?? 0) : 1)
    const days: string[] = []
    for (let d = sprint.start; d <= end && days.length < 120; d = addDays(d, 1)) days.push(d)
    const startScope = scopeIssues.filter((i) => inSprint(i, sprint.start!)).reduce((n, i) => n + weight(i, sprint.start!), 0)
    burndown = days.map((d, k) => {
      const inside = scopeIssues.filter((i) => inSprint(i, d))
      const scope = inside.reduce((n, i) => n + weight(i, d), 0)
      const remaining = inside.filter((i) => cat(String(valueAt(i, 'status', d) ?? '')) !== 'done').reduce((n, i) => n + weight(i, d), 0)
      return {
        day: d,
        remaining: d <= last ? remaining : NaN,
        scope: d <= last ? scope : NaN,
        ideal: days.length > 1 ? Math.round(startScope * (1 - k / (days.length - 1)) * 10) / 10 : 0,
      }
    })
  }

  // Velocidad: comprometido al inicio vs completado al cerrar
  const sprintLogs = new Map(sprints.map((s) => [s.id, p.sprintLog(s.id)]))
  const velocity = sprints
    .filter((s) => s.state === 'closed')
    .slice(0, 8)
    .reverse()
    .map((s) => {
      const log = sprintLogs.get(s.id) ?? []
      const started = log.find((e) => e.field === 'started')?.to as { points?: number; issues?: number } | undefined
      const closed = log.find((e) => e.field === 'closed')?.to as { points?: number; done?: number } | undefined
      return {
        sprint: s.name,
        committed: started?.points ?? 0,
        completed: closed?.points ?? 0,
        issues: closed?.done ?? 0,
      }
    })

  // Flujo acumulado de los últimos 30 días
  const cfd: { day: string; todo: number; doing: number; done: number }[] = []
  for (let k = 29; k >= 0; k--) {
    const d = addDays(today, -k)
    const row = { day: d, todo: 0, doing: 0, done: 0 }
    for (const i of issues) {
      const s = valueAt(i, 'status', d)
      if (s === undefined) continue
      row[cat(String(s))]++
    }
    cfd.push(row)
  }

  // Creadas vs resueltas por semana (8 semanas)
  const weekly: { week: string; created: number; resolved: number }[] = []
  for (let k = 7; k >= 0; k--) {
    const from = addDays(today, -7 * k - 6)
    const to = addDays(today, -7 * k)
    weekly.push({
      week: from,
      created: issues.filter((i) => dayOf(i.created) >= from && dayOf(i.created) <= to).length,
      resolved: issues.filter((i) => i.resolved && dayOf(i.resolved) >= from && dayOf(i.resolved) <= to).length,
    })
  }

  // Tiempos de ciclo (primer paso a «en curso» → resuelta) y de entrega (creada → resuelta)
  const cycle: number[] = []
  const lead: number[] = []
  for (const i of issues) {
    if (!i.resolved || cat(i.status) !== 'done') continue
    lead.push((Date.parse(i.resolved) - Date.parse(i.created)) / DAY)
    const firstDoing = (histories.get(i.id) ?? []).find((e) => e.field === 'status' && cat(String(e.to)) === 'doing')
    if (firstDoing) cycle.push((Date.parse(i.resolved) - Date.parse(firstDoing.at)) / DAY)
  }
  const median = (a: number[]) => {
    if (!a.length) return null
    const s = [...a].sort((x, y) => x - y)
    const m = Math.floor(s.length / 2)
    return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10) / 10
  }

  const open = issues.filter((i) => cat(i.status) !== 'done')
  const count = <K extends string>(list: Issue[], key: (i: Issue) => K | undefined) => {
    const m = new Map<string, number>()
    for (const i of list) {
      const k = key(i) ?? ''
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return [...m].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n)
  }
  return {
    sprint: sprint ? { id: sprint.id, name: sprint.name, start: sprint.start, end: sprint.end, state: sprint.state } : null,
    burndown,
    burnUnit,
    velocity,
    cfd,
    weekly,
    times: { cycle: median(cycle), lead: median(lead), resolved: lead.length },
    totals: {
      issues: issues.length,
      open: open.length,
      done: issues.length - open.length,
      overdue: open.filter((i) => i.due && i.due < today).length,
      unassigned: open.filter((i) => !i.assignee).length,
      points: open.reduce((n, i) => n + (i.points ?? 0), 0),
    },
    byStatus: count(issues, (i) => i.status),
    byType: count(open, (i) => i.type),
    byPriority: count(open, (i) => i.priority),
    byAssignee: count(open, (i) => i.assignee),
    byLabel: count(
      open.flatMap((i) => i.labels.map((l) => ({ ...i, labels: [l] }))),
      (i) => i.labels[0],
    ),
  }
}
