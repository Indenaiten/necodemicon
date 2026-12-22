// Sincronizar notebook, pocket y catálogo con un repositorio: dos «equipos» contra un remoto en disco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { initProject } from '../src/manifest.js';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const R = await import('../src/remotes.js');
const notebook = await import('../src/notebook.js');

const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `neco-${n}-`));
const git = (dir, ...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
function setup() {
  const bare = path.join(tmp('bare'), 'notas.git');
  spawnSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const computer = () => { const root = tmp('eq'); git(root, 'init', '-q'); initProject(root, { name: 'demo', assistants: ['opencode'] }); return root; };
  return { bare, a: computer(), b: computer() };
}
const read = (root, f) => fs.readFileSync(path.join(root, 'notebook', f), 'utf8');
const write = (root, f, t) => fs.writeFileSync(path.join(root, 'notebook', f), t);

test('sincronizar: conectar, clonar en otro equipo y llevar cambios en los dos sentidos', async () => {
  const { bare, a, b } = setup();
  notebook.createPage(a, { title: 'Ideas', body: 'uno\n' });
  assert.equal((await R.getRemote(a, 'notebook')).remote, null);
  await assert.rejects(async () => R.syncFolder(a, 'notebook'), /no está conectado/);
  const s = await R.connect(a, 'notebook', { url: bare });
  assert.deepEqual([s.ahead, s.behind, s.pending, s.auto], [0, 0, 0, true]);

  const c = await R.connect(b, 'notebook', { url: bare });
  assert.equal(c.cloned, true);
  assert.match(read(b, 'Ideas.md'), /uno/);
  assert.match(fs.readFileSync(path.join(b, '.gitignore'), 'utf8'), /^\/notebook\/$/m);

  write(b, 'Nueva.md', 'desde b\n');
  assert.deepEqual((({ pulled, pushed, copies }) => [pulled, pushed, copies])(await R.syncFolder(b, 'notebook')), [0, 1, []]);
  write(a, 'Ideas.md', `${read(a, 'Ideas.md')}dos\n`);
  const r = await R.syncFolder(a, 'notebook');
  assert.equal(r.pulled, 1); assert.deepEqual(r.copies, []);
  assert.match(read(a, 'Nueva.md'), /desde b/);
  await R.syncFolder(b, 'notebook');
  assert.match(read(b, 'Ideas.md'), /dos/);
});

test('sincronizar: si chocan se guardan las dos versiones, y borrar no gana a cambiar', async () => {
  const { bare, a, b } = setup();
  notebook.createPage(a, { title: 'Ideas', body: 'uno\n' });
  notebook.createPage(a, { title: 'Otra', body: 'x\n' });
  await R.connect(a, 'notebook', { url: bare });
  await R.connect(b, 'notebook', { url: bare });
  write(a, 'Ideas.md', 'versión de a\n'); write(b, 'Ideas.md', 'versión de b\n');
  fs.rmSync(path.join(a, 'notebook', 'Otra.md')); write(b, 'Otra.md', 'cambiada en b\n');
  await R.syncFolder(a, 'notebook');
  const r = await R.syncFolder(b, 'notebook');
  assert.equal(r.copies.length, 1);
  assert.match(r.copies[0], /^Ideas \(conflicto \d{4}-\d\d-\d\d en .+\)\.md$/);
  assert.equal(read(b, 'Ideas.md'), 'versión de a\n'); assert.equal(read(b, r.copies[0]), 'versión de b\n');
  assert.equal(read(b, 'Otra.md'), 'cambiada en b\n');
  assert.equal(git(path.join(b, 'notebook'), 'status', '--porcelain').stdout, '', 'no queda nada a medias');
  await R.syncFolder(a, 'notebook');
  assert.equal(read(a, r.copies[0]), 'versión de b\n');
});

test('sincronizar: dos equipos que ya tenían cosas se juntan', async () => {
  const { bare, a, b } = setup();
  notebook.createPage(a, { title: 'De A', body: 'a\n' });
  notebook.createPage(b, { title: 'De B', body: 'b\n' });
  await R.connect(a, 'notebook', { url: bare });
  await R.connect(b, 'notebook', { url: bare });
  assert.ok(fs.existsSync(path.join(b, 'notebook', 'De A.md')) && fs.existsSync(path.join(b, 'notebook', 'De B.md')));
});

test('sincronizar: errores que se entienden, y nada cambia si no se puede conectar', async () => {
  const { a, bare } = setup();
  notebook.createPage(a, { title: 'Ideas', body: 'uno\n' });
  await assert.rejects(() => R.connect(a, 'notebook', { url: 'hola' }), /dirección del repositorio/);
  await assert.rejects(() => R.connect(a, 'notebook', { url: 'https://yo:clave@example.com/x.git' }), /No pongas la contraseña/);
  await assert.rejects(() => R.connect(a, 'notebook', { url: path.join(tmp('nada'), 'no-existe.git') }), /no existe/);
  await assert.rejects(() => R.connect(a, 'notebook', { url: '--upload-pack=calc' }), /dirección/);
  await assert.rejects(async () => R.connect(a, 'workspace', { url: bare }), /no se puede sincronizar/);
  assert.equal((await R.getRemote(a, 'notebook')).remote, null);
  await R.connect(a, 'notebook', { url: bare });
  assert.equal((await R.setAuto(a, 'notebook', false)).auto, false);
  assert.equal((await R.disconnect(a, 'notebook')).remote, null);
  assert.match(read(a, 'Ideas.md'), /uno/);
});
