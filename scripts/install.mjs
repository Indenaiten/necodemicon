// `pnpm run install`: compila y registra el comando «neco» en este equipo.
// Se omite cuando lo lanza `pnpm install` / `npm install` (ciclo de vida), para no compilar sin que nadie lo pida.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const cmd = process.env.npm_command
if (cmd === 'install' || cmd === 'ci' || process.env.NECO_SKIP_INSTALL) process.exit(0)

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const run = (...a) => {
  const r = spawnSync(process.execPath, a, { cwd: root, stdio: 'inherit' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}
run('node_modules/typescript/bin/tsc', '-p', '.')
run('node_modules/vite/bin/vite.js', 'build')
run('scripts/changelog.mjs')
run('dist/cli.js', 'install')
