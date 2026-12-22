import { Participation } from './questions'
import { boardKey, boardRepos } from '../../src/boards'
import { useEstimates } from './estimation'
import { RepoChip } from './repos'
import { orderProps } from './proporder'
import { emptyValue, FIELD_TYPES, fieldTypeLabel, hasOptions } from '../../src/fields'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, attachmentUrl, upload } from './api'
import { at } from './base'
import { rankBetween } from './card'
import { useIssueOptions } from './data'
import { beginDrag, indexAt } from './dnd'
import { CommitList } from './gitlog'
import { fileMarkdown } from './views/Files'
import { I } from './icons'
import { fmtDate, fmtDateTime, relTime, today, useLookups, useProject, useRouter, useToast } from './state'
import {
  AgentBadge,
  Avatar,
  Empty,
  LabelChip,
  Markdown,
  MarkdownEditor,
  Menu,
  MemberName,
  Modal,
  PickerButton,
  PriorityIcon,
  Progress,
  StatusPill,
  TypeIcon,
  toggleTask,
  useConfirm,
  useOptions,
  type Option,
} from './ui'
import type { Attachment, Comment, FieldDef, FieldType, HistoryEntry, Issue, IssueDetail, LinkType, Task } from '../../src/types'
import { LINK_TYPES, linkLabel } from '../../src/links'
import { ProjectRefs } from './refs'
import { TaskList, TaskProgress } from './tasks'
import { AiWorkButton } from './aiwork'

const fieldNames: Record<string, string> = {
  title: 'el título',
  type: 'el tipo',
  status: 'el estado',
  priority: 'la prioridad',
  assignee: 'la persona asignada',
  reporter: 'el informador',
  labels: 'las etiquetas',
  repos: 'los repositorios',
  sprint: 'el sprint',
  parent: 'la issue padre',
  points: 'los puntos',
  start: 'la fecha de inicio',
  due: 'la fecha de vencimiento',
  links: 'los vínculos',
  refs: 'los enlaces al proyecto',
  body: 'la descripción',
  fields: 'los campos personalizados',
  tasks: 'el checklist',
}
const sizeOf = (n: number) =>
  n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(1) + ' GB'

