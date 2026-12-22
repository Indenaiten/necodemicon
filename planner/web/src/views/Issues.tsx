import { EstimateValue } from '../estimation'
import { RepoChip } from '../repos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { useCounts, useIssues, useWindowed } from '../data'
import { FilterBar, sortIssues, useFilter } from '../filters'
import { I } from '../icons'
import { fmtDate, relTime, today, useLocalStorage, useLookups, useParam, useProject } from '../state'
import { Avatar, Empty, LabelChip, MemberName, Picker, PickerButton, PriorityIcon, StatusPill, TypeIcon, useConfirm, useOptions } from '../ui'
import type { Issue } from '../../../src/types'

const COLUMNS = [
  ['type', 'Tipo'],
  ['id', 'Clave'],
  ['title', 'Resumen'],
  ['status', 'Estado'],
  ['assignee', 'Asignada'],
  ['priority', 'Prioridad'],
  ['sprint', 'Sprint'],
  ['parent', 'Épica / padre'],
  ['labels', 'Etiquetas'],
  ['repos', 'Repositorios'],
  ['points', 'Puntos'],
  ['due', 'Vence'],
  ['updated', 'Actualizada'],
  ['created', 'Creada'],
  ['reporter', 'Informador'],
] as const
type Col = (typeof COLUMNS)[number][0]

