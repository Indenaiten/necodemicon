import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { I } from '../icons'
import { relTime, useParam, useProject, useToast } from '../state'
import { Empty, Modal, useConfirm } from '../ui'

/*
 Biblioteca de archivos: todos los adjuntos del proyecto (imágenes, vídeos, audios y documentos) en un sitio,
 para buscarlos, verlos, descargarlos, borrarlos o insertarlos en una descripción o comentario.
*/

type File = { issue: string; name: string; size: number; type: string; kind: 'image' | 'video' | 'audio' | 'pdf' | 'file'; modified: string }
type Page = { total: number; size: number; files: File[] }

const KINDS = [
  ['all', 'Todo'],
  ['image', 'Imágenes'],
  ['video', 'Vídeos'],
  ['audio', 'Audio'],
  ['doc', 'Documentos'],
] as const

export const fileUrl = (f: { issue: string; name: string }, download = false) =>
  `/api/issues/${encodeURIComponent(f.issue)}/attachments/${encodeURIComponent(f.name)}${download ? '?download' : ''}`
/** Markdown para insertar el archivo: imágenes, vídeos y audios se ven en línea; el resto, como enlace. */
export const fileMarkdown = (f: { issue: string; name: string; kind?: string }) => {
  const rel = `${f.issue}/attachments/${encodeURIComponent(f.name).replace(/%2F/g, '/')}`
  return f.kind && ['image', 'video', 'audio'].includes(f.kind) ? `![${f.name}](${rel})` : `[${f.name}](${rel})`
}
export const fmtSize = (n: number) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB')
const ext = (n: string) => (/\.([a-z0-9]{1,5})$/i.exec(n)?.[1] ?? 'archivo').toUpperCase()

function useLibrary() {
  const [kind, setKind] = useState<string>('all')
  const [q, setQ] = useState('')
  const [page, setPage] = useState<Page | null>(null)
  const P = useProject()
  const load = useCallback(
    async (offset = 0) => {
      const r = await api<Page>(`files?boards=${P.workspaces.join(',')}&kind=${kind}&q=${encodeURIComponent(q)}&limit=120&offset=${offset}`)
      setPage((p) => (offset && p ? { ...r, files: [...p.files, ...r.files] } : r))
    },
    [kind, q, P.workspaces],
  )
  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 180 : 0)
    return () => clearTimeout(t)
  }, [load, q, P.version])
  return { kind, setKind, q, setQ, page, load }
}

function Toolbar({ kind, setKind, q, setQ }: { kind: string; setKind: (k: string) => void; q: string; setQ: (q: string) => void }) {
  return (
    <div className="files-bar">
      <div className="seg" role="group" aria-label="Tipo de archivo">
        {KINDS.map(([k, n]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
            {n}
          </button>
        ))}
      </div>
      <label className="files-search">
        <I.search size={15} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o issue…" aria-label="Buscar archivos" />
      </label>
    </div>
  )
}

function Thumb({ f }: { f: File }) {
  if (f.kind === 'image') return <img src={fileUrl(f)} alt="" loading="lazy" decoding="async" />
  if (f.kind === 'video')
    return (
      <>
        <video src={fileUrl(f) + '#t=0.5'} preload="metadata" muted playsInline />
        <span className="file-badge">
          <I.play size={14} />
        </span>
      </>
    )
  if (f.kind === 'audio')
    return (
      <span className="file-glyph audio">
        <I.play size={22} />
      </span>
    )
  return <span className={'file-glyph' + (f.kind === 'pdf' ? ' pdf' : '')}>{ext(f.name)}</span>
}

