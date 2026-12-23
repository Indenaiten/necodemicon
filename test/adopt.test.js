import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const { adopt, findApps } = await import('../src/adopt.js');
const { loadManifest } = await import('../src/manifest.js');
const BIN = path.resolve('bin/neco.js');
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }).trim();
const tmp = (n) => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'neco-adopt-')), n); fs.mkdirSync(d); return fs.realpathSync.native(d); };
const put = (root, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); } };
const repo = (dir, files = { 'package.json': '{"name":"x"}' }) => { fs.mkdirSync(dir, { recursive: true }); put(dir, files); git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'uno'); return dir; };
const names = (r) => r.apps.map((a) => a.name).sort();
const opts = { project: { planner: false, memory: '' } };

test('una carpeta con varios proyectos: cada uno es una app del workspace, con su git', async () => {
  const root = tmp('cosas');
  repo(path.join(root, 'api')); repo(path.join(root, 'grupo', 'web')); put(root, { 'sin-git/go.mod': 'module x', 'notas/a.txt': 'hola', 'node_modules/x/package.json': '{}' });
  git(path.join(root, 'api'), 'remote', 'add', 'origin', 'https://example.com/org/api.git');
  git(path.join(root, 'api'), 'worktree', 'add', '-q', path.join(path.dirname(root), 'api-otra'));
  const f = findApps(root);
  assert.equal(f.kind, 'many'); assert.deepEqual(names(f), ['api', 'sin-git', 'web']);
  assert.equal(f.apps.find((a) => a.name === 'api').remote, 'https://example.com/org/api.git');
  const r = await adopt(root, opts);
  assert.deepEqual(loadManifest(root).repos.map((x) => [x.name, x.source, x.mode]).sort(), [['api', 'workspace/api', 'local'], ['sin-git', 'workspace/sin-git', 'local'], ['web', 'workspace/web', 'local']]);
  assert.equal(git(path.join(root, 'workspace', 'api'), 'log', '--format=%s'), 'uno');
  assert.equal(git(path.join(path.dirname(root), 'api-otra'), 'status', '--porcelain'), '', 'el worktree sigue valiendo');
  assert.ok(fs.existsSync(path.join(root, 'workspace', 'sin-git', '.git')));
  assert.ok(fs.existsSync(path.join(root, 'notas', 'a.txt'))); assert.ok(!fs.existsSync(path.join(root, 'grupo')), 'la carpeta que solo las agrupaba sobra');
  assert.equal(r.apps.length, 3);
  // Otra vez, ya dentro: solo lo que falte.
  await assert.rejects(adopt(root), /ya están en el workspace/);
  repo(path.join(root, 'workspace', 'clonada')); repo(path.join(root, 'suelta')); put(root, { 'copiada/package.json': '{}', 'subida/package.json': '{}' }); git(root, 'add', 'subida');
  const g = findApps(root); assert.equal(g.kind, 'project'); assert.deepEqual(names(g), ['clonada', 'copiada', 'suelta'], 'lo que ya lleva el git del proyecto no se saca de él');
  await adopt(root, { only: ['suelta'] });
  assert.ok(fs.existsSync(path.join(root, 'workspace', 'suelta', 'package.json'))); assert.deepEqual(names(findApps(root)), ['clonada', 'copiada']);
});

test('la carpeta de un proyecto: ese es la app, con todo lo que tenía; un monorepo no se parte', async () => {
  const root = tmp('Mi Tienda');
  repo(root, { 'package.json': '{}', 'packages/a/package.json': '{}', '.env': 'A=1', 'workspace/x.txt': 'suyo' }); put(root, { 'sin-subir.txt': 'x' });
  const f = findApps(root); assert.equal(f.kind, 'one'); assert.deepEqual(names(f), ['mi-tienda']);
  await assert.rejects(adopt(root, { keep: true }), /hay que moverla/);
  await adopt(root, opts);
  const app = path.join(root, 'workspace', 'mi-tienda');
  for (const x of ['.env', 'packages/a/package.json', 'workspace/x.txt']) assert.ok(fs.existsSync(path.join(app, x)), x);
  assert.equal(git(app, 'status', '--porcelain'), '?? sin-subir.txt'); assert.equal(git(app, 'log', '--format=%s'), 'uno');
  assert.ok(!fs.existsSync(path.join(root, 'package.json'))); assert.ok(!fs.readdirSync(root).some((n) => n.startsWith('.neco-')));
});

test('--keep no mueve nada; un submódulo se queda; lo que está mal se dice antes de tocar', async () => {
  const root = tmp('fijas'); repo(path.join(root, 'api')); put(root, { 'sub/.git': 'gitdir: ../.git/modules/sub' });
  assert.match(findApps(root).skipped.join(), /sub es un submódulo/);
  await assert.rejects(adopt(root, { project: { assistants: ['nadie'] } }), /desconocidos/); assert.ok(fs.existsSync(path.join(root, 'api')));
  await assert.rejects(adopt(root, { only: ['otra'] }), /No encuentro otra/);
  await adopt(root, { ...opts, keep: true });
  assert.ok(fs.existsSync(path.join(root, 'api', '.git'))); assert.equal(loadManifest(root).repos[0].source, 'api');
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\/api\/$/m);
  assert.equal(findApps(tmp('vacia')).kind, 'none');
});

test('si algo no se puede mover, todo vuelve a su sitio', async () => {
  const root = tmp('rota'); repo(path.join(root, 'api')); repo(path.join(root, 'web'));
  const real = fs.renameSync; let n = 0;
  fs.renameSync = (a, b) => { if (++n === 2) throw Object.assign(new Error('ocupada'), { code: 'EBUSY', path: a }); return real(a, b); };
  try { await assert.rejects(adopt(root, opts), /No se ha cambiado nada/); } finally { fs.renameSync = real; }
  assert.ok(fs.existsSync(path.join(root, 'api', 'package.json')) && fs.existsSync(path.join(root, 'web', 'package.json')) && !fs.existsSync(path.join(root, 'necodemicon')));
});

test('neco adopt: enseña el plan y sin --yes no toca nada', () => {
  const root = tmp('cli'); repo(path.join(root, 'api'));
  const run = (...a) => execFileSync(process.execPath, [BIN, 'adopt', ...a], { cwd: root, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  assert.match(run(), /api\s+api → workspace\/api[\s\S]*--yes/); assert.ok(fs.existsSync(path.join(root, 'api')));
  assert.match(run('--dry-run'), /workspace\/api/); assert.ok(fs.existsSync(path.join(root, 'api')));
  assert.match(run('--yes', '--no-planner'), /listo, con su app/); assert.ok(fs.existsSync(path.join(root, 'workspace', 'api', 'package.json')));
});
