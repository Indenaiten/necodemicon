import { authNeedOf, GitAuthDialog, type AuthNeed } from './gitauth'
import { Fragment, StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './app.css'
import { api } from './api'
import { at } from './base'
import { useCounts } from './data'
import { applyAppearance, coverClass, coverStyle, modeKey, ProjectIcon, restoreAppearance, storedMode } from './appearance'
import { CreateIssue } from './create'
import { I } from './icons'
import { IssueView } from './issue'
import { ProjectProvider, relTime, Router, Toasts, useLocalStorage, useLookups, useParam, useProject, useRouter, useToast } from './state'
import { Avatar, Kbd, Modal, Popover, Progress, ToastRegion, TypeIcon } from './ui'
import { Activity } from './views/Activity'
import { Brief } from './views/Brief'
import { Files } from './views/Files'
import { Backlog } from './views/Backlog'
import { Workspaces, WorkspaceFilter } from './boards'
import { Board } from './views/Board'
import { Issues } from './views/Issues'
import { Launcher } from './views/Launcher'
import { Reports } from './views/Reports'
import { Roadmap } from './views/Roadmap'
import { Settings } from './views/Settings'
import { SprintsPage } from './views/Project'
import { Changelog } from './views/Changelog'
import { Profile } from './views/Profile'
import { repoWebUrl } from './repos'
import { embedded, hostTheme, onHost, onlyCreate, tellHost } from './embed'
import type { Config, Issue, SearchResult } from '../../src/types'

// Última apariencia usada, antes del primer render (sin parpadeos)
restoreAppearance()

const assetUrl = (f: string) => at('/api/assets/' + encodeURIComponent(f))

const standalone = document.documentElement.dataset.standalone === 'true'
const NAV = [
  ['/brief', 'Proyecto', I.folderOpen, 'd'],
  ['/workspaces', 'Tableros', I.layers, 'w'],
  ['/board', 'Tablero', I.board, 'b'],
  ['/backlog', 'Backlog', I.backlog, 'l'],
  ['/issues', 'Issues', I.list, 'i'],
  ['/sprints', 'Sprints', I.sprint, 'p'],
  ['/roadmap', 'Roadmap', I.roadmap, 'r'],
  ['/reports', 'Informes', I.chart, 'm'],
  ['/files', 'Archivos', I.paperclip, 'f'],
  ['/activity', 'Actividad', I.activity, 'a'],
] as const
/** Lo normal es un tablero por proyecto: la página de tableros solo sale si de antes hay más. */
const navOf = (config: Config) => NAV.filter(([href]) => href !== '/workspaces' || (config.boards?.length ?? 0) > 0)
/** Antiguas secciones de Ajustes que ahora tienen página propia. */
const MOVED: Record<string, string> = { '/team': '/settings/members', '/repos': '/settings/repos', '/templates': '/settings/templates', '/views': '/settings/views' }

function Shell() {
  const P = useProject()
  const { route, go } = useRouter()
  const [selected, setSelected] = useParam('selected')
  const [create, setCreate] = useState<Partial<Issue> | null>(null)
  const [palette, setPalette] = useState(false)
  const [help, setHelp] = useState(false)
  const [collapsed, setCollapsed] = useLocalStorage('neco-sidebar', false)
  const mobileMenu = useRef<HTMLDialogElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = () => mobileMenu.current?.close()
  const openMenu = () => {
    mobileMenu.current?.showModal()
    setMenuOpen(true)
  }
  useEffect(() => {
    const viewport = matchMedia('(max-width: 700px)')
    const resize = () => { if (!viewport.matches) mobileMenu.current?.close() }
    viewport.addEventListener('change', resize)
    return () => viewport.removeEventListener('change', resize)
  }, [])
  // Apariencia del proyecto; el botón de la luna solo cambia el modo en este navegador.
  const look = P.config.appearance
  const [override, setOverride] = useState(() => hostTheme ?? storedMode(P.root))
  const [theme, setTheme] = useState<'light' | 'dark'>('dark')
  useEffect(() => {
    setTheme(applyAppearance(look, override))
    if (look.mode === 'auto' && !override) {
      const mq = matchMedia('(prefers-color-scheme: dark)')
      const on = () => setTheme(applyAppearance(look, null))
      mq.addEventListener('change', on)
      return () => mq.removeEventListener('change', on)
    }
  }, [look, override])
  useEffect(() => {
    const reset = () => setOverride(null)
    addEventListener('neco:mode-reset', reset)
    return () => removeEventListener('neco:mode-reset', reset)
  }, [])
  // Dentro del panel de Necodemicon, el tema y la dirección los lleva él.
  useEffect(() => onHost({ theme: setOverride, go }), [go])
  useEffect(() => tellHost({ type: 'route', path: route.path + location.search }), [route])
  const toggleTheme = useCallback(() => {
    const t = theme === 'dark' ? 'light' : 'dark'
    if (embedded) return tellHost({ type: 'theme', theme: t })
    try {
      localStorage.setItem(modeKey(P.root), t)
    } catch {}
    setOverride(t)
  }, [theme, P.root])
  const path = route.path === '/' ? '/board' : MOVED[route.path] ?? route.path
  useEffect(() => {
    if (route.path === '/') go('/board', true)
    else if (MOVED[route.path]) go(MOVED[route.path], true)
  }, [route.path, go])
  useEffect(() => {
    document.title = P.config.name + ' · Planner'
  }, [P.config.name])
  // Referencias a issues dentro del Markdown
  useEffect(() => {
    const on = (e: Event) => setSelected((e as CustomEvent<string>).detail, false)
    addEventListener('neco:open-issue', on)
    return () => removeEventListener('neco:open-issue', on)
  }, [setSelected])

  // Atajos de teclado
  const pending = useRef('')
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (mobileMenu.current?.open || document.querySelector('.workspace-dialog[open]')) return
      const t = e.target as HTMLElement
      const typing = t.closest('input, textarea, select, [contenteditable=true]') || document.querySelector('.modal')
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette(true)
        return
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      if (pending.current === 'g') {
        pending.current = ''
        const n = NAV.find((x) => x[3] === e.key)
        if (n) go(n[0])
        if (e.key === 's') go('/settings')
        return
      }
      if (e.key === 'g') {
        pending.current = 'g'
        setTimeout(() => (pending.current = ''), 1200)
      } else if (e.key === 'c') {
        e.preventDefault()
        setCreate({})
      } else if (e.key === '/') {
        const input = document.querySelector<HTMLInputElement>('[data-filter-input]')
        if (input) (e.preventDefault(), input.focus())
      } else if (e.key === '?') setHelp(true)
      else if (e.key === 'Escape' && selected) setSelected(null)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [go, selected, setSelected])

  const activeSprints = P.sprints.filter(s => s.state === 'active')
  const active = activeSprints.length === 1 ? activeSprints[0] : undefined
  const L = useLookups()
  const sprintCounts = useCounts(active ? 'sprint:' + active.id : '', 'status', !!active)
  const sprintTotal = Object.values(sprintCounts).reduce((n, x) => n + x.count, 0)
  const sprintDone = Object.entries(sprintCounts).reduce((n, [k, x]) => n + (L.category(k) === 'done' ? x.count : 0), 0)
  const view = (() => {
    if (path.startsWith('/issue/')) return <IssueView id={decodeURIComponent(path.slice(7))} mode="page" />
    if (path === '/profile') return <Profile />
    if (path.startsWith('/people/')) return <Profile id={decodeURIComponent(path.slice(8))} />
    if (path.startsWith('/settings')) return <Settings tab={path.split('/')[2] ?? 'general'} onCreate={setCreate} />
    switch (path) {
      case '/workspaces':
        return <Workspaces />
      case '/backlog':
        return <Backlog onCreate={setCreate} />
      case '/issues':
        return <Issues />
      case '/roadmap':
        return <Roadmap onCreate={setCreate} />
      case '/reports':
        return <Reports />
      case '/activity':
        return <Activity />
      case '/files':
        return <Files />
      case '/projects':
        if (!standalone) return <Launcher embedded />
      case '/brief':
        return <div className="view project-page"><header className="project-heading"><ProjectIcon a={look} name={P.config.name} code={P.config.key} asset={assetUrl} /><div><h1>Proyecto</h1><p>{P.config.name}</p></div></header><Brief /></div>
      case '/changelog':
        return <Changelog />
      case '/sprints':
        return <SprintsPage onCreate={setCreate} />
      default:
        return <Board onCreate={setCreate} />
    }
  })()
  const sidebar = (mobile = false) => {
    const compact = collapsed && !mobile
    const navigate = (href: string) => {
      if (mobile) closeMenu()
      go(href)
    }
    return (
      <>
        <button
          type="button"
          className={'project-switch' + (look.cover && look.cover !== 'none' ? ' with-cover' + coverClass(look.cover) : '')}
          style={coverStyle(look.cover, assetUrl)}
          onClick={() => navigate(standalone ? '/brief' : '/projects')}
          title={standalone ? 'Proyecto' : 'Todos los proyectos'}
        >
          <ProjectIcon a={look} name={P.config.name} code={P.config.key} asset={assetUrl} />
          {!compact && (
            <span className="grow">
              <strong>{P.config.name}</strong>
              <small>Proyecto de software</small>
            </span>
          )}
        </button>
        <div className="sidebar-scroll">
        <nav aria-label="Secciones">
          {navOf(P.config).map(([href, label, Icon, k]) => (
            <a
              key={href}
              href={at(href)}
              aria-current={path === href ? 'page' : undefined}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey) return
                e.preventDefault()
                const q = new URLSearchParams(location.search).get('q')
                navigate(href + (q && ['/board', '/backlog', '/issues'].includes(href) ? '?q=' + encodeURIComponent(q) : ''))
              }}
              title={compact ? label : `${label} (g ${k})`}
            >
              <Icon size={18} />
              {!compact && <span>{label}</span>}
            </a>
          ))}
        </nav>
        {!compact && P.config.views.length > 0 && (
          <div className="nav-views">
            <div className="nav-views-head">
              <span>Vistas</span>
              <button type="button" className="icon-button tiny" title="Gestionar las vistas" aria-label="Gestionar las vistas" onClick={() => navigate('/settings/views')}>
                <I.settings size={12} />
              </button>
            </div>
            {P.config.views.map((v) => {
              const here = path === '/issues' && new URLSearchParams(location.search).get('q') === v.query
              return (
                <a
                  key={v.id}
                  href={at('/issues?q=' + encodeURIComponent(v.query))}
                  aria-current={here ? 'page' : undefined}
                  title={v.query}
                  onClick={(e) => {
                    if (e.ctrlKey || e.metaKey) return
                    e.preventDefault()
                    navigate('/issues?q=' + encodeURIComponent(v.query))
                  }}
                >
                  <I.eye size={15} />
                  <span>{v.name}</span>
                </a>
              )
            })}
          </div>
        )}
        </div>
        {active && !compact && (
          <button type="button" className="sprint-mini" onClick={() => navigate('/sprints')} title="Ver los sprints">
            <span className="muted small">Sprint activo</span>
            <strong>{active.name}</strong>
            <Progress done={sprintDone} total={sprintTotal} />
          </button>
        )}
        <WorkspaceFilter compact={compact} onManage={() => navigate('/workspaces')} />
        <div className="sidebar-foot">
          <a
            href={at('/settings')}
            aria-current={path.startsWith('/settings') ? 'page' : undefined}
            onClick={(e) => (e.preventDefault(), navigate('/settings'))}
            className="foot-link"
            title="Ajustes (g s)"
          >
            <I.settings size={18} />
            {!compact && <span>Ajustes</span>}
          </a>
          {mobile ? <nav aria-label="Cuenta y apariencia">
            <a href={at('/profile')} aria-current={path === '/profile' ? 'page' : undefined} onClick={e => { e.preventDefault(); navigate('/profile') }}>
              <I.user size={18} /> <span>Mi perfil</span>
            </a>
            <a href={at('/changelog')} aria-current={path === '/changelog' ? 'page' : undefined} onClick={e => { e.preventDefault(); navigate('/changelog') }}>
              <I.history size={18} /> <span>Novedades</span>
            </a>
            <button type="button" className="foot-link" onClick={toggleTheme}>
              {theme === 'dark' ? <I.sun size={18} /> : <I.moon size={18} />}
              <span>{theme === 'dark' ? 'Activar tema claro' : 'Activar tema oscuro'}</span>
            </button>
          </nav> : <div className="foot-row">
            <FootMenu collapsed={compact} theme={theme} toggleTheme={toggleTheme} onHelp={() => setHelp(true)} />
            <button
              type="button"
              className="icon-button foot-collapse"
              onClick={() => setCollapsed(!compact)}
              aria-label={compact ? 'Expandir menú' : 'Contraer menú'}
              title={compact ? 'Expandir menú' : 'Contraer menú'}
            >
              {compact ? <I.chevronRight /> : <I.chevronLeft />}
            </button>
          </div>}
        </div>
      </>
    )
  }
  const tab = (href: string, label: string, Icon: (typeof NAV)[number][2], key: string) => (
    <a
      key={href}
      href={at(href)}
      title={`${label} (g ${key})`}
      aria-current={(href === '/settings' ? path.startsWith(href) : path === href) ? 'page' : undefined}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey) return
        e.preventDefault()
        go(href)
      }}
    >
      <Icon size={16} /> <span>{label}</span>
    </a>
  )
  /** Navegación en una fila, para cuando la barra lateral la pone el panel de Necodemicon. */
  const tabs = () => (
    <nav className="embed-nav" aria-label="Secciones del planner">
      {navOf(P.config).filter(([href]) => !['/brief', '/workspaces'].includes(href)).map(([href, label, Icon, k]) => tab(href, label, Icon, k))}
      {navOf(P.config).filter(([href]) => ['/brief', '/workspaces'].includes(href)).map(([href, label, Icon, k]) => tab(href, label, Icon, k))}
      {tab('/settings', 'Ajustes', I.settings, 's')}
      {P.config.views.length > 0 && (
        <select
          aria-label="Vistas guardadas"
          value={path === '/issues' ? P.config.views.find((v) => v.query === route.params.get('q'))?.id ?? '' : ''}
          onChange={(e) => {
            const v = P.config.views.find((x) => x.id === e.target.value)
            if (v) go('/issues?q=' + encodeURIComponent(v.query))
          }}
        >
          <option value="">Vistas…</option>
          {P.config.views.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      )}
    </nav>
  )
  return (
    <div className={'app' + (embedded ? ' embedded' : collapsed ? ' collapsed' : '') + (selected && !path.startsWith('/issue/') ? ' with-panel' : '')}>
      {!embedded && <aside className="sidebar">{sidebar()}</aside>}
      <dialog ref={mobileMenu} id="mobile-navigation" className="mobile-drawer" aria-label="Menú de navegación"
        onClose={() => setMenuOpen(false)} onClick={e => { if (e.target === e.currentTarget) closeMenu() }}>
        <div className="sidebar">
          <div className="mobile-drawer-head">
            <strong>Menú</strong>
            <button type="button" className="icon-button" autoFocus aria-label="Cerrar menú" onClick={closeMenu}><I.close size={20} /></button>
          </div>
          {sidebar(true)}
        </div>
      </dialog>
      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-button mobile-menu-toggle" aria-label="Abrir menú"
            aria-haspopup="dialog" aria-controls="mobile-navigation" aria-expanded={menuOpen} onClick={openMenu}>
            <I.menu size={22} />
          </button>
          <span className="mobile-project-name">{embedded ? 'Planner' : P.config.name}</span>
          {embedded && tabs()}
          <div className="topbar-tools">
            <button type="button" className="search-trigger" aria-label="Buscar tickets, comentarios y personas" onClick={() => setPalette(true)}>
              <I.search size={16} />
              <span className="search-label-desktop">Buscar tickets, comentarios, personas…</span>
              <span className="search-label-mobile">Buscar</span>
              <Kbd>Ctrl K</Kbd>
            </button>
            <SyncButton />
            <button type="button" className="btn btn-primary" onClick={() => setCreate({})}>
              <I.plus size={16} /> Crear
            </button>
          </div>
        </header>
        {P.indexing && (
          <div className="index-banner" role="status">
            <span className="spinner small" /> Indexando el proyecto para búsquedas rápidas:{' '}
            {P.indexing.phase === 'scan' ? 'revisando archivos' : P.indexing.phase === 'parse' ? 'leyendo issues' : 'leyendo historial'} ·{' '}
            {P.indexing.done.toLocaleString('es')} de {P.indexing.total.toLocaleString('es')}
            <span className="index-bar">
              <span style={{ width: (P.indexing.total ? (P.indexing.done / P.indexing.total) * 100 : 0) + '%' }} />
            </span>
          </div>
        )}
        <div className="content">
          <Fragment key={path === '/brief' || path.startsWith('/settings') ? path : P.workspaces.join(',')}>{view}</Fragment>
          {selected && !path.startsWith('/issue/') && (
            <div className="side-panel" role="complementary" aria-label={'Issue ' + selected}>
              <IssueView key={selected} id={selected} mode="panel" onClose={() => setSelected(null)} />
            </div>
          )}
        </div>
      </div>
      {create && <CreateIssue defaults={create} onClose={() => setCreate(null)} />}
      {palette && <Palette onClose={() => setPalette(false)} onCreate={() => (setPalette(false), setCreate({}))} toggleTheme={toggleTheme} />}
      {help && <Shortcuts onClose={() => setHelp(false)} />}
      <ToastRegion />
    </div>
  )
}

