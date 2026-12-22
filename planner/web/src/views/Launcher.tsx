import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { applyAppearance, coverClass, coverStyle, Mascot, modeKey, ProjectIcon, storedMode } from '../appearance'
import { AppearanceFields } from '../appearance-editor'
import { I } from '../icons'
import { relTime, useToast } from '../state'
import { Menu, Modal, Popover } from '../ui'
import type { Appearance, Repo } from '../../../src/types'
import { repoWebUrl } from '../repos'

type Summary = {
  path: string
  name: string
  opened?: string
  pinned?: boolean
  missing?: boolean
  error?: string
  key?: string
  description?: string
  repos?: Repo[]
  appearance?: Appearance
  issues?: number
  open?: number
  mine?: number
  overdue?: number
  inProgress?: number
  sprint?: { name: string; done: number; total: number; end?: string }
  updated?: string
  git?: { branch?: string; changes: number; ahead: number; behind: number; remote: boolean } | null
}
type Hub = { current: string | null; home: string; user: string; settings: { appearance: Appearance }; projects: Summary[] }
type Browse = { path: string; parent: string | null; isProject: boolean; roots: string[]; dirs: { name: string; project: boolean }[] }
type Mode = 'open' | 'create' | 'demo' | 'scan'

const sep = (p: string) => (p.includes('\\') ? '\\' : '/')
const join = (a: string, b: string) => (a.endsWith(sep(a)) ? a + b : a + sep(a) + b)
const parent = (p: string) => p.replace(/[\\/][^\\/]+[\\/]?$/, '') || p

