import { useEffect, useState } from 'react'
import { api } from '../api'
import { BarChart, ChartCard, HBars, LineChart, SERIES } from '../charts'
import { I } from '../icons'
import { fmtDate, useLookups, useProject, useRouter } from '../state'
import { Avatar, Empty, LabelChip, MemberName, PriorityIcon, TypeIcon } from '../ui'

type Stats = {
  sprint: { id: string; name: string; start?: string; end?: string; state: string } | null
  burndown: { day: string; remaining: number; ideal: number; scope: number }[]
  burnUnit: 'points' | 'issues'
  velocity: { sprint: string; committed: number; completed: number; issues: number }[]
  cfd: { day: string; todo: number; doing: number; done: number }[]
  weekly: { week: string; created: number; resolved: number }[]
  times: { cycle: number | null; lead: number | null; resolved: number }
  totals: { issues: number; open: number; done: number; overdue: number; unassigned: number; points: number }
  byStatus: { id: string; n: number }[]
  byType: { id: string; n: number }[]
  byPriority: { id: string; n: number }[]
  byAssignee: { id: string; n: number }[]
  byLabel: { id: string; n: number }[]
}

export function Reports() {
  const P = useProject()
  const L = useLookups()
  const { go } = useRouter()
  const [sprint, setSprint] = useState('')
  const [s, setS] = useState<Stats | null>(null)
  useEffect(() => {
    void api<Stats>('stats?' + new URLSearchParams({ sprint, boards: P.workspaces.join(',') })).then(setS)
  }, [sprint, P.version, P.workspaces])
  if (!s)
    return (
      <div className="view">
        <div className="spinner" />
      </div>
    )
  const withDates = P.sprints.filter((x) => x.start)
  const filter = (q: string) => go('/issues?q=' + encodeURIComponent(q))
  const unit = s.burnUnit === 'points' ? 'puntos' : 'issues'
  return (
    <div className="view reports-view">
      <div className="view-head">
        <div>
          <h1>Informes</h1>
          <p className="view-sub">Calculados a partir de los archivos y su historial.</p>
        </div>
      </div>
      <div className="kpis">
        {[
          ['Abiertas', s.totals.open, 'is:open'],
          ['Hechas', s.totals.done, 'is:done'],
          ['Vencidas', s.totals.overdue, 'is:overdue'],
          ['Sin asignar', s.totals.unassigned, 'is:open assignee:none'],
          ['Puntos pendientes', s.totals.points, 'is:open is:estimated'],
        ].map(([label, n, q]) => (
          <button
            key={label as string}
            type="button"
            className={'kpi' + (label === 'Vencidas' && Number(n) > 0 ? ' warn' : '')}
            onClick={() => filter(q as string)}
          >
            <span className="kpi-n">{n}</span>
            <span className="kpi-l">{label}</span>
          </button>
        ))}
        <div className="kpi static">
          <span className="kpi-n">
            {s.times.cycle ?? '–'}
            <small> d</small>
          </span>
          <span className="kpi-l">Tiempo de ciclo (mediana)</span>
        </div>
        <div className="kpi static">
          <span className="kpi-n">
            {s.times.lead ?? '–'}
            <small> d</small>
          </span>
          <span className="kpi-l">Tiempo de entrega (mediana)</span>
        </div>
      </div>
      <div className="charts-grid">
        <ChartCard
          title="Burndown del sprint"
          subtitle={
            s.sprint ? (
              <>
                {s.sprint.name} · {fmtDate(s.sprint.start)} – {fmtDate(s.sprint.end)} · en {unit}
              </>
            ) : (
              'No hay sprint activo'
            )
          }
          table={
            s.burndown.length
              ? {
                  head: ['Día', 'Pendiente', 'Ideal', 'Alcance'],
                  rows: s.burndown.map((b) => [b.day, Number.isFinite(b.remaining) ? b.remaining : '', b.ideal, Number.isFinite(b.scope) ? b.scope : '']),
                }
              : undefined
          }
        >
          {withDates.length > 0 && (
            <select className="chart-select" value={sprint || s.sprint?.id || ''} onChange={(e) => setSprint(e.target.value)} aria-label="Sprint del burndown">
              {withDates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          )}
          {s.burndown.length ? (
            <LineChart
              labels={s.burndown.map((b) => fmtDate(b.day))}
              series={[
                { name: 'Pendiente', color: SERIES[0], values: s.burndown.map((b) => b.remaining) },
                { name: 'Ideal', color: 'var(--text-3)', values: s.burndown.map((b) => b.ideal), dashed: true },
                { name: 'Alcance', color: SERIES[1], values: s.burndown.map((b) => b.scope) },
              ]}
            />
          ) : (
            <Empty title="Sin datos">Inicia un sprint con fechas para ver su burndown.</Empty>
          )}
        </ChartCard>
        <ChartCard
          title="Velocidad"
          subtitle="Puntos comprometidos al iniciar y completados al cerrar"
          table={
            s.velocity.length
              ? { head: ['Sprint', 'Comprometido', 'Completado'], rows: s.velocity.map((v) => [v.sprint, v.committed, v.completed]) }
              : undefined
          }
        >
          {s.velocity.length ? (
            <BarChart
              labels={s.velocity.map((v) => v.sprint.replace(/ ·.*/, ''))}
              series={[
                { name: 'Comprometido', color: SERIES[0], values: s.velocity.map((v) => v.committed) },
                { name: 'Completado', color: SERIES[2], values: s.velocity.map((v) => v.completed) },
              ]}
            />
          ) : (
            <Empty title="Sin sprints cerrados">La velocidad aparece al completar el primer sprint.</Empty>
          )}
        </ChartCard>
        <ChartCard
          title="Flujo acumulado"
          subtitle="Issues por categoría de estado, últimos 30 días"
          table={{ head: ['Día', 'Por hacer', 'En curso', 'Hecho'], rows: s.cfd.map((c) => [c.day, c.todo, c.doing, c.done]) }}
        >
          <LineChart
            stacked
            labels={s.cfd.map((c) => fmtDate(c.day))}
            series={[
              { name: 'Hecho', color: SERIES[2], values: s.cfd.map((c) => c.done) },
              { name: 'En curso', color: SERIES[1], values: s.cfd.map((c) => c.doing) },
              { name: 'Por hacer', color: SERIES[0], values: s.cfd.map((c) => c.todo) },
            ]}
          />
        </ChartCard>
        <ChartCard
          title="Creadas y resueltas"
          subtitle="Por semana, últimas 8 semanas"
          table={{ head: ['Semana', 'Creadas', 'Resueltas'], rows: s.weekly.map((w) => [w.week, w.created, w.resolved]) }}
        >
          <BarChart
            labels={s.weekly.map((w) => fmtDate(w.week))}
            series={[
              { name: 'Creadas', color: SERIES[0], values: s.weekly.map((w) => w.created) },
              { name: 'Resueltas', color: SERIES[2], values: s.weekly.map((w) => w.resolved) },
            ]}
          />
        </ChartCard>
        <ChartCard title="Por estado" subtitle="Todas las issues">
          <HBars rows={s.byStatus.map((r) => ({ key: r.id, label: L.status.get(r.id)?.name ?? r.id, value: r.n, color: L.status.get(r.id)?.color }))} />
        </ChartCard>
        <ChartCard title="Abiertas por persona">
          <HBars
            rows={s.byAssignee.map((r) => ({
              key: r.id || 'none',
              label: (
                <span className="inline">
                  <Avatar id={r.id || undefined} size={18} /> <MemberName id={r.id || undefined} />
                </span>
              ),
              value: r.n,
            }))}
          />
        </ChartCard>
        <ChartCard title="Abiertas por tipo">
          <HBars
            rows={s.byType.map((r) => ({
              key: r.id,
              label: (
                <span className="inline">
                  <TypeIcon id={r.id} size={14} /> {L.type.get(r.id)?.name ?? r.id}
                </span>
              ),
              value: r.n,
              color: L.type.get(r.id)?.color,
            }))}
          />
        </ChartCard>
        <ChartCard title="Abiertas por prioridad">
          <HBars
            rows={s.byPriority.map((r) => ({
              key: r.id,
              label: (
                <span className="inline">
                  <PriorityIcon id={r.id} size={14} /> {L.priority.get(r.id)?.name ?? r.id}
                </span>
              ),
              value: r.n,
              color: L.priority.get(r.id)?.color,
            }))}
          />
        </ChartCard>
        {s.byLabel.length > 0 && (
          <ChartCard title="Abiertas por etiqueta">
            <HBars
              rows={s.byLabel.map((r) => ({
                key: r.id || 'none',
                label: r.id ? <LabelChip id={r.id} /> : <span className="muted">sin etiqueta</span>,
                value: r.n,
              }))}
            />
          </ChartCard>
        )}
      </div>
      <p className="muted small center">
        <I.history size={12} /> Los informes usan el historial guardado en <code>issues/*/history.jsonl</code> y <code>sprints/history.jsonl</code>.
      </p>
    </div>
  )
}
