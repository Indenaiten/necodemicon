import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { parse, stringify } from 'yaml'
import { defaultConfig, fail, keyFrom, normalizeConfig, slug, validateConfig } from './config.js'
import type { Attachment, Comment, Config, HistoryEntry, Issue, IssueDetail, Link, Sprint, Template } from './types.js'

/*
 Formato en disco (todo texto, pensado para Git):

   necodemicon.yaml                 configuración del proyecto
   issues/KEY-12.md                 una issue: frontmatter YAML + descripción Markdown
   issues/KEY-12/comments/*.md      un archivo por comentario (sin conflictos al fusionar)
   issues/KEY-12/attachments/*      adjuntos
   issues/KEY-12/history.jsonl      registro de cambios (merge=union en .gitattributes)
   sprints/S-3.md                   sprint: frontmatter + notas
   sprints/history.jsonl            registro de cambios de los sprints
   templates/bug.md                 plantillas de issue
*/

export const CONFIG_FILE = 'necodemicon.yaml'
const FM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

export function readFrontmatter(text: string) {
  const m = FM.exec(text)
  if (!m) return { meta: {} as Record<string, unknown>, body: text }
  let meta: Record<string, unknown> = {}
  try {
    meta = (parse(m[1]) as Record<string, unknown>) ?? {}
  } catch (e) {
    fail(422, 'Frontmatter YAML inválido: ' + (e as Error).message)
  }
  return { meta, body: text.slice(m[0].length) }
}
export function writeFrontmatter(meta: Record<string, unknown>, body: string) {
  const clean = Object.fromEntries(
    Object.entries(meta).filter(
      ([, v]) =>
        v !== undefined &&
        v !== null &&
        v !== '' &&
        !(Array.isArray(v) && v.length === 0) &&
        !(typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0),
    ),
  )
  const b = body.replace(/^\s*\n/, '').replace(/\s*$/, '')
  return '---\n' + stringify(clean, { lineWidth: 0 }) + '---\n' + (b ? '\n' + b + '\n' : '')
}

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
const str = (v: unknown) => (v === undefined || v === null ? undefined : String(v))
const DATE = /^\d{4}-\d{2}-\d{2}$/
const day = (v: unknown) => {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = str(v)
  return s && DATE.test(s) ? s : undefined
}
const iso = (v: unknown) => (v instanceof Date ? v.toISOString().replace(/\.\d{3}Z$/, 'Z') : str(v))

/** Atributos de Git para que los registros se fusionen sin conflictos. */
const gitattributes = '**/history.jsonl merge=union\n'

const mimeTypes: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.weba': 'audio/webm',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
export const mimeOf = (file: string) => mimeTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
const kindOf = (mime: string): Attachment['kind'] =>
  mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : mime === 'application/pdf' ? 'pdf' : 'file'

/** Nombre de usuario: NECO_USER, el user.name de Git o el usuario del sistema. */
export function whoami(cwd?: string) {
  if (process.env.NECO_USER) return process.env.NECO_USER
  try {
    const n = execFileSync('git', ['config', 'user.name'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    }).trim()
    if (n) return n
  } catch {}
  return os.userInfo().username
}

export const isProject = (dir: string) => fs.existsSync(path.join(dir, CONFIG_FILE))

/** Crea un proyecto en la carpeta (conserva lo que ya exista). */
export function initProject(dir: string, o: { name?: string; key?: string; user?: string } = {}) {
  const root = path.resolve(dir)
  fs.mkdirSync(root, { recursive: true })
  if (!isProject(root)) {
    const name = o.name || path.basename(root)
    const c = defaultConfig(name, (o.key || keyFrom(name)).toUpperCase())
    const user = o.user ?? whoami(root)
    if (user) c.members = [{ id: slug(user), name: user, color: '#2f6fed' }]
    validateConfig(c)
    fs.writeFileSync(path.join(root, CONFIG_FILE), configText(c))
  }
  for (const d of ['issues', 'sprints', 'templates']) fs.mkdirSync(path.join(root, d), { recursive: true })
  const attrs = path.join(root, '.gitattributes')
  const current = fs.existsSync(attrs) ? fs.readFileSync(attrs, 'utf8') : ''
  if (!current.includes('history.jsonl merge=union')) fs.writeFileSync(attrs, current + (current && !current.endsWith('\n') ? '\n' : '') + gitattributes)
  const tdir = path.join(root, 'templates')
  if (!fs.readdirSync(tdir).length) {
    const t = (file: string, meta: Record<string, unknown>, body: string) => fs.writeFileSync(path.join(tdir, file), writeFrontmatter(meta, body))
    t(
      'bug.md',
      { name: 'Bug', type: 'bug', priority: 'high', labels: [] },
      '## Pasos para reproducir\n\n1. \n\n## Resultado esperado\n\n## Resultado actual\n\n## Entorno\n',
    )
    t(
      'historia.md',
      { name: 'Historia de usuario', type: 'story', priority: 'medium' },
      'Como **[rol]** quiero **[objetivo]** para **[beneficio]**.\n\n## Criterios de aceptación\n\n- [ ] \n- [ ] \n',
    )
    t(
      'spike.md',
      { name: 'Investigación (spike)', type: 'task', priority: 'medium', title: 'Investigar: ' },
      '## Pregunta a responder\n\n## Opciones\n\n## Conclusión\n',
    )
  }
  return root
}

