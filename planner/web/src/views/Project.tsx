// Páginas del día a día del proyecto: sprints, equipo, repositorios, plantillas y vistas.
// La edición reutiliza los editores de Ajustes; aquí se ve el estado y se llega rápido al trabajo.
import { useEffect, useState } from 'react'
import { Markdown } from '../ui'
import { api } from '../api'
import { useCounts, useIssues } from '../data'
import { I } from '../icons'
import { repoWebUrl, RepoUse } from '../repos'
import { fmtDate, today, useParam, useProject, useRouter } from '../state'
import { Avatar, Empty, Menu, Progress, useConfirm } from '../ui'
import { CompleteSprint } from './Board'
import { SprintForm } from './Backlog'
import { Settings, Templates } from './Settings'
import type { Issue, Sprint } from '../../../src/types'

const q = (s: string) => '/issues?q=' + encodeURIComponent(s)

function Head({ title, sub, children }: { title: string; sub: string; children?: React.ReactNode }) {
  return (
    <div className="view-head">
      <div>
        <h1>{title}</h1>
        <p className="view-sub">{sub}</p>
      </div>
      {children && <div className="view-actions">{children}</div>}
    </div>
  )
}

/** Página propia (Sprints) o sección de Ajustes (Equipo, Repositorios, Plantillas, Vistas). */
function Frame({ title, sub, actions, inSettings, children }: { title: string; sub: string; actions?: React.ReactNode; inSettings?: boolean; children: React.ReactNode }) {
  if (inSettings)
    return (
      <div className="settings-page">
        <div className="settings-page-head">
          <p className="muted">{sub}</p>
          {actions}
        </div>
        {children}
      </div>
    )
  return (
    <div className="view page-view">
      <Head title={title} sub={sub}>
        {actions}
      </Head>
      {children}
    </div>
  )
}

/** Botón para mostrar u ocultar el editor de la lista (los mismos de Ajustes). */
function EditToggle({ open, onToggle, label }: { open: boolean; onToggle: () => void; label: string }) {
  return (
    <button type="button" className={'btn' + (open ? ' btn-primary' : '')} onClick={onToggle} aria-pressed={open}>
      <I.edit size={15} /> {open ? 'Cerrar edición' : label}
    </button>
  )
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3)

function SprintRanking({id}: {id: string}) {
  const [result, setResult] = useState<{ranking: { member: string; points: number }[]; reconstructed: boolean}>()
  const [error, setError] = useState('')
  const P = useProject()
  useEffect(() => {
    let current = true
    api<{id: string; ranking: {member: string; points: number}[]; reconstructed: boolean}[]>('sprints/rankings').then(rows => {
      if (current) setResult(rows.find(row => row.id === id))
    }).catch(e => { if (current) setError(e.message) })
    return () => { current = false }
  }, [id, P.version])
  return <section><h2>Ranking del sprint</h2>{error && <p role="alert">{error}</p>}
    {result && <>{result.reconstructed && <p className="muted">Reconstruido con las issues disponibles actualmente.</p>}
    {result.ranking.length ? <ol>{result.ranking.map(r => <li key={r.member}>{P.config.members.find(m => m.id === r.member)?.name ?? r.member} · {r.points} puntos</li>)}</ol> : <p>Sin puntos asignados.</p>}</>}
  </section>
}

