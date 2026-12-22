// Beads (MIT): tareas con dependencias y memoria para agentes de código, versionadas con git en .beads/ del proyecto.
// La IA usa la CLI `bd` (sus autores la recomiendan antes que su MCP: gasta muchos menos tokens): `bd prime` al
// empezar y `bd remember` para lo que aprende. Se instala con npm (@beads/bd) y el proyecto se prepara con `bd init`.
import path from 'node:path';
import { NecoError, exists, writeText } from '../util.js';

export default {
  id: 'beads',
  name: 'Beads',
  description: 'Memoria y tareas con dependencias para agentes de código, de código abierto, guardadas con git en .beads/ del proyecto. La IA usa su CLI: bd prime al empezar y bd remember para lo que aprende.',
  engine: {
    kind: 'tool', name: 'Beads', command: 'bd', install: { npm: '@beads/bd' },
    setup: { args: ['init', '--skip-agents'], done: (root) => exists(path.join(root, '.beads')), label: 'Preparar el proyecto (bd init)' },
    notes: 'Los datos están en .beads/ del proyecto (sin servidor: Dolt va dentro de bd).',
  },

  init(store) {
    const f = path.join(store.dir, 'README.md');
    if (!exists(f)) writeText(f, `# Memoria "${store.name}" (Beads)\n\nEsta memoria está en \`.beads/\`, en la raíz del proyecto, y se maneja con la CLI \`bd\`:\n\n- \`bd prime\`: contexto de trabajo y memorias.\n- \`bd remember "…"\`: guarda algo.\n- \`bd ready\`: tareas que se pueden hacer ya.\n`);
  },
  pages() { return ['README.md']; },
  raw() { return []; },
  status() { return { pages: 1, raw: 0, pending: [] }; },
  addSource() { throw new NecoError('A Beads se le añaden memorias con su CLI: bd remember "…" (en la carpeta del proyecto)'); },
  lint(store) { return exists(path.join(store.root, '.beads')) ? [] : [{ level: 'warn', page: '.beads/', message: 'El proyecto no está preparado para Beads: ejecuta bd init --skip-agents en su carpeta' }]; },
  search() { return []; },

  instructions(store) {
    return `### Memoria "${store.name}" — Beads (\`bd\`, en \`.beads/\` del proyecto)
- Los comandos de \`bd\` se ejecutan en la carpeta del proyecto, donde está \`.beads/\`.
- Al empezar, ejecuta \`bd prime\`: te da el contexto de trabajo, las tareas abiertas y las memorias guardadas.
- Cuando aprendas algo duradero, guárdalo con \`bd remember "…"\` (una idea clara por memoria); \`bd recall <clave>\` la recupera.
- Beads también lleva tareas con dependencias (\`bd ready\`, \`bd create\`, \`bd close\`): úsalas si el proyecto trabaja con ellas; los tickets del planner siguen siendo los del equipo.
- No guardes secretos ni datos personales.`;
  },
  prompts(store) {
    return [{ name: `${store.name}-remember`, description: 'Guarda en Beads lo aprendido',
      body: `En la carpeta del proyecto, guarda con \`bd remember\` lo siguiente o, si está vacío, lo que hayas aprendido en esta sesión que valga para el futuro (una memoria por idea): $ARGUMENTS` }];
  },
};
