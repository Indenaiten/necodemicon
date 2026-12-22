import { QuestionFields } from './questions'
import { boardRepos, boardKey } from '../../src/boards'
import { useEstimates } from './estimation'
import { RepoChip } from './repos'
import { useEffect, useState } from 'react'
import { useIssueOptions } from './data'
import { I } from './icons'
import { useLookups, useProject, useRouter, useToast } from './state'
import { Avatar, LabelChip, MarkdownEditor, MemberName, Modal, PickerButton, PriorityIcon, StatusPill, TypeIcon, useOptions } from './ui'
import type { Issue } from '../../src/types'

export type CreateDefaults = Partial<Issue>

export function CreateIssue({ defaults, onClose, onCreated }: { defaults: CreateDefaults; onClose: () => void; onCreated?: (i: Issue) => void }) {
  const P = useProject()
  const { config, templates, issues, sprints } = P
  const L = useLookups()
  const opts = useOptions()
  const { toast } = useToast()
  const { go } = useRouter()
  const standard = config.types.find((t) => !t.kind || t.kind === 'standard') ?? config.types[0]
  const [d, setD] = useState<Partial<Issue> & { template?: string }>({
    type: standard.id,
    status: config.statuses.find((s) => s.category === 'todo')?.id ?? config.statuses[0].id,
    priority: config.priorities[Math.floor(config.priorities.length / 2)].id,
    labels: [],
    repos: [],
    body: '',
    ...defaults,
  })
  const selectedBoard = d.board ?? (d.parent ? boardKey(config, d.parent) : sprints.find(s => s.id === d.sprint)?.board)
    ?? (d.sprint ? config.key : P.workspaces[0] ?? config.key)
  const repos = boardRepos(config, selectedBoard)
  const estimates = useEstimates(d.sprint)
  const [another, setAnother] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }))
  useEffect(() => {
    const t = templates.find((t) => t.slug === d.template)
    if (t)
      setD((x) => ({
        ...x,
        type: t.type ?? x.type,
        priority: t.priority ?? x.priority,
        labels: t.labels?.length ? t.labels : x.labels,
        body: t.body,
        title: x.title || t.title || '',
        ...(t.points !== undefined && x.points === undefined ? { points: t.points } : {}),
      }))
  }, [d.template, templates])
  const isSub = L.type.get(d.type ?? '')?.kind === 'subtask'
  const isEpic = L.type.get(d.type ?? '')?.kind === 'epic'
  const submit = async () => {
    if (!d.title?.trim()) return toast('Escribe un título.', 'error')
    if (isSub && !d.parent) return toast('Una subtarea necesita una issue padre.', 'error')
    setBusy(true)
    const created = await P.create({ ...d, board: selectedBoard, title: d.title.trim(), sprint: isEpic ? undefined : d.sprint })
    setBusy(false)
    if (!created) return
    onCreated?.(created)
    if (!onCreated) toast(`${created.id} creada.`, 'ok', { label: 'Abrir', run: () => go('/issue/' + created.id) })
    if (another) setD((x) => ({ ...x, title: '', body: templates.find((t) => t.slug === x.template)?.body ?? '' }))
    else onClose()
  }
  const subtasks = config.types.filter((t) => t.kind === 'subtask').map((t) => t.id)
  const found = useIssueOptions('board:' + selectedBoard + ' ' + (isSub ? (subtasks.length ? `-type:${subtasks.join(',')}` : '') : 'is:epic'))
  const parents = found.issues.filter((i) => (isSub ? !L.isSubtask(i) : L.isEpic(i)))
  return (
    <Modal
      title="Crear issue"
      onClose={onClose}
      width={760}
      footer={
        <>
          <label className="check-label">
            <input type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} /> Crear otra
          </label>
          <label className="check-label private-check" title="Se guarda solo en este ordenador: ni se versiona, ni la ven el equipo ni los agentes. Podrás compartirla después.">
            <input type="checkbox" checked={!!d.private} onChange={(e) => set({ private: e.target.checked || undefined })} /> <I.lock size={14} /> Privada
          </label>
          <span className="grow" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={submit}>
            Crear
          </button>
        </>
      }
    >
      <div className="create-form" onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && (e.preventDefault(), void submit())}>
        <div className="create-row">
          <PickerButton label="Tipo" className="field-button boxed" options={opts.type} value={d.type} onChange={(v) => set({ type: v })}>
            <TypeIcon id={d.type!} /> {L.type.get(d.type!)?.name} <I.chevronDown size={13} />
          </PickerButton>
          {templates.length > 0 && (
            <PickerButton
              label="Plantilla"
              className="field-button boxed"
              options={[{ value: '', label: 'Sin plantilla' }, ...templates.map((t) => ({ value: t.slug, label: t.name, icon: <I.file size={14} /> }))]}
              value={d.template ?? ''}
              onChange={(v) => set({ template: v || undefined, ...(v ? {} : { body: '' }) })}
            >
              <I.file size={14} /> {templates.find((t) => t.slug === d.template)?.name ?? 'Plantilla'} <I.chevronDown size={13} />
            </PickerButton>
          )}
        </div>
        <input
          className="create-title"
          autoFocus
          placeholder="Título de la issue"
          aria-label="Título"
          value={d.title ?? ''}
          onChange={(e) => set({ title: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), void submit())}
        />
        {!!config.boards?.length && <label>Workspace <select value={selectedBoard} onChange={e => set({board:e.target.value,repos:[],parent:undefined,sprint:undefined})}>
          {(!P.workspaces.length || P.workspaces.includes(config.key)) && <option value={config.key}>{config.mainWorkspace?.name ?? config.name} · {config.key}</option>}{config.boards.filter(b => !P.workspaces.length || P.workspaces.includes(b.key)).map(b => <option key={b.key} value={b.key}>{b.name} · {b.key}</option>)}
        </select></label>}
        {d.type === 'question' && <QuestionFields spec={d.question ?? {format:'text'}} change={question => set({question})} />}
        <MarkdownEditor
          value={d.body ?? ''}
          onChange={(body) => set({ body })}
          placeholder="Descripción (Markdown). Usa - [ ] para crear una checklist."
          minRows={5}
        />
        <div className="create-props">
          <PickerButton label="Estado" className="field-button boxed" options={opts.status} value={d.status} onChange={(v) => set({ status: v })}>
            <StatusPill id={d.status!} />
          </PickerButton>
          <PickerButton
            label="Asignada"
            className="field-button boxed"
            options={opts.member}
            value={d.assignee ?? ''}
            onChange={(v) => set({ assignee: v || undefined })}
          >
            <Avatar id={d.assignee} size={20} /> <MemberName id={d.assignee} />
          </PickerButton>
          <PickerButton label="Prioridad" className="field-button boxed" options={opts.priority} value={d.priority} onChange={(v) => set({ priority: v })}>
            <PriorityIcon id={d.priority!} /> {L.priority.get(d.priority!)?.name}
          </PickerButton>
          {!isEpic && (
            <PickerButton
              label="Sprint"
              className="field-button boxed"
              options={opts.sprint.filter(o => !o.value || (sprints.find(s => s.id === o.value)?.board ?? config.key) === selectedBoard)}
              value={d.sprint ?? ''}
              onChange={(v) => set({ sprint: v || undefined })}
            >
              <I.sprint size={15} /> {d.sprint ? sprints.find((s) => s.id === d.sprint)?.name : 'Backlog'}
            </PickerButton>
          )}
          {!isEpic && (
            <PickerButton
              label={isSub ? 'Padre' : 'Épica'}
              className={'field-button boxed' + (isSub && !d.parent ? ' required' : '')}
              width={340}
              options={[
                { value: '', label: 'Ninguna' },
                ...parents.map((i) => ({ value: i.id, label: i.id + ' ' + i.title, icon: <TypeIcon id={i.type} size={14} /> })),
              ]}
              value={d.parent ?? ''}
              onQuery={found.onQuery}
              onChange={(v) => set({ parent: v || undefined })}
            >
              <I.layers size={15} /> {d.parent ? d.parent : isSub ? 'Padre (obligatorio)' : 'Épica'}
            </PickerButton>
          )}
          <PickerButton
            label="Estimación"
            className="field-button boxed"
            options={[{ value: '', label: 'Sin estimar' }, ...estimates.options]}
            value={d.points === undefined ? '' : String(d.points)}
            onChange={(v) => set({ points: v === '' ? undefined : Number(v) })}
          >
            <I.target size={15} /> {estimates.label(d.points) ?? 'Estimación'}
          </PickerButton>
          <label className="field-button boxed date">
            <I.calendar size={15} />
            <input type="date" aria-label="Vence" value={d.due ?? ''} onChange={(e) => set({ due: e.target.value || undefined })} />
          </label>
          <PickerButton
            label="Etiquetas"
            className="field-button boxed"
            multi
            options={[...new Set([...config.labels.map((l) => l.id), ...(P.large ? [...P.byId.values()] : issues).flatMap((i) => i.labels)])].map((l) => ({ value: l, label: l }))}
            value={d.labels}
            onChange={(v) => set({ labels: d.labels!.includes(v) ? d.labels!.filter((x) => x !== v) : [...d.labels!, v] })}
            create={(q) => set({ labels: [...d.labels!, q.toLowerCase().replace(/\s+/g, '-')] })}
          >
            {d.labels!.length ? d.labels!.map((l) => <LabelChip key={l} id={l} />) : 'Etiquetas'}
          </PickerButton>
          {repos.length > 0 && (
            <PickerButton
              label="Repositorios"
              className="field-button boxed"
              multi
              options={repos.map((r) => ({ value: r.id, label: r.name, icon: <span className="dot" style={{ background: r.color }} /> }))}
              value={d.repos ?? []}
              onChange={(v) => {
                const cur = d.repos ?? []
                set({ repos: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] })
              }}
            >
              {d.repos?.length ? (
                d.repos.map((r) => <RepoChip key={r} id={r} link={false} />)
              ) : (
                <>
                  <I.repo size={15} /> Repositorios
                </>
              )}
            </PickerButton>
          )}
        </div>
      </div>
    </Modal>
  )
}