/** Panel de proyectos: todos los proyectos de Necodemicon del equipo, con su estado, para abrirlos o gestionarlos. */
export function Launcher({ embedded }: { embedded?: boolean }) {
  const [data, setData] = useState<Hub | null>(null)
  const [mode, setMode] = useState<Mode | null>(null)
  const [editing, setEditing] = useState<Summary | null>(null)
  const [q, setQ] = useState('')
  const [scanning, setScanning] = useState(false)
  const { toast } = useToast()
  const load = useCallback(() => api<Hub>('hub').then(setData), [])
  useEffect(() => {
    void load()
  }, [load])
  const [lookEl, setLookEl] = useState<HTMLElement | null>(null)
  // El panel tiene su propia apariencia (la arcana por defecto). Dentro de un proyecto manda la del proyecto.
  const look = data?.settings.appearance
  useEffect(() => {
    if (look && !embedded) applyAppearance(look, storedMode('hub'))
  }, [look, embedded])
  const saveLook = async (appearance: Appearance) => {
    setData((d) => (d ? { ...d, settings: { ...d.settings, appearance } } : d))
    try {
      localStorage.removeItem(modeKey('hub'))
    } catch {}
    await api('hub/settings', 'PUT', { appearance }).catch((e) => toast((e as Error).message, 'error'))
  }
  const open = async (path: string, extra: Record<string, unknown> = {}) => {
    try {
      await api('open', 'POST', { path, ...extra })
      location.assign('/board')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const act = async (action: string, path: string, extra: Record<string, unknown> = {}) => {
    try {
      await api('hub', 'POST', { action, path, ...extra })
      await load()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const scan = async (path?: string) => {
    setScanning(true)
    try {
      const r = await api<{ found: number; added: string[]; timedOut: boolean }>('hub', 'POST', { action: 'scan', path })
      toast(
        r.added.length
          ? `${r.added.length} ${r.added.length === 1 ? 'proyecto nuevo' : 'proyectos nuevos'} añadidos.`
          : r.found
            ? 'No hay proyectos nuevos: ya estaban todos.'
            : 'No se ha encontrado ningún proyecto ahí.',
      )
      if (r.timedOut) toast('La búsqueda se ha cortado por tiempo: prueba en una carpeta más concreta.', 'error')
      await load()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setScanning(false)
    }
  }
  if (!data)
    return (
      <div className="splash">
        <div className="spinner" />
      </div>
    )
  const n = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const shown = data.projects
    .filter((p) => !q || n(`${p.name} ${p.key ?? ''} ${p.path} ${p.description ?? ''}`).includes(n(q)))
    .sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) ||
        Number(!!a.missing) - Number(!!b.missing) ||
        (b.opened ?? b.updated ?? '').localeCompare(a.opened ?? a.updated ?? '') ||
        a.name.localeCompare(b.name),
    )
  const totals = data.projects.reduce((t, p) => ({ mine: t.mine + (p.mine ?? 0), overdue: t.overdue + (p.overdue ?? 0), pending: t.pending + (p.git && (p.git.changes || p.git.ahead || p.git.behind) ? 1 : 0) }), { mine: 0, overdue: 0, pending: 0 })
  const start = data.projects.find((p) => !p.missing)?.path
  return (
    <div className={'hub' + (embedded ? ' embedded' : '')}>
      <header className="hub-head">
        <div className="hub-brand">
          {data.settings.appearance.mascot !== false ? <Mascot variant="vortex" size={92} className="hub-mascot" /> : <I.logo size={40} />}
          <div>
            <span className="hub-kicker">Necodemicon · invoca orden en el caos</span>
            <h1>Tus proyectos</h1>
            <p>
              {data.projects.length
                ? `${data.projects.length} ${data.projects.length === 1 ? 'proyecto' : 'proyectos'} en este ordenador` +
                  (totals.mine ? ` · ${totals.mine} issues tuyas abiertas` : '') +
                  (totals.overdue ? ` · ${totals.overdue} vencidas` : '') +
                  (totals.pending ? ` · ${totals.pending} con cambios por sincronizar` : '')
                : 'Gestión de proyectos estilo Jira sobre archivos Markdown. Local, ligero y listo para Git.'}
            </p>
          </div>
        </div>
        <div className="hub-actions">
          {!embedded && (
            <button type="button" className="btn" onClick={(e) => setLookEl(e.currentTarget)} title="Apariencia del panel">
              <I.eye size={15} /> Apariencia
            </button>
          )}
          <button type="button" className="btn" onClick={() => void scan()} disabled={scanning} title={'Busca proyectos dentro de ' + data.home}>
            <I.search size={15} /> {scanning ? 'Buscando…' : 'Buscar en el equipo'}
          </button>
          <button type="button" className="btn" onClick={() => setMode('open')}>
            <I.folderOpen size={15} /> Abrir carpeta
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setMode('create')}>
            <I.plus size={15} /> Nuevo proyecto
          </button>
        </div>
      </header>

      {data.projects.length > 0 ? (
        <>
          {data.projects.length > 6 && (
            <div className="hub-filter">
              <I.search size={15} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar proyectos…" aria-label="Filtrar proyectos" />
            </div>
          )}
          <div className="hub-grid">
            {shown.map((p) => (
              <ProjectCard
                key={p.path}
                p={p}
                current={!!data.current && p.path.toLowerCase() === data.current.toLowerCase()}
                onOpen={() => void open(p.path)}
                onPin={() => void act('pin', p.path, { pinned: !p.pinned })}
                onRemove={() => void act('remove', p.path)}
                onEdit={() => setEditing(p)}
              />
            ))}
            <button type="button" className="hub-card hub-new" onClick={() => setMode('demo')}>
              <I.bolt size={22} />
              <strong>Proyecto de ejemplo</strong>
              <small>Con sprints, épicas e historial, para curiosear</small>
            </button>
          </div>
          <p className="hub-foot muted small">
            ¿Falta alguno?{' '}
            <button type="button" className="link" onClick={() => setMode('scan')}>
              Búscalo en otra carpeta
            </button>{' '}
            o ábrelo desde la terminal con <code>neco</code> dentro de su carpeta.
          </p>
        </>
      ) : (
        <div className="hub-empty">
          <button type="button" className="launch-option" onClick={() => void scan()} disabled={scanning}>
            <I.search size={22} />
            <span>
              <strong>{scanning ? 'Buscando…' : 'Buscar proyectos en este ordenador'}</strong>
              <small>Encuentra las carpetas con necodemicon.yaml dentro de {data.home}</small>
            </span>
          </button>
          <button type="button" className="launch-option" onClick={() => setMode('create')}>
            <I.plus size={22} />
            <span>
              <strong>Crear proyecto</strong>
              <small>En una carpeta nueva o en un repositorio que ya tengas</small>
            </span>
          </button>
          <button type="button" className="launch-option" onClick={() => setMode('open')}>
            <I.folderOpen size={22} />
            <span>
              <strong>Abrir carpeta</strong>
              <small>Un proyecto existente (con necodemicon.yaml)</small>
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
      )}
      {lookEl && (
        <Popover anchor={lookEl} onClose={() => setLookEl(null)} width={420} align="end">
          <div className="hub-look">
            <AppearanceFields value={data.settings.appearance} onChange={(a) => void saveLook(a)} />
          </div>
        </Popover>
      )}
      {editing && (
        <ProjectEditDialog
          p={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await load()
          }}
        />
      )}
      {mode && (
        <FolderDialog
          mode={mode}
          start={start ? parent(start) : data.home}
          onClose={() => setMode(null)}
          onPick={(path, name, key) => {
            if (mode === 'scan') {
              setMode(null)
              return void scan(path)
            }
            void open(path, mode === 'create' ? { create: true, name, key } : mode === 'demo' ? { demo: true } : {})
          }}
        />
      )}
    </div>
  )
}

