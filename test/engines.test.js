// Motores de memoria que corren en el PC (Hindsight, Engram, Beads). Sin Docker ni red: se comprueba lo que se
// genera para los asistentes, el estado y la configuración del contenedor, sin arrancar nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject } from '../src/manifest.js';
import { install } from '../src/install.js';
import { addMemory, getSystem, listSystems } from '../src/memory/index.js';
import { describeEngine, engineStatus, engineAction } from '../src/memory/engines.js';
import { bankOf } from '../src/memory/hindsight.js';

function tmpProject(assistants = ['claude', 'opencode', 'codex', 'gemini']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-'));
  initProject(root, { name: 'demo', assistants });
  return root;
}
const read = (root, rel) => fs.readFileSync(path.join(root, 'runtimes', 'root', rel), 'utf8');

test('motores de memoria del PC: Hindsight, Engram y Beads', async () => {
  const ids = listSystems().filter((s) => s.engine).map((s) => `${s.id}:${s.engine.kind}`);
  assert.deepEqual(ids, ['hindsight:docker', 'engram:tool', 'beads:tool']);

  // Hindsight: un banco por proyecto y el MCP por HTTP en cada asistente.
  let root = tmpProject();
  let st = addMemory(root, 'root', { system: 'hindsight', options: { provider: 'ollama', bank: 'Mi Banco', otro: 'x' } });
  assert.deepEqual(st.options, { provider: 'ollama', bank: 'Mi Banco' }, 'solo los campos que declara');
  const hs = getSystem('hindsight');
  assert.equal(bankOf(st), 'mi-banco');
  assert.match(bankOf({ root, options: {} }), /^necodemicon-[a-z0-9]+-[0-9a-f]{6}$/, 'sin banco: uno estable a partir de la carpeta');
  assert.match(fs.readFileSync(path.join(st.dir, 'README.md'), 'utf8'), /http:\/\/localhost:8888\/mcp\/mi-banco\//);
  assert.throws(() => hs.addSource(st, { text: 'x' }), /retain/);
  install(root, 'root');
  const url = 'http://localhost:8888/mcp/mi-banco/';
  assert.deepEqual(JSON.parse(read(root, '.mcp.json')).mcpServers['memory-hindsight'], { type: 'http', url });
  assert.equal(JSON.parse(read(root, 'opencode.json')).mcp['memory-hindsight'].url, url);
  assert.match(read(root, '.codex/config.toml'), /\[mcp_servers\."memory-hindsight"\]\nurl = "http:\/\/localhost:8888\/mcp\/mi-banco\/"/);
  assert.equal(JSON.parse(read(root, '.gemini/settings.json')).mcpServers['memory-hindsight'].httpUrl, url);
  assert.match(read(root, 'AGENTS.md'), /Hindsight[\s\S]*`recall`[\s\S]*`retain`/);

  // El contenedor: con Ollama no hace falta clave (y apunta al host); con un proveedor, la clave sale de Secretos.
  const local = hs.engine.env({ options: { provider: 'ollama', model: 'qwen3:8b' } });
  assert.deepEqual(local, { env: { HINDSIGHT_API_LLM_PROVIDER: 'ollama', HINDSIGHT_API_LLM_BASE_URL: 'http://host.docker.internal:11434/v1', HINDSIGHT_API_LLM_MODEL: 'qwen3:8b' }, secrets: [] });
  const paid = hs.engine.env({ options: { provider: 'openai' } });
  assert.deepEqual(paid.env, { HINDSIGHT_API_LLM_PROVIDER: 'openai' });
  assert.deepEqual(paid.secrets.map((s) => [s.name, s.as, s.required]), [['HINDSIGHT_LLM_API_KEY', 'HINDSIGHT_API_LLM_API_KEY', true]]);
  assert.equal(describeEngine(hs.engine).env, undefined, 'al dashboard no le llega la función del entorno');
  assert.ok(['en-marcha', 'parado', 'sin-crear', 'sin-docker'].includes(engineStatus(hs.engine, { root, options: st.options }).state));
  await assert.rejects(engineAction(hs.engine, 'install', { root }, () => {}), /se arranca, no se instala/);
  await assert.rejects(engineAction(hs.engine, 'borrar', { root }, () => {}), /Acción desconocida/);

  // Engram: MCP por stdio con el proyecto en el entorno.
  root = tmpProject(['claude', 'opencode']);
  st = addMemory(root, 'root', { system: 'engram' });
  install(root, 'root');
  const eg = JSON.parse(read(root, '.mcp.json')).mcpServers['memory-engram'];
  assert.deepEqual([eg.command, eg.args, eg.env.ENGRAM_PROJECT], ['engram', ['mcp', '--tools=agent'], path.basename(root).toLowerCase()]);
  assert.deepEqual(JSON.parse(read(root, 'opencode.json')).mcp['memory-engram'].command, ['engram', 'mcp', '--tools=agent']);
  assert.match(read(root, 'AGENTS.md'), /mem_context[\s\S]*mem_save/);
  const missing = engineStatus({ kind: 'tool', name: 'X', command: 'neco-no-existe-este-comando' }, { root });
  assert.deepEqual([missing.state, missing.ready], ['sin-instalar', false]);
  await assert.rejects(engineAction(getSystem('engram').engine, 'start', { root }, () => {}), /no es un servicio/);

  // Beads: sin MCP (la IA usa la CLI) y avisa si el proyecto no está preparado.
  root = tmpProject(['claude']);
  st = addMemory(root, 'root', { system: 'beads' });
  const bd = getSystem('beads');
  assert.equal(bd.mcps, undefined);
  assert.match(bd.lint(st)[0].message, /bd init/);
  assert.equal(bd.engine.setup.done(root), false);
  fs.mkdirSync(path.join(root, '.beads'));
  assert.deepEqual(bd.lint(st), []);
  assert.equal(bd.engine.setup.done(root), true);
  install(root, 'root');
  assert.match(read(root, 'AGENTS.md'), /bd prime[\s\S]*bd remember/);
  assert.ok(fs.existsSync(path.join(root, 'runtimes', 'root', '.claude', 'commands', 'beads-remember.md')));
  assert.ok(!fs.existsSync(path.join(root, 'runtimes', 'root', '.mcp.json')), 'sin MCP: la IA usa bd');
});
