// Scripts: qué comandos se encuentran en cada tipo de app, y los propios del proyecto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initProject, readRaw, ROOT_WS } from '../src/manifest.js';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const scripts = await import('../src/scripts.js');
const NECO = fileURLToPath(new URL('../bin/neco.js', import.meta.url));

const tmp = (files = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-scr-'));
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); }
  return root;
};
const only = (dir, source) => scripts.scriptsIn(dir).find((g) => g.source === source);

test('scripts: package.json con su gestor de paquetes y sin los ganchos de npm', () => {
  const pkg = (extra = {}) => JSON.stringify({ scripts: { dev: 'vite', build: 'vite build', prebuild: 'rimraf dist', test: 'vitest', 'test:e2e': 'playwright test', postinstall: 'x', prepare: 'husky', premium: 'node p.js' }, ...extra });
  const npm = only(tmp({ 'package.json': pkg() }), 'package.json');
  assert.equal(npm.tool, 'npm');
  assert.deepEqual(npm.list.map((s) => s.name), ['dev', 'build', 'test', 'test:e2e', 'premium']);
  assert.equal(npm.list[0].command, 'npm run dev');
  assert.deepEqual(npm.list.map((s) => s.kind), ['dev', 'build', 'test', 'test', 'other']);
  assert.deepEqual(npm.list.filter((s) => s.long).map((s) => s.name), ['dev']);
  assert.equal(only(tmp({ 'package.json': pkg(), 'pnpm-lock.yaml': '' }), 'package.json').list[0].command, 'pnpm run dev');
  assert.equal(only(tmp({ 'package.json': pkg(), 'yarn.lock': '' }), 'package.json').list[0].command, 'yarn dev');
  assert.equal(only(tmp({ 'package.json': pkg({ packageManager: 'bun@1.2.0' }), 'yarn.lock': '' }), 'package.json').tool, 'bun');
});

test('scripts: Makefile, justfile, Taskfile, composer y deno', () => {
  const dir = tmp({
    Makefile: '.PHONY: up\nVERSION := 1\nup: build ## Arranca todo\n\tdocker compose up\n%.o: %.c\n\tcc\nbuild:\n\ttrue\n',
    justfile: 'set shell := ["bash"]\nalias b := build\n# Compila\nbuild target="all":\n    echo\n_oculta:\n    echo\n',
    'Taskfile.yml': 'version: 3\ntasks:\n  lint:\n    desc: Revisa el código\n  dentro:\n    internal: true\n',
    'composer.json': JSON.stringify({ scripts: { 'post-install-cmd': 'x', test: ['phpunit', 'phpstan'] } }),
    'deno.jsonc': '{ // comentario con "comillas"\n "tasks": { "dev": "deno run -A http://localhost/x.ts", }, }',
  });
  const names = (src) => only(dir, src).list.map((s) => `${s.command}|${s.description || s.detail}`);
  assert.deepEqual(names('Makefile'), ['make up|Arranca todo', 'make build|undefined']);
  assert.deepEqual(names('justfile'), ['just build|Compila']);
  assert.deepEqual(names('Taskfile.yml'), ['task lint|Revisa el código']);
  assert.deepEqual(names('composer.json'), ['composer run-script test|phpunit && phpstan']);
  assert.deepEqual(names('deno.jsonc'), ['deno task dev|deno run -A http://localhost/x.ts']);
});

test('scripts: los de siempre de cada lenguaje solo si la app no trae los suyos, y la carpeta scripts/', () => {
  assert.deepEqual(only(tmp({ 'go.mod': 'module x' }), 'go.mod').list.map((s) => s.name), ['run', 'build', 'test', 'vet']);
  const both = scripts.scriptsIn(tmp({ 'Cargo.toml': '', Makefile: 'todo:\n\ttrue\n', 'scripts/copia.sh': '#!/bin/bash\n# Copia de seguridad\ncp a b\n', 'scripts/leeme.txt': 'no' }));
  assert.deepEqual(both.map((g) => g.source), ['Makefile', 'scripts/']);
  assert.deepEqual(both[1].list.map((s) => [s.name, s.command, s.description]), [['copia.sh', 'bash scripts/copia.sh', 'Copia de seguridad']]);
  assert.deepEqual(scripts.scriptsIn(tmp({ 'package.json': '{ roto', 'Taskfile.yml': ':\n  - {' })), [], 'un fichero roto no tumba la página');
});

test('scripts: los del proyecto se guardan en su configuración y se validan', () => {
  const root = tmp({ 'apps/web/package.json': JSON.stringify({ scripts: { dev: 'vite' } }) });
  initProject(root, { name: 'demo', assistants: ['opencode'] });
  scripts.saveCustom(root, { name: 'Arrancar todo', command: 'docker compose up -d && npm run dev', dir: 'apps\\web\\', secrets: true });
  assert.deepEqual(readRaw(root, ROOT_WS).scripts, [{ name: 'Arrancar todo', command: 'docker compose up -d && npm run dev', dir: 'apps/web', secrets: true }]);
  scripts.saveCustom(root, { name: 'Arranque', command: 'npm run dev', previous: 'Arrancar todo' });
  assert.deepEqual(scripts.listScripts(root).custom.map((s) => s.name), ['Arranque']);
  scripts.saveCustom(root, { name: 'Otro', command: 'true' });
  assert.throws(() => scripts.saveCustom(root, { name: 'Otro', command: 'x', previous: 'Arranque' }), /Ya hay/);
  for (const bad of [{ name: '', command: 'x' }, { name: 'x', command: '' }, { name: 'x', command: 'a\nb' }, { name: 'x', command: 'y', dir: '../fuera' }, { name: 'x', command: 'y', dir: 'no-existe' }]) assert.throws(() => scripts.saveCustom(root, bad));
  scripts.removeCustom(root, 'Arranque'); scripts.removeCustom(root, 'Otro');
  assert.equal(readRaw(root, ROOT_WS).scripts, undefined);
});

test('scripts: neco scripts run lanza en su carpeta, con los secretos si se piden, y devuelve su código', () => {
  const root = tmp({ 'scripts/ver.mjs': "console.log('SECRETO', process.env.CLAVE || 'falta'); process.exit(3);" });
  initProject(root, { name: 'demo', assistants: ['opencode'] });
  const neco = (...args) => spawnSync(process.execPath, [NECO, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  assert.equal(neco('secrets', 'set', 'CLAVE', 'valor-1').status, 0);
  const plain = neco('scripts', 'run', 'ver.mjs'), withIt = neco('scripts', 'run', 'ver.mjs', '--secrets');
  assert.match(plain.stdout, /SECRETO falta/); assert.equal(plain.status, 3);
  assert.match(withIt.stdout, /SECRETO valor-1/); assert.equal(withIt.status, 3);
  assert.match(neco('scripts', 'run', 'nada').stderr, /No hay ningún script/);
});