export function IssueView({ id, mode, onClose }: { id: string; mode: 'panel' | 'page'; onClose?: () => void }) {
  const P = useProject()
  const { config, patch, run, byId, sprints } = P
  const { toast } = useToast()
  const { go } = useRouter()
  const L = useLookups()
  const opts = useOptions()
  // Las issues creadas con una plantilla que tiene orden propio de propiedades usan ese orden (y al arrastrar se cambia el de la plantilla).
  // Al bajar y dejar de ver el título, se muestra en la cabecera junto a la clave.
  const scrollRef = useRef<HTMLDivElement>(null)
  const [titleHidden, setTitleHidden] = useState(false)
  const onScroll = useCallback(() => {
    const box = scrollRef.current
    const t = box?.querySelector<HTMLElement>('.iv-title')
    if (box && t) setTitleHidden(t.getBoundingClientRect().bottom < box.getBoundingClientRect().top + 4)
  }, [])
  useEffect(() => {
    setTitleHidden(false)
    scrollRef.current?.scrollTo({ top: 0 })
  }, [id])
  const [detail, setDetail] = useState<IssueDetail | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'comments' | 'history' | 'all' | 'commits'>('all')
  const [confirm, confirmNode] = useConfirm()
  const [uploads, setUploads] = useState<{ name: string; p: number }[]>([])
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [linking, setLinking] = useState(false)
  const [pickingRefs, setPickingRefs] = useState(false)
  const [childTitle, setChildTitle] = useState<string | null>(null)
  const [addingTask, setAddingTask] = useState(false)
  // Adjuntos plegados siempre al abrir una issue; se despliegan al pulsar o al adjuntar algo.
  const [attOpen, setAttOpen] = useState(false)
  // Una lectura que se pidió antes del último cambio (o de pasar a otra issue) no se enseña: desharía en pantalla lo que se
  // acaba de hacer, y el siguiente cambio lo guardaría así. Al terminar cada cambio se vuelve a leer.
  const now = useRef({ id, turn: 0, busy: 0 })
  now.current.id = id
  const load = useCallback(async () => {
    const asked = now.current.turn
    const old = () => now.current.id !== id || now.current.busy > 0 || now.current.turn !== asked
    try {
      const d = await api<IssueDetail>('issues/' + encodeURIComponent(id))
      if (old()) return
      setDetail(d)
      setError('')
    } catch (e) {
      if (!old()) setError((e as Error).message)
    }
  }, [id])
  // Recarga cuando cambian los datos del proyecto (otra pestaña, editor externo, git pull)
  useEffect(() => {
    void load()
  }, [load, P.version])

  const issue = detail?.issue ?? byId.get(id)
  const availableRepos = boardRepos(config, boardKey(config, id))
  const estimates = useEstimates(issue?.sprint)
  const tplOrder = useMemo(() => {
    const t = issue?.template ? P.templates.find((x) => x.slug === issue.template) : undefined
    return t?.propOrder?.length ? t : undefined
  }, [issue?.template, P.templates])
  const set = async (p: Partial<Issue>) => {
    if (!issue) return
    setDetail((d) => (d ? { ...d, issue: { ...d.issue, ...p } } : d))
    now.current.busy++
    now.current.turn++
    try {
      await patch(issue.id, p)
    } finally {
      now.current.busy--
      now.current.turn++
    }
    await load()
  }
  const uploadFiles = async (files: File[]) => {
    if (!issue) return []
    const names: string[] = []
    for (const f of files) {
      const name =
        f.name && f.name !== 'image.png'
          ? f.name
          : 'captura-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.' + (f.type.split('/')[1] || 'png')
      setUploads((u) => [...u, { name, p: 0 }])
      try {
        const r = await upload(issue.id, f, name, (p) => setUploads((u) => u.map((x) => (x.name === name ? { ...x, p } : x))))
        names.push(r.name)
      } catch (e) {
        toast((e as Error).message, 'error')
      } finally {
        setUploads((u) => u.filter((x) => x.name !== name))
      }
    }
    await load()
    void P.reload()
    return names
  }
  const mdFor = (names: string[]) =>
    names.map((n) =>
      fileMarkdown({
        issue: issue!.id,
        name: n,
        kind: /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(n) ? 'image' : /\.(mp4|webm|mov|m4v|ogv)$/i.test(n) ? 'video' : /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba)$/i.test(n) ? 'audio' : 'file',
      }),
    )

  if (error)
    return (
      <div className={'issue-view ' + mode}>
        <Empty icon={<I.search size={28} />} title="No se encuentra la issue">
          <p>{error}</p>
          {onClose && (
            <button type="button" className="btn" onClick={onClose}>
              Cerrar
            </button>
          )}
        </Empty>
      </div>
    )
  if (!issue)
    return (
      <div className={'issue-view ' + mode}>
        <div className="spinner" />
      </div>
    )
  const parent = issue.parent ? byId.get(issue.parent) : undefined
  const done = L.category(issue.status) === 'done'
  const childType = L.isEpic(issue) ? config.types.find((t) => !t.kind || t.kind === 'standard') : config.types.find((t) => t.kind === 'subtask')
  const images = (detail?.attachments ?? []).filter((a) => a.kind === 'image')

  return (
    <div className={'issue-view ' + mode}>
      <header className="iv-head">
        <nav className="crumbs" aria-label="Ruta">
          {parent && (
            <>
              <button type="button" className="crumb" onClick={() => go('/issue/' + parent.id)}>
                <TypeIcon id={parent.type} size={14} /> {parent.id}
              </button>
              <I.chevronRight size={12} />
            </>
          )}
          <PickerButton label="Cambiar tipo" className="crumb" options={opts.type} value={issue.type} onChange={(v) => set({ type: v })}>
            <TypeIcon id={issue.type} size={14} />
          </PickerButton>
          <button
            type="button"
            className="crumb"
            title="Copiar clave"
            onClick={() => {
              void navigator.clipboard?.writeText(issue.id)
              toast(issue.id + ' copiado.')
            }}
          >
            <span className={done ? 'strike' : ''}>{issue.id}</span>
          </button>
          {issue.private && <span className="pill-soft private-pill" title="Se guarda solo en este ordenador: ni se versiona, ni la ven el equipo ni los agentes"><I.lock size={12} /> Privada</span>}
          <button
            type="button"
            className={'iv-head-title' + (titleHidden ? ' show' : '')}
            title={issue.title}
            tabIndex={titleHidden ? 0 : -1}
            aria-hidden={!titleHidden}
            onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            {issue.title}
          </button>
        </nav>
        <div className="iv-actions">
          {!issue.private && <AiWorkButton issue={issue.id} />}
          <button
            type="button"
            className="icon-button"
            title="Copiar enlace"
            aria-label="Copiar enlace"
            onClick={() => {
              void navigator.clipboard?.writeText(location.origin + at('/issue/' + issue.id))
              toast('Enlace copiado.')
            }}
          >
            <I.link />
          </button>
          {mode === 'panel' && (
            <button
              type="button"
              className="icon-button"
              title="Abrir a pantalla completa"
              aria-label="Abrir a pantalla completa"
              onClick={() => go('/issue/' + issue.id)}
            >
              <I.external />
            </button>
          )}
          <Menu
            items={[
              {
                label: 'Duplicar',
                icon: <I.copy size={15} />,
                run: async () => {
                  const c = await P.create({ ...issue, private: issue.private, board: boardKey(config,issue.id), title: issue.title + ' (copia)', status: config.statuses[0].id, links: [] })
                  if (c) go('/issue/' + c.id)
                },
              },
              {
                label: 'Copiar ruta del archivo',
                icon: <I.file size={15} />,
                run: () => {
                  void navigator.clipboard?.writeText(P.root + '/' + issue.file)
                  toast('Ruta copiada: ' + issue.file)
                },
              },
              ...(issue.private
                ? [
                    {
                      label: 'Compartir con el equipo',
                      icon: <I.lock size={15} />,
                      run: async () => {
                        if (!(await confirm(`${issue.id} pasará a ser un ticket normal, con otro número: lo verán el equipo y los agentes, y se versionará con sus comentarios y adjuntos. No se puede deshacer.`))) return
                        const shared = await run(() => api<Issue>('issues/' + issue.id + '/publish', 'POST'))
                        if (shared) {
                          toast(`Compartida como ${shared.id}.`)
                          go('/issue/' + shared.id)
                        }
                      },
                    },
                  ]
                : []),
              {
                label: 'Eliminar issue',
                icon: <I.trash size={15} />,
                danger: true,
                run: async () => {
                  if (!(await confirm(`Se borrará ${issue.id} con sus comentarios y adjuntos. ${issue.private ? 'Es privada y no está en Git: no se podrá recuperar.' : 'Si usas Git, podrás recuperarla desde el historial.'}`))) return
                  await run(() => api('issues/' + issue.id, 'DELETE'), issue.id + ' eliminada.')
                  onClose ? onClose() : go('/board')
                },
              },
            ]}
          />
          {onClose && (
            <button type="button" className="icon-button" aria-label="Cerrar" title="Cerrar (Esc)" onClick={onClose}>
              <I.close />
            </button>
          )}
        </div>
      </header>

      <div className="iv-scroll" ref={scrollRef} onScroll={onScroll}>
        <div className="iv-grid">
          <main className="iv-main">
            <TitleEditor value={issue.title} done={done} onSave={(title) => set({ title })} />
            <div className="iv-quick">
              <label className="btn btn-sm">
                <I.paperclip size={14} /> Adjuntar
                <input type="file" multiple hidden onChange={(e) => (setAttOpen(true), void uploadFiles([...(e.target.files ?? [])]), (e.target.value = ''))} />
              </label>
              {childType && (
                <button type="button" className="btn btn-sm" onClick={() => setChildTitle('')}>
                  <I.layers size={14} /> {L.isEpic(issue) ? 'Issue de la épica' : 'Subtarea'}
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={() => (setAddingTask(true), requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.task-add input')?.focus()))}>
                <I.checklist size={14} /> Checklist
              </button>
              <button type="button" className="btn btn-sm" title="Relacionar con otra issue: bloquea, causa, duplica…" onClick={() => setLinking(true)}>
                <I.link size={14} /> Vincular
              </button>
              <button type="button" className="btn btn-sm" title="Enlazar con el proyecto: documentación, notas, apps, API, servicios, diseños…" onClick={() => setPickingRefs(true)}>
                <I.layers size={14} /> Proyecto
              </button>
            </div>

            {detail && issue.type === 'question' && <Participation key={issue.id} id={issue.id} spec={issue.question ?? {format:'text'}} answers={detail.answers ?? []} reload={load} />}
            <Description issue={issue} onSave={(body) => set({ body })} onUpload={async (f) => mdFor(await uploadFiles(f))} />

            <TaskList tasks={issue.tasks ?? []} onChange={(tasks) => void set({ tasks })} adding={addingTask} onAdding={setAddingTask} />

            {(detail?.children.length || childTitle !== null) && (
              <section className="iv-section">
                <h3>
                  {L.isEpic(issue) ? 'Issues de la épica' : 'Subtareas'}
                  {detail && detail.children.length > 0 && (
                    <Progress done={detail.children.filter((c) => L.category(c.status) === 'done').length} total={detail.children.length} />
                  )}
                </h3>
                <SortableChildren list={detail?.children ?? []} reload={load} />
                {childTitle !== null && (
                  <form
                    className="inline-create"
                    onSubmit={async (e) => {
                      e.preventDefault()
                      if (!childTitle.trim()) return
                      await P.create({ title: childTitle, type: childType!.id, parent: issue.id, sprint: L.isEpic(issue) ? undefined : issue.sprint })
                      setChildTitle('')
                      void load()
                    }}
                  >
                    <TypeIcon id={childType!.id} />
                    <input
                      autoFocus
                      value={childTitle}
                      placeholder="¿Qué hay que hacer?"
                      onChange={(e) => setChildTitle(e.target.value)}
                      onKeyDown={(e) => e.key === 'Escape' && setChildTitle(null)}
                      aria-label="Título de la nueva issue hija"
                    />
                    <button className="btn btn-primary btn-sm">Crear</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChildTitle(null)}>
                      Cancelar
                    </button>
                  </form>
                )}
              </section>
            )}

            <ProjectRefs refs={issue.refs ?? []} onChange={(refs) => void set({ refs })} picking={pickingRefs} onPicking={setPickingRefs} />

            {(detail?.linked.length || linking) && (
              <section className="iv-section">
                <h3>Vínculos</h3>
                {Object.entries((detail?.linked ?? []).reduce<Record<string, Issue[]>>((g, l) => ((g[l.type] ??= []).push(l.issue), g), {})).map(
                  ([type, list]) => (
                    <div key={type} className="link-group">
                      <div className="muted small">{linkLabel(type)}</div>
                      <ul className="mini-list">
                        {list.map((i) => (
                          <MiniRow
                            key={type + i.id}
                            issue={i}
                            onRemove={
                              issue.links.some((l) => l.id === i.id && l.type === type)
                                ? () => set({ links: issue.links.filter((l) => !(l.id === i.id && l.type === type)) })
                                : undefined
                            }
                          />
                        ))}
                      </ul>
                    </div>
                  ),
                )}
                {linking && (
                  <LinkForm
                    issue={issue}
                    onDone={() => setLinking(false)}
                    onAdd={async (l, inverse) => {
                      if (!inverse) return void set({ links: [...issue.links.filter((x) => x.id !== l.id), l] })
                      // «Causada por», «bloqueada por»…: el vínculo se guarda en la otra issue, en su sentido directo.
                      const other = (await api<IssueDetail>('issues/' + encodeURIComponent(l.id))).issue
                      await patch(l.id, { links: [...other.links.filter((x) => x.id !== issue.id), { type: l.type, id: issue.id }] })
                      void load()
                    }}
                  />
                )}
              </section>
            )}

            <section
              className={'iv-section attachments' + (attOpen ? '' : ' collapsed')}
              onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
              onDrop={(e) => {
                if (!e.dataTransfer.files.length) return
                e.preventDefault()
                setAttOpen(true)
                void uploadFiles([...e.dataTransfer.files])
              }}
            >
              <h3>
                <button type="button" className="section-toggle" aria-expanded={attOpen} onClick={() => setAttOpen(!attOpen)}>
                  {attOpen ? <I.chevronDown size={14} /> : <I.chevronRight size={14} />}
                  Adjuntos
                  <span className="count">{detail?.attachments.length ?? 0}</span>
                </button>
                {!attOpen && uploads.length > 0 && <span className="muted small">subiendo {uploads.length}…</span>}
              </h3>
              {attOpen && !detail?.attachments.length && !uploads.length && <p className="drop-hint">Arrastra aquí imágenes, vídeos, audios o documentos.</p>}
              {attOpen && (
              <div className="att-grid">
                {detail?.attachments.map((a) => (
                  <AttachmentCard
                    key={a.name}
                    issue={issue.id}
                    a={a}
                    onOpen={() => setLightbox(images.indexOf(a))}
                    onInsert={() => set({ body: (issue.body.trimEnd() + '\n\n' + mdFor([a.name])[0]).trim() })}
                    onDelete={async () => {
                      if (!(await confirm(`¿Borrar el adjunto «${a.name}»?`))) return
                      await run(() => api(`issues/${issue.id}/attachments/${encodeURIComponent(a.name)}`, 'DELETE'))
                      void load()
                    }}
                  />
                ))}
                {uploads.map((u) => (
                  <div key={u.name} className="att-card uploading">
                    <div className="att-thumb">
                      <div className="spinner small" />
                    </div>
                    <div className="att-name">{u.name}</div>
                    <div className="progress-bar">
                      <span style={{ width: Math.round(u.p * 100) + '%' }} />
                    </div>
                  </div>
                ))}
              </div>
              )}
            </section>

            <section className="iv-section activity">
              <div className="tabs" role="tablist">
                {(
                  [
                    ['all', 'Todo', undefined],
                    ['comments', 'Comentarios', detail?.comments.length],
                    ['history', 'Historial', detail?.history.length],
                    ['commits', 'Commits', undefined],
                  ] as const
                ).map(([k, label, n]) => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                    {label}
                    {n ? <span className="count">{n}</span> : null}
                  </button>
                ))}
              </div>
              {detail && tab !== 'commits' && (
                <Activity issue={issue} detail={detail} tab={tab} reload={load} onUpload={async (f) => mdFor(await uploadFiles(f))} confirm={confirm} />
              )}
              {tab === 'commits' && <CommitList issue={issue.id} compact />}
            </section>
          </main>

          <aside className="iv-side">
            <div className="status-row">
              <PickerButton label="Cambiar estado" className="status-button" options={opts.status} value={issue.status} onChange={(v) => set({ status: v })}>
                <StatusPill id={issue.status} caret />
              </PickerButton>
              {done && issue.resolved && <span className="muted small">Resuelta {relTime(issue.resolved)}</span>}
            </div>
            <SortableProps
              order={tplOrder?.propOrder ?? config.propOrder}
              scope={tplOrder ? `de la plantilla «${tplOrder.name}»` : 'del proyecto'}
              onReorder={(propOrder) =>
                void (tplOrder
                  ? P.run(() => api('templates/' + tplOrder.slug, 'PUT', { ...tplOrder, propOrder }), `Orden de la plantilla «${tplOrder.name}» guardado.`)
                  : P.run(() => api('config', 'PUT', { config: { ...P.config, propOrder }, renames: {} }), 'Orden de las propiedades guardado.'))
              }
              rows={[
                {
                  id: 'assignee',
                  label: 'Asignada',
                  body: (
                    <>
                <PickerButton
                  label="Cambiar persona asignada"
                  options={opts.member}
                  value={issue.assignee ?? ''}
                  onChange={(v) => set({ assignee: v || undefined })}
                >
                  <Avatar id={issue.assignee} size={22} /> <MemberName id={issue.assignee} />
                </PickerButton>
                {issue.assignee !== P.me && (
                  <button type="button" className="link small" onClick={() => set({ assignee: P.me })}>
                    Asignarme
                  </button>
                )}
              
                    </>
                  ),
                },
                {
                  id: 'priority',
                  label: 'Prioridad',
                  body: (
                    <>
                <PickerButton label="Cambiar prioridad" options={opts.priority} value={issue.priority} onChange={(v) => set({ priority: v })}>
                  <PriorityIcon id={issue.priority} /> {L.priority.get(issue.priority)?.name ?? issue.priority}
                </PickerButton>
              
                    </>
                  ),
                },
                {
                  id: 'type',
                  label: 'Tipo',
                  body: (
                    <>
                <PickerButton label="Cambiar tipo" options={opts.type} value={issue.type} onChange={(v) => set({ type: v })}>
                  <TypeIcon id={issue.type} /> {L.type.get(issue.type)?.name ?? issue.type}
                </PickerButton>
              
                    </>
                  ),
                },
                {
                  id: 'sprint',
                  label: 'Sprint', hidden: !(!L.isEpic(issue)),
                  body: (
                    <>
                    <PickerButton label="Cambiar sprint" options={opts.sprint.filter(o => !o.value || (sprints.find(s => s.id === o.value)?.board ?? config.key) === boardKey(config, id))} value={issue.sprint ?? ''} onChange={(v) => set({ sprint: v || undefined })}>
                      {issue.sprint ? (
                        <>
                          <I.sprint size={15} /> {sprints.find((s) => s.id === issue.sprint)?.name ?? issue.sprint}
                        </>
                      ) : (
                        <span className="muted">Backlog</span>
                      )}
                    </PickerButton>
                  
                    </>
                  ),
                },
                {
                  id: 'parent',
                  label: L.isSubtask(issue) ? 'Padre' : 'Épica / padre', hidden: !(!L.isEpic(issue)),
                  body: (
                    <>
                    <ParentPicker issue={issue} onChange={(v) => set({ parent: v || undefined })} />
                  
                    </>
                  ),
                },
                {
                  id: 'labels',
                  label: 'Etiquetas', className: 'labels-dd',
                  body: (
                    <>
                {issue.labels.map((l) => (
                  <LabelChip key={l} id={l} onRemove={() => set({ labels: issue.labels.filter((x) => x !== l) })} />
                ))}
                <PickerButton
                  label="Añadir etiqueta"
                  className="icon-button tiny"
                  multi
                  options={[...new Set([...config.labels.map((l) => l.id), ...(P.large ? [...P.byId.values()] : P.issues).flatMap((i) => i.labels)])].map((l) => ({
                    value: l,
                    label: l,
                    icon: <span className="dot" style={{ background: L.label.get(l)?.color ?? '#8590a2' }} />,
                  }))}
                  value={issue.labels}
                  onChange={(v) => set({ labels: issue.labels.includes(v) ? issue.labels.filter((x) => x !== v) : [...issue.labels, v] })}
                  create={(q) => set({ labels: [...issue.labels, q.toLowerCase().replace(/\s+/g, '-')] })}
                >
                  <I.plus size={14} />
                </PickerButton>
              
                    </>
                  ),
                },
                {
                  id: 'repos',
                  label: 'Repositorios', className: 'labels-dd', hidden: !(config.repos?.length > 0 || (issue.repos?.length ?? 0) > 0),
                  body: (
                    <>
                    {(issue.repos ?? []).map((r) => (
                      <RepoChip key={r} id={r} onRemove={() => set({ repos: (issue.repos ?? []).filter((x) => x !== r) })} />
                    ))}
                    {config.repos?.length > 0 && (
                      <PickerButton
                        label="Añadir repositorio"
                        className="icon-button tiny"
                        multi
                        options={availableRepos.map((r) => ({ value: r.id, label: r.name, icon: <span className="dot" style={{ background: r.color }} /> }))}
                        value={issue.repos ?? []}
                        onChange={(v) => {
                          const cur = issue.repos ?? []
                          set({ repos: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] })
                        }}
                      >
                        <I.plus size={14} />
                      </PickerButton>
                    )}
                  
                    </>
                  ),
                },
                {
                  id: 'points',
                  label: 'Estimación',
                  body: (
                    <>
                <PickerButton
                  label="Cambiar puntos"
                  options={[{ value: '', label: 'Sin estimar' }, ...estimates.options]}
                  value={issue.points === undefined ? '' : String(issue.points)}
                  onChange={(v) => set({ points: v === '' ? undefined : Number(v) })}
                  create={(q) => !isNaN(Number(q)) && set({ points: Number(q) })}
                >
                  {estimates.label(issue.points) ?? <span className="muted">Sin estimar</span>}
                </PickerButton>
              
                    </>
                  ),
                },
                {
                  id: 'start',
                  label: 'Inicio',
                  body: (
                    <>
                <DateField value={issue.start} onChange={(v) => set({ start: v })} label="Fecha de inicio" />
              
                    </>
                  ),
                },
                {
                  id: 'due',
                  label: 'Vence',
                  body: (
                    <>
                <DateField
                  value={issue.due}
                  onChange={(v) => set({ due: v })}
                  label="Fecha de vencimiento"
                  overdue={!done && !!issue.due && issue.due < today()}
                />
              
                    </>
                  ),
                },
                ...config.fields.map((f) => ({
                  id: 'field:' + f.id,
                  label: f.name,
                  title: f.description || fieldTypeLabel(f.type),
                  className: 'field-' + f.type,
                  body: <FieldValue f={f} value={issue.fields[f.id]} onChange={(v) => set({ fields: { ...issue.fields, [f.id]: emptyValue(v) ? undefined : v } })} />,
                })),
                {
                  id: 'reporter',
                  label: 'Informador',
                  body: (
                    <>
                <PickerButton label="Cambiar informador" options={opts.member.slice(1)} value={issue.reporter ?? ''} onChange={(v) => set({ reporter: v })}>
                  <Avatar id={issue.reporter} size={22} /> <MemberName id={issue.reporter} />
                </PickerButton>
              
                    </>
                  ),
                },
              ]}
            />
            <NewField />
            <div className="meta muted small">
              <div>Creada {fmtDateTime(issue.created)}</div>
              <div>Actualizada {relTime(issue.updated)}</div>
              <div className="mono file-path" title={issue.file}>
                <I.file size={12} /> {issue.file}
              </div>
            </div>
          </aside>
        </div>
      </div>
      {lightbox !== null && lightbox >= 0 && images.length > 0 && (
        <Lightbox issue={issue.id} images={images} index={lightbox} onClose={() => setLightbox(null)} onIndex={setLightbox} />
      )}
      {confirmNode}
    </div>
  )
}

