import { useId, useRef, useState } from 'react'
import { api } from './api'
import { at } from './base'
import { useProject, useRouter } from './state'
import { Modal } from './ui'
import { repoWebUrl } from './repos'
import { I } from './icons'
import type { Config, Repo } from '../../src/types'

type BoardInfo = NonNullable<Config['boards']>[number]

function workspaceList(config: Config) {
  return [{ key: config.key, name: config.mainWorkspace?.name ?? config.name, repos: config.repos.map(r => r.id), description: config.mainWorkspace?.description ?? '' }, ...(config.boards ?? [])]
}

function WorkspaceProject({ repo }: { repo: Repo }) {
  const url = repoWebUrl(repo.url)
  const label = <><span className="workspace-project-icon" style={{ '--project-color': repo.color } as React.CSSProperties}>
    <I.repo size={15} />
  </span><span>{repo.name}</span></>
  return <li className="workspace-project">
    {url
      ? <a className="workspace-project-name" href={url} target="_blank" rel="noreferrer">
          {label}<I.external className="workspace-project-external" size={13} />
        </a>
      : <div className="workspace-project-name">{label}</div>}
    {repo.description && <p>{repo.description}</p>}
  </li>
}

export function WorkspaceFilter({ compact, onManage }: { compact: boolean; onManage: () => void }) {
  const { config, workspaces } = useProject()
  const { go, route } = useRouter()
  const list = workspaceList(config)
  const [draft, setDraft] = useState<string[] | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const selected = list.filter(b => workspaces.includes(b.key))
  const all = !selected.length || selected.length === list.length
  const remaining = selected.length - 1
  const summary = all ? 'Todos' : selected[0].name
  const extra = !all && remaining > 0 ? ` +${remaining}` : ''
  // Lo normal es un tablero por proyecto: solo se elige si de antes hay más.
  if (list.length < 2) return null

  const apply = () => {
    const keys = list.filter(b => draft?.includes(b.key)).map(b => b.key)
    const board = keys.length && keys.length < list.length ? keys.join(',') : '*'
    if (board === (route.params.get('board') ?? '*')) return
    const params = new URLSearchParams(route.params)
    params.set('board', board)
    if (route.path !== '/brief') {
      params.delete('selected')
      params.delete('detalle')
    }
    go((route.path.startsWith('/issue/') ? '/issues' : route.path) + '?' + params)
  }

  return <div className={'workspace-switch' + (compact ? ' compact' : '')}>
    <button type="button" className="foot-link workspace-switch-trigger" aria-haspopup="dialog"
      aria-label={`Elegir tableros (${summary}${extra})`} title={summary + extra} onClick={() => {
        setDraft(all ? null : workspaces)
        dialog.current?.showModal()
      }}>
      <I.layers size={18} />
      {!compact && <><span className="ellipsis">{summary}</span>{extra && <span className="workspace-switch-extra">{extra}</span>}<I.chevronDown size={14} /></>}
    </button>
    <a className="icon-button workspace-switch-settings" href={at('/workspaces')} aria-label="Gestionar los tableros"
      title="Gestionar los tableros" onClick={e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        onManage()
      }}><I.settings size={17} /></a>
    <dialog ref={dialog} className="workspace-dialog" aria-labelledby={titleId} onClose={apply}>
      <form method="dialog">
        <header className="modal-head">
          <h2 id={titleId}>Elegir tableros</h2>
          <button type="submit" className="icon-button" aria-label="Cerrar"><I.close /></button>
        </header>
        <div className="modal-body">
          <fieldset className="workspace-filter" aria-label="Tableros">
            <label><input type="checkbox" checked={draft === null || draft.length === list.length} onChange={e => setDraft(e.target.checked ? null : [])} />Todos</label>
            {list.map(b => <label key={b.key}>
              <input type="checkbox" checked={draft?.includes(b.key) ?? false} onChange={e => {
                const keys = draft ?? []
                setDraft(e.target.checked ? [...keys, b.key] : keys.filter(key => key !== b.key))
              }} />
              <span>{b.name}</span>
            </label>)}
          </fieldset>
        </div>
        <footer className="modal-foot"><button type="submit" className="btn btn-primary">Aplicar</button></footer>
      </form>
    </dialog>
  </div>
}

