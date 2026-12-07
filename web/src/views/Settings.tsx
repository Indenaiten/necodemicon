import { FIELD_TYPES, hasOptions } from '../../../src/fields'
import { GitAccess } from '../gitauth'
import { RepoUse } from '../repos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { applyAppearance, modeKey, storedMode } from '../appearance'
import { useCounts } from '../data'
import { beginDrag, indexAt } from '../dnd'
import { AppearanceFields, fitImage, pickFile } from '../appearance-editor'
import { I, PriorityGlyph, priorityIcons, TypeGlyph, typeIconNames, typeIcons } from '../icons'
import { useProject, useRouter, useToast } from '../state'
import { Avatar, MarkdownEditor, PickerButton, useConfirm, useOptions } from '../ui'
import type { CalloutDef, Config, FieldType, GitStatus, Issue, Repo, Template } from '../../../src/types'
import { calloutsOf, DEFAULT_CALLOUTS } from '../callouts'
import { ReposPage, TeamPage, TemplatesPage, ViewsPage } from './Project'
import { nextSprintName } from './Backlog'

const TABS = [
  ['general', 'General'],
  ['appearance', 'Apariencia'],
  ['workflow', 'Flujo de trabajo'],
  ['types', 'Tipos de issue'],
  ['priorities', 'Prioridades'],
  ['labels', 'Etiquetas'],
  ['fields', 'Campos'],
  ['callouts', 'Avisos'],
  ['members', 'Equipo'],
  ['repos', 'Repositorios'],
  ['templates', 'Plantillas'],
  ['views', 'Vistas'],
  ['git', 'Git y GitHub'],
  ['ai', 'IA y agentes'],
] as const
const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)

/** Secciones que viven en su propia página (Equipo, Repositorios, Vistas): se editan ahí con este mismo editor. */
const EMBEDDED = ['repos', 'members', 'views'] as const

