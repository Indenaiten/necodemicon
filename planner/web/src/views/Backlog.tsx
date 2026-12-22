import { EstimationField, EstimateValue } from '../estimation'
import { RepoChip } from '../repos'
import { useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { rankBetween, useBlocked } from '../card'
import { useCounts, useIssues } from '../data'
import { beginDrag, indexAt } from '../dnd'
import { FilterBar, useFilter } from '../filters'
import { I } from '../icons'
import { hasTerm, toggleTerm } from '../query'
import { fmtDate, useLocalStorage, useLookups, useParam, useProject } from '../state'
import { Avatar, LabelChip, MarkdownEditor, Menu, Modal, PriorityIcon, Progress, StatusPill, TypeIcon, useConfirm } from '../ui'
import { CompleteSprint } from './Board'
import type { Issue, Sprint } from '../../../src/types'

export function Backlog({ onCreate }: { onCreate: (d: Partial<Issue>) => void }) {
  const P = useProject()
  const { sprints, patch, run, byId } = P
  const L = useLookups()
  const { q, setQ, test } = useFilter()
  const [selected, setSelected] = useParam('selected')
  const [showEpics, setShowEpics] = useLocalStorage('neco-backlog-epics', true)
  const [collapsed, setCollapsed] = useLocalStorage<string[]>('neco-backlog-collapsed', [])
  const [editing, setEditing] = useState<Sprint | 'new' | null>(null)
  const [starting, setStarting] = useState<Sprint | null>(null)
  const [completing, setCompleting] = useState<Sprint | null>(null)
  const [confirm, confirmNode] = useConfirm()
  const blocked = useBlocked()
  const open = sprints.filter((s) => s.state !== 'closed')
  // Proyecto grande: sprints abiertos enteros (son acotados), backlog por páginas y épicas aparte.
  const fq = P.large ? q : ''
  const inSprints = useIssues(`-is:epic sprint:${open.map((s) => s.id).join(',') || 'none'} ${fq}`.trim(), { pageSize: 3000, enabled: P.large && open.length > 0 })
  const loose = useIssues(`-is:epic is:open ${open.map((s) => '-sprint:' + s.id).join(' ')} ${fq}`.trim(), { pageSize: 300, enabled: P.large })
  const epicScope = useIssues('is:epic is:open', { pageSize: 500, enabled: P.large })
  const kidsAll = useCounts('', 'parent', P.large)
  const kidsDone = useCounts('is:done', 'parent', P.large)
  const issues = useMemo(
    () => (P.large ? [...(open.length ? inSprints.items : []), ...loose.items, ...epicScope.items] : P.issues),
    [P.large, P.issues, inSprints.items, loose.items, epicScope.items, open.length],
  )
  const shown = useMemo(() => issues.filter((i) => !L.isEpic(i) && test(i)), [issues, test, L])
  const sections = [
    ...open.map((s) => ({ key: s.id, sprint: s, list: shown.filter((i) => i.sprint === s.id) })),
    {
      key: 'backlog',
      sprint: undefined,
      list: shown.filter((i) => !i.sprint || !open.some((s) => s.id === i.sprint)).filter((i) => (!i.sprint ? true : L.category(i.status) !== 'done')),
    },
  ]
  // En el backlog no se muestran las terminadas sin sprint (ruido).
  sections[sections.length - 1].list = sections[sections.length - 1].list.filter((i) => L.category(i.status) !== 'done' || !!q)
  const epics = issues.filter((i) => L.isEpic(i) && L.category(i.status) !== 'done')

  // Arrastrar y soltar: entre sprints y backlog (orden = prioridad) o sobre una épica (la asigna como padre).
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<{ key: string; index: number } | null>(null)
  const [overEpic, setOverEpic] = useState<string | null>(null)
  const st = useRef({ drag, over, overEpic })
  st.current = { drag, over, overEpic }
  const startDrag = (e: React.PointerEvent<HTMLElement>, id: string) =>
    beginDrag(
      e,
      id,
      {
        onStart: setDrag,
        onMove: (_x, y, under) => {
          const epic = under?.closest<HTMLElement>('[data-epic]')?.dataset.epic ?? null
          if (epic !== st.current.overEpic) setOverEpic(epic)
          const sec = epic ? null : under?.closest<HTMLElement>('[data-section]')
          if (!sec) return st.current.over && setOver(null)
          const key = sec.dataset.section!
          const list = sec.querySelector('.bl-list')
          const index = list ? indexAt(list, '.bl-row:not(.dragging)', y) : 0
          if (st.current.over?.key !== key || st.current.over.index !== index) setOver({ key, index })
        },
        onDrop: () => {
          const { drag, over, overEpic } = st.current
          if (drag && overEpic) {
            const cur = byId.get(drag)!
            if (cur.parent !== overEpic) void patch(drag, { parent: overEpic })
          } else if (drag && over) drop(drag, over.key, over.index)
          setDrag(null)
          setOver(null)
          setOverEpic(null)
        },
        onCancel: () => (setDrag(null), setOver(null), setOverEpic(null)),
      },
    )
  const drop = (id: string, key: string, index: number) => {
    const sec = sections.find((s) => s.key === key)!
    const list = sec.list.filter((i) => i.id !== id)
    const rank = rankBetween(list[index - 1]?.rank, list[index]?.rank)
    const sprint = key === 'backlog' ? undefined : key
    const cur = byId.get(id)!
    if (cur.rank === rank && cur.sprint === sprint) return
    void patch(id, { rank, ...(cur.sprint !== sprint ? { sprint } : {}) })
  }
  /** Teclado: Alt+Mayús+↑ ↓ cambia el orden. */
  const keyMove = (e: React.KeyboardEvent, i: Issue, key: string, list: Issue[]) => {
    if (!e.altKey || !e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
    e.preventDefault()
    const k = list.findIndex((x) => x.id === i.id)
    const target = k + (e.key === 'ArrowUp' ? -1 : 2)
    if (target < 0 || target > list.length) return
    drop(i.id, key, target > k ? target - 1 : target)
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.bl-row[data-id="${i.id}"]`)?.focus())
  }
  const sum = (list: Issue[]) => {
    const by = { todo: 0, doing: 0, done: 0 }
    for (const i of list) by[L.category(i.status)] += i.points ?? 0
    return by
  }

  return (
    <div className={'view backlog-view' + (showEpics ? ' with-epics' : '')}>
      <div className="view-head">
        <div>
          <h1>Backlog</h1>
          <p className="view-sub">Planifica sprints arrastrando issues entre secciones. El orden es la prioridad.</p>
        </div>
        <div className="view-actions">
          <button type="button" className={'btn' + (showEpics ? ' active' : '')} onClick={() => setShowEpics(!showEpics)} aria-pressed={showEpics}>
            <I.layers size={15} /> Épicas
          </button>
          <button type="button" className="btn" onClick={() => setEditing('new')}>
            <I.plus size={15} /> Crear sprint
          </button>
        </div>
      </div>
      <FilterBar q={q} setQ={setQ} count={shown.length} />
      <div className="backlog-body">
        {showEpics && (
          <aside className="epic-panel" aria-label="Épicas">
            <h3>Épicas</h3>
            <button
              type="button"
              className={'epic-item' + (!q.includes('epic:') ? ' on' : '')}
              onClick={() => setQ(q.replace(/\s*epic:\S+/g, '').trim() || null)}
            >
              Todas las issues
            </button>
            {epics.map((e) => {
              const kids = P.large ? [] : issues.filter((i) => i.parent === e.id)
              const kidsN = P.large ? (kidsAll[e.id]?.count ?? 0) : kids.length
              const done = P.large ? (kidsDone[e.id]?.count ?? 0) : kids.filter((i) => L.category(i.status) === 'done').length
              const on = hasTerm(q, 'epic', e.id)
              return (
                <div key={e.id} data-epic={e.id} className={'epic-item' + (on ? ' on' : '') + (overEpic === e.id ? ' drop' : '')} style={{ '--c': L.type.get(e.type)?.color } as React.CSSProperties}>
                  <button
                    type="button"
                    className="epic-main"
                    onClick={() => setQ(on ? toggleTerm(q, 'epic', e.id) || null : (q.replace(/\s*epic:\S+/g, '') + ' epic:' + e.id).trim())}
                  >
                    <span className="epic-bar" />
                    <span className="epic-title">{e.title}</span>
                  </button>
                  <Progress done={done} total={kidsN} compact />
                  <button type="button" className="link small" onClick={() => setSelected(e.id, false)}>
                    Detalles
                  </button>
                </div>
              )
            })}
            <button type="button" className="col-add" onClick={() => onCreate({ type: P.config.types.find((t) => t.kind === 'epic')?.id })}>
              <I.plus size={14} /> Crear épica
            </button>
          </aside>
        )}
        <div className="sections">
          {sections.map(({ key, sprint, list }) => {
            const closed = collapsed.includes(key)
            const pts = sum(list)
            return (
              <section key={key} data-section={key} className={'bl-section' + (sprint?.state === 'active' ? ' active' : '') + (over?.key === key ? ' drop' : '')}>
                <header className="bl-head">
                  <button
                    type="button"
                    className="icon-button tiny"
                    aria-expanded={!closed}
                    aria-label={closed ? 'Expandir' : 'Contraer'}
                    onClick={() => setCollapsed(closed ? collapsed.filter((k) => k !== key) : [...collapsed, key])}
                  >
                    {closed ? <I.chevronRight size={14} /> : <I.chevronDown size={14} />}
                  </button>
                  <div className="bl-title">
                    <h2>
                      {sprint ? sprint.name : 'Backlog'}
                      {sprint?.state === 'active' && <span className="pill-soft ok">Activo</span>}
                    </h2>
                    <span className="muted small">
                      {sprint?.start ? `${fmtDate(sprint.start)} – ${fmtDate(sprint.end)} · ` : ''}
                      {list.length} issues
                    </span>
                  </div>
                  <div className="pts" title="Puntos: por hacer · en curso · hechos">
                    <span className="pt todo">{pts.todo}</span>
                    <span className="pt doing">{pts.doing}</span>
                    <span className="pt done">{pts.done}</span>
                  </div>
                  {sprint?.state === 'planned' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={sprints.some((s) => s.state === 'active' && s.board === sprint.board)}
                      title={sprints.some((s) => s.state === 'active' && s.board === sprint.board) ? 'Ya hay un sprint activo' : ''}
                      onClick={() => setStarting(sprint)}
                    >
                      Iniciar sprint
                    </button>
                  )}
                  {sprint?.state === 'active' && (
                    <button type="button" className="btn btn-sm" onClick={() => setCompleting(sprint)}>
                      Completar sprint
                    </button>
                  )}
                  {sprint && (
                    <Menu
                      items={[
                        { label: 'Editar sprint', icon: <I.edit size={15} />, run: () => setEditing(sprint) },
                        sprint.state !== 'active'
                          ? {
                              label: 'Eliminar sprint',
                              icon: <I.trash size={15} />,
                              danger: true,
                              run: async () => {
                                if (await confirm(`Se eliminará ${sprint.name}. Sus ${list.length} issues volverán al backlog.`))
                                  await run(() => api('sprints/' + sprint.id, 'DELETE'), 'Sprint eliminado.')
                              },
                            }
                          : null,
                      ]}
                    />
                  )}
                </header>
                {!closed && (
                  <div className="bl-list">
                    {!list.length && (
                      <div className="bl-empty">
                        {sprint ? 'Arrastra issues aquí para planificar el sprint.' : q ? 'Ninguna issue coincide con el filtro.' : 'El backlog está vacío.'}
                      </div>
                    )}
                    {list.map((i, k) => (
                      <div key={i.id}>
                        {over?.key === key && over.index === k && drag !== i.id && <div className="drop-line" />}
                        <Row
                          issue={i}
                          selected={selected === i.id}
                          blocked={blocked.has(i.id)}
                          dragging={drag === i.id}
                          onOpen={() => setSelected(i.id, false)}
                          onPointerDown={(e) => startDrag(e, i.id)}
                          onKeyDown={(e) => keyMove(e, i, key, list)}
                        />
                      </div>
                    ))}
                    {over?.key === key && over.index >= list.filter((i) => i.id !== drag).length && <div className="drop-line" />}
                    {!sprint && P.large && loose.hasMore && (
                      <button type="button" className="col-add" onClick={() => void loose.more()}>
                        Cargar más ({loose.capped ? 'quedan muchas' : `${(loose.total - loose.items.length).toLocaleString('es')} restantes`})
                      </button>
                    )}
                    {!sprint && !!P.config.boards?.length && P.workspaces.length !== 1
                      ? <button className="col-add" onClick={() => onCreate({})}><I.plus size={14} /> Crear issue</button>
                      : <QuickCreate sprint={sprint?.id} />}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      </div>
      {editing && <SprintForm sprint={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {starting && <SprintForm sprint={starting} start onClose={() => setStarting(null)} />}
      {completing && <CompleteSprint sprint={completing} onClose={() => setCompleting(null)} />}
      {confirmNode}
    </div>
  )
}

function Row({
  issue,
  selected,
  blocked,
  dragging,
  onOpen,
  onPointerDown,
  onKeyDown,
}: {
  issue: Issue
  selected: boolean
  blocked: boolean
  dragging: boolean
  onOpen: () => void
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void
  onKeyDown: (e: React.KeyboardEvent) => void
}) {
  const L = useLookups()
  const { byId } = useProject()
  const epic = issue.parent ? byId.get(issue.parent) : undefined
  const done = L.category(issue.status) === 'done'
  return (
    <div
      className={'bl-row' + (selected ? ' selected' : '') + (dragging ? ' dragging' : '')}
      data-id={issue.id}
      onPointerDown={onPointerDown}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' ? onOpen() : onKeyDown(e))}
      tabIndex={0}
      role="button"
      aria-label={issue.id + ' ' + issue.title}
    >
      <I.grip size={14} className="grip" />
      <TypeIcon id={issue.type} />
      <span className={'issue-key' + (done ? ' done' : '')}>{issue.id}</span>
      {issue.private && <span className="private-mark" title="Privada: solo la ves tú, en este ordenador"><I.lock size={12} /></span>}
      <span className="bl-row-title">{issue.title}</span>
      {blocked && <span className="badge danger">bloqueada</span>}
      {(issue.repos ?? []).slice(0, 2).map((r) => (
        <RepoChip key={'@' + r} id={r} link={false} />
      ))}
      {issue.labels.slice(0, 2).map((l) => (
        <LabelChip key={l} id={l} />
      ))}
      {epic && L.isEpic(epic) && (
        <span className="epic-chip" style={{ '--c': L.type.get(epic.type)?.color } as React.CSSProperties}>
          {epic.title}
        </span>
      )}
      <StatusPill id={issue.status} />
      <PriorityIcon id={issue.priority} />
      <span className="points"><EstimateValue points={issue.points} sprint={issue.sprint} /></span>
      <Avatar id={issue.assignee} size={22} title />
    </div>
  )
}

function QuickCreate({ sprint }: { sprint?: string }) {
  const P = useProject()
  const [title, setTitle] = useState<string | null>(null)
  const [type, setType] = useState(P.config.types.find((t) => !t.kind || t.kind === 'standard')?.id ?? P.config.types[0].id)
  if (title === null)
    return (
      <button type="button" className="col-add" onClick={() => setTitle('')}>
        <I.plus size={14} /> Crear issue
      </button>
    )
  return (
    <form
      className="inline-create"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!title.trim()) return
        await P.create({ title: title.trim(), type, sprint, board: sprint ? P.sprints.find(s => s.id === sprint)?.board ?? P.config.key : P.workspaces[0] ?? P.config.key })
        setTitle('')
      }}
    >
      <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo">
        {P.config.types
          .filter((t) => t.kind !== 'subtask' && t.kind !== 'epic')
          .map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
      </select>
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="¿Qué hay que hacer? (Enter para crear)"
        aria-label="Título"
        onKeyDown={(e) => e.key === 'Escape' && setTitle(null)}
        onBlur={() => !title && setTitle(null)}
      />
      <button className="btn btn-primary btn-sm">Crear</button>
    </form>
  )
}

/** Nombre del próximo sprint: el código del proyecto (SPRINT por defecto), un guion y su número. */
export function nextSprintName(c: { sprintPrefix?: string }, sprints: Sprint[]) {
  const n = Math.max(0, ...sprints.map((s) => Number(s.id.split('-')[1]) || 0)) + 1
  return `${c.sprintPrefix?.trim() || 'SPRINT'}-${n}`
}

export function SprintForm({ sprint, start, onClose }: { sprint?: Sprint; start?: boolean; onClose: () => void }) {
  const P = useProject()
  const todayStr = new Date().toISOString().slice(0, 10)
  const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 86400e3).toISOString().slice(0, 10)
  const [f, setF] = useState({
    board: sprint ? sprint.board ?? P.config.key : P.workspaces[0] ?? P.config.key,
    name: sprint?.name ?? nextSprintName(P.config, P.sprints),
    estimation: sprint?.estimation ?? '',
    body: sprint?.body ?? '',
    start: sprint?.start ?? (start ? todayStr : ''),
    end: sprint?.end ?? (start ? plus(todayStr, 13) : ''),
  })
  const [weeks, setWeeks] = useState(2)
  const submit = async () => {
    const ok = start
      ? (await P.run(() => api('sprints/' + sprint!.id, 'PATCH', { name: f.name, estimation: f.estimation, body: f.body }))) &&
        (await P.run(() => api('sprints/' + sprint!.id + '/start', 'POST', f), 'Sprint iniciado.'))
      : sprint
        ? await P.run(() => api('sprints/' + sprint.id, 'PATCH', f), 'Sprint actualizado.')
        : await P.run(() => api('sprints', 'POST', f), 'Sprint creado.')
    if (ok) onClose()
  }
  return (
    <Modal
      title={start ? 'Iniciar ' + sprint!.name : sprint ? 'Editar sprint' : 'Crear sprint'}
      width={800}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={submit}>
            {start ? 'Iniciar' : 'Guardar'}
          </button>
        </>
      }
    >
      <div className="form-grid" onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).matches('input:not(.span2 input)') && void submit()}>
        <label>
          Nombre
          <input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>
        <label>
          Duración
          <select
            value={weeks}
            onChange={(e) => {
              const w = Number(e.target.value)
              setWeeks(w)
              if (w && f.start) setF({ ...f, end: plus(f.start, w * 7 - 1) })
            }}
          >
            <option value={1}>1 semana</option>
            <option value={2}>2 semanas</option>
            <option value={3}>3 semanas</option>
            <option value={4}>4 semanas</option>
            <option value={0}>Personalizada</option>
          </select>
        </label>
        <label>
          Inicio
          <input
            type="date"
            value={f.start}
            onChange={(e) => setF({ ...f, start: e.target.value, end: weeks && e.target.value ? plus(e.target.value, weeks * 7 - 1) : f.end })}
          />
        </label>
        <label>
          Fin
          <input type="date" value={f.end} onChange={(e) => (setF({ ...f, end: e.target.value }), setWeeks(0))} />
        </label>
        {!sprint && !!P.config.boards?.length && <label>Workspace<select value={f.board} onChange={e => setF({...f, board:e.target.value})}>
          {[P.config, ...P.config.boards].filter(b => !P.workspaces.length || P.workspaces.includes(b.key)).map(b => <option key={b.key} value={b.key}>{b.key === P.config.key ? P.config.mainWorkspace?.name ?? b.name : b.name}</option>)}
        </select></label>}
        <EstimationField inherit value={f.estimation} change={estimation => setF({...f, estimation})} />
        <section className="span2 sprint-description" aria-label="Descripción detallada">
          <h3>Descripción detallada</h3>
          <MarkdownEditor value={f.body} onChange={body => setF(current => ({ ...current, body }))} placeholder="Documenta el alcance, los entregables y los criterios de aceptación…" />
        </section>

      </div>
    </Modal>
  )
}