function SyncButton() {
  const P = useProject()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [need, setNeed] = useState<AuthNeed | null>(null)
  const [locked, setLocked] = useState(false)
  const g = P.git
  const hasRemote = !!g?.remote
  // Novedades del remoto: al abrir, al volver a la pestaña y cada 3 min (solo con la pestaña visible). Con «recibir
  // automáticamente» (por defecto) trae los cambios con un pull si los hay; si no, solo un fetch para avisar.
  const last = useRef(0)
  const { reloadGit, reload } = P
  const autoPull = P.config.git?.autoPull !== false
  const warned = useRef(false)
  useEffect(() => {
    if (!hasRemote) return
    const tick = (min = 0) => {
      if (document.visibilityState !== 'visible' || Date.now() - last.current < min) return
      last.current = Date.now()
      api<{ pulled?: number; conflict?: boolean }>('git', 'POST', { action: autoPull ? 'autopull' : 'fetch' })
        .then((r) => {
          setLocked(false)
          if (r.pulled) {
            toast(r.pulled === 1 ? 'Recibido 1 cambio del equipo.' : `Recibidos ${r.pulled} cambios del equipo.`)
            void reload()
          }
          if (r.conflict && !warned.current) {
            warned.current = true
            toast('Hay cambios del equipo que chocan con los tuyos: pulsa Sync para resolverlo.', 'error')
          }
          return reloadGit()
        })
        .catch((e) => authNeedOf(e) && setLocked(true))
    }
    tick()
    const t = setInterval(() => tick(150_000), 180_000)
    const v = () => tick(60_000)
    document.addEventListener('visibilitychange', v)
    return () => (clearInterval(t), document.removeEventListener('visibilitychange', v))
  }, [hasRemote, reloadGit, reload, autoPull, toast])
  if (!g) return null
  const n = g.changes.length
  const pending = g.repo && (n > 0 || g.ahead > 0 || g.behind > 0)
  const detail = [
    n > 0 && n + (n === 1 ? ' archivo sin commit' : ' archivos sin commit'),
    g.ahead > 0 && g.ahead + ' por enviar',
    g.behind > 0 && g.behind + ' por recibir',
  ]
    .filter(Boolean)
    .join(' · ')
  const tip = !g.repo
    ? 'Esta carpeta no es un repositorio Git: pulsa para crearlo'
    : `Sincronizar la rama «${g.branch}» (pull + push)\n${detail || 'Todo sincronizado'}${g.remote ? '' : '\nSin remoto «origin»: añádelo en Ajustes → Git'}${locked ? '\nEl remoto pide acceso: pulsa para introducirlo' : ''}`
  const click = async () => {
    setBusy(true)
    try {
      const r = await api<{ output: string }>('git', 'POST', { action: g.repo ? 'sync' : 'init' })
      setLocked(false)
      toast(r.output || 'Hecho.')
    } catch (e) {
      const n = authNeedOf(e)
      if (n) setNeed(n)
      else toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
      last.current = Date.now()
      void P.reloadGit()
      void P.reload()
    }
  }
  const save = async () => {
    setBusy(true)
    try {
      const r = await api<{ output: string }>('git', 'POST', { action: 'commit' })
      toast(r.output || 'Hecho.')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
      void P.reloadGit()
    }
  }
  return (
    <div className={'sync' + (g.behind > 0 ? ' has-updates' : '')}>
      {g.repo && g.branch && <BranchPicker current={g.branch} dirty={n > 0} />}
      {n > 0 && (
        <button type="button" className="btn sync-save" disabled={busy} onClick={() => void save()} title={`${n} ${n === 1 ? 'archivo editado' : 'archivos editados'} fuera de la app, sin commit. Guardar como un commit.`}>
          Guardar {n}
        </button>
      )}
      {need && (
        <GitAuthDialog
          need={need}
          onClose={() => setNeed(null)}
          onSaved={() => {
            setNeed(null)
            void click()
          }}
        />
      )}
      <button type="button" className="btn sync-main" onClick={() => void click()} disabled={busy} title={tip}>
        <I.sync size={16} className={busy ? 'spin' : ''} />
        <span>{busy ? 'Sincronizando…' : 'Sync'}</span>
        {locked && !busy && <I.lock size={13} className="sync-locked" aria-label="El remoto pide acceso" />}
        {pending && (n === 0 || g.ahead > 0 || g.behind > 0) && (
          <span className="git-badge">
            {g.ahead > 0 && <span>↑{g.ahead}</span>}
            {g.behind > 0 && <span className="git-behind">↓{g.behind}</span>}
          </span>
        )}
      </button>
    </div>
  )
}

