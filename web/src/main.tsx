import { authNeedOf, GitAuthDialog, type AuthNeed } from './gitauth'
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './app.css'
import { api } from './api'
import { useCounts } from './data'
import { applyAppearance, coverClass, coverStyle, modeKey, ProjectIcon, restoreAppearance, storedMode } from './appearance'
import { CreateIssue } from './create'
import { I } from './icons'
import { IssueView } from './issue'
import { ProjectProvider, relTime, Router, Toasts, useLocalStorage, useLookups, useParam, useProject, useRouter, useToast } from './state'
import { Avatar, Kbd, Modal, Popover, Progress, ToastRegion, TypeIcon } from './ui'
import { Activity } from './views/Activity'
import { Files } from './views/Files'
import { Backlog } from './views/Backlog'
import { Board } from './views/Board'
import { Issues } from './views/Issues'
import { Launcher } from './views/Launcher'
import { Reports } from './views/Reports'
import { Roadmap } from './views/Roadmap'
import { Settings } from './views/Settings'
import { ReposPage, SprintsPage, TeamPage, TemplatesPage, ViewsPage } from './views/Project'
import type { Issue } from '../../src/types'

// Última apariencia usada, antes del primer render (sin parpadeos)
restoreAppearance()

const assetUrl = (f: string) => '/api/assets/' + encodeURIComponent(f)

const NAV = [
  ['/board', 'Tablero', I.board, 'b'],
  ['/backlog', 'Backlog', I.backlog, 'l'],
  ['/issues', 'Issues', I.list, 'i'],
  ['/roadmap', 'Roadmap', I.roadmap, 'r'],
  ['/reports', 'Informes', I.chart, 'm'],
  ['/files', 'Archivos', I.paperclip, 'f'],
  ['/activity', 'Actividad', I.activity, 'a'],
] as const
/** Lo del día a día del proyecto (la configuración estructural queda en Ajustes). */
const PROJECT_NAV = [
  ['/sprints', 'Sprints', I.sprint, 'p'],
  ['/team', 'Equipo', I.team, 'e'],
  ['/repos', 'Repositorios', I.repo, 'o'],
  ['/templates', 'Plantillas', I.file, 't'],
] as const
/** Antiguas secciones de Ajustes que ahora tienen página propia. */
const MOVED: Record<string, string> = { '/settings/members': '/team', '/settings/repos': '/repos', '/settings/templates': '/templates', '/settings/views': '/views' }