function ProjectCard({
  p,
  current,
  onOpen,
  onPin,
  onRemove,
  onEdit,
}: {
  p: Summary
  current: boolean
  onOpen: () => void
  onPin: () => void
  onRemove: () => void
  onEdit: () => void
}) {
  const { toast } = useToast()
  const menu = (
    <span className="hub-card-menu" onClick={(e) => e.stopPropagation()}>
      <Menu
        items={[
          !p.missing && !p.error ? { label: 'Editar proyecto…', icon: <I.edit size={15} />, run: onEdit } : null,
          !p.missing ? { label: p.pinned ? 'Desfijar' : 'Fijar arriba', icon: <I.pin size={15} />, run: onPin } : null,
          {
            label: 'Copiar ruta',
            icon: <I.copy size={15} />,
            run: () => void navigator.clipboard?.writeText(p.path).then(() => toast('Ruta copiada.')),
          },
          { label: 'Quitar de la lista', icon: <I.trash size={15} />, danger: true, run: onRemove },
        ]}
      />
    </span>
  )
  if (p.missing || p.error)
    return (
      <div className="hub-card missing">
        <div className="hub-card-top">
          <span className="project-icon muted-icon">?</span>
          <span className="grow">
            <strong>{p.name}</strong>
            <small className="mono ellipsis">{p.path}</small>
          </span>
          {menu}
        </div>
        <p className="small muted">{p.missing ? 'No se encuentra la carpeta: puede que la hayas movido o borrado.' : p.error}</p>
      </div>
    )
  const g = p.git
  const sp = p.sprint
  const asset = (f: string) => `/api/hub/asset?project=${encodeURIComponent(p.path)}&file=${encodeURIComponent(f)}`
  const look = p.appearance ?? {}
  const cover = look.cover && look.cover !== 'none' ? look.cover : undefined
  const pct = sp?.total ? Math.round((sp.done / sp.total) * 100) : 0
  return (
    <div
      role="button"
      tabIndex={0}
      className={'hub-card' + (current ? ' current' : '') + (cover ? ' with-cover' : '')}
      style={look.accent ? ({ '--card-accent': look.accent } as React.CSSProperties) : undefined}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onOpen()}
      title={'Abrir ' + p.name}
    >
      {cover && <div className={'hub-cover' + coverClass(cover)} style={coverStyle(cover, asset)} />}
      <div className="hub-card-top">
        <ProjectIcon a={look} name={p.name} code={p.key} size={36} asset={asset} />
        <span className="grow">
          <strong>
            {p.name} {p.pinned && <I.pin size={13} className="pinned" />}
          </strong>
          <small className="mono ellipsis" title={p.path}>
            {p.path}
          </small>
        </span>
        {current && <span className="pill-soft ok">abierto</span>}
        {menu}
      </div>
      {p.description && <p className="hub-desc">{p.description}</p>}
      {!!p.repos?.length && (
        <div className="hub-repos" onClick={(e) => e.stopPropagation()}>
          {p.repos.map((r) => {
            const web = repoWebUrl(r.url)
            const chip = (
              <>
                <I.repo size={11} /> {r.name}
              </>
            )
            return web ? (
              <a key={r.id} className="label-chip repo-chip" style={{ '--c': r.color } as React.CSSProperties} href={web} target="_blank" rel="noreferrer" title={[r.description, r.url].filter(Boolean).join('\n')}>
                {chip}
              </a>
            ) : (
              <span key={r.id} className="label-chip repo-chip" style={{ '--c': r.color } as React.CSSProperties} title={r.description}>
                {chip}
              </span>
            )
          })}
        </div>
      )}
      <div className="hub-stats">
        <span>
          <b>{p.open}</b> abiertas
        </span>
        <span className={p.mine ? 'accent' : ''}>
          <b>{p.mine}</b> tuyas
        </span>
        <span>
          <b>{p.inProgress}</b> en curso
        </span>
        {!!p.overdue && (
          <span className="danger">
            <b>{p.overdue}</b> vencidas
          </span>
        )}
      </div>
      {sp ? (
        <div className="hub-sprint">
          <span className="ellipsis">{sp.name}</span>
          <span className="hub-bar">
            <span style={{ width: pct + '%' }} />
          </span>
          <span className="muted small">
            {sp.done}/{sp.total}
          </span>
        </div>
      ) : (
        <div className="hub-sprint muted small">Sin sprint activo</div>
      )}
      <div className="hub-card-foot">
        {g ? (
          <span className={'hub-git' + (g.behind ? ' behind' : '')} title={g.remote ? 'Rama de Git' : 'Rama de Git (sin remoto)'}>
            <I.git size={13} /> <span className="mono">{g.branch}</span>
            {g.changes > 0 && <span className="warn">●{g.changes}</span>}
            {g.ahead > 0 && <span>↑{g.ahead}</span>}
            {g.behind > 0 && <span className="accent">↓{g.behind}</span>}
          </span>
        ) : (
          <span className="muted small">Sin Git</span>
        )}
        <span className="grow" />
        <span className="muted small">{p.updated ? 'Actividad ' + relTime(p.updated) : 'Sin issues todavía'}</span>
      </div>
    </div>
  )
}

