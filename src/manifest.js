import path from 'node:path';
import fs from 'node:fs';
import { KINDS, readYaml, writeYaml, exists, listDir, NecoError, uniqBy, writeText, readText } from './util.js';

/** Lo privado de cada persona en su ordenador (sesiones, registros, caché y contenido privado). No se versiona. */
export const DIR = '.necodemicon';
/** Lo que comparte el equipo y con lo que se recrea el proyecto (`neco summon .`): va en su propio repositorio. */
export const CONFIG = 'manifest';
export const ROOT_WS = 'root';
/** Cómo se llama en el disco y en pantalla el workspace que siempre existe. */
export const MAIN_WS = 'main';
export const wsLabel = (ws) => (ws === ROOT_WS ? MAIN_WS : ws);
/** «main» es el nombre que ve la gente; dentro sigue siendo root. */
export const wsId = (name) => (name === MAIN_WS ? ROOT_WS : name);
export const ASSISTANT_IDS = ['claude', 'opencode', 'codex', 'gemini', 'qwen', 'copilot', 'grok', 'kilo', 'kiro', 'kimi', 'vibe', 'muse', 'openharness'];

// manifest/manifest.yaml es un nombre corriente: solo cuenta si lo ha escrito Necodemicon.
const known = new Map();
function isManifest(file) {
  const at = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
  if (!at) return false;
  const hit = known.get(file);
  if (hit?.at === at) return hit.ok;
  // Un manifiesto con marcas de conflicto sigue siendo el del proyecto.
  const ok = /^(assistants|marketplace|link_mode|runtime):/m.test(readText(file, ''));
  known.set(file, { at, ok });
  return ok;
}

/**
 * Carpeta de la configuración del equipo, relativa a la raíz: manifest/. Los proyectos de versiones anteriores la tienen
 * en .necodemicon/ hasta que se actualizan (layout.js), y también los que ya usan manifest/ para otra cosa.
 */
export function configName(root) {
  if (isManifest(path.join(root, CONFIG, 'manifest.yaml'))) return CONFIG;
  if (exists(path.join(root, DIR, 'manifest.yaml'))) return DIR;
  return listDir(path.join(root, CONFIG)).length ? DIR : CONFIG;
}
export const configDir = (root, ...rest) => path.join(root, configName(root), ...rest);
/** El planner: planner/, con su git. En los proyectos anteriores (o si planner/ ya es otra cosa), .necodemicon/planner. */
export function plannerDir(root) {
  const at = path.join(root, 'planner'), old = path.join(root, DIR, 'planner'), board = (d) => exists(path.join(d, 'necodemicon.yaml'));
  return board(at) || (!board(old) && configName(root) === CONFIG && !listDir(at).length) ? at : old;
}
/** Lo que cada persona marca como privado en el notebook, Pocket y el planner: fuera de sus carpetas y de git. */
export const privateDir = (root, what) => path.join(root, DIR, 'private', what);
/** ¿Hay un proyecto de Necodemicon en esta carpeta? */
export const isProject = (dir) => exists(path.join(dir, DIR, 'manifest.yaml')) || isManifest(path.join(dir, CONFIG, 'manifest.yaml'));