export function Issues() {
  const P = useProject()
  const { config, issues, sprints, byId, run } = P
  const L = useLookups()
  const opts = useOptions()
  const { q, setQ, test } = useFilter()
  const [selected, setSelected] = useParam('selected')
  const [cols, setCols] = useLocalStorage<Col[]>('neco-list-cols', [
    'type',
    'id',
    'title',
    'status',
    'assignee',
    'priority',
    'sprint',
    'points',
    'due',
    'updated',
  ])
  const [sort, setSort] = useLocalStorage<{ key: string; dir: 1 | -1 }>('neco-list-sort', { key: 'updated', dir: -1 })
  const [group, setGroup] = useLocalStorage<string>('neco-list-group', 'none')
  const [checked, setChecked] = useState<string[]>([])
  const [colsEl, setColsEl] = useState<HTMLElement | null>(null)
  const [bulk, setBulk] = useState<{ el: HTMLElement; field: 'status' | 'assignee' | 'priority' | 'sprint' | 'label' } | null>(null)
  const [confirm, confirmNode] = useConfirm()
  const ctx = useMemo(
    () => ({ priorityOrder: new Map(config.priorities.map((p, i) => [p.id, i])), statusOrder: new Map(config.statuses.map((s, i) => [s.id, i])) }),
    [config],
  )
  // Proyecto grande: el servidor filtra, ordena y pagina (agrupar = ordenar por ese campo).
  const serverSort = (k: string) => (['updated', 'created', 'priority', 'status', 'id', 'due', 'title', 'points', 'assignee'].includes(k) ? k : 'rank')
  const remote = useIssues(q, {
    sort: group !== 'none' && ['status', 'priority', 'assignee'].includes(group) ? group : serverSort(sort.key),
    order: sort.dir === 1 ? 'asc' : 'desc',
    pageSize: 300,
    enabled: P.large,
  })
  const groupCounts = useCounts(q, (['status', 'assignee', 'type', 'priority', 'sprint', 'parent'].includes(group) ? group : 'status') as 'status', P.large && group !== 'none')
  const list = useMemo(() => (P.large ? remote.items : sortIssues(issues.filter(test), sort.key, sort.dir, ctx)), [P.large, remote.items, issues, test, sort, ctx])
  const groups = useMemo(() => {
    if (group === 'none') return [{ key: '', title: '', list, total: list.length }]
    const m = new Map<string, Issue[]>()
    const k = (i: Issue) => String((i as Record<string, unknown>)[group] ?? '')
    for (const i of list) m.set(k(i), [...(m.get(k(i)) ?? []), i])
    const title = (v: string) =>
      group === 'status'
        ? L.status.get(v)?.name
        : group === 'type'
          ? L.type.get(v)?.name
          : group === 'priority'
            ? L.priority.get(v)?.name
            : group === 'assignee'
              ? v
                ? (L.member.get(v)?.name ?? v)
                : 'Sin asignar'
              : group === 'sprint'
                ? v
                  ? (sprints.find((s) => s.id === v)?.name ?? v)
                  : 'Backlog'
                : group === 'parent'
                  ? v
                    ? v + ' ' + (byId.get(v)?.title ?? '')
                    : 'Sin épica'
                  : v
    const order = (v: string) => (group === 'status' ? (ctx.statusOrder.get(v) ?? 99) : group === 'priority' ? (ctx.priorityOrder.get(v) ?? 99) : v ? 0 : 1)
    return [...m]
      .sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]))
      .map(([key, l]) => ({ key, title: title(key) ?? key, list: l, total: P.large ? (groupCounts[key]?.count ?? l.length) : l.length }))
  }, [group, list, L, sprints, byId, ctx, P.large, groupCounts])
  // Filas planas (cabeceras de grupo + issues) para pintar solo las visibles
  const rows = useMemo(
    () => groups.flatMap((g) => [...(group !== 'none' ? [{ kind: 'group' as const, g }] : []), ...g.list.map((i) => ({ kind: 'issue' as const, i }))]),
    [groups, group],
  )
  const bodyRef = useRef<HTMLTableSectionElement>(null)
  const win = useWindowed(rows.length, bodyRef)
  // Al acercarse al final, la siguiente página
  useEffect(() => {
    if (P.large && remote.hasMore && !remote.loading && win.end >= rows.length - 40) void remote.more()
  }, [P.large, remote, win.end, rows.length])
  const totalShown = P.large ? remote.total : list.length

  const allChecked = list.length > 0 && list.every((i) => checked.includes(i.id))
  const bulkApply = async (field: string, v: string) => {
    const ids = checked
    await run(async () => {
      for (const id of ids) {
        const cur = byId.get(id)!
        const p: Partial<Issue> = field === 'label' ? { labels: cur.labels.includes(v) ? cur.labels : [...cur.labels, v] } : { [field]: v || undefined }
        await api('issues/' + id, 'PATCH', p)
      }
    }, `${ids.length} issues actualizadas.`)
  }
  const exportCsv = () => {
    const esc = (s: unknown) => '"' + String(s ?? '').replace(/"/g, '""') + '"'
    const head = [
      'Clave',
      'Tipo',
      'Resumen',
      'Estado',
      'Asignada',
      'Prioridad',
      'Sprint',
      'Padre',
      'Etiquetas',
      'Repositorios',
      'Puntos',
      'Inicio',
      'Vence',
      'Creada',
      'Actualizada',
      'Resuelta',
    ]
    const rows = list.map((i) => [
      i.id,
      L.type.get(i.type)?.name,
      i.title,
      L.status.get(i.status)?.name,
      i.assignee ? (L.member.get(i.assignee)?.name ?? i.assignee) : '',
      L.priority.get(i.priority)?.name,
      sprints.find((s) => s.id === i.sprint)?.name ?? '',
      i.parent ?? '',
      i.labels.join(' '),
      (i.repos ?? []).map((r) => config.repos?.find((x) => x.id === r)?.name ?? r).join(' '),
      i.points ?? '',
      i.start ?? '',
      i.due ?? '',
      i.created,
      i.updated,
      i.resolved ?? '',
    ])
    const csv = '﻿' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `${config.key.toLowerCase()}-issues-${today()}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const cell = (i: Issue, c: Col) => {
    switch (c) {
      case 'type':
        return <TypeIcon id={i.type} />
      case 'id':
        return <span className={'issue-key' + (L.category(i.status) === 'done' ? ' done' : '')}>{i.id}{i.private && <span className="private-mark" title="Privada: solo la ves tú, en este ordenador"><I.lock size={12} /></span>}</span>
      case 'title':
        return <span className="cell-title">{i.title}</span>
      case 'status':
        return (
          <span onClick={(e) => e.stopPropagation()}>
            <PickerButton
              label={'Estado de ' + i.id}
              className="cell-button"
              options={opts.status}
              value={i.status}
              onChange={(v) => void P.patch(i.id, { status: v })}
            >
              <StatusPill id={i.status} />
            </PickerButton>
          </span>
        )
      case 'assignee':
        return (
          <span onClick={(e) => e.stopPropagation()}>
            <PickerButton
              label={'Asignada de ' + i.id}
              className="cell-button"
              options={opts.member}
              value={i.assignee ?? ''}
              onChange={(v) => void P.patch(i.id, { assignee: v || undefined })}
            >
              <Avatar id={i.assignee} size={22} />{' '}
              <span className="ellipsis">
                <MemberName id={i.assignee} />
              </span>
            </PickerButton>
          </span>
        )
      case 'reporter':
        return (
          <>
            <Avatar id={i.reporter} size={20} /> <MemberName id={i.reporter} />
          </>
        )
      case 'priority':
        return (
          <span onClick={(e) => e.stopPropagation()}>
            <PickerButton
              label={'Prioridad de ' + i.id}
              className="cell-button"
              options={opts.priority}
              value={i.priority}
              onChange={(v) => void P.patch(i.id, { priority: v })}
            >
              <PriorityIcon id={i.priority} /> {L.priority.get(i.priority)?.name}
            </PickerButton>
          </span>
        )
      case 'sprint':
        return sprints.find((s) => s.id === i.sprint)?.name ?? <span className="muted">—</span>
      case 'parent':
        return i.parent ? <span className="ellipsis">{byId.get(i.parent)?.title ?? i.parent}</span> : <span className="muted">—</span>
      case 'labels':
        return i.labels.map((l) => <LabelChip key={l} id={l} />)
      case 'repos':
        return (i.repos ?? []).map((r) => <RepoChip key={r} id={r} link={false} />)
      case 'points':
        return <EstimateValue points={i.points} sprint={i.sprint} />
      case 'due':
        return i.due ? (
          <span className={L.category(i.status) !== 'done' && i.due < today() ? 'overdue-text' : ''}>
            {fmtDate(i.due, { day: 'numeric', month: 'short', year: '2-digit' })}
          </span>
        ) : (
          <span className="muted">—</span>
        )
      case 'updated':
      case 'created':
        return <span title={i[c]}>{relTime(i[c])}</span>
    }
  }
  return (
    <div className="view list-view">
      <div className="view-head">
        <div>
          <h1>Issues</h1>
          <p className="view-sub" aria-live="polite">
            {P.large
              ? remote.loading
                ? 'Buscando…'
                : `${P.large ? remote.label : totalShown.toLocaleString('es')} issues${q ? ' coinciden' : ''}`
              : `${list.length} de ${issues.length} issues`}
          </p>
        </div>
        <div className="view-actions">
          <label className="select-inline">
            <span>Agrupar</span>
            <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Agrupar por">
              <option value="none">Sin agrupar</option>
              <option value="status">Estado</option>
              <option value="assignee">Persona</option>
              <option value="type">Tipo</option>
              <option value="priority">Prioridad</option>
              <option value="sprint">Sprint</option>
              <option value="parent">Épica</option>
            </select>
          </label>
          <button type="button" className="btn" onClick={(e) => setColsEl(e.currentTarget)}>
            <I.settings size={15} /> Columnas
          </button>
          <button type="button" className="btn" onClick={exportCsv}>
            <I.download size={15} /> CSV
          </button>
        </div>
      </div>
      <FilterBar q={q} setQ={setQ} count={totalShown} />
      {checked.length > 0 && (
        <div className="bulk-bar" role="toolbar" aria-label="Acciones en bloque">
          <strong>{checked.length} seleccionadas</strong>
          {(['status', 'assignee', 'priority', 'sprint', 'label'] as const).map((f) => (
            <button key={f} type="button" className="btn btn-sm" onClick={(e) => setBulk({ el: e.currentTarget, field: f })}>
              {{ status: 'Estado', assignee: 'Asignar', priority: 'Prioridad', sprint: 'Sprint', label: 'Etiqueta' }[f]}
              <I.chevronDown size={13} />
            </button>
          ))}
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={async () => {
              if (!(await confirm(`¿Eliminar ${checked.length} issues? Podrás recuperarlas con Git si las tenías guardadas.`))) return
              const ids = checked
              await run(async () => {
                for (const id of ids) await api('issues/' + id, 'DELETE')
              }, 'Issues eliminadas.')
              setChecked([])
            }}
          >
            <I.trash size={14} /> Eliminar
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChecked([])}>
            Deseleccionar
          </button>
        </div>
      )}
      {!list.length && !(P.large && remote.loading) ? (
        <Empty icon={<I.search size={28} />} title="Ninguna issue coincide">
          {q && (
            <button type="button" className="btn" onClick={() => setQ(null)}>
              Limpiar filtros
            </button>
          )}
        </Empty>
      ) : (
        <div className="table-wrap" role="region" aria-label="Tabla de issues" tabIndex={0}>
          <table className="issue-table">
            <thead>
              <tr>
                <th className="check-col">
                  <input
                    type="checkbox"
                    aria-label="Seleccionar todas"
                    checked={allChecked}
                    onChange={() => setChecked(allChecked ? [] : list.map((i) => i.id))}
                  />
                </th>
                {cols.map((c) => (
                  <th key={c} className={'col-' + c} aria-sort={sort.key === c ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                    <button type="button" onClick={() => setSort({ key: c, dir: sort.key === c ? (-sort.dir as 1 | -1) : 1 })}>
                      {COLUMNS.find((x) => x[0] === c)?.[1]}
                      {sort.key === c && (sort.dir === 1 ? <I.arrowUp size={12} /> : <I.arrowDown size={12} />)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody ref={bodyRef}>
              {win.padTop > 0 && (
                <tr aria-hidden style={{ height: win.padTop }}>
                  <td colSpan={cols.length + 1} />
                </tr>
              )}
              {rows.slice(win.start, win.end).map((r) =>
                r.kind === 'group' ? (
                  <tr key={'g:' + r.g.key} className="group-row">
                    <td colSpan={cols.length + 1}>
                      {r.g.title} <span className="count">{r.g.total}</span>
                    </td>
                  </tr>
                ) : (
                  <tr key={r.i.id} className={selected === r.i.id ? 'selected' : ''} onClick={() => setSelected(r.i.id, false)}>
                    <td className="check-col" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={'Seleccionar ' + r.i.id}
                        checked={checked.includes(r.i.id)}
                        onChange={() => setChecked(checked.includes(r.i.id) ? checked.filter((x) => x !== r.i.id) : [...checked, r.i.id])}
                      />
                    </td>
                    {cols.map((c) => (
                      <td key={c} className={'col-' + c}>
                        {cell(r.i, c)}
                      </td>
                    ))}
                  </tr>
                ),
              )}
              {win.padBottom > 0 && (
                <tr aria-hidden style={{ height: win.padBottom }}>
                  <td colSpan={cols.length + 1} />
                </tr>
              )}
            </tbody>
          </table>
          {P.large && remote.hasMore && <div className="list-more muted small">{remote.loading ? 'Cargando…' : `${list.length.toLocaleString('es')} de ${remote.label}`}</div>}
        </div>
      )}
      {colsEl && (
        <Picker
          anchor={colsEl}
          multi
          options={COLUMNS.map(([k, n]) => ({ value: k, label: n }))}
          value={cols}
          onChange={(v) =>
            setCols(cols.includes(v as Col) ? cols.filter((c) => c !== v) : (COLUMNS.map((c) => c[0]).filter((c) => c === v || cols.includes(c)) as Col[]))
          }
          onClose={() => setColsEl(null)}
        />
      )}
      {bulk && (
        <Picker
          anchor={bulk.el}
          options={
            bulk.field === 'label'
              ? [...new Set([...config.labels.map((l) => l.id), ...issues.flatMap((i) => i.labels)])].map((l) => ({ value: l, label: l }))
              : opts[bulk.field === 'assignee' ? 'member' : bulk.field]
          }
          value={undefined}
          onChange={(v) => void bulkApply(bulk.field, v)}
          onClose={() => setBulk(null)}
          create={bulk.field === 'label' ? (q) => void bulkApply('label', q.toLowerCase().replace(/\s+/g, '-')) : undefined}
        />
      )}
      {confirmNode}
    </div>
  )
}
