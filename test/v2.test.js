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
import { listComponents, testComponent, getComponent } from '../src/components.js';
import { use as useComponent } from '../src/catalog.js';
import { agentArgs, promptArgs, agentInvocation, promptInvocation, listPrompts, shellLine } from '../src/launch.js';
import { doctor } from '../src/doctor.js';
import { isBuilt, initPlanner, plannerSummary, hasPlanner } from '../src/planner.js';

function tmpProject(assistants) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-v2-'));
  initProject(root, { name: 'demo', assistants });
  return root;
}
const rt = (root, rel = '') => path.join(root, 'workspace', 'main', rel);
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

test('la memoria de hechos recién creada no tiene avisos', () => {
  const root = tmpProject(['claude']);
  addMemory(root, 'root', { system: 'facts' });
  assert.deepEqual(getSystem('facts').lint(findStore(root, loadManifest(root, 'root'), 'hechos')), []);
});

test('invocaciones de agentes y prompts por asistente', () => {
  assert.deepEqual(agentArgs('claude', 'architect', 'revisa'), ['--agent', 'architect', 'revisa']);
  assert.deepEqual(agentArgs('opencode', 'architect', 'revisa'), ['--prompt', 'Usa el agente «architect» para esta tarea: revisa']);
  assert.deepEqual(promptArgs('opencode', 'review-pr', ''), ['--prompt', 'Sigue las instrucciones de .opencode/commands/review-pr.md.']);
  assert.deepEqual(agentArgs('copilot', 'architect', ''), ['--agent', 'architect']);
  assert.match(agentArgs('codex', 'architect', 'revisa')[0], /agente «architect».*revisa/);
  assert.deepEqual(promptArgs('claude', 'review-pr', 'main'), ['/review-pr main']);
  assert.deepEqual(promptArgs('gemini', 'review-pr', ''), ['-i', '/review-pr']);
  assert.match(promptArgs('codex', 'review-pr', 'main')[0], /\.agents\/skills\/prompt-review-pr\/SKILL\.md con estos datos: main/);

  const root = tmpProject(['claude', 'copilot']);
  ops.addResource(root, 'root', 'agent', 'architect');
  ops.addResource(root, 'root', 'prompt', 'review-pr');
  ops.addResource(root, 'root', 'mcp', 'context7');
  addMemory(root, 'root', { system: 'notes' });
  install(root, 'root');
  assert.throws(() => agentInvocation(root, 'root', 'nadie', ''), /No existe el agente/);
  assert.throws(() => agentInvocation(root, 'root', 'architect', '', { assistant: 'gemini' }), /no está activo/);
  const inv = agentInvocation(root, 'root', 'architect', "it's ok", { assistant: 'copilot' });
  // --add-dir: arranca en runtimes/<ws>, pero el código está en la carpeta del proyecto.
  assert.deepEqual(inv.args.slice(0, 4), ['--add-dir', '../..', '--additional-mcp-config', '@.copilot/mcp-config.json']);
  assert.equal(shellLine(inv, 'win32'), "& copilot --add-dir ../.. --additional-mcp-config '@.copilot/mcp-config.json' --agent architect -i 'it''s ok'");
  assert.equal(shellLine({ command: 'claude', args: ['/x', "a'b"] }, 'linux'), "claude /x 'a'\\''b'");
  // PowerShell 5 no escapa las comillas dobles ni la barra final al llamar a un programa.
  assert.equal(shellLine({ command: 'x', args: ['di "hola"', 'C:\\a b\\'] }, 'win32'), String.raw`& x 'di \"hola\"' 'C:\a b\\'`);
  assert.deepEqual(listPrompts(root, 'root').map((p) => p.name), ['review-pr', 'notes-remember']);
  assert.deepEqual(promptInvocation(root, 'root', 'notes-remember', 'usamos pnpm').args, ['/notes-remember usamos pnpm']);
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

test('doctor avisa de lo que falta', async () => {
  const root = tmpProject(['claude']);
  const checks = await doctor(root, 'root');
  assert.ok(checks.some((c) => c.area === 'runtime' && /no está generada/.test(c.message) && c.action.type === 'apply'));
  assert.ok(checks.some((c) => c.area === 'docs' && c.level === 'info'));
});

test('planner integrado en .necodemicon/planner', { skip: !isBuilt() && 'planner sin compilar' }, async () => {
  const root = tmpProject(['claude']);
  assert.equal(hasPlanner(root), false);
  assert.equal(await initPlanner(root, 'demo'), true);
  assert.equal(await initPlanner(root, 'demo'), false);
  assert.ok(fs.existsSync(path.join(root, 'planner', 'necodemicon.yaml')));
  const s = plannerSummary(root);
  assert.deepEqual([s.available, s.initialized, s.total, s.todo, s.doing, s.done], [true, true, 0, 0, 0, 0]);
  assert.ok(s.statuses.length >= 3 && s.statuses.every((x) => x.name && x.category && x.count === 0));
});

test('sesiones de IA enlazadas a un ticket', { skip: !isBuilt() && 'planner sin compilar' }, async () => {
  const { execFileSync } = await import('node:child_process');
  const { startSession, endSession, listSessions } = await import('../src/sessions.js');
  const { plannerDir } = await import('../src/planner.js');
  const { DIST } = await import('../src/planner.js');
  const { pathToFileURL } = await import('node:url');
  const root = tmpProject(['claude', 'opencode']);
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: root });
  g('init', '-q');
  ops.addResource(root, 'root', 'agent', 'architect');
  install(root, 'root');
  await initPlanner(root, 'demo');
  const { Project } = await import(pathToFileURL(path.join(DIST, 'store.js')).href);
  const issue = new Project(plannerDir(root)).create({ title: 'Pantalla de pago' }).id;

  const dry = await startSession(root, 'root', { issue, assistant: 'claude', dryRun: true });
  assert.equal(listSessions(root).length, 0, 'el ensayo no deja rastro');
  assert.match(dry.inv.args.at(-1), new RegExp(`ticket ${issue} «Pantalla de pago»`));

  // Un «claude» falso en el PATH para recorrer el flujo real.
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-bin-'));
  fs.writeFileSync(path.join(bin, process.platform === 'win32' ? 'claude.cmd' : 'claude'), process.platform === 'win32' ? '@exit /b 0\r\n' : '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const PATH = process.env.PATH;
  process.env.PATH = bin + path.delimiter + PATH;
  let res;
  try { res = await startSession(root, 'root', { issue, assistant: 'claude', agent: 'architect', task: 'empieza por los tests' }); } finally { process.env.PATH = PATH; }
  const { session, inv, env } = res;
  assert.equal(env.NECO_ISSUE, issue);
  assert.equal(env.NECO_AGENT, 'Claude Code');
  assert.equal(inv.args[0], '--session-id');
  assert.match(session.resume, /^claude --resume [0-9a-f-]{36}$/);
  assert.deepEqual(inv.args.slice(2, 4), ['--agent', 'architect']);
  let p = new Project(plannerDir(root));
  const cfg = p.config();
  assert.equal(cfg.statuses.find((s) => s.id === p.issue(issue).status).category, 'doing');
  const started = p.comments(issue).at(-1);
  assert.match(started.body, /Sesión de IA iniciada\*\* con Claude Code · agente `architect`/);
  assert.equal(started.agent, 'Claude Code');

  fs.writeFileSync(path.join(root, 'pago.js'), 'export {}\n');
  g('add', 'pago.js');
  g('commit', '-qm', 'feat: pantalla de pago');
  const s = await endSession(root, session.id, { code: 0 });
  assert.equal(s.minutes, 1);
  assert.deepEqual(s.commits.map((c) => c.subject), ['feat: pantalla de pago']);
  p = new Project(plannerDir(root));
  const work = p.comments(issue).at(-1);
  assert.equal(work.kind, 'work');
  assert.equal(work.minutes, 1);
  assert.match(work.body, /feat: pantalla de pago/);
  assert.equal((await endSession(root, session.id)).ended, s.ended, 'cerrar dos veces no duplica');
  assert.equal(listSessions(root, { issue })[0].commits.length, 1);

  const oc = await startSession(root, 'root', { issue, assistant: 'opencode', dryRun: true });
  assert.equal(oc.inv.args[0], '--session');
  assert.match(oc.session.resume, /^opencode --session ses_[0-9a-f]{16}$/);
  await assert.rejects(startSession(root, 'root', { issue: 'NADA-1', assistant: 'claude' }), /No existe el ticket/);
});

test('el planner servido por Necodemicon ofrece la IA', { skip: !isBuilt() && 'planner sin compilar' }, async () => {
  const { servePlanner } = await import('../src/planner.js');
  const root = tmpProject(['claude']);
  ops.addResource(root, 'root', 'agent', 'architect');
  await initPlanner(root, 'demo');
  let asked = null;
  const { server, url } = await servePlanner(root, { onWork: (b) => { asked = b; return { ok: true, terminal: 'abc' }; } });
  try {
    const info = await (await fetch(url + 'api/ai')).json();
    assert.deepEqual(info.assistants.map((a) => a.id), ['claude']);
    assert.deepEqual(info.agents.map((a) => a.name), ['architect']);
    const bad = await fetch(url + 'api/ai/work', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ issue: 'NADA-9' }) });
    assert.equal(bad.status, 400);
    // En el dashboard, la sesión se abre en su terminal y no en otra ventana.
    const { createTicket } = await import('../src/planner.js');
    const { id } = await createTicket(root, { title: 'Uno' });
    const work = await fetch(url + 'api/ai/work', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ issue: id, assistant: 'claude' }) });
    assert.deepEqual([await work.json(), asked.issue, asked.assistant], [{ ok: true, terminal: 'abc' }, id, 'claude']);
    assert.match((await fetch(url)).headers.get('content-security-policy'), /frame-ancestors 'self' http:\/\/127\.0\.0\.1:\*/, 'el dashboard lo muestra dentro');
  } finally { server.closeAllConnections(); server.close(); }
});

