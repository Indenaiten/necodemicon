// Grafo de conocimiento: entidades (personas, módulos, servicios, conceptos), sus relaciones y observaciones. La IA lo
// maneja con el servidor MCP de memoria de referencia (@modelcontextprotocol/server-memory), que corre en local y
// guarda todo en un fichero: no hay ningún servicio externo.
//   graph.jsonl -> una línea por entidad ({type:"entity", name, entityType, observations}) o relación ({type:"relation", from, to, relationType})
//   GRAFO.md    -> vista legible que se regenera desde graph.jsonl (no se edita)
import path from 'node:path';
import { NecoError, readText, writeText, exists } from '../util.js';
import { entityGraph } from './links.js';

const DATA = 'graph.jsonl', VIEW = 'GRAFO.md';
export const MCP_PACKAGE = '@modelcontextprotocol/server-memory';
const mcpName = (store) => `memory-${store.name}`;

/** Lee el grafo; las líneas que no se entienden se cuentan en `bad`. */
export function readGraph(dir) {
  const entities = [], relations = [];
  let bad = 0;
  readText(path.join(dir, DATA), '').split(/\r?\n/).forEach((l, i) => {
    if (!l.trim()) return;
    try {
      const x = JSON.parse(l);
      if (x.type === 'entity' && x.name) entities.push({ ...x, observations: x.observations || [], line: i + 1 });
      else if (x.type === 'relation' && x.from && x.to) relations.push({ ...x, line: i + 1 });
      else bad++;
    } catch { bad++; }
  });
  return { entities, relations, bad };
}

const writeGraph = (dir, { entities, relations }) => writeText(path.join(dir, DATA), [
  ...entities.map(({ name, entityType, observations }) => JSON.stringify({ type: 'entity', name, entityType, observations })),
  ...relations.map(({ from, to, relationType }) => JSON.stringify({ type: 'relation', from, to, relationType })),
].join('\n') + (entities.length || relations.length ? '\n' : ''));

/** La vista legible del grafo, por tipo de entidad. */
function view(store) {
  const g = readGraph(store.dir);
  const out = [`# Grafo de conocimiento "${store.name}"`, '', `> Vista generada desde \`${DATA}\`: no la edites, se rehace sola. La IA mantiene el grafo con el MCP \`${mcpName(store)}\`.`, '',
    `${g.entities.length} entidades · ${g.relations.length} relaciones`, ''];
  if (!g.entities.length) out.push('Todavía está vacío: la IA lo irá llenando mientras trabaja.', '');
  const types = [...new Set(g.entities.map((e) => e.entityType || 'sin tipo'))].sort();
  for (const t of types) {
    out.push(`## ${t}`, '');
    for (const e of g.entities.filter((x) => (x.entityType || 'sin tipo') === t).sort((a, b) => a.name.localeCompare(b.name))) {
      out.push(`### ${e.name}`, '');
      for (const o of e.observations) out.push(`- ${o}`);
      for (const r of g.relations.filter((x) => x.from === e.name)) out.push(`- → ${r.relationType} **${r.to}**`);
      for (const r of g.relations.filter((x) => x.to === e.name)) out.push(`- ← **${r.from}** ${r.relationType}`);
      out.push('');
    }
  }
  return out.join('\n');
}
/** Rehace GRAFO.md si el grafo ha cambiado. */
function refresh(store) {
  const text = view(store), f = path.join(store.dir, VIEW);
  if (readText(f, null) !== text) writeText(f, text);
}

