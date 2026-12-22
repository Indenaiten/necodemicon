// La página Git: todos los repositorios del proyecto (apps, planner, notebook…) con sus branches, y mover branches sin checkout.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-git-home-'));
const { initProject } = await import('../src/manifest.js');
const { act, overview, repoPath } = await import('../src/gitops.js');
const { newPage, ensureNotebook } = await import('../src/notebook.js').then((m) => ({ ...m, newPage: m.createPage }));
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `neco-git-${n}-`));
const g = (cwd, ...a) => { const r = spawnSync('git', ['-c', 'user.name=Ana', '-c', 'user.email=ana@x.io', ...a], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };

test('todos los repositorios con sus branches: estado, merge hecho, solo en el remoto', async () => {
  const root = tmp('p');
  initProject(root, { name: 'Tienda' });
  const nb = ensureNotebook(root);
  const dir = typeof nb === 'string' ? nb : path.join(root, 'notebook');
  g(dir, 'commit', '--allow-empty', '-m', 'uno');
  const bare = tmp('bare'); g(bare, 'init', '--bare', '-b', 'main');
  g(dir, 'branch', '-M', 'main'); g(dir, 'remote', 'add', 'origin', bare); g(dir, 'push', '-u', 'origin', 'main');
  g(dir, 'branch', 'hecha'); g(dir, 'switch', '-c', 'ideas'); g(dir, 'commit', '--allow-empty', '-m', 'idea'); g(dir, 'switch', 'main');
  const nbk = async () => (await overview(root, 'root')).find((r) => r.id === '~notebook');
  assert.equal((await nbk()).branch, 'main');
  const b = async (n) => (await nbk()).branches.find((x) => x.name === n);
  assert.equal((await b('hecha')).merged, true);
  assert.equal((await b('ideas')).merged, false);
  assert.equal((await b('main')).current, true);
  // Push de una branch sin cambiar a ella; otra persona la hace avanzar; pull sin cambiar a ella.
  act(repoPath(root, 'root', '~notebook'), 'branch-push', { name: 'ideas' });
  assert.equal((await b('ideas')).upstream, 'origin/ideas');
  const other = tmp('otra'); g(other, 'clone', '-b', 'ideas', bare, '.'); g(other, 'commit', '--allow-empty', '-m', 'otra idea'); g(other, 'branch', 'nueva'); g(other, 'push', 'origin', 'ideas', 'nueva');
  act(dir, 'fetch');
  assert.match((await b('ideas')).track, /behind 1/);
  assert.equal((await b('origin/nueva')).remote, true);
  act(dir, 'branch-pull', { name: 'ideas' });
  assert.equal((await b('ideas')).subject, 'otra idea');
  assert.equal((await b('ideas')).track, '');
  assert.equal((await nbk()).branch, 'main');
  assert.throws(() => repoPath(root, 'root', '~nada'), /No hay repositorio/);
});