/** Extensión de una imagen según su cabecera (no se fía del nombre). */
export function imageExt(data: Buffer) {
  const h = data.subarray(0, 12)
  if (h[0] === 0x89 && h.toString('latin1', 1, 4) === 'PNG') return 'png'
  if (h[0] === 0xff && h[1] === 0xd8) return 'jpg'
  if (h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  if (h.toString('latin1', 0, 3) === 'GIF') return 'gif'
  return fail(415, 'Formato no admitido: usa PNG, JPG, WebP o GIF.')
}

function configText(c: Config) {
  return '# Proyecto de Necodemicon. Edítalo aquí o desde Ajustes en la aplicación.\n' + stringify(c, { lineWidth: 0 })
}

const safeName = (n: string) => {
  const base = path
    .basename(n.normalize('NFC'))
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '_')
    .trim()
  if (!base) fail(400, 'Nombre de archivo inválido.')
  return base.slice(0, 120)
}

export class Project {
  readonly root: string
  user: string
  private configCache?: { mtime: number; config: Config }
  private issueCache = new Map<string, { mtime: number; issue: Issue }>()

  constructor(root: string, user?: string) {
    this.root = path.resolve(root)
    if (!isProject(this.root)) fail(404, 'La carpeta no es un proyecto de Necodemicon: ' + this.root)
    this.user = user ?? whoami(this.root)
    // Git no guarda carpetas vacías: en un clon recién hecho pueden faltar.
    for (const d of ['issues', 'sprints', 'templates']) fs.mkdirSync(path.join(this.root, d), { recursive: true })
  }

  private p(...parts: string[]) {
    return path.join(this.root, ...parts)
  }
  private checkId(id: string) {
    if (!/^[A-Z][A-Z0-9]*-\d+$/.test(id)) fail(400, 'Identificador de issue inválido: ' + id)
    return id
  }

