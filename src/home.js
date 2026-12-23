// Carpeta de Necodemicon en este ordenador (~/.necodemicon; NECO_HOME la cambia): lo que es de la persona y no
// de un proyecto (lista de proyectos, preferencias, secretos, marketplaces clonados, VS Code…).
// No se usa la carpeta donde se instala el paquete porque `neco update` la sustituye entera.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_LANG, LANGS } from './i18n.js';

export const necoHome = () => process.env.NECO_HOME || path.join(os.homedir(), '.necodemicon');
export const homePath = (...parts) => path.join(necoHome(), ...parts);

export function readHomeJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(homePath(file), 'utf8')) ?? fallback; } catch { return fallback; }
}

/** Escribe con renombrado: dos dashboards abiertos a la vez no dejan el fichero a medias. */
export function writeHomeJson(file, data) {
  const tmp = homePath(`${file}.${process.pid}.tmp`);
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, homePath(file));
}

/** Preferencias del dashboard (settings.json). El planner guarda ahí también `appearance`: se respeta. */
const DEFAULTS = { lang: DEFAULT_LANG, theme: 'dark', skin: 'arcano', autoApply: true, launchMode: 'integrated', projectsDir: '', githubPhotos: false, drawioUrl: 'https://embed.diagrams.net' };
const VALID = {
  lang: (v) => Object.hasOwn(LANGS, v),
  theme: (v) => ['dark', 'light', 'auto'].includes(v),
  skin: (v) => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v),
  // draw.io de diagrams.net o uno propio en este ordenador (docker run -p 8080:8080 jgraph/drawio): la cabecera CSP solo deja esos.
  drawioUrl: (v) => typeof v === 'string' && /^(https:\/\/embed\.diagrams\.net|http:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?)\/?$/.test(v),
  autoApply: (v) => typeof v === 'boolean',
  // Pide a GitHub la foto pública del equipo: solo si la persona lo activa.
  githubPhotos: (v) => typeof v === 'boolean',
  launchMode: (v) => ['integrated', 'external'].includes(v),
  projectsDir: (v) => typeof v === 'string',
};

export function settings() {
  const raw = readHomeJson('settings.json', {});
  return Object.fromEntries(Object.entries(DEFAULTS).map(([k, def]) => [k, VALID[k](raw[k]) ? raw[k] : def]));
}

export function saveSettings(patch = {}) {
  const raw = readHomeJson('settings.json', {});
  for (const [k, v] of Object.entries(patch)) if (VALID[k]?.(v)) raw[k] = v;
  writeHomeJson('settings.json', raw);
  return settings();
}
