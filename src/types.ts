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
export type Member = { id: string; name: string; email?: string; color?: string; /** Archivo dentro de avatars/ */ avatar?: string }
export type FieldDef = {
  id: string
  name: string
  type: 'text' | 'number' | 'select' | 'date' | 'url'
  options?: string[]
}
export type SavedView = { id: string; name: string; query: string }

export type Config = {
  name: string
  key: string
  description?: string
  statuses: Status[]
  types: IssueType[]
  priorities: Priority[]
  labels: Label[]
  members: Member[]
  fields: FieldDef[]
  views: SavedView[]
  /** Puntos de historia admitidos al estimar. */
  points: number[]
}

export type LinkType = 'blocks' | 'relates' | 'duplicates'
export type Link = { type: LinkType; id: string }

export type Issue = {
  id: string
  title: string
  type: string
  status: string
  priority: string
  assignee?: string
  reporter?: string
  labels: string[]
  sprint?: string
  parent?: string
  points?: number
  start?: string
  due?: string
  links: Link[]
  rank: number
  created: string
  updated: string
  resolved?: string
  fields: Record<string, unknown>
  /** Descripción en Markdown. */
  body: string
  checklist: { done: number; total: number }
  comments: number
  attachments: number
  /** Ruta relativa del archivo, para abrirlo en el editor. */
  file: string
}

export type Comment = {
  id: string
  author: string
  created: string
  edited?: string
  body: string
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
}

export type SprintState = 'planned' | 'active' | 'closed'
export type Sprint = {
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
  type?: string
  priority?: string
  labels?: string[]
  title?: string
  body: string
}

export type IssueDetail = {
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
