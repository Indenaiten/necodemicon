// Recrear un proyecto entero desde su manifiesto: `neco summon .` en un clon, desde una dirección, y repetirlo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-rec-'));
process.env.NECO_HOME = path.join(base, 'home');
for (const [k, v] of [['GIT_AUTHOR_NAME', 'T'], ['GIT_AUTHOR_EMAIL', 't@t'], ['GIT_COMMITTER_NAME', 'T'], ['GIT_COMMITTER_EMAIL', 't@t']]) process.env[k] = v;
const { initProject, loadManifest, readRaw, updateRaw, isProject } = await import('../src/manifest.js');
const { newApp } = await import('../src/apps.js');
const { addRepo } = await import('../src/repos.js');
const { addMemory } = await import('../src/memory/index.js');
const notebook = await import('../src/notebook.js');
const remotes = await import('../src/remotes.js');
const sync = await import('../src/sync.js');
const { snapshot, originOf, bare } = await import('../src/blueprint.js');
const { recreate, blueprint, missing, isManifestDir } = await import('../src/recreate.js');
const { createProject } = await import('../src/projects.js');

const git = (dir, ...a) => { const r = spawnSync('git', a, { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const remote = (name) => { const d = path.join(base, 'remotos', `${name}.git`); fs.mkdirSync(d, { recursive: true }); git(d, 'init', '-q', '--bare', '-b', 'main'); return d.split(path.sep).join('/'); };
const write = (root, f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
const read = (root, f) => fs.readFileSync(path.join(root, f), 'utf8');

let man, root;
test('el manifiesto apunta de dónde sale cada carpeta, y el informe dice qué se perdería', async () => {
  root = path.join(base, 'uno', 'tienda');
  fs.mkdirSync(root, { recursive: true });
  git(root, 'init', '-q', '-b', 'main');
  initProject(root, { name: 'tienda', assistants: ['opencode'] });
  write(root, 'README.md', '# Tienda\n');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'uno');
  git(root, 'remote', 'add', 'origin', remote('tienda')); git(root, 'push', '-qu', 'origin', 'main');
  const app = newApp(root, 'root', { name: 'web', folder: 'workspace/main/web' }), dir = path.join(root, app.path);
  write(dir, 'index.html', '<h1>web</h1>'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'web');
  git(dir, 'remote', 'add', 'origin', remote('web')); git(dir, 'push', '-qu', 'origin', 'HEAD:main');
  newApp(root, 'root', { name: 'suelta', folder: 'workspace/main/suelta' });
  // Una que se trae de su repositorio.
  const src = path.join(base, 'api-src');
  fs.mkdirSync(src); git(src, 'init', '-q', '-b', 'main'); write(src, 'api.js', '1'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'api');
  const api = remote('api'); git(src, 'push', '-q', api, 'main');
  addRepo(root, 'root', { source: `file:///${api.replace(/^\//, '')}`, name: 'api' });
  notebook.createPage(root, { title: 'Ideas', body: 'hola\n' });
  await remotes.connect(root, 'notebook', { url: remote('notas') });
  addMemory(root, 'root', { system: 'facts' });

  git(root, 'commit', '-qam', 'ignora las carpetas con su git'); git(root, 'push', '-q');
  assert.equal(readRaw(root).remotes.notebook, `${base.split(path.sep).join('/')}/remotos/notas.git`);
  man = remote('manifiesto');
  assert.equal(sync.setup(root, { remote: man }).action, 'publish');
  const raw = readRaw(root);
  assert.match(raw.project.remote, /tienda\.git$/);
  assert.match(raw.repos.find((r) => r.name === 'web').remote, /web\.git$/);
  assert.equal(raw.repos.find((r) => r.name === 'suelta').remote, undefined);
  assert.equal(snapshot(root), false, 'sin cambios no se vuelve a escribir');
  assert.equal(git(path.join(root, 'manifest'), 'status', '--porcelain'), '');

  const b = await blueprint(root), of = (id) => b.items.find((x) => x.id === id);
  assert.match(b.command, /^neco summon .+manifiesto\.git tienda$/);
  assert.equal(of('suelta').state, 'missing');
  assert.equal(of('web').state, 'local', 'el remoto es una carpeta de este ordenador');
  assert.equal(of('notebook').name, 'Notebook');
});

test('neco summon . en un clon del manifiesto monta el proyecto entero, y se puede repetir', async () => {
  const to = path.join(base, 'dos', 'tienda');
  fs.mkdirSync(path.dirname(to), { recursive: true });
  git(path.dirname(to), 'clone', '-q', man, 'tienda');
  assert.ok(isManifestDir(to)); assert.ok(!isProject(to));
  const log = [], r = await recreate({ dir: to }, { onLog: (l, m) => log.push(`${l} ${m}`) });
  assert.equal(r.name, 'tienda');
  assert.ok(isProject(to));
  assert.equal(read(to, 'README.md').trim(), '# Tienda');
  assert.equal(git(to, 'status', '--porcelain'), '', 'la raíz queda limpia');
  assert.match(originOf(path.join(to, 'manifest')), /manifiesto\.git$/);
  assert.equal(git(path.join(to, 'manifest'), 'status', '--porcelain'), '');
  assert.match(read(to, 'notebook/Ideas.md'), /hola/);
  assert.equal(read(to, 'workspace/main/web/index.html'), '<h1>web</h1>');
  assert.ok(fs.existsSync(path.join(to, 'workspace', 'main', 'api', 'api.js')));
  assert.ok(fs.existsSync(path.join(to, 'workspace', 'main', 'AGENTS.md')), 'con la configuración de los asistentes');
  assert.equal(r.warnings.length, 1); assert.match(r.warnings[0], /suelta: no tiene repositorio remoto/);
  const need = await missing(to);
  assert.equal(need.find((x) => x.id === 'suelta').clone, false);
  // Repetirlo solo trae lo que falte.
  fs.rmSync(path.join(to, 'workspace', 'main', 'api'), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  write(to, 'workspace/main/web/index.html', 'cambiado');
  await recreate({ dir: to });
  assert.ok(fs.existsSync(path.join(to, 'workspace', 'main', 'api', 'api.js')));
  assert.equal(read(to, 'workspace/main/web/index.html'), 'cambiado');
});

test('desde una dirección, también al clonar en «Nuevo proyecto»; y lo que no es un manifiesto se dice', async () => {
  const to = path.join(base, 'tres', 'tienda');
  await recreate({ source: man, dir: to });
  assert.equal(loadManifest(to).name, 'tienda');
  await assert.rejects(recreate({ source: man, dir: to }), /ya es un proyecto/);
  const r = await createProject({ dir: path.join(base, 'cuatro'), name: 'otra', clone: man });
  assert.ok(r.recreated); assert.ok(fs.existsSync(path.join(base, 'cuatro', 'notebook', 'Ideas.md')));
  const empty = path.join(base, 'vacia'); fs.mkdirSync(empty);
  await assert.rejects(recreate({ dir: empty }), /está vacía/);
  write(empty, 'x.txt', '1');
  await assert.rejects(recreate({ dir: empty }), /no es el manifiesto/);
  assert.ok(fs.existsSync(path.join(empty, 'x.txt')));
});

test('un manifiesto no puede sacar una app fuera del proyecto, ni una dirección pasar por opción de git', async () => {
  const to = path.join(base, 'malo');
  await recreate({ source: man, dir: to });
  updateRaw(to, 'root', (m) => { m.repos = [{ name: '../../fuera', source: man, mode: 'clone' }, { name: 'opcion', source: 'app', mode: 'local', remote: '--upload-pack=touch /tmp/x' }]; });
  const r = await recreate({ dir: to });
  assert.ok(!fs.existsSync(path.join(base, 'fuera')));
  assert.match(r.warnings.join('\n'), /opcion: Dirección no válida/);
  assert.equal(bare('https://yo:clave@github.com/a/b.git'), 'https://github.com/a/b.git');
  assert.equal(bare('ssh://git@host/a.git'), 'ssh://git@host/a.git');
});

test('dejar de compartir una carpeta la quita del manifiesto', async () => {
  await remotes.disconnect(root, 'notebook');
  assert.equal(readRaw(root).remotes, undefined);
});
