import { useEffect, useState } from 'react'
import { api } from '../api'
import { I } from '../icons'
import { relTime, useToast } from '../state'
import { Modal } from '../ui'

type Launch = { current: string | null; recent: { path: string; name: string; opened: string }[]; home: string; user: string }
type Browse = { path: string; parent: string | null; isProject: boolean; roots: string[]; dirs: { name: string; project: boolean }[] }

const sep = (p: string) => (p.includes('\\') ? '\\' : '/')
const join = (a: string, b: string) => (a.endsWith(sep(a)) ? a + b : a + sep(a) + b)

/** Pantalla de inicio: abrir una carpeta de proyecto o crear una nueva, al estilo Obsidian. */
export function Launcher({ embedded }: { embedded?: boolean }) {
  const [data, setData] = useState<Launch | null>(null)
  const [mode, setMode] = useState<'open' | 'create' | 'demo' | null>(null)
  const { toast } = useToast()
  useEffect(() => {
    void api<Launch>('launcher').then(setData)
  }, [])
  const open = async (path: string, extra: Record<string, unknown> = {}) => {
    try {
      await api('open', 'POST', { path, ...extra })
      location.assign('/board')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  if (!data)
    return (
      <div className="splash">
        <div className="spinner" />
      </div>
    )
  return (
    <div className={'launcher' + (embedded ? ' embedded' : '')}>
      <div className="launcher-card">
        <div className="launcher-brand">
          <I.logo size={56} />
          <div>
            <h1>Necodemicon</h1>
            <p>Gestión de proyectos estilo Jira sobre archivos Markdown. Local, ligero y listo para Git.</p>
          </div>
        </div>
        <div className="launcher-actions">
          <button type="button" className="launch-option" onClick={() => setMode('open')}>
            <I.folderOpen size={22} />
            <span>
              <strong>Abrir carpeta</strong>
              <small>Un proyecto existente (con necodemicon.yaml)</small>
            </span>
          </button>
          <button type="button" className="launch-option" onClick={() => setMode('create')}>
            <I.plus size={22} />
            <span>
              <strong>Crear proyecto</strong>
              <small>En una carpeta nueva o en un repositorio que ya tengas</small>
            </span>
          </button>
          <button type="button" className="launch-option" onClick={() => setMode('demo')}>
            <I.bolt size={22} />
            <span>
              <strong>Probar con un ejemplo</strong>
              <small>Proyecto con sprints, épicas e historial</small>
            </span>
          </button>
        </div>
        {data.recent.length > 0 && (
          <section className="recent">
            <h2>Recientes</h2>
            <ul>
              {data.recent.map((r) => (
                <li key={r.path}>
                  <button type="button" className={'recent-item' + (r.path === data.current ? ' current' : '')} onClick={() => void open(r.path)}>
                    <I.folder size={18} />
                    <span className="grow">
                      <strong>{r.name}</strong>
                      <small className="mono">{r.path}</small>
                    </span>
                    <small className="muted">{r.path === data.current ? 'abierto' : relTime(r.opened)}</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {mode && (
        <FolderDialog
          mode={mode}
          start={data.recent[0]?.path ? data.recent[0].path.replace(/[\\/][^\\/]+$/, '') : data.home}
          onClose={() => setMode(null)}
          onPick={(path, name, key) => void open(path, mode === 'create' ? { create: true, name, key } : mode === 'demo' ? { demo: true } : {})}
        />
      )}
    </div>
  )
}

function FolderDialog({
  mode,
  start,
  onClose,
  onPick,
}: {
  mode: 'open' | 'create' | 'demo'
  start: string
  onClose: () => void
  onPick: (path: string, name?: string, key?: string) => void
}) {
  const [b, setB] = useState<Browse | null>(null)
  const [err, setErr] = useState('')
  const [folder, setFolder] = useState(mode === 'demo' ? 'ludocon-demo' : '')
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const go = async (path: string) => {
    try {
      setB(await api<Browse>('browse?path=' + encodeURIComponent(path)))
      setErr('')
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  useEffect(() => {
    void go(start)
  }, [start])
  const target = b ? (folder.trim() ? join(b.path, folder.trim()) : b.path) : ''
  const title = { open: 'Abrir proyecto', create: 'Crear proyecto', demo: 'Crear proyecto de ejemplo' }[mode]
  const autoKey = (n: string) => {
    const w = n
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean)
    return (w.length > 1 ? w.map((x) => x[0]).join('') : (w[0] ?? '').slice(0, 4)).slice(0, 10)
  }
  return (
    <Modal
      title={title}
      onClose={onClose}
      width={640}
      footer={
        <>
          <span className="muted small mono grow ellipsis" title={target}>
            {target}
          </span>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!b || (mode === 'open' && !b.isProject)}
            onClick={() => onPick(target, name || undefined, key || undefined)}
          >
            {mode === 'open' ? 'Abrir' : 'Crear'}
          </button>
        </>
      }
    >
      {b && (
        <div className="browser">
          <div className="browser-path">
            {b.roots.length > 1 && (
              <select
                value={b.roots.find((r) => b.path.toUpperCase().startsWith(r.toUpperCase())) ?? ''}
                onChange={(e) => void go(e.target.value)}
                aria-label="Unidad"
              >
                {b.roots.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            )}
            <button type="button" className="icon-button" disabled={!b.parent} onClick={() => b.parent && void go(b.parent)} aria-label="Subir un nivel">
              <I.arrowUp size={15} />
            </button>
            <input
              className="grow mono"
              defaultValue={b.path}
              key={b.path}
              onKeyDown={(e) => e.key === 'Enter' && void go(e.currentTarget.value)}
              aria-label="Ruta"
            />
          </div>
          {err && <p className="error-text">{err}</p>}
          {b.isProject && <p className="notice ok">Esta carpeta es un proyecto de Necodemicon.</p>}
          <ul className="browser-list">
            {b.dirs.map((d) => (
              <li key={d.name}>
                <button
                  type="button"
                  onDoubleClick={() => mode === 'open' && d.project && onPick(join(b.path, d.name))}
                  onClick={() => void go(join(b.path, d.name))}
                >
                  {d.project ? <I.logo size={16} /> : <I.folder size={16} />}
                  <span className="grow">{d.name}</span>
                  {d.project && <span className="pill-soft ok">proyecto</span>}
                </button>
              </li>
            ))}
            {!b.dirs.length && <li className="muted small">Carpeta vacía</li>}
          </ul>
          {mode !== 'open' && (
            <div className="form-grid">
              <label>
                Carpeta nueva (opcional)
                <input
                  value={folder}
                  placeholder="Dejar vacío para usar la carpeta actual"
                  onChange={(e) => setFolder(e.target.value.replace(/[\\/:*?"<>|]/g, ''))}
                />
              </label>
              {mode === 'create' && (
                <>
                  <label>
                    Nombre del proyecto
                    <input
                      value={name}
                      placeholder={folder || b.path.split(/[\\/]/).pop()}
                      onChange={(e) => (setName(e.target.value), setKey(autoKey(e.target.value)))}
                    />
                  </label>
                  <label>
                    Clave de las issues
                    <input
                      value={key}
                      maxLength={10}
                      placeholder={autoKey(name || folder || b.path.split(/[\\/]/).pop() || '')}
                      onChange={(e) => setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    />
                  </label>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
