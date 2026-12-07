// Bloques destacados (avisos) y lenguajes de los bloques de código: lo comparten el editor y la vista de Markdown.
// En el .md un aviso es una cita que empieza por su emoji y su título en negrita: «> 💡 **Consejo:** …»,
// que se lee bien en cualquier visor (también en GitHub). Además se reconocen las alertas de GitHub («> [!TIP]»).

export const CALLOUTS = [
  { id: 'note', emoji: 'ℹ️', label: 'Nota', gh: 'NOTE' },
  { id: 'tip', emoji: '💡', label: 'Consejo', gh: 'TIP' },
  { id: 'important', emoji: '❗', label: 'Importante', gh: 'IMPORTANT' },
  { id: 'warning', emoji: '⚠️', label: 'Atención', gh: 'WARNING' },
  { id: 'caution', emoji: '🛑', label: 'Peligro', gh: 'CAUTION' },
  { id: 'success', emoji: '✅', label: 'Hecho', gh: 'SUCCESS' },
  { id: 'question', emoji: '❓', label: 'Pregunta', gh: 'QUESTION' },
] as const

export type Callout = (typeof CALLOUTS)[number]

const strip = (s: string) => s.replace(/️/g, '').trimStart()

/** Tipo de aviso según cómo empieza el texto de la cita (emoji o «[!TIP]»). */
export function calloutOf(text: string): Callout | undefined {
  const t = strip(text)
  const gh = /^\[!(\w+)\]/.exec(t)
  if (gh) return CALLOUTS.find((c) => c.gh === gh[1].toUpperCase())
  return CALLOUTS.find((c) => t.startsWith(strip(c.emoji)))
}

export const calloutMarkdown = (c: Callout) => `> ${c.emoji} **${c.label}:** `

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
