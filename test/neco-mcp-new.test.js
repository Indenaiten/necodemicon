import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-mcp2-'));
process.env.NECO_HOME = path.join(base, 'home');
const { initProject, loadManifest } = await import('../src/manifest.js');
const { createSession } = await import('../src/neco-mcp.js');
const { resolveResources } = await import('../src/resources.js');
const { newSpec } = await import('../src/openapi.js');
test.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 }));

const root = path.join(base, 'p');
fs.mkdirSync(root);
initProject(root, { name: 'demo', assistants: ['claude'] });
execFileSync('git', ['init', '-q'], { cwd: path.join(root, 'manifest') });
newSpec(root, { path: 'openapi.yaml', title: 'Pagos' });
fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'demo', scripts: { test: 'node --test' } }));
let id = 0;
const session = (o = {}) => createSession({ root, planner: false, ...o });
const call = async (s, name, args = {}) => { const r = (await s.handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; const t = r.content.map((c) => c.text).join(''); return r.isError ? { error: t } : JSON.parse(t); };
const names = async (s) => (await s.handle({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} })).result.tools.map((t) => t.name);

test('la API se lee por operaciones, con los esquemas que usa', async () => {
  const s = session();
  assert.deepEqual((await call(s, 'api_list')).map((x) => [x.path, x.title, x.operations]), [['openapi.yaml', 'Pagos', 1]]);
  assert.equal((await call(s, 'api_read', { path: 'openapi.yaml' })).operations[0].id, 'GET /health');
  const op = await call(s, 'api_read', { path: 'openapi.yaml', operation: 'getHealth' });
  assert.equal(op.id, 'GET /health');
  assert.ok(op.schemas['#/components/schemas/Health'].type, 'los $ref vienen resueltos aparte');
  assert.match((await call(s, 'api_read', { path: 'openapi.yaml', operation: 'GET /nada' })).error, /No hay ninguna operación/);
  assert.ok((await call(s, 'api_read', { path: '../fuera.yaml' })).error, 'no sale del proyecto');
});

test('scripts, marketplace, repositorios y salud', async () => {
  const s = session();
  assert.ok((await call(s, 'scripts_list')).apps.some((a) => a.scripts.some((x) => x.name === 'test' && x.from === 'package.json')));
  assert.ok((await call(s, 'marketplace_search', { query: 'architect', kind: 'agents' })).some((x) => x.name === 'architect'));
  const repos = await call(s, 'git_repos');
  assert.ok(repos.some((r) => r.path === 'manifest'));
  assert.equal((await call(s, 'git_status', { repo: 'manifest' })).repo, 'manifest');
  const h = await call(s, 'project_health');
  assert.ok(Array.isArray(h.checks) && h.checks.every((c) => ['warn', 'error'].includes(c.level)));
});

test('lo que falla en este ordenador no se cuenta por la conexión remota', async () => {
  assert.ok((await names(session())).includes('project_health'));
  assert.ok(!(await names(session({ via: 'remote' }))).includes('project_health'));
});

test('ninguna herramienta habla de las contraseñas personales', async () => {
  assert.ok(!(await names(session({ mode: 'write' }))).some((n) => /vault|password|contras/i.test(n)));
});

test('la skill de Necodemicon va con su MCP y se quita con él', () => {
  const skills = () => resolveResources(root, loadManifest(root)).resources.skills;
  const mine = skills().find((x) => x.name === 'necodemicon');
  assert.ok(mine?.builtin && mine.dir && mine.description);
  const m = loadManifest(root); m.necodemicon_mcp = false;
  assert.ok(!resolveResources(root, m).resources.skills.some((x) => x.name === 'necodemicon'));
});
