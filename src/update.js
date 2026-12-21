// Auto-actualización: compara la instalación con la rama `release` de GitHub (build.json, que escribe el
// workflow release.yml al publicar desde main: versión, commit y fecha) y la reinstala con el gestor que la instaló.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PKG_ROOT } from './resources.js';
import { VERSION } from './version.js';

const REPO = 'Indenaiten/necodemicon';
const RAW = `https://raw.githubusercontent.com/${REPO}/release/build.json`;

export const installedBuild = () => {
  try { return JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'build.json'), 'utf8')); } catch { return null; }
};

export const isSourceCheckout = () => fs.existsSync(path.join(PKG_ROOT, '.git'));

export const latestBuild = async () => {
  const res = await fetch(`${RAW}?t=${Date.now()}`, { headers: process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`No se pudo consultar la rama release (HTTP ${res.status})`);
  return res.json();
};

/** pnpm si la instalación vive bajo una carpeta de pnpm; npm en otro caso. */
export const detectManager = () => (/pnpm/i.test(PKG_ROOT) ? 'pnpm' : 'npm');

export const installCommand = (pm = detectManager()) => (pm === 'pnpm'
  ? ['pnpm', ['add', '-g', `github:${REPO}#release`]]
  : ['npm', ['install', '-g', `github:${REPO}#release`]]);

/** → { state: 'source'|'unknown'|'current'|'outdated', installed, latest } */
export const checkUpdate = async () => {
  if (isSourceCheckout()) return { state: 'source', version: VERSION };
  const installed = installedBuild();
  const latest = await latestBuild();
  if (!installed?.sha) return { state: 'unknown', version: VERSION, latest };
  return { state: installed.sha === latest.sha ? 'current' : 'outdated', version: VERSION, installed, latest };
};

export const runInstall = () => {
  const [bin, args] = installCommand();
  return spawnSync(bin, args, { stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;
};
