import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject, loadManifest, updateRaw } from '../src/manifest.js';
import { writeYaml } from '../src/util.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';
import * as tools from '../src/tools.js';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-home-'));

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-tools-'));
  initProject(root, { name: 'p', assistants: ['claude'] });
  const dir = path.join(root, '.necodemicon', 'resources', 'tools', 'demo');
  writeYaml(path.join(dir, 'tool.yaml'), {
    description: 'Herramienta de prueba', version: '1.2.3', scope: 'workspace',
    config: { color: 'azul' },
    install: 'node -e "require(\'fs\').writeFileSync(\'demo-installed.txt\', \'ok\')"',
    uninstall: 'node -e "require(\'fs\').rmSync(\'demo-installed.txt\', {force:true})"',
    health: 'node -e "process.exit(require(\'fs\').existsSync(\'demo-installed.txt\') ? 0 : 3)"',
    goals: [
      { name: 'eco', description: 'Repite un texto', inputs: [{ name: 'texto', required: true }, { name: 'veces', default: '2' }],
        run: 'node -e "for (let i = 0; i < +process.env.NECO_INPUT_VECES; i++) console.log(process.argv[1] + \'|\' + process.env.NECO_CONFIG_COLOR)" {{input.texto}}' },
      { name: 'falla', run: 'node -e "console.error(\'mal\'); process.exit(4)"' },
      { name: 'solo-win', run: { windows: 'echo win', posix: 'echo posix' } },
    ],
  });
  ops.addResource(root, 'root', 'tool', 'demo');
  return root;
}

test('ciclo de vida: missing -> install -> healthy -> uninstall', async () => {
  const root = project();
  fs.mkdirSync(path.join(root, 'runtimes', 'root'), { recursive: true });
  const t = tools.getTool(root, 'root', 'demo');
  assert.equal(t.scope, 'workspace');
  assert.equal((await tools.status(t)).status, 'missing');
  assert.equal((await tools.health(t)).health, 'unhealthy');
  const out = [];
  const r = await tools.runAction(t, 'install', { onOutput: (s, l) => out.push([s, l]) });
  assert.equal(r.ok, true);
  assert.match(out[0][1], /^\$ node/);
  assert.ok(fs.existsSync(path.join(root, 'runtimes', 'root', 'demo-installed.txt')), 'se ejecuta en el runtime');
  assert.equal((await tools.status(t)).status, 'installed');
  assert.equal((await tools.health(t)).health, 'healthy');
  await tools.runAction(t, 'uninstall');
  assert.equal((await tools.status(t)).status, 'missing');
});

test('goals: inputs, defaults, config y validación', async () => {
  const root = project();
  const t = tools.getTool(root, 'root', 'demo');
  const r = await tools.runGoal(t, 'eco', { texto: 'hola mundo' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.output.trim().split(/\r?\n/), ['hola mundo|azul', 'hola mundo|azul']);
  await assert.rejects(tools.runGoal(t, 'eco', {}), /Falta el input "texto"/);
  await assert.rejects(tools.runGoal(t, 'eco', { texto: 'x', otro: 1 }), /Inputs desconocidos/);
  await assert.rejects(tools.runGoal(t, 'nope'), /no tiene el goal/);
  const f = await tools.runGoal(t, 'falla');
  assert.equal(f.ok, false);
  assert.equal(f.code, 4);
  const p = await tools.runGoal(t, 'solo-win');
  assert.equal(p.output.trim(), process.platform === 'win32' ? 'win' : 'posix');
});

test('los inputs se entrecomillan: no hay inyección de comandos', async () => {
  const root = project();
  const t = tools.getTool(root, 'root', 'demo');
  const evil = process.platform === 'win32' ? 'a" & echo INYECTADO & echo "' : "a'; echo INYECTADO; echo '";
  const r = await tools.runGoal(t, 'eco', { texto: evil, veces: '1' });
  assert.ok(!/^INYECTADO\s*$/m.test(r.output), `salida: ${r.output}`);
  assert.match(r.output, /INYECTADO/, 'el texto llega como argumento literal');
});

test('configuración desde el manifiesto (formato mapa) y plantillas', () => {
  const root = project();
  updateRaw(root, 'root', (m) => { m.tools = { demo: { color: 'rojo' } }; });
  assert.equal(tools.getTool(root, 'root', 'demo').config.color, 'rojo');
  assert.deepEqual(loadManifest(root, 'root').tools, [{ name: 'demo', color: 'rojo' }]);
  ops.addTemplate(root, 'root', 'fullstack');
  const gs = tools.getTool(root, 'root', 'git-stats');
  assert.equal(gs.fromTemplate, true);
  assert.equal(gs.config.repos, 'all');
});

test('install documenta las herramientas y sus goals en AGENTS.md', () => {
  const root = project();
  install(root, 'root');
  const agents = fs.readFileSync(path.join(root, 'runtimes', 'root', 'AGENTS.md'), 'utf8');
  assert.match(agents, /## Herramientas del proyecto/);
  assert.match(agents, /neco tools run demo eco texto=… veces=2/);
});

test('las herramientas globales usan el registro de usuario', async () => {
  const root = project();
  const dir = path.join(root, '.necodemicon', 'resources', 'tools', 'global-demo');
  writeYaml(path.join(dir, 'tool.yaml'), { description: 'g', scope: 'global', install: 'node -e "0"' });
  ops.addResource(root, 'root', 'tool', 'global-demo');
  const t = tools.getTool(root, 'root', 'global-demo');
  assert.equal((await tools.status(t)).status, 'missing');
  await tools.runAction(t, 'install');
  assert.ok(fs.readFileSync(path.join(process.env.NECO_HOME, 'tools.json'), 'utf8').includes('global-demo'));
  assert.equal((await tools.status(t)).status, 'installed');
});
