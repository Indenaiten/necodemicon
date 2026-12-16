import type { CalloutDef } from '../../src/types'

// Bloques destacados (avisos) y lenguajes de los bloques de código: lo comparten el editor y la vista de Markdown.
// En el .md un aviso es una cita que empieza por su emoji y su título en negrita: «> 💡 **Consejo:** …»,
// que se lee bien en cualquier visor (también en GitHub). Además se reconocen las alertas de GitHub («> [!TIP]»).

/** Avisos de serie (se usan mientras el proyecto no defina los suyos en Ajustes → Avisos). */
export const DEFAULT_CALLOUTS: CalloutDef[] = [
  { id: 'note', emoji: 'ℹ️', label: 'Nota', color: '#2f6fed' },
  { id: 'tip', emoji: '💡', label: 'Consejo', color: '#1f9d6b' },
  { id: 'important', emoji: '❗', label: 'Importante', color: '#8b5cf6' },
  { id: 'warning', emoji: '⚠️', label: 'Atención', color: '#d99a0b' },
  { id: 'caution', emoji: '🛑', label: 'Peligro', color: '#e2483d' },
  { id: 'success', emoji: '✅', label: 'Hecho', color: '#22a06b' },
  { id: 'question', emoji: '❓', label: 'Pregunta', color: '#0ea5b7' },
]
/** Alertas de GitHub («> [!TIP]») y el aviso de serie al que equivalen. */
const GITHUB: Record<string, string> = { NOTE: 'note', TIP: 'tip', IMPORTANT: 'important', WARNING: 'warning', CAUTION: 'caution' }

export const calloutsOf = (c: { callouts?: CalloutDef[] }) => (c.callouts?.length ? c.callouts : DEFAULT_CALLOUTS)

const strip = (s: string) => s.replace(/\uFE0F/g, '').trimStart()

/** Tipo de aviso según cómo empieza el texto de la cita (su emoji, o «[!TIP]» de GitHub). */
export function calloutOf(text: string, list: CalloutDef[]): CalloutDef | undefined {
  const t = strip(text)
  const gh = /^\[!(\w+)\]/.exec(t)
  if (gh) {
    const id = GITHUB[gh[1].toUpperCase()]
    return list.find((c) => c.id === id) ?? DEFAULT_CALLOUTS.find((c) => c.id === id)
  }
  return list.find((c) => c.emoji && t.startsWith(strip(c.emoji)))
}
export const githubCallout = (kind: string, list: CalloutDef[]) => {
  const id = GITHUB[kind.toUpperCase()]
  return id ? (list.find((c) => c.id === id) ?? DEFAULT_CALLOUTS.find((c) => c.id === id)) : undefined
}

export const calloutMarkdown = (c: CalloutDef) => `> ${c.emoji} **${c.label}:** `

/** Lenguajes que se ofrecen al elegir el de un bloque de código (los que resalta lowlight/highlight.js «common»). */
export const CODE_LANGUAGES: [string, string][] = [
  ['', 'Texto plano'],
  ['bash', 'Bash / Shell'],
  ['c', 'C'],
  ['cpp', 'C++'],
  ['csharp', 'C#'],
  ['css', 'CSS'],
  ['diff', 'Diff'],
  ['go', 'Go'],
  ['graphql', 'GraphQL'],
  ['ini', 'INI / TOML'],
  ['java', 'Java'],
  ['javascript', 'JavaScript'],
  ['json', 'JSON'],
  ['kotlin', 'Kotlin'],
  ['less', 'Less'],
  ['lua', 'Lua'],
  ['makefile', 'Makefile'],
  ['markdown', 'Markdown'],
  ['objectivec', 'Objective-C'],
  ['perl', 'Perl'],
  ['php', 'PHP'],
  ['python', 'Python'],
  ['r', 'R'],
  ['ruby', 'Ruby'],
  ['rust', 'Rust'],
  ['scss', 'SCSS'],
  ['shell', 'Consola'],
  ['sql', 'SQL'],
  ['swift', 'Swift'],
  ['typescript', 'TypeScript'],
  ['vbnet', 'VB.NET'],
  ['wasm', 'WebAssembly'],
  ['xml', 'HTML / XML'],
  ['yaml', 'YAML'],
]
const ALIAS: Record<string, string> = { js: 'javascript', ts: 'typescript', sh: 'bash', zsh: 'bash', py: 'python', rb: 'ruby', html: 'xml', yml: 'yaml', 'c#': 'csharp', cs: 'csharp', 'c++': 'cpp', kt: 'kotlin', rs: 'rust', toml: 'ini', md: 'markdown', jsx: 'javascript', tsx: 'typescript', vue: 'xml' }
export const normLang = (l?: string | null) => (l ? (ALIAS[l.toLowerCase()] ?? l.toLowerCase()) : '')
export const langName = (l?: string | null) => CODE_LANGUAGES.find(([id]) => id === normLang(l))?.[1] ?? l ?? ''
