import { boardKey } from './boards.js'
import type { Project } from './store.js'
import type { Issue } from './types.js'

const DAY = 86400e3
const dayOf = (iso: string) => iso.slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10)

/** Estadísticas para los informes: burndown, velocidad, flujo acumulado y tiempos. */
export function stats(p: Project, sprintId?: string, boards: string[] = []) {
  if (p.index) return statsFromIndex(p, sprintId, boards)
  const c = p.config()
  const issues = p.issues().filter(i => !boards.length || boards.includes(boardKey(c, i.id)))
  const sprints = p.sprints().filter(s => !boards.length || boards.includes(s.board ?? c.key))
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

/**
 * Las mismas estadísticas calculadas con el índice: no carga todas las issues. El pasado (burndown, flujo acumulado)
 * se reconstruye desde los recuentos actuales deshaciendo solo los cambios del periodo.
 */
function statsFromIndex(p: Project, sprintId?: string, boards: string[] = []) {
  const ix = p.index!
  const db = ix.db
  const c = p.config()
  const sprints = p.sprints().filter(s => !boards.length || boards.includes(s.board ?? c.key))
  const cat = (s: string) => c.statuses.find((x) => x.id === s)?.category ?? 'todo'
  const today = new Date().toISOString().slice(0, 10)
  const scope = boards.length ? ix.compile('board:' + boards.join(',')) : null
  const prefix = scope ? `with issues as (select * from main.issues where ${scope.where}),
    history as (select h.* from main.history h join issues i on h.issue = i.id) ` : ''
  const all = <T>(sql: string, ...a: (string | number)[]) => db.prepare(prefix + sql).all(...(scope?.params ?? []), ...a) as T[]
  const one = <T>(sql: string, ...a: (string | number)[]) => db.prepare(prefix + sql).get(...(scope?.params ?? []), ...a) as T
  const histOf = (ids: string[]) => {
    const m = new Map<string, { at: string; field: string; from?: unknown; to?: unknown }[]>()
    for (let s = 0; s < ids.length; s += 500) {
      const part = ids.slice(s, s + 500)
      for (const r of all<{ issue: string; at: string; field: string; frm: string | null; too: string | null }>(
        `select issue, at, field, frm, too from history where issue in (${part.map(() => '?').join(',')}) order by at, hid`,
        ...part,
      )) {
        const list = m.get(r.issue) ?? []
        list.push({ at: r.at, field: r.field, from: r.frm === null ? undefined : JSON.parse(r.frm), to: r.too === null ? undefined : JSON.parse(r.too) })
        m.set(r.issue, list)
      }
    }
    return m
  }

  // Burndown: solo las issues que estuvieron en el sprint
  const sprint = sprintId ? sprints.find((s) => s.id === sprintId) : sprints.find((s) => s.state === 'active')
  let burndown: { day: string; remaining: number; ideal: number; scope: number }[] = []
  let burnUnit: 'points' | 'issues' = 'points'
  if (sprint?.start) {
    const ids = new Set([
      ...ix.ids('sprint = ?', sprint.id),
      ...all<{ issue: string }>("select distinct issue from history where field = 'sprint' and (frm = ? or too = ?)", JSON.stringify(sprint.id), JSON.stringify(sprint.id)).map((r) => r.issue),
    ])
    const scopeIssues = ix.lookup([...ids]) as Issue[]
    const histories = histOf([...ids])
    const valueAt = (i: Issue, field: 'status' | 'sprint' | 'points', d: string): unknown => {
      if (dayOf(i.created) > d) return undefined
      let v: unknown = i[field]
      const h = histories.get(i.id) ?? []
      for (let k = h.length - 1; k >= 0; k--) {
        const e = h[k]
        if (e.field !== field) continue
        if (dayOf(e.at) <= d) break
        v = e.from
      }
      return v
    }
    const end = sprint.end ?? addDays(sprint.start, 13)
    const last = sprint.state === 'closed' && sprint.closed ? dayOf(sprint.closed) : today < end ? today : end
    const inSprint = (i: Issue, d: string) => valueAt(i, 'sprint', d) === sprint.id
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
      return { day: d, remaining: d <= last ? remaining : NaN, scope: d <= last ? scope : NaN, ideal: days.length > 1 ? Math.round(startScope * (1 - k / (days.length - 1)) * 10) / 10 : 0 }
    })
  }

  const velocity = sprints
    .filter((s) => s.state === 'closed')
    .slice(0, 8)
    .reverse()
    .map((s) => {
      const log = p.sprintLog(s.id)
      const started = log.find((e) => e.field === 'started')?.to as { points?: number } | undefined
      const closed = log.find((e) => e.field === 'closed')?.to as { points?: number; done?: number } | undefined
      return { sprint: s.name, committed: started?.points ?? 0, completed: closed?.points ?? 0, issues: closed?.done ?? 0 }
    })

  // Flujo acumulado (30 días): de hoy hacia atrás, deshaciendo cambios de estado y altas de cada día
  const from = addDays(today, -29)
  const counts = { todo: 0, doing: 0, done: 0 }
  for (const r of all<{ status: string; n: number }>('select status, count(*) n from issues group by status')) counts[cat(r.status)] += Number(r.n)
  const changes = all<{ issue: string; at: string; frm: string | null; too: string | null }>(
    "select issue, at, frm, too from history where field = 'status' and at >= ? order by at desc, hid desc",
    from,
  )
  const born = all<{ id: string; status: string; created: string }>('select id, status, created from issues where created >= ? order by created desc', from)
  const status = new Map<string, string>()
  for (const b of born) status.set(b.id, b.status)
  const touched = [...new Set(changes.map((e) => e.issue))].filter((id) => !status.has(id))
  for (const i of ix.lookup(touched)) status.set(i.id, i.status)
  const events = [
    ...changes.map((e) => ({ at: e.at, kind: 'status' as const, id: e.issue, from: e.frm === null ? undefined : String(JSON.parse(e.frm)), to: e.too === null ? undefined : String(JSON.parse(e.too)) })),
    ...born.map((b) => ({ at: b.created, kind: 'born' as const, id: b.id, from: undefined, to: undefined })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  const cfd: { day: string; todo: number; doing: number; done: number }[] = []
  let e = 0
  for (let k = 0; k < 30; k++) {
    const d = addDays(today, -k)
    // Eventos posteriores a este día: se deshacen antes de anotar el día
    while (e < events.length && dayOf(events[e].at) > d) {
      const ev = events[e++]
      if (ev.kind === 'status') {
        if (ev.to !== undefined) counts[cat(ev.to)]--
        if (ev.from !== undefined) counts[cat(ev.from)]++
        if (ev.from !== undefined) status.set(ev.id, ev.from)
      } else {
        counts[cat(status.get(ev.id) ?? '')]--
        status.delete(ev.id)
      }
    }
    cfd.unshift({ day: d, ...counts })
  }

  // Creadas y resueltas por semana
  const weekly: { week: string; created: number; resolved: number }[] = []
  for (let k = 7; k >= 0; k--) {
    const a = addDays(today, -7 * k - 6)
    const b = addDays(today, -7 * k)
    weekly.push({
      week: a,
      created: Number(one<{ n: number }>('select count(*) n from issues where substr(created,1,10) between ? and ?', a, b).n),
      resolved: Number(one<{ n: number }>('select count(*) n from issues where resolved is not null and substr(resolved,1,10) between ? and ?', a, b).n),
    })
  }

  // Tiempos de ciclo y entrega (resueltas en los últimos 90 días)
  const doneIds = c.statuses.filter((s) => s.category === 'done').map((s) => s.id)
  const resolved = all<{ id: string; created: string; resolved: string }>(
    `select id, created, resolved from issues where resolved is not null and resolved >= ? and status in (${doneIds.map(() => '?').join(',') || "''"})`,
    addDays(today, -90),
    ...doneIds,
  )
  const lead = resolved.map((r) => (Date.parse(r.resolved) - Date.parse(r.created)) / DAY)
  const firstDoing = new Map<string, string>()
  const doingIds = c.statuses.filter((s) => s.category === 'doing').map((s) => JSON.stringify(s.id))
  if (doingIds.length)
    for (const r of all<{ issue: string; at: string }>(
      `select issue, min(at) at from history where field = 'status' and too in (${doingIds.map(() => '?').join(',')}) and at >= ? group by issue`,
      ...doingIds,
      addDays(today, -365),
    ))
      firstDoing.set(r.issue, r.at)
  const cycle = resolved.filter((r) => firstDoing.has(r.id)).map((r) => (Date.parse(r.resolved) - Date.parse(firstDoing.get(r.id)!)) / DAY)
  const median = (a: number[]) => {
    if (!a.length) return null
    const s = [...a].sort((x, y) => x - y)
    const m = Math.floor(s.length / 2)
    return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10) / 10
  }

  const open = c.statuses.filter((s) => s.category !== 'done').map((s) => s.id)
  const inOpen = `status in (${open.map(() => '?').join(',') || "''"})`
  const group = (col: string, onlyOpen: boolean) =>
    all<{ k: string | null; n: number }>(`select ${col} k, count(*) n from issues ${onlyOpen ? 'where ' + inOpen : ''} group by ${col} order by n desc`, ...(onlyOpen ? open : []))
      .map((r) => ({ id: r.k ?? '', n: Number(r.n) }))
  const total = scope ? Number(one<{ n: number }>('select count(*) n from issues').n) : ix.count()
  const openN = Number(one<{ n: number }>(`select count(*) n from issues where ${inOpen}`, ...open).n)
  return {
    sprint: sprint ? { id: sprint.id, name: sprint.name, start: sprint.start, end: sprint.end, state: sprint.state } : null,
    burndown,
    burnUnit,
    velocity,
    cfd,
    weekly,
    times: { cycle: median(cycle), lead: median(lead), resolved: lead.length },
    totals: {
      issues: total,
      open: openN,
      done: total - openN,
      overdue: Number(one<{ n: number }>(`select count(*) n from issues where due is not null and due < ? and ${inOpen}`, today, ...open).n),
      unassigned: Number(one<{ n: number }>(`select count(*) n from issues where assignee is null and ${inOpen}`, ...open).n),
      points: Number(one<{ p: number | null }>(`select sum(points) p from issues where ${inOpen}`, ...open).p ?? 0),
    },
    byStatus: group('status', false),
    byType: group('type', true),
    byPriority: group('priority', true),
    byAssignee: group('assignee', true),
    byLabel: all<{ k: string; n: number }>(`select l.label k, count(*) n from labels l join issues i on i.rid = l.rid where l.label not like '@%' and i.${inOpen} group by l.label order by n desc limit 50`, ...open).map((r) => ({
      id: r.k,
      n: Number(r.n),
    })),
  }
}