function Shell() {
  const P = useProject()
  const { route, go } = useRouter()
  const [selected, setSelected] = useParam('selected')
  const [create, setCreate] = useState<Partial<Issue> | null>(null)
  const [palette, setPalette] = useState(false)
  const [help, setHelp] = useState(false)
  const [collapsed, setCollapsed] = useLocalStorage('neco-sidebar', false)
  // Apariencia del proyecto; el botón de la luna solo cambia el modo en este navegador.
  const look = P.config.appearance
  const [override, setOverride] = useState(() => storedMode(P.root))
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
  const toggleTheme = useCallback(() => {
    const t = theme === 'dark' ? 'light' : 'dark'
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
    document.title = P.config.name + ' · Necodemicon'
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
        const n = [...NAV, ...PROJECT_NAV].find((x) => x[3] === e.key)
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

  const active = P.sprints.find((s) => s.state === 'active')
  const L = useLookups()
  const sprintCounts = useCounts(active ? 'sprint:' + active.id : '', 'status', !!active)
  const sprintTotal = Object.values(sprintCounts).reduce((n, x) => n + x.count, 0)
  const sprintDone = Object.entries(sprintCounts).reduce((n, [k, x]) => n + (L.category(k) === 'done' ? x.count : 0), 0)
  const view = (() => {
    if (path.startsWith('/issue/')) return <IssueView id={decodeURIComponent(path.slice(7))} mode="page" />
    if (path.startsWith('/settings')) return <Settings tab={path.split('/')[2] ?? 'general'} />
    switch (path) {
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
        return <Launcher embedded />
      case '/sprints':
        return <SprintsPage onCreate={setCreate} />
      case '/team':
        return <TeamPage />
      case '/repos':
        return <ReposPage />
      case '/templates':
        return <TemplatesPage onCreate={setCreate} />
      case '/views':
        return <ViewsPage />
      default:
        return <Board onCreate={setCreate} />
    }
  })()
  return (
    <div className={'app' + (collapsed ? ' collapsed' : '') + (selected && !path.startsWith('/issue/') ? ' with-panel' : '')}>
      <aside className="sidebar">
        <button
          type="button"
          className={'project-switch' + (look.cover && look.cover !== 'none' ? ' with-cover' + coverClass(look.cover) : '')}
          style={coverStyle(look.cover, assetUrl)}
          onClick={() => go('/projects')}
          title="Todos los proyectos"
        >
          <ProjectIcon a={look} name={P.config.name} code={P.config.key} asset={assetUrl} />
          {!collapsed && (
            <span className="grow">
              <strong>{P.config.name}</strong>
              <small>Proyecto de software</small>
            </span>
          )}
        </button>
        <div className="sidebar-scroll">
        <nav aria-label="Secciones">
          {NAV.map(([href, label, Icon, k]) => (
            <a
              key={href}
              href={href}
              aria-current={path === href ? 'page' : undefined}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey) return
                e.preventDefault()
                const q = new URLSearchParams(location.search).get('q')
                go(href + (q && ['/board', '/backlog', '/issues'].includes(href) ? '?q=' + encodeURIComponent(q) : ''))
              }}
              title={collapsed ? label : `${label} (g ${k})`}
            >
              <Icon size={18} />
              {!collapsed && <span>{label}</span>}
            </a>
          ))}
        </nav>
        <nav aria-label="Proyecto" className="nav-group">
          {!collapsed && <div className="nav-title">Proyecto</div>}
          {PROJECT_NAV.map(([href, label, Icon, k]) => (
            <a
              key={href}
              href={href}
              aria-current={path === href ? 'page' : undefined}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey) return
                e.preventDefault()
                go(href)
              }}
              title={collapsed ? label : `${label} (g ${k})`}
            >
              <Icon size={18} />
              {!collapsed && <span>{label}</span>}
            </a>
          ))}
        </nav>
        <nav aria-label="Vistas guardadas" className="nav-group">
          {!collapsed && (
            <div className="nav-title">
              Vistas
              <button type="button" className="nav-title-action" title="Gestionar vistas" aria-label="Gestionar vistas" onClick={() => go('/views')}>
                <I.settings size={13} />
              </button>
            </div>
          )}
          {P.config.views.map((v) => {
            const href = '/issues?q=' + encodeURIComponent(v.query)
            const on = path === '/issues' && route.params.get('q') === v.query
            return (
              <a
                key={v.id}
                href={href}
                aria-current={on ? 'page' : undefined}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey) return
                  e.preventDefault()
                  go(href)
                }}
                title={collapsed ? v.name : v.query}
              >
                <I.filter size={16} />
                {!collapsed && <span className="ellipsis">{v.name}</span>}
              </a>
            )
          })}
          {!P.config.views.length && !collapsed && (
            <a href="/views" aria-current={path === '/views' ? 'page' : undefined} onClick={(e) => (e.preventDefault(), go('/views'))} className="nav-hint">
              <I.plus size={16} />
              <span>Guardar una vista</span>
            </a>
          )}
        </nav>
        </div>
        {active && !collapsed && (
          <button type="button" className="sprint-mini" onClick={() => go('/sprints')} title="Ver los sprints">
            <span className="muted small">Sprint activo</span>
            <strong>{active.name}</strong>
            <Progress done={sprintDone} total={sprintTotal} />
          </button>
        )}
        <div className="sidebar-foot">
          <a
            href="/settings"
            aria-current={path.startsWith('/settings') ? 'page' : undefined}
            onClick={(e) => (e.preventDefault(), go('/settings'))}
            className="foot-link"
            title="Ajustes (g s)"
          >
            <I.settings size={18} />
            {!collapsed && <span>Ajustes</span>}
          </a>
          <div className="foot-row">
            <button
              type="button"
              className="icon-button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
              title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
            >
              {theme === 'dark' ? <I.sun /> : <I.moon />}
            </button>
            <button type="button" className="icon-button" onClick={() => setHelp(true)} aria-label="Atajos de teclado" title="Atajos (?)">
              <I.keyboard />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
              title={collapsed ? 'Expandir menú' : 'Contraer menú'}
            >
              {collapsed ? <I.chevronRight /> : <I.chevronLeft />}
            </button>
            {!collapsed && <span className="grow" />}
            {!collapsed && (
              <span title={'Tú: ' + P.user}>
                <Avatar id={P.me} size={26} />
              </span>
            )}
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button type="button" className="search-trigger" onClick={() => setPalette(true)}>
            <I.search size={16} />
            <span>Buscar issues, vistas y acciones…</span>
            <Kbd>Ctrl K</Kbd>
          </button>
          <div className="topbar-right">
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
          {view}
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
  // Novedades del remoto: un `git fetch` ligero (solo con la pestaña visible, al volver a ella y cada 5 min).
  const last = useRef(0)
  const { reloadGit } = P
  useEffect(() => {
    if (!hasRemote) return
    const tick = (min = 0) => {
      if (document.visibilityState !== 'visible' || Date.now() - last.current < min) return
      last.current = Date.now()
      api('git', 'POST', { action: 'fetch' })
        .then(() => (setLocked(false), reloadGit()))
        .catch((e) => authNeedOf(e) && setLocked(true))
    }
    tick()
    const t = setInterval(() => tick(240_000), 300_000)
    const v = () => tick(120_000)
    document.addEventListener('visibilitychange', v)
    return () => (clearInterval(t), document.removeEventListener('visibilitychange', v))
  }, [hasRemote, reloadGit])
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

