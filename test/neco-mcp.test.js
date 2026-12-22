// MCP de Necodemicon: protocolo, modos de solo lectura y escritura, rutas protegidas, secretos tapados y el registro
// de cada llamada (búsqueda, filtros, orden y borrado).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const { initProject } = await import('../src/manifest.js');
const { createSession, niceClient, safePath } = await import('../src/neco-mcp.js');
const log = await import('../src/mcp-log.js');
const { setSecret } = await import('../src/secrets.js');

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-mcp-'));
  initProject(root, { name: 'demo', assistants: ['opencode'] });
  fs.writeFileSync(path.join(root, 'README.md'), '# Demo\n\nUna frase con la palabra pingüino.\n');
  fs.writeFileSync(path.join(root, '.env'), 'TOKEN=abc\n');
  return root;
}
let seq = 0;
const rpc = (s, method, params) => s.handle({ jsonrpc: '2.0', id: ++seq, method, params });
const call = async (s, name, args = {}) => (await rpc(s, 'tools/call', { name, arguments: args })).result;
const text = (r) => r.content.map((c) => c.text).join('');

test('se presenta, dice qué cliente es y avisa de que todo queda registrado', async () => {
  const s = createSession({ root: project(), planner: false });
  const r = (await rpc(s, 'initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'openai-mcp', version: '1' } })).result;
  assert.equal(r.serverInfo.name, 'necodemicon');
  assert.equal(r.protocolVersion, '2025-06-18');
  assert.match(r.instructions, /registrado/);
  assert.equal(s.client.name, 'ChatGPT');
  assert.equal(niceClient('claude-ai'), 'Claude');
  assert.equal(await s.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null, 'las notificaciones no se responden');
  assert.equal((await rpc(s, 'no/existe', {})).error.code, -32601);
});

test('solo lectura no ofrece ni deja usar las herramientas que cambian el proyecto', async () => {
  const root = project();
  const read = createSession({ root, mode: 'read', planner: false });
  const names = (await rpc(read, 'tools/list', {})).result.tools.map((t) => t.name);
  assert.ok(names.includes('read_file') && names.includes('search_code') && names.includes('project_overview'));
  assert.ok(!names.includes('write_file') && !names.includes('decision_add'));
  const r = await call(read, 'write_file', { path: 'x.txt', content: 'hola' });
  assert.equal(r.isError, true);
  assert.ok(!fs.existsSync(path.join(root, 'x.txt')));

  const write = createSession({ root, mode: 'write', planner: false });
  assert.ok((await rpc(write, 'tools/list', {})).result.tools.some((t) => t.name === 'write_file'));
  assert.ok(!(await call(write, 'write_file', { path: 'notas/x.txt', content: 'hola' })).isError);
  assert.equal(fs.readFileSync(path.join(root, 'notas', 'x.txt'), 'utf8'), 'hola');
  assert.equal((await call(write, 'write_file', { path: '.necodemicon/workspace.yaml', content: 'x' })).isError, true, 'la configuración se cambia desde el dashboard');
});

test('no sale del proyecto ni lee .env, claves o el registro', async () => {
  const root = project();
  const s = createSession({ root, planner: false });
  assert.match(text(await call(s, 'read_file', { path: 'README.md' })), /pingüino/);
  for (const p of ['.env', '../fuera.txt', '.necodemicon/logs/mcp/x.jsonl', 'id_rsa', 'certs/server.pem']) {
    assert.equal((await call(s, 'read_file', { path: p })).isError, true, p);
  }
  assert.doesNotThrow(() => safePath(root, '.env.example'));
  const files = JSON.parse(text(await call(s, 'list_files', { depth: 1 }))).entries.map((e) => e.path);
  assert.ok(files.includes('README.md') && !files.includes('.env'));
  const found = JSON.parse(text(await call(s, 'search_code', { query: 'PINGÜINO' })));
  assert.deepEqual(found.matches.map((m) => [m.path, m.line]), [['README.md', 3]]);
});

test('los valores de los secretos salen tapados en las respuestas y en el registro', async () => {
  const root = project();
  setSecret(root, 'STRIPE_KEY', 'sk_test_valor_secreto');
  fs.writeFileSync(path.join(root, 'config.txt'), 'clave=sk_test_valor_secreto\n');
  const s = createSession({ root, planner: false });
  await rpc(s, 'initialize', { clientInfo: { name: 'claude-code' } });
  const out = text(await call(s, 'read_file', { path: 'config.txt' }));
  assert.ok(!out.includes('sk_test_valor_secreto') && out.includes('clave=***'));
  assert.deepEqual(JSON.parse(text(await call(s, 'secrets_list'))).map((x) => x.name), ['STRIPE_KEY']);
  const raw = fs.readdirSync(log.logDir(root)).map((f) => fs.readFileSync(path.join(log.logDir(root), f), 'utf8')).join('');
  assert.ok(!raw.includes('sk_test_valor_secreto'), 'el registro tampoco guarda el valor');
});

test('cada llamada queda registrada con quién, qué, cuánto tardó y si falló', async () => {
  const root = project();
  const s = createSession({ root, via: 'remote', connection: 'portátil', ip: '203.0.113.7', planner: false });
  await rpc(s, 'initialize', { clientInfo: { name: 'claude-ai', version: '2' } });
  await call(s, 'read_file', { path: 'README.md' });
  await call(s, 'read_file', { path: '.env' });
  await call(s, 'search_code', { query: 'pingüino', password: 'no-se-guarda' });

  const all = log.query(root);
  assert.equal(all.total, 3);
  assert.equal(all.errors, 1);
  const [last] = all.items;
  assert.equal(last.tool, 'search_code', 'lo más reciente primero');
  assert.equal(last.client.name, 'Claude');
  assert.equal(last.client.connection, 'portátil');
  assert.equal(last.via, 'remote');
  assert.equal(last.ip, '203.0.113.7');
  assert.equal(last.args.password, '***', 'los argumentos con nombre de contraseña se tapan');
  assert.equal(typeof last.ms, 'number');

  assert.equal(log.query(root, { status: 'error' }).items[0].args.path, '.env');
  assert.equal(log.query(root, { tool: 'read_file' }).total, 2);
  assert.equal(log.query(root, { q: 'PINGÜINO' }).total, 2, 'busca en argumentos y respuestas');
  assert.deepEqual(log.query(root).tools.map((t) => t.name), ['read_file', 'search_code']);
  assert.equal(log.query(root, { sort: 'tool', order: 'asc' }).items[0].tool, 'read_file');
  assert.deepEqual(log.query(root).vias, [{ name: 'remote', n: 3 }]);
  assert.deepEqual([log.query(root, { via: 'remote' }).total, log.query(root, { via: 'stdio' }).total], [3, 0]);

  const full = log.getEntry(root, all.items.find((e) => e.args.path === 'README.md').id);
  assert.match(full.preview, /pingüino/, 'la entrada completa trae la respuesta');
  assert.equal(log.summary(root).calls, 3);
  assert.equal(log.removeEntries(root, { ids: [last.id] }), 1);
  assert.equal(log.query(root).total, 2);
  assert.equal(log.removeEntries(root, { all: true }), 2);
  assert.equal(log.query(root).total, 0);
});

test('redact tapa por nombre de clave y por valor conocido', () => {
  assert.deepEqual(log.redact({ user: 'ana', apiKey: 'x1', nested: { Authorization: 'Bearer y' }, list: ['a', 'secreto-largo'] }, ['secreto-largo']),
    { user: 'ana', apiKey: '***', nested: { Authorization: '***' }, list: ['a', '***'] });
});
