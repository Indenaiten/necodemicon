// Memoria "LLM Wiki" (patrón de Andrej Karpathy, abril 2026):
//   raw/   -> fuentes inmutables (artículos, notas, transcripciones, docs)
//   wiki/  -> páginas markdown que mantiene el LLM (resúmenes, entidades, conceptos)
//   index.md -> catálogo por contenido; el LLM lo lee primero para navegar
//   log.md   -> registro append-only: "## [YYYY-MM-DD] op | título"
//   SCHEMA.md -> convenciones y flujos (ingest, query, lint)
import fs from 'node:fs';
import path from 'node:path';
import { readText, writeText, exists, walk, parseFrontmatter, today, slug } from '../util.js';
import { pageGraph } from './links.js';

const SCHEMA = (name) => `# Esquema de la memoria "${name}" (LLM Wiki)

Esta carpeta es una base de conocimiento persistente que **mantienes tú (el LLM)**.
El humano aporta fuentes y preguntas; tú escribes y mantienes la wiki.

## Capas
- \`raw/\` — fuentes originales. **Inmutables**: nunca las edites ni borres.
- \`wiki/\` — páginas que escribes tú:
  - \`wiki/sources/<slug>.md\` — una página resumen por cada fuente de raw/.
  - \`wiki/entities/<slug>.md\` — personas, sistemas, módulos, servicios, equipos.
  - \`wiki/concepts/<slug>.md\` — ideas, decisiones, patrones, convenciones.
  - \`wiki/overview.md\` — síntesis de alto nivel del proyecto.
- \`index.md\` — catálogo de todas las páginas (una línea por página con enlace y resumen).
- \`log.md\` — registro cronológico append-only.

## Formato de página
\`\`\`markdown
---
title: Título legible
type: source | entity | concept | overview | answer
sources: [raw/archivo.md]
updated: YYYY-MM-DD
confidence: high | medium | low
---
# Título
Contenido. Enlaza otras páginas con [[slug]] o [texto](../concepts/slug.md).
\`\`\`

## Flujos
### Ingest (añadir una fuente)
1. Lee la fuente en \`raw/\`.
2. Escribe \`wiki/sources/<slug>.md\` con los puntos clave.
3. Crea o actualiza las páginas de entidades y conceptos afectadas; anota contradicciones con lo ya escrito.
4. Actualiza \`index.md\` y \`wiki/overview.md\` si cambia la visión general.
5. Añade a \`log.md\`: \`## [YYYY-MM-DD] ingest | raw/<archivo>\` y 1-3 líneas de resumen.

### Query (responder)
1. Lee \`index.md\` para localizar páginas relevantes; luego lee esas páginas.
2. Responde citando las páginas. Si la respuesta es valiosa, guárdala como \`wiki/concepts/<slug>.md\` (type: answer) y enlázala en el índice.
3. Añade a \`log.md\`: \`## [YYYY-MM-DD] query | <pregunta>\`.

### Lint (revisión de salud)
Busca enlaces rotos, páginas huérfanas (no enlazadas desde index.md), contradicciones, afirmaciones de baja confianza,
secciones incompletas y fuentes de raw/ sin página en wiki/sources/. Corrige lo que puedas y registra
\`## [YYYY-MM-DD] lint | <resumen>\` en log.md. (\`neco memory lint ${name}\` hace la parte mecánica.)

### Durante el trabajo diario
Cuando descubras algo duradero sobre el proyecto (decisiones, arquitectura, convenciones, gotchas),
actualiza la página correspondiente de la wiki y registra \`## [YYYY-MM-DD] update | <página>\`.
No guardes secretos ni datos personales.
`;

const INDEX = (name) => `# Índice de la memoria "${name}"

> Catálogo de la wiki. Una línea por página: \`- [Título](wiki/ruta.md) — resumen\`.

## Visión general
- [Overview](wiki/overview.md) — síntesis del proyecto

## Fuentes

## Entidades

## Conceptos
`;

const OVERVIEW = `---
title: Overview
type: overview
sources: []
updated: ${today()}
confidence: low
---
# Overview

_Aún vacío. Se irá completando a medida que se ingieran fuentes._
`;

