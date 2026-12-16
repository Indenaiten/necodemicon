// Perfil de una persona: su trabajo (asignado, en curso, vencido, terminado), su ritmo por semanas y lo último que ha hecho.
import type { Project } from './store.js'
import type { HistoryEntry, Issue } from './types.js'

const DAY = 86400e3
/** Lunes de la semana de una fecha (AAAA-MM-DD). */
const weekOf = (d: Date) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7))
  return x.toISOString().slice(0, 10)
}

export function profile(p: Project, id: string) {
  const c = p.config()
  const m = c.members.find((x) => x.id === id) ?? (id === p.me() ? { id, name: id } : undefined)
  if (!m) throw Object.assign(new Error('No hay nadie con ese id en el equipo.'), { status: 404 })
  const q = (s: string, o: { sort?: string; limit?: number } = {}) => p.search(s, { limit: 5000, ...o })
  const n = (s: string) => p.search(s, { limit: 0 }).total
  const doneCat = new Set(c.statuses.filter((s) => s.category === 'done').map((s) => s.id))
  const weeks = 12
  const now = new Date()
  const labels: string[] = []
  for (let k = weeks - 1; k >= 0; k--) labels.push(weekOf(new Date(now.getTime() - k * 7 * DAY)))
  const first = labels[0]
  // Terminadas (asignadas a la persona y en un estado «hecho») por semana de resolución.
  const done = q(`assignee:${id} is:done`).items
  const doneWeekly = labels.map((w) => ({ week: w, issues: 0, points: 0 }))
  for (const i of done) {
    if (!i.resolved) continue
    const w = weekOf(new Date(i.resolved))
    const slot = doneWeekly.find((x) => x.week === w)
    if (slot) (slot.issues++, (slot.points += i.points ?? 0))
  }
  // Creadas (informadas) por semana.
  const reported = q(`reporter:${id}`).items
  const createdWeekly = labels.map((w) => reported.filter((i) => i.created.slice(0, 10) >= w && weekOf(new Date(i.created)) === w).length)
  const open = q(`assignee:${id} is:open`, { sort: 'status' }).items
  const by = (list: Issue[], key: 'type' | 'priority' | 'status') => {
    const out = new Map<string, number>()
    for (const i of list) out.set(i[key], (out.get(i[key]) ?? 0) + 1)
    return [...out].map(([k, v]) => ({ id: k, n: v })).sort((a, b) => b.n - a.n)
  }
  const doing = open.filter((i) => c.statuses.find((s) => s.id === i.status)?.category === 'doing')
  const todo = open.filter((i) => !doing.includes(i))
  const today = now.toISOString().slice(0, 10)
  const overdue = open.filter((i) => i.due && i.due < today)
  // Sprint activo: su parte.
  const active = p.sprints().find((s) => s.state === 'active')
  let sprint: { id: string; name: string; done: number; total: number; points: number; pointsDone: number } | null = null
  if (active) {
    const mine = q(`sprint:${active.id} assignee:${id}`).items
    const fin = mine.filter((i) => doneCat.has(i.status))
    sprint = { id: active.id, name: active.name, done: fin.length, total: mine.length, points: mine.reduce((s, i) => s + (i.points ?? 0), 0), pointsDone: fin.reduce((s, i) => s + (i.points ?? 0), 0) }
  }
  // Tiempo medio de resolución (desde que se creó) de lo terminado en las últimas 12 semanas.
  const recent = done.filter((i) => i.resolved && i.resolved.slice(0, 10) >= first)
  const lead = recent.length ? recent.reduce((s, i) => s + (Date.parse(i.resolved!) - Date.parse(i.created)), 0) / recent.length / DAY : null
  // Lo último que ha hecho (ella o una IA en su nombre).
  const activity = (p.activity(1500) as HistoryEntry[]).filter((e) => e.by === id || e.for === id).slice(0, 25)
  const comments = p.index ? Number((p.index.db.prepare('select count(*) n from cmts where author = ?').get(id) as { n: number }).n) : null
  const brief = (i: Issue) => ({ id: i.id, title: i.title, type: i.type, status: i.status, priority: i.priority, due: i.due, points: i.points, resolved: i.resolved, updated: i.updated })
  return {
    member: { id: m.id, name: m.name, email: (m as { email?: string }).email, color: (m as { color?: string }).color },
    me: id === p.me(),
    totals: {
      open: open.length,
      doing: doing.length,
      overdue: overdue.length,
      done: done.length,
      doneRecent: recent.length,
      reported: reported.length,
      comments: comments ?? countComments(p, id),
      earned: p.closedRankings().reduce((sum, s) => sum + (s.ranking.find(r => r.member === id)?.points ?? 0), 0),
      pointsOpen: open.reduce((s, i) => s + (i.points ?? 0), 0),
      leadDays: lead === null ? null : Math.round(lead * 10) / 10,
      unassignedReported: n(`reporter:${id} assignee:none is:open`),
    },
    sprint,
    weekly: doneWeekly.map((w, k) => ({ ...w, created: createdWeekly[k] })),
    byType: by(open, 'type'),
    byPriority: by(open, 'priority'),
    byStatus: by(open, 'status'),
    lists: {
      doing: doing.map(brief),
      todo: todo.slice(0, 50).map(brief),
      overdue: overdue.map(brief),
      done: [...done].sort((a, b) => (b.resolved ?? b.updated).localeCompare(a.resolved ?? a.updated)).slice(0, 30).map(brief),
      reported: q(`reporter:${id} is:open`, { sort: 'updated', limit: 30 }).items.map(brief),
    },
    activity,
  }
}

function countComments(p: Project, id: string) {
  let n = 0
  for (const i of p.issues()) if (i.comments) n += p.comments(i.id).filter((c) => c.author === id).length
  return n
}