function BranchPicker({ current, dirty }: { current: string; dirty: boolean }) {
  const P = useProject()
  const { toast } = useToast()
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [list, setList] = useState<{ local: { name: string; at: string }[]; remote: { name: string; at: string }[] } | null>(null)
  const [busy, setBusy] = useState('')
  const [q, setQ] = useState('')
  const open = (e: React.MouseEvent<HTMLElement>) => {
    setEl(e.currentTarget)
    setQ('')
    void api<typeof list>('git/branches').then(setList)
  }
  const go = async (name: string) => {
    setBusy(name)
    try {
      const r = await api<{ output: string }>('git', 'POST', { action: 'checkout', branch: name })
      toast(r.output)
      setEl(null)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy('')
      void P.reloadGit()
      void P.reload()
    }
  }
  const match = (b: { name: string }) => !q || b.name.toLowerCase().includes(q.toLowerCase())
  const row = (b: { name: string; at: string }, remote = false) => (
    <button
      key={b.name}
      type="button"
      role="menuitem"
      className={'picker-item' + (b.name === current ? ' active' : '')}
      disabled={!!busy || b.name === current}
      onClick={() => void go(b.name)}
    >
      <I.git size={14} />
      <span className="grow ellipsis mono">{remote ? b.name.replace(/^[^/]+\//, '') : b.name}</span>
      {b.name === current ? <I.check size={14} /> : <span className="muted small">{busy === b.name ? '…' : relTime(b.at)}</span>}
    </button>
  )
  return (
    <>
      <button type="button" className="btn sync-branch" onClick={open} title={'Rama actual: ' + current + '. Pulsa para cambiar.'}>
        <I.git size={15} />
        <span className="ellipsis mono">{current}</span>
        <I.chevronDown size={14} />
      </button>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={300} align="end">
          <div className="branch-pop" role="menu">
            {!list ? (
              <div className="spinner small" />
            ) : (
              <>
                {list.local.length + list.remote.length > 7 && (
                  <input autoFocus className="branch-search" placeholder="Buscar rama…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar rama" />
                )}
                {dirty && <p className="branch-warn small">Tienes archivos sin commit: pulsa «Guardar» antes de cambiar de rama.</p>}
                <div className="branch-group">Locales</div>
                {list.local.filter(match).map((b) => row(b))}
                {list.remote.filter(match).length > 0 && <div className="branch-group">Solo en el remoto</div>}
                {list.remote.filter(match).map((b) => row(b, true))}
                {list.local.length + list.remote.length <= 1 && <p className="muted small branch-warn">No hay más ramas. Créalas con Git y aparecerán aquí.</p>}
              </>
            )}
          </div>
        </Popover>
      )}
    </>
  )
}