export function Workspaces() {
  const P = useProject()
  const { go } = useRouter()
  const boards = P.config.boards ?? []
  const [draft, setDraft] = useState<BoardInfo | null>(null)
  const [editing, setEditing] = useState(false)
  const save = async () => {
    if (!draft) return
    const config = draft.key === P.config.key && editing
      ? { ...P.config, mainWorkspace: { name: draft.name, description: draft.description } }
      : { ...P.config, boards: editing ? boards.map(b => b.key === draft.key ? draft : b) : [...boards, draft] }
    const result = await P.run(() => api('config', 'PUT', {config}), 'Tablero guardado.')
    if (result) setDraft(null)
  }
  return <div className="view page-view">
    <header className="view-head"><h1>Tableros</h1>
      <button className="btn btn-primary" onClick={() => { setEditing(false); setDraft({name:'',key:'',description:'',repos:[]}) }}>
        <I.plus size={16} /> Nuevo tablero
      </button>
    </header>
    <div className="workspace-list">{workspaceList(P.config).map(b => {
      const projects = P.config.repos.filter(repo => b.repos.includes(repo.id))
      const boardUrl = '/board?board=' + encodeURIComponent(b.key)
      return <article key={b.key} className="workspace-card">
        <header className="workspace-card-header">
          <span className="workspace-card-icon"><I.layers size={22} /></span>
          <h2>{b.name}</h2>
          <span className="pill-soft">{b.key}</span>
        </header>
        {b.description && <p className="workspace-description">{b.description}</p>}
        <div className="workspace-card-actions">
          <a className="btn btn-primary" href={at(boardUrl)} onClick={e => {
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            go(boardUrl)
          }}>Abrir tablero <I.chevronRight size={15} /></a>
          <button type="button" className="btn btn-ghost" onClick={() => { setEditing(true); setDraft(b) }}>
            <I.edit size={15} /> Editar tablero
          </button>
        </div>
        <section className="workspace-projects" aria-labelledby={'workspace-projects-' + b.key}>
          <h3 id={'workspace-projects-' + b.key}>{projects.length === 1 ? '1 proyecto' : projects.length + ' proyectos'}</h3>
          {projects.length ? <ul className="workspace-project-grid">
            {projects.map(repo => <WorkspaceProject key={repo.id} repo={repo} />)}
          </ul> : <p className="muted small">Aún no hay proyectos asociados.</p>}
        </section>
      </article>
    })}</div>
    {draft && <Modal title={editing ? 'Editar tablero' : 'Nuevo tablero'} onClose={() => setDraft(null)}
      footer={<button className="btn btn-primary" onClick={save} disabled={!draft.name.trim() || !draft.key}>Guardar tablero</button>}>
      <div className="create-form">
        <label>Nombre<input value={draft.name} onChange={e => setDraft({...draft,name:e.target.value})} /></label>
        <label>Clave de los tickets<input maxLength={10} disabled={editing} value={draft.key} onChange={e => setDraft({...draft,key:e.target.value.toUpperCase()})} /></label>
        <label>Descripción<textarea value={draft.description} onChange={e => setDraft({...draft,description:e.target.value})} /></label>
        {!(editing && draft.key === P.config.key) && <fieldset><legend>Repositorios del tablero</legend>
          {!P.config.repos.length && <p>Añade repositorios en la página Repositorios del proyecto.</p>}
          {P.config.repos.map(r => <label key={r.id} className="check-label"><input type="checkbox" checked={draft.repos.includes(r.id)}
            onChange={e => setDraft({...draft,repos:e.target.checked ? [...draft.repos,r.id] : draft.repos.filter(x => x !== r.id)})} />{r.name}</label>)}
        </fieldset>}
      </div>
    </Modal>}
  </div>
}
