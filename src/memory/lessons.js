// Lecciones aprendidas (reflexión): reglas que la IA saca de sus errores y de las correcciones del equipo, y que
// repasa antes de cada tarea para no repetirlos.
//   LESSONS.md -> por área: «- [YYYY-MM-DD] Cuando <situación> → <qué hacer>. Por qué: <motivo>»
import path from 'node:path';
import { NecoError, readText, writeText, exists, today } from '../util.js';

const FILE = 'LESSONS.md';
export const AREAS = { codigo: 'Código', herramientas: 'Herramientas y comandos', proceso: 'Proceso y equipo' };
const LESSON = /^- \[\d{4}-\d{2}-\d{2}\]/;
const template = (name) => `# Lecciones de "${name}"

> Reglas que la IA ha aprendido de sus errores y de las correcciones del equipo. Formato:
> \`- [AAAA-MM-DD] Cuando <situación> → <qué hacer>. Por qué: <motivo>\`
> Se repasan antes de cada tarea. Si una ya no vale, se corrige o se borra.

${Object.values(AREAS).map((a) => `## ${a}\n`).join('\n')}`;
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');

export default {
  id: 'lessons',
  name: 'Lecciones aprendidas',
  description: 'Reglas que la IA saca de sus errores y de tus correcciones («cuando pase X, haz Y, porque Z») y repasa antes de cada tarea para no repetirlos.',
  entry: {
    title: 'Nueva lección', icon: 'star', submit: 'Guardar', saved: 'Lección guardada',
    intro: 'Una regla que la IA debe seguir a partir de ahora. Mejor general («cuando…») que la anécdota de hoy.',
    fields: [
      { name: 'area', label: 'Área', type: 'select', options: Object.entries(AREAS).map(([value, label]) => ({ value, label })) },
      { name: 'title', label: 'Cuando…', required: true, placeholder: 'se cambie el esquema de la base de datos' },
      { name: 'text', label: 'Qué hacer', required: true, placeholder: 'crear una migración nueva en vez de editar las que ya están aplicadas' },
      { name: 'why', label: 'Por qué', placeholder: 'las aplicadas ya se ejecutaron en producción' },
    ],
  },

  init(store) {
    const f = path.join(store.dir, FILE);
    if (!exists(f)) writeText(f, template(store.name));
  },

  pages() { return [FILE]; },
  raw() { return []; },

  status(store) {
    const list = readText(path.join(store.dir, FILE), '').split(/\r?\n/).filter((l) => LESSON.test(l));
    return { pages: 1, raw: 0, pending: [], facts: list.length, lastEntries: list.slice(-8).reverse().map((l) => ({ date: l.slice(3, 13), op: 'lección', title: l.slice(15) })) };
  },

  addSource(store, { text, title, why, area }) {
    // También vale la lección entera en el texto: «cuando X → Y».
    if (!clean(title) && /→|->/.test(text || '')) [title, text] = String(text).split(/→|->/, 2);
    if (!clean(title) || !clean(text)) throw new NecoError('Falta cuándo aplicarla o qué hacer');
    const f = path.join(store.dir, FILE);
    const lines = readText(f, template(store.name)).replace(/\r\n/g, '\n').split('\n');
    const head = `## ${AREAS[area] || AREAS.codigo}`;
    let at = lines.findIndex((l) => l.trim() === head);
    if (at < 0) { lines.push('', head); at = lines.length - 1; }
    let end = at + 1;
    while (end < lines.length && !lines[end].startsWith('## ')) end++;
    while (end > at + 1 && !lines[end - 1].trim()) end--;
    const when = clean(title).replace(/^cuando\s+/i, '');
    lines.splice(end, 0, `- [${today()}] Cuando ${when} → ${clean(text)}.${clean(why) ? ` Por qué: ${clean(why)}.` : ''}`);
    writeText(f, lines.join('\n').replace(/\n*$/, '\n'));
    return FILE;
  },

  lint(store) {
    const issues = [], seen = new Set();
    const list = readText(path.join(store.dir, FILE), '').split(/\r?\n/).filter((l) => LESSON.test(l));
    for (const l of list) {
      const k = l.slice(15).toLowerCase().replace(/\s+/g, ' ').trim();
      if (seen.has(k)) issues.push({ level: 'warn', page: FILE, message: `Lección repetida: ${k.slice(0, 80)}` });
      seen.add(k);
      if (!/→/.test(l)) issues.push({ level: 'info', page: FILE, message: `Sin «→ qué hacer»: ${l.slice(15, 90)}` });
      else if (!/Por qué:/i.test(l)) issues.push({ level: 'info', page: FILE, message: `Sin el porqué, cuesta saber cuándo deja de valer: ${l.slice(15, 90)}` });
    }
    if (list.length > 150) issues.push({ level: 'warn', page: FILE, message: `${list.length} lecciones se leen en cada tarea: junta las parecidas y borra las que ya no apliquen` });
    return issues;
  },

  instructions(store, rel) {
    return `### Memoria "${store.name}" — lecciones aprendidas (\`${rel}/${FILE}\`)
- Antes de empezar una tarea, lee \`${rel}/${FILE}\` y aplica las lecciones que encajen.
- Cuando el usuario te corrija, un intento falle o descubras una forma mejor de hacer algo en este proyecto, añade una lección general bajo su área: \`- [AAAA-MM-DD] Cuando <situación> → <qué hacer>. Por qué: <motivo>\`. Una regla que sirva la próxima vez, no la anécdota.
- Si una lección ya no vale o choca con otra, corrígela o bórrala en vez de añadir otra.
- No guardes secretos ni datos personales.`;
  },

  prompts(store, rel) {
    return [{ name: `${store.name}-learn`, description: `Saca lecciones de esta sesión para la memoria ${store.name}`,
      body: `Repasa esta sesión: qué correcciones, errores o descubrimientos dejan una regla útil para el futuro. Añádelas a \`${rel}/${FILE}\` bajo su área, con el formato del fichero, sin repetir las que ya están. $ARGUMENTS` }];
  },

  search(store, q) {
    const n = q.toLowerCase();
    return readText(path.join(store.dir, FILE), '').split(/\r?\n/)
      .map((t, i) => ({ file: FILE, line: i + 1, text: t.trim() })).filter((h) => h.text && h.text.toLowerCase().includes(n));
  },
};
