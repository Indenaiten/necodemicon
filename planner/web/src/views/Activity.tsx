import { useEffect, useState } from 'react'
import { api } from '../api'
import { HistoryValue } from '../issue'
import { CommitList } from '../gitlog'
import { I } from '../icons'
import { fmtDate, relTime, useParam, useProject } from '../state'
import { AgentBadge, Avatar, Empty, MemberName, TypeIcon } from '../ui'
import type { HistoryEntry } from '../../../src/types'

export const verbs: Record<string, string> = {
  created: 'creó',
  comment: 'comentó en',
  attachment: 'adjuntó un archivo a',
  body: 'editó la descripción de',
  status: 'movió',
  assignee: 'reasignó',
  priority: 'cambió la prioridad de',
  sprint: 'cambió el sprint de',
  title: 'renombró',
  labels: 'cambió las etiquetas de',
  repos: 'cambió los repositorios de',
  parent: 'cambió el padre de',
  points: 'estimó',
  due: 'cambió el vencimiento de',
  start: 'cambió el inicio de',
  type: 'cambió el tipo de',
  links: 'cambió los vínculos de',
}
export const sprintVerbs: Record<string, string> = {
  created: 'creó el sprint',
  started: 'inició',
  closed: 'completó',
  deleted: 'eliminó',
  name: 'renombró',
  goal: 'cambió el objetivo de',
  start: 'cambió el inicio de',
  end: 'cambió el fin de',
}

export function Activity() {
  const P = useProject()
  const [list, setList] = useState<HistoryEntry[] | null>(null)
  const [, setSelected] = useParam('selected')
  const [who, setWho] = useState('')
  const [tab, setTabParam] = useParam('tab')
  const commits = tab === 'commits'
  const tabs = (
    <div className="seg" role="group" aria-label="Tipo de historial">
      <button type="button" aria-pressed={!commits} onClick={() => setTabParam(null)}>
        Actividad
      </button>
      <button type="button" aria-pressed={commits} onClick={() => setTabParam('commits')}>
        <I.git size={14} /> Commits
      </button>
    </div>
  )
  useEffect(() => {
    void api<HistoryEntry[]>('activity?limit=300&boards=' + P.workspaces.join(',')).then(setList)
  }, [P.version, P.workspaces])
  if (commits)
    return (
      <div className="view activity-view">
        <div className="view-head">
          <div>
            <h1>Commits</h1>
            <p className="view-sub">
              Historial de Git del proyecto{P.git?.branch ? ` en la rama ${P.git.branch}` : ''}. Pulsa un commit para ver sus cambios.
            </p>
          </div>
          <div className="view-actions">{tabs}</div>
        </div>
        <CommitList />
      </div>
    )
  if (!list)
    return (
      <div className="view">
        <div className="spinner" />
      </div>
    )
  const shown = list.filter((e) => !who || (who === '@ia' ? !!e.agent : e.by === who))
  const days = new Map<string, HistoryEntry[]>()
  for (const e of shown) days.set(e.at.slice(0, 10), [...(days.get(e.at.slice(0, 10)) ?? []), e])
  return (
    <div className="view activity-view">
      <div className="view-head">
        <div>
          <h1>Actividad</h1>
          <p className="view-sub">Todo lo que ha cambiado en el proyecto, de más reciente a más antiguo.</p>
        </div>
        <div className="view-actions">
          {tabs}
          <label className="select-inline">
            <span>Persona</span>
            <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filtrar por persona">
              <option value="">Todas</option>
              {list.some((e) => e.agent) && <option value="@ia">Solo IA</option>}
              {[...new Set(list.map((e) => e.by))].map((b) => (
                <option key={b} value={b}>
                  {P.config.members.find((m) => m.id === b)?.name ?? (b.startsWith('ia-') ? b.slice(3) + ' (IA)' : b)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {!shown.length && <Empty icon={<I.activity size={28} />} title="Sin actividad todavía" />}
      <div className="feed">
        {[...days].map(([d, entries]) => (
          <section key={d}>
            <h3 className="feed-day">{fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            <ul>
              {entries.map((e, k) => {
                const issue = e.issue ? P.byId.get(e.issue) : undefined
                const sprint = e.sprint ? P.sprints.find((s) => s.id === e.sprint) : undefined
                return (
                  <li key={k} className="feed-item">
                    <Avatar id={e.by} size={26} />
                    <div className="grow">
                      <strong>
                        <MemberName id={e.by} />
                      </strong>{' '}
                      <AgentBadge agent={e.agent} forId={e.for} />{' '}
                      {e.sprint ? (sprintVerbs[e.field] ?? 'cambió') : (verbs[e.field] ?? 'cambió')}{' '}
                      {issue ? (
                        <button type="button" className="link" onClick={() => setSelected(issue.id, false)}>
                          <TypeIcon id={issue.type} size={13} /> {issue.id} {issue.title}
                        </button>
                      ) : e.issue ? (
                        <span className="muted">{e.issue} (eliminada)</span>
                      ) : (
                        <strong>{sprint?.name ?? e.sprint}</strong>
                      )}
                      {!e.sprint && ['status', 'assignee', 'priority', 'sprint'].includes(e.field) && (
                        <span className="change">
                          <HistoryValue field={e.field} v={e.from} /> <I.chevronRight size={12} /> <HistoryValue field={e.field} v={e.to} />
                        </span>
                      )}
                    </div>
                    <span className="muted small">{relTime(e.at)}</span>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
