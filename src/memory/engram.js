// Engram (Gentleman Programming, MIT): memoria persistente para agentes de código. Un único binario de Go con SQLite
// y búsqueda de texto completo, sin Docker ni Node. Guarda decisiones, errores y descubrimientos por proyecto y
// resume cada sesión. La IA lo usa por MCP (`engram mcp`); los datos están en ~/.engram del PC.
import path from 'node:path';
import { NecoError, exists, slug, writeText } from '../util.js';

/** Nombre del proyecto en Engram: el indicado o el de su carpeta. */
export const engramProject = (store) => slug(store.options?.project || '') || slug(path.basename(store.root)) || 'proyecto';
const mcpName = (store) => `memory-${store.name}`;

export default {
  id: 'engram',
  name: 'Engram',
  description: 'Memoria persistente para agentes de código, de código abierto: un único programa con SQLite y búsqueda de texto completo, sin Docker. Guarda decisiones, errores y descubrimientos por proyecto y resume cada sesión.',
  fields: [{ name: 'project', label: 'Proyecto en Engram', placeholder: 'El nombre de la carpeta', hint: 'Engram guarda la memoria de cada proyecto por separado' }],
  engine: {
    kind: 'tool', name: 'Engram', command: 'engram',
    install: { go: 'github.com/Gentleman-Programming/engram/v3/cmd/engram@latest', url: 'https://github.com/Gentleman-Programming/engram/releases' },
    tui: 'engram tui',
    notes: 'Los datos están en ~/.engram/engram.db, en este ordenador. Sin Go, descarga el binario de sus releases y ponlo en el PATH.',
  },

  init(store) {
    const f = path.join(store.dir, 'README.md');
    if (!exists(f)) writeText(f, `# Memoria "${store.name}" (Engram)\n\nEsta memoria no está en esta carpeta: vive en Engram, en tu ordenador (\`~/.engram/engram.db\`), en el proyecto **${engramProject(store)}**.\n\n- La IA la usa con el MCP \`${mcpName(store)}\` (\`engram mcp\`).\n- Para verla: \`engram tui\`.\n`);
  },
  pages() { return ['README.md']; },
  raw() { return []; },
  status(store) { return { pages: 1, raw: 0, pending: [], project: engramProject(store) }; },
  addSource() { throw new NecoError('A Engram se le añaden recuerdos desde la IA (mem_save) o desde su terminal: engram tui'); },
  lint() { return []; },
  search() { return []; },

  mcps(store) { return [{ name: mcpName(store), command: 'engram', args: ['mcp', '--tools=agent'], env: { ENGRAM_PROJECT: engramProject(store) } }]; },

  instructions(store) {
    return `### Memoria "${store.name}" — Engram (en tu ordenador, proyecto \`${engramProject(store)}\`)
- La memoria está en Engram y la usas con las herramientas del MCP \`${mcpName(store)}\`.
- Al empezar, pide el contexto reciente con \`mem_context\` y busca lo relacionado con la tarea con \`mem_search\`.
- Cuando tomes una decisión, arregles un error (con su causa) o descubras algo del proyecto, guárdalo con \`mem_save\`; corrige lo que ya no valga con \`mem_update\`.
- Al terminar la sesión, deja un resumen con \`mem_session_summary\`.
- No guardes secretos ni datos personales.`;
  },
  prompts(store) {
    return [{ name: `${store.name}-remember`, description: 'Guarda en Engram lo aprendido',
      body: `Guarda en Engram (MCP \`${mcpName(store)}\`, mem_save) lo siguiente o, si está vacío, las decisiones, errores y descubrimientos de esta sesión: $ARGUMENTS` }];
  },
};
