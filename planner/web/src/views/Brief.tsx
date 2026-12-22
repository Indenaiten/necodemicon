import { DEFAULT_ATTACHMENT_LIMIT_MB } from '../../../src/types'
import { useProject } from '../state'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { at, NECO } from '../base'
import { Markdown, MarkdownEditor } from '../ui'

interface Content {
  body: string
  files: string[]
}

const endpoint = 'brief/project'

export function Brief() {
  const limitMB = useProject().config.attachmentLimitMB ?? DEFAULT_ATTACHMENT_LIMIT_MB
  const [data, setData] = useState<Content>()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [original, setOriginal] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    api<Content>(endpoint).then(result => { if (current) setData(result) }).catch(e => { if (current) setError(e.message) })
    return () => { current = false }
  }, [])
  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return <section className="brief project-brief">
    {error && <p role="alert">{error}</p>}
    {data && <>
      <section>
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
        <ul>{data.files.map(f => <li key={f}><a href={at('/api/' + endpoint + '/attachments/' + encodeURIComponent(f))} download>{f}</a></li>)}</ul>
        <label>Añadir archivo (hasta {limitMB} MB)<input type="file" disabled={busy} onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void perform(async () => {
            if (file.size > limitMB * 1024 * 1024) throw Error(`El archivo supera el límite de ${limitMB} MB.`)
            const response = await fetch(at('/api/' + endpoint + '/attachments/' + encodeURIComponent(file.name)), { method: 'PUT', headers: NECO, body: file })
            if (!response.ok) throw Error((await response.json()).error)
            setData(await api<Content>(endpoint))
          })
        }}/></label>
      </section>
    </>}
  </section>
}
