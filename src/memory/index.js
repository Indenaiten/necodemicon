// Registro de sistemas de memoria. Para añadir uno nuevo, crea un módulo con la
// misma interfaz (id, name, description, init, pages, raw, status, addSource,
// lint, instructions, prompts, search) y regístralo aquí. addSource y search pueden ser async. `fields`, opcional,
// declara los campos extra que pide el formulario al elegir el sistema ({ name, label, placeholder, hint }): llegan en `options`.
// `entry`, opcional, describe el formulario para añadir algo desde el dashboard ({ title, icon, intro, submit, saved,
// fields }): sus campos llegan a addSource. `mcps(store, rel)`, opcional, añade servidores MCP a los asistentes.
import path from 'node:path';
import { NecoError, exists, git, slug } from '../util.js';
import { DIR, updateRaw, loadManifest } from '../manifest.js';
import { resolveResources } from '../resources.js';
import karpathy from './karpathy.js';
import notes from './notes.js';
import decisions from './decisions.js';
import facts from './facts.js';
import journal from './journal.js';
import lessons from './lessons.js';
import graph from './graph.js';
import hindsight from './hindsight.js';
import engram from './engram.js';
import beads from './beads.js';
import { hasRepo, initRepo, commit as commitRepo } from './git.js';

// La memoria de agente va primero: es la que se propone por defecto (la más eficiente: cada sesión carga un índice
// corto y abre cada hecho solo cuando hace falta).
// Después, los motores que corren en el ordenador (`engine`): un servicio de Docker o una herramienta instalada.
export const SYSTEMS = Object.fromEntries([facts, karpathy, notes, journal, lessons, graph, decisions, hindsight, engram, beads].map((s) => [s.id, s]));
export const DEFAULT_SYSTEM = facts.id;
/** Nombre de la carpeta de cada sistema en .necodemicon/memory/. */
const FOLDER = { karpathy: 'wiki', decisions: 'decisiones', facts: 'hechos', journal: 'diario', lessons: 'lecciones', graph: 'grafo', hindsight: 'hindsight', engram: 'engram', beads: 'beads' };

export function getSystem(id) {
  const s = SYSTEMS[id];
  if (!s) throw new NecoError(`Sistema de memoria desconocido: ${id}. Disponibles: ${Object.keys(SYSTEMS).join(', ')}`);
  return s;
}

export function listSystems() {
  return Object.values(SYSTEMS).map(({ id, name, description, fields, entry, engine, graph }) => ({ id, name, description, fields: fields || [], entry: entry || null, graph: !!graph, engine: engine ? { kind: engine.kind, name: engine.name, notes: engine.notes } : null }));
}

/** Build a store descriptor from a manifest memory entry. */
export function store(root, cfg) {
  const rel = cfg.path || `${DIR}/memory/${cfg.name}`;
  return { name: cfg.name, system: cfg.system, root, dir: path.resolve(root, rel), path: rel, options: cfg.options || {}, fromTemplate: !!cfg.fromTemplate };
}

/**
 * Dónde se guardan las decisiones: en la memoria si es la de decisiones; si no, en docs/decisions, versionadas
 * con el proyecto (o en .necodemicon/decisions si ya se usaba, de versiones anteriores).
 */
export function decisionStore(root, ws = 'root') {
  const cfg = resolvedMemory(root, loadManifest(root, ws)).find((x) => x.system === 'decisions');
  if (cfg) return { ...store(root, cfg), own: false };
  const old = `${DIR}/decisions`;
  if (exists(path.join(root, old, 'INDEX.md'))) return { ...store(root, { name: 'decisiones', system: 'decisions', path: old }), own: true };
  return { ...store(root, { name: 'decisiones', system: 'decisions', path: 'docs/decisions' }), flat: true, own: true };
}

/** Guarda una decisión donde corresponda. → { file (relativo al proyecto), own (fuera de la memoria) } */
export function addDecision(root, ws, data) {
  const st = decisionStore(root, ws);
  decisions.init(st);
  const file = decisions.addSource(st, data);
  if (!st.own) commitRepo(st.dir, `Decisión: ${data.title || file}`);
  return { file: path.posix.join(st.path.split(path.sep).join('/'), file), own: st.own };
}

export function listDecisions(root, ws) {
  const st = decisionStore(root, ws);
  return { path: st.path, own: st.own, items: exists(st.dir) ? decisions.list(st) : [] };
}

/** Memorias del workspace, incluidas las que aportan las plantillas. */
export function resolvedMemory(root, m) {
  return resolveResources(root, m).memory;
}

export function findStore(root, m, name) {
  const cfg = resolvedMemory(root, m).find((x) => x.name === name);
  if (!cfg) throw new NecoError(`No hay ninguna memoria llamada "${name}" en el workspace ${m.workspace}`);
  return store(root, cfg);
}

/** Cada proyecto tiene una sola memoria. Se guarda en `.necodemicon/memory/<nombre>`, con el nombre que da el sistema. */
export function addMemory(root, ws, { system, options }) {
  const sys = getSystem(system);
  const n = slug(FOLDER[system] || system);
  const current = resolvedMemory(root, loadManifest(root, ws))[0];
  if (current) throw new NecoError(`Este proyecto ya tiene una memoria (${current.name}, ${getSystem(current.system).name}). Solo se admite una: ${current.fromTemplate ? 'viene de una plantilla; quita la plantilla' : `quítala antes con \`neco memory remove\``}.`);
  // Solo se guardan las opciones que el sistema declara en `fields`.
  const declared = new Set((sys.fields || []).map((f) => f.name));
  options = Object.fromEntries(Object.entries(options || {}).filter(([k, v]) => declared.has(k) && v !== '' && v != null));
  updateRaw(root, ws, (m) => {
    const opts = Object.keys(options).length ? options : null;
    m.memory = [{ name: n, system, ...(opts ? { options: opts } : {}) }];
  });
  const st = store(root, { name: n, system, options: options || {} });
  return prepareMemory(root, st);
}

export function removeMemory(root, ws, name) {
  updateRaw(root, ws, (m) => {
    const before = (m.memory || []).length;
    m.memory = (m.memory || []).filter((x) => x.name !== name);
    if (m.memory.length === before) throw new NecoError(`No existe la memoria "${name}" en ${ws} (si viene de una plantilla, quita la plantilla)`);
  });
  // los ficheros de la memoria se conservan a propósito
}

/**
 * Deja la memoria lista para usarse, con su propio git, también si la trae una plantilla. Si es de antes y ya se
 * versiona con el proyecto, se deja como está: un repositorio dentro de otro perdería ese historial.
 */
export function prepareMemory(root, st) {
  getSystem(st.system).init(st);
  if (hasRepo(st.dir) || git(root, ['ls-files', '--', st.dir]).out) return st;
  initRepo(st.dir);
  return st;
}

/** Guarda lo que la IA haya escrito en la memoria del workspace. La usa `neco session end`. */
export function saveMemory(root, ws, message) {
  try { for (const cfg of resolvedMemory(root, loadManifest(root, ws))) commitRepo(store(root, cfg).dir, message); } catch { /* sin memoria o manifiesto roto */ }
}

/** Guarda en el git de la memoria lo que haya cambiado (no hace nada si no hay git). */
export const commitMemory = (st, message) => commitRepo(st.dir, message);

export function memoryInfo(root, cfg) {
  const st = store(root, cfg);
  const sys = getSystem(cfg.system);
  sys.init(st);
  return { name: st.name, system: sys.id, systemName: sys.name, path: st.path, fromTemplate: st.fromTemplate, status: sys.status(st) };
}
