// De qué repositorio sale cada parte del proyecto. El manifiesto lo apunta solo (al guardar o publicar), y con eso
// `neco summon .` lo vuelve a montar entero en otro ordenador (recreate.js).
import fs from 'node:fs';
import path from 'node:path';
import { exists, readText } from './util.js';
import { CONFIG, ROOT_WS, configName, listWorkspaces, loadManifest, plannerDir, readRaw, updateRaw } from './manifest.js';
import { resolvedMemory, store as memoryStore } from './memory/index.js';

/** Las carpetas del equipo que tienen su propio git. */
export const FOLDERS = { planner: 'Planner', notebook: 'Notebook', pocket: 'Pocket', catalog: 'Catálogo', memory: 'Memoria' };

export function folderDir(root, id) {
  if (id === 'planner') return plannerDir(root);
  if (id !== 'memory') return path.join(root, id);
  const cfg = resolvedMemory(root, loadManifest(root))[0];
  return cfg ? memoryStore(root, cfg).dir || null : null;
}

/** La dirección de `origin`, leída de .git/config (sin lanzar git) y sin usuario ni contraseña. */
export function originOf(dir) {
  let at = path.join(dir, '.git');
  try {
    if (fs.statSync(at).isFile()) { at = path.resolve(dir, readText(at).replace(/^gitdir:\s*/, '').trim()); if (!exists(path.join(at, 'config'))) at = path.resolve(at, '..', '..'); } // submódulo o worktree
  } catch { return null; }
  const block = /\[remote "origin"\]([^[]*)/.exec(readText(path.join(at, 'config'), '') || '')?.[1], url = /^\s*url\s*=\s*(.+?)\s*$/m.exec(block || '')?.[1];
  return url ? bare(url.replace(/^"|"$/g, '').replace(/\\\\/g, '\\')) : null;
}
/** Una dirección sin usuario ni contraseña. */
export const bare = (url) => String(url).replace(/^(https?:\/\/)[^@/]+@/, '$1');

/** Los remotos que hay ahora mismo en este ordenador: { project, folders, apps: { ws: { nombre: url } } }. */
export function origins(root) {
  const folders = {}, apps = {};
  for (const id of Object.keys(FOLDERS)) { try { const dir = folderDir(root, id), url = dir && originOf(dir); if (url) folders[id] = url; } catch { /* sin memoria */ } }
  for (const ws of listWorkspaces(root)) {
    let raw;
    try { raw = readRaw(root, ws); } catch { continue; }
    for (const r of raw.repos || []) if (r?.mode === 'local') { const url = originOf(path.resolve(root, String(r.source))); if (url) (apps[ws] ||= {})[r.name] = url; }
  }
  return { project: exists(path.join(root, '.git')) ? originOf(root) : null, folders, apps };
}

/**
 * Apunta en el manifiesto los remotos que aún no tenga (o que hayan cambiado). Nunca borra ninguno: que aquí una carpeta
 * no esté conectada no quiere decir que el equipo haya dejado de compartirla. → true si ha cambiado algo.
 */
export function snapshot(root) {
  if (configName(root) !== CONFIG) return false;
  let raw, now;
  try { raw = readRaw(root); now = origins(root); } catch { return false; }
  let changed = false;
  if (now.project && raw.project?.remote !== now.project) { updateRaw(root, ROOT_WS, (m) => { m.project = { ...m.project, remote: now.project }; }); changed = true; }
  const fresh = Object.entries(now.folders).filter(([id, url]) => raw.remotes?.[id] !== url);
  if (fresh.length) { updateRaw(root, ROOT_WS, (m) => { m.remotes = { ...m.remotes, ...Object.fromEntries(fresh) }; }); changed = true; }
  for (const [ws, urls] of Object.entries(now.apps)) {
    if (readRaw(root, ws).repos.every((r) => !urls[r.name] || r.remote === urls[r.name])) continue;
    updateRaw(root, ws, (m) => { for (const r of m.repos) if (r.mode === 'local' && urls[r.name]) r.remote = urls[r.name]; });
    changed = true;
  }
  return changed;
}

/** La carpeta ha dejado de compartirse a propósito. */
export function forgetRemote(root, id) {
  if (configName(root) !== CONFIG || !readRaw(root).remotes?.[id]) return;
  updateRaw(root, ROOT_WS, (m) => { delete m.remotes[id]; if (!Object.keys(m.remotes).length) delete m.remotes; });
}
