import { useMemo, useRef, useState } from 'react'
import { useCounts, useIssues } from '../data'
import { I } from '../icons'
import { fmtDate, useLocalStorage, useLookups, useParam, useProject, useRouter } from '../state'
import { Avatar, Empty, StatusPill, TypeIcon } from '../ui'
import type { Issue } from '../../../src/types'

const DAY = 86400e3
const toDay = (d: string) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY)
const fromDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)

export function Roadmap({ onCreate }: { onCreate: (d: Partial<Issue>) => void }) {
  const P = useProject()
  const { config } = P
  const L = useLookups()
  const [, setSelected] = useParam('selected')
  const [zoom, setZoom] = useLocalStorage<'week' | 'month' | 'quarter'>('neco-roadmap-zoom', 'month')
  const [expanded, setExpanded] = useLocalStorage<string[]>('neco-roadmap-open', [])
  const [showDone, setShowDone] = useLocalStorage('neco-roadmap-done', true)
  const [looseOpen, setLooseOpen] = useLocalStorage('neco-roadmap-loose', true)
  const { go } = useRouter()
  // Proyecto grande: épicas e hijas de las desplegadas, del servidor; el progreso, de los recuentos.
  const epicScope = useIssues(`is:epic${showDone ? '' : ' is:open'}`, { pageSize: 1000, enabled: P.large })
  const kidScope = useIssues(`epic:${expanded.join(',')}`, { pageSize: 2000, enabled: P.large && expanded.length > 0 })
  // Issues con fechas que no cuelgan de ninguna épica (también van al roadmap).
  const looseScope = useIssues(`-is:epic epic:none${showDone ? '' : ' is:open'}`, { pageSize: 500, sort: 'due', enabled: P.large })
  const kidsAll = useCounts('', 'parent', P.large)
  const kidsDone = useCounts('is:done', 'parent', P.large)
  const issues = useMemo(
    () => (P.large ? [...epicScope.items, ...(expanded.length ? kidScope.items : [])] : P.issues),
    [P.large, P.issues, epicScope.items, kidScope.items, expanded.length],
  )
  const epics = issues.filter((i) => L.isEpic(i) && (showDone || L.category(i.status) !== 'done'))
  const loose = (P.large ? looseScope.items : P.issues)
    .filter((i) => !L.isEpic(i) && !i.parent && (i.start || i.due) && (showDone || L.category(i.status) !== 'done'))
    .sort((a, b) => (a.start ?? a.due!).localeCompare(b.start ?? b.due!))
  const sprints = P.sprints.filter((s) => s.start && s.end && (showDone || s.state !== 'closed'))
  const pxPerDay = zoom === 'week' ? 28 : zoom === 'month' ? 9 : 3.5
  const todayN = toDay(new Date().toISOString().slice(0, 10))
  const [range] = useMemo(() => {
    const ds = epics
      .flatMap((e) => [e.start, e.due, ...issues.filter((i) => i.parent === e.id).flatMap((c) => [c.start, c.due])])
      .concat(loose.flatMap((i) => [i.start, i.due]), sprints.flatMap((s) => [s.start, s.end]))
      .filter(Boolean)
      .map((d) => toDay(d!))
    const min = Math.min(todayN - 14, ...ds) - 7
    const max = Math.max(todayN + 60, ...ds) + 21
    // Alinea al lunes
    const start = min - ((new Date(min * DAY).getUTCDay() + 6) % 7)
    return [{ start, end: max }]
  }, [epics, issues, loose, sprints, todayN])
  const width = (range.end - range.start) * pxPerDay
  const x = (d: number) => (d - range.start) * pxPerDay
  const scroller = useRef<HTMLDivElement>(null)

  // Cabecera de escala
  const ticks: { x: number; label: string; major: boolean }[] = []
  for (let d = range.start; d <= range.end; d++) {
    const date = new Date(d * DAY)
    if (zoom === 'week' ? date.getUTCDay() === 1 : date.getUTCDate() === 1)
      ticks.push({
        x: x(d),
        label:
          zoom === 'week'
            ? date.toLocaleDateString('es', { day: 'numeric', month: 'short', timeZone: 'UTC' })
            : (() => {
                const m = date.toLocaleDateString('es', { month: zoom === 'quarter' ? 'short' : 'long', timeZone: 'UTC' }).replace('.', '')
                const label = m[0].toUpperCase() + m.slice(1)
                return date.getUTCMonth() === 0 ? label + ' ' + date.getUTCFullYear() : label
              })(),
        major: date.getUTCDate() === 1,
      })
  }

  // Arrastrar barras (mover o cambiar fechas)
  const [dragging, setDragging] = useState<{ id: string; mode: 'move' | 'start' | 'end'; x0: number; s: number; e: number; ds: number; de: number } | null>(
    null,
  )
  const startDrag = (ev: React.PointerEvent, i: Issue, mode: 'move' | 'start' | 'end') => {
    ev.stopPropagation()
    ;(ev.target as HTMLElement).setPointerCapture(ev.pointerId)
    const s = toDay(i.start ?? i.due!),
      e = toDay(i.due ?? i.start!)
    setDragging({ id: i.id, mode, x0: ev.clientX, s, e, ds: s, de: e })
  }
  const moveDrag = (ev: React.PointerEvent) => {
    if (!dragging) return
    const delta = Math.round((ev.clientX - dragging.x0) / pxPerDay)
    let ds = dragging.s,
      de = dragging.e
    if (dragging.mode === 'move') ((ds += delta), (de += delta))
    if (dragging.mode === 'start') ds = Math.min(de, dragging.s + delta)
    if (dragging.mode === 'end') de = Math.max(ds, dragging.e + delta)
    if (ds !== dragging.ds || de !== dragging.de) setDragging({ ...dragging, ds, de })
  }
  const endDrag = () => {
    if (!dragging) return
    const d = dragging
    setDragging(null)
    if (d.ds !== d.s || d.de !== d.e) void P.patch(d.id, { start: fromDay(d.ds), due: fromDay(d.de) })
    else setSelected(d.id, false)
  }

  const Bar = ({ i, child }: { i: Issue; child?: boolean }) => {
    const live = dragging?.id === i.id ? dragging : null
    if (!i.start && !i.due)
      return (
        <button
          type="button"
          className="rm-plan"
          style={{ left: x(todayN) }}
          onClick={() => void P.patch(i.id, { start: fromDay(todayN), due: fromDay(todayN + 13) })}
        >
          <I.calendar size={12} /> Planificar
        </button>
      )
    const s = live?.ds ?? toDay(i.start ?? i.due!)
    const e = live?.de ?? toDay(i.due ?? i.start!)
    const kids = issues.filter((c) => c.parent === i.id)
    const kn = P.large ? (kidsAll[i.id]?.count ?? 0) : kids.length
    const kd = P.large ? (kidsDone[i.id]?.count ?? 0) : kids.filter((c) => L.category(c.status) === 'done').length
    const pct = kn ? kd / kn : L.category(i.status) === 'done' ? 1 : 0
    const color = L.type.get(i.type)?.color ?? '#2f6fed'
    // Las barras cortas se ensanchan lo justo para que quepa la clave; el título completo sale al pasar el ratón.
    const real = Math.max(pxPerDay, (e - s + 1) * pxPerDay)
    const short = real < 150
    const w = child && short ? Math.max(real, 92) : real
    return (
      <div
        className={'rm-bar' + (child ? ' child' : '') + (short ? ' short' : '') + (live ? ' live' : '') + (L.category(i.status) === 'done' ? ' done' : '')}
        style={{ left: x(s), width: w, '--c': color } as React.CSSProperties}
        onPointerDown={(ev) => startDrag(ev, i, 'move')}
        title={`${i.id} · ${i.title}\n${fromDay(s)} → ${fromDay(e)}`}
      >
        <span className="rm-fill" style={{ width: pct * 100 + '%' }} />
        {child ? (
          <span className="rm-label rm-ticket">
            <TypeIcon id={i.type} size={13} />
            <span className="rm-key">{i.id}</span>
            {!short && <span className="rm-title-text">{i.title}</span>}
            {w > 230 && i.assignee && <Avatar id={i.assignee} size={16} />}
          </span>
        ) : (
          <span className="rm-label">{i.title}</span>
        )}
        <span className="rm-handle left" onPointerDown={(ev) => startDrag(ev, i, 'start')} />
        <span className="rm-handle right" onPointerDown={(ev) => startDrag(ev, i, 'end')} />
      </div>
    )
  }

  return (
    <div className="view roadmap-view">
      <div className="view-head">
        <div>
          <h1>Roadmap</h1>
          <p className="view-sub">Épicas, sprints e issues con fechas. Arrastra las barras para moverlas; tira de los extremos para cambiar inicio o fin.</p>
        </div>
        <div className="view-actions">
          <label className="check-label">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Mostrar terminadas
          </label>
          <div className="seg" role="group" aria-label="Escala">
            {(['week', 'month', 'quarter'] as const).map((z) => (
              <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)}>
                {{ week: 'Semanas', month: 'Meses', quarter: 'Trimestres' }[z]}
              </button>
            ))}
          </div>
          <button type="button" className="btn" onClick={() => scroller.current?.scrollTo({ left: x(todayN) - 240, behavior: 'smooth' })}>
            Hoy
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onCreate({ type: config.types.find((t) => t.kind === 'epic')?.id })}>
            <I.plus size={15} /> Épica
          </button>
        </div>
      </div>
      {!epics.length && !loose.length && !sprints.length ? (
        <Empty icon={<I.roadmap size={28} />} title="Aún no hay nada que planificar">
          <p>Aquí aparecen las épicas, los sprints con fechas y las issues con fecha de inicio o vencimiento.</p>
          <button type="button" className="btn btn-primary" onClick={() => onCreate({ type: config.types.find((t) => t.kind === 'epic')?.id })}>
            Crear épica
          </button>
        </Empty>
      ) : (
        <div className="roadmap" onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => setDragging(null)}>
          <div className="rm-names">
            <div className="rm-corner">Épica</div>
            {sprints.length > 0 && (
              <div className="rm-name rm-group">
                <I.sprint size={14} />
                <button type="button" className="rm-title" onClick={() => go('/sprints')}>
                  Sprints
                </button>
              </div>
            )}
            {epics.map((e) => {
              const open = expanded.includes(e.id)
              const kids = issues.filter((c) => c.parent === e.id)
              const hasKids = P.large ? (kidsAll[e.id]?.count ?? 0) > 0 : kids.length > 0
              return (
                <div key={e.id}>
                  <div className="rm-name">
                    <button
                      type="button"
                      className="icon-button tiny"
                      disabled={!hasKids}
                      aria-expanded={open}
                      aria-label={open ? 'Contraer' : 'Expandir'}
                      onClick={() => setExpanded(open ? expanded.filter((x) => x !== e.id) : [...expanded, e.id])}
                    >
                      {open ? <I.chevronDown size={13} /> : <I.chevronRight size={13} />}
                    </button>
                    <TypeIcon id={e.type} size={14} />
                    <button type="button" className="rm-title" onClick={() => setSelected(e.id, false)}>
                      {e.title}
                    </button>
                    <StatusPill id={e.status} />
                  </div>
                  {open &&
                    kids.map((c) => (
                      <div key={c.id} className="rm-name child">
                        <TypeIcon id={c.type} size={14} />
                        <button type="button" className="rm-title" onClick={() => setSelected(c.id, false)}>
                          <span className="issue-key">{c.id}</span> {c.title}
                        </button>
                        <Avatar id={c.assignee} size={18} />
                      </div>
                    ))}
                </div>
              )
            })}
            {loose.length > 0 && (
              <div>
                <div className="rm-name rm-group">
                  <button type="button" className="icon-button tiny" aria-expanded={looseOpen} aria-label={looseOpen ? 'Contraer' : 'Expandir'} onClick={() => setLooseOpen(!looseOpen)}>
                    {looseOpen ? <I.chevronDown size={13} /> : <I.chevronRight size={13} />}
                  </button>
                  <span className="rm-title muted">Sin épica</span>
                  <span className="muted small">{loose.length}</span>
                </div>
                {looseOpen &&
                  loose.map((c) => (
                    <div key={c.id} className="rm-name child">
                      <TypeIcon id={c.type} size={14} />
                      <button type="button" className="rm-title" onClick={() => setSelected(c.id, false)}>
                        <span className="issue-key">{c.id}</span> {c.title}
                      </button>
                      <Avatar id={c.assignee} size={18} />
                    </div>
                  ))}
              </div>
            )}
          </div>
          <div className="rm-scroll" ref={scroller}>
            <div className="rm-canvas" style={{ width }}>
              <div className="rm-scale">
                {ticks.map((t) => (
                  <span key={t.x} className={'rm-tick' + (t.major ? ' major' : '')} style={{ left: t.x }}>
                    {t.label}
                  </span>
                ))}
              </div>
              <div className="rm-grid">
                {ticks.map((t) => (
                  <span key={t.x} className="rm-gridline" style={{ left: t.x }} />
                ))}
                <span className="rm-today" style={{ left: x(todayN) }} title="Hoy" />
              </div>
              {sprints.length > 0 && (
                <div className="rm-row rm-sprints">
                  {sprints.map((sp) => {
                    const a = toDay(sp.start!)
                    const b = toDay(sp.end!)
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        className={'rm-sprint state-' + sp.state}
                        style={{ left: x(a), width: Math.max(pxPerDay, (b - a + 1) * pxPerDay) }}
                        title={`${sp.name}\n${fmtDate(sp.start)} – ${fmtDate(sp.end)}${sp.goal ? '\n' + sp.goal : ''}`}
                        onClick={() => go('/issues?q=' + encodeURIComponent('sprint:' + sp.id))}
                      >
                        {sp.name}
                      </button>
                    )
                  })}
                </div>
              )}
              {epics.map((e) => (
                <div key={e.id}>
                  <div className="rm-row">
                    <Bar i={e} />
                  </div>
                  {expanded.includes(e.id) &&
                    issues
                      .filter((c) => c.parent === e.id)
                      .map((c) => (
                        <div key={c.id} className="rm-row child">
                          {(c.start || c.due) && <Bar i={c} child />}
                        </div>
                      ))}
                </div>
              ))}
              {loose.length > 0 && (
                <div>
                  <div className="rm-row" />
                  {looseOpen &&
                    loose.map((c) => (
                      <div key={c.id} className="rm-row child">
                        <Bar i={c} child />
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
