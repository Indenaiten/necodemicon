// Memoria de decisiones (registros de decisiones de arquitectura, ADR):
//   decisions/NNNN-slug.md  una decisión por fichero, con su estado y su porqué
//   INDEX.md                índice corto de las vigentes; lo regenera neco, la IA lo lee primero
// El índice es lo único que se carga siempre: cada decisión se abre solo si afecta a la tarea.
import fs from 'node:fs';
import path from 'node:path';
import { readText, writeText, listDir, parseFrontmatter, withFrontmatter, today, slug } from '../util.js';
import { pageGraph } from './links.js';

export const STATUSES = ['propuesta', 'vigente', 'sustituida', 'descartada'];
// Dentro de una memoria las decisiones van en decisions/; en docs/decisions (`flat`), directamente en la carpeta.
const sub = (store) => (store.flat ? '' : 'decisions/');

function read(store) {
  const dir = path.join(store.dir, sub(store));
  return listDir(dir).filter((e) => e.isFile() && /^\d{4}-.*\.md$/.test(e.name)).map((e) => {
    const { data, body } = parseFrontmatter(readText(path.join(dir, e.name), ''));
    return { file: `${sub(store)}${e.name}`, id: String(data.id ?? e.name.slice(0, 4)).padStart(4, '0'), data, body };
  }).sort((a, b) => a.file.localeCompare(b.file));
}

function writeIndex(store) {
  const all = read(store);
  const active = all.filter((d) => (d.data.status || 'vigente') === 'vigente');
  const rest = all.filter((d) => !active.includes(d));
  const lines = [store.flat ? '# Decisiones' : `# Decisiones "${store.name}"`, '',
    '> Índice generado por neco. No lo edites: cambia la decisión y ejecuta `neco install`.', '',
    '## Vigentes', ''];
  if (!active.length) lines.push('_Ninguna todavía._');
  for (const d of active) lines.push(`- **${d.id}** [${d.data.title || d.file}](${d.file})${d.data.repos?.length ? ` · ${[].concat(d.data.repos).join(', ')}` : ''}${d.data.date ? ` · ${d.data.date}` : ''}`);
  if (rest.length) {
    lines.push('', '## Históricas (no aplicar)', '');
    for (const d of rest) lines.push(`- ${d.id} ${d.data.title || d.file} — ${d.data.status}${d.data.superseded_by ? ` por ${d.data.superseded_by}` : ''}`);
  }
  writeText(path.join(store.dir, 'INDEX.md'), lines.join('\n') + '\n');
}

function nextId(store) {
  const ids = read(store).map((d) => Number(d.id)).filter(Number.isFinite);
  return String((ids.length ? Math.max(...ids) : 0) + 1).padStart(4, '0');
}

