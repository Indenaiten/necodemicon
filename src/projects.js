// Proyectos de este ordenador: la lista (~/.necodemicon/projects.json), el resumen de cada uno, el explorador de
// carpetas y el alta de proyectos nuevos. Lo usan la pantalla de proyectos del dashboard y `neco init`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ASSISTANT_IDS, ROOT_WS, configName, isProject, defaultAssistant, initProject, loadManifest, runtimeDir, updateRaw } from './manifest.js';
import { readHomeJson, saveSettings, writeHomeJson } from './home.js';
import { hasPlanner, importPlanner, initPlanner, isBuilt, plannerSummary } from './planner.js';
import { hasDocs, initDocs } from './docs.js';
import { addMemory, getSystem, pickSystem, resolvedMemory } from './memory/index.js';
import { installGitHook, moveSecrets } from './secrets.js';
import { createApp, getApp } from './apps.js';
import { install } from './install.js';
import { normalizeSource, parseSource } from './repos.js';
import * as ops from './ops.js';
import { saveManifest } from './sync.js';
import { NecoError, exists, git, gitInit, isDir, listDir, readText, sha1, slug } from './util.js';
import { avatarFile } from './profile.js';
import { track } from './tasks.js';

const FILE = 'projects.json';
const win = process.platform === 'win32';
const norm = (p) => (win ? path.resolve(p).toLowerCase() : path.resolve(p));
export const samePath = (a, b) => norm(a) === norm(b);
const inside = (base, p) => norm(p).startsWith(norm(base) + path.sep);

/** Identificador del proyecto en la dirección del dashboard: legible y estable mientras no cambie de carpeta. */
export const projectId = (root) => `${slug(path.basename(root)).replace(/[^a-z0-9-]+/g, '-').slice(0, 32) || 'proyecto'}-${sha1(norm(root)).slice(0, 6)}`;

/** Qué hay en una carpeta: un proyecto, un tablero suelto de Necodemicon 1.x o ninguna de las dos cosas. */
export function kindOf(dir) {
  if (isProject(dir)) return 'project';
  if (exists(path.join(dir, 'necodemicon.yaml'))) return 'board';
  return null;
}

/* ---------- lista ---------- */

// Los proyectos de prueba en la carpeta temporal del sistema no ensucian la lista.
const throwaway = (root) => !process.env.NECO_HOME && inside(os.tmpdir(), root);

// El planner registraba su propia carpeta (<proyecto>/.necodemicon/planner): se traduce a la del proyecto.
const rootOf = (p) => (/[\\/]\.necodemicon[\\/]planner[\\/]?$/.test(p) ? path.resolve(p, '..', '..') : path.basename(p) === 'planner' && isProject(path.dirname(path.resolve(p))) ? path.dirname(path.resolve(p)) : path.resolve(p));

export function listEntries() {
  let raw = readHomeJson(FILE, null);
  if (!Array.isArray(raw)) raw = readHomeJson('recent.json', []);
  const byPath = new Map();
  for (const e of Array.isArray(raw) ? raw : []) {
    if (typeof e?.path !== 'string') continue;
    const root = rootOf(e.path), k = norm(root), prev = byPath.get(k);
    if (throwaway(root)) continue;
    byPath.set(k, {
      path: root, name: prev?.name || e.name || path.basename(root), added: prev?.added || e.added || e.opened || null,
      opened: [prev?.opened, e.opened].filter(Boolean).sort().pop() || null, pinned: !!(prev?.pinned || e.pinned),
    });
  }
  return [...byPath.values()];
}

const save = (list) => writeHomeJson(FILE, list.map(({ pinned, ...e }) => ({ ...e, ...(pinned ? { pinned } : {}) })));
const change = (root, fn) => { const list = listEntries(); const i = list.findIndex((e) => samePath(e.path, root)); fn(list, i); save(list); };

