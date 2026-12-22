// El aspecto de cada workspace: un icono con su color o una imagen. Todos tienen uno desde el principio (sale de su
// nombre); lo que se elija va en workspaces.yaml del manifiesto y la imagen en workspaces/<nombre>/image.<ext>.
import fs from 'node:fs';
import { ROOT_WS, configDir, listWorkspaces, readRaw, updateRaw, wsLabel } from './manifest.js';
import { dropImage, findImage, saveImage } from './profile.js';
import { NecoError, readYaml, writeYaml } from './util.js';

const COLORS = ['#7c3aed', '#16a34a', '#db2777', '#0284c7', '#d97706', '#0d9488', '#dc2626', '#4f46e5', '#65a30d', '#c026d3'];
const DEFAULTS = ['cube', 'layers', 'bolt', 'globe', 'puzzle', 'diagram', 'flask', 'cloud', 'grid', 'star'];
const file = (root) => configDir(root, 'workspaces.yaml');
const dir = (root, ws) => configDir(root, 'workspaces', wsLabel(ws));
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const defaultLook = (ws) => (ws === ROOT_WS ? { icon: 'home', color: COLORS[0] } : { icon: DEFAULTS[hash(ws) % DEFAULTS.length], color: COLORS[1 + (hash(ws) >>> 5) % (COLORS.length - 1)] });
export const workspaceImage = (root, ws) => (listWorkspaces(root).includes(ws) ? findImage(dir(root, ws), 'image') : null);

/** { <workspace>: { icon, color, image: versión|null, description, custom } } */
export function workspaceLooks(root) {
  const saved = readYaml(file(root), {}) || {};
  return Object.fromEntries(listWorkspaces(root).map((ws) => {
    const own = saved[wsLabel(ws)] || {}, img = findImage(dir(root, ws), 'image');
    let description = '';
    try { description = readRaw(root, ws).description || ''; } catch { /* manifiesto roto: se avisa en otro sitio */ }
    return [ws, { ...defaultLook(ws), ...(own.icon ? { icon: own.icon } : {}), ...(own.color ? { color: own.color } : {}), image: img ? Math.round(fs.statSync(img).mtimeMs) : null, description, custom: !!(own.icon || own.color || img) }];
  }));
}

/** Cambia lo que llegue: { icon, color, image: data URL | null, description }. Con `reset`, vuelve al de por defecto. */
export function saveWorkspaceLook(root, ws, b = {}) {
  if (!listWorkspaces(root).includes(ws)) throw new NecoError(`No existe el workspace "${ws}"`);
  if (b.icon && !/^[a-zA-Z]{2,24}$/.test(b.icon)) throw new NecoError('Icono inválido');
  if (b.color && !/^#[0-9a-f]{6}$/i.test(b.color)) throw new NecoError('Color inválido');
  const all = readYaml(file(root), {}) || {}, key = wsLabel(ws), next = b.reset ? {} : { ...all[key], ...(b.icon ? { icon: b.icon } : {}), ...(b.color ? { color: b.color } : {}) };
  if (b.reset || b.image === null) dropImage(dir(root, ws), 'image');
  else if (b.image) saveImage(dir(root, ws), 'image', b.image);
  if (Object.keys(next).length) all[key] = next; else delete all[key];
  if (b.icon || b.color || b.reset) writeYaml(file(root), all);
  if (b.description !== undefined && ws !== ROOT_WS) updateRaw(root, ws, (m) => { m.description = String(b.description).replace(/\s+/g, ' ').trim().slice(0, 300); });
  return workspaceLooks(root)[ws];
}
/** Al quitar un workspace, su icono también. */
export function forgetWorkspaceLook(root, ws) {
  const all = readYaml(file(root), {}) || {};
  if (all[wsLabel(ws)]) { delete all[wsLabel(ws)]; writeYaml(file(root), all); }
}
