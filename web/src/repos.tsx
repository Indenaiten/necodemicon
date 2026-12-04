import type { Repo } from '../../src/types'
import { useIssues } from './data'
import { I } from './icons'
import { useProject } from './state'
import { colorFor } from './ui'

/** Página web de un repositorio a partir de su URL de Git (git@host:org/x.git → https://host/org/x). */
export function repoWebUrl(url?: string) {
  if (!url) return undefined
  const u = url.trim()
  const scp = /^(?:[\w.-]+@)?([\w.-]+):(?!\/\/)(.+?)(?:\.git)?\/?$/.exec(u)
  if (scp && !/^https?:/i.test(u) && !u.startsWith('ssh://')) return `https://${scp[1]}/${scp[2]}`
  const ssh = /^ssh:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/.exec(u)
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`
  if (/^https?:\/\//i.test(u)) return u.replace(/\.git\/?$/, '').replace(/\/\/[^@/]+@/, '//')
  return undefined
}

export function useRepo(id: string): Repo | undefined {
  return useProject().config.repos?.find((r) => r.id === id)
}

/** Chip de repositorio: color, nombre y enlace a su web si se conoce. */
export function RepoChip({ id, onRemove, link = true }: { id: string; onRemove?: () => void; link?: boolean }) {
  const r = useRepo(id)
  const color = r?.color ?? colorFor(id)
  const web = link ? repoWebUrl(r?.url) : undefined
  const inner = (
    <>
      <I.repo size={11} />
      {r?.name ?? id}
    </>
  )
  return (
    <span className={'label-chip repo-chip' + (r ? '' : ' missing')} style={{ '--c': color } as React.CSSProperties} title={r ? [r.name, r.description, r.url].filter(Boolean).join('\n') : `${id} (ya no está en Ajustes → Repositorios)`}>
      {web ? (
        <a href={web} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
          {inner}
        </a>
      ) : (
        inner
      )}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={'Quitar repositorio ' + (r?.name ?? id)}>
          <I.close size={11} />
        </button>
      )}
    </span>
  )
}

/** «12 abiertas · 30 en total» de un repositorio (sirve también en proyectos enormes). */
export function RepoUse({ id }: { id: string }) {
  const all = useIssues('repo:' + id, { pageSize: 1 })
  const open = useIssues('repo:' + id + ' is:open', { pageSize: 1 })
  return (
    <span className="muted small nowrap">
      {open.label} abiertas de {all.label}
    </span>
  )
}