function TitleEditor({ value, done, onSave }: { value: string; done: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  const [editing, setEditing] = useState(false)
  useEffect(() => setV(value), [value])
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const t = ref.current
    if (t) ((t.style.height = 'auto'), (t.style.height = t.scrollHeight + 'px'))
  }, [v, editing])
  const commit = () => {
    setEditing(false)
    if (v.trim() && v.trim() !== value) onSave(v.trim())
    else setV(value)
  }
  return (
    <textarea
      ref={ref}
      className={'iv-title' + (done ? ' done' : '')}
      value={v}
      rows={1}
      aria-label="Título"
      onFocus={() => setEditing(true)}
      onChange={(e) => setV(e.target.value.replace(/\n/g, ''))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.preventDefault(), e.currentTarget.blur())
        if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), setV(value), setTimeout(() => ref.current?.blur()))
      }}
    />
  )
}

function Description({ issue, onSave, onUpload }: { issue: Issue; onSave: (b: string) => Promise<void>; onUpload: (f: File[]) => Promise<string[]> }) {
  const [edit, setEdit] = useState<string | null>(null)
  const save = async () => {
    if (edit === null) return
    if (edit !== issue.body) await onSave(edit)
    setEdit(null)
  }
  return (
    <section className="iv-section">
      <h3>
        Descripción
        {issue.checklist.total > 0 && <Progress {...issue.checklist} />}
        {edit === null && issue.body.trim() && (
          <button
            type="button"
            className="icon-button tiny push"
            title="Editar descripción"
            aria-label="Editar descripción"
            onClick={() => setEdit(issue.body)}
          >
            <I.edit size={14} />
          </button>
        )}
      </h3>
      {edit !== null ? (
        <MarkdownEditor
          value={edit}
          onChange={setEdit}
          onSave={save}
          onCancel={() => setEdit(null)}
          onUpload={onUpload}
          autoFocus
          minRows={8}
          placeholder="Describe el trabajo. Admite Markdown, listas de tareas - [ ] y archivos."
        />
      ) : (
        <div className="desc-view" onDoubleClick={() => setEdit(issue.body)}>
          <Markdown
            text={issue.body}
            onToggleTask={(i, c) => void onSave(toggleTask(issue.body, i, c))}
            empty={
              <button type="button" className="placeholder-button" onClick={() => setEdit('')}>
                Añade una descripción…
              </button>
            }
          />
        </div>
      )}
    </section>
  )
}

