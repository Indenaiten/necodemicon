// Registro de sistemas de memoria: Memoria (hechos), Wiki y Grafo. Para añadir uno nuevo, crea un módulo con la
// misma interfaz (id, name, description, init, pages, raw, status, addSource, lint, instructions, prompts, search) y
// regístralo aquí. `fields`, opcional, declara los campos extra que pide el formulario al elegirlo ({ name, label,
// placeholder, hint }): llegan en `options`. `entry` describe el formulario para añadir algo desde el dashboard
// ({ title, icon, intro, submit, saved, fields }): sus campos llegan a addSource. `mcps(store, rel)`, opcional, añade
// servidores MCP a los asistentes. Los que ya no existen (legacy.js) se leen hasta que se pasan a la Memoria.
import fs from 'node:fs';
import path from 'node:path';
import { NecoError, exists, git, slug } from '../util.js';
import { DIR, updateRaw, loadManifest } from '../manifest.js';
import { resolveResources } from '../resources.js';
import karpathy from './karpathy.js';
import decisions from './decisions.js';
import facts from './facts.js';
import graph from './graph.js';
import { NOW, withNow } from './now.js';
import { OLD_SYSTEMS, importOld, legacySystem } from './legacy.js';
import { hasRepo, initRepo, commit as commitRepo } from './git.js';

export { OLD_SYSTEMS };
// La primera es la que se propone: cada sesión carga un índice corto y abre cada hecho solo cuando hace falta.
export const SYSTEMS = Object.fromEntries([facts, karpathy, graph].map((s) => [s.id, withNow(s)]));
export const DEFAULT_SYSTEM = facts.id;
/** Nombre de la carpeta de cada sistema en .necodemicon/memory/. */
const FOLDER = { facts: 'hechos', karpathy: 'wiki', graph: 'grafo' };
/** También se pueden pedir por el nombre con el que se ven. */
const ALIAS = { memoria: 'facts', memory: 'facts', hechos: 'facts', wiki: 'karpathy', grafo: 'graph' };

/** El sistema de una memoria ya creada, también si es de un tipo retirado (`old`). */
export function getSystem(id) {
  if (SYSTEMS[id]) return SYSTEMS[id];
  if (OLD_SYSTEMS[id]) return legacySystem(id);
  throw new NecoError(`Tipo de memoria desconocido: ${id}. Los que hay: ${Object.keys(SYSTEMS).join(', ')}`);
}

/** El tipo para una memoria nueva: los retirados no valen. */
export function pickSystem(id) {
  const sys = SYSTEMS[ALIAS[id] || id];
  if (!sys) throw new NecoError(`${OLD_SYSTEMS[id] ? `La memoria de tipo ${id} ya no se usa` : `Tipo de memoria desconocido: ${id}`}. Elige una: ${Object.values(SYSTEMS).map((s) => `${s.id} (${s.name})`).join(', ')}`);
  return sys;
}

export function listSystems() {
  return Object.values(SYSTEMS).map(({ id, name, description, fields, entry, graph: g }) => ({ id, name, description, fields: fields || [], entry: entry || null, graph: !!g }));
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

/** Rehace el índice de las decisiones, después de editar una a mano. */
export const indexDecisions = (st) => decisions.init(st);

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

/** Cada proyecto tiene una sola memoria, en `.necodemicon/memory/<nombre>`. `replace`: cambia la que haya por otra de otro tipo. */
export function addMemory(root, ws, { system, options, replace = false }) {
  const sys = pickSystem(system), n = slug(FOLDER[sys.id]);
  const current = resolvedMemory(root, loadManifest(root, ws))[0];
  if (current && (!replace || current.fromTemplate)) throw new NecoError(`Este proyecto ya tiene una memoria (${current.name}, ${getSystem(current.system).name}). Solo se admite una: ${current.fromTemplate ? 'viene de una plantilla; quita la plantilla' : 'quítala antes con `neco memory remove`'}.`);
  if (current?.system === sys.id) throw new NecoError(`La memoria del proyecto ya es de tipo ${sys.name}`);
  // Solo se guardan las opciones que el sistema declara en `fields`.
  const declared = new Set((sys.fields || []).map((f) => f.name));
  options = Object.fromEntries(Object.entries(options || {}).filter(([k, v]) => declared.has(k) && v !== '' && v != null));
  updateRaw(root, ws, (m) => { m.memory = [{ name: n, system: sys.id, ...(Object.keys(options).length ? { options } : {}) }]; });
  const st = prepareMemory(root, store(root, { name: n, system: sys.id, options }));
  // Lo de la anterior se queda en su carpeta; «Dónde lo dejamos» vale igual en la nueva.
  const now = current && path.join(store(root, current).dir, NOW);
  if (now && exists(now) && !exists(path.join(st.dir, NOW))) { fs.copyFileSync(now, path.join(st.dir, NOW)); commitRepo(st.dir, 'Dónde lo dejamos, de la memoria anterior'); }
  return st;
}

/** Pasa una memoria de un tipo retirado a la Memoria. Sus ficheros se quedan donde están. */
export function convertMemory(root, ws) {
  const cur = resolvedMemory(root, loadManifest(root, ws))[0];
  if (!cur) throw new NecoError('El proyecto no tiene memoria');
  if (!OLD_SYSTEMS[cur.system]) throw new NecoError(`La memoria del proyecto (${getSystem(cur.system).name}) no hay que pasarla: ya es de un tipo actual`);
  if (cur.fromTemplate) throw new NecoError('La memoria la trae una plantilla: cámbiale el tipo allí (memory: [{ system: facts }])');
  const from = store(root, cur);
  const cfg = { name: slug(FOLDER.facts), system: facts.id };
  const to = prepareMemory(root, store(root, cfg));
  const docs = { ...store(root, { name: 'decisiones', system: 'decisions', path: 'docs/decisions' }), flat: true };
  const r = importOld(from, to, docs);
  commitRepo(to.dir, `Pasa aquí la memoria de tipo ${OLD_SYSTEMS[cur.system]}`);
  updateRaw(root, ws, (m) => { m.memory = [cfg]; });
  return { ...r, from: from.path, type: OLD_SYSTEMS[cur.system], name: to.name, path: to.path };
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
  return { name: st.name, system: sys.id, systemName: sys.name, old: !!sys.old, path: st.path, fromTemplate: st.fromTemplate, status: sys.status(st) };
}
