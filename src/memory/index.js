// Registro de sistemas de memoria. Para añadir uno nuevo, crea un módulo con la
// misma interfaz (id, name, description, init, pages, raw, status, addSource,
// lint, instructions, prompts, search) y regístralo aquí. addSource y search pueden ser async. `fields`, opcional,
// declara los campos extra que pide el formulario al elegir el sistema ({ name, label, placeholder, hint }): llegan en `options`.
import path from 'node:path';
import { NecoError, slug } from '../util.js';
import { DIR, updateRaw, loadManifest } from '../manifest.js';
import { resolveResources } from '../resources.js';
import karpathy from './karpathy.js';
import notes from './notes.js';
import decisions from './decisions.js';
import { initRepo, commit as commitRepo } from './git.js';

export const SYSTEMS = { [karpathy.id]: karpathy, [notes.id]: notes, [decisions.id]: decisions };

export function getSystem(id) {
  const s = SYSTEMS[id];
  if (!s) throw new NecoError(`Sistema de memoria desconocido: ${id}. Disponibles: ${Object.keys(SYSTEMS).join(', ')}`);
  return s;
}

export function listSystems() {
  return Object.values(SYSTEMS).map(({ id, name, description, fields }) => ({ id, name, description, fields: fields || [] }));
}

/** Build a store descriptor from a manifest memory entry. */
export function store(root, cfg) {
  const rel = cfg.path || `${DIR}/memory/${cfg.name}`;
  return { name: cfg.name, system: cfg.system, root, dir: path.resolve(root, rel), path: rel, options: cfg.options || {}, fromTemplate: !!cfg.fromTemplate };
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
  const n = slug({ karpathy: 'wiki', decisions: 'decisiones' }[system] || system);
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
  sys.init(st);
  initRepo(st.dir);
  return st;
}

export function removeMemory(root, ws, name) {
  updateRaw(root, ws, (m) => {
    const before = (m.memory || []).length;
    m.memory = (m.memory || []).filter((x) => x.name !== name);
    if (m.memory.length === before) throw new NecoError(`No existe la memoria "${name}" en ${ws} (si viene de una plantilla, quita la plantilla)`);
  });
  // los ficheros de la memoria se conservan a propósito
}

/** Guarda en el git de la memoria lo que haya cambiado (no hace nada si no hay git). */
export const commitMemory = (st, message) => commitRepo(st.dir, message);

export function memoryInfo(root, cfg) {
  const st = store(root, cfg);
  const sys = getSystem(cfg.system);
  sys.init(st);
  return { name: st.name, system: sys.id, systemName: sys.name, path: st.path, fromTemplate: st.fromTemplate, status: sys.status(st) };
}
