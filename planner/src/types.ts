// Tipos compartidos entre el servidor y la interfaz web.

export type Category = 'todo' | 'doing' | 'done'

export type Status = {
  id: string
  name: string
  category: Category
  color?: string
  /** Límite de trabajo en curso (WIP) de la columna. */
  wip?: number
}
export type IssueType = {
  id: string
  name: string
  icon: string
  color: string
  /** Las subtareas cuelgan de otra issue; las épicas agrupan issues. */
  kind?: 'standard' | 'epic' | 'subtask'
}
export type Priority = { id: string; name: string; color: string; icon: string }
export type Label = { id: string; color: string }
/** Un repositorio (proyecto de código) que se gestiona desde este tablero. Una issue puede afectar a varios. */
export type Repo = {
  id: string
  name: string
  /** URL del repositorio (https://github.com/…, git@…). */
  url?: string
  description?: string
  color: string
}
export type Member = { id: string; name: string; email?: string; color?: string; /** Archivo dentro de avatars/ */ avatar?: string }
/** Una persona como la enseña Necodemicon: el equipo es suyo, y esto se añade al servir el tablero (no se guarda en él). */
export type TeamMember = Member & { role?: string; github?: string; me?: boolean; /** Final de su dirección: /api/people/… */ photo?: string; /** Tiene tickets, pero no está en el equipo. */ out?: boolean; fresh?: boolean }
export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'select'
  | 'multiselect'
  | 'user'
  | 'users'
  | 'date'
  | 'datetime'
  | 'time'
  | 'checkbox'
  | 'url'
  | 'email'
  | 'rating'
export type FieldDef = {
  id: string
  name: string
  type: FieldType
  /** Opciones de «Lista» y «Lista múltiple». */
  options?: string[]
  /** Texto de ayuda que se ve al rellenarlo. */
  description?: string
}
export type SavedView = { id: string; name: string; query: string }
/** Tipo de aviso: en el .md es una cita que empieza por su emoji y su nombre en negrita («> 💡 **Consejo:** …»). */
export type CalloutDef = { id: string; emoji: string; label: string; color: string }

/** Aspecto de un proyecto (o del panel de proyectos). */
export type Appearance = {
  /** Piel: «arcane» (por defecto, la de Necodemi) o «classic». */
  skin?: 'arcane' | 'classic'
  /** Claro, oscuro o según el sistema. */
  mode?: 'auto' | 'light' | 'dark'
  /** Color de acento (#rrggbb); vacío = el de la piel. */
  accent?: string
  /** «initials», «emblem», «emoji:🐙» o «img:archivo» (dentro de assets/). */
  icon?: string
  /** «none», «runes», «stars», «grad:#a,#b» o «img:archivo». */
  cover?: string
  /** Muestra al mago en estados vacíos y cabeceras. */
  mascot?: boolean
}

export const DEFAULT_ATTACHMENT_LIMIT_MB = 1024

export type Config = {
  mainWorkspace?: { name: string; description: string }
  boards?: { key: string; name: string; description: string; repos: string[] }[]
  attachmentLimitMB?: number
  name: string
  key: string
  description?: string
  statuses: Status[]
  types: IssueType[]
  priorities: Priority[]
  labels: Label[]
  /** Repositorios que gestiona este tablero. */
  repos: Repo[]
  members: Member[]
  fields: FieldDef[]
  views: SavedView[]
  /** Puntos de historia admitidos al estimar. */
  estimation?: string
  points: number[]
  /** Avisos (citas destacadas) que se ofrecen en el editor; sin definir, los de serie. */
  callouts?: CalloutDef[]
  /** Código con el que se nombran los sprints nuevos: «SPRINT» → SPRINT-1, SPRINT-2… (por defecto SPRINT). */
  sprintPrefix?: string
  /** Orden de las propiedades en el detalle de la issue (assignee, priority…, field:<id>). Lo que falte va en su sitio por defecto. */
  propOrder?: string[]
  appearance: Appearance
  /** Ajustes de Git. `autoCommit` (por defecto sí): cada cambio hecho desde la app se guarda como un commit. */
  git?: { autoCommit?: boolean; /** Por defecto sí: al abrir la app y cada pocos minutos trae los cambios del remoto (pull). */ autoPull?: boolean }
}

