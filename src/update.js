// Auto-actualización: compara la instalación con la rama `release` de GitHub (build.json, que escribe el
// workflow release.yml al publicar desde main: versión, commit y fecha) y la reinstala con el gestor que la instaló.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PKG_ROOT } from './resources.js';
import { VERSION } from './version.js';

const REPO = 'Indenaiten/necodemicon';
const raw = (ref) => `https://raw.githubusercontent.com/${REPO}/${ref}/build.json`;

export const installedBuild = () => {
  try { return JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'build.json'), 'utf8')); } catch { return null; }
};

export const isSourceCheckout = () => fs.existsSync(path.join(PKG_ROOT, '.git'));

// raw.githubusercontent tarda hasta 5 minutos en servir lo nuevo de una rama: se pregunta antes a la API por su
// commit (una petición ligera, sin caché) y se lee build.json de ese commit, que nunca cambia. Si la API no
// responde (límite de peticiones, red), se lee la rama.
const releaseSha = async (headers) => {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/commits/release`, { headers: { ...headers, Accept: 'application/vnd.github.sha' }, signal: AbortSignal.timeout(6000) });
    const sha = r.ok ? (await r.text()).trim() : '';
    return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
  } catch { return null; }
};

export const latestBuild = async () => {
  const headers = process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {};
  const sha = await releaseSha(headers);
  const res = await fetch(sha ? raw(sha) : `${raw('release')}?t=${Date.now()}`, { headers, signal: AbortSignal.timeout(10000) });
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