/** Añade un proyecto a la lista (o lo refresca). Es una comodidad: nunca impide trabajar. */
export function register(root, { name, opened = false } = {}) {
  if (throwaway(root)) return;
  try {
    change(root, (list, i) => {
      const e = i >= 0 ? list[i] : { path: path.resolve(root), name: path.basename(root), added: new Date().toISOString(), opened: null, pinned: false };
      if (name) e.name = name;
      if (opened) e.opened = new Date().toISOString();
      if (i < 0) list.push(e);
    });
  } catch { /* carpeta de Necodemicon sin permisos de escritura */ }
}
export const forget = (root) => change(root, (list, i) => { if (i >= 0) list.splice(i, 1); });
export const pin = (root, pinned) => change(root, (list, i) => { if (i >= 0) list[i].pinned = !!pinned; });

/** Quita de la lista los proyectos cuya carpeta ya no existe. Devuelve cuántos. */
export function forgetMissing() {
  const list = listEntries();
  const keep = list.filter((e) => kindOf(e.path));
  save(keep);
  return list.length - keep.length;
}

/** El proyecto se ha movido de carpeta: conserva su entrada y sus secretos. */
export function relocate(from, to) {
  if (kindOf(to) !== 'project') throw new NecoError('Esa carpeta no contiene un proyecto de Necodemicon');
  moveSecrets(from, to);
  change(from, (list, i) => {
    const old = i >= 0 ? list.splice(i, 1)[0] : null;
    const j = list.findIndex((e) => samePath(e.path, to));
    if (j >= 0) list.splice(j, 1);
    list.push({ ...(old || { added: new Date().toISOString() }), path: path.resolve(to), name: projectName(to) });
  });
}

export function findProject(id) {
  return listEntries().find((e) => projectId(e.path) === id) || null;
}

export const projectName = (root) => { try { return loadManifest(root).name; } catch { return path.basename(root); } };

/** Rama actual leyendo .git, sin lanzar git (el panel puede tener muchos proyectos). */
function headBranch(root) {
  let dir = path.join(root, '.git');
  try { if (fs.statSync(dir).isFile()) dir = path.resolve(root, readText(dir).replace(/^gitdir:\s*/, '').trim()); } catch { return null; }
  const head = readText(path.join(dir, 'HEAD'), '').trim();
  return /^ref: refs\/heads\/(.+)$/.exec(head)?.[1] || (head ? head.slice(0, 7) : null);
}

/** Datos de una entrada para su tarjeta. */
/** Cuándo cambió la imagen del perfil (para no servir la vieja de la caché), o null si no tiene. */
export function avatarStamp(root) {
  const f = avatarFile(root);
  return f ? Math.round(fs.statSync(f).mtimeMs) : null;
}

export function summary(e) {
  const base = { id: projectId(e.path), path: e.path, name: e.name, opened: e.opened, added: e.added, pinned: e.pinned, kind: kindOf(e.path) };
  if (!base.kind) return { ...base, missing: true };
  if (base.kind === 'board') return { ...base, branch: headBranch(e.path), description: 'Tablero de Necodemicon 1.x' };
  try {
    const m = loadManifest(e.path);
    const planner = plannerSummary(e.path);
    return {
      ...base, name: m.name, description: m.description, assistants: m.assistants, default: defaultAssistant(m),
      apps: (m.repos || []).length, installed: exists(path.join(runtimeDir(e.path, m), 'AGENTS.md')),
      planner: planner.initialized ? { total: planner.total, todo: planner.todo, doing: planner.doing, done: planner.done } : null,
      docs: hasDocs(e.path), memory: resolvedMemory(e.path, m).length > 0, branch: headBranch(e.path),
      avatar: avatarStamp(e.path),
    };
  } catch (err) { return { ...base, error: err.message.split('\n')[0] }; }
}

/** Primero los fijados y luego los últimos abiertos; los que ya no están, al final. */
export function listProjects() {
  const when = (p) => p.opened || p.added || '';
  return listEntries().map(summary).sort((a, b) => Number(!!a.missing) - Number(!!b.missing) || Number(b.pinned) - Number(a.pinned) || when(b).localeCompare(when(a)));
}

