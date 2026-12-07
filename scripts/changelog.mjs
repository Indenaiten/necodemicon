// Genera dist/changelog.json a partir del historial de Git de Necodemicon (mensajes Conventional Commits),
// agrupado por versión (tags vX.Y.Z) y de lo más reciente a lo más antiguo. Se ejecuta al compilar;
// sin Git (o sin historial) deja una lista vacía y la app lo indica.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'dist', 'changelog.json')
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })

let releases = []
try {
  // Tags de versión → commit
  const tags = new Map()
  for (const line of git('tag', '--list', 'v*', '--format=%(refname:short)%09%(*objectname)%09%(objectname)').split('\n').filter(Boolean)) {
    const [name, peeled, obj] = line.split('\t')
    tags.set(peeled || obj, name)
  }
  const SEP = '\u001f'
  const log = git('log', '--no-merges', `--format=%H${SEP}%aI${SEP}%an${SEP}%s${SEP}%b%x1e`, 'HEAD')
  const commits = log
    .split('\u001e')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [hash, date, author, subject, body = ''] = r.split(SEP)
      const m = /^(\w+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/.exec(subject)
      return {
        hash: hash.slice(0, 7),
        full: hash,
        date,
        author,
        type: m ? m[1].toLowerCase() : 'other',
        scope: m?.[2],
        breaking: !!m?.[3] || /BREAKING CHANGE/.test(body),
        subject: m ? m[4] : subject,
        body: body
          .split('\n')
          .filter((l) => l.trim() && !/^(Co-Authored-By|Claude-Session|Signed-off-by|Neco-By|Neco-Agent):/i.test(l))
          .join('\n')
          .trim(),
      }
    })
  // Los merges no aparecen, pero sí sus tags: se busca el tag en todo el historial (con merges) para saber dónde empieza cada versión.
  const all = git('log', '--format=%H', 'HEAD').split('\n').filter(Boolean)
  const versionOf = new Map()
  let current = 'Sin publicar'
  let currentDate
  // Recorremos de lo más antiguo a lo más reciente: cada commit pertenece a la primera versión etiquetada en él o después.
  const pending = []
  for (const h of [...all].reverse()) {
    pending.push(h)
    if (tags.has(h)) {
      for (const p of pending) versionOf.set(p, tags.get(h))
      pending.length = 0
    }
  }
  for (const p of pending) versionOf.set(p, current)
  const byVersion = new Map()
  for (const c of commits) {
    const v = versionOf.get(c.full) ?? current
    if (!byVersion.has(v)) byVersion.set(v, [])
    byVersion.get(v).push(c)
  }
  const tagDate = (t) => {
    try {
      return git('log', '-1', '--format=%aI', t).trim()
    } catch {
      return undefined
    }
  }
  releases = [...byVersion].map(([version, list]) => ({
    version,
    date: version === 'Sin publicar' ? list[0]?.date : (tagDate(version) ?? list[0]?.date),
    commits: list.map(({ full, ...c }) => c),
  }))
  void currentDate
} catch {
  releases = []
}
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, JSON.stringify({ generated: new Date().toISOString(), releases }, null, 0) + '\n')
console.log(`changelog: ${releases.reduce((n, r) => n + r.commits.length, 0)} cambios en ${releases.length} versiones`)