export default {
  id: 'graph',
  name: 'Grafo',
  description: 'Entidades, relaciones y observaciones que la IA consulta y amplía con un servidor MCP local (el de memoria de referencia de MCP). Bueno para sistemas con muchas piezas relacionadas.',
  entry: {
    title: 'Nueva observación', icon: 'layers', submit: 'Guardar', saved: 'Observación guardada',
    intro: 'Un hecho sobre una pieza del sistema, una persona o un concepto. Si la entidad no existe, se crea.',
    fields: [
      { name: 'title', label: 'Entidad', required: true, placeholder: 'api-pagos' },
      { name: 'type', label: 'Tipo', placeholder: 'servicio' },
      { name: 'text', label: 'Observación', type: 'textarea', rows: 3, required: true, placeholder: 'Reintenta los cobros fallidos tres veces, con una hora entre intentos' },
    ],
  },

  init(store) {
    if (!exists(path.join(store.dir, DATA))) writeText(path.join(store.dir, DATA), '');
    refresh(store);
  },

  pages() { return [VIEW]; },
  raw() { return []; },
  /** Vista de grafo: las entidades por tipo y sus relaciones. */
  graph(store) { return entityGraph(readGraph(store.dir)); },

  status(store) {
    refresh(store);
    const g = readGraph(store.dir);
    return { pages: 1, raw: 0, pending: [], entities: g.entities.length, relations: g.relations.length, lastEntries: g.entities.slice(-8).reverse().map((e) => ({ op: e.entityType || 'entidad', title: e.name })) };
  },

  addSource(store, { text, title, type }) {
    const name = String(title || '').trim(), obs = String(text || '').replace(/\s+/g, ' ').trim();
    if (!name || !obs) throw new NecoError('Falta la entidad o la observación');
    const g = readGraph(store.dir);
    const e = g.entities.find((x) => x.name === name);
    if (e) { if (!e.observations.includes(obs)) e.observations.push(obs); if (type && !e.entityType) e.entityType = String(type).trim(); }
    else g.entities.push({ name, entityType: String(type || '').trim() || 'concepto', observations: [obs] });
    writeGraph(store.dir, g);
    refresh(store);
    return DATA;
  },

  /**
   * Corrige el grafo desde el dashboard: olvidar una entidad (con sus relaciones), una observación o una relación,
   * añadir una relación o cambiar el nombre y el tipo.
   */
  edit(store, { action, name, observation, relation, to, type }) {
    const g = readGraph(store.dir), e = g.entities.find((x) => x.name === name), same = (r) => r.from === relation?.from && r.to === relation?.to && r.relationType === relation?.relationType;
    if (!e) throw new NecoError(`No existe la entidad ${name}`);
    if (action === 'forget') { g.entities = g.entities.filter((x) => x !== e); g.relations = g.relations.filter((r) => r.from !== name && r.to !== name); }
    else if (action === 'forget-observation') e.observations = e.observations.filter((o) => o !== observation);
    else if (action === 'forget-relation') g.relations = g.relations.filter((r) => !same(r));
    else if (action === 'relate') {
      const target = String(to || '').trim(), kind = String(type || '').trim() || 'se relaciona con';
      if (!g.entities.some((x) => x.name === target)) throw new NecoError(`No existe la entidad ${target}`);
      if (!g.relations.some((r) => r.from === name && r.to === target && r.relationType === kind)) g.relations.push({ from: name, to: target, relationType: kind });
    } else if (action === 'rename') {
      const next = String(to || '').trim();
      if (!next) throw new NecoError('Falta el nombre');
      if (next !== name && g.entities.some((x) => x.name === next)) throw new NecoError(`Ya hay una entidad llamada ${next}`);
      e.name = next; if (String(type || '').trim()) e.entityType = String(type).trim();
      for (const r of g.relations) { if (r.from === name) r.from = next; if (r.to === name) r.to = next; }
    } else throw new NecoError(`Acción desconocida: ${action}`);
    writeGraph(store.dir, g);
    refresh(store);
  },

  lint(store) {
    const issues = [], g = readGraph(store.dir), names = new Map();
    if (g.bad) issues.push({ level: 'error', page: DATA, message: `${g.bad} líneas que no se entienden: el MCP podría no arrancar` });
    for (const e of g.entities) {
      if (names.has(e.name)) issues.push({ level: 'warn', page: DATA, message: `«${e.name}» está dos veces (líneas ${names.get(e.name)} y ${e.line})` });
      names.set(e.name, e.line);
      if (!e.observations.length && !g.relations.some((r) => r.from === e.name || r.to === e.name)) issues.push({ level: 'info', page: DATA, message: `«${e.name}» no tiene observaciones ni relaciones` });
    }
    for (const r of g.relations) for (const end of [r.from, r.to]) if (!names.has(end)) issues.push({ level: 'warn', page: DATA, message: `La relación «${r.from} ${r.relationType} ${r.to}» apunta a «${end}», que no existe` });
    return issues;
  },

  /** El servidor MCP que da a la IA las herramientas del grafo. Corre en local y guarda en graph.jsonl. */
  mcps(store) {
    return [{ name: mcpName(store), command: 'npx', args: ['-y', MCP_PACKAGE], env: { MEMORY_FILE_PATH: path.join(store.dir, DATA) } }];
  },

  instructions(store, rel) {
    return `### Memoria "${store.name}" — grafo de conocimiento (MCP \`${mcpName(store)}\`)
- Es un grafo de entidades (personas, módulos, servicios, conceptos) con sus relaciones y observaciones, guardado en \`${rel}/${DATA}\`. Se maneja con las herramientas del MCP \`${mcpName(store)}\`.
- Al empezar, busca lo relacionado con la tarea con \`search_nodes\` (o \`read_graph\` si es pequeño) y abre lo que haga falta con \`open_nodes\`.
- Cuando aprendas algo duradero: \`create_entities\` para lo nuevo, \`add_observations\` para hechos sobre lo que ya existe (frases cortas, una idea cada una) y \`create_relations\` en voz activa (\`api\` → \`usa\` → \`postgres\`). Lo que resulte falso, bórralo con \`delete_observations\`.
- No edites \`${DATA}\` a mano mientras el MCP esté en marcha. \`${VIEW}\` es una vista que se regenera: no la edites.
- No guardes secretos ni datos personales.`;
  },

  prompts(store) {
    return [{ name: `${store.name}-remember`, description: `Guarda en el grafo ${store.name} lo aprendido`,
      body: `Guarda en el grafo de conocimiento (MCP \`${mcpName(store)}\`) lo siguiente o, si está vacío, lo que hayas aprendido en esta sesión que valga para el futuro: entidades nuevas, observaciones y relaciones. Busca antes con search_nodes para no duplicar. $ARGUMENTS` }];
  },

  search(store, q) {
    const n = q.toLowerCase();
    return readGraph(store.dir).entities.flatMap((e) => [e.name, e.entityType, ...e.observations].filter((t) => String(t || '').toLowerCase().includes(n)).slice(0, 1)
      .map(() => ({ file: VIEW, line: e.line, text: `${e.name} (${e.entityType || 'entidad'}): ${e.observations.find((o) => o.toLowerCase().includes(n)) || e.observations[0] || ''}` })));
  },
};
