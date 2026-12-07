// Genera dist/changelog.json a partir del historial de Git de Necodemicon (mensajes Conventional Commits),
// agrupado por versión (tags vX.Y.Z y commits «chore: versión X.Y.Z») y de lo más reciente a lo más antiguo. Se ejecuta al compilar;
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
  // Dónde termina cada versión: en su tag (vX.Y.Z) o en el commit que la sube («chore: versión X.Y.Z»), lo que esté.
  // Los merges no aparecen en la lista, pero se recorren para encontrar sus tags.
  const bumps = new Map()
  for (const line of git('log', '--format=%H%x09%s', 'HEAD').split('\n').filter(Boolean)) {
    const [h, subject] = line.split('\t')
    const m = /^chore(?:\([^)]*\))?:\s*(?:versión|version|release)\s+v?(\d+\.\d+\.\d+[\w.-]*)\s*$/i.exec(subject ?? '')
    if (m) bumps.set(h, 'v' + m[1])
  }
  const all = git('log', '--format=%H', 'HEAD').split('\n').filter(Boolean)
  const versionOf = new Map()
  // Lo que va después de la última versión ya está en esta compilación: es la versión de package.json.
  const pkgVersion = (() => {
    try {
      return 'v' + JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version
    } catch {
      return 'Sin publicar'
    }
  })()
  const current = pkgVersion
  const pending = []
  for (const h of [...all].reverse()) {
    pending.push(h)
    const v = tags.get(h) ?? bumps.get(h)
    if (v) {
      for (const p of pending) versionOf.set(p, v)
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
  // Orden: la versión más reciente primero (por la fecha de su commit más nuevo).
  releases = [...byVersion].map(([version, list]) => ({
    version,
    date: list[0]?.date ?? tagDate(version),
    commits: list.map(({ full, ...c }) => c),
  }))
} catch {
  releases = []
}
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, JSON.stringify({ generated: new Date().toISOString(), releases }, null, 0) + '\n')
console.log(`changelog: ${releases.reduce((n, r) => n + r.commits.length, 0)} cambios en ${releases.length} versiones`)