export default {
  id: 'karpathy',
  name: 'LLM Wiki (Karpathy)',
  description: 'Wiki markdown mantenida por el LLM: fuentes inmutables en raw/, páginas en wiki/, index.md y log.md. Operaciones ingest, query y lint.',
  entry: {
    title: 'Añadir una fuente', icon: 'file', submit: 'Añadir', saved: 'Fuente añadida',
    intro: 'Algo que la IA deba estudiar: un acta, un artículo, un correo, las notas de una reunión… Se guarda tal cual y luego lo resume en la wiki.',
    fields: [
      { name: 'title', label: 'Título', required: true, placeholder: 'Reunión con diseño del lunes' },
      { name: 'text', label: 'Texto', type: 'textarea', rows: 12, required: true, placeholder: 'Pega aquí el contenido' },
    ],
  },

  init(store) {
    const d = store.dir;
    for (const sub of ['raw/assets', 'wiki/sources', 'wiki/entities', 'wiki/concepts']) fs.mkdirSync(path.join(d, sub), { recursive: true });
    const put = (f, c) => { if (!exists(path.join(d, f))) writeText(path.join(d, f), c); };
    put('SCHEMA.md', SCHEMA(store.name));
    put('index.md', INDEX(store.name));
    put('wiki/overview.md', OVERVIEW);
    put('log.md', `# Log de la memoria "${store.name}"\n\n## [${today()}] init | memoria creada por necodemicon\n`);
  },

  pages(store) {
    return walk(path.join(store.dir, 'wiki')).filter((f) => f.endsWith('.md')).map((f) => `wiki/${f}`);
  },

  /** Vista de grafo: las páginas de la wiki y sus enlaces, con el índice como nodo central. */
  graph(store) {
    const GROUPS = [['wiki/concepts/', 'Conceptos'], ['wiki/entities/', 'Piezas del sistema'], ['wiki/sources/', 'Resúmenes de fuentes']];
    return pageGraph(store.dir, ['index.md', ...this.pages(store)], { hub: ['index.md'], group: (f) => (f === 'index.md' ? 'Índice' : GROUPS.find(([p]) => f.startsWith(p))?.[1] || 'Páginas') });
  },

  raw(store) {
    return walk(path.join(store.dir, 'raw')).filter((f) => !f.startsWith('assets/') && !f.endsWith('.gitkeep')).map((f) => `raw/${f}`);
  },

  status(store) {
    const log = readText(path.join(store.dir, 'log.md'), '');
    const entries = [...log.matchAll(/^## \[(\d{4}-\d{2}-\d{2})\] (\w+) \| (.*)$/gm)].map((m) => ({ date: m[1], op: m[2], title: m[3] }));
    const raw = this.raw(store);
    const pending = raw.filter((r) => !entries.some((e) => e.op === 'ingest' && e.title.includes(r)));
    return {
      pages: this.pages(store).length,
      raw: raw.length,
      pending,
      lastEntries: entries.slice(-8).reverse(),
    };
  },

  /** Copia un fichero (o texto) a raw/ y lo registra como pendiente de ingestar. */
  addSource(store, { file, text, title }) {
    let name;
    if (file) {
      name = path.basename(file);
      const dst = path.join(store.dir, 'raw', name);
      if (exists(dst)) throw new Error(`Ya existe raw/${name} (las fuentes son inmutables)`);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(file, dst);
    } else {
      name = `${today()}-${slug(title || 'nota').slice(0, 60) || 'nota'}.md`;
      const dst = path.join(store.dir, 'raw', name);
      if (exists(dst)) throw new Error(`Ya existe raw/${name}`);
      writeText(dst, `# ${title || 'Nota'}\n\n${text || ''}\n`);
    }
    fs.appendFileSync(path.join(store.dir, 'log.md'), `\n## [${today()}] add | raw/${name}\nFuente añadida; pendiente de ingest.\n`);
    return `raw/${name}`;
  },

  lint(store) {
    const issues = [];
    const pages = this.pages(store);
    const slugs = new Map(pages.map((p) => [path.basename(p, '.md'), p]));
    const index = readText(path.join(store.dir, 'index.md'), '');
    const linkedFrom = new Map(pages.map((p) => [p, 0]));
    const scanLinks = (raw, fromFile) => {
      const fromDir = path.posix.dirname(fromFile);
      const text = raw.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
      for (const m of text.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) {
        const target = slugs.get(slug(m[1])) || slugs.get(m[1].trim());
        if (!target) issues.push({ level: 'error', page: fromFile, message: `Enlace roto [[${m[1]}]]` });
        else linkedFrom.set(target, linkedFrom.get(target) + 1);
      }
      for (const m of text.matchAll(/\]\(([^)#\s]+\.md)(?:#[^)]*)?\)/g)) {
        if (/^https?:/.test(m[1])) continue;
        const target = path.posix.normalize(path.posix.join(fromDir, m[1]));
        if (!exists(path.join(store.dir, target))) issues.push({ level: 'error', page: fromFile, message: `Enlace roto (${m[1]})` });
        else if (linkedFrom.has(target)) linkedFrom.set(target, linkedFrom.get(target) + 1);
      }
    };
    scanLinks(index, 'index.md');
    for (const p of pages) {
      const text = readText(path.join(store.dir, p), '');
      const { data, body } = parseFrontmatter(text);
      if (!data.title || !data.type) issues.push({ level: 'warn', page: p, message: 'Falta frontmatter (title/type)' });
      if (data.confidence === 'low' && !p.endsWith('overview.md')) issues.push({ level: 'info', page: p, message: 'Confianza baja: revisar' });
      if (body.trim().split(/\s+/).length < 15) issues.push({ level: 'info', page: p, message: 'Página casi vacía' });
      for (const s of [].concat(data.sources || [])) {
        if (!exists(path.join(store.dir, s))) issues.push({ level: 'warn', page: p, message: `Fuente inexistente: ${s}` });
      }
      scanLinks(text, p);
    }
    for (const [p, n] of linkedFrom) if (n === 0) issues.push({ level: 'warn', page: p, message: 'Página huérfana (no enlazada desde index.md ni otras páginas)' });
    for (const r of this.status(store).pending) issues.push({ level: 'info', page: r, message: 'Fuente pendiente de ingest' });
    return issues;
  },

  instructions(store, rel) {
    return `### Memoria "${store.name}" — LLM Wiki (\`${rel}/\`)
Base de conocimiento persistente del proyecto que **mantienes tú**. Lee \`${rel}/SCHEMA.md\` antes de modificarla.
- **Al empezar una tarea**: lee \`${rel}/index.md\` y las páginas relevantes de \`${rel}/wiki/\` antes de explorar el código.
- **Al aprender algo duradero** (decisión, arquitectura, convención, gotcha): actualiza o crea la página en \`${rel}/wiki/\`, enlázala en \`index.md\` y añade una entrada en \`${rel}/log.md\` con el formato \`## [YYYY-MM-DD] update | <página>\`.
- \`${rel}/raw/\` es inmutable: solo léelo. Para procesar fuentes nuevas sigue el flujo *ingest* de SCHEMA.md.
- Nunca guardes secretos, credenciales ni datos personales.`;
  },

  prompts(store, rel) {
    const n = store.name;
    return [
      { name: `${n}-ingest`, description: `Ingesta las fuentes pendientes de raw/ en la memoria ${n}`,
        body: `Sigue el flujo **Ingest** de \`${rel}/SCHEMA.md\`.\n\nFuentes a procesar: $ARGUMENTS\n\nSi no se indica ninguna, procesa todas las de \`${rel}/raw/\` que no tengan entrada \`ingest\` en \`${rel}/log.md\`. Para cada una: resumen en wiki/sources, actualiza entidades/conceptos, index.md y log.md.` },
      { name: `${n}-query`, description: `Responde usando la memoria ${n}`,
        body: `Sigue el flujo **Query** de \`${rel}/SCHEMA.md\`.\n\nPregunta: $ARGUMENTS\n\nEmpieza leyendo \`${rel}/index.md\`, cita las páginas que uses y, si la respuesta tiene valor duradero, archívala en la wiki.` },
      { name: `${n}-lint`, description: `Revisa la salud de la memoria ${n}`,
        body: `Sigue el flujo **Lint** de \`${rel}/SCHEMA.md\` sobre \`${rel}/\`: enlaces rotos, huérfanas, contradicciones, baja confianza, fuentes sin ingest. Corrige lo posible y registra el resultado en log.md. $ARGUMENTS` },
      { name: `${n}-save`, description: `Guarda en la memoria ${n} lo aprendido en esta sesión`,
        body: `Repasa esta conversación y guarda en \`${rel}/wiki/\` el conocimiento duradero (decisiones, arquitectura, convenciones, problemas resueltos). Actualiza index.md y añade entradas \`update\` en log.md. Notas extra: $ARGUMENTS` },
    ];
  },

  search(store, q) {
    const needle = q.toLowerCase();
    const hits = [];
    for (const f of ['index.md', ...this.pages(store)]) {
      const lines = readText(path.join(store.dir, f), '').split(/\r?\n/);
      lines.forEach((l, i) => { if (l.toLowerCase().includes(needle)) hits.push({ file: f, line: i + 1, text: l.trim() }); });
    }
    return hits;
  },
};
