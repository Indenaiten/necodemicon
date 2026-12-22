// Memoria de agente: un hecho por fichero, con su tipo, y un índice (MEMORY.md) que la IA lee al empezar.
// Es el patrón de la memoria automática de los asistentes de código: el índice cabe en el contexto y cada hecho
// se abre solo cuando hace falta.
//   MEMORY.md  -> índice por tipo: «- [Título](fichero.md) — de qué trata»
//   <slug>.md  -> el hecho, con frontmatter: name, description, type (usuario | feedback | proyecto | referencia)
import path from 'node:path';
import { NecoError, readText, writeText, exists, listDir, parseFrontmatter, withFrontmatter, slug } from '../util.js';
import { pageGraph } from './links.js';

const INDEX = 'MEMORY.md';
export const TYPES = {
  usuario: ['Usuario', 'Quién es: su papel, lo que sabe y cómo prefiere trabajar'],
  feedback: ['Feedback', 'Cómo quiere que trabajes: correcciones y lo que funcionó, con el porqué'],
  proyecto: ['Proyecto', 'Objetivos, plazos y restricciones del trabajo en curso que no están en el código'],
  referencia: ['Referencias', 'Dónde está algo fuera del repositorio: paneles, tickets, documentos'],
};
const header = (name) => `# Memoria "${name}"\n\n> Índice de la memoria: una línea por hecho, \`- [Título](fichero.md) — de qué trata\`. Cada hecho está en su fichero.\n\n${Object.values(TYPES).map(([t]) => `## ${t}\n`).join('\n')}`;
/** Título de cada hecho, el de su línea en el índice: `- [Título](fichero.md) — …`. */
const indexTitles = (dir) => Object.fromEntries(readText(path.join(dir, INDEX), '').split(/\r?\n/).map((l) => /^\s*-\s*\[([^\]]+)\]\(([^)#\s]+\.md)\)/.exec(l)).filter(Boolean).map(([, t, f]) => [f, t]));
const files = (dir) => listDir(dir).filter((e) => e.isFile() && /\.md$/.test(e.name) && e.name !== INDEX).map((e) => e.name).sort();
const read = (dir, f) => parseFrontmatter(readText(path.join(dir, f), ''));
const oneLine = (s, n = 140) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); const first = /^(.+?[.!?])(\s|$)/.exec(t)?.[1] || t; return first.length > n ? `${first.slice(0, n - 1)}…` : first; };

/** Añade una línea al índice, al final de la sección de su tipo. */
function indexLine(dir, name, type, line) {
  const f = path.join(dir, INDEX);
  const lines = readText(f, header(name)).replace(/\r\n/g, '\n').split('\n');
  const title = `## ${(TYPES[type] || TYPES.proyecto)[0]}`;
  let at = lines.findIndex((l) => l.trim() === title);
  if (at < 0) { lines.push('', title); at = lines.length - 1; }
  let end = at + 1;
  while (end < lines.length && !lines[end].startsWith('## ')) end++;
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, line);
  writeText(f, lines.join('\n').replace(/\n*$/, '\n'));
}

