// «Dónde lo dejamos»: NOW.md, igual en todas las memorias. La IA lo lee al empezar y lo reescribe al cerrar la sesión,
// para que la siguiente siga sin preguntar. No se crea vacío: existe cuando hay algo que contar.
import fs from 'node:fs';
import path from 'node:path';
import { readText } from '../util.js';

export const NOW = 'NOW.md';
export const SECTIONS = ['En qué estamos', 'Siguiente paso', 'Bloqueos y dudas'];

/** { sections: [{ title, text }], updated } o null si no hay nada escrito. */
export function readNow(dir) {
  const f = path.join(dir, NOW), txt = readText(f, '').replace(/\r\n/g, '\n');
  const sections = txt.split(/^##\s+/m).slice(1).map((s) => { const [title, ...rest] = s.split('\n'); return { title: title.trim(), text: rest.join('\n').trim() }; }).filter((s) => s.text);
  const loose = txt.split(/^##\s+/m)[0].replace(/^#\s+.*$/m, '').replace(/^>.*$/gm, '').trim();
  if (!sections.length && !loose) return null;
  return { sections: sections.length ? sections : [{ title: SECTIONS[0], text: loose }], updated: fs.statSync(f).mtimeMs };
}

/** El texto de NOW.md a partir de sus tres apartados. */
export const nowText = (parts) => `# Dónde lo dejamos\n\n${SECTIONS.map((t, i) => [t, String(parts[i] || '').trim()]).filter(([, x]) => x).map(([t, x]) => `## ${t}\n\n${x}\n`).join('\n')}`;

const save = { facts: 'guarda los hechos y las lecciones nuevas, cada uno en su fichero y con su línea en el índice', karpathy: 'lleva a la wiki lo que valga para el futuro', graph: 'añade al grafo las entidades, observaciones y relaciones nuevas' };

/** Añade a un sistema de memoria lo común: leer y reescribir NOW.md, el prompt para cerrar la sesión y buscar en él. */
export const withNow = (sys) => ({
  ...sys,
  instructions: (store, rel) => `${sys.instructions(store, rel)}
- **Dónde lo dejamos** (\`${rel}/${NOW}\`): si existe, léelo al empezar. Al terminar la sesión, reescríbelo entero y corto con \`## ${SECTIONS.join('\`, \`## ')}\`, para que la siguiente siga sin preguntar.`,
  prompts: (store, rel) => [...sys.prompts(store, rel), {
    name: `${store.name}-handoff`, description: 'Cierra la sesión: guarda lo aprendido y apunta dónde lo dejamos',
    body: `Cierra esta sesión en la memoria de \`${rel}/\`:

1. Repasa lo hecho y ${save[sys.id]}. Fíjate en las correcciones del usuario y en los intentos que fallaron. Si no hay nada que valga para el futuro, no inventes.
2. Reescribe \`${rel}/${NOW}\` entero: \`# Dónde lo dejamos\` y las secciones ${SECTIONS.map((s) => `\`## ${s}\``).join(', ')}. Corto, concreto y con fechas absolutas; borra lo que ya no valga.
3. Dime en dos líneas qué has guardado y cuál es el siguiente paso.

$ARGUMENTS`,
  }],
  search: async (store, q) => {
    const n = q.toLowerCase();
    return [...readText(path.join(store.dir, NOW), '').split(/\r?\n/).map((t, i) => ({ file: NOW, line: i + 1, text: t.trim() })).filter((h) => h.text && h.text.toLowerCase().includes(n)), ...await sys.search(store, q)];
  },
});