/** Vista «Archivos» del proyecto. */
export function Files() {
  const L = useLibrary()
  const P = useProject()
  const { toast } = useToast()
  const [, setSelected] = useParam('selected')
  const [view, setView] = useState<File | null>(null)
  const [confirm, confirmNode] = useConfirm()
  const files = L.page?.files ?? []
  const remove = async (f: File) => {
    if (!(await confirm(`Se borrará «${f.name}» de ${f.issue}. Los enlaces que apunten a él dejarán de funcionar.`, 'Borrar'))) return
    await P.run(() => api(`issues/${encodeURIComponent(f.issue)}/attachments/${encodeURIComponent(f.name)}`, 'DELETE'), 'Archivo borrado.')
    setView(null)
    void L.load()
  }
  const copy = (f: File) => void navigator.clipboard?.writeText(fileMarkdown(f)).then(() => toast('Markdown copiado: pégalo en cualquier descripción.'))
  return (
    <div className="view files-view">
      <div className="view-head">
        <div>
          <h1>Archivos</h1>
          <p className="view-sub">
            {L.page ? `${L.page.total} ${L.page.total === 1 ? 'archivo' : 'archivos'} · ${fmtSize(L.page.size)}` : 'Imágenes, vídeos, audios y documentos de todas las issues.'}
          </p>
        </div>
      </div>
      <Toolbar {...L} />
      {L.page && !files.length ? (
        <Empty icon={<I.paperclip size={28} />} title={L.q || L.kind !== 'all' ? 'Ningún archivo coincide' : 'Todavía no hay archivos'}>
          <p>Adjúntalos en una issue, o pégalos o arrástralos en una descripción o un comentario.</p>
        </Empty>
      ) : (
        <div className="files-grid">
          {files.map((f) => (
            <figure key={f.issue + '/' + f.name} className={'file-tile kind-' + f.kind}>
              <button type="button" className="file-thumb" onClick={() => setView(f)} title={'Ver ' + f.name}>
                <Thumb f={f} />
              </button>
              <figcaption>
                <span className="ellipsis" title={f.name}>
                  {f.name}
                </span>
                <span className="muted small">
                  <button type="button" className="link mono" onClick={() => setSelected(f.issue, false)}>
                    {f.issue}
                  </button>{' '}
                  · {fmtSize(f.size)} · {relTime(f.modified)}
                </span>
              </figcaption>
              <div className="file-actions">
                <button type="button" className="icon-button tiny" title="Copiar Markdown" aria-label="Copiar Markdown" onClick={() => copy(f)}>
                  <I.copy size={13} />
                </button>
                <a className="icon-button tiny" href={fileUrl(f, true)} title="Descargar" aria-label="Descargar">
                  <I.download size={13} />
                </a>
                <button type="button" className="icon-button tiny danger" title="Borrar" aria-label="Borrar" onClick={() => void remove(f)}>
                  <I.trash size={13} />
                </button>
              </div>
            </figure>
          ))}
        </div>
      )}
      {L.page && files.length < L.page.total && (
        <button type="button" className="btn load-more" onClick={() => void L.load(files.length)}>
          Cargar más ({L.page.total - files.length})
        </button>
      )}
      {view && (
        <Viewer
          f={view}
          list={files}
          onIndex={setView}
          onClose={() => setView(null)}
          actions={
            <>
              <button type="button" className="btn btn-sm" onClick={() => (setView(null), setSelected(view.issue, false))}>
                Abrir {view.issue}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => copy(view)}>
                <I.copy size={13} /> Markdown
              </button>
              <a className="btn btn-sm" href={fileUrl(view, true)}>
                <I.download size={13} /> Descargar
              </a>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => void remove(view)}>
                <I.trash size={13} /> Borrar
              </button>
            </>
          }
        />
      )}
      {confirmNode}
    </div>
  )
}

/** Visor a pantalla completa, con flechas para pasar de un archivo a otro. */
function Viewer({ f, list, onIndex, onClose, actions }: { f: File; list: File[]; onIndex: (f: File) => void; onClose: () => void; actions: React.ReactNode }) {
  const k = list.findIndex((x) => x.issue === f.issue && x.name === f.name)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && list[k + 1]) onIndex(list[k + 1])
      if (e.key === 'ArrowLeft' && list[k - 1]) onIndex(list[k - 1])
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [k, list, onIndex])
  return (
    <Modal title={f.name} onClose={onClose} width={960} footer={<div className="viewer-actions">{actions}</div>}>
      <div className="viewer">
        {k > 0 && (
          <button type="button" className="viewer-nav prev" aria-label="Anterior" onClick={() => onIndex(list[k - 1])}>
            <I.chevronLeft size={22} />
          </button>
        )}
        {f.kind === 'image' ? (
          <img src={fileUrl(f)} alt={f.name} />
        ) : f.kind === 'video' ? (
          <video src={fileUrl(f)} controls autoPlay />
        ) : f.kind === 'audio' ? (
          <audio src={fileUrl(f)} controls autoPlay />
        ) : f.kind === 'pdf' ? (
          <iframe src={fileUrl(f)} title={f.name} />
        ) : (
          <div className="viewer-file">
            <span className="file-glyph big">{ext(f.name)}</span>
            <p className="muted">
              {fmtSize(f.size)} · {f.type}
            </p>
          </div>
        )}
        {k < list.length - 1 && (
          <button type="button" className="viewer-nav next" aria-label="Siguiente" onClick={() => onIndex(list[k + 1])}>
            <I.chevronRight size={22} />
          </button>
        )}
      </div>
    </Modal>
  )
}

/** Selector de la biblioteca para insertar un archivo existente en el editor. */
export function FileLibraryPicker({ onPick, onClose }: { onPick: (md: string) => void; onClose: () => void }) {
  const L = useLibrary()
  const files = L.page?.files ?? []
  return (
    <Modal title="Insertar desde la biblioteca" onClose={onClose} width={820}>
      <Toolbar {...L} />
      {L.page && !files.length ? (
        <p className="muted">No hay archivos {L.q ? 'que coincidan' : 'todavía'}. Súbelos con el botón de subida del editor, o pégalos o arrástralos en él.</p>
      ) : (
        <div className="files-grid picker">
          {files.map((f) => (
            <button key={f.issue + '/' + f.name} type="button" className={'file-tile kind-' + f.kind} onClick={() => onPick(fileMarkdown(f))} title={`Insertar ${f.name} (${f.issue})`}>
              <span className="file-thumb">
                <Thumb f={f} />
              </span>
              <span className="file-pick-name ellipsis">{f.name}</span>
              <span className="muted small mono">{f.issue}</span>
            </button>
          ))}
        </div>
      )}
      {L.page && files.length < L.page.total && (
        <button type="button" className="btn load-more" onClick={() => void L.load(files.length)}>
          Cargar más
        </button>
      )}
    </Modal>
  )
}