export default {
  id: 'facts',
  name: 'Memoria de agente',
  description: 'Un hecho por fichero, con su tipo (usuario, feedback, proyecto o referencia), y un índice que la IA lee al empezar y le dice qué abrir. Crece sin llenar el contexto.',
  entry: {
    title: 'Nuevo hecho', icon: 'memory', submit: 'Guardar', saved: 'Hecho guardado',
    intro: 'Algo que la IA deba saber en las próximas sesiones. Se guarda en su propio fichero y se añade al índice.',
    fields: [
      { name: 'type', label: 'Tipo', type: 'select', options: Object.entries(TYPES).map(([value, [label, hint]]) => ({ value, label: `${label} · ${hint}` })) },
      { name: 'title', label: 'Título', required: true, placeholder: 'Los despliegues se hacen desde main' },
      { name: 'text', label: 'Qué hay que recordar', type: 'textarea', rows: 5, required: true, placeholder: 'Se despliega desde la rama main, nunca en viernes.' },
      { name: 'why', label: 'Por qué', placeholder: 'El viernes no hay nadie de guardia' },
      { name: 'how', label: 'Cómo aplicarlo', placeholder: 'Si te piden desplegar un viernes, avisa y propón el lunes' },
    ],
  },

  init(store) {
    const f = path.join(store.dir, INDEX);
    if (!exists(f)) writeText(f, header(store.name));
  },

  pages(store) { return [INDEX, ...files(store.dir)]; },
  /** Vista de grafo: cada hecho con su tipo y los [[enlaces]] entre ellos; el índice, como nodo central. */
  graph(store) {
    const NAMES = { usuario: 'Usuario', feedback: 'Feedback', proyecto: 'Proyecto', referencia: 'Referencias' };
    const t = indexTitles(store.dir);
    return pageGraph(store.dir, this.pages(store), { hub: [INDEX], title: (f) => t[f], group: (f, data) => (f === INDEX ? 'Índice' : NAMES[data.type] || 'Sin tipo') });
  },
  /** Títulos para el dashboard: los del índice (el fichero solo tiene el nombre corto). */
  titles(store) {
    return indexTitles(store.dir);
  },
  raw() { return []; },

  status(store) {
    const list = files(store.dir).map((f) => ({ f, ...read(store.dir, f) }));
    const byType = Object.fromEntries(Object.keys(TYPES).map((t) => [t, list.filter((x) => x.data.type === t).length]));
    return { pages: list.length + 1, raw: 0, pending: [], facts: list.length, byType, lastEntries: list.slice(-8).reverse().map((x) => ({ op: x.data.type || 'hecho', title: x.data.description || x.f })) };
  },

  addSource(store, { text, title, type, why, how }) {
    if (!String(text || '').trim()) throw new NecoError('Falta qué hay que recordar');
    const t = TYPES[type] ? type : 'proyecto';
    const label = String(title || '').trim() || oneLine(text, 60);
    const base = slug(label).slice(0, 60) || 'hecho';
    let name = base;
    for (let i = 2; exists(path.join(store.dir, `${name}.md`)); i++) name = `${base}-${i}`;
    const body = [`${String(text).trim()}`, why && `**Por qué:** ${String(why).trim()}`, how && `**Cómo aplicarlo:** ${String(how).trim()}`].filter(Boolean).join('\n\n');
    writeText(path.join(store.dir, `${name}.md`), withFrontmatter({ name, description: oneLine(text), type: t }, `${body}\n`));
    indexLine(store.dir, store.name, t, `- [${label}](${name}.md) — ${oneLine(text, 100)}`);
    return `${name}.md`;
  },

  lint(store) {
    const issues = [];
    const index = (readText(path.join(store.dir, INDEX), '') || '').replace(/`[^`\n]*`/g, ''); // lo que va como código es un ejemplo
    const linked = new Set([...index.matchAll(/\]\(([^)#\s]+\.md)\)/g)].map((m) => m[1]));
    const all = files(store.dir);
    for (const f of linked) if (!all.includes(f)) issues.push({ level: 'error', page: INDEX, message: `El índice enlaza ${f}, que no existe` });
    const names = new Set(all.map((f) => f.replace(/\.md$/, '')));
    for (const f of all) {
      const { data, body } = read(store.dir, f);
      if (!linked.has(f)) issues.push({ level: 'warn', page: f, message: 'No está en el índice: la IA no sabrá que existe' });
      if (!data.description) issues.push({ level: 'warn', page: f, message: 'Sin description: es lo que la IA lee para decidir si lo abre' });
      if (!TYPES[data.type]) issues.push({ level: 'warn', page: f, message: `Tipo «${data.type || ''}» desconocido: usa ${Object.keys(TYPES).join(', ')}` });
      for (const m of body.matchAll(/\[\[([^\]]+)\]\]/g)) if (!names.has(m[1])) issues.push({ level: 'info', page: f, message: `Enlace a [[${m[1]}]], que todavía no existe` });
    }
    const lines = index.split(/\r?\n/).length;
    if (lines > 200) issues.push({ level: 'warn', page: INDEX, message: `El índice tiene ${lines} líneas y se lee en cada sesión: junta o borra hechos` });
    return issues;
  },

  instructions(store, rel) {
    return `### Memoria "${store.name}" — memoria de agente (\`${rel}/\`)
- Al empezar, lee \`${rel}/${INDEX}\`: es el índice, una línea por hecho. Abre solo los hechos que tengan que ver con la tarea.
- Cada hecho va en su fichero (\`${rel}/<nombre>.md\`) con frontmatter \`name\`, \`description\` (una línea: sirve para decidir si abrirlo) y \`type\`:
${Object.entries(TYPES).map(([t, [, h]]) => `  - \`${t}\`: ${h}.`).join('\n')}
  En \`feedback\` y \`proyecto\`, añade **Por qué:** y **Cómo aplicarlo:**. Escribe fechas absolutas, no «el jueves».
- Añade cada hecho nuevo al índice, bajo su tipo: \`- [Título](nombre.md) — de qué trata\`.
- Antes de guardar, mira si ya hay uno que lo cubra y actualízalo; borra los que resulten falsos. Enlaza los relacionados con [[nombre]].
- No guardes lo que ya dicen el código, git o la documentación, ni secretos o datos personales.`;
  },

  prompts(store, rel) {
    return [{ name: `${store.name}-remember`, description: `Guarda un hecho en la memoria ${store.name}`,
      body: `Guarda en la memoria de \`${rel}/\` lo siguiente (o, si está vacío, lo que hayas aprendido en esta sesión que valga para el futuro): $ARGUMENTS\n\nUn hecho por fichero, con su tipo y su description, y su línea en \`${rel}/${INDEX}\`. Si ya hay uno que lo cubra, actualízalo.` }];
  },

  search(store, q) {
    const n = q.toLowerCase();
    return this.pages(store).flatMap((f) => readText(path.join(store.dir, f), '').split(/\r?\n/)
      .map((t, i) => ({ file: f, line: i + 1, text: t.trim() })).filter((h) => h.text && h.text.toLowerCase().includes(n)));
  },
};