/** Hijas de una issue, reordenables arrastrando (el orden es su rango, como en el backlog). */
function SortableChildren({ list, reload }: { list: Issue[]; reload: () => void }) {
  const P = useProject()
  const sorted = useMemo(() => [...list].sort((a, b) => a.rank - b.rank), [list])
  const [drag, setDrag] = useState<string | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const st = useRef({ drag, at, sorted })
  st.current = { drag, at, sorted }
  const box = useRef<HTMLUListElement>(null)
  const start = (e: React.PointerEvent<HTMLElement>, id: string) =>
    beginDrag(
      e,
      id,
      {
        onStart: setDrag,
        onMove: (_x, y) => box.current && setAt(indexAt(box.current, '.mini-row:not(.dragging)', y)),
        onDrop: async () => {
          const { drag: id, at: index, sorted: all } = st.current
          setDrag(null)
          setAt(null)
          if (!id || index === null) return
          const rest = all.filter((x) => x.id !== id)
          const rank = rankBetween(rest[index - 1]?.rank, rest[index]?.rank)
          if (all.find((x) => x.id === id)?.rank === rank) return
          await P.patch(id, { rank })
          reload()
        },
        onCancel: () => (setDrag(null), setAt(null)),
      },
      { axis: 'y' },
    )
  const rest = sorted.filter((x) => x.id !== drag)
  return (
    <ul className="mini-list" ref={box}>
      {sorted.map((c) => {
        const k = rest.findIndex((x) => x.id === c.id)
        return (
          <MiniRow
            key={c.id}
            issue={c}
            dragging={drag === c.id}
            dropBefore={drag !== null && drag !== c.id && at === k}
            onPointerDown={sorted.length > 1 ? (e) => start(e, c.id) : undefined}
          />
        )
      })}
      {drag !== null && at === rest.length && <li className="drop-line" />}
    </ul>
  )
}

