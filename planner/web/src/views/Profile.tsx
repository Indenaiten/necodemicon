import { useEffect, useState } from 'react'
import { api } from '../api'
import { BarChart, ChartCard, HBars, SERIES } from '../charts'
import { HistoryValue } from '../issue'
import { I } from '../icons'
import { fmtDate, managed, relTime, useLookups, useParam, useProject, useRouter } from '../state'
import { AgentBadge, Avatar, Empty, PriorityIcon, Progress, StatusPill, TypeIcon } from '../ui'
import type { HistoryEntry, TeamMember } from '../../../src/types'
import { sprintVerbs, verbs } from './Activity'

type Brief = { id: string; title: string; type: string; status: string; priority: string; due?: string; points?: number; resolved?: string; updated: string }
type ProfileData = {
  member: { id: string; name: string; email?: string; color?: string }
  me: boolean
  totals: { open: number; doing: number; overdue: number; done: number; doneRecent: number; reported: number; comments: number; pointsOpen: number; earned: number; leadDays: number | null; unassignedReported: number }
  sprint: { id: string; name: string; done: number; total: number; points: number; pointsDone: number } | null
  weekly: { week: string; issues: number; points: number; created: number }[]
  byType: { id: string; n: number }[]
  byPriority: { id: string; n: number }[]
  byStatus: { id: string; n: number }[]
  lists: Record<'doing' | 'todo' | 'overdue' | 'done' | 'reported', Brief[]>
  activity: HistoryEntry[]
}
type Tab = 'doing' | 'todo' | 'overdue' | 'done' | 'reported'

