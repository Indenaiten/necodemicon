// Novedades de Necodemicon 2: Copilot, componentes, decisiones, invocaciones, ediciones a mano, doctor y planner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject } from '../src/manifest.js';
import { install, installedFiles } from '../src/install.js';
import * as ops from '../src/ops.js';
import { addMemory, findStore, getSystem } from '../src/memory/index.js';
import { loadManifest } from '../src/manifest.js';
import { listComponents, useComponent, testComponent, getComponent } from '../src/components.js';
import { agentArgs, promptArgs, agentInvocation, promptInvocation, listPrompts, shellLine } from '../src/launch.js';
import { doctor } from '../src/doctor.js';
import { isBuilt, initPlanner, plannerSummary, hasPlanner } from '../src/planner.js';

function tmpProject(assistants) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-v2-'));
  initProject(root, { name: 'demo', assistants });
  return root;
}
const rt = (root, rel = '') => path.join(root, 'runtimes', 'root', rel);
const read = (root, rel) => fs.readFileSync(rt(root, rel), 'utf8');

test('Copilot: agentes, prompts, skills y MCP en sus rutas', () => {
  const root = tmpProject(['copilot']);
  ops.addResource(root, 'root', 'agent', 'architect');
  ops.addResource(root, 'root', 'prompt', 'review-pr');
  ops.addResource(root, 'root', 'skill', 'write-tests');
  ops.addResource(root, 'root', 'mcp', 'context7');
  ops.addResource(root, 'root', 'mcp', 'filesystem');
  install(root, 'root');
  assert.match(read(root, '.github/copilot-instructions.md'), /AGENTS\.md/);
  assert.match(read(root, '.github/agents/architect.agent.md'), /^---\nname: architect/);
  assert.match(read(root, '.github/prompts/review-pr.prompt.md'), /\$\{input:args\}/);
  assert.ok(fs.existsSync(rt(root, '.github/skills/write-tests/SKILL.md')));
  const vs = JSON.parse(read(root, '.vscode/mcp.json')).servers;
  assert.equal(vs.context7.type, 'http');
  assert.equal(vs.filesystem.type, 'stdio');
  const cli = JSON.parse(read(root, '.copilot/mcp-config.json')).mcpServers;
  assert.equal(cli.filesystem.type, 'local');
  assert.deepEqual(cli.context7.tools, ['*']);
});

test('Copilot no duplica skills si Claude está activo', () => {
  const root = tmpProject(['claude', 'copilot']);
  ops.addResource(root, 'root', 'skill', 'write-tests');
  install(root, 'root');
  assert.ok(fs.existsSync(rt(root, '.claude/skills/write-tests/SKILL.md')));
  assert.ok(!fs.existsSync(rt(root, '.github/skills')));
});