function Palette({ onClose, onCreate, toggleTheme }: { onClose: () => void; onCreate: () => void; toggleTheme: () => void }) {
  const P = useProject()
  const { go } = useRouter()
  const [, setSelected] = useParam('selected')
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  // Proyecto grande: las issues de la paleta las busca el servidor (por clave, título o texto)
  const [found, setFound] = useState<Issue[]>([])
  useEffect(() => {
    if (!P.large) return
    const t = setTimeout(() => void P.query(q.trim(), { limit: 30, sort: q.trim() ? 'rank' : 'updated' }).then((r) => setFound(r.items)), q ? 120 : 0)
    return () => clearTimeout(t)
  }, [q, P.large, P.query])
  const pool = P.large ? found : P.issues
  const items = useMemo(() => {
    const cmds = [
      { label: 'Crear issue', hint: 'C', icon: <I.plus size={16} />, run: onCreate },
      ...[...NAV, ...PROJECT_NAV].map(([href, label, Icon, k]) => ({ label: 'Ir a ' + label, hint: 'G ' + k.toUpperCase(), icon: <Icon size={16} />, run: () => go(href) })),
      { label: 'Ir a Ajustes', hint: 'G S', icon: <I.settings size={16} />, run: () => go('/settings') },
      { label: 'Cambiar de proyecto', icon: <I.folderOpen size={16} />, run: () => go('/projects') },
      { label: 'Cambiar tema claro/oscuro', icon: <I.moon size={16} />, run: toggleTheme },
      ...P.config.views.map((v) => ({
        label: 'Vista: ' + v.name,
        hint: v.query,
        icon: <I.eye size={16} />,
        run: () => go('/issues?q=' + encodeURIComponent(v.query)),
      })),
    ]
    const issues = pool.map((i) => ({ label: i.title, key: i.id, icon: <TypeIcon id={i.type} />, run: () => setSelected(i.id, false), hint: i.id }))
    if (!q.trim())
      return [
        ...cmds.slice(0, 9),
        ...[...pool]
          .sort((a, b) => b.updated.localeCompare(a.updated))
          .slice(0, 6)
          .map((i) => ({ label: i.title, key: i.id, icon: <TypeIcon id={i.type} />, run: () => setSelected(i.id, false), hint: i.id })),
      ]
    const t = n(q.trim())
    const exact = issues.filter((i) => n(i.key) === t)
    return [
      ...exact,
      ...(P.large ? issues.filter((i) => !exact.includes(i)) : issues.filter((i) => !exact.includes(i) && n(i.key + ' ' + i.label).includes(t))).slice(0, 30),
      ...cmds.filter((c) => n(c.label).includes(t)),
    ]
  }, [q, P, pool, go, onCreate, toggleTheme, setSelected])
  useEffect(() => setActive(0), [q])
  return (
    <Modal title="Buscar" onClose={onClose} width={620} className="palette">
      <input
        autoFocus
        className="palette-input"
        placeholder="Escribe una clave (LUDO-12), un título o una acción…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(items.length - 1, a + 1)))
          if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(0, a - 1)))
          if (e.key === 'Enter' && items[active]) (e.preventDefault(), onClose(), items[active].run())
        }}
        aria-label="Buscar"
      />
      <div className="palette-list" role="listbox">
        {items.map((it, i) => (
          <button
            key={i}
            type="button"
            role="option"
            aria-selected={i === active}
            className={'picker-item' + (i === active ? ' active' : '')}
            onMouseEnter={() => setActive(i)}
            onClick={() => (onClose(), it.run())}
          >
            {it.icon}
            <span className="picker-label">{it.label}</span>
            {it.hint && <span className="picker-hint mono">{it.hint}</span>}
          </button>
        ))}
        {!items.length && <div className="picker-empty">Sin resultados</div>}
      </div>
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
    ['G E', 'Ir al equipo'],
    ['G O', 'Ir a repositorios'],
    ['G T', 'Ir a plantillas'],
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

function App() {
  const { route } = useRouter()
  const [missing, setMissing] = useState(false)
  const onMissing = useCallback(() => setMissing(true), [])
  if (missing || route.path === '/launcher')
    return (
      <>
        <Launcher />
        <ToastRegion />
      </>
    )
  return (
    <ProjectProvider onMissing={onMissing}>
      <Shell />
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
