import path from 'node:path';
import fs from 'node:fs';
import { KINDS, readYaml, writeYaml, exists, listDir, NecoError, uniqBy, writeText, readText } from './util.js';

/** Lo privado de cada persona en su ordenador (sesiones, registros, caché y contenido privado). No se versiona. */
export const DIR = '.necodemicon';
/** Lo que comparte el equipo y con lo que se recrea el proyecto (`neco summon .`): va en su propio repositorio. */
export const CONFIG = 'manifest';
/** Cada proyecto tiene un solo workspace: workspace/, con sus apps. En la API y el manifiesto se llama root. */
export const ROOT_WS = 'root';
/** La carpeta del workspace, donde también arrancan los asistentes. */
export const WORKSPACE = 'workspace';
export const ASSISTANT_IDS = ['claude', 'opencode', 'codex', 'gemini', 'copilot', 'grok'];
/** Los que tuvo hasta la 2.6: un proyecto que los tenga activos sigue funcionando con los demás. */
export const OLD_ASSISTANTS = { qwen: 'Qwen Code', kilo: 'Kilo Code', kiro: 'Kiro CLI', kimi: 'Kimi Code', vibe: 'Mistral Vibe', muse: 'Muse Code', openharness: 'OpenHarness' };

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

/** Hasta la 2.6 un proyecto podía tener varios workspaces: los que queden por juntar en el suyo (ver layout.js). */
export function oldWorkspaces(root) {
  const dir = configDir(root, 'workspaces');
  return listDir(dir).filter((e) => e.isDirectory() && exists(path.join(dir, e.name, 'manifest.yaml'))).map((e) => e.name);
}

export function defaultManifest(name) {
  return {
    name,
    version: '1.0.0',
    description: '',
    assistants: ['claude', 'opencode'],
    runtime: WORKSPACE,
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

const mergeList = (a, b, key) => uniqBy([...(a || []), ...(b || [])], key);

/** El manifiesto listo para usar. `ws` solo es otra cosa que root al juntar los workspaces de antes, que lo completaban. */
export function loadManifest(root, ws = ROOT_WS) {
  const base = readRaw(root);
  return ws === ROOT_WS ? normalize(base, ws) : normalize(mergeManifests(base, readRaw(root, ws)), ws);
}

/** Lo de un workspace de antes sobre lo del proyecto. */
function mergeManifests(base, over) {
  const merged = { ...base, ...over };
  for (const k of KINDS) merged[k] = mergeList(toList(base[k]), toList(over[k]), (e) => entry(e).name);
  for (const k of ['repos', 'memory']) merged[k] = mergeList(base[k], over[k], (r) => r.name);
  for (const k of ['templates', 'marketplace']) merged[k] = [...new Set([...(base[k] || []), ...(over[k] || [])])];
  merged.assistants = over.assistants || base.assistants;
  delete merged.extends;
  return merged;
}

/** La descripción que ha escrito alguien: la que se ponía sola al crear el proyecto no cuenta de qué va. */
export const describe = (m) => (m.description === `Contexto de IA de ${m.name}` ? '' : m.description || '');

function normalize(m, ws) {
  // Un manifiesto anterior que no decía dónde arrancan los asistentes: en runtimes/, como entonces.
  const out = { ...defaultManifest(m.name || 'project'), runtime: 'runtimes/{workspace}', ...m };
  out.description = describe(out);
  for (const k of KINDS) out[k] = toList(out[k]).map(entry);
  const list = out.assistants || [];
  out.assistants = list.filter((a) => ASSISTANT_IDS.includes(a));
  // Si solo tenía de los que ya no están, se queda con OpenCode. `gone` es para avisarlo; no se guarda.
  Object.defineProperty(out, 'gone', { value: list.filter((a) => OLD_ASSISTANTS[a]), enumerable: false });
  if (!out.assistants.length && out.gone.length) out.assistants = ['opencode'];
  if (out.default && !out.assistants.includes(out.default)) out.default = null;
  out.workspace = ws;
  return out;
}

/** La carpeta del workspace. Las de versiones anteriores son runtimes/root y workspace/main hasta que se actualizan. */
export function runtimeDir(root, m) {
  const tpl = m.runtime || 'runtimes/{workspace}';
  return path.resolve(root, tpl.replace('{workspace}', tpl.startsWith('workspace/') && m.workspace === ROOT_WS ? 'main' : m.workspace));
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