test('componentes: catálogo en AGENTS.md, copia al runtime, uso y test', async () => {
  const root = tmpProject(['claude']);
  for (const c of ['debounce', 'fetch-json', 'toast']) ops.addResource(root, 'root', 'component', c);
  install(root, 'root');
  const agents = read(root, 'AGENTS.md');
  assert.match(agents, /## Componentes y snippets probados/);
  assert.match(agents, /\| `toast` \| component \|/);
  assert.ok(fs.existsSync(rt(root, 'components/toast/preview.html')));
  const list = listComponents(root, 'root');
  assert.deepEqual(list.find((c) => c.name === 'toast').files, ['toast.js']);
  const dest = path.join(root, 'app', 'src');
  assert.deepEqual(useComponent(root, 'root', 'debounce', dest).files, ['debounce.js']);
  assert.throws(() => useComponent(root, 'root', 'debounce', dest), /Ya existen/);
  const r = await testComponent(getComponent(root, 'root', 'debounce'));
  assert.equal(r.ok, true);
});

test('componente local nuevo: esqueleto que pasa su test', async () => {
  const root = tmpProject(['claude']);
  ops.newResource(root, 'root', 'component', 'format-date', { description: 'Formatea fechas' });
  const c = getComponent(root, 'root', 'format-date');
  assert.equal(c.type, 'snippet');
  assert.equal((await testComponent(c)).ok, true);
});

test('decisiones: crear, sustituir, índice corto y lint', () => {
  const root = tmpProject(['claude']);
  addMemory(root, 'root', { system: 'decisions' });
  const st = findStore(root, loadManifest(root, 'root'), 'decisiones');
  const sys = getSystem('decisions');
  const f1 = sys.addSource(st, { title: 'Usar npm', text: 'Todos los repos usan npm.' });
  const f2 = sys.addSource(st, { title: 'Usar pnpm', text: 'Pasamos a pnpm por los workspaces.', supersedes: '1' });
  assert.match(f1, /^decisions\/0001-usar-npm\.md$/);
  assert.match(f2, /^decisions\/0002-usar-pnpm\.md$/);
  const index = fs.readFileSync(path.join(st.dir, 'INDEX.md'), 'utf8');
  assert.match(index, /## Vigentes\n\n- \*\*0002\*\* \[Usar pnpm\]/);
  assert.match(index, /0001 Usar npm — sustituida por 0002/);
  assert.equal(sys.status(st).facts, 1);
  assert.deepEqual(sys.lint(st), []);
  fs.writeFileSync(path.join(st.dir, 'decisions', '0003-mal.md'), '---\nid: 3\nstatus: rara\nsuperseded_by: 9\n---\n## Decisión\n\n_x_\n');
  const issues = sys.lint(st).map((i) => i.message).join(' | ');
  assert.match(issues, /Estado desconocido/);
  assert.match(issues, /no existe: 9/);
  install(root, 'root');
  assert.match(read(root, 'AGENTS.md'), /Decisiones "decisiones"/);
  assert.match(read(root, '.claude/commands/decisiones-decide.md'), /NNNN/);
});

test('invocaciones de agentes y prompts por asistente', () => {
  assert.deepEqual(agentArgs('claude', 'architect', 'revisa'), ['--agent', 'architect', 'revisa']);
  assert.deepEqual(agentArgs('opencode', 'architect', 'revisa'), ['--agent', 'architect', '--prompt', 'revisa']);
  assert.deepEqual(agentArgs('copilot', 'architect', ''), ['--agent', 'architect']);
  assert.match(agentArgs('codex', 'architect', 'revisa')[0], /agente "architect".*revisa/);
  assert.deepEqual(promptArgs('claude', 'review-pr', 'main'), ['/review-pr main']);
  assert.deepEqual(promptArgs('gemini', 'review-pr', ''), ['-i', '/review-pr']);
  assert.match(promptArgs('codex', 'review-pr', 'main')[0], /\.agents\/skills\/prompt-review-pr\/SKILL\.md con estos datos: main/);

  const root = tmpProject(['claude', 'copilot']);
  ops.addResource(root, 'root', 'agent', 'architect');
  ops.addResource(root, 'root', 'prompt', 'review-pr');
  ops.addResource(root, 'root', 'mcp', 'context7');
  addMemory(root, 'root', { system: 'notes', name: 'notas' });
  install(root, 'root');
  assert.throws(() => agentInvocation(root, 'root', 'nadie', ''), /No existe el agente/);
  assert.throws(() => agentInvocation(root, 'root', 'architect', '', { assistant: 'gemini' }), /no está activo/);
  const inv = agentInvocation(root, 'root', 'architect', "it's ok", { assistant: 'copilot' });
  assert.deepEqual(inv.args.slice(0, 2), ['--additional-mcp-config', '@.copilot/mcp-config.json']);
  assert.equal(shellLine(inv, 'win32'), "& copilot --additional-mcp-config '@.copilot/mcp-config.json' --agent architect -i 'it''s ok'");
  assert.equal(shellLine({ command: 'claude', args: ['/x', "a'b"] }, 'linux'), "claude /x 'a'\\''b'");
  assert.deepEqual(listPrompts(root, 'root').map((p) => p.name), ['review-pr', 'notas-remember']);
  assert.deepEqual(promptInvocation(root, 'root', 'notas-remember', 'usamos pnpm').args, ['/notas-remember usamos pnpm']);
});

test('ediciones a mano en lo generado: se detectan y se guarda copia', () => {
  const root = tmpProject(['claude']);
  ops.addResource(root, 'root', 'agent', 'architect');
  install(root, 'root');
  assert.deepEqual(installedFiles(root, 'root').edited, []);
  fs.appendFileSync(rt(root, '.claude/agents/architect.md'), '\nCambio a mano\n');
  assert.deepEqual(installedFiles(root, 'root').edited, ['.claude/agents/architect.md']);
  const logs = [];
  install(root, 'root', { onLog: (level, msg) => logs.push([level, msg]) });
  assert.ok(logs.some(([l, m]) => l === 'warn' && /editado a mano/.test(m)));
  const backups = fs.readdirSync(rt(root, '.neco-backup'));
  assert.match(fs.readFileSync(path.join(rt(root, '.neco-backup'), backups[0], '.claude/agents/architect.md'), 'utf8'), /Cambio a mano/);
  assert.deepEqual(installedFiles(root, 'root').edited, []);
});

test('instalaciones antiguas (lista sin huellas) siguen funcionando', () => {
  const root = tmpProject(['claude']);
  install(root, 'root');
  fs.writeFileSync(rt(root, '.neco-generated.json'), JSON.stringify(['CLAUDE.md', 'AGENTS.md', 'viejo.md']));
  fs.writeFileSync(rt(root, 'viejo.md'), 'x');
  const r = install(root, 'root');
  assert.equal(r.removed, 1);
  assert.ok(!fs.existsSync(rt(root, 'viejo.md')));
});

test('doctor avisa de lo que falta', () => {
  const root = tmpProject(['claude']);
  const checks = doctor(root, 'root');
  assert.ok(checks.some((c) => c.area === 'runtime' && /sin instalar/.test(c.message)));
  assert.ok(checks.some((c) => c.area === 'docs' && c.level === 'info'));
});

test('planner integrado en .necodemicon/planner', { skip: !isBuilt() && 'planner sin compilar' }, async () => {
  const root = tmpProject(['claude']);
  assert.equal(hasPlanner(root), false);
  assert.equal(await initPlanner(root, 'demo'), true);
  assert.equal(await initPlanner(root, 'demo'), false);
  assert.ok(fs.existsSync(path.join(root, '.necodemicon', 'planner', 'necodemicon.yaml')));
  assert.deepEqual(plannerSummary(root), { available: true, initialized: true, total: 0, byStatus: {} });
});