function MiniRow({
  issue,
  onRemove,
  onPointerDown,
  dragging,
  dropBefore,
}: {
  issue: Issue
  onRemove?: () => void
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void
  dragging?: boolean
  dropBefore?: boolean
}) {
  const { go } = useRouter()
  const L = useLookups()
  return (
    <li className={'mini-row' + (dragging ? ' dragging' : '') + (dropBefore ? ' drop-before' : '')}>
      {onPointerDown && (
        <span className="row-grip" onPointerDown={onPointerDown} title="Arrastra para reordenar" aria-hidden>
          <I.grip size={13} />
        </span>
      )}
      <button type="button" className="mini-main" onClick={() => go('/issue/' + issue.id)}>
        <TypeIcon id={issue.type} size={14} />
        <span className={'issue-key' + (L.category(issue.status) === 'done' ? ' done' : '')}>{issue.id}</span>
        <span className="mini-title">{issue.title}</span>
      </button>
      <PriorityIcon id={issue.priority} size={14} />
      <Avatar id={issue.assignee} size={20} title />
      <StatusPill id={issue.status} />
      {onRemove && (
        <button type="button" className="icon-button tiny" aria-label={'Quitar vínculo con ' + issue.id} onClick={onRemove}>
          <I.close size={12} />
        </button>
      )}
    </li>
  )
}

function ParentPicker({ issue, onChange }: { issue: Issue; onChange: (v: string) => void }) {
  const { byId, config } = useProject()
  const L = useLookups()
  const subtasks = config.types.filter((t) => t.kind === 'subtask').map((t) => t.id)
  const found = useIssueOptions('board:' + boardKey(config, issue.id) + ' ' + (subtasks.length ? `-type:${subtasks.join(',')}` : ''), issue.id)
  const options: Option[] = [
    { value: '', label: 'Ninguno' },
    ...found.issues
      .filter((i) => i.id !== issue.id && (L.isSubtask(issue) ? !L.isSubtask(i) : L.isEpic(i) || !L.isSubtask(i)))
      .sort((a, b) => Number(L.isEpic(b)) - Number(L.isEpic(a)))
      .map((i) => ({ value: i.id, label: i.id + ' ' + i.title, icon: <TypeIcon id={i.type} size={14} />, group: L.isEpic(i) ? 'Épicas' : 'Issues' })),
  ]
  const p = issue.parent ? byId.get(issue.parent) : undefined
  return (
    <PickerButton label="Cambiar padre" options={options} value={issue.parent ?? ''} onChange={onChange} width={340} onQuery={found.onQuery}>
      {p ? (
        <>
          <TypeIcon id={p.type} size={14} /> <span className="ellipsis">{p.title}</span>
        </>
      ) : (
        <span className="muted">Ninguno</span>
      )}
    </PickerButton>
  )
}

function DateField({ value, onChange, label, overdue }: { value?: string; onChange: (v: string | undefined) => void; label: string; overdue?: boolean }) {
  return (
    <span className={'date-field' + (overdue ? ' overdue' : '')}>
      <input type="date" value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value || undefined)} />
      {value && (
        <button type="button" className="icon-button tiny" aria-label={'Quitar ' + label.toLowerCase()} onClick={() => onChange(undefined)}>
          <I.close size={12} />
        </button>
      )}
    </span>
  )
}

/** Crear un campo personalizado sin salir de la issue (es del proyecto: aparece en todas, como en Ajustes → Campos). */
function NewField() {
  const P = useProject()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState<FieldType>('text')
  const [options, setOptions] = useState('')
  if (!open)
    return (
      <button type="button" className="link small add-field" onClick={() => setOpen(true)}>
        <I.plus size={13} /> Añadir campo
      </button>
    )
  const slugify = (x: string) =>
    x
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
  const submit = async () => {
    const n = name.trim()
    if (!n) return
    let id = slugify(n) || 'campo'
    for (let k = 2; P.config.fields.some((f) => f.id === id); k++) id = slugify(n) + '-' + k
    const field = {
      id,
      name: n,
      type,
      ...(hasOptions(type)
        ? {
            options: options
              .split(',')
              .map((o) => o.trim())
              .filter(Boolean),
          }
        : {}),
    }
    const ok = await P.run(() => api('config', 'PUT', { config: { ...P.config, fields: [...P.config.fields, field] }, renames: {} }), `Campo «${n}» añadido al proyecto.`)
    if (ok) (setOpen(false), setName(''), setOptions(''), setType('text'))
  }
  return (
    <form
      className="new-field"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))}
    >
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del campo (p. ej. Cliente)" aria-label="Nombre del campo" />
      <select value={type} onChange={(e) => setType(e.target.value as FieldType)} aria-label="Tipo de campo" title={FIELD_TYPES.find((t) => t.id === type)?.hint}>
        {FIELD_TYPES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
      {hasOptions(type) && <input className="grow" value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Opciones separadas por comas" aria-label="Opciones" />}
      <button type="submit" className="btn btn-primary btn-sm" disabled={!name.trim()}>
        Añadir
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
        Cancelar
      </button>
      <small className="muted span-all">Se añade al proyecto: aparecerá en todas las issues (lo puedes gestionar en Ajustes → Campos).</small>
    </form>
  )
}