  // ───────────── Configuración ─────────────
  config(): Config {
    const file = this.p(CONFIG_FILE)
    const mtime = fs.statSync(file).mtimeMs
    if (this.configCache?.mtime === mtime) return this.configCache.config
    let raw: unknown
    try {
      raw = parse(fs.readFileSync(file, 'utf8'))
    } catch (e) {
      fail(422, 'necodemicon.yaml no es YAML válido: ' + (e as Error).message)
    }
    const config = normalizeConfig(raw, path.basename(this.root))
    this.configCache = { mtime, config }
    return config
  }
  saveConfig(next: Config, renames: { statuses?: Record<string, string> } = {}) {
    const c = validateConfig(next)
    const prev = this.config()
    // La foto de perfil se gestiona aparte (setAvatar): un borrador antiguo de Ajustes no debe perderla.
    for (const m of c.members) {
      const old = prev.members.find((x) => x.id === m.id)?.avatar
      if (!m.avatar && old) m.avatar = old
      if (m.avatar && !fs.existsSync(this.p('avatars', path.basename(m.avatar)))) delete m.avatar
    }
    // Imágenes de apariencia que dejan de usarse: fuera del repositorio.
    for (const k of ['icon', 'cover'] as const) {
      const was = prev.appearance[k]
      const now = c.appearance[k]
      if (now?.startsWith('img:') && !fs.existsSync(this.p('assets', path.basename(now.slice(4))))) delete c.appearance[k]
      if (was?.startsWith('img:') && was !== now) fs.rmSync(this.p('assets', path.basename(was.slice(4))), { force: true })
    }
    // Estados eliminados: las issues que los usen se mueven al que se indique.
    const removed = prev.statuses.filter((s) => !c.statuses.some((n) => n.id === s.id))
    for (const s of removed) {
      const using = this.issues().filter((i) => i.status === s.id)
      if (!using.length) continue
      const target = renames.statuses?.[s.id]
      if (!target || !c.statuses.some((n) => n.id === target)) fail(409, `El estado «${s.name}» tiene ${using.length} issues: elige a qué estado moverlas.`)
      for (const i of using) this.update(i.id, { status: target })
    }
    fs.writeFileSync(this.p(CONFIG_FILE), configText(c))
    this.configCache = undefined
    return this.config()
  }
  // ───────────── Fotos de perfil ─────────────
  avatarPath(file: string) {
    if (!/^[\w.-]+\.(png|jpe?g|webp|gif)$/i.test(file)) fail(400, 'Nombre de imagen inválido.')
    const f = this.p('avatars', file)
    if (!fs.existsSync(f)) fail(404, 'No existe la imagen.')
    return f
  }
  /** Guarda (o quita, con null) la foto de un miembro en avatars/ y la enlaza en necodemicon.yaml. */
  setAvatar(memberId: string, data: Buffer | null) {
    const c = this.config()
    let m = c.members.find((x) => x.id === memberId)
    if (!m) {
      if (memberId !== this.me()) fail(404, 'No existe la persona ' + memberId + '.')
      m = { id: memberId, name: this.user || memberId }
      c.members.push(m)
    }
    const dir = this.p('avatars')
    const ext = data ? imageExt(data) : undefined
    const safe = slug(memberId) || 'persona'
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.startsWith(safe + '-')) fs.rmSync(path.join(dir, f), { force: true })
    if (data) {
      fs.mkdirSync(dir, { recursive: true })
      m.avatar = `${safe}-${Date.now().toString(36)}.${ext}`
      fs.writeFileSync(path.join(dir, m.avatar), data)
    } else delete m.avatar
    fs.writeFileSync(this.p(CONFIG_FILE), configText(validateConfig(c)))
    this.configCache = undefined
    return this.config()
  }
  // ───────────── Apariencia ─────────────
  assetPath(file: string) {
    if (!/^[\w.-]+\.(png|jpe?g|webp|gif)$/i.test(file)) fail(400, 'Nombre de imagen inválido.')
    const f = this.p('assets', file)
    if (!fs.existsSync(f)) fail(404, 'No existe la imagen.')
    return f
  }
  /** Guarda (o quita, con null) el icono o la portada del proyecto en assets/ y lo enlaza en la apariencia. */
  setAppearanceImage(kind: 'icon' | 'cover', data: Buffer | null) {
    const c = this.config()
    const dir = this.p('assets')
    const prev = c.appearance[kind]
    if (prev?.startsWith('img:')) fs.rmSync(path.join(dir, path.basename(prev.slice(4))), { force: true })
    if (data) {
      const name = `${kind}-${Date.now().toString(36)}.${imageExt(data)}`
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, name), data)
      c.appearance[kind] = 'img:' + name
    } else c.appearance[kind] = kind === 'icon' ? 'initials' : 'none'
    fs.writeFileSync(this.p(CONFIG_FILE), configText(validateConfig(c)))
    this.configCache = undefined
    return this.config()
  }
  /** Miembro que corresponde al usuario actual (por id, nombre o email). */
  /** Agente de IA que actúa sobre el proyecto (sus cambios quedan firmados como suyos, no de la persona). */
  agent?: { id: string; name: string }
  /** Hace que las acciones se registren como del agente `name` (por ejemplo «Claude Code»). */
  asAgent(name: string) {
    const id = 'ia-' + (slug(name) || 'agente')
    this.agent = { id, name }
    return this
  }
  me() {
    if (this.agent) return this.agent.id
    return this.human()
  }
  /** La persona del equipo (aunque actúe un agente en su nombre). */
  human() {
    const u = this.user.toLowerCase()
    const m = this.config().members.find((m) => m.id === slug(this.user) || m.name.toLowerCase() === u || m.email?.toLowerCase() === u)
    return m?.id ?? slug(this.user)
  }

  // ───────────── Issues ─────────────
  private issueFile(id: string) {
    return this.p('issues', this.checkId(id) + '.md')
  }
  private issueDir(id: string) {
    return this.p('issues', this.checkId(id))
  }
  private parseIssue(file: string): Issue | undefined {
    const stat = fs.statSync(file, { throwIfNoEntry: false })
    if (!stat?.isFile()) return
    const cached = this.issueCache.get(file)
    if (cached && cached.mtime === stat.mtimeMs) return cached.issue
    const { meta, body } = readFrontmatter(fs.readFileSync(file, 'utf8'))
    const id = str(meta.id) ?? path.basename(file, '.md')
    const c = this.config()
    const dir = path.join(path.dirname(file), id)
    const count = (sub: string) => {
      try {
        return fs.readdirSync(path.join(dir, sub)).filter((f) => !f.startsWith('.')).length
      } catch {
        return 0
      }
    }
    const boxes = [...body.matchAll(/^\s*[-*+] \[( |x|X)\] /gm)]
    const links: Link[] = Array.isArray(meta.links) ? (meta.links as Link[]).filter((l) => l && typeof l.id === 'string' && typeof l.type === 'string') : []
    const issue: Issue = {
      id,
      title: str(meta.title) ?? '(sin título)',
      type: str(meta.type) ?? c.types[0].id,
      status: str(meta.status) ?? c.statuses[0].id,
      priority: str(meta.priority) ?? c.priorities[Math.floor(c.priorities.length / 2)].id,
      assignee: str(meta.assignee),
      reporter: str(meta.reporter),
      labels: Array.isArray(meta.labels) ? meta.labels.map(String) : [],
      sprint: str(meta.sprint),
      parent: str(meta.parent),
      points: typeof meta.points === 'number' ? meta.points : undefined,
      start: day(meta.start),
      due: day(meta.due),
      links,
      rank: typeof meta.rank === 'number' ? meta.rank : Number(id.split('-')[1]) * 1000,
      created: iso(meta.created) ?? new Date(stat.birthtimeMs || stat.mtimeMs).toISOString(),
      updated: iso(meta.updated) ?? new Date(stat.mtimeMs).toISOString(),
      resolved: iso(meta.resolved),
      fields: meta.fields && typeof meta.fields === 'object' ? (meta.fields as Record<string, unknown>) : {},
      body: body.replace(/^\s*\n/, ''),
      checklist: {
        done: boxes.filter((b) => b[1] !== ' ').length,
        total: boxes.length,
      },
      comments: count('comments'),
      attachments: count('attachments'),
      file: path.relative(this.root, file).split(path.sep).join('/'),
    }
    this.issueCache.set(file, { mtime: stat.mtimeMs, issue })
    return issue
  }
  issues(): Issue[] {
    const dir = this.p('issues')
    if (!fs.existsSync(dir)) return []
    const out: Issue[] = []
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.md')) continue
      try {
        const i = this.parseIssue(path.join(dir, f))
        if (i) out.push(i)
      } catch {
        // Un archivo mal formado no debe tumbar el tablero.
      }
    }
    return out.sort((a, b) => a.rank - b.rank)
  }
  issue(id: string) {
    return this.parseIssue(this.issueFile(id)) ?? fail(404, 'No existe la issue ' + id + '.')
  }
  nextId() {
    const key = this.config().key
    let max = 0
    const dir = this.p('issues')
    if (fs.existsSync(dir))
      for (const f of fs.readdirSync(dir)) {
        const m = /^([A-Z][A-Z0-9]*)-(\d+)(\.md)?$/.exec(f)
        if (m) max = Math.max(max, Number(m[2]))
      }
    return key + '-' + (max + 1)
  }

  private validate(patch: Partial<Issue>, current?: Issue) {
    const c = this.config()
    if (patch.title !== undefined && !String(patch.title).trim()) fail(400, 'El título no puede estar vacío.')
    if (patch.status !== undefined && !c.statuses.some((s) => s.id === patch.status)) fail(400, 'Estado desconocido: ' + patch.status)
    if (patch.type !== undefined && !c.types.some((t) => t.id === patch.type)) fail(400, 'Tipo desconocido: ' + patch.type)
    if (patch.priority !== undefined && !c.priorities.some((t) => t.id === patch.priority)) fail(400, 'Prioridad desconocida: ' + patch.priority)
    for (const k of ['start', 'due'] as const) if (patch[k] && !DATE.test(patch[k]!)) fail(400, 'Fecha inválida (AAAA-MM-DD).')
    if (patch.points !== undefined && patch.points !== null && !(typeof patch.points === 'number' && patch.points >= 0))
      fail(400, 'Los puntos deben ser un número positivo.')
    if (patch.sprint && !this.sprints().some((s) => s.id === patch.sprint)) fail(400, 'Sprint desconocido: ' + patch.sprint)
    if (patch.parent) {
      if (patch.parent === current?.id) fail(400, 'Una issue no puede ser su propio padre.')
      this.issue(patch.parent)
      // Evita ciclos
      let p: string | undefined = patch.parent
      const seen = new Set<string>()
      while (p) {
        if (p === current?.id) fail(400, 'Esa relación padre/hijo crearía un ciclo.')
        if (seen.has(p)) break
        seen.add(p)
        p = this.parseIssue(this.issueFile(p))?.parent
      }
    }
    if (patch.links)
      for (const l of patch.links) {
        if (!['blocks', 'relates', 'duplicates'].includes(l.type)) fail(400, 'Tipo de vínculo inválido.')
        if (l.id === current?.id) fail(400, 'Una issue no puede vincularse consigo misma.')
        this.issue(l.id)
      }
  }

  private writeIssue(issue: Issue, extra: Record<string, unknown> = {}) {
    const c = this.config()
    const file = this.issueFile(issue.id)
    // Conserva claves desconocidas del frontmatter (otras herramientas).
    let keep: Record<string, unknown> = {}
    if (fs.existsSync(file)) keep = readFrontmatter(fs.readFileSync(file, 'utf8')).meta
    const known = new Set([
      'id',
      'title',
      'type',
      'status',
      'priority',
      'assignee',
      'reporter',
      'labels',
      'sprint',
      'parent',
      'points',
      'start',
      'due',
      'links',
      'rank',
      'created',
      'updated',
      'resolved',
      'fields',
    ])
    const meta: Record<string, unknown> = {
      id: issue.id,
      title: issue.title,
      type: issue.type,
      status: issue.status,
      priority: issue.priority,
      assignee: issue.assignee,
      reporter: issue.reporter,
      labels: issue.labels,
      sprint: issue.sprint,
      parent: issue.parent,
      points: issue.points,
      start: issue.start,
      due: issue.due,
      links: issue.links,
      rank: issue.rank,
      created: issue.created,
      updated: issue.updated,
      resolved: issue.resolved,
      fields: issue.fields,
      ...Object.fromEntries(Object.entries(keep).filter(([k]) => !known.has(k))),
      ...extra,
    }
    void c
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = file + '.' + process.pid + '.tmp'
    fs.writeFileSync(tmp, writeFrontmatter(meta, issue.body))
    fs.renameSync(tmp, file)
    this.issueCache.delete(file)
    return this.issue(issue.id)
  }

  private log(file: string, entries: HistoryEntry[]) {
    if (!entries.length) return
    if (this.agent) entries = entries.map((e) => ({ ...e, agent: this.agent!.name, for: this.human() }))
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.appendFileSync(file, entries.map((e) => JSON.stringify(e)).join('\n') + '\n')
  }
  history(id: string): HistoryEntry[] {
    const file = path.join(this.issueDir(id), 'history.jsonl')
    if (!fs.existsSync(file)) return []
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap((l) => {
        try {
          return [JSON.parse(l) as HistoryEntry]
        } catch {
          return []
        }
      })
      .sort((a, b) => a.at.localeCompare(b.at))
  }
  /** Actividad reciente de todo el proyecto (issues y sprints). */
  activity(limit = 200): HistoryEntry[] {
    const out: (HistoryEntry & { n: number })[] = []
    const dir = this.p('issues')
    if (fs.existsSync(dir))
      for (const d of fs.readdirSync(dir, { withFileTypes: true }))
        if (d.isDirectory() && /^[A-Z][A-Z0-9]*-\d+$/.test(d.name)) this.history(d.name).forEach((e, n) => out.push({ ...e, issue: d.name, n }))
    this.sprintHistory().forEach((e, n) => out.push({ ...e, n }))
    // Mismo segundo: lo escrito después va antes.
    return out
      .sort((a, b) => b.at.localeCompare(a.at) || b.n - a.n)
      .slice(0, limit)
      .map(({ n: _, ...e }) => e)
  }

  create(input: Partial<Issue> & { title: string; template?: string }) {
    const c = this.config()
    let tpl: Template | undefined
    if (input.template) tpl = this.templates().find((t) => t.slug === input.template) ?? fail(404, 'Plantilla desconocida.')
    const typeId = input.type ?? tpl?.type ?? c.types.find((t) => !t.kind || t.kind === 'standard')?.id ?? c.types[0].id
    const type = c.types.find((t) => t.id === typeId)
    const draft: Partial<Issue> = {
      ...input,
      title: ((tpl?.title && !input.title?.startsWith(tpl.title) ? tpl.title : '') + (input.title ?? '')).trim(),
      type: typeId,
      priority: input.priority ?? tpl?.priority ?? c.priorities[Math.floor(c.priorities.length / 2)].id,
      status: input.status ?? c.statuses[0].id,
      labels: input.labels ?? tpl?.labels ?? [],
    }
    if (type?.kind === 'subtask' && !draft.parent) fail(400, 'Una subtarea necesita una issue padre.')
    this.validate(draft)
    const ranks = this.issues().map((i) => i.rank)
    for (let attempt = 0; attempt < 5; attempt++) {
      const id = this.nextId()
      const file = this.issueFile(id)
      try {
        fs.writeFileSync(file, '', { flag: 'wx' }) // reserva el id
      } catch {
        continue
      }
      const at = now()
      const status = c.statuses.find((s) => s.id === draft.status)!
      const issue: Issue = {
        id,
        title: draft.title!,
        type: draft.type!,
        status: draft.status!,
        priority: draft.priority!,
        assignee: draft.assignee || undefined,
        reporter: draft.reporter ?? this.me(),
        labels: draft.labels ?? [],
        sprint: draft.sprint || undefined,
        parent: draft.parent || undefined,
        points: draft.points ?? undefined,
        start: draft.start,
        due: draft.due,
        links: draft.links ?? [],
        rank: input.rank ?? (ranks.length ? Math.max(...ranks) + 1000 : 1000),
        created: at,
        updated: at,
        resolved: status.category === 'done' ? at : undefined,
        fields: draft.fields ?? {},
        body: input.body ?? tpl?.body ?? '',
        checklist: { done: 0, total: 0 },
        comments: 0,
        attachments: 0,
        file: '',
      }
      this.log(path.join(this.issueDir(id), 'history.jsonl'), [{ at, by: this.me(), field: 'created', to: issue.title }])
      return this.writeIssue(issue)
    }
    return fail(409, 'No se pudo reservar un identificador nuevo.')
  }

  update(id: string, patch: Partial<Issue> & { expected?: string }) {
    const current = this.issue(id)
    if (patch.expected && patch.expected !== current.updated)
      fail(409, `La issue ${id} cambió mientras la editabas (quizá en otro editor o tras un git pull). Recarga para ver la última versión.`)
    const allowed: (keyof Issue)[] = [
      'title',
      'type',
      'status',
      'priority',
      'assignee',
      'reporter',
      'labels',
      'sprint',
      'parent',
      'points',
      'start',
      'due',
      'links',
      'rank',
      'fields',
      'body',
    ]
    const clean: Partial<Issue> = {}
    for (const k of allowed) if (k in patch) (clean as Record<string, unknown>)[k] = (patch as Record<string, unknown>)[k] ?? undefined
    for (const k of ['assignee', 'sprint', 'parent', 'start', 'due'] as const) if (k in clean && !clean[k]) clean[k] = undefined
    if ('points' in clean && (clean.points as unknown) === '') clean.points = undefined
    if (clean.title !== undefined) clean.title = String(clean.title).trim()
    this.validate(clean, current)
    const next: Issue = { ...current, ...clean }
    const c = this.config()
    const cat = (s: string) => c.statuses.find((x) => x.id === s)?.category
    if (clean.status && clean.status !== current.status) {
      if (cat(clean.status) === 'done' && cat(current.status) !== 'done') next.resolved = now()
      if (cat(clean.status) !== 'done') next.resolved = undefined
    }
    const at = now()
    const entries: HistoryEntry[] = []
    for (const k of Object.keys(clean) as (keyof Issue)[]) {
      if (k === 'rank') continue
      const a = current[k],
        b = next[k]
      if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) continue
      entries.push(k === 'body' ? { at, by: this.me(), field: 'body' } : { at, by: this.me(), field: k, from: a, to: b })
    }
    if (!entries.length && clean.rank === undefined) return current
    if (entries.length) next.updated = at
    this.log(path.join(this.issueDir(id), 'history.jsonl'), entries)
    return this.writeIssue(next)
  }

  remove(id: string) {
    this.issue(id)
    // Las hijas y vínculos que apuntan a esta issue se limpian.
    for (const i of this.issues()) {
      if (i.parent === id) this.update(i.id, { parent: undefined })
      if (i.links.some((l) => l.id === id)) this.update(i.id, { links: i.links.filter((l) => l.id !== id) })
    }
    fs.rmSync(this.issueFile(id), { force: true })
    fs.rmSync(this.issueDir(id), { recursive: true, force: true })
    this.issueCache.delete(this.issueFile(id))
    return { id }
  }

  detail(id: string): IssueDetail {
    const issue = this.issue(id)
    const all = this.issues()
    const byId = new Map(all.map((i) => [i.id, i]))
    const linked: IssueDetail['linked'] = []
    for (const l of issue.links) {
      const t = byId.get(l.id)
      if (t) linked.push({ type: l.type, issue: t })
    }
    // Vínculos inversos: «bloqueada por», «relacionada», «duplicada por».
    for (const o of all)
      for (const l of o.links)
        if (l.id === id)
          linked.push({
            type: l.type === 'blocks' ? 'blocked-by' : l.type === 'duplicates' ? 'duplicated-by' : 'relates',
            issue: o,
          })
    return {
      issue,
      comments: this.comments(id),
      attachments: this.attachments(id),
      history: this.history(id),
      children: all.filter((i) => i.parent === id),
      linked,
    }
  }

  // ───────────── Comentarios ─────────────
  comments(id: string): Comment[] {
    const dir = path.join(this.issueDir(id), 'comments')
    if (!fs.existsSync(dir)) return []
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => {
        const { meta, body } = readFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8'))
        return {
          id: f.slice(0, -3),
          author: str(meta.author) ?? '?',
          created: iso(meta.created) ?? '',
          ...(meta.edited ? { edited: iso(meta.edited) } : {}),
          ...(meta.agent ? { agent: str(meta.agent), for: str(meta.for) } : {}),
          body: body.trim(),
        }
      })
      .sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id))
  }
  addComment(id: string, body: string) {
    this.issue(id)
    if (!body?.trim()) fail(400, 'El comentario está vacío.')
    const at = now()
    const dir = path.join(this.issueDir(id), 'comments')
    fs.mkdirSync(dir, { recursive: true })
    const cid = at.replace(/[-:]/g, '').replace('Z', '') + '-' + slug(this.me()).slice(0, 20) + '-' + Math.random().toString(36).slice(2, 6)
    fs.writeFileSync(path.join(dir, cid + '.md'), writeFrontmatter({ author: this.me(), created: at, ...(this.agent ? { agent: this.agent.name, for: this.human() } : {}) }, body))
    this.log(path.join(this.issueDir(id), 'history.jsonl'), [{ at, by: this.me(), field: 'comment', to: cid }])
    this.touch(id)
    return this.comments(id).find((c) => c.id === cid)!
  }
  editComment(id: string, cid: string, body: string) {
    const file = this.commentFile(id, cid)
    const { meta } = readFrontmatter(fs.readFileSync(file, 'utf8'))
    if (String(meta.author) !== this.me()) fail(403, 'Solo puedes editar tus comentarios.')
    if (!body?.trim()) fail(400, 'El comentario está vacío.')
    fs.writeFileSync(file, writeFrontmatter({ ...meta, edited: now() }, body))
    return this.comments(id).find((c) => c.id === cid)!
  }
  deleteComment(id: string, cid: string) {
    const file = this.commentFile(id, cid)
    const { meta } = readFrontmatter(fs.readFileSync(file, 'utf8'))
    if (String(meta.author) !== this.me()) fail(403, 'Solo puedes borrar tus comentarios.')
    fs.rmSync(file)
    return { id: cid }
  }
  private commentFile(id: string, cid: string) {
    if (!/^[\w.-]+$/.test(cid)) fail(400, 'Comentario inválido.')
    const f = path.join(this.issueDir(id), 'comments', cid + '.md')
    if (!fs.existsSync(f)) fail(404, 'Comentario no encontrado.')
    return f
  }
  /** Marca la issue como actualizada sin cambiar sus campos. */
  private touch(id: string) {
    const i = this.issue(id)
    this.writeIssue({ ...i, updated: now() })
  }

  // ───────────── Adjuntos ─────────────
  attachments(id: string): Attachment[] {
    const dir = path.join(this.issueDir(id), 'attachments')
    if (!fs.existsSync(dir)) return []
    return fs
      .readdirSync(dir)
      .filter((f) => !f.startsWith('.'))
      .map((name) => {
        const s = fs.statSync(path.join(dir, name))
        const type = mimeOf(name)
        return { name, size: s.size, type, kind: kindOf(type), modified: s.mtime.toISOString() }
      })
      .sort((a, b) => a.modified.localeCompare(b.modified))
  }
  attachmentPath(id: string, name: string) {
    const f = path.join(this.issueDir(id), 'attachments', safeName(name))
    if (!fs.existsSync(f)) fail(404, 'Adjunto no encontrado.')
    return f
  }
  /** Reserva un nombre libre para un adjunto nuevo y devuelve su ruta. */
  attachmentTarget(id: string, name: string) {
    this.issue(id)
    const dir = path.join(this.issueDir(id), 'attachments')
    fs.mkdirSync(dir, { recursive: true })
    const clean = safeName(name)
    const ext = path.extname(clean)
    const base = clean.slice(0, clean.length - ext.length)
    let n = clean
    for (let i = 2; fs.existsSync(path.join(dir, n)); i++) n = base + ' (' + i + ')' + ext
    return { file: path.join(dir, n), name: n }
  }
  attached(id: string, name: string) {
    this.log(path.join(this.issueDir(id), 'history.jsonl'), [{ at: now(), by: this.me(), field: 'attachment', to: name }])
    this.touch(id)
    return this.attachments(id).find((a) => a.name === name)!
  }
  /** Todos los adjuntos del proyecto (biblioteca de archivos), los más recientes primero. */
  library(o: { kind?: string; q?: string; limit?: number; offset?: number } = {}) {
    const root = this.p('issues')
    const out: (Attachment & { issue: string })[] = []
    let dirs: fs.Dirent[] = []
    try {
      dirs = fs.readdirSync(root, { withFileTypes: true })
    } catch {}
    const q = o.q?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    for (const d of dirs) {
      if (!d.isDirectory() || !/^[A-Z][A-Z0-9]*-\d+$/.test(d.name)) continue
      const dir = path.join(root, d.name, 'attachments')
      let files: string[] = []
      try {
        files = fs.readdirSync(dir)
      } catch {
        continue
      }
      for (const name of files) {
        if (name.startsWith('.')) continue
        const type = mimeOf(name)
        const kind = kindOf(type)
        if (o.kind && o.kind !== 'all' && (o.kind === 'doc' ? kind !== 'pdf' && kind !== 'file' : kind !== o.kind)) continue
        if (q && !(d.name + ' ' + name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q)) continue
        const st = fs.statSync(path.join(dir, name), { throwIfNoEntry: false })
        if (st) out.push({ issue: d.name, name, size: st.size, type, kind, modified: st.mtime.toISOString() })
      }
    }
    out.sort((a, b) => b.modified.localeCompare(a.modified))
    const offset = Math.max(0, o.offset ?? 0)
    const limit = Math.min(Math.max(o.limit ?? 200, 1), 1000)
    return { total: out.length, size: out.reduce((n, f) => n + f.size, 0), files: out.slice(offset, offset + limit) }
  }
  deleteAttachment(id: string, name: string) {
    fs.rmSync(this.attachmentPath(id, name))
    this.log(path.join(this.issueDir(id), 'history.jsonl'), [{ at: now(), by: this.me(), field: 'attachment', from: name }])
    this.touch(id)
    return { name }
  }

  // ───────────── Sprints ─────────────
  sprints(): Sprint[] {
    const dir = this.p('sprints')
    if (!fs.existsSync(dir)) return []
    const order = { active: 0, planned: 1, closed: 2 }
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => {
        const { meta, body } = readFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8'))
        const state = (['planned', 'active', 'closed'].includes(String(meta.state)) ? meta.state : 'planned') as Sprint['state']
        return {
          id: f.slice(0, -3),
          name: str(meta.name) ?? f.slice(0, -3),
          goal: str(meta.goal),
          state,
          start: day(meta.start),
          end: day(meta.end),
          closed: iso(meta.closed),
          body: body.trim(),
        }
      })
      .sort(
        (a, b) =>
          order[a.state] - order[b.state] ||
          (a.state === 'closed' ? (b.closed ?? '').localeCompare(a.closed ?? '') : Number(a.id.split('-')[1]) - Number(b.id.split('-')[1])),
      )
  }
  sprint(id: string) {
    return this.sprints().find((s) => s.id === id) ?? fail(404, 'Sprint desconocido.')
  }
  private sprintHistory(): HistoryEntry[] {
    const f = this.p('sprints', 'history.jsonl')
    if (!fs.existsSync(f)) return []
    return fs
      .readFileSync(f, 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap((l) => {
        try {
          return [JSON.parse(l) as HistoryEntry]
        } catch {
          return []
        }
      })
  }
  sprintLog(id: string) {
    return this.sprintHistory()
      .filter((e) => e.sprint === id)
      .sort((a, b) => a.at.localeCompare(b.at))
  }
  private writeSprint(s: Sprint) {
    fs.mkdirSync(this.p('sprints'), { recursive: true })
    fs.writeFileSync(
      this.p('sprints', s.id + '.md'),
      writeFrontmatter({ name: s.name, goal: s.goal, state: s.state, start: s.start, end: s.end, closed: s.closed }, s.body),
    )
    return this.sprint(s.id)
  }
  createSprint(input: Partial<Sprint> = {}) {
    let max = 0
    for (const s of this.sprints()) max = Math.max(max, Number(s.id.split('-')[1]) || 0)
    const id = 'S-' + (max + 1)
    const s: Sprint = {
      id,
      name: input.name?.trim() || 'Sprint ' + (max + 1),
      goal: input.goal,
      state: 'planned',
      start: input.start,
      end: input.end,
      body: input.body ?? '',
    }
    for (const d of [s.start, s.end]) if (d && !DATE.test(d)) fail(400, 'Fecha inválida (AAAA-MM-DD).')
    this.log(this.p('sprints', 'history.jsonl'), [{ at: now(), by: this.me(), sprint: id, field: 'created', to: s.name }])
    return this.writeSprint(s)
  }
  updateSprint(id: string, patch: Partial<Sprint>) {
    const cur = this.sprint(id)
    const next = { ...cur }
    for (const k of ['name', 'goal', 'start', 'end', 'body'] as const) if (k in patch) next[k] = (patch[k] || undefined) as never
    if (!next.name?.trim()) fail(400, 'El sprint necesita un nombre.')
    for (const d of [next.start, next.end]) if (d && !DATE.test(d)) fail(400, 'Fecha inválida (AAAA-MM-DD).')
    if (next.start && next.end && next.end < next.start) fail(400, 'La fecha de fin es anterior a la de inicio.')
    const at = now()
    this.log(
      this.p('sprints', 'history.jsonl'),
      (['name', 'goal', 'start', 'end'] as const)
        .filter((k) => (cur[k] ?? null) !== (next[k] ?? null))
        .map((k) => ({ at, by: this.me(), sprint: id, field: k, from: cur[k], to: next[k] })),
    )
    return this.writeSprint(next)
  }
  startSprint(id: string, o: { start?: string; end?: string; goal?: string } = {}) {
    const s = this.sprint(id)
    if (s.state !== 'planned') fail(409, 'Solo se puede iniciar un sprint planificado.')
    const active = this.sprints().find((x) => x.state === 'active')
    if (active) fail(409, `Ya hay un sprint activo (${active.name}). Complétalo antes de iniciar otro.`)
    const today = new Date().toISOString().slice(0, 10)
    const start = o.start || s.start || today
    const end = o.end || s.end || new Date(Date.parse(start) + 13 * 86400e3).toISOString().slice(0, 10)
    if (end < start) fail(400, 'La fecha de fin es anterior a la de inicio.')
    const scope = this.issues().filter((i) => i.sprint === id)
    this.log(this.p('sprints', 'history.jsonl'), [
      {
        at: now(),
        by: this.me(),
        sprint: id,
        field: 'started',
        to: { issues: scope.length, points: scope.reduce((n, i) => n + (i.points ?? 0), 0) },
      },
    ])
    return this.writeSprint({ ...s, state: 'active', start, end, goal: o.goal ?? s.goal })
  }
  /** Completa el sprint; lo no terminado pasa a otro sprint o al backlog. */
  completeSprint(id: string, moveTo?: string) {
    const s = this.sprint(id)
    if (s.state !== 'active') fail(409, 'Solo se puede completar el sprint activo.')
    if (moveTo) {
      const t = this.sprint(moveTo)
      if (t.state === 'closed' || t.id === id) fail(400, 'Destino inválido para las issues pendientes.')
    }
    const c = this.config()
    const done = (i: Issue) => c.statuses.find((x) => x.id === i.status)?.category === 'done'
    const scope = this.issues().filter((i) => i.sprint === id)
    const pending = scope.filter((i) => !done(i))
    for (const i of pending) this.update(i.id, { sprint: moveTo })
    this.log(this.p('sprints', 'history.jsonl'), [
      {
        at: now(),
        by: this.me(),
        sprint: id,
        field: 'closed',
        to: {
          done: scope.length - pending.length,
          pending: pending.length,
          points: scope.filter(done).reduce((n, i) => n + (i.points ?? 0), 0),
          moveTo: moveTo ?? 'backlog',
        },
      },
    ])
    return this.writeSprint({ ...s, state: 'closed', closed: now() })
  }
  deleteSprint(id: string) {
    const s = this.sprint(id)
    if (s.state === 'active') fail(409, 'Completa el sprint activo antes de borrarlo.')
    for (const i of this.issues().filter((i) => i.sprint === id)) this.update(i.id, { sprint: undefined })
    fs.rmSync(this.p('sprints', id + '.md'))
    this.log(this.p('sprints', 'history.jsonl'), [{ at: now(), by: this.me(), sprint: id, field: 'deleted', from: s.name }])
    return { id }
  }

  // ───────────── Plantillas ─────────────
  templates(): Template[] {
    const dir = this.p('templates')
    if (!fs.existsSync(dir)) return []
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => {
        const { meta, body } = readFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8'))
        return {
          slug: f.slice(0, -3),
          name: str(meta.name) ?? f.slice(0, -3),
          type: str(meta.type),
          priority: str(meta.priority),
          labels: Array.isArray(meta.labels) ? meta.labels.map(String) : [],
          title: str(meta.title),
          body: body.replace(/^\s*\n/, ''),
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  saveTemplate(t: Template, previous?: string) {
    if (!t.name?.trim()) fail(400, 'La plantilla necesita un nombre.')
    const s = previous ?? (t.slug || slug(t.name))
    if (!/^[a-z0-9][a-z0-9-]*$/.test(s)) fail(400, 'Identificador de plantilla inválido.')
    if (!previous && fs.existsSync(this.p('templates', s + '.md'))) fail(409, 'Ya existe una plantilla con ese nombre.')
    fs.mkdirSync(this.p('templates'), { recursive: true })
    fs.writeFileSync(
      this.p('templates', s + '.md'),
      writeFrontmatter({ name: t.name, type: t.type, priority: t.priority, labels: t.labels, title: t.title }, t.body ?? ''),
    )
    return this.templates().find((x) => x.slug === s)!
  }
  deleteTemplate(s: string) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(s)) fail(400, 'Identificador de plantilla inválido.')
    fs.rmSync(this.p('templates', s + '.md'), { force: true })
    return { slug: s }
  }
}