export function SprintsPage({ onCreate }: { onCreate: (d: Partial<Issue>) => void }) {
  const P = useProject()
  const { go } = useRouter()
  const [editing, setEditing] = useState<Sprint | 'new' | null>(null)
  const [starting, setStarting] = useState<Sprint | null>(null)
  const [completing, setCompleting] = useState<Sprint | null>(null)
  const [confirm, confirmNode] = useConfirm()
  const all = useCounts('', 'sprint', true, true)
  const done = useCounts('is:done', 'sprint', true, true)
  const active = P.sprints.filter((s) => s.state === 'active')
  const planned = P.sprints.filter((s) => s.state === 'planned').sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999'))
  const closed = P.sprints.filter((s) => s.state === 'closed').sort((a, b) => (b.closed ?? b.end ?? '').localeCompare(a.closed ?? a.end ?? ''))
  const backlog = all['']?.count ?? 0

  const [detailId, setDetailId] = useParam('detalle')
  if (detailId) {
    const sprint = P.sprints.find(s => s.id === detailId)
    const total = all[detailId]?.count ?? 0
    return <div className="view page-view">
      <button className="btn btn-ghost" onClick={() => go('/sprints')}>Volver a Sprints</button>
      {sprint ? <>
        <Head title={sprint.name} sub={{ active: 'Activo', planned: 'Planificado', closed: 'Cerrado' }[sprint.state]}>
          <button className="btn" onClick={() => setEditing(sprint)}>Editar sprint</button>
          <button className="btn" onClick={() => go(q('sprint:' + sprint.id))}>Ver issues</button>
        </Head>
        <dl className="props wide">
          <dt>Inicio</dt><dd>{sprint.start ? fmtDate(sprint.start) : 'Sin definir'}</dd>
          <dt>Fin</dt><dd>{sprint.end ? fmtDate(sprint.end) : 'Sin definir'}</dd>
          <dt>Progreso</dt><dd>{done[detailId]?.count ?? 0} de {total} issues completadas</dd>
        </dl>
        {sprint.state === 'closed' && <SprintRanking key={sprint.id} id={sprint.id} />}
        <h2>Descripción detallada</h2>
        <Markdown text={sprint.body ?? ''} empty={<p className="muted">Sin descripción.</p>} />
        {editing && <SprintForm sprint={sprint} onClose={() => setEditing(null)} />}
      </> : <p>Sprint no encontrado.</p>}
    </div>
  }

  const card = (s: Sprint) => {
    const hasActive = active.some(a => a.board === s.board)
    const t = all[s.id] ?? { count: 0, points: 0 }
    const d = done[s.id] ?? { count: 0, points: 0 }
    const now = today()
    const left = s.state === 'active' && s.end ? daysBetween(now, s.end) : null
    return (
      <article key={s.id} className={'sprint-card state-' + s.state}>
        <header>
          <I.sprint size={16} />
          <h3 className="grow ellipsis">
            <button type="button" className="link-plain" onClick={() => setDetailId(s.id, false)}>
              {s.name}
            </button>
          </h3>
          {s.state === 'active' && <span className="pill-soft ok">Activo</span>}
          {s.state === 'planned' && <span className="pill-soft">Planificado</span>}
          {s.state === 'closed' && <span className="pill-soft">Cerrado</span>}
          <Menu
            items={[
              { label: 'Editar sprint', icon: <I.edit size={15} />, run: () => setEditing(s) },
              { label: 'Añadir issue', icon: <I.plus size={15} />, run: () => onCreate({ sprint: s.id }) },
              s.state !== 'active'
                ? {
                    label: 'Eliminar sprint',
                    icon: <I.trash size={15} />,
                    danger: true,
                    run: async () => {
                      if (await confirm(`Se eliminará ${s.name}. Sus ${t.count} issues volverán al backlog.`)) await P.run(() => api('sprints/' + s.id, 'DELETE'), 'Sprint eliminado.')
                    },
                  }
                : null,
            ]}
          />
        </header>
        <p className="muted small">
          {!!P.config.boards?.length && <>{s.board ?? P.config.key} · </>}{s.start ? `${fmtDate(s.start)} – ${fmtDate(s.end)}` : 'Sin fechas'}
          {left !== null && (left >= 0 ? ` · quedan ${left} ${left === 1 ? 'día' : 'días'}` : ` · terminó hace ${-left} ${left === -1 ? 'día' : 'días'}`)}
          {s.state === 'closed' && s.closed ? ` · cerrado el ${fmtDate(s.closed.slice(0, 10))}` : ''}
        </p>
        <div className="sprint-stats">
          {t.count ? <Progress done={d.count} total={t.count} /> : <span className="muted small">Sin issues todavía</span>}
          {t.points > 0 && (
            <span className="muted small nowrap" title="Puntos completados de los comprometidos">
              {d.points} / {t.points} pts
            </span>
          )}
        </div>
        <footer>
          <button className="btn btn-sm" onClick={() => setDetailId(s.id, false)}>Ver detalle</button>
          <button type="button" className="btn btn-sm" onClick={() => go(q('sprint:' + s.id))}>
            Ver issues
          </button>
          {s.state === 'active' && (
            <button type="button" className="btn btn-sm" onClick={() => go('/board')}>
              Tablero
            </button>
          )}
          {s.state !== 'closed' && (
            <button type="button" className="btn btn-sm" onClick={() => go('/backlog')}>
              Planificar
            </button>
          )}
          <span className="grow" />
          {s.state === 'planned' && (
            <button type="button" className="btn btn-sm btn-primary" disabled={hasActive} title={hasActive ? 'Ya hay un sprint activo' : ''} onClick={() => setStarting(s)}>
              Iniciar
            </button>
          )}
          {s.state === 'active' && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setCompleting(s)}>
              Completar
            </button>
          )}
        </footer>
      </article>
    )
  }
  const group = (title: string, list: Sprint[]) =>
    list.length > 0 && (
      <section className="page-group">
        <h2>
          {title} <span className="muted small">{list.length}</span>
        </h2>
        <div className="card-grid">{list.map(card)}</div>
      </section>
    )
  return (
    <div className="view page-view">
      <Head title="Sprints" sub={`${backlog} issues en el backlog, sin sprint.`}>
        <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
          <I.plus size={15} /> Nuevo sprint
        </button>
      </Head>
      {!P.sprints.length ? (
        <Empty icon={<I.sprint size={28} />} title="Todavía no hay sprints">
          Crea uno y planifícalo arrastrando issues desde el backlog.
        </Empty>
      ) : (
        <>
          {group('En curso', active)}
          {group('Planificados', planned)}
          {group('Cerrados', closed)}
        </>
      )}
      {editing && <SprintForm sprint={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {starting && <SprintForm sprint={starting} start onClose={() => setStarting(null)} />}
      {completing && <CompleteSprint sprint={completing} onClose={() => setCompleting(null)} />}
      {confirmNode}
    </div>
  )
}

export function TeamPage({ inSettings }: { inSettings?: boolean }) {
  // Dentro de Necodemicon el equipo es uno solo, el del proyecto.
  const managed = document.documentElement.dataset.standalone === 'true'
  const P = useProject()
  const { go } = useRouter()
  const [edit, setEdit] = useState(false)
  const open = useCounts('is:open', 'assignee')
  const doing = useCounts('is:doing', 'assignee')
  const overdue = useCounts('is:overdue', 'assignee')
  const sprint = useCounts('is:open sprint:active', 'assignee', P.sprints.some((s) => s.state === 'active'))
  const n = (r: Record<string, { count: number }>, k: string) => r[k]?.count ?? 0
  const stat = (label: string, value: number, query: string, tone = '') => (
    <button type="button" className={'stat ' + tone} onClick={() => go(q(query))} disabled={!value}>
      <strong>{value}</strong>
      <span>{label}</span>
    </button>
  )
  return (
    <Frame
      inSettings={inSettings}
      title="Equipo"
      sub={`Personas del proyecto y su trabajo pendiente. Tú eres ${P.user}.${managed ? ' El equipo es el mismo que el de Necodemicon: se cambia en el perfil del proyecto.' : ''}`}
      actions={managed ? undefined : <EditToggle open={edit} onToggle={() => setEdit(!edit)} label="Editar personas" />}
    >
      {edit && <Settings tab="members" embedded />}
      <div className="card-grid">
        {P.config.members.map((m) => (
          <article key={m.id} className={'person-card' + (m.id === P.me ? ' me' : '')}>
            <header>
              <Avatar id={m.id} size={40} />
              <div className="grow ellipsis">
                <h3 className="ellipsis">
                  {m.name}
                  {m.id === P.me && <span className="pill-soft">Tú</span>}
                </h3>
                <span className="muted small ellipsis">{m.email ?? m.id}</span>
              </div>
            </header>
            <div className="stats">
              {stat('abiertas', n(open, m.id), `assignee:${m.id} is:open`)}
              {stat('en curso', n(doing, m.id), `assignee:${m.id} is:doing`)}
              {stat('en el sprint', n(sprint, m.id), `assignee:${m.id} is:open sprint:active`)}
              {stat('vencidas', n(overdue, m.id), `assignee:${m.id} is:overdue`, n(overdue, m.id) ? 'danger' : '')}
            </div>
          </article>
        ))}
        <article className="person-card unassigned">
          <header>
            <span className="avatar-empty">
              <I.user size={20} />
            </span>
            <div className="grow">
              <h3>Sin asignar</h3>
              <span className="muted small">Trabajo que nadie ha cogido</span>
            </div>
          </header>
          <div className="stats">
            {stat('abiertas', n(open, ''), 'is:unassigned is:open')}
            {stat('en el sprint', n(sprint, ''), 'is:unassigned is:open sprint:active')}
            {stat('vencidas', n(overdue, ''), 'is:unassigned is:overdue', n(overdue, '') ? 'danger' : '')}
          </div>
        </article>
      </div>
    </Frame>
  )
}

export function ReposPage({ inSettings }: { inSettings?: boolean }) {
  const P = useProject()
  const { go } = useRouter()
  const repos = P.config.repos ?? []
  const [edit, setEdit] = useState(!repos.length)
  return (
    <Frame
      inSettings={inSettings}
      title="Repositorios"
      sub="Proyectos de código que se gestionan desde este tablero. Una issue puede afectar a varios."
      actions={<EditToggle open={edit} onToggle={() => setEdit(!edit)} label="Editar repositorios" />}
    >
      {edit && <Settings tab="repos" embedded />}
      {!repos.length && !edit ? (
        <Empty icon={<I.repo size={28} />} title="Sin repositorios">
          Añade los repositorios de código del proyecto para marcar a cuáles afecta cada issue.
        </Empty>
      ) : (
        <div className="card-grid">
          {repos.map((r) => {
            const web = repoWebUrl(r.url)
            return (
              <article key={r.id} className="repo-card" style={{ '--c': r.color } as React.CSSProperties}>
                <header>
                  <span className="repo-dot" />
                  <h3 className="grow ellipsis">{r.name}</h3>
                  {web && (
                    <a className="icon-button" href={web} target="_blank" rel="noreferrer" title="Abrir en la web" aria-label={'Abrir ' + r.name + ' en la web'}>
                      <I.external size={15} />
                    </a>
                  )}
                </header>
                {r.description && <p className="muted small">{r.description}</p>}
                {r.url && <code className="small ellipsis block">{r.url}</code>}
                <footer>
                  <RepoUse id={r.id} />
                  <span className="grow" />
                  <button type="button" className="btn btn-sm" onClick={() => go(q(`repo:${r.id} is:open`))}>
                    Ver issues
                  </button>
                </footer>
              </article>
            )
          })}
        </div>
      )}
    </Frame>
  )
}

export function TemplatesPage({ onCreate, inSettings }: { onCreate: (d: Partial<Issue> & { template?: string }) => void; inSettings?: boolean }) {
  return (
    <Frame inSettings={inSettings} title="Plantillas" sub="Puntos de partida para issues que se repiten: bugs, investigaciones, despliegues…">
      <Templates onUse={(template) => onCreate({ template })} />
    </Frame>
  )
}

function ViewCard({ v }: { v: { id: string; name: string; query: string } }) {
  const { go } = useRouter()
  const found = useIssues(v.query, { pageSize: 1 })
  return (
    <article className="view-card">
      <header>
        <I.filter size={16} />
        <h3 className="grow ellipsis">
          <button type="button" className="link-plain" onClick={() => go(q(v.query))}>
            {v.name}
          </button>
        </h3>
        <span className="view-count" title="Issues que cumplen la vista">
          {found.label}
        </span>
      </header>
      <code className="small ellipsis block">{v.query}</code>
      <footer>
        <span className="grow" />
        <button type="button" className="btn btn-sm" onClick={() => go('/board?q=' + encodeURIComponent(v.query))}>
          Tablero
        </button>
        <button type="button" className="btn btn-sm" onClick={() => go('/backlog?q=' + encodeURIComponent(v.query))}>
          Backlog
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => go(q(v.query))}>
          Abrir
        </button>
      </footer>
    </article>
  )
}

export function ViewsPage({ inSettings }: { inSettings?: boolean }) {
  const P = useProject()
  const [edit, setEdit] = useState(!P.config.views.length)
  return (
    <Frame
      inSettings={inSettings}
      title="Vistas"
      sub="Filtros guardados. Ábrelos como lista, en el tablero o en el backlog. También están en el selector «Vistas» de esas páginas."
      actions={<EditToggle open={edit} onToggle={() => setEdit(!edit)} label="Editar vistas" />}
    >
      {edit && <Settings tab="views" embedded />}
      {!P.config.views.length && !edit ? (
        <Empty icon={<I.filter size={28} />} title="Todavía no hay vistas">
          Guarda un filtro desde la lista de issues o créalo aquí con «Editar vistas».
        </Empty>
      ) : (
        <div className="card-grid">
          {P.config.views.map((v) => (
            <ViewCard key={v.id} v={v} />
          ))}
        </div>
      )}
    </Frame>
  )
}