/** Pie del menú: tu avatar abre un menú con el tema, la ayuda, las novedades y los enlaces (en vez de una fila de iconos). */
function FootMenu({ collapsed, theme, toggleTheme, onHelp }: { collapsed: boolean; theme: string; toggleTheme: () => void; onHelp: () => void }) {
  const P = useProject()
  const { go } = useRouter()
  const [el, setEl] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const web = repoWebUrl(P.git?.remote)
  const run = (f: () => void) => () => (setOpen(false), f())
  return (
    <>
      <button
        ref={setEl}
        type="button"
        className={'foot-user' + (open ? ' open' : '')}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={collapsed ? P.user + ' · tema, ayuda y enlaces' : 'Tema, ayuda y enlaces'}
      >
        <Avatar id={P.me} size={26} />
        {!collapsed && (
          <>
            <span className="foot-user-name">{P.user}</span>
            <I.chevronDown size={14} />
          </>
        )}
      </button>
      {open && (
        <Popover anchor={el} onClose={close} width={280}>
          <div className="foot-menu" role="menu">
            <div className="foot-menu-who">
              <Avatar id={P.me} size={32} />
              <span>
                <strong>{P.user}</strong>
                <small className="muted">{P.config.name}</small>
              </span>
            </div>
            <button type="button" role="menuitem" className="picker-item" onClick={run(() => go('/profile'))}>
              <I.user size={16} />
              <span className="picker-label">Mi perfil</span>
            </button>
            <div className="foot-menu-group">Apariencia</div>
            <button type="button" role="menuitemcheckbox" aria-checked={theme === 'dark'} className="picker-item" onClick={toggleTheme}>
              {theme === 'dark' ? <I.moon size={16} /> : <I.sun size={16} />}
              <span className="picker-label">Tema oscuro</span>
              <span className={'mini-switch' + (theme === 'dark' ? ' on' : '')} aria-hidden="true" />
            </button>
            <div className="foot-menu-group">Ayuda</div>
            <button type="button" role="menuitem" className="picker-item" onClick={run(onHelp)}>
              <I.keyboard size={16} />
              <span className="picker-label">Atajos de teclado</span>
              <Kbd>?</Kbd>
            </button>
            <button type="button" role="menuitem" className="picker-item" onClick={run(() => go('/changelog'))}>
              <I.history size={16} />
              <span className="picker-label">Novedades de Necodemicon</span>
            </button>
            <div className="foot-menu-group">Enlaces</div>
            {web ? (
              <a role="menuitem" className="picker-item" href={web} target="_blank" rel="noreferrer" onClick={close}>
                <I.git size={16} />
                <span className="picker-label">Repositorio del proyecto</span>
                <I.external size={13} />
              </a>
            ) : (
              <button type="button" role="menuitem" className="picker-item" disabled title="Añade el remoto en Ajustes → Git y GitHub">
                <I.git size={16} />
                <span className="picker-label">Repositorio del proyecto</span>
                <small className="muted">sin remoto</small>
              </button>
            )}
            <a role="menuitem" className="picker-item" href="https://github.com/Indenaiten/necodemicon" target="_blank" rel="noreferrer" onClick={close}>
              <I.logo size={16} />
              <span className="picker-label">Necodemicon en GitHub</span>
              <I.external size={13} />
            </a>
          </div>
        </Popover>
      )}
    </>
  )
}

