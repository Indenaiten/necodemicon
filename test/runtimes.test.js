// Tecnologías: qué versión pide cada carpeta y cómo se fija. mise no hace falta para nada de esto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-rt-'));
process.env.NECO_HOME = path.join(base, 'home'); process.env.MISE_DATA_DIR = path.join(base, 'mise');
const R = await import('../src/runtimes.js');
const { initProject, readRaw } = await import('../src/manifest.js');
const { necoEnv } = await import('../src/util.js');
test.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 }));
const put = (f, t) => { const p = path.join(base, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };

test('lee la versión de los ficheros que ya tiene cada app', () => {
  put('a/.nvmrc', 'v20.11.0\n'); put('a/pom.xml', '<project><properties><java.version>21</java.version></properties></project>');
  put('b/.tool-versions', '# x\nnodejs 22.1.0\npython 3.12.1 3.11\n'); put('b/.sdkmanrc', '# sdk\njava=21.0.5-tem\n'); put('b/package.json', '{"engines":{"node":">=18"},"packageManager":"pnpm@9.1.0"}');
  put('c/mise.toml', '[env]\nnode="no"\n[tools]\nnode = "24"\njava = { version = "corretto-17" }\ngo = ["1.23", "1.22"]\n[tasks]\npython="no"\n');
  const w = (d) => Object.fromEntries(R.wantedIn(path.join(base, d)).map((x) => [x.id, `${x.version}${x.range ? '~' : ''}`]));
  assert.deepEqual(w('a'), { node: '20.11.0', java: '21~' });
  assert.deepEqual(w('b'), { node: '22.1.0', python: '3.12.1', java: 'temurin-21.0.5', pnpm: '9.1.0~' });
  assert.deepEqual(w('c'), { node: '24', java: 'corretto-17', go: '1.23' });
  put('d/.nvmrc', '$(rm -rf x)\n'); assert.deepEqual(w('d'), {}, 'solo versiones');
});

test('sabe si una versión cumple lo que se pide', () => {
  for (const [id, want, have, ok] of [['node', '22', '22.11.0', true], ['node', '2', '22.11.0', false], ['node', 'lts', '23.1.0', false], ['java', '21', 'temurin-21.0.5+11.0.LTS', true], ['java', 'temurin-21', 'corretto-21.0.5', false], ['java', '8', '1.8.0', true], ['python', '3.1', '3.12.8', false]]) assert.equal(R.satisfies(id, want, have), ok, `${id} ${want} ${have}`);
});

test('escribe [tools] sin tocar lo demás', () => {
  const t = R.writeTool('# mío\n[env]\nA = "1"\n\n[tools]\n"nodejs" = "18"\npython = "3.12"\n\n[tasks.x]\nrun = "y"\n', 'node', '22');
  assert.equal(t, '# mío\n[env]\nA = "1"\n\n[tools]\nnode = "22"\npython = "3.12"\n\n[tasks.x]\nrun = "y"\n');
  assert.equal(R.writeTool(R.writeTool('', 'go', '1.25'), 'go', null), '');
  assert.equal(R.writeTool('[tools]\r\ngo = "1"\r\n', 'node', '22'), '[tools]\r\nnode = "22"\r\ngo = "1"\r\n');
});

test('la versión del proyecto va al manifiesto y a la raíz; la de una app, a su carpeta', () => {
  const root = path.join(base, 'p'); fs.mkdirSync(root);
  initProject(root, { name: 'p', assistants: ['claude'] });
  R.setProjectRuntime(root, '', 'node', '22');
  assert.deepEqual(readRaw(root, 'root').runtimes, { node: '22' });
  assert.deepEqual(R.readTools(fs.readFileSync(path.join(root, 'mise.toml'), 'utf8')), { node: '22' });
  fs.rmSync(path.join(root, 'mise.toml'));
  assert.equal(R.applyRuntimes(root), 1, 'al recrear el proyecto se escribe desde el manifiesto');
  assert.equal(R.applyRuntimes(root), 0);
  R.setProjectRuntime(root, '', 'node', null);
  assert.ok(!fs.existsSync(path.join(root, 'mise.toml')) && !readRaw(root, 'root').runtimes, 'no deja un fichero vacío');
  assert.throws(() => R.setProjectRuntime(root, '../fuera', 'node', '22'), /No hay ninguna app/);
  assert.throws(() => R.setProjectRuntime(root, '', 'node', '22"\n[env]'), /Versión no válida/);
});

test('lo que abre Necodemicon usa las versiones de mise, si hay alguna', () => {
  const key = (e) => e[Object.keys(e).find((k) => k.toUpperCase() === 'PATH')].split(path.delimiter), shims = path.join(base, 'mise', 'shims');
  assert.ok(!key(necoEnv()).includes(shims));
  fs.mkdirSync(shims, { recursive: true });
  assert.equal(key(necoEnv())[1], shims, 'justo detrás de neco');
  for (const v of ['temurin-21.0.4', 'temurin-21.0.10', 'corretto-21.0.9']) fs.mkdirSync(path.join(base, 'mise', 'installs', 'java', v), { recursive: true });
  put('j/x/y.txt', ''); put('j/mise.toml', '[tools]\njava = "temurin-21"\n');
  assert.equal(R.javaHome(path.join(base, 'j', 'x'), path.join(base, 'j')), path.join(base, 'mise', 'installs', 'java', 'temurin-21.0.10'));
});

test('sin mise se ven las versiones publicadas, y la que se pide puede ser cualquiera', async () => {
  const web = http.createServer((q, r) => {
    const own = { '/node.toml': ['# lista', '[versions]', '"22.9.0" = { created_at = 2024-09-17T00:00:00.000Z }', '"22.11.0" = { created_at = 2024-10-29T00:00:00.000Z }', '"23.1.0" = { created_at = 2024-10-24T00:00:00.000Z }', '"24.0.0-rc.1" = { created_at = 2025-04-01T00:00:00.000Z }', '"20.18.0" = { }'],
      '/java.toml': ['"temurin-21.0.5+11.0.LTS" = { created_at = 2024-10-16T00:00:00.000Z }', '"corretto-21.0.6" = { created_at = 2025-01-21T00:00:00.000Z }', '"temurin-17.0.13" = {}'] }[q.url];
    r.writeHead(own ? 200 : 404).end(own?.join('\n'));
  });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  // Un ordenador sin mise: ni en el PATH ni en la carpeta personal.
  const clean = { PATH: base, Path: base, HOME: base, USERPROFILE: base, LOCALAPPDATA: base, NECO_VERSIONS_HOST: `http://127.0.0.1:${web.address().port}` }, was = Object.fromEntries(Object.keys(clean).map((k) => [k, process.env[k]]));
  Object.assign(process.env, clean);
  try {
    assert.equal(R.miseExe(), null);
    const node = await R.availableVersions('node');
    assert.deepEqual(node.lines, [{ line: '23', latest: '23.1.0', date: '2024-10-24', lts: false }, { line: '22', latest: '22.11.0', date: '2024-10-29', lts: true }, { line: '20', latest: '20.18.0', date: null, lts: true }]);
    assert.deepEqual(node.all.map((x) => x.version), ['23.1.0', '22.11.0', '22.9.0', '20.18.0'], 'sin versiones de prueba, de la más nueva a la más antigua');
    assert.deepEqual((await R.availableVersions('java', { vendor: 'corretto' })).all.map((x) => x.version), ['corretto-21.0.6']);
    const lines = await R.newestLines({ limit: 2 });
    assert.deepEqual(Object.keys(lines).sort(), ['java', 'node'], 'las que no se pueden leer no salen');
    assert.deepEqual(lines.node.map((x) => x.line), ['23', '22']);
    await assert.rejects(R.availableVersions('go'), /comprueba la conexión/);
    await assert.rejects(R.installRuntime('node', '22; rm -rf x'), /Versión no válida/);
    await assert.rejects(R.installRuntime('node', '22.9.0'), /Falta mise/);
  } finally {
    for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    web.closeAllConnections(); await new Promise((ok) => web.close(ok));
  }
});