export function findProjectRoot(start = process.cwd()) {
  let dir = path.resolve(start);
  for (;;) {
    if (isProject(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function requireProjectRoot(start) {
  const root = findProjectRoot(start);
  if (!root) throw new NecoError('No hay proyecto neco aquí. Ejecuta `neco init` primero.');
  return root;
}

export function manifestPath(root, ws = ROOT_WS) {
  return ws === ROOT_WS ? configDir(root, 'manifest.yaml') : configDir(root, 'workspaces', ws, 'manifest.yaml');
}

export function listWorkspaces(root) {
  const ws = [ROOT_WS], dir = configDir(root, 'workspaces');
  for (const e of listDir(dir)) if (e.isDirectory() && exists(path.join(dir, e.name, 'manifest.yaml'))) ws.push(e.name);
  return ws;
}

export function defaultManifest(name) {
  return {
    name,
    version: '1.0.0',
    description: `Contexto de IA de ${name}`,
    assistants: ['claude', 'opencode'],
    runtime: 'workspace/{workspace}',
    link_mode: 'copy',
    gitignore: 'auto',
    marketplace: ['builtin'],
    templates: [],
    repos: [],
    agents: [], skills: [], rules: [], hooks: [], prompts: [], mcps: [], tools: [], components: [],
    memory: [],
  };
}

/** Convenciones que siguen por defecto los proyectos nuevos: los asistentes las leen como reglas (marketplace builtin). */
export const DEFAULT_RULES = ['conventional-commits', 'conventional-branch', 'keep-a-changelog', 'semver'];

export function initProject(root, { name, assistants, force } = {}) {
  const mp = manifestPath(root);
  if (exists(mp) && !force) throw new NecoError(`Ya existe ${path.relative(root, mp)}`);
  const m = defaultManifest(name || path.basename(root));
  // OpenCode es el arnés por defecto de los proyectos nuevos.
  m.assistants = assistants?.length ? assistants : ['opencode', 'claude'];
  m.default = m.assistants[0];
  m.rules = [...DEFAULT_RULES];
  writeYaml(mp, { name: m.name, version: m.version, description: m.description, assistants: m.assistants, default: m.default, ...m });
  for (const k of KINDS) fs.mkdirSync(configDir(root, 'resources', k), { recursive: true });
  writeText(configDir(root, 'resources', 'README.md'),
    '# Recursos locales\n\nRecursos propios del proyecto. Tienen prioridad sobre el marketplace.\n\n' +
    '- `agents/<nombre>.md`, `rules/<nombre>.md`, `prompts/<nombre>.md` (markdown con frontmatter `description`)\n' +
    '- `skills/<nombre>/SKILL.md`\n- `hooks/<nombre>.yaml`, `mcps/<nombre>.yaml`\n' +
    '- `components/<nombre>/component.yaml` y sus ficheros (componentes y snippets probados)\n');
  ensureGitignore(root, m);
  return m;
}

export function ensureGitignore(root, m) {
  if (m.gitignore !== 'auto') return;
  const gi = path.join(root, '.gitignore');
  const cur = readText(gi, '');
  // Además de lo generado, los ficheros de secretos más habituales (los secretos van en neco secrets).
  const lines = [...(configName(root) === CONFIG ? [`${DIR}/`, `/${CONFIG}/`, '/workspace/'] : ['runtimes/', '.necodemicon/cache/', '.necodemicon/logs/', '.necodemicon/private/', '.necodemicon/planner/.neco/', '.necodemicon/sessions/', '.necodemicon/memory/']), '.env', '.env.*', '!.env.example', '!.env.sample', '!.env.template', '*.pem'];
  const missing = lines.filter((l) => !cur.split(/\r?\n/).includes(l));
  if (missing.length) writeText(gi, cur + (cur && !cur.endsWith('\n') ? '\n' : '') + '# necodemicon\n' + missing.join('\n') + '\n');
}

export function readRaw(root, ws = ROOT_WS) {
  const p = manifestPath(root, ws);
  const m = readYaml(p);
  if (!m) throw new NecoError(`No existe el workspace "${ws}" (${p})`);
  return m;
}

export function writeRaw(root, ws, data) {
  writeYaml(manifestPath(root, ws), data);
}

/** Normalize a resource entry ("name" | {name, from, ...config}) */
export function entry(e) {
  return typeof e === 'string' ? { name: e } : { ...e };
}

/** Lista de entradas; admite también el formato mapa { nombre: {config} } (usado en tools). */
export function toList(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  if (typeof v === 'object') return Object.entries(v).map(([name, cfg]) => ({ name, ...(cfg && typeof cfg === 'object' ? cfg : {}) }));
  return [];
}

function mergeList(a = [], b = [], key) {
  return uniqBy([...(a || []), ...(b || [])], key);
}

/** Resolved manifest: workspace manifest merged over root. */
export function loadManifest(root, ws = ROOT_WS) {
  const base = readRaw(root, ROOT_WS);
  if (ws === ROOT_WS) return normalize(base, ws);
  const over = readRaw(root, ws);
  const merged = { ...base, ...over };
  for (const k of KINDS) merged[k] = mergeList(toList(base[k]), toList(over[k]), (e) => entry(e).name);
  merged.repos = mergeList(base.repos, over.repos, (r) => r.name);
  merged.memory = mergeList(base.memory, over.memory, (r) => r.name);
  merged.templates = [...new Set([...(base.templates || []), ...(over.templates || [])])];
  merged.marketplace = [...new Set([...(base.marketplace || []), ...(over.marketplace || [])])];
  if (over.assistants) merged.assistants = over.assistants;
  delete merged.extends;
  return normalize(merged, ws);
}

function normalize(m, ws) {
  // Un manifiesto anterior que no decía dónde arrancan los asistentes: en runtimes/, como entonces.
  const out = { ...defaultManifest(m.name || 'project'), runtime: 'runtimes/{workspace}', ...m };
  for (const k of KINDS) out[k] = toList(out[k]).map(entry);
  out.assistants = (out.assistants || []).filter((a) => ASSISTANT_IDS.includes(a));
  if (out.default && !out.assistants.includes(out.default)) out.default = null;
  out.workspace = ws;
  return out;
}

export function runtimeDir(root, m) {
  const tpl = m.runtime || 'runtimes/{workspace}';
  return path.resolve(root, tpl.replace('{workspace}', tpl.startsWith('workspace/') ? wsLabel(m.workspace) : m.workspace));
}

export function createWorkspace(root, ws, { description } = {}) {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(ws) || ws === ROOT_WS || ws === MAIN_WS) throw new NecoError(`Nombre de workspace inválido: ${ws}`);
  const p = manifestPath(root, ws);
  if (exists(p)) throw new NecoError(`El workspace "${ws}" ya existe`);
  writeYaml(p, { extends: ROOT_WS, description: description || `Workspace ${ws}`, repos: [], skills: [], rules: [] });
}

/** Quita un workspace. Su manifiesto queda en .necodemicon/cache/papelera y su runtime no se toca: puede tener repositorios con cambios. */
export function removeWorkspace(root, ws) {
  if (ws === ROOT_WS) throw new NecoError('El workspace main es el proyecto: no se puede quitar');
  readRaw(root, ws);
  const to = path.join(root, DIR, 'cache', 'papelera', `${Date.now()}-workspace-${ws}`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(configDir(root, 'workspaces', ws), to);
  return to;
}

/** Asistente por defecto: el campo `default` si está activo; si no, el primero de la lista. */
export function defaultAssistant(m) {
  return (m.default && m.assistants.includes(m.default)) ? m.default : (m.assistants[0] || null);
}

/** Mutate a raw (unmerged) manifest of a workspace. */
export function updateRaw(root, ws, fn) {
  const m = readRaw(root, ws);
  const r = fn(m) ?? m;
  writeRaw(root, ws, r);
  return r;
}
