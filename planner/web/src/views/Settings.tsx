import { EstimationField } from '../estimation'
import { DEFAULT_ATTACHMENT_LIMIT_MB } from '../../../src/types'
import { FIELD_TYPES, hasOptions } from '../../../src/fields'
import { allProps, orderProps, PropOrderEditor } from '../proporder'
import { GitAccess } from '../gitauth'
import { RepoUse } from '../repos'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { at, NECO } from '../base'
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
  const [unit, setUnit] = useState(() => {
    const mb = P.config.attachmentLimitMB ?? DEFAULT_ATTACHMENT_LIMIT_MB
    return mb % 1048576 === 0 ? 1048576 : mb % 1024 === 0 ? 1024 : 1
  })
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
      const r = await fetch(at('/api/appearance/' + kind), { method: 'PUT', headers: NECO, body: blob })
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
              asset={(f) => at('/api/assets/' + encodeURIComponent(f))}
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
              <label>Límite por archivo adjunto
                <input type="number" step="any" min={1/unit} value={(draft.attachmentLimitMB ?? DEFAULT_ATTACHMENT_LIMIT_MB)/unit}
                  onChange={e => setDraft({...draft, attachmentLimitMB: e.target.value === '' ? undefined : Number(e.target.value)*unit})} />
              </label>
              <label>Unidad del límite<select value={unit} onChange={e => {
                const next = Number(e.target.value)
                setDraft({...draft, attachmentLimitMB: (draft.attachmentLimitMB ?? DEFAULT_ATTACHMENT_LIMIT_MB)/unit*next})
                setUnit(next)
              }}><option value={1}>MB</option><option value={1024}>GB</option><option value={1048576}>TB</option></select></label>
              <EstimationField value={draft.estimation} change={estimation => setDraft({...draft, estimation})} />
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
              <h3 className="settings-sub">Orden en el detalle de la issue</h3>
              <p className="muted small">
                El orden por defecto de todas las propiedades (también las fijas). Lo puedes cambiar aquí o arrastrando su nombre dentro de cualquier issue. Una plantilla puede tener
                su propio orden (Ajustes → Plantillas).
              </p>
              <PropOrderEditor config={draft} order={draft.propOrder} onChange={(propOrder) => setDraft({ ...draft, propOrder })} />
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
        <label className="block-label">
          Para qué sirve
          <input value={edit.description ?? ''} placeholder="(opcional) se ve al elegir la plantilla" onChange={(e) => setEdit({ ...edit, description: e.target.value || undefined })} />
        </label>
        <h4>Descripción</h4>
        <MarkdownEditor value={edit.body} onChange={(body) => setEdit({ ...edit, body })} minRows={10} />
        <h4>Checklist inicial</h4>
        <p className="muted small">Un elemento por línea. Las issues creadas con la plantilla empiezan con estas casillas.</p>
        <textarea
          className="tpl-tasks"
          value={(edit.tasks ?? []).map((t) => t.replace(/^\[[ xX]\]\s*/, '')).join('\n')}
          onChange={(e) => setEdit({ ...edit, tasks: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => '[ ] ' + x) })}
          placeholder={'Reproducirlo\nArreglarlo\nComprobarlo'}
        />
        <h4>Orden de las propiedades</h4>
        <label className="check-line">
          <input
            type="checkbox"
            checked={!!edit.propOrder?.length}
            onChange={(e) => setEdit({ ...edit, propOrder: e.target.checked ? orderProps(allProps(P.config), P.config.propOrder).map((r) => r.id) : undefined })}
          />{' '}
          Orden propio en las issues creadas con esta plantilla (si no, el del proyecto)
        </label>
        {!!edit.propOrder?.length && <PropOrderEditor config={P.config} order={edit.propOrder} onChange={(propOrder) => setEdit({ ...edit, propOrder })} />}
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
              {t.description && <small className="muted template-desc">{t.description}</small>}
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
      <TemplateGallery />
      {node}
    </>
  )
}

