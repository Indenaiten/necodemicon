// Tipos de vínculo entre issues (como en Jira). Cada uno se lee en dos sentidos:
// A «bloquea a» B  ⇄  B «bloqueada por» A. Se usa en el servidor, la CLI, el MCP y la web.

export const LINK_TYPES = [
  { id: 'relates', out: 'relacionada con', in: 'relacionada con', aliases: ['relacionada', 'relaciona', 'related', 'rel', 'relates-to'] },
  { id: 'blocks', out: 'bloquea a', in: 'bloqueada por', aliases: ['bloquea', 'block', 'blocks'] },
  { id: 'causes', out: 'causa', in: 'causada por', aliases: ['causa', 'cause', 'provoca'] },
  { id: 'duplicates', out: 'duplica a', in: 'duplicada por', aliases: ['duplica', 'duplicada', 'dup', 'duplicate'] },
  { id: 'clones', out: 'es un clon de', in: 'clonada en', aliases: ['clona', 'clon', 'clone', 'cloned'] },
  { id: 'implements', out: 'implementa', in: 'implementada por', aliases: ['implementa', 'implement'] },
] as const

export type LinkTypeId = (typeof LINK_TYPES)[number]['id']

/** Id del sentido inverso (lo que ve la otra issue). «blocked-by» y «duplicated-by» se mantienen por compatibilidad. */
export const inverseLink = (t: string) => (t === 'relates' ? 'relates' : t === 'blocks' ? 'blocked-by' : t === 'duplicates' ? 'duplicated-by' : t + '-by')

/** Texto de un vínculo, en cualquiera de los dos sentidos. */
export function linkLabel(t: string) {
  const direct = LINK_TYPES.find((x) => x.id === t)
  if (direct) return direct.out
  const inv = LINK_TYPES.find((x) => inverseLink(x.id) === t)
  return inv ? inv.in : t
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** «bloquea», «causa», «causes»… → id del tipo; undefined si no se reconoce. */
export function findLinkType(raw: string): LinkTypeId | undefined {
  const v = norm(raw)
  return LINK_TYPES.find((x) => x.id === v || norm(x.out) === v || (x.aliases as readonly string[]).includes(v))?.id
}

export const linkTypeNames = () => LINK_TYPES.map((x) => x.out.replace(/ (a|con|de)$/, '')).join(', ')
