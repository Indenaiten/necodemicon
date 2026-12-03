#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createDemo } from './demo.js'
import { createServer } from './server.js'
import { initProject, isProject, Project } from './store.js'

const VERSION = '0.1.0'
const help = `Necodemicon ${VERSION} · gestor de proyectos estilo Jira sobre Markdown

Uso:
  neco [carpeta]                     Abre el proyecto en el navegador (o el selector)
  neco open [carpeta] [--port 4646] [--no-open]
  neco update [--check]              Actualiza Necodemicon (git pull + dependencias + compilar)
  neco install                       Instala el comando «neco» en este equipo (PATH)
  neco summon NOMBRE|. [--key CLAVE] Crea el proyecto en NOMBRE (o en la carpeta actual con «.»), con package.json (pnpm start) y git
  neco init [carpeta] [--name "Nombre"] [--key CLAVE]
  neco demo [carpeta]                Crea un proyecto de ejemplo y lo abre
  neco new "Título" [--type bug] [--priority high] [--assignee ana] [--sprint S-2]
  neco list [--status todo] [--assignee ana] [--open]
  neco show ID
  neco move ID ESTADO
  neco comment ID "Texto"

Los datos viven en archivos Markdown dentro de la carpeta: versiónalos con Git.`

const argv = process.argv.slice(2)
const flags: Record<string, string | boolean> = {}
const args: string[] = []
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a.startsWith('--')) {
    const [k, v] = a.slice(2).split('=')
    if (v !== undefined) flags[k] = v
    else if (argv[i + 1] && !argv[i + 1].startsWith('--') && !['open', 'no-open', 'json'].includes(k)) flags[k] = argv[++i]
    else flags[k] = true
  } else if (a === '-h') flags.help = true
  else if (a === '-v') flags.version = true
  else args.push(a)
}
const commands = ['open', 'init', 'summon', 'install', 'update', 'demo', 'new', 'list', 'show', 'move', 'comment', 'help', 'version']
const cmd = commands.includes(args[0]) ? args.shift()! : 'open'
const flag = (k: string) => (typeof flags[k] === 'string' ? (flags[k] as string) : undefined)

/** Busca necodemicon.yaml hacia arriba desde el directorio actual. */
function findRoot(start = process.cwd()) {
  let d = path.resolve(start)
  for (;;) {
    if (isProject(d)) return d
    const up = path.dirname(d)
    if (up === d) return undefined
    d = up
  }
}
const project = () => {
  const root = flag('dir') ? path.resolve(flag('dir')!) : findRoot()
  if (!root) {
    console.error('No estás dentro de un proyecto de Necodemicon. Crea uno con: neco init')
    process.exit(1)
  }
  return new Project(root)
}

