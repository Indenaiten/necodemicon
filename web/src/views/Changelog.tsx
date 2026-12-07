// Novedades de Necodemicon: línea de tiempo con todos sus cambios, de lo más reciente a lo más antiguo, por versión.
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { I } from '../icons'
import { fmtDate } from '../state'
import { Empty } from '../ui'

type Change = { hash: string; date: string; author: string; type: string; scope?: string; breaking: boolean; subject: string; body: string }
type Release = { version: string; date?: string; commits: Change[] }
type Log = { version: string; repo: string; generated?: string; releases: Release[] }

const GROUPS: [string, string, string][] = [
  ['feat', 'Novedades', '#14a37f'],
  ['fix', 'Arreglos', '#e0457b'],
  ['perf', 'Rendimiento', '#d9822b'],
  ['refactor', 'Mejoras internas', '#9b51e0'],
  ['docs', 'Documentación', '#2f6fed'],
  ['test', 'Pruebas', '#0ea5b7'],
  ['other', 'Otros cambios', '#8a93a6'],
]
const groupOf = (t: string) => (GROUPS.some(([k]) => k === t) ? t : 'other')

export function Changelog() {
  const [log, setLog] = useState<Log | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  useEffect(() => {
    api<Log>('changelog')
      .then(setLog)
      .catch((e) => setError((e as Error).message))
  }, [])
  const releases = useMemo(() => {
    if (!log) return []
    const n = q.trim().toLowerCase()
    return log.releases
      .map((r) => ({ ...r, commits: r.commits.filter((c) => !(c.type === 'chore' && /^versi[oó]n \d/i.test(c.subject))) }))
      .map((r) => ({ ...r, commits: n ? r.commits.filter((c) => `${c.subject} ${c.scope ?? ''} ${c.body} ${c.hash}`.toLowerCase().includes(n)) : r.commits }))
      .filter((r) => r.commits.length)
  }, [log, q])
  return (
    <div className="view page-view changelog-view">
      <div className="view-head">
        <div>
          <h1>Novedades de Necodemicon</h1>
          <p className="view-sub">
            Todos los cambios de la aplicación, de lo más reciente a lo más antiguo.{log && ` Tienes la versión ${log.version}.`}
          </p>
        </div>
        <div className="view-actions">
          <input className="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en los cambios…" aria-label="Buscar en los cambios" />
          {log && (
            <a className="btn" href={log.repo + '/commits/main'} target="_blank" rel="noreferrer">
              <I.external size={14} /> Ver en GitHub
            </a>
          )}
        </div>
      </div>
      {error ? (
        <Empty icon={<I.history size={28} />} title="No se pudo cargar el historial">
          {error}
        </Empty>
      ) : !log ? (
        <div className="spinner" />
      ) : !releases.length ? (
        <Empty icon={<I.history size={28} />} title={q ? 'Ningún cambio coincide' : 'Sin historial'}>
          {q ? 'Prueba con otras palabras.' : 'Esta copia se compiló sin el historial de Git, así que no hay cambios que mostrar.'}
        </Empty>
      ) : (
        <ol className="timeline">
          {releases.map((r, k) => {
            const groups = GROUPS.map(([id, name, color]) => ({ id, name, color, list: r.commits.filter((c) => groupOf(c.type) === id) })).filter((g) => g.list.length)
            const current = log.version && r.version.replace(/^v/, '') === log.version
            return (
              <li key={r.version} className={'tl-release' + (k === 0 ? ' latest' : '')}>
                <span className="tl-dot" aria-hidden />
                <header>
                  <h2>{r.version === 'Sin publicar' ? 'Sin publicar todavía' : r.version}</h2>
                  {current && <span className="pill-soft ok">Tu versión</span>}
                  {r.date && <span className="muted small">{fmtDate(r.date.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' })}</span>}
                  <span className="muted small">· {r.commits.length} cambios</span>
                </header>
                {groups.map((g) => (
                  <section key={g.id} className="tl-group">
                    <h3 style={{ '--c': g.color } as React.CSSProperties}>{g.name}</h3>
                    <ul>
                      {g.list.map((c) => {
                        const key = r.version + c.hash
                        return (
                          <li key={c.hash}>
                            <button type="button" className="tl-change" onClick={() => c.body && setOpen({ ...open, [key]: !open[key] })} aria-expanded={c.body ? !!open[key] : undefined}>
                              <span className="tl-subject">
                                {c.scope && <span className="tl-scope">{c.scope}</span>}
                                {c.subject}
                                {c.breaking && <span className="pill-soft danger">Cambio importante</span>}
                              </span>
                              <span className="muted small nowrap">
                                {fmtDate(c.date.slice(0, 10))} ·{' '}
                                <a href={`${log.repo}/commit/${c.hash}`} target="_blank" rel="noreferrer" className="mono" onClick={(e) => e.stopPropagation()}>
                                  {c.hash}
                                </a>
                              </span>
                            </button>
                            {c.body && open[key] && <pre className="tl-body">{c.body}</pre>}
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                ))}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
