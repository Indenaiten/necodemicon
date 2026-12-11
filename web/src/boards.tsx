import { useState } from 'react'
import { api } from './api'
import { useProject, useRouter } from './state'
import { Modal } from './ui'
import { RepoChip } from './repos'
import type { Config } from '../../src/types'

type BoardInfo = NonNullable<Config['boards']>[number]

function workspaceList(config: Config) {
  return [{ key: config.key, name: config.name, repos: config.repos.map(r => r.id), description: '' }, ...(config.boards ?? [])]
}

export function WorkspaceFilter() {
  const { config, workspaces } = useProject()
  const { go, route } = useRouter()
  const list = workspaceList(config)
  const select = (keys: string[]) => {
    const params = new URLSearchParams(route.params)
    params.set('board', keys.length && keys.length < list.length ? keys.join(',') : '*')
    params.delete('selected')
    params.delete('detalle')
    go((route.path.startsWith('/issue/') ? '/issues' : route.path) + '?' + params)
  }
  return <fieldset className="workspace-filter">
    <legend>Workspaces</legend>
    <label><input type="checkbox" checked={!workspaces.length} onChange={() => select([])} />Todos</label>
    {list.map(b => <label key={b.key}><input type="checkbox" checked={workspaces.includes(b.key)}
      onChange={e => select(e.target.checked ? [...workspaces, b.key] : workspaces.filter(k => k !== b.key))} />{b.name}</label>)}
  </fieldset>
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
      ? { ...P.config, name: draft.name }
      : { ...P.config, boards: editing ? boards.map(b => b.key === draft.key ? draft : b) : [...boards, draft] }
    const result = await P.run(() => api('config', 'PUT', {config}), 'Workspace guardado.')
    if (result) setDraft(null)
  }
  return <div className="view page-view">
    <header className="view-head"><h1>Workspaces</h1>
      <button className="btn btn-primary" onClick={() => { setEditing(false); setDraft({name:'',key:'',description:'',repos:[]}) }}>Nuevo workspace</button>
    </header>
    <div className="workspace-list">{workspaceList(P.config).map(b => <article key={b.key} className="sprint-card">
      <header><h2>{b.name}</h2><span className="pill-soft">{b.key}</span></header>
      {b.description && <p>{b.description}</p>}
      <div>{b.repos.map(id => <RepoChip key={id} id={id} />)}</div>
      <footer><button className="btn" onClick={() => go('/board?board=' + b.key)}>Abrir workspace</button>
        <button className="btn" onClick={() => { setEditing(true); setDraft(b) }}>Editar workspace</button></footer>
    </article>)}</div>
    {draft && <Modal title={editing ? 'Editar workspace' : 'Nuevo workspace'} onClose={() => setDraft(null)}
      footer={<button className="btn btn-primary" onClick={save} disabled={!draft.name.trim() || !draft.key}>Guardar workspace</button>}>
      <div className="create-form">
        <label>{editing && draft.key === P.config.key ? 'Nombre del proyecto principal' : 'Nombre'}<input value={draft.name} onChange={e => setDraft({...draft,name:e.target.value})} /></label>
        <label>Clave de los tickets<input maxLength={10} disabled={editing} value={draft.key} onChange={e => setDraft({...draft,key:e.target.value.toUpperCase()})} /></label>
        {!(editing && draft.key === P.config.key) && <><label>Descripción<textarea value={draft.description} onChange={e => setDraft({...draft,description:e.target.value})} /></label>
        <fieldset><legend>Repositorios del workspace</legend>
          {!P.config.repos.length && <p>Añade repositorios en la página Repositorios del proyecto.</p>}
          {P.config.repos.map(r => <label key={r.id} className="check-label"><input type="checkbox" checked={draft.repos.includes(r.id)}
            onChange={e => setDraft({...draft,repos:e.target.checked ? [...draft.repos,r.id] : draft.repos.filter(x => x !== r.id)})} />{r.name}</label>)}
        </fieldset></>}
      </div>
    </Modal>}
  </div>
}