function browse(url: string) {
  const [cmd, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
  try {
    spawn(cmd, a as string[], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  } catch {}
}

function serve(root: string | undefined) {
  const port = Number(flag('port') ?? process.env.PORT ?? 4646)
  const server = createServer({ root })
  server.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') {
      console.error(`El puerto ${port} está ocupado. ¿Ya está abierto Necodemicon? Prueba con --port ${port + 1}.`)
      process.exit(1)
    }
    throw e
  })
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/`
    console.log(`Necodemicon · ${url}` + (root ? `\nProyecto: ${root}` : '\nSin proyecto: elige o crea uno en el navegador.'))
    console.log('Pulsa Ctrl+C para cerrar.')
    if (flags.open !== false && !flags['no-open']) browse(url)
  })
}

function table(rows: Record<string, unknown>[]) {
  if (!rows.length) return console.log('(sin resultados)')
  const keys = Object.keys(rows[0])
  const w = keys.map((k) => Math.min(60, Math.max(k.length, ...rows.map((r) => String(r[k] ?? '').length))))
  const line = (vals: unknown[]) =>
    vals
      .map((v, i) =>
        String(v ?? '')
          .slice(0, w[i])
          .padEnd(w[i]),
      )
      .join('  ')
  console.log(line(keys))
  console.log(w.map((n) => '─'.repeat(n)).join('  '))
  for (const r of rows) console.log(line(keys.map((k) => r[k])))
}

try {
  if (flags.version || cmd === 'version') console.log(VERSION)
  else if (flags.help || cmd === 'help') console.log(help)
  else if (cmd === 'open') {
    const dir = args[0] ? path.resolve(args[0]) : findRoot()
    if (args[0] && !isProject(dir!)) {
      console.error(`${dir} no es un proyecto. Créalo con: neco init "${args[0]}"`)
      process.exit(1)
    }
    serve(dir)
  } else if (cmd === 'update') {
    // Se actualiza la instalación de Necodemicon (la carpeta del repositorio de donde sale este comando), no el proyecto actual.
    const home = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
    const win = process.platform === 'win32'
    // `net`: comandos que hablan con el remoto; usan tu terminal para que SSH pueda pedir la contraseña de la clave.
    const sh = (c: string, a: string[], quiet = false, net = false) =>
      spawnSync(c, a, { cwd: home, encoding: 'utf8', shell: win, stdio: quiet ? 'pipe' : 'inherit', env: { ...process.env, NECO_SKIP_INSTALL: '1', ...(net ? {} : { GIT_TERMINAL_PROMPT: '0' }) } })
    const gitOut = (...a: string[]) => {
      const r = sh('git', a, true)
      return r.status === 0 ? String(r.stdout).trim() : undefined
    }
    if (!fs.existsSync(path.join(home, '.git')) || gitOut('--version') === undefined) {
      console.error(`Necodemicon no está instalado desde un repositorio Git (${home}); no se puede actualizar solo.\nDescarga la versión nueva o clona el repositorio y ejecuta «pnpm run install».`)
      process.exit(1)
    }
    const branch = gitOut('rev-parse', '--abbrev-ref', 'HEAD')
    if (!gitOut('rev-parse', '--abbrev-ref', '@{u}')) {
      console.error(`La rama «${branch}» de ${home} no tiene remoto configurado.`)
      process.exit(1)
    }
    console.log(`Necodemicon ${VERSION} · ${home} · rama ${branch}`)
    process.stdout.write('Buscando novedades… ')
    const f = sh('git', ['fetch', '--quiet'], false, true)
    if (f.status !== 0) {
      console.error('\nNo se pudo consultar el remoto. Prueba «git -C "' + home + '" fetch» para ver el motivo (clave SSH sin cargar en el agente, sin red…).')
      process.exit(1)
    }
    const [ahead, behind] = (gitOut('rev-list', '--left-right', '--count', 'HEAD...@{u}') ?? '0\t0').split(/\s+/).map(Number)
    if (!behind) {
      console.log('ya tienes la última versión.' + (ahead ? ` (${ahead} commit(s) locales sin enviar)` : ''))
      process.exit(0)
    }
    console.log(`hay ${behind} cambio(s):`)
    console.log(gitOut('log', '--oneline', '-n', '10', 'HEAD..@{u}') ?? '')
    if (flags.check) process.exit(0)
    const before = gitOut('rev-parse', '--short', 'HEAD')
    console.log('\n» Descargando')
    if (sh('git', ['pull', '--ff-only'], false, true).status !== 0) {
      console.error('\nNo se pudo actualizar sin conflictos. Revisa los cambios locales de ' + home + ' (git status).')
      process.exit(1)
    }
    const pm = fs.existsSync(path.join(home, 'pnpm-lock.yaml')) && sh('pnpm', ['--version'], true).status === 0 ? 'pnpm' : 'npm'
    console.log(`\n» Instalando dependencias (${pm})`)
    if (sh(pm, ['install']).status !== 0) process.exit(1)
    console.log('\n» Compilando')
    if (sh(pm, ['run', 'build']).status !== 0) process.exit(1)
    console.log(`\nActualizado ${before} → ${gitOut('rev-parse', '--short', 'HEAD')}. Si tienes el dashboard abierto, ciérralo y vuelve a lanzar «neco open» (o «pnpm start»).`)
  } else if (cmd === 'install') {
    const cli = fileURLToPath(import.meta.url)
    if (process.platform === 'win32') {
      const bin = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Necodemicon', 'bin')
      fs.mkdirSync(bin, { recursive: true })
      for (const n of ['neco', 'necodemicon']) fs.writeFileSync(path.join(bin, n + '.cmd'), `@echo off\r\n"${process.execPath}" "${cli}" %*\r\n`)
      const q = bin.replace(/'/g, "''")
      const ps = `$b='${q}';$p=[Environment]::GetEnvironmentVariable('Path','User');if(-not(($p -split ';') -contains $b)){[Environment]::SetEnvironmentVariable('Path',(($p+'').TrimEnd(';')+';'+$b),'User');'nuevo'}`
      const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8' })
      if (r.error || r.status !== 0) console.error('No se pudo modificar el PATH: ' + (r.stderr || r.error?.message))
      console.log(`Comando «neco» instalado en ${bin}`)
      console.log(r.stdout.includes('nuevo') ? 'Añadido al PATH. Abre una terminal NUEVA para usarlo.' : 'Ya estaba en el PATH.')
    } else {
      const bin = path.join(os.homedir(), '.local', 'bin')
      fs.mkdirSync(bin, { recursive: true })
      for (const n of ['neco', 'necodemicon']) {
        const f = path.join(bin, n)
        fs.writeFileSync(f, `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`, { mode: 0o755 })
      }
      console.log(`Comando «neco» instalado en ${bin}`)
      if (!(process.env.PATH ?? '').split(path.delimiter).includes(bin)) console.log(`Añade ${bin} a tu PATH (por ejemplo en ~/.bashrc: export PATH="$HOME/.local/bin:$PATH").`)
    }
    console.log('Prueba: neco summon mi-proyecto-wiki')
  } else if (cmd === 'summon') {
    const name = args[0]
    if (!name) {
      console.error('Falta el nombre. Uso: neco summon mi-proyecto-wiki')
      process.exit(1)
    }
    const dir = path.resolve(name)
    const root = initProject(dir, { name: flag('name') ?? path.basename(dir), key: flag('key')?.toUpperCase() })
    const pkg = path.join(root, 'package.json')
    if (!fs.existsSync(pkg))
      fs.writeFileSync(
        pkg,
        JSON.stringify({ name: path.basename(root).toLowerCase().replace(/[^a-z0-9-_.]+/g, '-'), private: true, scripts: { start: 'neco open' } }, null, 2) + '\n',
      )
    else {
      const j = JSON.parse(fs.readFileSync(pkg, 'utf8'))
      j.scripts = j.scripts ?? {}
      if (!j.scripts.start) {
        j.scripts.start = 'neco open'
        fs.writeFileSync(pkg, JSON.stringify(j, null, 2) + '\n')
      } else if (j.scripts.start !== 'neco open') console.log('Aviso: package.json ya tiene un script «start»; no se ha tocado. Usa «neco open» para abrir el dashboard.')
    }
    const ign = path.join(root, '.gitignore')
    if (!fs.existsSync(ign)) fs.writeFileSync(ign, 'node_modules/\n.DS_Store\n')
    if (!fs.existsSync(path.join(root, '.git')) && spawnSync('git', ['init', '-q'], { cwd: root }).status === 0) console.log('Repositorio git iniciado.')
    const p = new Project(root)
    console.log(`Proyecto «${p.config().name}» (${p.config().key}) creado en ${root}\n\n  cd ${path.basename(root)}\n  pnpm start     # abre el dashboard`)
  } else if (cmd === 'init') {
    const root = initProject(args[0] ?? '.', { name: flag('name'), key: flag('key')?.toUpperCase() })
    const p = new Project(root)
    console.log(`Proyecto «${p.config().name}» (${p.config().key}) listo en ${root}\nÁbrelo con: neco open "${root}"`)
  } else if (cmd === 'demo') {
    const root = createDemo(args[0] ?? 'ludocon-demo')
    console.log('Proyecto de ejemplo creado en ' + root)
    serve(root)
  } else if (cmd === 'new') {
    const p = project()
    const i = p.create({
      title: args.join(' '),
      type: flag('type'),
      priority: flag('priority'),
      assignee: flag('assignee'),
      sprint: flag('sprint'),
      parent: flag('parent'),
      status: flag('status'),
      template: flag('template'),
      labels: flag('labels')
        ?.split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      points: flag('points') ? Number(flag('points')) : undefined,
      body: flag('body'),
    })
    console.log(flags.json ? JSON.stringify(i, null, 2) : `${i.id} creada: ${i.title}`)
  } else if (cmd === 'list') {
    const p = project()
    const c = p.config()
    const cat = (s: string) => c.statuses.find((x) => x.id === s)?.category
    const rows = p
      .issues()
      .filter((i) => !flag('status') || i.status === flag('status'))
      .filter((i) => !flag('assignee') || i.assignee === flag('assignee'))
      .filter((i) => !flag('sprint') || i.sprint === flag('sprint'))
      .filter((i) => !flags.open || cat(i.status) !== 'done')
    if (flags.json) console.log(JSON.stringify(rows, null, 2))
    else table(rows.map((i) => ({ id: i.id, tipo: i.type, estado: i.status, prioridad: i.priority, asignada: i.assignee ?? '', título: i.title })))
  } else if (cmd === 'show') {
    const d = project().detail(args[0])
    if (flags.json) console.log(JSON.stringify(d, null, 2))
    else {
      const i = d.issue
      console.log(`${i.id} · ${i.title}\n${i.type} · ${i.status} · ${i.priority}${i.assignee ? ' · @' + i.assignee : ''}${i.sprint ? ' · ' + i.sprint : ''}\n`)
      if (i.body.trim()) console.log(i.body.trim() + '\n')
      for (const c of d.comments) console.log(`— ${c.author} (${c.created.slice(0, 16).replace('T', ' ')}): ${c.body}`)
    }
  } else if (cmd === 'move') {
    const i = project().update(args[0], { status: args[1] })
    console.log(`${i.id} → ${i.status}`)
  } else if (cmd === 'comment') {
    project().addComment(args[0], args.slice(1).join(' '))
    console.log('Comentario añadido a ' + args[0])
  }
} catch (e) {
  console.error((e as Error).message)
  process.exit(1)
}
