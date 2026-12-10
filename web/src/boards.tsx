import { useState } from 'react'
import { api } from './api'
import { useProject } from './state'
import { Modal } from './ui'
import { RepoChip } from './repos'
import type { Config } from '../../src/types'

type BoardInfo = NonNullable<Config['boards']>[number]

export function BoardSelector({ selected, select }: { selected: string; select: (key: string) => void }) {
  const P = useProject()
  const boards = P.config.boards ?? []
  const current = boards.find(b => b.key === selected)
  const [draft, setDraft] = useState<BoardInfo | null>(null)
  const [editing, setEditing] = useState(false)
  const save = async () => {
    if (!draft) return
    const list = editing ? boards.map(b => b.key === draft.key ? draft : b) : [...boards, draft]
    const result = await P.run(() => api('config', 'PUT', {config: {...P.config, boards: list}}), 'Tablero guardado.')
    if (result) { select(draft.key); setDraft(null) }
  }
  return <section>
    <div className="view-actions">
      <label className="select-inline">Tablero <select value={selected} onChange={e => select(e.target.value)}>
        <option value={P.config.key}>{P.config.name} · {P.config.key}</option>
        {boards.map(b => <option key={b.key} value={b.key}>{b.name} · {b.key}</option>)}
      </select></label>
      <button className="btn" onClick={() => { setEditing(false); setDraft({name:'',key:'',description:'',repos:[]}) }}>Nuevo tablero</button>
      {current && <button className="btn" onClick={() => { setEditing(true); setDraft(current) }}>Editar tablero</button>}
    </div>
    {current?.description && <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{current.description}</p>}
    {current?.repos.map(id => <RepoChip key={id} id={id} />)}
    {draft && <Modal title={editing ? 'Editar tablero' : 'Nuevo tablero'} onClose={() => setDraft(null)}
      footer={<button className="btn btn-primary" onClick={save} disabled={!draft.name.trim() || !draft.key}>Guardar tablero</button>}>
      <div className="create-form">
        <label>Nombre<input value={draft.name} onChange={e => setDraft({...draft,name:e.target.value})} /></label>
        <label>Clave de los tickets<input maxLength={10} disabled={editing} value={draft.key} onChange={e => setDraft({...draft,key:e.target.value.toUpperCase()})} /></label>
        <label>Descripción<textarea value={draft.description} onChange={e => setDraft({...draft,description:e.target.value})} /></label>
        <fieldset><legend>Repositorios del tablero</legend>
          {!P.config.repos.length && <p>Añade repositorios en la página Repositorios del proyecto.</p>}
          {P.config.repos.map(r => <label key={r.id} className="check-label"><input type="checkbox" checked={draft.repos.includes(r.id)}
            onChange={e => setDraft({...draft,repos:e.target.checked ? [...draft.repos,r.id] : draft.repos.filter(x => x !== r.id)})} />{r.name}</label>)}
        </fieldset>
      </div>
    </Modal>}
  </section>
}