function FieldValue({ f, value, onChange }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  const P = useProject()
  const opts = useOptions()
  const [v, setV] = useState(String(value ?? ''))
  useEffect(() => setV(Array.isArray(value) ? value.join(', ') : String(value ?? '')), [value])
  const arr = (Array.isArray(value) ? value : emptyValue(value) ? [] : [value]).map(String)
  const toggle = (x: string) => onChange(arr.includes(x) ? arr.filter((y) => y !== x) : [...arr, x])
  const text = (type: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
    <input
      className="inline-input"
      type={type}
      value={v}
      aria-label={f.name}
      placeholder="—"
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== String(value ?? '') && onChange(f.type === 'number' && v !== '' ? Number(v) : v)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      {...extra}
    />
  )
  let body: React.ReactNode
  switch (f.type) {
    case 'select':
      body = (
        <PickerButton
          label={'Cambiar ' + f.name}
          options={[{ value: '', label: '—' }, ...(f.options ?? []).map((o) => ({ value: o, label: o }))]}
          value={String(value ?? '')}
          onChange={onChange}
        >
          {value ? String(value) : <span className="muted">—</span>}
        </PickerButton>
      )
      break
    case 'multiselect':
      body = (
        <span className="labels-dd field-multi">
          {arr.map((o) => (
            <span key={o} className="chip">
              {o}
              <button type="button" aria-label={`Quitar ${o}`} onClick={() => toggle(o)}>
                <I.close size={10} />
              </button>
            </span>
          ))}
          <PickerButton label={'Añadir a ' + f.name} className="icon-button tiny" multi options={(f.options ?? []).map((o) => ({ value: o, label: o }))} value={arr} onChange={toggle}>
            <I.plus size={14} />
          </PickerButton>
        </span>
      )
      break
    case 'user':
      body = (
        <PickerButton label={'Cambiar ' + f.name} options={opts.member} value={String(value ?? '')} onChange={(x) => onChange(x || '')}>
          {value ? (
            <>
              <Avatar id={String(value)} size={22} /> <MemberName id={String(value)} />
            </>
          ) : (
            <span className="muted">—</span>
          )}
        </PickerButton>
      )
      break
    case 'users':
      body = (
        <span className="labels-dd field-multi">
          {arr.map((m) => (
            <span key={m} className="chip person-chip" title={P.config.members.find((x) => x.id === m)?.name ?? m}>
              <Avatar id={m} size={18} />
              <MemberName id={m} />
              <button type="button" aria-label="Quitar" onClick={() => toggle(m)}>
                <I.close size={10} />
              </button>
            </span>
          ))}
          <PickerButton label={'Añadir a ' + f.name} className="icon-button tiny" multi options={opts.member.filter((o) => o.value)} value={arr} onChange={toggle}>
            <I.plus size={14} />
          </PickerButton>
        </span>
      )
      break
    case 'date':
      body = <DateField value={value as string | undefined} label={f.name} onChange={(x) => onChange(x ?? '')} />
      break
    case 'datetime':
    case 'time':
      body = (
        <span className="date-field">
          <input
            type={f.type === 'time' ? 'time' : 'datetime-local'}
            value={String(value ?? '')}
            aria-label={f.name}
            onChange={(e) => onChange(e.target.value)}
          />
          {!emptyValue(value) && (
            <button type="button" className="icon-button tiny" aria-label={'Quitar ' + f.name.toLowerCase()} onClick={() => onChange('')}>
              <I.close size={12} />
            </button>
          )}
        </span>
      )
      break
    case 'checkbox':
      body = (
        <label className="field-check">
          <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} aria-label={f.name} />
          <span className="muted small">{value === true ? 'Sí' : 'No'}</span>
        </label>
      )
      break
    case 'rating': {
      const n = Number(value) || 0
      body = (
        <span className="field-rating" role="radiogroup" aria-label={f.name}>
          {[1, 2, 3, 4, 5].map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={n === k}
              aria-label={`${k} de 5`}
              className={k <= n ? 'on' : ''}
              onClick={() => onChange(n === k ? '' : k)}
              title={n === k ? 'Quitar la valoración' : `${k} de 5`}
            >
              ★
            </button>
          ))}
        </span>
      )
      break
    }
    case 'textarea':
      body = (
        <textarea
          className="inline-input field-textarea"
          rows={Math.min(6, Math.max(2, v.split('\n').length))}
          value={v}
          aria-label={f.name}
          placeholder="—"
          onChange={(e) => setV(e.target.value)}
          onBlur={() => v !== String(value ?? '') && onChange(v)}
        />
      )
      break
    case 'url':
    case 'email':
      body = (
        <span className="field-link">
          {text(f.type)}
          {!emptyValue(value) && (
            <a
              className="icon-button tiny"
              href={f.type === 'email' ? 'mailto:' + String(value) : /^[a-z]+:\/\//i.test(String(value)) ? String(value) : 'https://' + String(value)}
              target="_blank"
              rel="noreferrer"
              aria-label={f.type === 'email' ? 'Escribir' : 'Abrir enlace'}
              title={f.type === 'email' ? 'Escribir' : 'Abrir enlace'}
            >
              <I.external size={12} />
            </a>
          )}
        </span>
      )
      break
    case 'number':
      body = text('number', { step: 'any' })
      break
    default:
      body = text('text')
  }
  return <>{body}</>
}

type PropRow = { id: string; label: string; title?: string; className?: string; hidden?: boolean; body: React.ReactNode }
/** Propiedades de la issue, reordenables arrastrando su nombre. El orden es del proyecto (necodemicon.yaml). */
function SortableProps({ rows, order, scope, onReorder }: { rows: PropRow[]; order?: string[]; scope: string; onReorder: (order: string[]) => void }) {
  const all = useMemo(() => orderProps(rows, order), [rows, order])
  const [local, setLocal] = useState<string[] | null>(null)
  useEffect(() => setLocal(null), [order])
  const sorted = local ? orderProps(all, local) : all
  const shown = sorted.filter((r) => !r.hidden)
  const [drag, setDrag] = useState<string | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const st = useRef({ drag, at, shown, sorted })
  st.current = { drag, at, shown, sorted }
  const box = useRef<HTMLDListElement>(null)
  const start = (e: React.PointerEvent<HTMLElement>, id: string) =>
    beginDrag(
      e,
      id,
      {
        onStart: setDrag,
        onMove: (_x, y) => box.current && setAt(indexAt(box.current, '.prop-row:not(.dragging)', y)),
        onDrop: () => {
          const { drag: id, at: index, shown, sorted } = st.current
          setDrag(null)
          setAt(null)
          if (!id || index === null) return
          const rest = shown.filter((r) => r.id !== id)
          const before = rest[index]?.id
          // Se reordena la lista completa (también las filas ocultas en esta issue, que mantienen su sitio relativo).
          const ids = sorted.map((r) => r.id).filter((x) => x !== id)
          const pos = before ? ids.indexOf(before) : ids.length
          ids.splice(pos, 0, id)
          if (ids.join() === sorted.map((r) => r.id).join()) return
          setLocal(ids)
          onReorder(ids)
        },
        onCancel: () => (setDrag(null), setAt(null)),
      },
      { axis: 'y', ghost: (e.currentTarget.closest('.prop-row') as HTMLElement) ?? undefined },
    )
  const rest = shown.filter((r) => r.id !== drag)
  return (
    <dl className={'props sortable-props' + (drag ? ' sorting' : '')} ref={box}>
      {shown.map((r) => {
        const k = rest.findIndex((x) => x.id === r.id)
        return (
          <div
            key={r.id}
            className={'prop-row' + (drag === r.id ? ' dragging' : '') + (drag && drag !== r.id && at === k ? ' drop-before' : '')}
            data-prop={r.id}
          >
            <dt title={(r.title ? r.title + ' · ' : '') + 'Arrastra para cambiar el orden ' + scope} onPointerDown={(e) => start(e, r.id)}>
              <I.grip size={12} className="prop-grip" />
              {r.label}
            </dt>
            <dd className={r.className}>{r.body}</dd>
          </div>
        )
      })}
      {drag && at === rest.length && <div className="prop-row drop-end" />}
    </dl>
  )
}