export function Settings({ tab, embedded, onCreate }: { tab: string; embedded?: boolean; onCreate?: (d: Partial<Issue> & { template?: string }) => void }) {
  const P = useProject()
  const { go } = useRouter()
  const { toast } = useToast()
  const current = TABS.some(([k]) => k === tab) || (embedded && (EMBEDDED as readonly string[]).includes(tab)) ? tab : 'general'
  const [draft, setDraft] = useState<Config>(P.config)
  const [renames, setRenames] = useState<Record<string, string>>({})
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(P.config), [draft, P.config])
  useEffect(() => {
    if (!dirty) setDraft(P.config)
  }, [P.config]) // eslint-disable-line react-hooks/exhaustive-deps
  // Vista previa en vivo de la apariencia mientras se edita; al salir, vuelve la guardada.
  useEffect(() => {
    if (current !== 'appearance') return
    applyAppearance(draft.appearance, null)
  }, [current, draft.appearance])
  useEffect(() => {
    if (current !== 'appearance') return
    return () => void applyAppearance(P.config.appearance, storedMode(P.root))
  }, [current, P.config.appearance, P.root])
  const uploadLook = async (kind: 'icon' | 'cover') => {
    const f = await pickFile()
    if (!f) return
    try {
      const blob = await fitImage(f, kind === 'icon' ? 256 : 1500, kind === 'icon' ? 256 : 500)
      const r = await fetch('/api/appearance/' + kind, { method: 'PUT', body: blob })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(data.error ?? 'No se pudo subir la imagen.')
      setDraft((d) => ({ ...d, appearance: { ...d.appearance, [kind]: (data as Config).appearance[kind] } }))
      await P.reload()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const save = async () => {
    const lookChanged = JSON.stringify(draft.appearance) !== JSON.stringify(P.config.appearance)
    if (lookChanged)
      try {
        localStorage.removeItem(modeKey(P.root))
        dispatchEvent(new Event('neco:mode-reset'))
      } catch {}
    const r = await P.run(() => api<Config>('config', 'PUT', { config: draft, renames: { statuses: renames } }), 'Ajustes guardados.')
    if (r) {
      setDraft(r)
      setRenames({})
    }
  }
  const byStatus = useCounts('', 'status', P.large)
  const byType = useCounts('', 'type', P.large)
  const byPriority = useCounts('', 'priority', P.large)
  const usedBy = (field: 'status' | 'type' | 'priority', id: string) =>
    P.large ? ({ status: byStatus, type: byType, priority: byPriority }[field][id]?.count ?? 0) : P.issues.filter((i) => i[field] === id).length
  // Equipo, Repositorios, Plantillas y Vistas muestran sus tarjetas y llevan su propio editor (con su barra de guardar).
  const ownPage = !embedded && (['members', 'repos', 'templates', 'views'] as string[]).includes(current)
  const listEditor = !ownPage && current !== 'templates' && current !== 'git' && current !== 'ai'
  const repoRows = () => (
            <>
              <p className="muted">
                Los proyectos de código que se gestionan desde este tablero. Una issue puede afectar a varios (campo «Repositorios»), y se filtra con{' '}
                <code>repo:api</code> o <code>repo:none</code>.
              </p>
              <Rows
                items={draft.repos ?? []}
                onChange={(repos) => setDraft({ ...draft, repos })}
                make={(): Repo => ({
                  id: 'repo-' + ((draft.repos ?? []).length + 1),
                  name: 'Nuevo repositorio',
                  color: ['#2f6fed', '#14a37f', '#d9822b', '#9b51e0', '#e0457b', '#0ea5b7'][(draft.repos ?? []).length % 6],
                })}
                render={(r, set) => {
                  const saved = P.config.repos?.some((x) => x.id === r.id)
                  return (
                    <>
                      <input type="color" value={r.color} onChange={(e) => set({ color: e.target.value })} aria-label="Color" />
                      <input
                        className="grow"
                        value={r.name}
                        onChange={(e) => set({ name: e.target.value, ...(saved ? {} : { id: slugify(e.target.value) || r.id }) })}
                        aria-label="Nombre"
                        placeholder="Nombre"
                      />
                      <input className="repo-url" value={r.url ?? ''} placeholder="https://github.com/org/repo" onChange={(e) => set({ url: e.target.value || undefined })} aria-label="URL del repositorio" />
                      <input className="repo-desc" value={r.description ?? ''} placeholder="Descripción (opcional)" onChange={(e) => set({ description: e.target.value || undefined })} aria-label="Descripción" />
                      {saved ? <RepoUse id={r.id} /> : <span className="muted small">nuevo · id {r.id}</span>}
                    </>
                  )
                }}
              />
            </>
          )
  const memberRows = () => (
            <>
              <p className="muted">
                Personas a las que se puede asignar trabajo. Tu usuario es <strong>{P.user}</strong> (de <code>git config user.name</code> o la variable{' '}
                <code>NECO_USER</code>). Pulsa en un avatar para ponerle foto.
              </p>
              <Rows
                items={draft.members}
                onChange={(members) => setDraft({ ...draft, members })}
                make={() => ({ id: 'persona-' + (draft.members.length + 1), name: 'Nueva persona', color: '#2f6fed' })}
                render={(m, set) => (
                  <>
                    <AvatarEdit
                      id={m.id}
                      saved={P.config.members.some((x) => x.id === m.id)}
                      onChange={(avatar) => set({ avatar })}
                    />
                    <input type="color" value={m.color ?? '#2f6fed'} onChange={(e) => set({ color: e.target.value })} aria-label="Color" />
                    <input
                      className="grow"
                      value={m.name}
                      onChange={(e) =>
                        set({ name: e.target.value, ...(P.config.members.some((x) => x.id === m.id) ? {} : { id: slugify(e.target.value) || m.id }) })
                      }
                      aria-label="Nombre"
                    />
                    <input
                      value={m.email ?? ''}
                      placeholder="email (opcional)"
                      onChange={(e) => set({ email: e.target.value || undefined })}
                      aria-label="Email"
                    />
                    <span className="muted small mono">{m.id}</span>
                  </>
                )}
              />
            </>
          )
  const viewRows = () => (
            <>
              <p className="muted">Filtros guardados que aparecen en el menú «Vistas» de tablero, backlog y lista.</p>
              <Rows
                items={draft.views}
                onChange={(views) => setDraft({ ...draft, views })}
                make={() => ({ id: 'vista-' + (draft.views.length + 1), name: 'Nueva vista', query: 'is:open' })}
                render={(v, set) => (
                  <>
                    <input value={v.name} onChange={(e) => set({ name: e.target.value })} aria-label="Nombre de la vista" />
                    <input className="grow mono" value={v.query} onChange={(e) => set({ query: e.target.value })} aria-label="Consulta" />
                    <button type="button" className="link small" onClick={() => go('/issues?q=' + encodeURIComponent(v.query))}>
                      Probar
                    </button>
                  </>
                )}
              />
            </>
          )
  const saveBar = listEditor && (
    <div className={'save-bar' + (dirty ? ' dirty' : '')}>
      <span className="muted small">{dirty ? 'Hay cambios sin guardar.' : 'Todo guardado.'}</span>
      <button type="button" className="btn btn-ghost" disabled={!dirty} onClick={() => (setDraft(P.config), setRenames({}))}>
        Descartar
      </button>
      <button type="button" className="btn btn-primary" disabled={!dirty} onClick={save}>
        Guardar cambios
      </button>
    </div>
  )
  if (embedded)
    return (
      <div className="settings-body embedded">
        {current === 'repos' && repoRows()}
        {current === 'members' && memberRows()}
        {current === 'views' && viewRows()}
        {saveBar}
      </div>
    )
  return (
    <div className="view settings-view">
      <div className="view-head">
        <div>
          <h1>Ajustes del proyecto</h1>
          <p className="view-sub">
            Se guardan en <code>necodemicon.yaml</code>. También puedes editar ese archivo a mano.
          </p>
        </div>
      </div>
      <div className="settings">
        <nav className="settings-nav" aria-label="Secciones de ajustes">
          {TABS.map(([k, n]) => (
            <button key={k} type="button" aria-current={current === k ? 'page' : undefined} onClick={() => go('/settings/' + k)}>
              {n}
            </button>
          ))}
        </nav>
        <div className="settings-body">
          {current === 'ai' && <AiSettings />}
          {current === 'appearance' && (
            <AppearanceFields
              full
              value={draft.appearance}
              onChange={(appearance) => setDraft({ ...draft, appearance })}
              name={draft.name}
              code={draft.key}
              asset={(f) => '/api/assets/' + encodeURIComponent(f)}
              onUpload={uploadLook}
            />
          )}
          {current === 'general' && (
            <div className="form-grid">
              <label>
                Nombre del proyecto
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </label>
              <label>
                Clave
                <input value={draft.key} maxLength={10} onChange={(e) => setDraft({ ...draft, key: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
                <small className="muted">Prefijo de las issues nuevas (p. ej. {draft.key || 'LUDO'}-12). Las existentes conservan su clave.</small>
              </label>
              <label className="span2">
                Descripción
                <textarea rows={3} value={draft.description ?? ''} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </label>
              <label className="span2">
                Puntos de estimación
                <input
                  value={draft.points.join(', ')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      points: e.target.value
                        .split(/[,\s]+/)
                        .filter(Boolean)
                        .map(Number)
                        .filter((n) => Number.isFinite(n)),
                    })
                  }
                />
                <small className="muted">Valores que se ofrecen al estimar (Fibonacci por defecto).</small>
              </label>
              <label>
                Código de los sprints
                <input
                  value={draft.sprintPrefix ?? ''}
                  placeholder="SPRINT"
                  maxLength={20}
                  onChange={(e) => setDraft({ ...draft, sprintPrefix: e.target.value.replace(/\s+/g, '') || undefined })}
                />
                <small className="muted">
                  Nombre de los sprints nuevos: {nextSprintName(draft, P.sprints)}, y así sucesivamente. Los existentes no cambian.
                </small>
              </label>
              <div className="span2 muted small">
                Carpeta: <code>{P.root}</code>
              </div>
            </div>
          )}

          {current === 'workflow' && (
            <>
              <p className="muted">Los estados son las columnas del tablero. La categoría decide si una issue cuenta como pendiente, en curso o terminada.</p>
              <Rows
                items={draft.statuses}
                onChange={(statuses) => setDraft({ ...draft, statuses })}
                make={() => ({ id: 'estado-' + (draft.statuses.length + 1), name: 'Nuevo estado', category: 'doing' as const, color: '#2f6fed' })}
                onRemove={(s) => {
                  const n = usedBy('status', s.id)
                  if (n) setRenames((r) => ({ ...r, [s.id]: draft.statuses.find((x) => x.id !== s.id)!.id }))
                }}
                render={(s, set) => (
                  <>
                    <input type="color" value={s.color ?? '#8590a2'} onChange={(e) => set({ color: e.target.value })} aria-label="Color" />
                    <input
                      className="grow"
                      value={s.name}
                      onChange={(e) =>
                        set({ name: e.target.value, ...(P.config.statuses.some((x) => x.id === s.id) ? {} : { id: slugify(e.target.value) || s.id }) })
                      }
                      aria-label="Nombre del estado"
                    />
                    <select value={s.category} onChange={(e) => set({ category: e.target.value as 'todo' })} aria-label="Categoría">
                      <option value="todo">Por hacer</option>
                      <option value="doing">En curso</option>
                      <option value="done">Hecho</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      className="narrow"
                      placeholder="WIP"
                      title="Límite WIP (vacío = sin límite)"
                      value={s.wip ?? ''}
                      onChange={(e) => set({ wip: e.target.value ? Number(e.target.value) : undefined })}
                      aria-label="Límite WIP"
                    />
                    <span className="muted small mono">{s.id}</span>
                    <span className="muted small">{usedBy('status', s.id)} issues</span>
                  </>
                )}
              />
              {Object.keys(renames).filter((k) => !draft.statuses.some((s) => s.id === k)).length > 0 && (
                <div className="notice">
                  <strong>Estados eliminados con issues:</strong>
                  {Object.entries(renames)
                    .filter(([k]) => !draft.statuses.some((s) => s.id === k))
                    .map(([k, v]) => (
                      <label key={k}>
                        {P.config.statuses.find((s) => s.id === k)?.name} ({usedBy('status', k)}) → mover a{' '}
                        <select value={v} onChange={(e) => setRenames({ ...renames, [k]: e.target.value })}>
                          {draft.statuses.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                </div>
              )}
            </>
          )}

          {current === 'types' && (
            <Rows
              items={draft.types}
              onChange={(types) => setDraft({ ...draft, types })}
              make={() => ({ id: 'tipo-' + (draft.types.length + 1), name: 'Nuevo tipo', icon: 'task', color: '#0e7490', kind: 'standard' as const })}
              canRemove={(t) => !usedBy('type', t.id)}
              render={(t, set) => (
                <>
                  <PickerButton
                    label="Icono"
                    className="field-button boxed"
                    options={typeIcons.map((i) => ({ value: i, label: typeIconNames[i] ?? i, icon: <TypeGlyph icon={i} color={t.color} /> }))}
                    value={t.icon}
                    onChange={(icon) => set({ icon })}
                  >
                    <TypeGlyph icon={t.icon} color={t.color} />
                  </PickerButton>
                  <input type="color" value={t.color} onChange={(e) => set({ color: e.target.value })} aria-label="Color" />
                  <input
                    className="grow"
                    value={t.name}
                    onChange={(e) =>
                      set({ name: e.target.value, ...(P.config.types.some((x) => x.id === t.id) ? {} : { id: slugify(e.target.value) || t.id }) })
                    }
                    aria-label="Nombre del tipo"
                  />
                  <select value={t.kind ?? 'standard'} onChange={(e) => set({ kind: e.target.value as 'standard' })} aria-label="Comportamiento">
                    <option value="standard">Estándar</option>
                    <option value="epic">Épica (agrupa issues)</option>
                    <option value="subtask">Subtarea (necesita padre)</option>
                  </select>
                  <span className="muted small">{usedBy('type', t.id)} issues</span>
                </>
              )}
            />
          )}

          {current === 'priorities' && (
            <Rows
              items={draft.priorities}
              onChange={(priorities) => setDraft({ ...draft, priorities })}
              make={() => ({ id: 'prioridad-' + (draft.priorities.length + 1), name: 'Nueva', icon: 'medium', color: '#d99a0b' })}
              canRemove={(p) => !usedBy('priority', p.id)}
              render={(p, set) => (
                <>
                  <PickerButton
                    label="Icono"
                    className="field-button boxed"
                    options={priorityIcons.map((i) => ({ value: i, label: i, icon: <PriorityGlyph icon={i} color={p.color} /> }))}
                    value={p.icon}
                    onChange={(icon) => set({ icon })}
                  >
                    <PriorityGlyph icon={p.icon} color={p.color} />
                  </PickerButton>
                  <input type="color" value={p.color} onChange={(e) => set({ color: e.target.value })} aria-label="Color" />
                  <input className="grow" value={p.name} onChange={(e) => set({ name: e.target.value })} aria-label="Nombre de la prioridad" />
                  <span className="muted small">{usedBy('priority', p.id)} issues</span>
                </>
              )}
            />
          )}

          {current === 'labels' && (
            <>
              <p className="muted">Las etiquetas se crean al usarlas; aquí puedes darles color.</p>
              <Rows
                items={draft.labels}
                onChange={(labels) => setDraft({ ...draft, labels })}
                make={() => ({ id: 'etiqueta-' + (draft.labels.length + 1), color: '#2f6fed' })}
                render={(l, set) => (
                  <>
                    <input type="color" value={l.color} onChange={(e) => set({ color: e.target.value })} aria-label="Color" />
                    <input className="grow" value={l.id} onChange={(e) => set({ id: slugify(e.target.value) || l.id })} aria-label="Etiqueta" />
                    {!P.large && <span className="muted small">{P.issues.filter((i) => i.labels.includes(l.id)).length} issues</span>}
                  </>
                )}
              />
              {(() => {
                const loose = [...new Set(P.issues.flatMap((i) => i.labels))].filter((l) => !draft.labels.some((x) => x.id === l))
                return loose.length ? (
                  <p className="muted small">
                    En uso sin color:{' '}
                    {loose.map((l) => (
                      <button
                        key={l}
                        type="button"
                        className="chip"
                        onClick={() => setDraft({ ...draft, labels: [...draft.labels, { id: l, color: '#5e7ba8' }] })}
                      >
                        + {l}
                      </button>
                    ))}
                  </p>
                ) : null
              })()}
            </>
          )}



          {current === 'callouts' && (
            <>
              <p className="muted">
                Bloques destacados que se insertan con «/» en el editor. En el .md son una cita que empieza por su emoji y su nombre (<code>&gt; 💡 **Consejo:** …</code>), así que se leen bien en
                cualquier sitio. Cada uno se reconoce por su emoji: no repitas emojis.
              </p>
              <Rows
                items={calloutsOf(draft)}
                onChange={(callouts) => setDraft({ ...draft, callouts: JSON.stringify(callouts) === JSON.stringify(DEFAULT_CALLOUTS) ? undefined : callouts })}
                make={(): CalloutDef => ({ id: 'aviso-' + (calloutsOf(draft).length + 1), emoji: '📌', label: 'Nuevo aviso', color: '#2f6fed' })}
                render={(c, set) => {
                  const saved = calloutsOf(P.config).some((x) => x.id === c.id)
                  return (
                    <>
                      <input className="emoji-input" value={c.emoji} maxLength={8} onChange={(e) => set({ emoji: e.target.value.trim() })} aria-label="Emoji" title="Emoji (pega uno o usa Win + .)" />
                      <input type="color" value={c.color} onChange={(e) => set({ color: e.target.value })} aria-label="Color" />
                      <input
                        className="grow"
                        value={c.label}
                        onChange={(e) => set({ label: e.target.value, ...(saved ? {} : { id: slugify(e.target.value) || c.id }) })}
                        aria-label="Nombre del aviso"
                      />
                      <span className="callout-sample markdown">
                        <blockquote className="callout" style={{ '--co': c.color } as React.CSSProperties}>
                          {c.emoji} <strong>{c.label || '…'}:</strong> texto
                        </blockquote>
                      </span>
                    </>
                  )
                }}
              />
              {draft.callouts && (
                <button type="button" className="link small" onClick={() => setDraft({ ...draft, callouts: undefined })}>
                  Volver a los avisos de serie
                </button>
              )}
            </>
          )}

          {current === 'fields' && (
            <>
              <p className="muted">
                Campos extra que aparecen en el detalle de cada issue. Su contenido se encuentra con la búsqueda libre y se filtra con <code>id:valor</code>{' '}
                (<code>entrega:&lt;2026-12-31</code>, <code>revisor:me</code>, <code>urgente:sí</code>, <code>cliente:none</code>). Tipos: texto, texto largo, número, lista, lista múltiple,
                persona, personas, fecha, fecha y hora, hora, sí/no, enlace, email y valoración.
              </p>
              <Rows
                items={draft.fields}
                onChange={(fields) => setDraft({ ...draft, fields })}
                make={() => ({ id: 'campo-' + (draft.fields.length + 1), name: 'Nuevo campo', type: 'text' as const })}
                render={(f, set) => (
                  <>
                    <input
                      className="grow"
                      value={f.name}
                      onChange={(e) =>
                        set({ name: e.target.value, ...(P.config.fields.some((x) => x.id === f.id) ? {} : { id: slugify(e.target.value) || f.id }) })
                      }
                      aria-label="Nombre del campo"
                    />
                    <select value={f.type} onChange={(e) => set({ type: e.target.value as FieldType })} aria-label="Tipo de campo" title={FIELD_TYPES.find((t) => t.id === f.type)?.hint}>
                      {FIELD_TYPES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    {hasOptions(f.type) && (
                      <input
                        className="grow"
                        placeholder="Opciones separadas por comas"
                        value={(f.options ?? []).join(', ')}
                        onChange={(e) =>
                          set({
                            options: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        aria-label="Opciones"
                      />
                    )}
                    <span className="muted small mono">{f.id}</span>
                  </>
                )}
              />
            </>
          )}


          {current === 'git' && <GitSettings />}
          {ownPage && current === 'members' && <TeamPage inSettings />}
          {ownPage && current === 'repos' && <ReposPage inSettings />}
          {ownPage && current === 'templates' && <TemplatesPage inSettings onCreate={(d) => onCreate?.(d)} />}
          {ownPage && current === 'views' && <ViewsPage inSettings />}

          {saveBar}
        </div>
      </div>
    </div>
  )
}

/** Editor de listas ordenables. */
function Rows<T extends { id: string }>({
  items,
  onChange,
  render,
  make,
  canRemove = () => true,
  onRemove,
}: {
  items: T[]
  onChange: (v: T[]) => void
  render: (item: T, set: (p: Partial<T>) => void) => React.ReactNode
  make: () => T
  canRemove?: (t: T) => boolean
  onRemove?: (t: T) => void
}) {
  const move = (i: number, d: number) => {
    const n = [...items]
    ;[n[i], n[i + d]] = [n[i + d], n[i]]
    onChange(n)
  }
  const [drag, setDrag] = useState<number | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const st = useRef({ drag, at, items })
  st.current = { drag, at, items }
  const box = useRef<HTMLDivElement>(null)
  const start = (e: React.PointerEvent<HTMLElement>, i: number) =>
    beginDrag(
      e,
      i,
      {
        onStart: setDrag,
        onMove: (_x, y) => box.current && setAt(indexAt(box.current, '.row-edit', y)),
        onDrop: () => {
          const { drag: from, at: to, items: list } = st.current
          if (from !== null && to !== null && to !== from && to !== from + 1) {
            const n = [...list]
            const [it] = n.splice(from, 1)
            n.splice(to > from ? to - 1 : to, 0, it)
            onChange(n)
          }
          setDrag(null)
          setAt(null)
        },
        onCancel: () => (setDrag(null), setAt(null)),
      },
      { axis: 'y', ghost: (e.currentTarget.closest('.row-edit') as HTMLElement) ?? undefined },
    )
  return (
    <div className="rows" ref={box}>
      {items.map((it, i) => (
        <div key={i} className={'row-edit' + (drag === i ? ' dragging' : '') + (at === i && drag !== null && drag !== i && drag !== i - 1 ? ' drop-before' : '') + (at === items.length && i === items.length - 1 && drag !== null && drag !== i ? ' drop-after' : '')}>
          <span className="row-grip" onPointerDown={(e) => start(e, i)} title="Arrastra para reordenar" aria-hidden>
            <I.grip size={14} />
          </span>
          <span className="row-order">
            <button type="button" className="icon-button tiny" disabled={!i} onClick={() => move(i, -1)} aria-label="Subir">
              <I.arrowUp size={12} />
            </button>
            <button type="button" className="icon-button tiny" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Bajar">
              <I.arrowDown size={12} />
            </button>
          </span>
          {render(it, (p) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x))))}
          <button
            type="button"
            className="icon-button tiny"
            disabled={!canRemove(it)}
            title={canRemove(it) ? 'Eliminar' : 'En uso: no se puede eliminar'}
            aria-label="Eliminar"
            onClick={() => {
              onRemove?.(it)
              onChange(items.filter((_, j) => j !== i))
            }}
          >
            <I.trash size={14} />
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-sm add-row" onClick={() => onChange([...items, make()])}>
        <I.plus size={14} /> Añadir
      </button>
    </div>
  )
}

export function Templates({ onUse }: { onUse?: (slug: string) => void } = {}) {
  const P = useProject()
  const opts = useOptions()
  const [edit, setEdit] = useState<(Template & { previous?: string }) | null>(null)
  const [confirm, node] = useConfirm()
  if (edit)
    return (
      <div className="template-edit">
        <div className="form-grid">
          <label>
            Nombre
            <input autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          </label>
          <label>
            Prefijo del título
            <input
              value={edit.title ?? ''}
              placeholder="(opcional) p. ej. «Investigar: »"
              onChange={(e) => setEdit({ ...edit, title: e.target.value || undefined })}
            />
          </label>
          <label>
            Tipo
            <select value={edit.type ?? ''} onChange={(e) => setEdit({ ...edit, type: e.target.value || undefined })}>
              <option value="">—</option>
              {opts.type.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Prioridad
            <select value={edit.priority ?? ''} onChange={(e) => setEdit({ ...edit, priority: e.target.value || undefined })}>
              <option value="">—</option>
              {opts.priority.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="span2">
            Etiquetas
            <input
              value={(edit.labels ?? []).join(', ')}
              onChange={(e) =>
                setEdit({
                  ...edit,
                  labels: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="separadas por comas"
            />
          </label>
        </div>
        <h4>Descripción</h4>
        <MarkdownEditor value={edit.body} onChange={(body) => setEdit({ ...edit, body })} minRows={10} />
        <div className="save-bar dirty">
          <span className="grow" />
          <button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              const ok = await P.run(
                () => (edit.previous ? api('templates/' + edit.previous, 'PUT', edit) : api('templates', 'POST', edit)),
                'Plantilla guardada.',
              )
              if (ok) setEdit(null)
            }}
          >
            Guardar plantilla
          </button>
        </div>
      </div>
    )
  return (
    <>
      <p className="muted">
        Las plantillas son archivos en <code>templates/</code> y se ofrecen al crear una issue.
      </p>
      {!P.templates.length && <p className="muted small">Todavía no hay plantillas.</p>}
      <div className="rows">
        {P.templates.map((t) => (
          <div key={t.slug} className="row-edit">
            <I.file size={16} />
            <span className="grow">
              <strong>{t.name}</strong> <span className="muted small mono">templates/{t.slug}.md</span>
            </span>
            {onUse && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => onUse(t.slug)}>
                <I.plus size={14} /> Crear issue
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={() => setEdit({ ...t, previous: t.slug })}>
              Editar
            </button>
            <button
              type="button"
              className="icon-button tiny"
              aria-label={'Eliminar ' + t.name}
              onClick={async () =>
                (await confirm(`¿Eliminar la plantilla «${t.name}»?`)) && P.run(() => api('templates/' + t.slug, 'DELETE'), 'Plantilla eliminada.')
              }
            >
              <I.trash size={14} />
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-sm add-row" onClick={() => setEdit({ slug: '', name: 'Nueva plantilla', body: '' })}>
          <I.plus size={14} /> Nueva plantilla
        </button>
      </div>
      {node}
    </>
  )
}

function GitSettings() {
  const P = useProject()
  const { toast } = useToast()
  const [s, setS] = useState<GitStatus | null>(P.git)
  const [remote, setRemote] = useState('')
  useEffect(() => {
    void api<GitStatus>('git').then((g) => (setS(g), setRemote(g.remote ?? '')))
  }, [P.version])
  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    const r = await P.run(() => api<{ output: string }>('git', 'POST', { action, ...extra }))
    if (r) toast(r.output || 'Hecho.')
    setS(await api<GitStatus>('git'))
  }
  if (!s) return <div className="spinner" />
  return (
    <div className="git-settings">
      {!s.repo ? (
        <>
          <p>Esta carpeta todavía no usa Git. Con Git tendrás historial de cada cambio y podrás compartir el proyecto en GitHub.</p>
          <button type="button" className="btn btn-primary" onClick={() => act('init')}>
            <I.git size={15} /> Inicializar repositorio
          </button>
        </>
      ) : (
        <>
          <dl className="props wide">
            <dt>Rama</dt>
            <dd className="mono">{s.branch}</dd>
            <dt>Remoto</dt>
            <dd className="mono">{s.remote ?? <span className="muted">sin configurar</span>}</dd>
            <dt>Sincronización</dt>
            <dd>{s.upstream ? `${s.ahead} por enviar · ${s.behind} por recibir` : 'Sin rama remota'}</dd>
            <dt>Cambios locales</dt>
            <dd>{s.changes.length ? `${s.changes.length} ${s.changes.length === 1 ? "archivo" : "archivos"} sin commit (editados fuera de la app)` : 'Todo guardado en commits'}</dd>
          </dl>
          <div className="form-grid">
            <label className="span2">
              URL del repositorio en GitHub (origin)
              <span className="row">
                <input className="grow mono" value={remote} placeholder="https://github.com/usuario/proyecto.git" onChange={(e) => setRemote(e.target.value)} />
                <button type="button" className="btn" onClick={() => act('remote', { remote })}>
                  Guardar
                </button>
              </span>
              <small className="muted">Crea el repositorio vacío en GitHub y pega aquí su URL. Si es privado, Necodemicon pedirá el acceso la primera vez.</small>
            </label>
          </div>
          <label className="commit-toggle">
            <input
              type="checkbox"
              checked={P.config.git?.autoCommit !== false}
              onChange={(e) => void P.run(() => api<Config>('config', 'PUT', { config: { ...P.config, git: e.target.checked ? undefined : { autoCommit: false } }, renames: {} }), 'Ajuste guardado.')}
            />
            <span>
              Guardar cada cambio como un commit
              <small className="muted block">
                Crear, mover, comentar, editar ajustes… cada acción hace su propio commit con formato Conventional Commits (<code>feat(APP-3): crear «…»</code>). Sync solo trae y envía. Si lo desactivas, Sync guardará
                todo junto en un commit.
              </small>
            </span>
          </label>
          <GitAccess remote={s.remote} />
        </>
      )}
    </div>
  )
}

/** Foto de perfil: se recorta en cuadrado y se reduce a 256 px antes de subirla, para no engordar el repositorio. */
function AvatarEdit({ id, saved, onChange }: { id: string; saved: boolean; onChange: (avatar?: string) => void }) {
  const P = useProject()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const has = !!P.config.members.find((m) => m.id === id)?.avatar
  const pick = () => {
    if (!saved) return toast('Guarda los cambios antes de poner la foto a esta persona.', 'error')
    const inp = document.createElement('input')
    inp.type = 'file'
    inp.accept = 'image/png,image/jpeg,image/webp,image/gif'
    inp.onchange = async () => {
      const f = inp.files?.[0]
      if (!f) return
      setBusy(true)
      try {
        const blob = await squareImage(f, 256)
        const r = await fetch('/api/avatars/' + encodeURIComponent(id), { method: 'PUT', body: blob })
        const data = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(data.error ?? 'No se pudo subir la imagen.')
        onChange(data.members?.find((m: { id: string; avatar?: string }) => m.id === id)?.avatar)
        await P.reload()
      } catch (e) {
        toast((e as Error).message, 'error')
      } finally {
        setBusy(false)
      }
    }
    inp.click()
  }
  const remove = async () => {
    setBusy(true)
    try {
      await api('avatars/' + encodeURIComponent(id), 'DELETE')
      onChange(undefined)
      await P.reload()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="avatar-edit">
      <button type="button" className="avatar-pick" onClick={pick} disabled={busy} title={has ? 'Cambiar foto' : 'Poner foto'} aria-label={has ? 'Cambiar foto' : 'Poner foto'}>
        <Avatar id={id} size={30} />
        <span className="avatar-pick-overlay">{busy ? '…' : <I.edit size={12} />}</span>
      </button>
      {has && (
        <button type="button" className="icon-button tiny" onClick={() => void remove()} disabled={busy} title="Quitar foto" aria-label="Quitar foto">
          <I.close size={12} />
        </button>
      )}
    </span>
  )
}

async function squareImage(file: File, size: number): Promise<Blob> {
  if (file.type === 'image/gif') return file
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('No se pudo leer la imagen.')
  })
  const side = Math.min(bmp.width, bmp.height)
  const out = Math.min(size, side)
  const c = document.createElement('canvas')
  c.width = c.height = out
  c.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out)
  const webp = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.86))
  return webp && webp.type === 'image/webp' ? webp : await new Promise<Blob>((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error('No se pudo convertir la imagen.'))), 'image/png'))
}

type AgentsFile = { file: string; exists: boolean; block: boolean; current: boolean }
type AiInfo = {
  version: string
  installed: { project: string | null; user: string | null }
  skill: string
  claudeCode: string
  codex: string
  claudeCodeGlobal: string
  codexGlobal: string
  root: string
  json: unknown
  agents: { block: string; elsewhere: string; files: AgentsFile[] }
}
/** IA y agentes: qué hace falta para que una IA trabaje bien con el planner, con su estado y cómo ponerlo al día. */
function AiSettings() {
  const { toast } = useToast()
  const [info, setInfo] = useState<AiInfo | null>(null)
  const [show, setShow] = useState<'skill' | 'block' | null>(null)
  const [where, setWhere] = useState<'here' | 'anywhere' | 'json'>('here')
  const load = () => void api<AiInfo>('ai').then(setInfo)
  useEffect(load, [])
  const copy = (t: string) => void navigator.clipboard?.writeText(t).then(() => toast('Copiado.'))
  const post = async (url: string, body: unknown, ok: (r: { dir?: string; files?: string[] }) => string) => {
    try {
      const r = await api<{ dir?: string; files?: string[] }>(url, 'POST', body)
      toast(ok(r))
      load()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  if (!info) return <div className="spinner small" />
  const json = JSON.stringify(info.json, null, 2)
  const skillState = (v: string | null) => (v === null ? 'missing' : v === info.version ? 'ok' : 'old')
  const sp = skillState(info.installed.project)
  const su = skillState(info.installed.user)
  const skillOk = sp === 'ok' || su === 'ok'
  const agentsOk = info.agents.files.some((f) => f.current)
  const agentsOld = info.agents.files.some((f) => f.block && !f.current)
  const Pill = ({ state, children }: { state: 'ok' | 'old' | 'missing'; children: React.ReactNode }) => (
    <span className={'ai-state ' + state}>
      {state === 'ok' ? <I.check size={13} /> : state === 'old' ? <I.alert size={13} /> : <span className="ai-state-dot" />}
      {children}
    </span>
  )
  const snippet = (label: string, cmd: string) => (
    <div key={label} className="ai-snippet">
      <span className="ai-snippet-label">{label}</span>
      <code className="grow">{cmd}</code>
      <button type="button" className="btn btn-sm" onClick={() => copy(cmd)}>
        <I.copy size={13} /> Copiar
      </button>
    </div>
  )
  return (
    <div className="ai-settings">
      <p className="muted">
        Una IA (Claude, Codex, Cursor…) puede buscar, crear y mover tickets contigo. Para que lo haga bien necesita tres cosas: <strong>acceso</strong> (el servidor MCP),{' '}
        <strong>saber cómo se trabaja</strong> (la skill) y <strong>saber que este proyecto usa el planner</strong> (AGENTS.md / CLAUDE.md). Todo lo que haga queda en el historial
        firmado como suyo y en tu nombre, con el distintivo <span className="ai-badge">IA</span>.
      </p>

      <div className="ai-status" aria-label="Estado">
        <Pill state="missing">MCP: se conecta en tu cliente de IA (paso 1)</Pill>
        <Pill state={sp === 'ok' || su === 'ok' ? 'ok' : sp === 'old' || su === 'old' ? 'old' : 'missing'}>
          Skill {sp === 'ok' ? 'en el proyecto' : su === 'ok' ? 'en tu equipo' : sp === 'old' || su === 'old' ? `desactualizada (v${info.installed.project ?? info.installed.user} → v${info.version})` : 'sin instalar'}
        </Pill>
        <Pill state={agentsOk ? 'ok' : agentsOld ? 'old' : 'missing'}>
          {agentsOk ? 'Instrucciones en ' + info.agents.files.filter((f) => f.current).map((f) => f.file).join(' y ') : agentsOld ? 'AGENTS.md / CLAUDE.md desactualizados' : 'Sin AGENTS.md / CLAUDE.md'}
        </Pill>
      </div>

      <section className="ai-card">
        <header>
          <h3>1 · Conecta el servidor MCP</h3>
          <span className="pill-soft ok">recomendado</span>
        </header>
        <p className="muted small">
          Da a la IA herramientas para buscar (también en comentarios y campos), crear, actualizar, el checklist, vincular, comentar, mover y sincronizar. Se hace una vez en tu
          cliente de IA; ejecuta el comando en una terminal.
        </p>
        <div className="segmented ai-where" role="tablist">
          {(
            [
              ['here', 'Desde la carpeta del proyecto'],
              ['anywhere', 'Desde cualquier repositorio'],
              ['json', 'Claude Desktop, Cursor y otros'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={where === id} className={where === id ? 'active' : ''} onClick={() => setWhere(id)}>
              {label}
            </button>
          ))}
        </div>
        {where === 'here' && (
          <>
            {snippet('Claude Code', info.claudeCode)}
            {snippet('Codex', info.codex)}
            <p className="muted small">Abre la IA dentro de la carpeta del proyecto: el servidor encuentra el planner solo.</p>
          </>
        )}
        {where === 'anywhere' && (
          <>
            {snippet('Claude Code', info.claudeCodeGlobal)}
            {snippet('Codex', info.codexGlobal)}
            <p className="muted small">
              Útil si el código está en otros repositorios: el MCP siempre apunta a este proyecto (<code>{info.root}</code>). Con varios proyectos, la IA puede cambiar con{' '}
              <code>list_projects</code> y <code>use_project</code>.
            </p>
          </>
        )}
        {where === 'json' && (
          <div className="ai-snippet block">
            <span className="ai-snippet-label">mcpServers (en el JSON de configuración del cliente)</span>
            <pre>{json}</pre>
            <button type="button" className="btn btn-sm" onClick={() => copy(json)}>
              <I.copy size={13} /> Copiar
            </button>
          </div>
        )}
      </section>

      <section className="ai-card">
        <header>
          <h3>2 · Instala la skill</h3>
          {skillOk ? <span className="pill-soft ok">v{info.version}</span> : sp === 'old' || su === 'old' ? <span className="pill-soft warn">hay una versión nueva</span> : null}
        </header>
        <p className="muted small">
          Explica a la IA cómo trabajar con el planner: flujo, herramientas, búsqueda, checklist frente a subtareas, campos personalizados, formato de las descripciones y la CLI.
          Cambia con cada versión de Necodemicon: si aparece como desactualizada, actualízala.
        </p>
        <div className="ai-skill-rows">
          <div className="ai-skill-row">
            <span>
              <strong>En este proyecto</strong>
              <small className="muted">
                {' '}
                .claude/skills/necodemicon · va al repositorio con su commit (todo el equipo la tiene)
              </small>
            </span>
            <Pill state={sp}>{sp === 'ok' ? 'al día' : sp === 'old' ? 'v' + info.installed.project : 'no'}</Pill>
            <button type="button" className={'btn btn-sm' + (sp !== 'ok' ? ' btn-primary' : '')} onClick={() => void post('ai/install', { scope: 'project' }, () => 'Skill guardada en el proyecto.')}>
              {sp === 'missing' ? 'Instalar' : sp === 'old' ? 'Actualizar' : 'Reinstalar'}
            </button>
          </div>
          <div className="ai-skill-row">
            <span>
              <strong>En tu equipo</strong>
              <small className="muted"> ~/.claude/skills · para todos tus proyectos, solo en tu ordenador</small>
            </span>
            <Pill state={su}>{su === 'ok' ? 'al día' : su === 'old' ? 'v' + info.installed.user : 'no'}</Pill>
            <button type="button" className="btn btn-sm" onClick={() => void post('ai/install', { scope: 'user' }, (r) => 'Skill instalada en ' + r.dir)}>
              {su === 'missing' ? 'Instalar' : su === 'old' ? 'Actualizar' : 'Reinstalar'}
            </button>
          </div>
        </div>
        <div className="ai-actions">
          <a className="btn btn-sm" href="/api/ai/skill.zip" download>
            <I.download size={14} /> Descargar .zip (Claude.ai, otros clientes)
          </a>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShow(show === 'skill' ? null : 'skill')}>
            {show === 'skill' ? 'Ocultar' : 'Ver'} SKILL.md
          </button>
        </div>
        {show === 'skill' && <pre className="ai-skill">{info.skill}</pre>}
      </section>

      <section className="ai-card">
        <header>
          <h3>3 · Avisa a la IA de que hay planner</h3>
          {agentsOk && <span className="pill-soft ok">hecho</span>}
        </header>
        <p className="muted small">
          AGENTS.md (Codex, Cursor, Copilot…) y CLAUDE.md (Claude Code) son las instrucciones que la IA lee al abrir el repositorio. Un bloque corto le dice que los tickets están aquí,
          que use el MCP y la skill, cómo mover los tickets y cómo nombrar los commits. Si ya tienes esos archivos, solo se añade (o se pone al día) el bloque marcado.
        </p>
        <div className="ai-skill-rows">
          {info.agents.files.map((f) => (
            <div key={f.file} className="ai-skill-row">
              <span>
                <strong>{f.file}</strong>
                <small className="muted"> {f.exists ? (f.block ? (f.current ? 'con el bloque al día' : 'con un bloque antiguo') : 'existe, sin el bloque') : 'no existe'}</small>
              </span>
              <Pill state={f.current ? 'ok' : f.block ? 'old' : 'missing'}>{f.current ? 'al día' : f.block ? 'antiguo' : 'no'}</Pill>
              <button
                type="button"
                className={'btn btn-sm' + (!f.current ? ' btn-primary' : '')}
                onClick={() => void post('ai/agents', { files: [f.file] }, () => f.file + ' guardado (con su commit).')}
              >
                {f.current ? 'Reescribir' : f.block ? 'Actualizar' : 'Añadir'}
              </button>
            </div>
          ))}
        </div>
        <div className="ai-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShow(show === 'block' ? null : 'block')}>
            {show === 'block' ? 'Ocultar' : 'Ver'} el bloque
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(info.agents.elsewhere)}>
            <I.copy size={13} /> Copiar para otro repositorio
          </button>
        </div>
        {show === 'block' && <pre className="ai-skill">{info.agents.block}</pre>}
      </section>

      <section className="ai-card">
        <header>
          <h3>4 · Pruébalo</h3>
        </header>
        <p className="muted small">Abre tu IA y pídele algo como:</p>
        <ul className="ai-try">
          {['¿Qué tengo asignado en el sprint activo?', 'Busca si ya hay un ticket sobre el login en Safari', 'Crea un bug para el error de pago y añádele un checklist con los pasos para reproducirlo', 'Empieza el ticket más urgente que tenga asignado'].map((t) => (
            <li key={t}>
              <button type="button" className="link" onClick={() => copy(t)} title="Copiar">
                «{t}»
              </button>
            </li>
          ))}
        </ul>
        <p className="muted small">Lo que haga aparecerá en Actividad con el distintivo IA y cada cambio será su propio commit.</p>
      </section>

      <section className="ai-card">
        <header>
          <h3>Sin MCP: la terminal</h3>
        </header>
        <p className="muted small">
          Todo se puede hacer con <code>neco</code> (<code>neco help</code>; búsqueda general con <code>neco find "texto"</code>). Para que lo que haga un agente quede firmado como
          suyo, que exporte <code>NECO_AGENT="Nombre"</code>.
        </p>
      </section>
    </div>
  )
}
