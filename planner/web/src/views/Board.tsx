import { useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { at } from '../base'
import { Card, rankBetween, useBlocked } from '../card'
import { FilterBar, useFilter } from '../filters'
import { useIssues } from '../data'
import { beginDrag, indexAt } from '../dnd'
import { I } from '../icons'
import { fmtDate, today, useLocalStorage, useLookups, useParam, useProject, useRouter } from '../state'
import { Avatar, Empty, MemberName, Modal, PriorityIcon, TypeIcon } from '../ui'
import type { Issue, Sprint } from '../../../src/types'

type Lane = { key: string; title: React.ReactNode; field?: 'assignee' | 'parent' | 'priority'; value?: string; issues: Issue[] }

export function Board({ onCreate }: { onCreate: (d: Partial<Issue>) => void }) {
  const P = useProject()
  const { config, sprints, patch, byId } = P
  const L = useLookups()
  const { q, setQ, test } = useFilter()
  const [selected, setSelected] = useParam('selected')
  const activeSprints = sprints.filter(s => s.state === 'active')
  const active = activeSprints.length === 1 ? activeSprints[0] : undefined
  const activeIds = activeSprints.map(s => s.id).join(',')
  const [mode, setMode] = useLocalStorage<'sprint' | 'kanban'>('neco-board-mode', 'sprint')
  const [lanesBy, setLanesBy] = useLocalStorage<'none' | 'epic' | 'assignee' | 'priority'>('neco-board-lanes', 'none')
  const [collapsed, setCollapsed] = useLocalStorage<string[]>('neco-board-collapsed', [])
  const [completing, setCompleting] = useState<Sprint | null>(null)
  const blocked = useBlocked()
  const useSprint = mode === 'sprint' && !!activeIds
  // Proyecto grande: el servidor da solo lo que se ve en el tablero (con el filtro aplicado).
  const scope = useIssues(`${useSprint ? 'sprint:' + activeIds : 'is:open'} -is:epic ${P.large ? q : ''}`.trim(), { pageSize: 2000, enabled: P.large })
  const recent = useIssues(`is:done updated:>-14d -is:epic ${P.large ? q : ''}`.trim(), { pageSize: 300, sort: 'updated', enabled: P.large && !useSprint })
  const issues = useMemo(() => (P.large ? [...scope.items, ...recent.items] : P.issues), [P.large, P.issues, scope.items, recent.items])
  const visible = useMemo(() => {
    const since = new Date(Date.now() - 14 * 86400e3).toISOString()
    return issues.filter(
      (i) => !L.isEpic(i) && (useSprint ? !!i.sprint && activeIds.split(',').includes(i.sprint) : L.category(i.status) !== 'done' || (i.resolved ?? i.updated) > since) && test(i),
    )
  }, [issues, useSprint, activeIds, test, L])

  const lanes: Lane[] = useMemo(() => {
    if (lanesBy === 'none') return [{ key: 'all', title: null, issues: visible }]
    const groups = new Map<string, Issue[]>()
    const keyOf = (i: Issue) =>
      lanesBy === 'epic' ? (i.parent && byId.has(i.parent) && L.isEpic(byId.get(i.parent)!) ? i.parent : '') : lanesBy === 'assignee' ? (i.assignee ?? '') : i.priority
    for (const i of visible) groups.set(keyOf(i), [...(groups.get(keyOf(i)) ?? []), i])
    const order =
      lanesBy === 'priority'
        ? config.priorities.map((p) => p.id)
        : lanesBy === 'assignee'
          ? [...config.members.map((m) => m.id), ...[...groups.keys()].filter((k) => k && !config.members.some((m) => m.id === k)), '']
          : [...[...groups.keys()].filter(Boolean).sort((a, b) => (byId.get(a)?.rank ?? 0) - (byId.get(b)?.rank ?? 0)), '']
    return order
      .filter((k) => groups.has(k))
      .map((k) => ({
        key: k || 'none',
        field: lanesBy === 'epic' ? 'parent' : lanesBy,
        value: k,
        issues: groups.get(k)!,
        title:
          lanesBy === 'epic' ? (
            k ? (
              <>
                <TypeIcon id={byId.get(k)!.type} size={14} /> <span className="issue-key">{k}</span> {byId.get(k)!.title}
              </>
            ) : (
              'Sin épica'
            )
          ) : lanesBy === 'assignee' ? (
            <>
              <Avatar id={k || undefined} size={20} /> <MemberName id={k || undefined} />
            </>
          ) : (
            <>
              <PriorityIcon id={k} /> {L.priority.get(k)?.name ?? k}
            </>
          ),
      }))
  }, [lanesBy, visible, config, byId, L])

  // Arrastrar y soltar (puntero: ratón, táctil y lápiz)
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<{ lane: string; status: string; index: number } | null>(null)
  const overRef = useRef(over)
  overRef.current = over
  const dragRef = useRef(drag)
  dragRef.current = drag
  const colRefs = useRef(new Map<string, HTMLDivElement>())
  const startDrag = (e: React.PointerEvent<HTMLElement>, id: string) =>
    beginDrag(e, id, {
      onStart: (i) => setDrag(i),
      onMove: (_x, y, under) => {
        const col = under?.closest<HTMLElement>('[data-col]')
        if (!col) return setOver(null)
        const [lane, status] = col.dataset.col!.split('|')
        const index = indexAt(col, '.card:not(.dragging)', y)
        const o = overRef.current
        if (!o || o.lane !== lane || o.status !== status || o.index !== index) setOver({ lane, status, index })
      },
      onDrop: () => {
        const o = overRef.current
        const lane = o && lanes.find((l) => l.key === o.lane)
        if (o && lane) onDrop(lane, o.status, dragRef.current, o.index)
        setDrag(null)
        setOver(null)
      },
      onCancel: () => (setDrag(null), setOver(null)),
    })
  /** Teclado: Alt+Mayús+← → cambia de columna; Alt+Mayús+↑ ↓ cambia el orden. */
  const keyMove = (e: React.KeyboardEvent, i: Issue, lane: Lane) => {
    if (!e.altKey || !e.shiftKey || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const sts = config.statuses
    const si = sts.findIndex((s) => s.id === i.status)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const to = sts[si + (e.key === 'ArrowLeft' ? -1 : 1)]
      if (to) onDrop(lane, to.id, i.id, lane.issues.filter((x) => x.status === to.id).length)
    } else {
      const col = lane.issues.filter((x) => x.status === i.status)
      const k = col.findIndex((x) => x.id === i.id)
      const target = k + (e.key === 'ArrowUp' ? -1 : 2)
      if (target >= 0 && target <= col.length && target !== k && target !== k + 1) onDrop(lane, i.status, i.id, target)
    }
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.card[data-id="${i.id}"]`)?.focus())
  }
  const onDrop = (lane: Lane, status: string, drag: string | null, index: number) => {
    if (!drag) return
    const list = lane.issues.filter((i) => i.status === status && i.id !== drag)
    const rank = rankBetween(list[index - 1]?.rank, list[index]?.rank)
    const p: Partial<Issue> = { status, rank }
    if (lane.field && lane.field !== undefined) {
      const cur = byId.get(drag)!
      const v = lane.value || undefined
      if (lane.field === 'priority' && v && cur.priority !== v) p.priority = v
      if (lane.field === 'assignee' && cur.assignee !== v) p.assignee = v
      if (lane.field === 'parent' && cur.parent !== v && !L.isSubtask(cur)) p.parent = v
    }
    const cur = byId.get(drag)!
    if (cur.status === status) delete p.status
    if (cur.status === (p.status ?? cur.status) && Object.keys(p).length === 1 && cur.rank === rank) return
    void patch(drag, p)
  }

  const days = active?.end ? Math.ceil((Date.parse(active.end) - Date.parse(today())) / 86400e3) : null
  const header = (
    <div className="view-head">
      <div>
        <h1>{useSprint ? active?.name ?? 'Sprints activos' : 'Tablero Kanban'}</h1>
        {useSprint && active && (
          <p className="view-sub">
            {fmtDate(active!.start)} – {fmtDate(active!.end)}
            {days !== null && (
              <span className={'pill-soft' + (days < 0 ? ' danger' : days <= 2 ? ' warn' : '')}>
                {days < 0 ? `${-days} días de retraso` : days === 0 ? 'termina hoy' : `quedan ${days} días`}
              </span>
            )}
          </p>
        )}
      </div>
      <div className="view-actions">
        <div className="seg" role="group" aria-label="Modo del tablero">
          <button
            type="button"
            aria-pressed={useSprint}
            disabled={!activeIds}
            title={activeIds ? '' : 'No hay sprint activo'}
            onClick={() => setMode('sprint')}
          >
            Sprint activo
          </button>
          <button type="button" aria-pressed={mode === 'kanban' || !activeIds} onClick={() => setMode('kanban')}>
            Kanban
          </button>
        </div>
        <label className="select-inline">
          <span>Carriles</span>
          <select value={lanesBy} onChange={(e) => setLanesBy(e.target.value as typeof lanesBy)} aria-label="Agrupar en carriles">
            <option value="none">Ninguno</option>
            <option value="epic">Épica</option>
            <option value="assignee">Persona</option>
            <option value="priority">Prioridad</option>
          </select>
        </label>
        {useSprint && active && (
          <button type="button" className="btn" onClick={() => setCompleting(active!)}>
            Completar sprint
          </button>
        )}
      </div>
    </div>
  )
  return (
    <div className="view board-view">
      {header}
      <FilterBar q={q} setQ={setQ} count={visible.length} />
      {!visible.length && !q && useSprint ? (
        <Empty icon={<I.sprint size={28} />} title="El sprint está vacío">
          <p>Añade issues desde el backlog arrastrándolas al sprint.</p>
          <a
            className="btn"
            href={at('/backlog')}
            onClick={(e) => (e.preventDefault(), history.pushState(null, '', at('/backlog')), dispatchEvent(new PopStateEvent('popstate')))}
          >
            Ir al backlog
          </a>
        </Empty>
      ) : (
        <>
        {P.large && scope.total > scope.items.length && (
          <p className="notice">
            El tablero muestra {scope.items.length} de {scope.label} issues.{' '}
            <button type="button" className="link" onClick={() => void scope.more()}>
              Cargar más
            </button>{' '}
            o filtra para afinar.
          </p>
        )}
        <div className={'board-scroll' + (drag ? ' dragging-board' : '')}>
          <div className={'board' + (lanes.length === 1 ? ' one-lane' : '')} style={{ '--cols': config.statuses.length } as React.CSSProperties}>
            <div className="board-head">
              {config.statuses.map((s) => {
                const n = visible.filter((i) => i.status === s.id).length
                const over = s.wip && n > s.wip
                return (
                  <div key={s.id} className={'col-head' + (over ? ' over' : '')} style={{ '--c': s.color ?? '#8590a2', '--fg': readable(s.color ?? '#8590a2') } as React.CSSProperties}>
                    <span className="col-dot" />
                    <span className="col-name">{s.name}</span>
                    <span className="col-count">
                      {n}
                      {s.wip ? ` / ${s.wip}` : ''}
                    </span>
                    {over && <span className="badge danger">WIP</span>}
                  </div>
                )
              })}
            </div>
            {lanes.map((lane) => {
              const closed = collapsed.includes(lane.key)
              return (
                <section key={lane.key} className="lane">
                  {lane.title && (
                    <button
                      type="button"
                      className="lane-head"
                      onClick={() => setCollapsed(closed ? collapsed.filter((k) => k !== lane.key) : [...collapsed, lane.key])}
                      aria-expanded={!closed}
                    >
                      {closed ? <I.chevronRight size={14} /> : <I.chevronDown size={14} />}
                      {lane.title}
                      <span className="muted small">{lane.issues.length} issues</span>
                    </button>
                  )}
                  {!closed && (
                    <div className="lane-cols">
                      {config.statuses.map((s) => {
                        const list = lane.issues.filter((i) => i.status === s.id)
                        const isOver = over?.lane === lane.key && over.status === s.id
                        return (
                          <div
                            key={s.id}
                            ref={(el) => {
                              if (el) colRefs.current.set(lane.key + '|' + s.id, el)
                            }}
                            className={'col' + (isOver ? ' drop' : '')}
                            data-col={lane.key + '|' + s.id}
                            aria-label={s.name}
                          >
                            {list.map((i, k) => (
                              <div key={i.id}>
                                {isOver && over.index === k && drag !== i.id && <div className="drop-line" />}
                                <Card
                                  issue={i}
                                  selected={selected === i.id}
                                  blocked={blocked.has(i.id)}
                                  dragging={drag === i.id}
                                  onOpen={(id) => setSelected(id, false)}
                                  onPointerDown={startDrag}
                                  onKeyDown={(e) => keyMove(e, i, lane)}
                                />
                              </div>
                            ))}
                            {isOver && over.index >= list.filter((i) => i.id !== drag).length && <div className="drop-line" />}
                            {s.category !== 'done' && (
                              <button
                                type="button"
                                className="col-add"
                                onClick={() =>
                                  onCreate({
                                    status: s.id,
                                    sprint: useSprint ? active?.id : undefined,
                                    ...(lane.field && lane.value ? { [lane.field]: lane.value } : {}),
                                  })
                                }
                              >
                                <I.plus size={14} /> Crear
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        </div>
        </>
      )}
      {completing && <CompleteSprint sprint={completing} onClose={() => setCompleting(null)} />}
    </div>
  )
}

export function CompleteSprint({ sprint, onClose }: { sprint: Sprint; onClose: () => void }) {
  const P = useProject()
  const L = useLookups()
  const { go } = useRouter()
  const sprintScope = useIssues('sprint:' + sprint.id, { pageSize: 5000, enabled: P.large })
  const scope = P.large ? sprintScope.items : P.issues.filter((i) => i.sprint === sprint.id)
  const done = scope.filter((i) => L.category(i.status) === 'done')
  const pending = scope.length - done.length
  const planned = P.sprints.filter((s) => s.state === 'planned' && s.board === sprint.board)
  const [moveTo, setMoveTo] = useState(planned[0]?.id ?? '')
  const [newSprint, setNewSprint] = useState(!planned.length)
  return (
    <Modal
      title={'Completar ' + sprint.name}
      width={480}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              let target = newSprint ? undefined : moveTo || undefined
              if (pending && newSprint) {
                target = (await P.run(() => api<Sprint>('sprints', 'POST', { board: sprint.board })))?.id
                if (!target) return
              }
              const ok = await P.run(() => api('sprints/' + sprint.id + '/complete', 'POST', { moveTo: target }), sprint.name + ' completado.')
              if (ok) {
                onClose()
                go('/reports')
              }
            }}
          >
            Completar sprint
          </button>
        </>
      }
    >
      <div className="complete-summary">
        <div className="stat-tile">
          <span className="stat-n">{done.length}</span>
          <span>issues hechas</span>
        </div>
        <div className="stat-tile">
          <span className="stat-n">{pending}</span>
          <span>sin terminar</span>
        </div>
        <div className="stat-tile">
          <span className="stat-n">{done.reduce((n, i) => n + (i.points ?? 0), 0)}</span>
          <span>puntos completados</span>
        </div>
      </div>
      {pending > 0 && (
        <fieldset className="radio-list">
          <legend>¿A dónde van las {pending} issues sin terminar?</legend>
          {planned.map((s) => (
            <label key={s.id}>
              <input type="radio" name="moveTo" checked={!newSprint && moveTo === s.id} onChange={() => (setMoveTo(s.id), setNewSprint(false))} /> {s.name}
            </label>
          ))}
          <label>
            <input type="radio" name="moveTo" checked={newSprint} onChange={() => setNewSprint(true)} /> Un sprint nuevo
          </label>
          <label>
            <input type="radio" name="moveTo" checked={!newSprint && moveTo === ''} onChange={() => (setMoveTo(''), setNewSprint(false))} /> Backlog
          </label>
        </fieldset>
      )}
    </Modal>
  )
}

/** Texto blanco u oscuro según la luminosidad del color de fondo (contraste legible). */
function readable(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()) ?? /^#?([0-9a-f]{3})$/i.exec(hex.trim())
  if (!m) return '#fff'
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#172b4d' : '#fff'
}