type PaletteTab = 'all' | 'issues' | 'comments' | 'people'
type PaletteItem = { key: string; group: Exclude<PaletteTab, 'all'> | 'actions' | 'recent'; run: () => void; node: React.ReactNode }
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const wordsOf = (q: string) =>
  q
    .replace(/(^|\s)-?\w+:("[^"]*"|\S+)/g, ' ')
    .split(/[^\p{L}\p{N}-]+/u)
    .map(fold)
    .filter(Boolean)

/** Resalta las palabras buscadas (sin distinguir mayúsculas ni tildes). */
function Hl({ text, words }: { text: string; words: string[] }) {
  if (!words.length || !text) return <>{text}</>
  const chars = [...text]
  const folded = chars.map((c) => fold(c)[0] ?? c)
  const mark = new Array(chars.length).fill(false)
  const flat = folded.join('')
  for (const w of words) {
    // Solo cuenta si la palabra empieza ahí (igual que la búsqueda: por prefijo de palabra).
    for (let k = flat.indexOf(w); k >= 0; k = flat.indexOf(w, k + 1)) {
      if (k > 0 && /[\p{L}\p{N}]/u.test(flat[k - 1])) continue
      for (let j = k; j < k + w.length && j < mark.length; j++) mark[j] = true
    }
  }
  const out: React.ReactNode[] = []
  let k = 0
  while (k < chars.length) {
    let j = k
    while (j < chars.length && mark[j] === mark[k]) j++
    const part = chars.slice(k, j).join('')
    out.push(mark[k] ? <mark key={k}>{part}</mark> : part)
    k = j
  }
  return <>{out}</>
}

function Palette({ onClose, onCreate, toggleTheme }: { onClose: () => void; onCreate: () => void; toggleTheme: () => void }) {
  const P = useProject()
  const { go } = useRouter()
  const [, setSelected] = useParam('selected')
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<PaletteTab>('all')
  const [active, setActive] = useState(0)
  const [res, setRes] = useState<{ q: string; r: SearchResult } | null>(null)
  const [recent, setRecent] = useState<Issue[]>([])
  const seq = useRef(0)
  const listRef = useRef<HTMLDivElement>(null)
  const query = q.trim()
  const words = useMemo(() => wordsOf(query), [query])
  // Sin texto: lo último que se ha tocado.
  useEffect(() => {
    if (P.large) void P.query('', { limit: 6, sort: 'updated' }).then((r) => setRecent(r.items))
    else setRecent([...P.issues].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 6))
  }, [P.large, P.issues, P.query])
  // Con texto: el servidor busca en issues (título, descripción, checklist, campos, etiquetas y comentarios), comentarios y personas.
  useEffect(() => {
    if (!query) return setRes(null)
    const n = ++seq.current
    const t = setTimeout(
      () =>
        void api<SearchResult>('search?limit=50&q=' + encodeURIComponent([P.workspaces.length ? 'board:' + P.workspaces.join(',') : '', query].join(' ').trim()))
          .then((r) => n === seq.current && setRes({ q: query, r }))
          .catch(() => n === seq.current && setRes({ q: query, r: { issues: { total: 0, items: [] }, comments: { total: 0, items: [] }, people: [] } })),
      110,
    )
    return () => clearTimeout(t)
  }, [query, P.workspaces])
  const loading = !!query && res?.q !== query
  const r = res?.r
  const cmds = useMemo(
    () => [
      { label: 'Crear issue', hint: 'C', icon: <I.plus size={16} />, run: onCreate },
      ...navOf(P.config).map(([href, label, Icon, k]) => ({ label: 'Ir a ' + label, hint: 'G ' + k.toUpperCase(), icon: <Icon size={16} />, run: () => go(href) })),
      { label: 'Ir a Ajustes', hint: 'G S', icon: <I.settings size={16} />, run: () => go('/settings') },
      { label: 'Mi perfil', hint: '', icon: <I.user size={16} />, run: () => go('/profile') },
      { label: 'Novedades de Necodemicon (changelog)', hint: '', icon: <I.history size={16} />, run: () => go('/changelog') },
      ...(!standalone ? [{ label: 'Cambiar de proyecto', hint: '', icon: <I.folderOpen size={16} />, run: () => go('/projects') }] : []),
      { label: 'Cambiar tema claro/oscuro', hint: '', icon: <I.moon size={16} />, run: toggleTheme },
      ...P.config.views.map((v) => ({ label: 'Vista: ' + v.name, hint: v.query, icon: <I.eye size={16} />, run: () => go('/issues?q=' + encodeURIComponent(v.query)) })),
    ],
    [P.config.views, go, onCreate, toggleTheme],
  )
  const issueItem = (i: Issue): PaletteItem => ({
    key: 'i' + i.id,
    group: 'issues',
    run: () => setSelected(i.id, false),
    node: (
      <>
        <TypeIcon id={i.type} />
        <span className="picker-label">
          <Hl text={i.title} words={words} />
        </span>
        {r?.why?.[i.id]?.length ? (
          <span className="pal-why" title={r.why[i.id].join(' · ')}>
            {r.why[i.id].join(' · ')}
          </span>
        ) : null}
        <span className="pal-status">{P.config.statuses.find((s) => s.id === i.status)?.name}</span>
        <span className="picker-hint mono">
          <Hl text={i.id} words={words} />
        </span>
      </>
    ),
  })
  const groups = useMemo(() => {
    if (!query) return null
    const issues = (r?.issues.items ?? []).map(issueItem)
    const comments: PaletteItem[] = (r?.comments.items ?? []).map((c) => ({
      key: 'c' + c.issue + c.id,
      group: 'comments',
      run: () => setSelected(c.issue, false),
      node: (
        <>
          <Avatar id={c.author} size={22} />
          <span className="pal-comment">
            <span className="pal-comment-head">
              <strong>{P.config.members.find((m) => m.id === c.author)?.name ?? c.author}</strong>
              <span className="muted"> en </span>
              <span className="mono">{c.issue}</span>
              <span className="muted pal-comment-title"> · {c.title}</span>
              <span className="muted pal-when">{relTime(c.created)}</span>
            </span>
            <span className="pal-snippet">
              <Hl text={c.snippet} words={words} />
            </span>
          </span>
        </>
      ),
    }))
    const people: PaletteItem[] = (r?.people ?? []).map((m) => ({
      key: 'p' + m.id,
      group: 'people',
      run: () => go('/people/' + encodeURIComponent(m.id)),
      node: (
        <>
          <Avatar id={m.id} size={26} />
          <span className="pal-person">
            <strong>
              <Hl text={m.name} words={words} />
            </strong>
            <small className="muted">
              {m.email ? <Hl text={m.email} words={words} /> : '@' + m.id}
            </small>
          </span>
          <span className="pal-person-stats muted small">
            {[
              [m.open, 'abierta', 'abiertas'],
              [m.total, 'asignada', 'asignadas'],
              [m.reported, 'informada', 'informadas'],
              [m.commented, 'comentario', 'comentarios'],
            ]
              .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
              .join(' · ')}
          </span>
        </>
      ),
    }))
    const actions: PaletteItem[] = cmds
      .filter((c) => words.every((w) => fold(c.label).includes(w)))
      .map((c) => ({
        key: 'a' + c.label,
        group: 'actions',
        run: c.run,
        node: (
          <>
            {c.icon}
            <span className="picker-label">
              <Hl text={c.label} words={words} />
            </span>
            {c.hint && <span className="picker-hint mono">{c.hint}</span>}
          </>
        ),
      }))
    return { issues, comments, people, actions }
  }, [query, r, words, cmds, P.config, go, setSelected]) // eslint-disable-line react-hooks/exhaustive-deps
  const counts = { issues: r?.issues.total ?? 0, comments: r?.comments.total ?? 0, people: r?.people.length ?? 0 }
  const items: PaletteItem[] = useMemo(() => {
    if (!groups)
      return [
        ...cmds.slice(0, 9).map((c) => ({
          key: 'a' + c.label,
          group: 'actions' as const,
          run: c.run,
          node: (
            <>
              {c.icon}
              <span className="picker-label">{c.label}</span>
              {c.hint && <span className="picker-hint mono">{c.hint}</span>}
            </>
          ),
        })),
        ...recent.map((i) => ({ ...issueItem(i), group: 'recent' as const })),
      ]
    if (tab === 'issues') return groups.issues
    if (tab === 'comments') return groups.comments
    if (tab === 'people') return groups.people
    return [...groups.issues.slice(0, 6), ...groups.comments.slice(0, 3), ...groups.people.slice(0, 3), ...groups.actions.slice(0, 5)]
  }, [groups, tab, cmds, recent]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setActive(0), [query, tab])
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  const tabs: [PaletteTab, string, number | null][] = [
    ['all', 'Todo', null],
    ['issues', 'Tickets', counts.issues],
    ['comments', 'Comentarios', counts.comments],
    ['people', 'Personas', counts.people],
  ]
  const label: Record<PaletteItem['group'], string> = { issues: 'Tickets', comments: 'Comentarios', people: 'Personas', actions: 'Acciones', recent: 'Recientes' }
  const more: Partial<Record<PaletteItem['group'], number>> = groups && tab === 'all' ? { issues: counts.issues - 6, comments: counts.comments - 3, people: counts.people - 3 } : {}
  const choose = (it: PaletteItem) => (onClose(), it.run())
  const empty = tab === 'comments' ? 'Ningún comentario contiene ese texto.' : tab === 'people' ? 'Nadie del equipo se llama así.' : 'Sin resultados.'
  return (
    <Modal title="Buscar" onClose={onClose} width={680} className="palette">
      <div className="palette-search">
        <I.search size={18} />
        <input
          autoFocus
          className="palette-input"
          placeholder="Busca tickets, comentarios, personas o acciones…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(items.length - 1, a + 1)))
            if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(0, a - 1)))
            if (e.key === 'Enter' && items[active]) (e.preventDefault(), choose(items[active]))
            if (e.key === 'Tab' && query) {
              e.preventDefault()
              const order: PaletteTab[] = ['all', 'issues', 'comments', 'people']
              setTab(order[(order.indexOf(tab) + (e.shiftKey ? 3 : 1)) % 4])
            }
          }}
          aria-label="Buscar"
        />
        {loading && <span className="spinner small" />}
      </div>
      {!query && P.config.views.length > 0 && (
        <div className="pal-views" aria-label="Vistas guardadas">
          {P.config.views.map((v) => (
            <button key={v.id} type="button" className="pal-chip" title={v.query} onClick={() => (onClose(), go('/issues?q=' + encodeURIComponent(v.query)))}>
              <I.eye size={13} /> {v.name}
            </button>
          ))}
          <button type="button" className="pal-chip ghost" onClick={() => (onClose(), go('/settings/views'))}>
            <I.plus size={13} /> Nueva vista
          </button>
        </div>
      )}
      {query && (
        <div className="tabs palette-tabs" role="tablist">
          {tabs.map(([id, name, n]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {name}
              {n !== null && <span className="tab-count">{loading && !r ? '…' : n}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="palette-list" role="listbox" ref={listRef}>
        {items.map((it, k) => {
          const head = (tab === 'all' || !query) && (k === 0 || items[k - 1].group !== it.group)
          const rest = more[it.group]
          return (
            <div key={it.key}>
              {head && (
                <div className="pal-group">
                  <span>{label[it.group]}</span>
                  {!!rest && rest > 0 && (
                    <button type="button" className="link small" onClick={() => setTab(it.group as PaletteTab)}>
                      Ver {rest} más
                    </button>
                  )}
                </div>
              )}
              <button
                type="button"
                role="option"
                aria-selected={k === active}
                className={'picker-item pal-item pal-' + it.group + (k === active ? ' active' : '')}
                onMouseMove={() => k !== active && setActive(k)}
                onClick={() => choose(it)}
              >
                {it.node}
              </button>
            </div>
          )
        })}
        {!items.length && !loading && <div className="picker-empty">{empty}</div>}
      </div>
      {query && (
        <div className="palette-foot muted small">
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> moverse · <Kbd>Enter</Kbd> abrir · <Kbd>Tab</Kbd> cambiar de pestaña
          </span>
          <button type="button" className="link small" onClick={() => (onClose(), go('/issues?q=' + encodeURIComponent([P.workspaces.length ? 'board:' + P.workspaces.join(',') : '', query].join(' ').trim())))}>
            Ver en la lista
          </button>
          <span className="pal-scope">Busca en título, descripción, checklist, campos, comentarios y personas</span>
        </div>
      )}
    </Modal>
  )
}

function Shortcuts({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ['Ctrl K', 'Buscar issues y acciones'],
    ['C', 'Crear issue'],
    ['/', 'Filtrar la vista actual'],
    ['G B', 'Ir al tablero'],
    ['G L', 'Ir al backlog'],
    ['G I', 'Ir a la lista de issues'],
    ['G R', 'Ir al roadmap'],
    ['G M', 'Ir a informes'],
    ['G F', 'Ir a archivos'],
    ['G A', 'Ir a actividad'],
    ['G P', 'Ir a sprints'],
    ['G S', 'Ir a ajustes'],
    ['Esc', 'Cerrar el panel o el diálogo'],
    ['Ctrl Enter', 'Guardar descripción o comentario'],
    ['Alt Mayús ← →', 'Mover la tarjeta enfocada de columna'],
    ['Alt Mayús ↑ ↓', 'Subir o bajar la tarjeta o fila enfocada'],
    ['?', 'Mostrar esta ayuda'],
  ]
  return (
    <Modal title="Atajos de teclado" onClose={onClose} width={460}>
      <table className="shortcuts">
        <tbody>
          {rows.map(([k, d]) => (
            <tr key={k}>
              <td>
                {k.split(' ').map((x) => (
                  <Kbd key={x}>{x}</Kbd>
                ))}
              </td>
              <td>{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  )
}

/** El formulario de crear, incrustado en Necodemicon: la ventana la pone él. */
function CreateOnly() {
  const { route } = useRouter()
  useEffect(() => {
    if (hostTheme) document.documentElement.dataset.theme = hostTheme
    return onHost({ theme: (t) => (document.documentElement.dataset.theme = t), go: () => {} })
  }, [])
  const type = route.params.get('type'), title = route.params.get('title'), body = route.params.get('body'), refs = route.params.getAll('ref')
  return <CreateIssue defaults={{ ...(type ? { type } : {}), ...(title ? { title } : {}), ...(body ? { body } : {}), ...(refs.length ? { refs } : {}) }} onClose={() => tellHost({ type: 'close' })} onCreated={(i) => tellHost({ type: 'created', id: i.id, title: i.title })} />
}

function App() {
  const { route } = useRouter()
  const [missing, setMissing] = useState(false)
  const onMissing = useCallback(() => setMissing(true), [])
  if (standalone && missing) return <p>No se pudo abrir el proyecto.</p>
  if (!standalone && (missing || route.path === '/launcher'))
    return (
      <>
        <Launcher />
        <ToastRegion />
      </>
    )
  return (
    <ProjectProvider onMissing={onMissing}>
      {onlyCreate ? <CreateOnly /> : <Shell />}
    </ProjectProvider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <Toasts>
        <App />
      </Toasts>
    </Router>
  </StrictMode>,
)
