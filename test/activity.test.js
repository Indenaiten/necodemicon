// Actividad de la IA: el hook ligero (bin/neco-hook.js), el estado en vivo para la oficina, lo que se genera para
// cada asistente y la atribución del código (IA o personas) a partir de git, con y sin Git AI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initProject, updateRaw, ROOT_WS } from '../src/manifest.js';
import { install } from '../src/install.js';
import { activityDir, dayOf, liveSessions, readActivity, toolKind, pruneActivity } from '../src/activity.js';
import { codeAttribution, countRanges, parseNote, aiName } from '../src/attribution.js';

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'neco-hook.js');

function tmpProject(assistants = ['claude', 'opencode', 'gemini', 'grok', 'codex', 'copilot']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-act-'));
  initProject(root, { name: 'demo', assistants });
  return root;
}
const hook = (cwd, assistant, event, input) => spawnSync(process.execPath, [HOOK, assistant, event], { cwd, input: input ? JSON.stringify(input) : '', encoding: 'utf8', env: { ...process.env, NECO_PROJECT: '' } });
const g = (cwd, ...args) => { const r = spawnSync('git', args, { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };

test('neco-hook apunta lo que hace el asistente, sin escribir nada ni fallar nunca', () => {
  const root = tmpProject();
  const sub = path.join(root, 'workspace');
  fs.mkdirSync(sub, { recursive: true });
  let r = hook(sub, 'claude', 'session-start', { session_id: 'abc', source: 'startup', cwd: sub });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '', 'nada en stdout: el asistente lo leería como respuesta del hook');
  hook(sub, 'claude', 'prompt-submit', { session_id: 'abc', prompt: 'Añade el login', cwd: sub });
  hook(sub, 'claude', 'pre-tool', { session_id: 'abc', tool_name: 'Edit', tool_input: { file_path: 'src/login.js', old_string: 'x'.repeat(5000) }, cwd: sub });
  const { items, total } = readActivity(root, { days: 1 });
  assert.equal(total, 3);
  assert.deepEqual(items.map((e) => e.event), ['tool', 'prompt', 'session-start']);
  assert.equal(items[0].target, 'src/login.js', 'solo un resumen, nunca el contenido');
  assert.equal(items[1].text, 'Añade el login');
  assert.ok(fs.existsSync(path.join(activityDir(root), `${dayOf()}.jsonl`)));

  // Fuera de un proyecto o con datos rotos: sale bien y no escribe.
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-fuera-'));
  r = spawnSync(process.execPath, [HOOK, 'claude', 'pre-tool'], { cwd: out, input: '{roto', encoding: 'utf8', env: { ...process.env, NECO_PROJECT: '' } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout + r.stderr, '');
  assert.ok(!fs.existsSync(path.join(out, '.necodemicon')));
  // Las búsquedas y los filtros
  assert.equal(readActivity(root, { days: 1, q: 'login' }).total, 2);
  assert.equal(readActivity(root, { days: 1, event: 'tool' }).total, 1);
});

test('neco-hook entiende a Codex y a Copilot, también cuando Copilot lanza los hooks de Claude', () => {
  const root = tmpProject();
  hook(root, 'codex', 'pre-tool', { session_id: 'c1', tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Update File: src/a.js\n+x\n*** Add File: b.js\n+y\n*** End Patch' }, cwd: root });
  hook(root, 'codex', 'notification', { session_id: 'c1', tool_name: 'Bash', tool_input: { command: 'npm test' }, cwd: root });
  hook(root, 'copilot', 'pre-tool', { sessionId: 'p1', timestamp: 1, toolName: 'edit', toolArgs: JSON.stringify({ path: 'c.js' }), cwd: root });
  const r = spawnSync(process.execPath, [HOOK, 'claude', 'prompt-submit'], { cwd: root, input: JSON.stringify({ session_id: 'p1', timestamp: '2026-01-01T00:00:00Z', prompt: 'hola', cwd: root }), encoding: 'utf8', env: { ...process.env, NECO_PROJECT: '', COPILOT_CLI: '1' } });
  assert.equal(r.status, 0);
  const got = readActivity(root, { days: 1 }).items.reverse().map((e) => [e.assistant, e.session, e.event, e.target || null, e.text || null]);
  assert.deepEqual(got, [['codex', 'c1', 'tool', 'src/a.js, b.js', null], ['codex', 'c1', 'waiting', 'npm test', 'Permiso para Bash'], ['copilot', 'p1', 'tool', 'c.js', null], ['copilot', 'p1', 'prompt', null, 'hola']]);
});

test('oficina: cada sesión con su estado según su último evento', () => {
  const root = tmpProject();
  const dir = activityDir(root);
  fs.mkdirSync(dir, { recursive: true });
  const now = Date.parse('2026-12-22T12:00:00Z');
  const at = (min) => new Date(now - min * 60e3).toISOString();
  const lines = [
    { at: at(20), assistant: 'claude', session: 'a', event: 'session-start' },
    { at: at(19), assistant: 'claude', session: 'a', event: 'prompt', text: 'Arregla el test' },
    { at: at(1), assistant: 'claude', session: 'a', event: 'tool', tool: 'Bash', target: 'npm test' },
    { at: at(3), assistant: 'gemini', session: 'b', event: 'tool', tool: 'write_file', target: 'a.js' },
    { at: at(2), assistant: 'gemini', session: 'b', event: 'waiting', text: 'Permiso para run_shell_command' },
    { at: at(8), assistant: 'opencode', session: 'c', event: 'turn-end' },
    { at: at(5), assistant: 'grok', session: 'd', event: 'session-end' },
    { at: at(90), assistant: 'claude', session: 'viejo', event: 'tool', tool: 'Read' },
  ];
  fs.writeFileSync(path.join(dir, `${dayOf(new Date(now))}.jsonl`), lines.map((l) => JSON.stringify({ by: 'ai', ...l })).join('\n') + '\n');
  const live = liveSessions(root, { now });
  const by = Object.fromEntries(live.map((s) => [s.assistant, s]));
  assert.deepEqual(Object.keys(by).sort(), ['claude', 'gemini', 'opencode'], 'sin la sesión cerrada ni la de hace hora y media');
  assert.deepEqual([by.claude.state, by.claude.kind, by.claude.target, by.claude.prompt, by.claude.tools], ['working', 'run', 'npm test', 'Arregla el test', 1]);
  assert.deepEqual([by.gemini.state, by.gemini.text], ['waiting', 'Permiso para run_shell_command']);
  assert.equal(by.opencode.state, 'idle');
  assert.deepEqual(['Edit', 'write_file', 'Read', 'grep', 'Bash', 'run_shell_command', 'WebFetch', 'Task', 'mcp__necodemicon__git_log'].map(toolKind), ['write', 'write', 'read', 'read', 'run', 'run', 'web', 'delegate', 'mcp']);
  // Lo que se añade después se lee sin releer el fichero entero.
  fs.appendFileSync(path.join(dir, `${dayOf(new Date(now))}.jsonl`), `${JSON.stringify({ at: at(0.5), by: 'ai', assistant: 'opencode', session: 'c', event: 'tool', tool: 'read' })}\n`);
  assert.equal(liveSessions(root, { now }).find((s) => s.assistant === 'opencode').kind, 'read');
  // Limpieza de días viejos
  fs.writeFileSync(path.join(dir, '2020-01-01.jsonl'), '{}\n');
  assert.equal(pruneActivity(root), 1);
});

test('los hooks de actividad se generan para cada asistente y se pueden quitar', () => {
  const root = tmpProject();
  install(root, ROOT_WS);
  const rt = (rel) => fs.readFileSync(path.join(root, 'workspace', rel), 'utf8');
  const claude = JSON.parse(rt('.claude/settings.json')).hooks;
  const cmd = process.platform === 'win32' ? 'neco-hook.cmd' : 'neco-hook';
  assert.equal(claude.PreToolUse[0].hooks[0].command, `${cmd} claude pre-tool`);
  assert.ok(claude.SessionStart && claude.UserPromptSubmit && claude.Notification && claude.Stop && claude.SessionEnd);
  assert.ok(!claude.PostToolUse, 'sin post-tool: el asistente espera la mitad');
  assert.equal(JSON.parse(rt('.gemini/settings.json')).hooks.BeforeTool[0].hooks[0].command, `${cmd} gemini pre-tool`);
  const codex = JSON.parse(rt('.codex/hooks.json')).hooks;
  assert.equal(codex.PermissionRequest[0].hooks[0].command, `${cmd} codex notification`);
  // Copilot lee los de Claude: con Claude activo no se repiten.
  assert.ok(!fs.existsSync(path.join(root, 'workspace', '.github', 'hooks')));
  const plugin = rt('.opencode/plugins/neco-hooks.js');
  assert.match(plugin, /activity\('tool'/);
  assert.match(plugin, /appendFileSync/, 'OpenCode escribe desde dentro, sin lanzar procesos');
  // El plugin generado es JavaScript válido.
  const check = spawnSync(process.execPath, ['--check', path.join(root, 'workspace', '.opencode', 'plugins', 'neco-hooks.js')], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);

  updateRaw(root, ROOT_WS, (m) => { m.activity = false; });
  install(root, ROOT_WS);
  assert.ok(!JSON.parse(rt('.claude/settings.json')).hooks?.PreToolUse, 'activity: false los quita');
  assert.ok(!fs.existsSync(path.join(root, 'workspace', '.opencode', 'plugins', 'neco-hooks.js')));
});

test('notas de Git AI: rangos, sesiones y modelos', () => {
  assert.equal(countRanges('1-10,15-20,25'), 17);
  assert.equal(countRanges('3'), 1);
  const note = 'src/a.js\n  s_0123456789abcd::t_0123456789abcd 1-10,12\n  h_0123456789abcd 11\nsrc/b.js\n  s_fedcba98765432 1-3\n---\n'
    + JSON.stringify({ schema_version: 'authorship/3.0.0', sessions: { s_0123456789abcd: { agent_id: { tool: 'claude', id: 'x', model: 'claude-opus-5-5' } }, s_fedcba98765432: { agent_id: { tool: 'cursor', id: 'y', model: 'gpt-5' } } } });
  const p = parseNote(note);
  assert.equal(p.total, 14);
  assert.deepEqual(p.files, { 'src/a.js': 11, 'src/b.js': 3 });
  assert.deepEqual(p.by, { 'claude::claude-opus-5-5': 11, 'cursor::gpt-5': 3 });
  assert.equal(aiName('Claude Opus 5.5 <noreply@anthropic.com>'), 'claude');
  assert.equal(aiName('Copilot <175728472+Copilot@users.noreply.github.com>'), 'copilot');
  assert.equal(aiName('Ana García <ana@empresa.com>'), null);
});

test('atribución del código: Git AI exacto, coautoría estimada y personas', async () => {
  const root = tmpProject(['claude']);
  g(root, 'init', '-q');
  g(root, 'config', 'user.name', 'Ana');
  g(root, 'config', 'user.email', 'ana@example.com');
  const write = (f, n) => fs.writeFileSync(path.join(root, f), Array.from({ length: n }, (_, i) => `linea ${i}`).join('\n') + '\n');
  write('humano.txt', 5);
  g(root, 'add', 'humano.txt');
  g(root, 'commit', '-q', '-m', 'feat: a mano');
  write('ia.txt', 10);
  g(root, 'add', 'ia.txt');
  g(root, 'commit', '-q', '-m', 'feat: con Claude', '-m', 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>');
  write('mixto.txt', 20);
  g(root, 'add', 'mixto.txt');
  g(root, 'commit', '-q', '-m', 'feat: mitad y mitad');
  const note = `mixto.txt\n  s_0123456789abcd::t_0123456789abcd 1-12\n---\n${JSON.stringify({ sessions: { s_0123456789abcd: { agent_id: { tool: 'cursor', model: 'gpt-5' } } } })}`;
  g(root, 'notes', '--ref=ai', 'add', '-m', note, 'HEAD');

  const a = await codeAttribution(root, { days: 30 });
  assert.equal(a.notes, true);
  assert.deepEqual([a.total.added, a.total.ai, a.total.human, a.total.exact, a.total.estimated, a.total.aiCommits], [35, 22, 13, 12, 10, 2]);
  assert.equal(a.byAssistant.claude.lines, 10);
  assert.deepEqual([a.byAssistant.cursor.lines, a.byAssistant.cursor.models], [12, { 'gpt-5': 12 }]);
  assert.deepEqual(a.commits.map((c) => c.source), ['git-ai', 'coauthor', 'human']);
  assert.deepEqual(a.byAuthor.Ana, { ai: 22, human: 13, commits: 3 });
  assert.deepEqual(a.files.map((f) => f.file), ['mixto.txt', 'ia.txt']);
  // Sin notas de Git AI también funciona (y sin avisos de git).
  g(root, 'update-ref', '-d', 'refs/notes/ai');
  const b = await codeAttribution(root, { days: 30 });
  assert.deepEqual([b.notes, b.total.ai, b.commits[0].source], [false, 10, 'human']);
});
