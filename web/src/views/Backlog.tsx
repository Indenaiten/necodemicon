import { useMemo, useState } from 'react'
import { api } from '../api'
import { rankBetween, useBlocked } from '../card'
import { FilterBar, useFilter } from '../filters'
import { I } from '../icons'
import { hasTerm, toggleTerm } from '../query'
import { fmtDate, useLocalStorage, useLookups, useParam, useProject } from '../state'
import { Avatar, LabelChip, Menu, Modal, PriorityIcon, Progress, StatusPill, TypeIcon, useConfirm } from '../ui'
import { CompleteSprint } from './Board'
import type { Issue, Sprint } from '../../../src/types'

export function Backlog({ onCreate }: { onCreate: (d: Partial<Issue>) => void }) {
  const P = useProject()
  const { issues, sprints, patch, run, byId } = P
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

  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<{ key: string; index: number } | null>(null)
  const onDragOver = (e: React.DragEvent, key: string) => {
    if (!drag) return
    e.preventDefault()
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('.bl-row:not(.dragging)')]
    let index = rows.length
    for (let k = 0; k < rows.length; k++) {
      const r = rows[k].getBoundingClientRect()
      if (e.clientY < r.top + r.height / 2) {
        index = k
        break
      }
    }
    if (over?.key !== key || over.index !== index) setOver({ key, index })
  }
  const onDrop = (key: string) => {
    if (!drag || !over) return
    const sec = sections.find((s) => s.key === key)!
    const list = sec.list.filter((i) => i.id !== drag)
    const rank = rankBetween(list[over.index - 1]?.rank, list[over.index]?.rank)
    const sprint = key === 'backlog' ? undefined : key
    const cur = byId.get(drag)!
    void patch(drag, { rank, ...(cur.sprint !== sprint ? { sprint } : {}) })
    setDrag(null)
    setOver(null)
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
              const kids = issues.filter((i) => i.parent === e.id)
              const done = kids.filter((i) => L.category(i.status) === 'done').length
              const on = hasTerm(q, 'epic', e.id)
              return (
                <div key={e.id} className={'epic-item' + (on ? ' on' : '')} style={{ '--c': L.type.get(e.type)?.color } as React.CSSProperties}>
                  <button
                    type="button"
                    className="epic-main"
                    onClick={() => setQ(on ? toggleTerm(q, 'epic', e.id) || null : (q.replace(/\s*epic:\S+/g, '') + ' epic:' + e.id).trim())}
                  >
                    <span className="epic-bar" />
                    <span className="epic-title">{e.title}</span>
                  </button>
                  <Progress done={done} total={kids.length} compact />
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
        <div className="sections" onDragEnd={() => (setDrag(null), setOver(null))}>
          {sections.map(({ key, sprint, list }) => {
            const closed = collapsed.includes(key)
            const pts = sum(list)
            return (
              <section key={key} className={'bl-section' + (sprint?.state === 'active' ? ' active' : '') + (over?.key === key ? ' drop' : '')}>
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
                      {sprint?.goal ? ' · ' + sprint.goal : ''}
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
                      disabled={sprints.some((s) => s.state === 'active')}
                      title={sprints.some((s) => s.state === 'active') ? 'Ya hay un sprint activo' : ''}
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
                  <div
                    className="bl-list"
                    onDragOver={(e) => onDragOver(e, key)}
                    onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
                    onDrop={(e) => (e.preventDefault(), onDrop(key))}
                  >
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
                          onDragStart={(e) => (e.dataTransfer.setData('text/plain', i.id), (e.dataTransfer.effectAllowed = 'move'), setDrag(i.id))}
                        />
                      </div>
                    ))}
                    {over?.key === key && over.index >= list.filter((i) => i.id !== drag).length && <div className="drop-line" />}
                    <QuickCreate sprint={sprint?.id} />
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
  onDragStart,
}: {
  issue: Issue
  selected: boolean
  blocked: boolean
  dragging: boolean
  onOpen: () => void
  onDragStart: (e: React.DragEvent) => void
}) {
  const L = useLookups()
  const { byId } = useProject()
  const epic = issue.parent ? byId.get(issue.parent) : undefined
  const done = L.category(issue.status) === 'done'
  return (
    <div
      className={'bl-row' + (selected ? ' selected' : '') + (dragging ? ' dragging' : '')}
      draggable
      onDragStart={onDragStart}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      tabIndex={0}
      role="button"
      aria-label={issue.id + ' ' + issue.title}
    >
      <I.grip size={14} className="grip" />
      <TypeIcon id={issue.type} />
      <span className={'issue-key' + (done ? ' done' : '')}>{issue.id}</span>
      <span className="bl-row-title">{issue.title}</span>
      {blocked && <span className="badge danger">bloqueada</span>}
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
      <span className="points">{issue.points ?? '–'}</span>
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
        await P.create({ title: title.trim(), type, sprint })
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

function SprintForm({ sprint, start, onClose }: { sprint?: Sprint; start?: boolean; onClose: () => void }) {
  const P = useProject()
  const todayStr = new Date().toISOString().slice(0, 10)
  const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 86400e3).toISOString().slice(0, 10)
  const [f, setF] = useState({
    name: sprint?.name ?? 'Sprint ' + (P.sprints.length + 1),
    goal: sprint?.goal ?? '',
    start: sprint?.start ?? (start ? todayStr : ''),
    end: sprint?.end ?? (start ? plus(todayStr, 13) : ''),
  })
  const [weeks, setWeeks] = useState(2)
  const submit = async () => {
    const ok = start
      ? (await P.run(() => api('sprints/' + sprint!.id, 'PATCH', { name: f.name, goal: f.goal }))) &&
        (await P.run(() => api('sprints/' + sprint!.id + '/start', 'POST', f), 'Sprint iniciado.'))
      : sprint
        ? await P.run(() => api('sprints/' + sprint.id, 'PATCH', f), 'Sprint actualizado.')
        : await P.run(() => api('sprints', 'POST', f), 'Sprint creado.')
    if (ok) onClose()
  }
  return (
    <Modal
      title={start ? 'Iniciar ' + sprint!.name : sprint ? 'Editar sprint' : 'Crear sprint'}
      width={520}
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
      <div className="form-grid" onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && void submit()}>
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
        <label className="span2">
          Objetivo del sprint
          <textarea rows={3} value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} placeholder="¿Qué queremos conseguir en este sprint?" />
        </label>
      </div>
    </Modal>
  )
}