type GalleryItem = { slug: string; name: string; description?: string; installed: boolean }
/** Plantillas que trae Necodemicon y que este proyecto aún no tiene. */
function TemplateGallery() {
  const P = useProject()
  const [list, setList] = useState<GalleryItem[] | null>(null)
  useEffect(() => void api<GalleryItem[]>('templates/_gallery').then(setList), [P.templates])
  const missing = (list ?? []).filter((t) => !t.installed)
  if (!list || !missing.length) return null
  const add = (slugs?: string[]) => P.run(() => api('templates/_gallery', 'POST', { slugs }), slugs?.length === 1 ? 'Plantilla añadida.' : 'Plantillas añadidas.')
  return (
    <section className="gallery">
      <div className="row-between">
        <h3 className="settings-sub">Galería de plantillas</h3>
        {missing.length > 1 && (
          <button type="button" className="btn btn-sm" onClick={() => void add()}>
            Añadir las {missing.length}
          </button>
        )}
      </div>
      <p className="muted small">Plantillas listas para usar, con checklist y secciones. Se copian a templates/ y luego las puedes cambiar como quieras.</p>
      <div className="gallery-grid">
        {missing.map((t) => (
          <div key={t.slug} className="gallery-item">
            <strong>{t.name}</strong>
            <small className="muted">{t.description}</small>
            <button type="button" className="btn btn-sm" onClick={() => void add([t.slug])}>
              <I.plus size={13} /> Añadir
            </button>
          </div>
        ))}
      </div>
    </section>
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
              onChange={(e) => void P.run(() => api<Config>('config', 'PUT', { config: { ...P.config, git: { ...P.config.git, autoCommit: e.target.checked ? undefined : false } }, renames: {} }), 'Ajuste guardado.')}
            />
            <span>
              Guardar cada cambio como un commit
              <small className="muted block">
                Crear, mover, comentar, editar ajustes… cada acción hace su propio commit con formato Conventional Commits (<code>feat(APP-3): crear «…»</code>). Sync solo trae y envía. Si lo desactivas, Sync guardará
                todo junto en un commit.
              </small>
            </span>
          </label>
          <label className="commit-toggle">
            <input
              type="checkbox"
              checked={P.config.git?.autoPull !== false}
              onChange={(e) => void P.run(() => api<Config>('config', 'PUT', { config: { ...P.config, git: { ...P.config.git, autoPull: e.target.checked ? undefined : false } }, renames: {} }), 'Ajuste guardado.')}
            />
            <span>
              Recibir los cambios del equipo automáticamente
              <small className="muted block">
                Al abrir la app, al volver a la pestaña y cada 3 minutos mira si hay novedades en el remoto (un <code>git fetch</code>, muy ligero) y, solo si las hay, las trae
                con un pull. Nunca envía nada: eso sigue siendo Sync. Si algo choca con tus cambios locales, no toca nada y te avisa.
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
        const r = await fetch(at('/api/avatars/' + encodeURIComponent(id)), { method: 'PUT', headers: NECO, body: blob })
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
  os: string
  skills: Record<'agents-project' | 'claude-project' | 'agents-user' | 'claude-user', { dir: string; version: string | null }>
  skill: string
  claudeCode: string
  codex: string
  claudeCodeGlobal: string
  codexGlobal: string
  gemini: string
  geminiGlobal: string
  root: string
  json: unknown
  mcpFiles: Record<'cursor' | 'vscode' | 'gemini', { file: string; done: boolean }>
  agents: { block: string; elsewhere: string; files: AgentsFile[] }
}
type AgentId = 'claude-code' | 'codex' | 'cursor' | 'copilot' | 'gemini' | 'claude-app' | 'other'
const AGENTS: { id: AgentId; name: string; hint: string }[] = [
  { id: 'claude-code', name: 'Claude Code', hint: 'terminal o IDE' },
  { id: 'codex', name: 'Codex', hint: 'OpenAI' },
  { id: 'cursor', name: 'Cursor', hint: 'editor' },
  { id: 'copilot', name: 'GitHub Copilot', hint: 'VS Code, CLI' },
  { id: 'gemini', name: 'Gemini CLI', hint: 'Google' },
  { id: 'claude-app', name: 'Claude', hint: 'app de escritorio o web' },
  { id: 'other', name: 'Otra', hint: 'cualquier cliente MCP' },
]

/**
 * IA y agentes: eliges qué IA usas y te dice exactamente qué hacer con ella. La skill es una Agent Skill (estándar
 * abierto, SKILL.md): la misma para todas, solo cambia la carpeta donde la busca cada una.
 */
function AiSettings() {
  const { toast } = useToast()
  const [info, setInfo] = useState<AiInfo | null>(null)
  const [show, setShow] = useState<'skill' | 'block' | null>(null)
  const [anywhere, setAnywhere] = useState(false)
  const [agent, setAgentState] = useState<AgentId | null>(() => {
    try {
      return (localStorage.getItem('neco-ai-agent') as AgentId) || null
    } catch {
      return null
    }
  })
  const setAgent = (a: AgentId) => {
    setAgentState(a)
    try {
      localStorage.setItem('neco-ai-agent', a)
    } catch {}
  }
  const load = () => void api<AiInfo>('ai').then(setInfo)
  useEffect(load, [])
  const copy = (t: string) => void navigator.clipboard?.writeText(t).then(() => toast('Copiado.'))
  const post = async (url: string, body: unknown, ok: (r: { dir?: string; files?: string[]; file?: string }) => string) => {
    try {
      const r = await api<{ dir?: string; files?: string[]; file?: string }>(url, 'POST', body)
      toast(ok(r))
      load()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  if (!info) return <div className="spinner small" />
  const json = JSON.stringify(info.json, null, 2)
  const state = (v: string | null) => (v === null ? 'missing' : v === info.version ? 'ok' : 'old') as 'ok' | 'old' | 'missing'
  const Pill = ({ s, children }: { s: 'ok' | 'old' | 'missing'; children: React.ReactNode }) => (
    <span className={'ai-state ' + s}>
      {s === 'ok' ? <I.check size={13} /> : s === 'old' ? <I.alert size={13} /> : <span className="ai-state-dot" />}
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
  const jsonBlock = (label: string, text: string) => (
    <div className="ai-snippet block">
      <span className="ai-snippet-label">{label}</span>
      <pre>{text}</pre>
      <button type="button" className="btn btn-sm" onClick={() => copy(text)}>
        <I.copy size={13} /> Copiar
      </button>
    </div>
  )
  /** Fila «archivo del proyecto» con su estado y un botón para escribirlo (con su commit). */
  const fileRow = (o: { title: string; sub: string; s: 'ok' | 'old' | 'missing'; label: string; onClick: () => void }) => (
    <div className="ai-skill-row">
      <span>
        <strong>{o.title}</strong>
        <small className="muted"> {o.sub}</small>
      </span>
      <Pill s={o.s}>{o.s === 'ok' ? 'al día' : o.s === 'old' ? 'antigua' : 'no'}</Pill>
      <button type="button" className={'btn btn-sm' + (o.s !== 'ok' ? ' btn-primary' : '')} onClick={o.onClick}>
        {o.label}
      </button>
    </div>
  )
  const skillRow = (where: keyof AiInfo['skills'], title: string, sub: string) => {
    const s = state(info.skills[where].version)
    return fileRow({
      title,
      sub: info.skills[where].dir + '/necodemicon · ' + sub,
      s,
      label: s === 'missing' ? 'Instalar' : s === 'old' ? 'Actualizar' : 'Reinstalar',
      onClick: () => void post('ai/install', { where }, (r) => 'Skill guardada en ' + r.dir),
    })
  }
  const agentsRow = (name: 'AGENTS.md' | 'CLAUDE.md' | 'GEMINI.md') => {
    const f = info.agents.files.find((x) => x.file === name)!
    return fileRow({
      title: name,
      sub: f.exists ? (f.block ? (f.current ? 'con el bloque al día' : 'con un bloque antiguo') : 'existe, sin el bloque') : 'no existe: se crea',
      s: f.current ? 'ok' : f.block ? 'old' : 'missing',
      label: f.current ? 'Reescribir' : f.block ? 'Actualizar' : 'Añadir',
      onClick: () => void post('ai/agents', { files: [name] }, () => name + ' guardado (con su commit).'),
    })
  }
  const mcpRow = (client: keyof AiInfo['mcpFiles'], what: string) => {
    const f = info.mcpFiles[client]
    return fileRow({
      title: f.file,
      sub: what + (info.os === 'win32' ? ' · con «cmd /c neco» (Windows)' : ''),
      s: f.done ? 'ok' : 'missing',
      label: f.done ? 'Reescribir' : 'Añadir',
      onClick: () => void post('ai/mcp', { client }, (r) => r.file + ' guardado (con su commit).'),
    })
  }
  const zip = (
    <a className="btn btn-sm" href={at('/api/ai/skill.zip')} download>
      <I.download size={14} /> Descargar la skill (.zip)
    </a>
  )
  const anywhereToggle = (
    <label className="ai-anywhere">
      <input type="checkbox" checked={anywhere} onChange={(e) => setAnywhere(e.target.checked)} /> La IA trabaja en otro repositorio (el código no está en esta carpeta)
    </label>
  )
  // Pasos por IA: [MCP, skill, instrucciones]
  let steps: { mcp: React.ReactNode; skill: React.ReactNode; rules: React.ReactNode } | null = null
  const unzipTo = (dirs: React.ReactNode) => (
    <p className="muted small">
      A mano: descarga el .zip y descomprímelo en {dirs} (queda <code>…/necodemicon/SKILL.md</code>).
    </p>
  )
  switch (agent) {
    case 'claude-code':
      steps = {
        mcp: (
          <>
            {anywhereToggle}
            {snippet('Terminal', anywhere ? info.claudeCodeGlobal : info.claudeCode)}
            <p className="muted small">{anywhere ? 'Con --scope user sirve desde cualquier carpeta y siempre apunta a este proyecto.' : 'Abre Claude Code dentro de la carpeta del proyecto: el servidor encuentra el planner solo.'}</p>
          </>
        ),
        skill: (
          <>
            <div className="ai-skill-rows">
              {skillRow('claude-project', 'En este proyecto', 'va al repositorio con su commit')}
              {skillRow('claude-user', 'Solo en tu ordenador', 'para todos tus proyectos')}
            </div>
            {unzipTo(<code>.claude/skills/</code>)}
          </>
        ),
        rules: <div className="ai-skill-rows">{agentsRow('CLAUDE.md')}</div>,
      }
      break
    case 'codex':
      steps = {
        mcp: (
          <>
            {anywhereToggle}
            {snippet('Terminal', anywhere ? info.codexGlobal : info.codex)}
            <p className="muted small">La configuración de Codex es de tu usuario (~/.codex/config.toml): basta una vez.</p>
          </>
        ),
        skill: (
          <>
            <div className="ai-skill-rows">
              {skillRow('agents-project', 'En este proyecto', 'va al repositorio con su commit')}
              {skillRow('agents-user', 'Solo en tu ordenador', 'para todos tus proyectos')}
            </div>
            {unzipTo(<code>.agents/skills/</code>)}
            <p className="muted small">Reinicia Codex para que la vea; luego aparece en /skills.</p>
          </>
        ),
        rules: <div className="ai-skill-rows">{agentsRow('AGENTS.md')}</div>,
      }
      break
    case 'cursor':
      steps = {
        mcp: (
          <>
            <div className="ai-skill-rows">{mcpRow('cursor', 'servidor MCP para este proyecto')}</div>
            <p className="muted small">O en Cursor: Settings → MCP → Add new MCP server, con este JSON:</p>
            {jsonBlock('mcp.json', json)}
          </>
        ),
        skill: (
          <>
            <div className="ai-skill-rows">
              {skillRow('agents-project', 'En este proyecto', 'va al repositorio con su commit')}
              {skillRow('agents-user', 'Solo en tu ordenador', 'para todos tus proyectos')}
            </div>
            {unzipTo(
              <>
                <code>.agents/skills/</code> o <code>.cursor/skills/</code>
              </>,
            )}
          </>
        ),
        rules: <div className="ai-skill-rows">{agentsRow('AGENTS.md')}</div>,
      }
      break
    case 'copilot':
      steps = {
        mcp: (
          <>
            <div className="ai-skill-rows">{mcpRow('vscode', 'servidor MCP para VS Code (modo agente)')}</div>
            <p className="muted small">En Copilot CLI: /mcp add, con el comando «neco mcp».</p>
          </>
        ),
        skill: (
          <>
            <div className="ai-skill-rows">
              {skillRow('agents-project', 'En este proyecto', 'va al repositorio con su commit')}
              {skillRow('agents-user', 'Solo en tu ordenador', 'para todos tus proyectos')}
            </div>
            {unzipTo(
              <>
                <code>.agents/skills/</code> o <code>.github/skills/</code>
              </>,
            )}
          </>
        ),
        rules: <div className="ai-skill-rows">{agentsRow('AGENTS.md')}</div>,
      }
      break
    case 'gemini':
      steps = {
        mcp: (
          <>
            {anywhereToggle}
            {snippet('Terminal', anywhere ? info.geminiGlobal : info.gemini)}
            <div className="ai-skill-rows">{mcpRow('gemini', 'o en la configuración del proyecto')}</div>
          </>
        ),
        skill: (
          <>
            <div className="ai-skill-rows">
              {skillRow('agents-project', 'En este proyecto', 'va al repositorio con su commit')}
              {skillRow('agents-user', 'Solo en tu ordenador', 'para todos tus proyectos')}
            </div>
            {unzipTo(<code>.agents/skills/</code>)}
            <p className="muted small">Compruébalo con /skills en Gemini CLI (si tu versión lo pide, activa las skills en /settings).</p>
          </>
        ),
        rules: <div className="ai-skill-rows">{agentsRow('GEMINI.md')}</div>,
      }
      break
    case 'claude-app':
      steps = {
        mcp: (
          <>
            <p className="muted small">
              Solo en la app de escritorio (la web no puede arrancar programas de tu ordenador): añade esto a <code>claude_desktop_config.json</code> (Ajustes → Desarrollador
              → Editar configuración) y reinicia la app.
            </p>
            {jsonBlock('claude_desktop_config.json', json)}
          </>
        ),
        skill: (
          <>
            <div className="ai-actions">{zip}</div>
            <p className="muted small">En Claude, ve a Ajustes, busca el apartado de Skills y sube el .zip tal cual (sin descomprimir).</p>
          </>
        ),
        rules: <p className="muted small">No hace falta: la app no lee archivos del repositorio. La skill ya le explica cómo trabajar.</p>,
      }
      break
    case 'other':
      steps = {
        mcp: (
          <>
            <p className="muted small">Cualquier cliente con MCP por stdio: comando <code>neco</code>, argumentos <code>mcp --dir "{info.root}"</code>. En formato JSON:</p>
            {jsonBlock('mcpServers', json)}
          </>
        ),
        skill: (
          <>
            <div className="ai-skill-rows">{skillRow('agents-project', 'En este proyecto (estándar)', 'la carpeta común de Agent Skills')}</div>
            <div className="ai-actions">{zip}</div>
            <p className="muted small">
              Si tu IA no admite skills, pega el SKILL.md en sus instrucciones (o en sus «reglas»): <button type="button" className="link" onClick={() => copy(info.skill)}>copiar SKILL.md</button>.
            </p>
          </>
        ),
        rules: <div className="ai-skill-rows">{agentsRow('AGENTS.md')}</div>,
      }
      break
  }
  const name = AGENTS.find((a) => a.id === agent)?.name
  return (
    <div className="ai-settings">
      <p className="muted">
        Una IA puede buscar, crear y mover tickets contigo. Necesita tres cosas: <strong>acceso</strong> (el servidor MCP), <strong>saber cómo se trabaja</strong> (la skill) y{' '}
        <strong>saber que este proyecto usa el planner</strong> (sus instrucciones del repositorio). Cada IA las busca en un sitio distinto: elige la tuya. Lo que haga queda en el
        historial firmado como suyo, con el distintivo <span className="ai-badge">IA</span>.
      </p>

      <div className="ai-agents" role="radiogroup" aria-label="Qué IA usas">
        {AGENTS.map((a) => (
          <button key={a.id} type="button" role="radio" aria-checked={agent === a.id} className={'ai-agent' + (agent === a.id ? ' on' : '')} onClick={() => setAgent(a.id)}>
            <strong>{a.name}</strong>
            <small className="muted">{a.hint}</small>
          </button>
        ))}
      </div>

      {!steps ? (
        <section className="ai-card">
          <header>
            <h3>¿Qué IA usas?</h3>
          </header>
          <p className="muted small">Elige una arriba y verás los pasos exactos. Si usas varias, puedes configurarlas todas: no se pisan.</p>
          <div className="ai-actions">
            {zip}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShow(show === 'skill' ? null : 'skill')}>
              {show === 'skill' ? 'Ocultar' : 'Ver'} SKILL.md
            </button>
          </div>
          {show === 'skill' && <pre className="ai-skill">{info.skill}</pre>}
        </section>
      ) : (
        <>
          <section className="ai-card">
            <header>
              <h3>1 · Conecta {name} al planner (MCP)</h3>
              <span className="pill-soft ok">recomendado</span>
            </header>
            <p className="muted small">Herramientas para buscar (también en comentarios, campos y por persona), crear, actualizar, el checklist, vincular, comentar y mover. Se hace una vez.</p>
            {steps.mcp}
          </section>
          <section className="ai-card">
            <header>
              <h3>2 · Dale la skill</h3>
              <span className="pill-soft">v{info.version}</span>
            </header>
            <p className="muted small">
              Le explica cómo trabajar con el planner: flujo, herramientas, búsqueda, checklist frente a subtareas, campos y formato. Es una Agent Skill (el estándar abierto que usan
              casi todas): el mismo archivo para cualquier IA. Cambia con cada versión de Necodemicon: si sale «antigua», actualízala.
            </p>
            {steps.skill}
            {agent !== 'claude-app' && agent !== 'other' && <div className="ai-actions">{zip}</div>}
            <div className="ai-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShow(show === 'skill' ? null : 'skill')}>
                {show === 'skill' ? 'Ocultar' : 'Ver'} SKILL.md
              </button>
            </div>
            {show === 'skill' && <pre className="ai-skill">{info.skill}</pre>}
          </section>
          <section className="ai-card">
            <header>
              <h3>3 · Avísale de que hay planner</h3>
            </header>
            <p className="muted small">
              Las instrucciones que la IA lee al abrir el repositorio. Un bloque corto le dice que los tickets están aquí, que use el MCP y la skill y cómo nombrar los commits. Si
              el archivo ya existe, solo se añade (o se pone al día) el bloque marcado.
            </p>
            {steps.rules}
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
            <p className="muted small">Abre {name} y pídele algo como:</p>
            <ul className="ai-try">
              {['¿Qué tengo asignado en el sprint activo?', 'Busca si ya hay un ticket sobre el login en Safari', 'Crea un bug para el error de pago con un checklist de pasos para reproducirlo', 'Empieza el ticket más urgente que tenga asignado'].map((t) => (
                <li key={t}>
                  <button type="button" className="link" onClick={() => copy(t)} title="Copiar">
                    «{t}»
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <section className="ai-card">
        <header>
          <h3>Sin MCP: la terminal</h3>
        </header>
        <p className="muted small">
          Todo se puede hacer con <code>neco</code> (<code>neco help</code>; búsqueda con <code>neco find "texto"</code>). Para que lo que haga un agente quede firmado como suyo, que
          exporte <code>NECO_AGENT="Nombre"</code>. La skill también se instala desde la terminal: <code>neco skill --install</code> (o <code>--claude</code> para Claude Code).
        </p>
      </section>
    </div>
  )
}