/** Perfil de una persona (el tuyo en /profile): su trabajo, su ritmo y lo último que ha hecho. */
export function Profile({ id }: { id?: string }) {
  const P = useProject()
  const L = useLookups()
  const { go } = useRouter()
  const [, setSelected] = useParam('selected')
  const [d, setD] = useState<ProfileData | null>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab>('doing')
  const who = id ?? P.me
  useEffect(() => {
    setErr('')
    void api<ProfileData>('profile/' + encodeURIComponent(who))
      .then((x) => {
        setD(x)
        setTab(x.lists.doing.length ? 'doing' : x.lists.overdue.length ? 'overdue' : 'todo')
      })
      .catch((e) => setErr((e as Error).message))
  }, [who, P.version])
  if (err) return <div className="view">{<Empty title="No se puede mostrar el perfil">{err}</Empty>}</div>
  if (!d)
    return (
      <div className="view">
        <div className="spinner" />
      </div>
    )
  // El nombre, el papel y el correo, los de Necodemicon.
  const person: TeamMember = L.member.get(d.member.id) ?? d.member
  const first = person.name.split(/\s+/)[0]
  const filter = (q: string) => go('/issues?q=' + encodeURIComponent(q))
  const kpis: [string, number | string, string | null, string?][] = [
    ['Abiertas', d.totals.open, `assignee:${who} is:open`],
    ['En curso', d.totals.doing, `assignee:${who} status:doing`],
    ['Vencidas', d.totals.overdue, `assignee:${who} is:overdue`, d.totals.overdue ? 'danger' : undefined],
    ['Hechas (12 sem.)', d.totals.doneRecent, `assignee:${who} is:done updated:>-84d`],
    ['Hechas en total', d.totals.done, `assignee:${who} is:done`],
    ['Puntos de sprints cerrados', d.totals.earned, null],
    ['Puntos pendientes', d.totals.pointsOpen, `assignee:${who} is:open`],
    ['Días de media hasta hecha', d.totals.leadDays ?? '—', null],
    ['Comentarios', d.totals.comments, null],
  ]
  const tabs: [Tab, string][] = [
    ['doing', 'En curso'],
    ['todo', 'Por hacer'],
    ['overdue', 'Vencidas'],
    ['done', 'Terminadas'],
    ['reported', 'Informadas abiertas'],
  ]
  const list = d.lists[tab]
  const anyDone = d.weekly.some((w) => w.issues || w.created)
  return (
    <div className="view profile-view">
      <div className="profile-head">
        <Avatar id={d.member.id} size={64} />
        <div className="grow">
          <h1>{d.me && !managed ? 'Mi perfil' : person.name}</h1>
          <p className="view-sub">
            {managed
              ? [person.role, person.github && '@' + person.github, person.email, d.me && 'eres tú'].filter(Boolean).join(' · ')
              : `${d.me ? d.member.name + ' · ' : ''}@${d.member.id}${d.member.email ? ' · ' + d.member.email : ''}`}
          </p>
        </div>
        <div className="view-actions">
          <button type="button" className="btn" onClick={() => filter(`assignee:${who} is:open`)}>
            <I.list size={15} /> Ver en la lista
          </button>
          {d.me && !managed && (
            <button type="button" className="btn" onClick={() => go('/settings/members')}>
              <I.user size={15} /> Editar datos
            </button>
          )}
        </div>
      </div>

      {d.sprint && d.sprint.total > 0 && (
        <button type="button" className="profile-sprint" onClick={() => filter(`sprint:${d.sprint!.id} assignee:${who}`)}>
          <span>
            <span className="muted small">{d.me ? 'Tu parte del' : 'Su parte del'} sprint activo</span>
            <strong>{d.sprint.name}</strong>
          </span>
          <span className="grow">
            <Progress done={d.sprint.done} total={d.sprint.total} />
          </span>
          <span className="muted small">
            {d.sprint.done}/{d.sprint.total} issues{d.sprint.points ? ` · ${d.sprint.pointsDone}/${d.sprint.points} puntos` : ''}
          </span>
        </button>
      )}

      <div className="kpis">
        {kpis.map(([label, n, q, tone]) =>
          q ? (
            <button key={label} type="button" className={'kpi' + (tone ? ' warn' : '')} onClick={() => filter(q)}>
              <span className="kpi-n">{n}</span>
              <span className="kpi-l">{label}</span>
            </button>
          ) : (
            <div key={label} className="kpi static">
              <span className="kpi-n">{n}</span>
              <span className="kpi-l">{label}</span>
            </div>
          ),
        )}
      </div>

      <div className="profile-grid">
        <section className="profile-work">
          <div className="tabs" role="tablist">
            {tabs.map(([t, name]) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                {name} <span className="tab-count">{d.lists[t].length}</span>
              </button>
            ))}
          </div>
          {!list.length ? (
            <p className="muted small">{tab === 'doing' ? 'Nada en curso.' : tab === 'overdue' ? 'Nada vencido. 🎉' : 'Nada por aquí.'}</p>
          ) : (
            <ul className="profile-list">
              {list.map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => setSelected(i.id, false)}>
                    <TypeIcon id={i.type} size={15} />
                    <span className="mono muted small">{i.id}</span>
                    <span className="grow ellipsis">{i.title}</span>
                    <PriorityIcon id={i.priority} />
                    {tab === 'done' ? (
                      <span className="muted small">{i.resolved ? relTime(i.resolved) : ''}</span>
                    ) : (
                      <>
                        {i.due && <span className={'muted small' + (tab === 'overdue' ? ' danger-text' : '')}>{fmtDate(i.due)}</span>}
                        <StatusPill id={i.status} />
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="profile-activity">
          <h3>Lo último</h3>
          {!d.activity.length && <p className="muted small">Sin actividad todavía.</p>}
          <ul className="feed compact">
            {d.activity.map((e, k) => {
              const issue = e.issue ? P.byId.get(e.issue) : undefined
              return (
                <li key={k} className="feed-item">
                  <div className="grow">
                    <AgentBadge agent={e.agent} forId={e.for} /> {e.sprint ? (sprintVerbs[e.field] ?? 'cambió') : (verbs[e.field] ?? 'cambió')}{' '}
                    {e.issue ? (
                      <button type="button" className="link" onClick={() => setSelected(e.issue!, false)}>
                        {e.issue}
                        {issue ? ' ' + issue.title : ''}
                      </button>
                    ) : (
                      <strong>{e.sprint}</strong>
                    )}
                    {!e.sprint && e.field === 'status' && (
                      <span className="change">
                        <HistoryValue field={e.field} v={e.to} />
                      </span>
                    )}
                  </div>
                  <span className="muted small">{relTime(e.at)}</span>
                </li>
              )
            })}
          </ul>
        </section>
      </div>

      <div className="charts-grid">
        <ChartCard
          title={d.me ? 'Tu ritmo' : 'Su ritmo'}
          subtitle="Issues terminadas e informadas por semana, últimas 12 semanas"
          table={{ head: ['Semana', 'Terminadas', 'Puntos', 'Informadas'], rows: d.weekly.map((w) => [w.week, w.issues, w.points, w.created]) }}
        >
          {anyDone ? (
            <BarChart
              labels={d.weekly.map((w) => fmtDate(w.week))}
              series={[
                { name: 'Terminadas', color: SERIES[2], values: d.weekly.map((w) => w.issues) },
                { name: 'Informadas', color: SERIES[0], values: d.weekly.map((w) => w.created) },
              ]}
            />
          ) : (
            <Empty title="Todavía sin datos">Aparecen al terminar o crear issues.</Empty>
          )}
        </ChartCard>
        {d.weekly.some((w) => w.points) && (
          <ChartCard title="Puntos terminados" subtitle="Por semana">
            <BarChart labels={d.weekly.map((w) => fmtDate(w.week))} series={[{ name: 'Puntos', color: SERIES[1], values: d.weekly.map((w) => w.points) }]} />
          </ChartCard>
        )}
        <ChartCard title="Abiertas por estado">
          <HBars rows={d.byStatus.map((r) => ({ key: r.id, label: L.status.get(r.id)?.name ?? r.id, value: r.n, color: L.status.get(r.id)?.color }))} />
        </ChartCard>
        <ChartCard title="Abiertas por prioridad">
          <HBars
            rows={d.byPriority.map((r) => ({
              key: r.id,
              label: (
                <span className="inline">
                  <PriorityIcon id={r.id} /> {L.priority.get(r.id)?.name ?? r.id}
                </span>
              ),
              value: r.n,
              color: L.priority.get(r.id)?.color,
            }))}
          />
        </ChartCard>
        <ChartCard title="Abiertas por tipo">
          <HBars
            rows={d.byType.map((r) => ({
              key: r.id,
              label: (
                <span className="inline">
                  <TypeIcon id={r.id} size={14} /> {L.type.get(r.id)?.name ?? r.id}
                </span>
              ),
              value: r.n,
            }))}
          />
        </ChartCard>
      </div>
      {!d.me && first && <p className="muted small">Perfil de {first}: lo que tiene asignado, lo que ha terminado y lo último que ha hecho en el proyecto.</p>}
    </div>
  )
}
