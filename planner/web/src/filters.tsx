import { useMemo, useState } from 'react'
import { I } from './icons'
import { hasTerm, matcher, parseQuery, toggleTerm } from './query'
import { inTeam, useParam, useProject } from './state'
import { Avatar, Kbd, Modal, Picker, Popover, useOptions, type Option } from './ui'
import { api } from './api'
import type { Issue } from '../../src/types'

/** Filtro compartido por tablero, backlog y lista: se guarda en la URL (?q=). */
export function useFilter() {
  const [q, setQ] = useParam('q')
  const { config, me, sprints, issues, large } = useProject()
  // En proyectos grandes filtra el servidor (cada vista le pasa la consulta): aquí todo pasa.
  const test = useMemo(() => (large ? () => true : matcher(q, { config, me, sprints, issues })), [q, config, me, sprints, issues, large])
  return { q, setQ, test }
}

export function FilterBar({ q, setQ, extra, count }: { q: string; setQ: (v: string | null) => void; extra?: React.ReactNode; count?: number }) {
  const { config, me, run } = useProject()
  const opts = useOptions()
  const [help, setHelp] = useState<HTMLElement | null>(null)
  const [pick, setPick] = useState<{ el: HTMLElement; key: string } | null>(null)
  const [views, setViews] = useState<HTMLElement | null>(null)
  const terms = parseQuery(q)
  const people = inTeam(config).slice(0, 8)
  const toggle = (key: string, value: string) => setQ(toggleTerm(q, key, value) || null)
  const options: Record<string, Option[]> = {
    type: opts.type,
    priority: opts.priority,
    label: config.labels.map((l) => ({ value: l.id, label: l.id, icon: <span className="dot" style={{ background: l.color }} /> })),
    repo: [
      ...(config.repos ?? []).map((r) => ({ value: r.id, label: r.name, icon: <span className="dot" style={{ background: r.color }} /> })),
      { value: 'none', label: 'Sin repositorio' },
    ],
    status: opts.status,
  }
  const names: Record<string, string> = { type: 'Tipo', priority: 'Prioridad', label: 'Etiqueta', repo: 'Repositorio', status: 'Estado' }
  const active = (key: string) => terms.filter((t) => t.key === key && !t.neg).length
  const [naming, setNaming] = useState<string | null>(null)
  const saveView = async (name: string) => {
    if (!name.trim()) return
    const id =
      name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'vista'
    await run(
      () => api('config', 'PUT', { config: { ...config, views: [...config.views.filter((v) => v.id !== id), { id, name: name.trim(), query: q }] } }),
      'Vista guardada.',
    )
  }
  return (
    <div className="filterbar">
      <div className="search-box">
        <I.search size={15} />
        <input
          type="search"
          value={q}
          placeholder="Buscar o filtrar (p. ej. type:bug assignee:me)"
          aria-label="Buscar o filtrar issues"
          onChange={(e) => setQ(e.target.value || null)}
          onKeyDown={(e) => e.key === 'Escape' && (setQ(null), (e.target as HTMLInputElement).blur())}
          data-filter-input
        />
        <button
          type="button"
          className="icon-button tiny"
          aria-label="Ayuda de búsqueda"
          title="Sintaxis de búsqueda"
          onClick={(e) => setHelp(e.currentTarget)}
        >
          ?
        </button>
      </div>
      <div className="avatar-filter" role="group" aria-label="Filtrar por persona">
        {people.map((m) => (
          <button
            key={m.id}
            type="button"
            className={'avatar-toggle' + (hasTerm(q, 'assignee', m.id) || (m.id === me && hasTerm(q, 'assignee', 'me')) ? ' on' : '')}
            title={m.name}
            aria-pressed={hasTerm(q, 'assignee', m.id)}
            onClick={() => toggle('assignee', m.id)}
          >
            <Avatar id={m.id} size={28} />
          </button>
        ))}
      </div>
      <button type="button" className={'chip' + (hasTerm(q, 'assignee', 'me') ? ' on' : '')} onClick={() => toggle('assignee', 'me')}>
        Solo mías
      </button>
      {(['type', 'priority', 'label', 'repo', 'status'] as const).map((k) =>
        (k === 'label' && !config.labels.length) || (k === 'repo' && !config.repos?.length) ? null : (
          <button key={k} type="button" className={'chip' + (active(k) ? ' on' : '')} onClick={(e) => setPick({ el: e.currentTarget, key: k })}>
            {names[k]}
            {active(k) ? ` · ${active(k)}` : ''}
            <I.chevronDown size={13} />
          </button>
        ),
      )}
      <button type="button" className={'chip' + (hasTerm(q, 'is', 'open') ? ' on' : '')} onClick={() => toggle('is', 'open')}>
        Abiertas
      </button>
      <button type="button" className="chip" onClick={(e) => setViews(e.currentTarget)}>
        <I.eye size={14} /> Vistas <I.chevronDown size={13} />
      </button>
      {q && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQ(null)}>
          Limpiar{count !== undefined ? ` (${count})` : ''}
        </button>
      )}
      <div className="filterbar-extra">{extra}</div>
      {pick && (
        <Picker
          anchor={pick.el}
          multi
          options={options[pick.key]}
          value={terms.filter((t) => t.key === pick.key && !t.neg).flatMap((t) => t.value.split(','))}
          onChange={(v) => toggle(pick.key, v)}
          onClose={() => setPick(null)}
        />
      )}
      {views && (
        <Popover anchor={views} onClose={() => setViews(null)} width={280}>
          <div className="menu">
            {config.views.map((v) => (
              <button key={v.id} type="button" className={'picker-item' + (q === v.query ? ' active' : '')} onClick={() => (setQ(v.query), setViews(null))}>
                <I.eye size={14} />
                <span className="picker-label">{v.name}</span>
                <span className="picker-hint mono">{v.query}</span>
              </button>
            ))}
            {!config.views.length && <div className="picker-empty">Sin vistas guardadas</div>}
            <hr />
            <button type="button" className="picker-item" disabled={!q} onClick={() => (setViews(null), setNaming(''))}>
              <I.plus size={14} /> Guardar el filtro actual como vista
            </button>
          </div>
        </Popover>
      )}
      {naming !== null && (
        <Modal
          title="Guardar vista"
          width={440}
          onClose={() => setNaming(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setNaming(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-primary" disabled={!naming.trim()} onClick={() => (void saveView(naming), setNaming(null))}>
                Guardar
              </button>
            </>
          }
        >
          <label className="form-label">
            Nombre
            <input
              autoFocus
              value={naming}
              onChange={(e) => setNaming(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && naming.trim() && (void saveView(naming), setNaming(null))}
            />
          </label>
          <p className="muted small mono">{q}</p>
        </Modal>
      )}
      {help && (
        <Popover anchor={help} onClose={() => setHelp(null)} width={420}>
          <div className="query-help">
            <h4>Búsqueda avanzada</h4>
            <p>
              Combina texto libre con filtros. Antepón <code>-</code> para negar.
            </p>
            <table>
              <tbody>
                {[
                  ['assignee:me', 'asignadas a mí (también none, o el id de la persona)'],
                  ['status:progress,review', 'uno o varios estados (id o nombre)'],
                  ['type:bug priority:high', 'tipo y prioridad'],
                  ['label:ux -label:mobile', 'con etiqueta ux y sin mobile'],
                  ['sprint:active', 'sprint activo (o S-3, none)'],
                  ['epic:LUDO-2', 'hijas de una épica o padre'],
                  ['is:open is:overdue is:blocked', 'abiertas, vencidas, bloqueadas'],
                  ['is:private', 'privadas: solo las ves tú, en este ordenador'],
                  ['due:<+7d updated:>-3d', 'fechas absolutas o relativas'],
                  ['points:>=5', 'estimación'],
                ].map(([a, b]) => (
                  <tr key={a}>
                    <td>
                      <button type="button" className="link mono" onClick={() => (setQ((q ? q + ' ' : '') + a), setHelp(null))}>
                        {a}
                      </button>
                    </td>
                    <td>{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted small">
              Atajo: <Kbd>/</Kbd> para enfocar la búsqueda.
            </p>
          </div>
        </Popover>
      )}
    </div>
  )
}

export const sortIssues = (list: Issue[], key: string, dir: 1 | -1, ctx: { priorityOrder: Map<string, number>; statusOrder: Map<string, number> }) => {
  const val = (i: Issue): string | number => {
    switch (key) {
      case 'priority':
        return ctx.priorityOrder.get(i.priority) ?? 99
      case 'status':
        return ctx.statusOrder.get(i.status) ?? 99
      case 'points':
        return i.points ?? -1
      case 'id':
        return Number(i.id.split('-')[1])
      case 'rank':
        return i.rank
      default:
        return String((i as Record<string, unknown>)[key] ?? '')
    }
  }
  return [...list].sort((a, b) => {
    const x = val(a),
      y = val(b)
    return (x < y ? -1 : x > y ? 1 : 0) * dir || a.rank - b.rank
  })
}
