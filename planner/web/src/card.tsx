import { EstimateValue } from './estimation'
import { TaskProgress } from './tasks'
import { RepoChip } from './repos'
import { memo } from 'react'
import { I } from './icons'
import { fmtDate, today, useLookups, useProject } from './state'
import { Avatar, LabelChip, PriorityIcon, Progress, TypeIcon } from './ui'
import type { Issue } from '../../src/types'

/** Tarjeta del tablero. */
export const Card = memo(function Card({
  issue,
  selected,
  blocked,
  onOpen,
  onPointerDown,
  onKeyDown,
  dragging,
}: {
  issue: Issue
  selected?: boolean
  blocked?: boolean
  onOpen: (id: string) => void
  onPointerDown?: (e: React.PointerEvent<HTMLElement>, id: string) => void
  onKeyDown?: (e: React.KeyboardEvent) => void
  dragging?: boolean
}) {
  const L = useLookups()
  const { byId } = useProject()
  const done = L.category(issue.status) === 'done'
  const epic = issue.parent ? byId.get(issue.parent) : undefined
  const overdue = !done && issue.due && issue.due < today()
  return (
    <article
      className={'card' + (selected ? ' selected' : '') + (dragging ? ' dragging' : '') + (done ? ' is-done' : '')}
      onPointerDown={onPointerDown && ((e) => onPointerDown(e, issue.id))}
      onClick={() => onOpen(issue.id)}
      onKeyDown={(e) => (e.key === 'Enter' ? onOpen(issue.id) : onKeyDown?.(e))}
      aria-keyshortcuts={onPointerDown ? 'Alt+Shift+ArrowLeft Alt+Shift+ArrowRight Alt+Shift+ArrowUp Alt+Shift+ArrowDown' : undefined}
      tabIndex={0}
      aria-label={issue.id + ' ' + issue.title}
      data-id={issue.id}
    >
      <div className="card-title">{issue.title}</div>
      {(issue.labels.length > 0 || (issue.repos?.length ?? 0) > 0 || epic) && (
        <div className="card-tags">
          {epic && (
            <span className="epic-chip" style={{ '--c': L.type.get(epic.type)?.color ?? '#8b5cf6' } as React.CSSProperties} title={'Épica: ' + epic.title}>
              {epic.title}
            </span>
          )}
          {(issue.repos ?? []).slice(0, 3).map((r) => (
            <RepoChip key={'@' + r} id={r} link={false} />
          ))}
          {issue.labels.slice(0, 3).map((l) => (
            <LabelChip key={l} id={l} />
          ))}
        </div>
      )}
      {issue.tasks?.length ? <TaskProgress tasks={issue.tasks} compact /> : issue.checklist.total > 0 && <Progress {...issue.checklist} compact />}
      <div className="card-foot">
        <TypeIcon id={issue.type} />
        <span className={'issue-key' + (done ? ' done' : '')}>{issue.id}</span>
        {issue.private && <span className="private-mark" title="Privada: solo la ves tú, en este ordenador"><I.lock size={12} /></span>}
        {blocked && (
          <span className="badge danger" title="Bloqueada por otra issue abierta">
            <I.link size={11} /> bloqueada
          </span>
        )}
        <span className="grow" />
        {issue.due && (
          <span className={'due-chip' + (overdue ? ' overdue' : '')} title={'Vence ' + issue.due}>
            <I.calendar size={11} /> {fmtDate(issue.due)}
          </span>
        )}
        {issue.comments > 0 && (
          <span className="meta-count" title={issue.comments + ' comentarios'}>
            <I.comment size={12} />
            {issue.comments}
          </span>
        )}
        {issue.attachments > 0 && (
          <span className="meta-count" title={issue.attachments + ' adjuntos'}>
            <I.paperclip size={12} />
            {issue.attachments}
          </span>
        )}
        <PriorityIcon id={issue.priority} />
        {issue.points !== undefined && (
          <span className="points" title="Puntos de historia">
            <EstimateValue points={issue.points} sprint={issue.sprint} />
          </span>
        )}
        <Avatar id={issue.assignee} size={22} title />
      </div>
    </article>
  )
})

/** Conjunto de issues bloqueadas por otras abiertas. */
export function useBlocked() {
  const { issues, large, byId } = useProject()
  const L = useLookups()
  const set = new Set<string>()
  // En proyectos grandes lo calcula el servidor (marca «blocked» en cada issue que envía).
  if (large) {
    for (const i of byId.values()) if ((i as Issue & { blocked?: boolean }).blocked) set.add(i.id)
    return set
  }
  for (const i of issues) if (L.category(i.status) !== 'done') for (const l of i.links) if (l.type === 'blocks') set.add(l.id)
  return set
}

/** Rango para insertar entre dos vecinos al reordenar. */
export function rankBetween(before?: number, after?: number) {
  if (before === undefined && after === undefined) return 1000
  if (before === undefined) return after! - 1000
  if (after === undefined) return before + 1000
  return (before + after) / 2
}
