import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject, loadManifest, createWorkspace, updateRaw } from '../src/manifest.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';
import { addMemory, findStore, getSystem } from '../src/memory/index.js';
import { resolveResources } from '../src/resources.js';

function tmpProject(assistants = ['claude', 'opencode', 'codex', 'gemini']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-'));
  initProject(root, { name: 'demo', assistants });
  return root;
}
const read = (root, rel) => fs.readFileSync(path.join(root, 'runtimes', 'root', rel), 'utf8');
const has = (root, rel) => fs.existsSync(path.join(root, 'runtimes', 'root', rel));

test('install genera los ficheros de los cuatro asistentes', () => {
  const root = tmpProject();
  ops.addTemplate(root, 'root', 'basic');
  ops.addTemplate(root, 'root', 'fullstack');
  ops.addResource(root, 'root', 'mcp', 'filesystem');
  install(root, 'root');

  assert.match(read(root, 'AGENTS.md'), /### Estándares de código/);
  assert.match(read(root, 'AGENTS.md'), /Memoria "wiki"/);
  // Claude
  assert.match(read(root, 'CLAUDE.md'), /@AGENTS.md/);
  assert.ok(has(root, '.claude/agents/code-reviewer.md'));
  assert.ok(has(root, '.claude/skills/conventional-commits/SKILL.md'));
  assert.ok(has(root, '.claude/commands/wiki-ingest.md'));
  assert.deepEqual(Object.keys(JSON.parse(read(root, '.mcp.json')).mcpServers).sort(), ['context7', 'filesystem']);
  assert.ok(JSON.parse(read(root, '.claude/settings.json')).hooks.Stop);
  // OpenCode (skills compartidas en .agents/skills al estar Codex activo)
  const oc = JSON.parse(read(root, 'opencode.json'));
  assert.equal(oc.mcp.filesystem.type, 'local');
  assert.equal(oc.mcp.context7.type, 'remote');
  assert.ok(has(root, '.opencode/agents/architect.md'));
  assert.ok(has(root, '.opencode/commands/review-pr.md'));
  assert.ok(has(root, '.opencode/plugins/neco-hooks.js'));
  // Codex
  assert.ok(has(root, '.agents/skills/write-tests/SKILL.md'));
  assert.ok(has(root, '.agents/skills/memory-wiki/SKILL.md'));
  assert.match(read(root, '.codex/config.toml'), /\[mcp_servers\."filesystem"\]/);
  // Gemini
  assert.match(read(root, 'GEMINI.md'), /@\.\/AGENTS\.md/);
  assert.match(read(root, '.gemini/commands/wiki-query.toml'), /\{\{args\}\}/);
  const gs = JSON.parse(read(root, '.gemini/settings.json'));
  assert.equal(gs.mcpServers.context7.httpUrl, 'https://mcp.context7.com/mcp');
  assert.ok(gs.hooks.AfterAgent);
  // La memoria es accesible desde el runtime
  assert.ok(has(root, '.memory/wiki/SCHEMA.md'));
});

test('reinstalar elimina ficheros obsoletos', () => {
  const root = tmpProject(['claude']);
  ops.addResource(root, 'root', 'agent', 'architect');
  install(root, 'root');
  assert.ok(has(root, '.claude/agents/architect.md'));
  ops.removeResource(root, 'root', 'agent', 'architect');
  const r = install(root, 'root');
  assert.equal(has(root, '.claude/agents/architect.md'), false);
  assert.equal(r.removed, 1);
});

test('los recursos de plantilla no se eliminan sueltos', () => {
  const root = tmpProject();
  ops.addTemplate(root, 'root', 'basic');
  assert.throws(() => ops.removeResource(root, 'root', 'rule', 'coding-standards'), /plantilla/);
});

test('los workspaces heredan del root', () => {
  const root = tmpProject(['claude']);
  ops.addResource(root, 'root', 'rule', 'security-basics');
  createWorkspace(root, 'pagos');
  ops.addResource(root, 'pagos', 'rule', 'language-es');
  const m = loadManifest(root, 'pagos');
  assert.deepEqual(m.rules.map((r) => r.name), ['security-basics', 'language-es']);
  assert.deepEqual(loadManifest(root, 'root').rules.map((r) => r.name), ['security-basics']);
  const res = install(root, 'pagos');
  assert.ok(res.runtime.endsWith(path.join('runtimes', 'pagos')));
});

test('recursos locales tienen prioridad y se crean con newResource', () => {
  const root = tmpProject(['claude']);
  ops.newResource(root, 'root', 'skill', 'deploy', { description: 'Despliega' });
  const { resources } = resolveResources(root, loadManifest(root, 'root'));
  assert.equal(resources.skills[0].origin, 'local');
  assert.equal(resources.skills[0].description, 'Despliega');
});

test('memoria karpathy: fuentes, estado y lint', () => {
  const root = tmpProject(['claude']);
  addMemory(root, 'root', { system: 'karpathy', name: 'wiki' });
  const st = findStore(root, loadManifest(root, 'root'), 'wiki');
  const sys = getSystem('karpathy');
  const rel = sys.addSource(st, { text: 'Usamos PostgreSQL 16', title: 'Decisión BD' });
  assert.match(rel, /^raw\/\d{4}-\d{2}-\d{2}-decision-bd\.md$/);
  assert.deepEqual(sys.status(st).pending, [rel]);
  // simulamos el ingest que haría el LLM
  fs.writeFileSync(path.join(st.dir, 'wiki/sources/decision-bd.md'), `---\ntitle: Decisión BD\ntype: source\nsources: [${rel}]\n---\n# Decisión BD\nEl equipo decidió usar PostgreSQL 16 como base de datos principal por sus extensiones y el soporte de JSONB. Ver [[inexistente]].\n`);
  fs.appendFileSync(path.join(st.dir, 'log.md'), `\n## [2026-12-15] ingest | ${rel}\n`);
  assert.deepEqual(sys.status(st).pending, []);
  const issues = sys.lint(st);
  assert.ok(issues.some((i) => i.level === 'error' && /inexistente/.test(i.message)));
  assert.ok(issues.some((i) => /huérfana/.test(i.message) && i.page === 'wiki/sources/decision-bd.md'));
  assert.ok(!issues.some((i) => /ruta\.md/.test(i.message)), 'ignora los ejemplos en bloques de código');
  assert.equal(sys.search(st, 'postgresql').length > 0, true);
});

test('memoria notes y varias memorias a la vez', () => {
  const root = tmpProject(['codex']);
  addMemory(root, 'root', { system: 'karpathy', name: 'wiki' });
  addMemory(root, 'root', { system: 'notes', name: 'decisiones' });
  assert.throws(() => addMemory(root, 'root', { system: 'notes', name: 'decisiones' }), /Ya existe/);
  install(root, 'root');
  const agents = read(root, 'AGENTS.md');
  assert.match(agents, /Memoria "wiki"/);
  assert.match(agents, /Memoria "decisiones"/);
  assert.ok(has(root, '.agents/skills/prompt-decisiones-remember/SKILL.md'));
});

test('asistentes desconocidos se rechazan', () => {
  const root = tmpProject();
  assert.throws(() => ops.setAssistants(root, 'root', ['copilot']), /desconocidos/);
  updateRaw(root, 'root', (m) => { m.assistants = ['gemini']; });
  assert.deepEqual(loadManifest(root, 'root').assistants, ['gemini']);
});
