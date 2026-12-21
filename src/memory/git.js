// La memoria tiene su propio repositorio git (dentro de su carpeta, independiente del del proyecto), para
// versionar cada cambio: `neco memory log` lo lista y `neco memory commit` guarda lo que haya cambiado.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const git = (dir, args) => spawnSync('git', ['-c', 'user.name=Necodemicon', '-c', 'user.email=necodemicon@localhost', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });

export const hasRepo = (dir) => fs.existsSync(path.join(dir, '.git'));

/** Crea el repositorio de la memoria si no existe. No falla si no hay git (devuelve false). */
export function initRepo(dir) {
  if (hasRepo(dir)) return true;
  if (git(dir, ['init', '-q']).status !== 0) return false;
  commit(dir, 'Memoria creada');
  return true;
}

/** Guarda en un commit lo que haya cambiado. → true si hubo cambios. */
export function commit(dir, message) {
  if (!hasRepo(dir)) return false;
  git(dir, ['add', '-A']);
  if (git(dir, ['status', '--porcelain']).stdout.trim() === '') return false;
  return git(dir, ['commit', '-q', '-m', message || 'Actualiza la memoria']).status === 0;
}

export function log(dir, limit = 20) {
  if (!hasRepo(dir)) return [];
  const r = git(dir, ['log', `-${limit}`, '--format=%h%x09%ad%x09%s', '--date=short']);
  return r.status === 0 ? r.stdout.split('\n').filter(Boolean).map((l) => { const [hash, date, ...s] = l.split('\t'); return { hash, date, subject: s.join('\t') }; }) : [];
}

export const pendingChanges = (dir) => (hasRepo(dir) ? git(dir, ['status', '--porcelain']).stdout.split('\n').filter(Boolean).length : 0);
