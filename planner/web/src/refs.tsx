// «Del proyecto»: enlaza el ticket con páginas, notas, apps, API, servicios, piezas, skills o diseños. Lo que hay lo dice
// Necodemicon (GET /api/refs); sin él, los enlaces se ven por su nombre pero no se pueden buscar.
import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { dashboardUrl } from './embed'
import { I } from './icons'
import { Modal } from './ui'

type Ref = { id: string; kind: string; title: string; detail?: string; view?: string; url?: string; missing?: boolean }
type Found = { items: Ref[]; kinds: Record<string, string> }

const ICON: Record<string, keyof typeof I> = { doc: 'file', note: 'edit', app: 'repo', api: 'link', service: 'inbox', piece: 'layers', skill: 'bolt', agent: 'user', site: 'pin', media: 'eye', url: 'external' }
const RefIcon = ({ kind }: { kind: string }) => {
  const Icon = (I as Record<string, (p: { size?: number }) => React.ReactNode>)[ICON[kind] ?? 'link'] ?? I.link
  return <Icon size={15} />
}
const plain = (id: string): Ref => ({ id, kind: id.split(':')[0], title: id.slice(id.indexOf(':') + 1) })
const hrefOf = (r: Ref) => r.url ?? (dashboardUrl && r.view && !r.missing ? `${dashboardUrl.replace(/\/$/, '')}/${r.view}` : undefined)

export function ProjectRefs({ refs, onChange, picking, onPicking }: { refs: string[]; onChange: (refs: string[]) => void; picking: boolean; onPicking: (v: boolean) => void }) {
  const [known, setKnown] = useState<Record<string, Ref>>({})
  const key = refs.join('\n')
  useEffect(() => {
    if (!refs.length) return
    let live = true
    api<Ref[]>('refs/resolve', 'POST', { ids: refs }).then(
      (l) => live && setKnown(Object.fromEntries(l.map((r) => [r.id, r]))),
      () => {},
    )
    return () => {
      live = false
    }
  }, [key])
  if (!refs.length && !picking) return null
  return (
    <section className="iv-section">
      <h3>
        Del proyecto
        <button type="button" className="icon-button tiny" title="Enlazar algo más" aria-label="Enlazar algo más" onClick={() => onPicking(true)}>
          <I.plus size={13} />
        </button>
      </h3>
      {refs.length > 0 && (
        <ul className="mini-list">
          {refs.map((id) => {
            const r = known[id] ?? plain(id)
            const href = hrefOf(r)
            const inner = (
              <>
                <span className="ref-icon">
                  <RefIcon kind={r.kind} />
                </span>
                <span className="mini-title">{r.title}</span>
                {r.detail && <span className={'ref-detail' + (r.missing ? ' missing' : '')}>{r.detail}</span>}
              </>
            )
            return (
              <li key={id} className="mini-row">
                {href ? (
                  <a className="mini-main" href={href} target="_blank" rel="noopener noreferrer" title={r.detail}>
                    {inner}
                  </a>
                ) : (
                  <span className="mini-main">{inner}</span>
                )}
                <button type="button" className="icon-button tiny" aria-label={'Quitar el enlace con ' + r.title} onClick={() => onChange(refs.filter((x) => x !== id))}>
                  <I.close size={12} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {picking && <RefPicker refs={refs} onChange={onChange} onClose={() => onPicking(false)} />}
    </section>
  )
}

function RefPicker({ refs, onChange, onClose }: { refs: string[]; onChange: (refs: string[]) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [error, setError] = useState('')
  const [chosen, setChosen] = useState(refs)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    let live = true
    const t = setTimeout(
      () => {
        api<Found>(`refs?${new URLSearchParams({ q, kind })}`).then(
          (f) => live && (setFound(f), setError('')),
          (e) => live && setError((e as Error).message),
        )
      },
      found ? 160 : 0,
    )
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q, kind])
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  const save = () => {
    if (chosen.join('\n') !== refs.join('\n')) onChange(chosen)
    onClose()
  }
  return (
    <Modal
      title="Enlazar con el proyecto"
      onClose={onClose}
      width={620}
      footer={
        <>
          <span className="muted small">{chosen.length ? `${chosen.length} enlazado${chosen.length === 1 ? '' : 's'}` : ''}</span>
          <span className="grow" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Guardar
          </button>
        </>
      }
    >
      <div className="ref-picker">
        <input ref={input} type="search" value={q} placeholder="Busca una página, una app, una API… o pega la dirección de un diseño" aria-label="Buscar en el proyecto" onChange={(e) => setQ(e.target.value)} />
        {found && (
          <div className="ref-kinds" role="radiogroup" aria-label="Tipo">
            {[['', 'Todo'], ...Object.entries(found.kinds).filter(([k]) => k !== 'url')].map(([k, name]) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>
                {name}
              </button>
            ))}
          </div>
        )}
        {error ? (
          <p className="muted">{error}</p>
        ) : (
          <ul className="ref-results">
            {found?.items.map((r) => (
              <li key={r.id}>
                <label>
                  <input type="checkbox" checked={chosen.includes(r.id)} onChange={() => toggle(r.id)} />
                  <span className="ref-icon">
                    <RefIcon kind={r.kind} />
                  </span>
                  <span className="ref-text">
                    <b>{r.title}</b>
                    <small>{r.detail}</small>
                  </span>
                  <small className="muted nowrap">{found.kinds[r.kind]}</small>
                </label>
              </li>
            ))}
            {found && !found.items.length && <li className="muted ref-none">{q ? 'Nada coincide. Las direcciones (https://…) se pueden pegar tal cual.' : 'Todavía no hay nada de este tipo.'}</li>}
          </ul>
        )}
      </div>
    </Modal>
  )
}