test('workspaces: todos tienen un icono, y se puede cambiar por otro o por una imagen', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { createWorkspace, initProject } = await import('../src/manifest.js'), L = await import('../src/workspace-look.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-look-'));
  try {
    initProject(root, { name: 'Demo', assistants: ['claude'] });
    createWorkspace(root, 'backend', { description: 'La API' });
    const looks = L.workspaceLooks(root);
    assert.deepEqual([looks.root.icon, looks.root.custom, looks.backend.description, !!looks.backend.icon], ['home', false, 'La API', true]);
    const png = `data:image/png;base64,${Buffer.from('x').toString('base64')}`;
    const r = L.saveWorkspaceLook(root, 'root', { icon: 'bolt', color: '#112233', image: png });
    assert.ok(r.image && r.custom && r.icon === 'bolt' && L.workspaceImage(root, 'root').endsWith('image.png'));
    assert.deepEqual(L.saveWorkspaceLook(root, 'root', { reset: true }), looks.root);
    assert.throws(() => L.saveWorkspaceLook(root, 'root', { icon: '../x' }), /Icono/);
    assert.throws(() => L.saveWorkspaceLook(root, 'backend', { image: 'data:text/html;base64,AAAA' }), /imagen/);
    assert.equal(L.workspaceImage(root, '../..'), null);
    assert.throws(() => L.saveWorkspaceLook(root, 'nada', {}), /No existe/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
