import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { initProject, readRaw, updateRaw, DEFAULT_RULES } from '../src/manifest.js';
import * as ops from '../src/ops.js';
import * as sync from '../src/sync.js';

function env() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-sync-'));
  const remote = path.join(base, 'remote.git');
  spawnSync('git', ['init', '-q', '--bare', remote]);
  const mk = (n) => { const d = path.join(base, n); fs.mkdirSync(d); initProject(d, { name: n, assistants: ['claude'] }); return d; };
  return { remote, a: mk('a'), b: mk('b') };
}
const setDesc = (root, d) => updateRaw(root, 'root', (m) => { m.description = d; });

test('primera vez: publish si no existe la rama, pull si existe', () => {
  const { remote, a, b } = env();
  ops.addResource(a, 'root', 'rule', 'security-basics');
  assert.equal(sync.setup(a, { remote }).action, 'publish');
  assert.equal(sync.status(a).status, 'in-sync');
  const r = sync.setup(b, { remote, mode: 'pull-request' });
  assert.equal(r.action, 'pull');
  assert.equal(readRaw(b).name, 'a', 'B recibe la configuración del equipo');
  assert.equal(sync.status(b).status, 'in-sync', 'sin cambios fantasma tras el pull');
  assert.equal(sync.syncConfig(b).mode, 'push', 'el modo del equipo prevalece');
  assert.ok(fs.existsSync(path.join(b, r.backup, 'manifest.yaml')), 'se guarda copia de la config local');
});

test('behind -> fast-forward; ahead -> publish', () => {
  const { remote, a, b } = env();
  sync.setup(a, { remote });
  sync.setup(b, { remote });
  ops.addResource(a, 'root', 'rule', 'language-es');
  assert.equal(sync.status(a).status, 'local-changes');
  assert.equal(sync.publish(a, { message: 'idioma' }).published, true);
  const st = sync.status(b, { doFetch: true });
  assert.equal(st.status, 'behind');
  assert.equal(st.behind, 1);
  assert.equal(sync.pull(b).updated, true);
  assert.deepEqual(readRaw(b).rules, [...DEFAULT_RULES, 'language-es']);
  assert.equal(sync.status(b).status, 'in-sync');
});

test('push rechaza publicar si el remoto va por delante', () => {
  const { remote, a, b } = env();
  sync.setup(a, { remote }); sync.setup(b, { remote });
  setDesc(a, 'A'); sync.publish(a);
  setDesc(b, 'B');
  assert.throws(() => sync.publish(b), /commits nuevos/);
});

test('divergencia: resolve con conflicto manual, continue y publish', () => {
  const { remote, a, b } = env();
  sync.setup(a, { remote }); sync.setup(b, { remote });
  setDesc(a, 'Desde A'); sync.publish(a);
  setDesc(b, 'Desde B');
  const r = sync.resolve(b);
  assert.deepEqual(r.conflicts, ['manifest.yaml']);
  assert.equal(sync.status(b).status, 'conflict');
  assert.equal(sync.syncConfig(b).branch, 'necodemicon', 'opera aunque el manifiesto no sea YAML válido');
  assert.throws(() => sync.resolve(b, { op: 'continue' }), /marcas de conflicto/);
  const f = path.join(b, '.necodemicon', 'manifest.yaml');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/<<<<<<< .*\n[\s\S]*?=======\n/, '').replace(/>>>>>>> .*\n/, ''));
  sync.resolve(b, { op: 'continue' });
  assert.equal(readRaw(b).description, 'Desde A');
  assert.equal(sync.status(b).status, 'ahead');
  sync.publish(b);
  assert.equal(sync.status(b, { doFetch: true }).status, 'in-sync');
});

test('resolve con estrategia theirs no deja conflictos', () => {
  const { remote, a, b } = env();
  sync.setup(a, { remote }); sync.setup(b, { remote });
  setDesc(a, 'remota'); sync.publish(a);
  setDesc(b, 'local');
  const r = sync.resolve(b, { strategy: 'theirs' });
  assert.equal(r.merged, true);
  assert.equal(readRaw(b).description, 'remota');
});

test('modo pull-request publica en una rama aparte', () => {
  const { remote, a } = env();
  sync.setup(a, { remote, mode: 'pull-request' });
  setDesc(a, 'cambio');
  const r = sync.publish(a);
  assert.equal(r.mode, 'pull-request');
  assert.match(r.branch, /^necodemicon-update\//);
  const heads = spawnSync('git', ['ls-remote', '--heads', remote], { encoding: 'utf8' }).stdout;
  assert.ok(heads.includes(r.branch));
});

test('update saved branches guarda la rama actual de cada repo', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-br-'));
  const src = path.join(base, 'src');
  fs.mkdirSync(src);
  const g = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' });
  g(src, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(src, 'x'), '1'); g(src, 'add', '.'); g(src, '-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', 'i');
  const root = path.join(base, 'p'); fs.mkdirSync(root);
  initProject(root, { name: 'p', assistants: ['claude'] });
  updateRaw(root, 'root', (m) => { m.repos = [{ name: 'app', source: src, ref: 'main', mode: 'clone' }]; });
  const rt = path.join(root, 'runtimes', 'root', 'repos', 'app');
  g(base, 'clone', '-q', '--branch', 'main', src, rt);
  g(rt, 'checkout', '-q', '-b', 'feature/x');
  const bb = sync.branchBackup(root);
  assert.deepEqual(bb.map((b) => [b.saved, b.current, b.differs]), [['main', 'feature/x', true]]);
  assert.equal(sync.updateSavedBranches(root).length, 1);
  assert.equal(readRaw(root).repos[0].ref, 'feature/x');
});
