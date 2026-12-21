// Memoria simple: un único MEMORY.md con hechos fechados agrupados por tema.
import path from 'node:path';
import fs from 'node:fs';
import { readText, writeText, exists, today } from '../util.js';

export default {
  id: 'notes',
  name: 'Notas (MEMORY.md)',
  description: 'Un único fichero MEMORY.md con hechos breves y fechados, agrupados por tema. Simple y barato en tokens.',
  entry: {
    title: 'Nueva nota', icon: 'edit', submit: 'Añadir', saved: 'Nota guardada',
    intro: 'Un hecho que la IA deba recordar siempre. Se guarda con la fecha de hoy.',
    fields: [
      { name: 'title', label: 'Tema', placeholder: 'Despliegue' },
      { name: 'text', label: 'Qué hay que recordar', type: 'textarea', rows: 4, required: true, placeholder: 'Se despliega desde la rama main, nunca en viernes' },
    ],
  },

  init(store) {
    const f = path.join(store.dir, 'MEMORY.md');
    if (!exists(f)) writeText(f, `# Memoria "${store.name}"\n\n> Hechos duraderos del proyecto. Formato: \`- [YYYY-MM-DD] hecho\` bajo su tema.\n\n## Decisiones\n\n## Convenciones\n\n## Problemas conocidos\n`);
  },

  pages() { return ['MEMORY.md']; },
  raw() { return []; },

  status(store) {
    const txt = readText(path.join(store.dir, 'MEMORY.md'), '');
    const facts = txt.split(/\r?\n/).filter((l) => /^- \[\d{4}-\d{2}-\d{2}\]/.test(l));
    return { pages: 1, raw: 0, pending: [], facts: facts.length, lastEntries: facts.slice(-8).reverse().map((l) => ({ date: l.slice(3, 13), op: 'fact', title: l.slice(15) })) };
  },

  addSource(store, { text, title }) {
    const f = path.join(store.dir, 'MEMORY.md');
    fs.appendFileSync(f, `- [${today()}] ${title ? `**${title}**: ` : ''}${(text || '').replace(/\s+/g, ' ').trim()}\n`);
    return 'MEMORY.md';
  },

  lint(store) {
    const txt = readText(path.join(store.dir, 'MEMORY.md'), '');
    const issues = [];
    const words = txt.split(/\s+/).length;
    if (words > 3000) issues.push({ level: 'warn', page: 'MEMORY.md', message: `Muy grande (${words} palabras): consolida o migra a LLM Wiki` });
    const seen = new Set();
    for (const l of txt.split(/\r?\n/)) {
      const k = l.replace(/^- \[[^\]]+\]\s*/, '').trim().toLowerCase();
      if (l.startsWith('- [') && seen.has(k)) issues.push({ level: 'warn', page: 'MEMORY.md', message: `Hecho duplicado: ${k.slice(0, 80)}` });
      seen.add(k);
    }
    return issues;
  },

  instructions(store, rel) {
    return `### Memoria "${store.name}" — notas (\`${rel}/MEMORY.md\`)
- Lee \`${rel}/MEMORY.md\` al empezar cada tarea.
- Cuando aprendas algo duradero, añádelo como \`- [YYYY-MM-DD] hecho\` bajo el tema adecuado. Corrige o elimina hechos obsoletos en vez de duplicarlos.
- Nunca guardes secretos ni datos personales.`;
  },

  prompts(store, rel) {
    return [{ name: `${store.name}-remember`, description: `Guarda un hecho en la memoria ${store.name}`,
      body: `Añade a \`${rel}/MEMORY.md\`, bajo el tema adecuado y con fecha de hoy, lo siguiente (o lo aprendido en esta sesión si está vacío): $ARGUMENTS` }];
  },

  search(store, q) {
    const n = q.toLowerCase();
    return readText(path.join(store.dir, 'MEMORY.md'), '').split(/\r?\n/)
      .map((t, i) => ({ file: 'MEMORY.md', line: i + 1, text: t.trim() })).filter((h) => h.text.toLowerCase().includes(n));
  },
};