function FolderDialog({
  mode,
  start,
  onClose,
  onPick,
}: {
  mode: Mode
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
  const target = b ? (mode !== 'scan' && folder.trim() ? join(b.path, folder.trim()) : b.path) : ''
  const title = { open: 'Abrir proyecto', create: 'Crear proyecto', demo: 'Crear proyecto de ejemplo', scan: 'Buscar proyectos en una carpeta' }[mode]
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
            {mode === 'open' ? 'Abrir' : mode === 'scan' ? 'Buscar aquí' : 'Crear'}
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
          {(mode === 'create' || mode === 'demo') && (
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

const PALETTE = ['#2f6fed', '#14a37f', '#d9822b', '#9b51e0', '#e0457b', '#0ea5b7']
const slugId = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** Editar desde el panel: nombre, descripción y repositorios (proyectos de código) del tablero. */
function ProjectEditDialog({ p, onClose, onSaved }: { p: Summary; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const { toast } = useToast()
  const [name, setName] = useState(p.name)
  const [description, setDescription] = useState(p.description ?? '')
  const [repos, setRepos] = useState<(Repo & { isNew?: boolean })[]>(p.repos ?? [])
  const [busy, setBusy] = useState(false)
  const setRepo = (k: number, patch: Partial<Repo>) => setRepos((rs) => rs.map((r, i) => (i === k ? { ...r, ...patch } : r)))
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api('hub', 'POST', { action: 'edit', path: p.path, name, description, repos: repos.map(({ isNew: _n, ...r }) => r) })
      toast('Proyecto guardado.')
      await onSaved()
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title={'Editar ' + p.name}
      onClose={onClose}
      width={720}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="hub-edit" className="btn btn-primary" disabled={busy || !name.trim()}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <form id="hub-edit" className="hub-edit" onSubmit={(e) => void save(e)}>
        <label>
          Nombre
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </label>
        <label>
          Descripción
          <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="De qué va este proyecto" />
        </label>
        <div className="hub-edit-repos">
          <div className="row">
            <strong className="grow">Repositorios</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setRepos((rs) => [...rs, { id: 'repo-' + (rs.length + 1), name: '', color: PALETTE[rs.length % PALETTE.length], isNew: true }])}
            >
              <I.plus size={14} /> Añadir
            </button>
          </div>
          <p className="muted small">Los proyectos de código que se gestionan en este tablero. Cada issue puede afectar a uno o a varios.</p>
          {!repos.length && <p className="muted small">Sin repositorios todavía.</p>}
          {repos.map((r, k) => (
            <div key={k} className="hub-repo-row">
              <input type="color" value={r.color} onChange={(e) => setRepo(k, { color: e.target.value })} aria-label="Color" />
              <input
                value={r.name}
                placeholder="Nombre (API, Web…)"
                required
                onChange={(e) => setRepo(k, { name: e.target.value, ...(r.isNew ? { id: slugId(e.target.value) || r.id } : {}) })}
                aria-label="Nombre del repositorio"
              />
              <input className="mono" value={r.url ?? ''} placeholder="https://github.com/org/repo" onChange={(e) => setRepo(k, { url: e.target.value || undefined })} aria-label="URL" />
              <input value={r.description ?? ''} placeholder="Descripción" onChange={(e) => setRepo(k, { description: e.target.value || undefined })} aria-label="Descripción" />
              <button type="button" className="icon-button" onClick={() => setRepos((rs) => rs.filter((_, i) => i !== k))} aria-label={'Quitar ' + (r.name || 'repositorio')}>
                <I.trash size={15} />
              </button>
            </div>
          ))}
        </div>
      </form>
    </Modal>
  )
}