const capture = (file, args, cwd) => new Promise((resolve) => {
  let out = '';
  const child = spawn(file, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  child.stdout.on('data', (d) => { out += d; });
  child.on('error', () => resolve(null));
  child.on('close', (code) => resolve(code === 0 ? out : null));
});

/** Estado de git de una carpeta sin bloquear, o null si no es un repositorio: { branch, changes, ahead, behind }. */
export async function gitState(root) {
  if (!exists(path.join(root, '.git'))) return null;
  const r = await capture('git', ['status', '--porcelain=v2', '--branch'], root);
  if (r == null) return null;
  const ab = /^# branch\.ab \+(\d+) -(\d+)/m.exec(r);
  return {
    branch: /^# branch\.head (.+)$/m.exec(r)?.[1] || null, upstream: /^# branch\.upstream (.+)$/m.exec(r)?.[1] || null,
    changes: r.split('\n').filter((l) => l && !l.startsWith('#')).length, ahead: Number(ab?.[1] || 0), behind: Number(ab?.[2] || 0),
  };
}

/** Estado de git de todos los proyectos a la vez: { [id]: estado }. */
export async function gitStates(only) {
  const all = await Promise.all(listEntries().filter((e) => !only || projectId(e.path) === only).map(async (e) => [projectId(e.path), await gitState(e.path)]));
  return Object.fromEntries(all.filter(([, st]) => st));
}

/* ---------- carpetas ---------- */

const HIDDEN = new Set(['node_modules', '$recycle.bin', 'system volume information']);
const SKIP = new Set([...HIDDEN, 'appdata', 'library', 'application data', 'windows', 'program files', 'program files (x86)', 'programdata', 'dist', 'build', 'target', 'vendor', 'runtimes']);

/** Contenido de una carpeta para el selector: solo subcarpetas, con lo que es cada una. */
export function browse(dir) {
  const at = path.resolve(dir || os.homedir());
  let entries;
  try { entries = fs.readdirSync(at, { withFileTypes: true }); } catch { throw new NecoError(exists(at) ? `No hay permiso para leer ${at}` : `No existe la carpeta ${at}`); }
  const parent = path.dirname(at);
  const roots = win ? [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `${l}:\\`).filter((r) => exists(r)) : ['/'];
  return {
    path: at, parent: parent === at ? null : parent, home: os.homedir(), roots, sep: path.sep, kind: kindOf(at), git: exists(path.join(at, '.git')), empty: !entries.length,
    dirs: entries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !HIDDEN.has(e.name.toLowerCase()))
      .map((e) => ({ name: e.name, path: path.join(at, e.name), kind: kindOf(path.join(at, e.name)), git: exists(path.join(at, e.name, '.git')) }))
      .sort((a, b) => Number(!!b.kind) - Number(!!a.kind) || a.name.localeCompare(b.name)),
  };
}

export function makeFolder(parent, name) {
  const n = String(name || '').trim();
  if (!n || /[<>:"/\\|?*]/.test(n) || /^\.+$/.test(n)) throw new NecoError(`Nombre de carpeta no válido: «${n}»`);
  const dir = path.join(path.resolve(parent), n);
  if (exists(dir)) throw new NecoError(`Ya existe ${dir}`);
  fs.mkdirSync(dir);
  return dir;
}

/** Busca proyectos y tableros bajo una carpeta y los añade a la lista. */
export async function scan(from = os.homedir(), { depth = 4, ms = 10000 } = {}) {
  const found = [], end = Date.now() + ms;
  const visit = async (dir, d) => {
    if (Date.now() > end) return;
    const kind = kindOf(dir);
    if (kind) { found.push(dir); return; } // no se buscan proyectos dentro de otro
    if (d >= depth) return;
    let entries;
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name.toLowerCase())) await visit(path.join(dir, e.name), d + 1);
  };
  await visit(path.resolve(from), 0);
  const known = listEntries();
  const added = found.filter((f) => !known.some((e) => samePath(e.path, f)));
  for (const f of added) register(f, { name: projectName(f) });
  return { found: found.length, added, timedOut: Date.now() > end };
}

