// Checklist de una issue: casillas que no son issues aparte (las subtareas sí lo son). Su avance da el porcentaje de la issue.
import { useRef, useState } from 'react'
import { I } from './icons'
import type { Task } from '../../src/types'

export const taskPct = (ts: Task[]) => (ts.length ? Math.round((ts.filter((t) => t.done).length / ts.length) * 100) : 0)

/** Barra con porcentaje (y «3/5» si se pide). */
export function TaskProgress({ tasks, compact, count }: { tasks: Task[]; compact?: boolean; count?: boolean }) {
  if (!tasks.length) return null
  const done = tasks.filter((t) => t.done).length
  const pct = taskPct(tasks)
  return (
    <span className={'progress task-progress' + (compact ? ' compact' : '')} title={`Checklist: ${done} de ${tasks.length} hechos (${pct} %)`}>
      <span className="progress-bar">
        <span style={{ width: pct + '%' }} className={pct === 100 ? 'full' : ''} />
      </span>
      <span className="progress-text">
        {count && `${done}/${tasks.length} · `}
        {pct} %
      </span>
    </span>
  )
}

export function TaskList({ tasks, onChange, adding, onAdding }: { tasks: Task[]; onChange: (t: Task[]) => void; adding: boolean; onAdding: (on: boolean) => void }) {
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [drag, setDrag] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  if (!tasks.length && !adding) return null
  const update = (k: number, p: Partial<Task>) => onChange(tasks.map((t, i) => (i === k ? { ...t, ...p } : t)))
  const add = (raw = text) => {
    const lines = raw
      .split(/\r?\n/)
      .map((s) => s.replace(/^\s*(?:[-*+]\s+)?(?:\[[ xX]\]\s*)?/, '').trim())
      .filter(Boolean)
    if (!lines.length) return
    onChange([...tasks, ...lines.map((l) => ({ text: l, done: false }))])
    setText('')
    input.current?.focus()
  }
  const saveEdit = () => {
    if (editing === null) return
    const v = draft.trim()
    if (!v) onChange(tasks.filter((_, i) => i !== editing))
    else if (v !== tasks[editing].text) update(editing, { text: v })
    setEditing(null)
  }
  const move = (from: number, to: number) => {
    if (from === to || from + 1 === to) return
    const next = [...tasks]
    const [t] = next.splice(from, 1)
    next.splice(to > from ? to - 1 : to, 0, t)
    onChange(next)
  }
  return (
    <section className="iv-section tasks">
      <h3>
        Checklist
        <TaskProgress tasks={tasks} count />
      </h3>
      <ul className="task-list" onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}>
        {tasks.map((t, k) => (
          <li
            key={k + t.text}
            className={'task' + (t.done ? ' done' : '') + (drag === k ? ' dragging' : '') + (over === k && drag !== null && drag !== k && drag + 1 !== k ? ' drop-before' : '')}
            draggable={editing !== k}
            onDragStart={(e) => (setDrag(k), (e.dataTransfer.effectAllowed = 'move'), e.dataTransfer.setData('text/plain', String(k)))}
            onDragEnd={() => (setDrag(null), setOver(null))}
            onDragOver={(e) => {
              if (drag === null) return
              e.preventDefault()
              const r = e.currentTarget.getBoundingClientRect()
              setOver(e.clientY < r.top + r.height / 2 ? k : k + 1)
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (drag !== null && over !== null) move(drag, over)
              setDrag(null)
              setOver(null)
            }}
          >
            <span className="task-grip" aria-hidden>
              <I.grip size={13} />
            </span>
            <input type="checkbox" checked={t.done} onChange={(e) => update(k, { done: e.target.checked })} aria-label={(t.done ? 'Desmarcar: ' : 'Marcar como hecha: ') + t.text} />
            {editing === k ? (
              <input
                className="task-edit"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={saveEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.preventDefault(), saveEdit())
                  if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), setEditing(null))
                }}
                aria-label="Texto del elemento"
              />
            ) : (
              <button type="button" className="task-text" onClick={() => (setEditing(k), setDraft(t.text))} title="Pulsa para editar">
                {t.text}
              </button>
            )}
            <button type="button" className="icon-button tiny task-remove" aria-label={'Quitar del checklist: ' + t.text} title="Quitar" onClick={() => onChange(tasks.filter((_, i) => i !== k))}>
              <I.close size={12} />
            </button>
          </li>
        ))}
        {over === tasks.length && drag !== null && drag !== tasks.length - 1 && <li className="drop-line" />}
      </ul>
      <form
        className="task-add"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <I.plus size={14} />
        <input
          ref={input}
          autoFocus={adding && !tasks.length}
          value={text}
          placeholder="Añadir al checklist… (Enter para añadir; pega varias líneas para añadir varias)"
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            // Varias líneas pegadas (una lista): un elemento por línea.
            const t = e.clipboardData.getData('text')
            if (/\n./.test(t.trim())) (e.preventDefault(), add(t))
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') (e.stopPropagation(), setText(''), !tasks.length && onAdding(false))
          }}
          onBlur={() => !text && !tasks.length && onAdding(false)}
          aria-label="Nuevo elemento del checklist"
        />
        {text.trim() && (
          <button type="submit" className="btn btn-primary btn-sm">
            Añadir
          </button>
        )}
      </form>
    </section>
  )
}