export type LinkType = 'blocks' | 'relates' | 'duplicates' | 'causes' | 'clones' | 'implements'
export type Link = { type: LinkType; id: string }

/** Tarea de una issue: un paso que se marca como hecho (no es una issue aparte). */
export type Task = { text: string; done: boolean }

export type Issue = {
  board?: string
  /** Solo la ve quien la escribió: no se versiona ni se enseña a los agentes. */
  private?: boolean
  question?: import('./questions.js').Question
  id: string
  title: string
  type: string
  status: string
  priority: string
  assignee?: string
  reporter?: string
  labels: string[]
  /** Repositorios afectados (ids de Config.repos). */
  repos: string[]
  sprint?: string
  parent?: string
  points?: number
  start?: string
  due?: string
  links: Link[]
  /** Lo que enlaza del proyecto, como «tipo:id» (doc:docs/x.md, app:web, url:https://…). Lo interpreta Necodemicon. */
  refs?: string[]
  rank: number
  created: string
  updated: string
  resolved?: string
  fields: Record<string, unknown>
  /** Plantilla con la que se creó (su orden de propiedades, si tiene, se usa en el detalle). */
  template?: string
  /** Descripción en Markdown. */
  body: string
  checklist: { done: number; total: number }
  /** Tareas de la issue (lista con casillas; su avance da el porcentaje de la issue). */
  tasks: Task[]
  comments: number
  attachments: number
  /** Ruta relativa del archivo, para abrirlo en el editor. */
  file: string
}

/** Un comentario que coincide con una búsqueda. */
export type CommentHit = { issue: string; title: string; id: string; author: string; created: string; snippet: string }
/** Una persona que coincide con una búsqueda, con su carga de trabajo. */
export type PersonHit = { id: string; name: string; email?: string; color?: string; avatar?: string; open: number; total: number; reported: number; commented: number }
/** Resultado de la búsqueda general: issues, comentarios y personas. */
export type SearchResult = {
  issues: { total: number; items: Issue[] }
  comments: { total: number; items: CommentHit[] }
  people: PersonHit[]
  /** Por qué sale cada ticket cuando se busca a una persona («asignada a Marta», «Marta comentó»…). */
  why?: Record<string, string[]>
}

export type Comment = {
  minutes?: number
  kind?: 'work'
  id: string
  author: string
  created: string
  edited?: string
  body: string
  /** Escrito por un agente de IA. */
  agent?: string
  for?: string
}
export type Attachment = {
  name: string
  size: number
  type: string
  kind: 'image' | 'video' | 'audio' | 'pdf' | 'file'
  modified: string
}
export type HistoryEntry = {
  at: string
  by: string
  field: string
  from?: unknown
  to?: unknown
  issue?: string
  sprint?: string
  /** Hecho por un agente de IA (MCP o CLI con NECO_AGENT); `for` es la persona para la que trabajaba. */
  agent?: string
  for?: string
}

export type SprintState = 'planned' | 'active' | 'closed'
export type Sprint = {
  board?: string
  estimation?: string
  ranking?: { member: string; points: number }[]
  id: string
  name: string
  goal?: string
  state: SprintState
  start?: string
  end?: string
  closed?: string
  body: string
}

export type Template = {
  slug: string
  name: string
  /** Para qué sirve (se ve al elegirla). */
  description?: string
  type?: string
  priority?: string
  labels?: string[]
  title?: string
  points?: number
  /** Checklist inicial («[ ] texto»). */
  tasks?: string[]
  /** Valores iniciales de campos personalizados. */
  fields?: Record<string, unknown>
  /** Orden propio de las propiedades en las issues creadas con ella (si no, el del proyecto). */
  propOrder?: string[]
  body: string
}

export type IssueDetail = {
  answers?: import('./questions.js').Answer[]
  issue: Issue
  comments: Comment[]
  attachments: Attachment[]
  history: HistoryEntry[]
  children: Issue[]
  linked: { type: string; issue: Issue }[]
}

export type GitStatus = {
  repo: boolean
  branch?: string
  upstream?: string
  ahead: number
  behind: number
  changes: { path: string; state: string }[]
  remote?: string
}