/* ---------- alta ---------- */

/**
 * Crea un proyecto en `dir` (o convierte en proyecto la carpeta que ya exista) y lo deja listo para usarse.
 *   clone      repositorio git que se clona antes en `dir`
 *   app, vars  plantilla de aplicación de la que sale el código
 *   board      tablero de Necodemicon 1.x que se importa en el planner
 * onLog(level, mensaje) recibe cada paso. Devuelve { root, id, name, warnings }.
 */
export async function createProject({ dir, name, description, assistants, templates = [], planner = true, memory, docs = false, git: withGit = true, clone, app, vars, board, permissions, remote } = {}, { onLog = () => {} } = {}) {
  if (!dir) throw new NecoError('Falta la carpeta del proyecto');
  const root = path.resolve(dir);
  const step = (msg) => onLog('info', msg);
  const warnings = [];
  const warn = (msg) => { warnings.push(msg); onLog('warn', msg); };

  // Todo lo que puede estar mal se comprueba antes de tocar el disco.
  if (kindOf(root) === 'project') throw new NecoError('Esa carpeta ya es un proyecto de Necodemicon: ábrelo desde la lista');
  const list = (assistants || []).filter(Boolean);
  const bad = list.filter((a) => !ASSISTANT_IDS.includes(a));
  if (bad.length) throw new NecoError(`Asistentes desconocidos: ${bad.join(', ')}`);
  if (memory) pickSystem(memory);
  const used = isDir(root) && listDir(root).length > 0;
  if ((clone || app) && used) throw new NecoError(`${root} no está vacía. Elige otra carpeta.`);
  const from = clone ? parseSource(path.dirname(root), normalizeSource(path.dirname(root), clone)) : null;
  if (from?.local && !exists(from.local)) throw new NecoError(`No hay ningún repositorio en ${from.local}. Escribe una dirección (https://…, git@…), «org/repo» de GitHub o una carpeta que exista.`);
  const template = app ? getApp(app) : null;

  const fresh = !exists(root);
  if (clone) {
    step(`Clonando ${clone}…`);
    fs.mkdirSync(path.dirname(root), { recursive: true });
    const code = await new Promise((resolve) => {
      const child = track(spawn('git', ['clone', ...(from.ref ? ['--branch', from.ref] : []), from.url, root], { windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }));
      let last = '';
      child.stderr.on('data', (d) => { last = String(d).trim().split(/[\r\n]+/).pop() || last; });
      child.on('error', (e) => { onLog('error', e.message); resolve(127); });
      child.on('close', (c) => { if (c !== 0) onLog('error', last); resolve(c); });
    });
    if (code !== 0) throw new NecoError('No se pudo clonar el repositorio. Comprueba la dirección y que tienes acceso.');
  } else fs.mkdirSync(root, { recursive: true });
  if (template) {
    step(`Generando la aplicación ${template.name}…`);
    createApp(template, root, vars || {});
  }
  // Si lo clonado es el manifiesto de un proyecto, se monta el proyecto entero.
  if (clone) { const { isManifestDir, recreate } = await import('./recreate.js'); if (isManifestDir(root)) { step('Es el manifiesto de un proyecto: se recrea entero'); const r = await recreate({ dir: root }, { onLog }); if (fresh && !throwaway(root)) saveSettings({ projectsDir: path.dirname(root) }); return r; } }
  // Un repositorio clonado puede traer ya su configuración de Necodemicon.
  if (kindOf(root) !== 'project') {
    step(`Creando ${configName(root)}/…`);
    initProject(root, { name: name || path.basename(root), assistants: list });
    if (description) updateRaw(root, ROOT_WS, (raw) => { raw.description = String(description); });
  }
  const m = loadManifest(root);
  let ownRepo = false;
  if (withGit && !git(root, ['rev-parse', '--is-inside-work-tree']).ok) {
    ownRepo = gitInit(root);
    if (ownRepo) step('Repositorio git creado (branch main)');
    else warn('No se pudo crear el repositorio git: ¿está git instalado?');
  }
  // A partir de aquí el proyecto ya existe: si falla algo opcional se avisa y se sigue, para no dejarlo a medias.
  const attempt = async (fn) => { try { await fn(); } catch (e) { warn(e.message); } };
  for (const t of templates) await attempt(() => { ops.addTemplate(root, ROOT_WS, t); step(`Plantilla ${t.split('/').pop()} añadida`); });
  if (planner || board) {
    if (!isBuilt()) warn('El planner no está compilado: ejecuta `npm run setup` en la carpeta de Necodemicon');
    else {
      await attempt(async () => {
        if (board) { importPlanner(root, board); step('Tablero importado al planner'); } else if (await initPlanner(root, m.name)) step('Planner creado');
      });
      // Los asistentes leen y actualizan los tickets con el MCP de Necodemicon (herramientas planner_*). Si el proyecto
      // lo tiene apagado, con el del planner.
      const mm = loadManifest(root);
      if (hasPlanner(root) && mm.necodemicon_mcp === false && !mm.mcps.some((x) => x.name === 'planner')) await attempt(() => ops.addResource(root, ROOT_WS, 'mcps', 'planner'));
    }
  }
  if (memory) {
    const own = resolvedMemory(root, loadManifest(root))[0];
    if (own) step(`Memoria: la trae una plantilla (${getSystem(own.system).name})`);
    else await attempt(() => { addMemory(root, ROOT_WS, { system: memory }); step('Memoria creada'); });
  }
  if (docs && !hasDocs(root)) await attempt(() => { initDocs(root, m.name); step('Documentación creada en docs/'); });
  if (permissions && permissions !== 'standard') await attempt(() => { ops.setPermissions(root, ROOT_WS, { profile: permissions }); step(`Permisos: perfil ${permissions}`); });
  step('Generando la configuración de los asistentes…');
  await attempt(() => install(root, ROOT_WS, { onLog: (level, msg) => { if (level === 'warn' || level === 'error') warn(msg); }, skipRepos: true }));
  if (saveManifest(root, 'Proyecto creado con Necodemicon')) step('Manifiesto creado: publícalo en un repositorio para recrear el proyecto en otro ordenador');
  if (ownRepo) {
    // El primer commit hace falta para crear ramas y worktrees. En una carpeta que ya tenía ficheros lo decide su dueño.
    if (!used) {
      git(root, ['add', '-A']);
      const r = git(root, ['commit', '-q', '-m', 'Proyecto creado con Necodemicon']);
      if (r.ok) step('Primer commit hecho');
      else warn(/user\.(name|email)|identity/i.test(r.err) ? 'Falta tu nombre y correo en git, así que no hay primer commit. Configúralos con git config --global user.name y user.email.' : `No se pudo hacer el primer commit: ${r.err.split('\n').pop()}`);
    }
    try { installGitHook(root); step('Los commits se revisan para que no lleven secretos'); } catch { /* sin carpeta de hooks */ }
  }
  if (remote && git(root, ['rev-parse', '--is-inside-work-tree']).ok) {
    const r = git(root, ['remote', 'add', 'origin', String(remote).trim()]);
    if (r.ok) step(`Remoto origin: ${remote} (súbelo con git push -u origin main)`);
    else warn(`No se pudo añadir el remoto: ${r.err.split('\n').pop()}`);
  }
  register(root, { name: m.name });
  if (fresh && !throwaway(root)) saveSettings({ projectsDir: path.dirname(root) });
  onLog('success', `Proyecto ${m.name} listo`);
  return { root, id: projectId(root), name: m.name, warnings };
}