function LinkForm({
  issue,
  onAdd,
  onDone,
}: {
  issue: Issue
  onAdd: (l: { type: LinkType; id: string }, inverse: boolean) => void
  onDone: () => void
}) {
  const found = useIssueOptions('', issue.id)
  // Valor «causes» (esta issue causa la otra) o «~causes» (esta issue está causada por la otra).
  const [type, setType] = useState('relates')
  const inverse = type.startsWith('~')
  const base = type.replace(/^~/, '') as LinkType
  return (
    <div className="link-form">
      <span className="muted small nowrap">{issue.id}</span>
      <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo de vínculo">
        {LINK_TYPES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.out}
          </option>
        ))}
        <option disabled>──────────</option>
        {LINK_TYPES.filter((t) => t.in !== t.out).map((t) => (
          <option key={'~' + t.id} value={'~' + t.id}>
            {t.in}
          </option>
        ))}
      </select>
      <PickerButton
        label="Elegir issue a vincular"
        className="btn btn-sm"
        width={360}
        options={found.issues.map((i) => ({ value: i.id, label: i.id + ' ' + i.title, icon: <TypeIcon id={i.type} size={14} /> }))}
        onQuery={found.onQuery}
        value={undefined}
        onChange={(v) => (onAdd({ type: base, id: v }, inverse), onDone())}
      >
        Elegir issue… <I.chevronDown size={13} />
      </PickerButton>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
        Cancelar
      </button>
    </div>
  )
}

function AttachmentCard({
  issue,
  a,
  onOpen,
  onDelete,
  onInsert,
}: {
  issue: string
  a: Attachment
  onOpen: () => void
  onDelete: () => void
  onInsert: () => void
}) {
  const url = attachmentUrl(issue, a.name)
  return (
    <figure className={'att-card kind-' + a.kind}>
      <div className="att-thumb">
        {a.kind === 'image' ? (
          <button type="button" onClick={onOpen} aria-label={'Ver ' + a.name}>
            <img src={url} alt={a.name} loading="lazy" />
          </button>
        ) : a.kind === 'video' ? (
          <video src={url} controls preload="metadata" />
        ) : a.kind === 'audio' ? (
          <div className="att-audio">
            <I.mic size={22} />
            <audio src={url} controls preload="metadata" />
          </div>
        ) : (
          <a href={url} target="_blank" rel="noreferrer" className="att-file">
            <I.file size={28} />
            <span>{a.name.split('.').pop()?.toUpperCase()}</span>
          </a>
        )}
      </div>
      <figcaption>
        <a href={url} target="_blank" rel="noreferrer" className="att-name" title={a.name}>
          {a.name}
        </a>
        <span className="muted small">
          {sizeOf(a.size)} · {fmtDate(a.modified)}
        </span>
        <span className="att-actions">
          <button type="button" className="icon-button tiny" title="Insertar en la descripción" aria-label="Insertar en la descripción" onClick={onInsert}>
            <I.edit size={13} />
          </button>
          <a className="icon-button tiny" href={attachmentUrl(issue, a.name, true)} title="Descargar" aria-label={'Descargar ' + a.name}>
            <I.download size={13} />
          </a>
          <button type="button" className="icon-button tiny" title="Borrar" aria-label={'Borrar ' + a.name} onClick={onDelete}>
            <I.trash size={13} />
          </button>
        </span>
      </figcaption>
    </figure>
  )
}

function Lightbox({
  issue,
  images,
  index,
  onClose,
  onIndex,
}: {
  issue: string
  images: Attachment[]
  index: number
  onClose: () => void
  onIndex: (n: number) => void
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') onIndex((index + 1) % images.length)
      if (e.key === 'ArrowLeft') onIndex((index - 1 + images.length) % images.length)
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [index, images.length, onIndex])
  const a = images[index]
  return (
    <Modal title={a.name} onClose={onClose} width={Math.min(1200, innerWidth - 48)} className="lightbox">
      <div className="lightbox-body">
        {images.length > 1 && (
          <button type="button" className="icon-button nav prev" aria-label="Anterior" onClick={() => onIndex((index - 1 + images.length) % images.length)}>
            <I.chevronLeft />
          </button>
        )}
        <img src={attachmentUrl(issue, a.name)} alt={a.name} />
        {images.length > 1 && (
          <button type="button" className="icon-button nav next" aria-label="Siguiente" onClick={() => onIndex((index + 1) % images.length)}>
            <I.chevronRight />
          </button>
        )}
      </div>
    </Modal>
  )
}

/** Grabación de notas de voz como adjunto. */

