import { useEffect, useState } from 'react'
import { api } from '../api'
import { Markdown, MarkdownEditor } from '../ui'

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
  return <section className="brief">
    {error && <p role="alert">{error}</p>}
    {data && <>
      {scope === 'project' && <section>
        <h2>Descripción y enlaces de interés</h2>
        {editing ? <>
          <MarkdownEditor value={draft} onChange={setDraft} />
          <button className="btn btn-primary" disabled={busy} onClick={() => perform(async () => {
            setData(await api<Content>(endpoint, 'PUT', { body: draft, previous: original }))
            setEditing(false)
          })}>Guardar ficha</button>
          <button className="btn" onClick={() => setEditing(false)}>Cancelar</button>
        </> : <>
          <Markdown text={data.body} empty={<p>Documenta el alcance, los criterios de aceptación y los enlaces del proyecto.</p>} />
          <button className="btn" onClick={() => {
            setOriginal(data.body)
            setDraft(data.body || '## Alcance\n\n\n## Criterios de aceptación\n\n\n## Documentación oficial\n\n\n## Repositorios y herramientas\n')
            setEditing(true)
          }}>Editar ficha</button>
        </>}
        <h2>Adjuntos</h2>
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
      </section>}
      <h3>Notas y acuerdos</h3>
      {data.notes.map(n => <article key={n.id}><strong>{n.author}</strong> · <time dateTime={n.created}>{new Date(n.created).toLocaleString()}</time><Markdown text={n.body}/></article>)}
      <label>Nuevo comentario<textarea value={note} rows={3} onChange={e => setNote(e.target.value)}/></label>
      <button className="btn" disabled={busy || !note.trim()} onClick={() => perform(async () => {
        setData(await api<Content>(endpoint + '/notes', 'POST', {body: note}))
        setNote('')
      })}>Añadir comentario</button>
    </>}
  </section>
}
