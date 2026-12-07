import { useRef, useState } from 'react'
import type { Config } from '../../src/types'
import { beginDrag, indexAt } from './dnd'
import { I } from './icons'

/** Propiedades fijas del detalle de una issue, en su orden de serie (los campos personalizados van antes de «Informador»). */
export const BUILTIN_PROPS: { id: string; label: string }[] = [
  { id: 'assignee', label: 'Asignada' },
  { id: 'priority', label: 'Prioridad' },
  { id: 'type', label: 'Tipo' },
  { id: 'sprint', label: 'Sprint' },
  { id: 'parent', label: 'Épica / padre' },
  { id: 'labels', label: 'Etiquetas' },
  { id: 'repos', label: 'Repositorios' },
  { id: 'points', label: 'Puntos' },
  { id: 'start', label: 'Inicio' },
  { id: 'due', label: 'Vence' },
]

/** Todas las propiedades de un proyecto en su orden de serie. */
export function allProps(c: Pick<Config, 'fields'>) {
  return [...BUILTIN_PROPS, ...c.fields.map((f) => ({ id: 'field:' + f.id, label: f.name })), { id: 'reporter', label: 'Informador' }]
}

/** Orden final: el guardado y, lo que no esté en él (p. ej. un campo nuevo), detrás de lo que le precede por defecto. */
export function orderProps<T extends { id: string }>(rows: T[], order?: string[]) {
  if (!order?.length) return rows
  const byId = new Map(rows.map((r) => [r.id, r]))
  const out = order.filter((id) => byId.has(id)).map((id) => byId.get(id)!)
  rows.forEach((r, k) => {
    if (out.includes(r)) return
    const prev = rows
      .slice(0, k)
      .reverse()
      .find((x) => out.includes(x))
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, r)
  })
  return out
}

/** Lista para ordenar las propiedades arrastrando (Ajustes y plantillas). */
export function PropOrderEditor({ config, order, onChange }: { config: Pick<Config, 'fields'>; order?: string[]; onChange: (order: string[] | undefined) => void }) {
  const rows = orderProps(allProps(config), order)
  const [drag, setDrag] = useState<string | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const st = useRef({ drag, at, rows })
  st.current = { drag, at, rows }
  const box = useRef<HTMLOListElement>(null)
  const move = (id: string, to: number) => {
    const ids = st.current.rows.map((r) => r.id).filter((x) => x !== id)
    ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id)
    onChange(ids)
  }
  const start = (e: React.PointerEvent<HTMLElement>, id: string) =>
    beginDrag(
      e,
      id,
      {
        onStart: setDrag,
        onMove: (_x, y) => box.current && setAt(indexAt(box.current, '.po-row:not(.dragging)', y)),
        onDrop: () => {
          const { drag, at } = st.current
          setDrag(null)
          setAt(null)
          if (drag && at !== null) move(drag, at)
        },
        onCancel: () => (setDrag(null), setAt(null)),
      },
      { axis: 'y' },
    )
  const rest = rows.filter((r) => r.id !== drag)
  return (
    <div className="po">
      <ol className="po-list" ref={box}>
        {rows.map((r, k) => (
          <li
            key={r.id}
            className={'po-row' + (drag === r.id ? ' dragging' : '') + (drag && drag !== r.id && at === rest.findIndex((x) => x.id === r.id) ? ' drop-before' : '')}
            onPointerDown={(e) => start(e, r.id)}
          >
            <I.grip size={13} />
            <span className="grow">{r.label}</span>
            {r.id.startsWith('field:') && <span className="muted small">campo</span>}
            <button type="button" className="icon-button tiny" aria-label={'Subir ' + r.label} disabled={k === 0} onClick={() => move(r.id, k - 1)}>
              <I.chevronUp size={13} />
            </button>
            <button type="button" className="icon-button tiny" aria-label={'Bajar ' + r.label} disabled={k === rows.length - 1} onClick={() => move(r.id, k + 1)}>
              <I.chevronDown size={13} />
            </button>
          </li>
        ))}
        {drag && at === rest.length && <li className="drop-line" />}
      </ol>
      {order?.length ? (
        <button type="button" className="link small" onClick={() => onChange(undefined)}>
          Volver al orden de serie
        </button>
      ) : null}
    </div>
  )
}
