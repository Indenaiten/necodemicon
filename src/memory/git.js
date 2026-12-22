// La memoria (y Pocket) tiene su propio repositorio git (dentro de su carpeta, independiente del del proyecto), para
// versionar cada cambio: `neco memory log` lo lista y `neco memory commit` guarda lo que haya cambiado.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gitInit, readText, writeText } from '../util.js';

// Los commits los firma quien trabaja en este ordenador; si git no sabe quién es, Necodemicon.
const ids = new Map();
function identity(dir) {
  if (!ids.has(dir)) ids.set(dir, spawnSync('git', ['config', 'user.email'], { cwd: dir, encoding: 'utf8' }).stdout?.trim() ? [] : ['-c', 'user.name=Necodemicon', '-c', 'user.email=necodemicon@localhost']);
  return ids.get(dir);
}
const git = (dir, args) => spawnSync('git', [...(args[0] === 'commit' ? identity(dir) : []), '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });

export const hasRepo = (dir) => fs.existsSync(path.join(dir, '.git'));

/** Crea el repositorio de la memoria si no existe. No falla si no hay git (devuelve false). */
export function initRepo(dir, message = 'Memoria creada') {
  if (hasRepo(dir)) return true;
  if (!gitInit(dir)) return false;
  commit(dir, message);
  return true;
}

/** Una carpeta de la raíz con su propio git: lo crea si falta y la deja fuera del git del proyecto. */
export function ownRepo(root, name, message) {
  const ok = initRepo(path.join(root, name), message);
  if (ok && hasRepo(root)) {
    const gi = path.join(root, '.gitignore'), cur = readText(gi, '') || '', line = `/${name}/`;
    if (!cur.split(/\r?\n/).includes(line)) writeText(gi, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}${line}\n`);
  }
  return ok;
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

const HASH = /^[0-9a-f]{4,40}$/;
/** Qué cambió en una versión o, sin `hash`, lo que aún no se ha guardado. */
export function changes(dir, hash) {
  if (!hasRepo(dir)) return '';
  if (hash) return HASH.test(hash) ? git(dir, ['show', '--no-color', '--format=', '--patch', hash]).stdout : '';
  git(dir, ['add', '--all', '--intent-to-add']);
  return git(dir, ['diff', '--no-color', 'HEAD']).stdout;
}
/** Deja los ficheros como en `hash`, en una versión nueva: lo escrito después sigue en el historial. */
export function restore(dir, hash) {
  if (!hasRepo(dir) || !HASH.test(hash) || git(dir, ['cat-file', '-e', `${hash}^{commit}`]).status !== 0) return false;
  commit(dir, 'Antes de volver a una versión anterior');
  if (git(dir, ['read-tree', '-u', '--reset', hash]).status !== 0) return false;
  commit(dir, `Vuelve a la versión ${hash.slice(0, 7)}`);
  return true;
}

export const pendingChanges = (dir) => (hasRepo(dir) ? git(dir, ['status', '--porcelain']).stdout.split('\n').filter(Boolean).length : 0);
