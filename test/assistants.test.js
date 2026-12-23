// Los asistentes: cómo se lanzan, se instalan y qué se les genera. El contenido exacto lo comprueban las instantáneas de
// generators.test.js; aquí, lo que es distinto en cada uno.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject, loadManifest, updateRaw, ASSISTANT_IDS, OLD_ASSISTANTS } from '../src/manifest.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';
import { ASSISTANTS, launchSpec } from '../src/assistants.js';
import { agentArgs, promptArgs, textArgs, shellLine } from '../src/launch.js';
import { headlessArgs } from '../src/headless.js';
import { HARNESS_PACKAGES, installSpec, refreshPath } from '../src/harness.js';
import { grokPermissions, resolvePermissions } from '../src/permissions.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'neco-asst-'));

test('cada asistente está en el manifiesto, con generador, instalador y formas de arrancar', () => {
  assert.deepEqual(Object.keys(ASSISTANTS), ASSISTANT_IDS, 'mismo orden en el dashboard y en la CLI');
  for (const id of ASSISTANT_IDS) {
    assert.ok(ASSISTANTS[id].generate && HARNESS_PACKAGES[id]?.docs && installSpec(id)?.line, id);
    assert.ok(textArgs(id, 'hola').includes('hola'), `${id}: primer mensaje`);
    assert.ok(headlessArgs(id, 'hola').includes('hola'), `${id}: sin interfaz`);
    assert.match([...agentArgs(id, 'architect', 'revisa')].join(' '), /architect.*revisa/, `${id}: con un agente`);
    assert.match(promptArgs(id, 'review-pr', 'main').join(' '), /review-pr.*main/, `${id}: con un prompt`);
  }
  assert.throws(() => textArgs('muse', 'x'), /desconocido/);
});

test('sin interfaz (neco review y eval) y con agente', () => {
  assert.deepEqual(headlessArgs('grok', 'x', { auto: true }), ['-p', 'x', '--always-approve']);
  assert.deepEqual(headlessArgs('copilot', 'x', { auto: true, agent: 'qa' }), ['-p', 'x', '--agent', 'qa', '--allow-all-tools']);
  // Sin agente propio en ese modo: se le pide en el texto.
  assert.match(headlessArgs('codex', 'x', { agent: 'qa' }).at(-1), /agente «qa»/);
  assert.match(promptArgs('grok', 'review-pr', '')[0], /\.grok\/skills\/prompt-review-pr\/SKILL\.md\.$/);
});

test('instalación: npm, instalador oficial y lo que no se puede desde aquí', () => {
  const win = process.platform === 'win32';
  assert.equal(installSpec('codex').line, 'npm install -g @openai/codex@latest');
  assert.equal(installSpec('codex', 'uninstall').line, 'npm uninstall -g @openai/codex');
  assert.match(installSpec('grok').line, win ? /irm https:\/\/x\.ai\/cli\/install\.ps1 \| iex/ : /curl -fsSL https:\/\/x\.ai\/cli\/install\.sh \| bash/);
  assert.equal(installSpec('grok').ps, win);
  assert.equal(installSpec('grok', 'update').line, 'grok update');
  assert.equal(installSpec('grok', 'uninstall'), null, 'sin forma documentada: el dashboard no lo ofrece');
  refreshPath([]);
  assert.deepEqual(refreshPath([]), [], 'una segunda vez no añade nada');
});

test('permisos de Grok Build', () => {
  const p = resolvePermissions({ profile: 'strict', allow: ['shell:npm test', 'web:example.com'], deny: ['shell:rm -rf', 'mcp:stripe', 'edit'] });
  const g = grokPermissions(p, { deny: ['Read(**/.env)'] });
  assert.deepEqual(g.permission.allow, ['Bash(npm test*)', 'WebFetch(domain:example.com)']);
  assert.deepEqual(g.permission.deny, ['Read(**/.env)', 'Bash(rm -rf*)', 'MCPTool(stripe__*)', 'Edit', 'Write']);
  assert.deepEqual(g.permission.ask, ['Bash', 'WebFetch', 'WebSearch']);
  assert.equal(g.mode, null);
  assert.equal(grokPermissions(resolvePermissions('open')).mode, 'always-approve');
});

test('Codex y Copilot: agentes, skills compartidas y hooks del proyecto', () => {
  const root = tmp();
  try {
    initProject(root, { name: 'multi', assistants: ['opencode', 'codex', 'copilot'] });
    for (const [kind, name] of [['agent', 'architect'], ['prompt', 'review-pr'], ['skill', 'write-tests'], ['mcp', 'context7']]) ops.addResource(root, 'root', kind, name);
    ops.newResource(root, 'root', 'hook', 'lint', {}); // tras editar, un echo
    install(root, 'root', { skipRepos: true });
    const rt = path.join(root, 'workspace'), has = (rel) => fs.existsSync(path.join(rt, rel)), read = (rel) => fs.readFileSync(path.join(rt, rel), 'utf8');
    // Una sola copia de las skills, en .agents/skills, para Codex y OpenCode.
    assert.ok(has('.agents/skills/write-tests/SKILL.md') && has('.agents/skills/prompt-review-pr/SKILL.md') && !has('.opencode/skills'));
    const agent = read('.codex/agents/architect.toml');
    assert.match(agent, /^name = "architect"\ndescription = ".+"\ndeveloper_instructions = '''/);
    assert.ok(!/Agentes especializados/.test(read('AGENTS.md')), 'todos tienen subagentes: no hace falta enumerarlos');
    assert.deepEqual(JSON.parse(read('.codex/hooks.json')).hooks.PostToolUse, [{ matcher: 'apply_patch', hooks: [{ type: 'command', command: 'echo "hook lint"' }] }]);
    const cp = JSON.parse(read('.github/hooks/necodemicon.json'));
    assert.equal(cp.version, 1);
    assert.deepEqual(cp.hooks.postToolUse, [{ type: 'command', matcher: 'edit|create', command: 'echo "hook lint"' }]);
    assert.match(cp.hooks.preToolUse[0].powershell, /copilot pre-tool; exit 0$/, 'si fallara, Copilot denegaría la herramienta');
    assert.deepEqual(launchSpec('codex', rt).args, ['--add-dir', '..']);
    assert.equal(shellLine({ command: 'codex', args: launchSpec('codex', rt).args }, 'linux'), 'codex --add-dir ..');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('un proyecto con asistentes que ya no están sigue con los demás, o con OpenCode', () => {
  const root = tmp();
  try {
    initProject(root, { name: 'viejo', assistants: ['claude'] });
    updateRaw(root, 'root', (m) => { m.assistants = ['muse', 'claude', 'kilo']; m.default = 'muse'; });
    let m = loadManifest(root);
    assert.deepEqual([m.assistants, m.default, m.gone], [['claude'], null, ['muse', 'kilo']]);
    updateRaw(root, 'root', (x) => { x.assistants = ['muse']; });
    m = loadManifest(root);
    assert.deepEqual([m.assistants, m.gone.map((id) => OLD_ASSISTANTS[id])], [['opencode'], ['Muse Code']]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
