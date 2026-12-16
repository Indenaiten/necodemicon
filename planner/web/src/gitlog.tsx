import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { I } from './icons'
import { fmtDateTime, relTime, useParam, useProject } from './state'
import { Avatar, Empty } from './ui'

const TYPE_COLOR: Record<string, string> = { feat: '#14a37f', fix: '#e0457b', docs: '#2f6fed', chore: '#8a93a6', refactor: '#9b51e0', revert: '#d9822b' }

/** Muestra «tipo(ámbito): resumen» con el tipo como etiqueta de color (Conventional Commits). */
export function CommitSubject({ text }: { text: string }) {
  const m = /^(\w+)(?:\(([^)]+)\))?(!)?: (.+)$/.exec(text)
  if (!m) return <>{text}</>
  return (
    <>
      <span className="commit-type" style={{ '--c': TYPE_COLOR[m[1]] ?? '#8a93a6' } as React.CSSProperties}>
        {m[1]}
        {m[3]}
      </span>
      {m[2] && <b className="commit-scope">{m[2]} </b>}
      {m[4]}
    </>
  )
}

export type Commit = { hash: string; short: string; author: string; email: string; at: string; subject: string; files: string[]; issues: string[] }

/** Busca el miembro del proyecto que corresponde al autor de un commit (por email o nombre). */
function useAuthor() {
  const P = useProject()
  return (c: Commit) => {
    const e = c.email.toLowerCase()
    const n = c.author.toLowerCase()
    return P.config.members.find((m) => m.email?.toLowerCase() === e || m.name.toLowerCase() === n)?.id ?? c.author
  }
}

/**
 * Historial de Git. Sin `issue`: todo el proyecto, paginado. Con `issue`: solo los commits que tocaron esa issue
 * (su archivo, comentarios y adjuntos), y el diff se limita a ella.
 */
export function CommitList({ issue, compact = false }: { issue?: string; compact?: boolean }) {
  const P = useProject()
  const author = useAuthor()
  const [, setSelected] = useParam('selected')
  const [list, setList] = useState<Commit[] | null>(null)
  const [more, setMore] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const page = 50
  const base = issue ? `issues/${encodeURIComponent(issue)}/commits` : 'git/log'
  const load = useCallback(
    async (skip = 0) => {
      const r = await api<Commit[]>(issue ? base : `${base}?limit=${page}&skip=${skip}`)
      setList((l) => (skip ? [...(l ?? []), ...r] : r))
      setMore(!issue && r.length === page)
    },
    [base, issue],
  )
  // Se recarga cuando cambia el estado de Git (commit, pull, cambio de rama…), no con cada edición.
  const head = `${P.git?.branch}|${P.git?.ahead}|${P.git?.behind}|${P.git?.changes.length}`
  useEffect(() => {
    void load().catch(() => setList([]))
  }, [load, head])
  // Proyecto grande: trae los títulos de las issues que aparecen en los commits
  useEffect(() => {
    if (P.large && list) void P.lookup([...new Set(list.flatMap((c) => c.issues))].slice(0, 500))
  }, [P.large, list, P.lookup]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!list) return <div className="spinner small" />
  if (!P.git?.repo) return <Empty icon={<I.git size={28} />} title="Sin Git">Esta carpeta no está en un repositorio Git: pulsa Sync para crearlo.</Empty>
  if (!list.length)
    return issue ? (
      <p className="muted">Ningún commit ha tocado esta issue todavía. Cada cambio que hagas aparecerá aquí.</p>
    ) : (
      <Empty icon={<I.git size={28} />} title="Sin commits todavía">Cada cambio que hagas se guardará como un commit.</Empty>
    )
  return (
    <div className={'commits' + (compact ? ' compact' : '')}>
      <ul className="commit-list">
        {list.map((c) => {
          const isOpen = open === c.hash
          return (
            <li key={c.hash} className={isOpen ? 'open' : ''}>
              <button type="button" className="commit-row" onClick={() => setOpen(isOpen ? null : c.hash)} aria-expanded={isOpen}>
                <Avatar id={author(c)} size={compact ? 22 : 26} />
                <span className="grow commit-main">
                  <span className="commit-subject">
                    <CommitSubject text={c.subject} />
                  </span>
                  <span className="muted small">
                    {c.author} · <span title={fmtDateTime(c.at)}>{relTime(c.at)}</span>
                    {!issue && ` · ${c.files.length} ${c.files.length === 1 ? 'archivo' : 'archivos'}`}
                  </span>
                </span>
                {!issue && c.issues.length > 0 && (
                  <span className="commit-issues">
                    {c.issues.slice(0, 3).map((id) => (
                      <span
                        key={id}
                        role="link"
                        tabIndex={0}
                        className={'commit-issue mono' + (P.byId.has(id) ? '' : ' gone')}
                        title={P.byId.get(id)?.title ?? 'Issue eliminada'}
                        onClick={(e) => (e.stopPropagation(), P.byId.has(id) && setSelected(id, false))}
                        onKeyDown={(e) => e.key === 'Enter' && (e.stopPropagation(), P.byId.has(id) && setSelected(id, false))}
                      >
                        {id}
                      </span>
                    ))}
                    {c.issues.length > 3 && <span className="muted small">+{c.issues.length - 3}</span>}
                  </span>
                )}
                <span className="mono hash">{c.short}</span>
                {isOpen ? <I.chevronDown size={14} /> : <I.chevronRight size={14} />}
              </button>
              {isOpen && <Diff url={issue ? `${base}/${c.hash}` : `git/log/${c.hash}`} />}
            </li>
          )
        })}
      </ul>
      {more && (
        <button type="button" className="btn btn-sm load-more" onClick={() => void load(list.length)}>
          Cargar más
        </button>
      )}
    </div>
  )
}

/** Muestra un parche unificado agrupado por archivo. */
function Diff({ url }: { url: string }) {
  const [patch, setPatch] = useState<string | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    api<{ patch: string }>(url)
      .then((r) => setPatch(r.patch))
      .catch((e) => setErr((e as Error).message))
  }, [url])
  if (err) return <p className="muted small diff-msg">{err}</p>
  if (patch === null) return <div className="spinner small" />
  if (!patch.trim()) return <p className="muted small diff-msg">Sin cambios de texto que mostrar.</p>
  const files: { name: string; lines: string[] }[] = []
  for (const l of patch.split('\n')) {
    if (l.startsWith('diff --git ')) {
      const m = / b\/(.+)$/.exec(l)
      files.push({ name: m?.[1] ?? l.slice(11), lines: [] })
    } else if (files.length && !/^(index |--- |\+\+\+ |similarity |rename |new file|deleted file|old mode|new mode)/.test(l)) files[files.length - 1].lines.push(l)
  }
  return (
    <div className="diff">
      {files.map((f, k) => {
        const add = f.lines.filter((l) => l.startsWith('+')).length
        const del = f.lines.filter((l) => l.startsWith('-')).length
        return (
          <details key={k} open={files.length <= 6}>
            <summary>
              <span className="mono ellipsis grow">{f.name}</span>
              <span className="diff-add">+{add}</span> <span className="diff-del">−{del}</span>
            </summary>
            <pre>
              {f.lines.map((l, i) => (
                <div key={i} className={l.startsWith('@@') ? 'd-hunk' : l.startsWith('+') ? 'd-add' : l.startsWith('-') ? 'd-del' : l.startsWith('Binary') ? 'd-bin' : ''}>
                  {l || ' '}
                </div>
              ))}
            </pre>
          </details>
        )
      })}
    </div>
  )
}