export default {
  id: 'decisions',
  name: 'Decisiones (ADR)',
  description: 'Una decisión por fichero (contexto, decisión, consecuencias y estado) y un índice corto de las vigentes. Guarda el porqué de las cosas.',

  init(store) {
    fs.mkdirSync(path.join(store.dir, sub(store)), { recursive: true });
    writeIndex(store);
  },

  pages(store) { return ['INDEX.md', ...read(store).map((d) => d.file)]; },
  /** Vista de grafo: las decisiones, por estado, con a cuál sustituye cada una y sus enlaces. */
  graph(store) {
    const all = read(store), fileOf = new Map(all.map((d) => [d.id, d.file]));
    const STATUS = { vigente: 'Vigentes', propuesta: 'Propuestas', sustituida: 'Sustituidas', descartada: 'Descartadas' };
    return pageGraph(store.dir, all.map((d) => d.file), {
      group: (f, data) => STATUS[data.status || 'vigente'] || String(data.status),
      extra: (f, data) => (data.supersedes && fileOf.has(String(data.supersedes).padStart(4, '0')) ? [{ to: fileOf.get(String(data.supersedes).padStart(4, '0')), label: 'sustituye a' }] : []),
    });
  },
  /** Las decisiones con sus datos, de la más reciente a la más antigua. */
  list(store) { return read(store).reverse().map((d) => ({ id: d.id, file: d.file, title: d.data.title || d.file, status: d.data.status || 'vigente', date: d.data.date ? String(d.data.date).slice(0, 10) : '', repos: [].concat(d.data.repos || []), supersedes: d.data.supersedes, superseded_by: d.data.superseded_by })); },
  raw() { return []; },

  status(store) {
    const all = read(store);
    const active = all.filter((d) => (d.data.status || 'vigente') === 'vigente');
    return {
      pages: all.length, raw: 0, pending: [], facts: active.length,
      lastEntries: all.slice(-8).reverse().map((d) => ({ date: d.data.date || '', op: d.data.status || 'vigente', title: `${d.id} ${d.data.title || ''}` })),
    };
  },

  /** Crea una decisión vigente. `title` es el nombre corto y `text` la decisión. */
  addSource(store, { text, title, context, consequences, repos, supersedes }) {
    const id = nextId(store);
    const name = title || (text || '').split(/[.\n]/)[0].slice(0, 60) || 'decision';
    const file = `${sub(store)}${id}-${slug(name).slice(0, 50) || 'decision'}.md`;
    const data = { id, title: name, status: 'vigente', date: today(), repos: repos?.length ? repos : undefined, supersedes: supersedes || undefined };
    const body = `## Contexto\n\n${context || '_Por qué hubo que decidir._'}\n\n## Decisión\n\n${text || '_Qué se decidió._'}\n\n## Consecuencias\n\n${consequences || '_Qué implica, qué se descartó._'}\n`;
    writeText(path.join(store.dir, file), withFrontmatter(data, body));
    if (supersedes) {
      const old = read(store).find((d) => d.id === String(supersedes).padStart(4, '0'));
      if (old) writeText(path.join(store.dir, old.file), withFrontmatter({ ...old.data, status: 'sustituida', superseded_by: id }, old.body));
    }
    writeIndex(store);
    return file;
  },

  lint(store) {
    const issues = [];
    const all = read(store);
    const ids = new Map();
    for (const d of all) {
      if (ids.has(d.id)) issues.push({ level: 'error', page: d.file, message: `id ${d.id} repetido (también en ${ids.get(d.id)})` });
      ids.set(d.id, d.file);
      if (!d.data.title) issues.push({ level: 'warn', page: d.file, message: 'Falta title' });
      if (d.data.status && !STATUSES.includes(d.data.status)) issues.push({ level: 'error', page: d.file, message: `Estado desconocido: ${d.data.status} (${STATUSES.join(', ')})` });
      if (d.data.status === 'sustituida' && !d.data.superseded_by) issues.push({ level: 'warn', page: d.file, message: 'Sustituida sin superseded_by' });
      if (!/## Decisión\s*\n+\s*[^_\s#]/.test(d.body)) issues.push({ level: 'warn', page: d.file, message: 'Sección "Decisión" vacía' });
    }
    for (const d of all) {
      for (const ref of [d.data.superseded_by, d.data.supersedes].filter(Boolean)) {
        if (!ids.has(String(ref).padStart(4, '0'))) issues.push({ level: 'error', page: d.file, message: `Referencia a una decisión que no existe: ${ref}` });
      }
    }
    return issues;
  },

  instructions(store, rel) {
    return `### Decisiones "${store.name}" (\`${rel}/INDEX.md\`)
- Lee \`${rel}/INDEX.md\` al empezar: es corto. Abre una decisión solo si afecta a tu tarea.
- No contradigas una decisión vigente sin decírselo al usuario. Las "Históricas" no se aplican.
- Cuando el usuario y tú decidáis algo con impacto (arquitectura, librerías, convenciones, requisitos), propón guardarlo con \`/${store.name}-decide\`: crea \`${rel}/decisions/NNNN-titulo.md\` con frontmatter id, title, status: vigente, date, repos y las secciones Contexto, Decisión y Consecuencias.
- Para cambiar una decisión, crea una nueva con \`supersedes: <id>\` y marca la antigua \`status: sustituida\` con \`superseded_by\`.`;
  },

  prompts(store, rel) {
    return [{
      name: `${store.name}-decide`,
      description: `Registra una decisión en ${store.name}`,
      body: `Registra esta decisión (o la última que hayamos tomado en la sesión si está vacío): $ARGUMENTS

1. Mira \`${rel}/INDEX.md\` y usa el siguiente número libre.
2. Crea \`${rel}/decisions/NNNN-titulo-corto.md\` con frontmatter id, title, status: vigente, date (hoy), repos (si aplica) y supersedes (si sustituye a otra).
3. Escribe Contexto (por qué), Decisión (qué) y Consecuencias (qué implica y qué se descartó), en pocas líneas.
4. Si sustituye a otra, cambia la antigua a status: sustituida con superseded_by.
5. Ejecuta \`neco memory lint ${store.name}\` y corrige lo que diga. El índice se regenera con \`neco install\`.`,
    }];
  },

  search(store, q) {
    const n = q.toLowerCase();
    const hits = [];
    for (const d of read(store)) {
      readText(path.join(store.dir, d.file), '').split(/\r?\n/).forEach((t, i) => { if (t.toLowerCase().includes(n)) hits.push({ file: d.file, line: i + 1, text: t.trim() }); });
    }
    return hits;
  },
};
