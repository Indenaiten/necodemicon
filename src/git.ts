import { execFile } from 'node:child_process'
import { fail } from './config.js'
import type { GitStatus } from './types.js'

/** Integración ligera con Git: estado, commit, pull y push de la carpeta del proyecto. */
function git(cwd: string, args: string[], timeout = 60_000) {
  return new Promise<string>((resolve, reject) =>
    execFile(
      'git',
      args,
      { cwd, timeout, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? 'ssh -o BatchMode=yes -o ConnectTimeout=10' }, windowsHide: true },
      (err, stdout, stderr) =>
        err ? reject(Object.assign(new Error((stderr || err.message).trim()), { code: (err as { code?: unknown }).code })) : resolve(stdout),
    ),
  )
}

export async function gitStatus(root: string): Promise<GitStatus> {
  try {
    const top = (await git(root, ['rev-parse', '--show-toplevel'])).trim()
    void top
  } catch (e) {
    if ((e as { code?: string }).code === 'ENOENT') return { repo: false, ahead: 0, behind: 0, changes: [] }
    return { repo: false, ahead: 0, behind: 0, changes: [] }
  }
  const out = await git(root, ['status', '--porcelain=v1', '-b', '-uall', '--', '.'])
  const lines = out.split('\n').filter(Boolean)
  const head = lines[0]?.startsWith('## ') ? lines.shift()!.slice(3) : ''
  const m = /^(.+?)(?:\.\.\.(\S+))?(?: \[(?:ahead (\d+))?(?:, )?(?:behind (\d+))?\])?$/.exec(head)
  let remote: string | undefined
  try {
    remote = (await git(root, ['remote', 'get-url', 'origin'])).trim() || undefined
  } catch {}
  return {
    repo: true,
    branch: m?.[1]?.replace(/^No commits yet on /, ''),
    upstream: m?.[2],
    ahead: Number(m?.[3] ?? 0),
    behind: Number(m?.[4] ?? 0),
    changes: lines.map((l) => ({ state: l.slice(0, 2).trim() || '?', path: l.slice(3).replace(/^"|"$/g, '') })),
    remote,
  }
}

const lastFetch = new Map<string, { at: number; run?: Promise<void> }>()
/** Trae las novedades del remoto sin tocar el árbol de trabajo. Como mucho una vez cada 30 s por carpeta. */
async function fetchRemote(root: string) {
  const f = lastFetch.get(root) ?? { at: 0 }
  lastFetch.set(root, f)
  if (f.run) return f.run
  if (Date.now() - f.at < 30_000) return
  f.run = git(root, ['fetch', '--quiet', '--prune'], 30_000)
    .then(() => void 0)
    .finally(() => {
      f.at = Date.now()
      f.run = undefined
    })
  return f.run
}

export async function gitAction(root: string, action: string, o: { message?: string; remote?: string } = {}) {
  const s = await gitStatus(root)
  switch (action) {
    case 'init': {
      if (s.repo) fail(409, 'La carpeta ya está en un repositorio Git.')
      await git(root, ['init', '-b', 'main'])
      return { ok: true, output: 'Repositorio creado.' }
    }
    case 'commit': {
      if (!s.repo) fail(409, 'La carpeta no está en un repositorio Git.')
      const msg = o.message?.trim() || 'Actualiza el proyecto'
      await git(root, ['add', '-A', '--', '.'])
      try {
        const out = await git(root, ['commit', '-m', msg])
        return { ok: true, output: out.trim().split('\n')[0] }
      } catch (e) {
        const t = (e as Error).message
        if (/nothing to commit|nothing added/i.test(t)) return { ok: true, output: 'No hay cambios que guardar.' }
        if (/Please tell me who you are|user\.email/i.test(t))
          fail(400, 'Git no sabe quién eres. Configúralo con:\ngit config --global user.name "Tu nombre"\ngit config --global user.email tu@email')
        throw e
      }
    }
    case 'fetch': {
      if (!s.repo || !s.remote) return { ok: true, output: '' }
      await fetchRemote(root)
      return { ok: true, output: '' }
    }
    case 'pull': {
      if (!s.repo) fail(409, 'La carpeta no está en un repositorio Git.')
      if (!s.upstream) fail(409, 'La rama no tiene remoto configurado.')
      const out = await git(root, ['pull', '--rebase', '--autostash'], 120_000)
      return { ok: true, output: out.trim() }
    }
    case 'push': {
      if (!s.repo) fail(409, 'La carpeta no está en un repositorio Git.')
      if (!s.remote) fail(409, 'No hay remoto «origin». Añádelo en Ajustes → Git.')
      const out = await git(root, s.upstream ? ['push'] : ['push', '-u', 'origin', 'HEAD'], 120_000)
      return { ok: true, output: out.trim() || 'Cambios enviados.' }
    }
    case 'sync': {
      const steps: string[] = []
      if (s.changes.length) steps.push((await gitAction(root, 'commit', o)).output)
      if (s.remote) await fetchRemote(root).catch(() => {})
      if (s.upstream) steps.push((await gitAction(root, 'pull')).output)
      if (s.remote) steps.push((await gitAction(root, 'push')).output)
      return { ok: true, output: steps.filter(Boolean).join('\n') || 'Todo al día.' }
    }
    case 'remote': {
      if (!s.repo) fail(409, 'La carpeta no está en un repositorio Git.')
      const url = o.remote?.trim()
      if (!url || !/^(https?:\/\/|git@|ssh:\/\/)/.test(url)) fail(400, 'URL de remoto inválida.')
      await git(root, s.remote ? ['remote', 'set-url', 'origin', url!] : ['remote', 'add', 'origin', url!])
      return { ok: true, output: 'Remoto configurado.' }
    }
  }
  return fail(400, 'Acción de Git desconocida.')
}

/** Commits que han tocado un archivo (para el historial de una issue). */
export async function fileLog(root: string, file: string) {
  try {
    const out = await git(root, ['log', '--follow', '-n', '30', '--format=%H%x09%an%x09%aI%x09%s', '--', file])
    return out
      .split('\n')
      .filter(Boolean)
      .map((l) => {
        const [hash, author, at, subject] = l.split('\t')
        return { hash: hash.slice(0, 8), author, at, subject }
      })
  } catch {
    return []
  }
}
