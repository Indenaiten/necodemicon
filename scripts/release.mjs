// Prepara la carpeta que se publica en la rama «release»: solo lo necesario para ejecutar Necodemicon,
// ya compilado, para que `pnpm add -g github:Indenaiten/necodemicon#release` no tenga que compilar nada.
// Uso: node scripts/release.mjs <carpeta-destino>   (después de `npm run build`)
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.resolve(process.argv[2] ?? 'release')
if (!fs.existsSync(path.join(root, 'dist', 'cli.js'))) throw new Error('Falta dist/: ejecuta antes «npm run build».')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
fs.cpSync(path.join(root, 'dist'), path.join(out, 'dist'), { recursive: true })
for (const f of ['README.md', 'LICENSE']) fs.copyFileSync(path.join(root, f), path.join(out, f))

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const commit = process.env.GITHUB_SHA ?? execSync('git rev-parse HEAD', { cwd: root }).toString().trim()
const release = {
  name: pkg.name,
  version: pkg.version,
  description: pkg.description,
  license: pkg.license,
  type: pkg.type,
  bin: pkg.bin,
  files: ['dist'],
  engines: pkg.engines,
  repository: pkg.repository,
  dependencies: pkg.dependencies,
}
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify(release, null, 2) + '\n')
fs.writeFileSync(
  path.join(out, 'dist', 'build.json'),
  JSON.stringify({ version: pkg.version, commit, date: new Date().toISOString() }, null, 2) + '\n',
)
console.log(`Release ${pkg.version} (${commit.slice(0, 7)}) preparada en ${out}`)
