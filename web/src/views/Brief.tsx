import { useEffect, useState } from 'react'
import { api } from '../api'
import { Avatar, Markdown, MarkdownEditor } from '../ui'

interface Content {
  body: string
  notes: { id: string; created: string; author: string; body: string }[]
  files: string[]
}

export function Brief({ scope }: { scope: string }) {
  const endpoint = 'brief/' + encodeURIComponent(scope)
  const [data, setData] = useState<Content>()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [original, setOriginal] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    api<Content>(endpoint).then(result => { if (current) setData(result) }).catch(e => { if (current) setError(e.message) })
    return () => { current = false }
  }, [endpoint])
  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return <section className={scope === "project" ? "brief project-brief" : "brief"}>
    {error && <p role="alert">{error}</p>}
    {data && <>
      {scope === 'project' && <><section>
        <header className="project-description-head"><h2>Descripción</h2>
        {!editing && <button className="btn" onClick={() => {
            setOriginal(data.body)
            setDraft(data.body || '## Alcance\n\n\n## Criterios de aceptación\n\n\n## Documentación oficial\n\n\n## Repositorios y herramientas\n')
            setEditing(true)
          }}>{data.body ? 'Editar descripción' : 'Añadir descripción'}</button>}
        </header>
        {editing ? <>
          <MarkdownEditor value={draft} onChange={setDraft} />
          <button className="btn btn-primary" disabled={busy} onClick={() => perform(async () => {
            setData(await api<Content>(endpoint, 'PUT', { body: draft, previous: original }))
            setEditing(false)
          })}>Guardar descripción</button>
          <button className="btn" onClick={() => setEditing(false)}>Cancelar</button>
        </> : <>
          <Markdown text={data.body} empty={<p>Documenta el alcance, los criterios de aceptación y los enlaces del proyecto.</p>} />

        </>}
        </section><section className="project-attachments"><h2>Adjuntos</h2>
        <ul>{data.files.map(f => <li key={f}><a href={'/api/' + endpoint + '/attachments/' + encodeURIComponent(f)} download>{f}</a></li>)}</ul>
        <label>Añadir archivo (hasta 32 MB)<input type="file" disabled={busy} onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void perform(async () => {
            const response = await fetch('/api/' + endpoint + '/attachments/' + encodeURIComponent(file.name), { method: 'PUT', body: file })
            if (!response.ok) throw Error((await response.json()).error)
            setData(await api<Content>(endpoint))
          })
        }}/></label>
      </section></>}
      <div className="brief-discussion"><h3>Notas y acuerdos</h3>
      {data.notes.map(n => <article key={n.id}><header className="brief-note-head"><Avatar id={n.author} size={26} /><strong>{n.author}</strong><time dateTime={n.created}>{new Date(n.created).toLocaleString()}</time></header><Markdown text={n.body}/></article>)}
      <MarkdownEditor value={note} onChange={setNote} minRows={2} placeholder="Escribe una nota o un acuerdo…" />
      <button className="btn" disabled={busy || !note.trim()} onClick={() => perform(async () => {
        setData(await api<Content>(endpoint + '/notes', 'POST', {body: note}))
        setNote('')
      })}>Añadir comentario</button></div>
    </>}
  </section>
}