function Activity({
  issue,
  detail,
  tab,
  reload,
  onUpload,
  confirm,
}: {
  issue: Issue
  detail: IssueDetail
  tab: 'comments' | 'history' | 'all'
  reload: () => Promise<void>
  onUpload: (f: File[]) => Promise<string[]>
  confirm: (t: string, ok?: string) => Promise<boolean>
}) {
  const P = useProject()
  const [duration, setDuration] = useState({ días: 0, horas: 0, minutos: 0 })
  const [kind, setKind] = useState<'comment' | 'work'>('comment')
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null)
  const items = useMemo(() => {
    const c = detail.comments.map((x) => ({ kind: 'comment' as const, at: x.created, c: x }))
    const h = detail.history.filter((e) => e.field !== 'comment').map((x) => ({ kind: 'history' as const, at: x.at, h: x }))
    const list = tab === 'comments' ? c : tab === 'history' ? h : [...c, ...h]
    return list.sort((a, b) => (tab === 'comments' ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at)))
  }, [detail, tab])
  const send = async () => {
    if (!draft.trim()) return
    const ok = await P.run(() => api(`issues/${issue.id}/comments`, 'POST', { body: draft, kind, minutes: kind === 'work' ? (duration.días * 8 * 60 + duration.horas * 60 + duration.minutos || undefined) : undefined }))
    if (ok !== undefined) { setDraft(''); setDuration({ días: 0, horas: 0, minutos: 0 }) }
    void reload()
  }
  return (
    <div className="activity-list">
      {tab !== 'history' && (
        <div className="comment-new">
          <Avatar id={P.me} size={30} />
          <div className="grow">
            <div className="seg" role="group" aria-label="Tipo de entrada">
              <button type="button" aria-pressed={kind === 'comment'} onClick={() => setKind('comment')}>Comentario</button>
              <button type="button" aria-pressed={kind === 'work'} onClick={() => setKind('work')}>Trabajo realizado</button>
            </div>
            {kind === 'work' && <fieldset><legend>Tiempo trabajado (1 día = 8 horas)</legend>
              {(Object.keys(duration) as (keyof typeof duration)[]).map(unit => <label key={unit}>{unit} <input style={{width: '5em'}} type="number" min="0" step="1" value={duration[unit] || ''} placeholder="0" onChange={e => setDuration({...duration, [unit]: Math.max(0, Math.floor(Number(e.target.value)))})} /> </label>)}
            </fieldset>}
            <MarkdownEditor
              value={draft}
              onChange={setDraft}
              onSave={send}
              onUpload={onUpload}
              placeholder={kind === 'work' ? 'Describe el trabajo que has realizado…' : 'Añade un comentario… (menciona otras issues por su clave, p. ej. LUDO-3)'}
              minRows={2}
              saveLabel={kind === 'work' ? 'Registrar trabajo' : 'Comentar'}
            />
          </div>
        </div>
      )}
      {!items.length && <p className="muted">{tab === 'history' ? 'Sin cambios registrados.' : 'Sin comentarios todavía.'}</p>}
      {items.map((it) =>
        it.kind === 'comment' ? (
          <article key={'c' + it.c.id} className="comment">
            <Avatar id={it.c.author} size={30} />
            <div className="grow">
              <header>
                <strong>
                  <MemberName id={it.c.author} />
                </strong>
                {it.c.kind === 'work' && <span className="pill-soft">Trabajo realizado{it.c.minutes ? ' · ' + [Math.floor(it.c.minutes / 480) && Math.floor(it.c.minutes / 480) + ' d', Math.floor(it.c.minutes % 480 / 60) && Math.floor(it.c.minutes % 480 / 60) + ' h', it.c.minutes % 60 && it.c.minutes % 60 + ' min'].filter(Boolean).join(' ') : ''}</span>}
                <AgentBadge agent={it.c.agent} forId={it.c.for} />
                <span className="muted small" title={fmtDateTime(it.c.created)}>
                  {relTime(it.c.created)}
                  {it.c.edited && ' · editado'}
                </span>
                {it.c.author === P.me && editing?.id !== it.c.id && (
                  <span className="comment-actions">
                    <button type="button" className="link small" onClick={() => setEditing({ id: it.c.id, body: it.c.body })}>
                      Editar
                    </button>
                    <button
                      type="button"
                      className="link small"
                      onClick={async () => {
                        if (!(await confirm(it.c.kind === 'work' ? '¿Borrar este registro de trabajo?' : '¿Borrar este comentario?'))) return
                        await P.run(() => api(`issues/${issue.id}/comments/${it.c.id}`, 'DELETE'))
                        void reload()
                      }}
                    >
                      Borrar
                    </button>
                  </span>
                )}
              </header>
              {editing?.id === it.c.id ? (
                <MarkdownEditor
                  value={editing.body}
                  onChange={(body) => setEditing({ ...editing, body })}
                  onCancel={() => setEditing(null)}
                  onUpload={onUpload}
                  autoFocus
                  onSave={async () => {
                    await P.run(() => api(`issues/${issue.id}/comments/${it.c.id}`, 'PATCH', { body: editing.body }))
                    setEditing(null)
                    void reload()
                  }}
                />
              ) : (
                <Markdown text={it.c.body} />
              )}
            </div>
          </article>
        ) : (
          <HistoryRow key={'h' + it.h.at + it.h.field + JSON.stringify(it.h.to ?? '')} e={it.h} />
        ),
      )}
    </div>
  )
}

/** «marcó «x» en el checklist», «añadió «x» al checklist»… */
function taskVerb(a: Task[], b: Task[]) {
  const before = new Map(a.map((t) => [t.text, t]))
  const after = new Map(b.map((t) => [t.text, t]))
  const added = b.filter((t) => !before.has(t.text))
  const removed = a.filter((t) => !after.has(t.text))
  const toggled = b.filter((t) => before.has(t.text) && before.get(t.text)!.done !== t.done)
  if (added.length + removed.length + toggled.length === 1) {
    if (added.length) return `añadió «${added[0].text}» al checklist`
    if (removed.length) return `quitó «${removed[0].text}» del checklist`
    return toggled[0].done ? `marcó «${toggled[0].text}» en el checklist` : `desmarcó «${toggled[0].text}» en el checklist`
  }
  return 'cambió el checklist'
}

export function HistoryValue({ field, v }: { field: string; v: unknown }) {
  const L = useLookups()
  const { sprints } = useProject()
  if (field === 'tasks') return Array.isArray(v) && v.length ? <TaskProgress tasks={v as Task[]} count compact /> : <span className="muted">sin checklist</span>
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return <span className="muted">ninguno</span>
  switch (field) {
    case 'status':
      return <StatusPill id={String(v)} />
    case 'priority':
      return (
        <span className="inline">
          <PriorityIcon id={String(v)} size={14} /> {L.priority.get(String(v))?.name ?? String(v)}
        </span>
      )
    case 'type':
      return (
        <span className="inline">
          <TypeIcon id={String(v)} size={14} /> {L.type.get(String(v))?.name ?? String(v)}
        </span>
      )
    case 'assignee':
    case 'reporter':
      return (
        <span className="inline">
          <Avatar id={String(v)} size={18} /> <MemberName id={String(v)} />
        </span>
      )
    case 'sprint':
      return <span>{sprints.find((s) => s.id === v)?.name ?? String(v)}</span>
    case 'labels':
      return (
        <span className="inline">
          {(v as string[]).map((l) => (
            <LabelChip key={l} id={l} />
          ))}
        </span>
      )
    case 'repos':
      return (
        <span className="inline">
          {((v as string[]) ?? []).map((r) => (
            <RepoChip key={r} id={r} link={false} />
          ))}
        </span>
      )
    case 'refs':
      return <span>{((v as string[]) ?? []).map((r) => r.slice(r.indexOf(':') + 1).replace(/^https?:\/\//, '')).join(', ') || '—'}</span>
    case 'links':
      return <span>{(v as { type: string; id: string }[]).map((l) => linkLabel(l.type) + ' ' + l.id).join(', ')}</span>
    case 'start':
    case 'due':
      return <span>{fmtDate(String(v), { day: 'numeric', month: 'short', year: 'numeric' })}</span>
    default:
      return <span>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>
  }
}

function HistoryRow({ e }: { e: HistoryEntry }) {
  const verb =
    e.field === 'created'
      ? 'creó la issue'
      : e.field === 'attachment'
        ? e.to
          ? 'adjuntó'
          : 'borró el adjunto'
        : e.field === 'body'
          ? 'editó la descripción'
          : e.field === 'tasks'
            ? taskVerb((e.from as Task[]) ?? [], (e.to as Task[]) ?? [])
            : 'cambió ' + (fieldNames[e.field] ?? e.field)
  return (
    <div className="history-row">
      <Avatar id={e.by} size={22} />
      <div className="grow">
        <span>
          <strong>
            <MemberName id={e.by} />
          </strong>{' '}
          <AgentBadge agent={e.agent} forId={e.for} /> {verb}
          {e.field === 'attachment' && <span className="mono"> {String(e.to ?? e.from)}</span>}
        </span>
        <span className="muted small" title={fmtDateTime(e.at)}>
          {' '}
          · {relTime(e.at)}
        </span>
        {!['created', 'body', 'attachment'].includes(e.field) && (
          <div className="change">
            <HistoryValue field={e.field} v={e.from} /> <I.chevronRight size={12} /> <HistoryValue field={e.field} v={e.to} />
          </div>
        )}
      </div>
    </div>
  )
}

export type { Comment }
