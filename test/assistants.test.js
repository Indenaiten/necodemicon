// Asistentes añadidos en la 2.x: Grok Build, Kilo Code, Kiro CLI, Kimi Code, Mistral Vibe, Muse Code y OpenHarness.
// Lo que generan se comprueba con instantáneas en generators.test.js; aquí, cómo se lanzan, se instalan y comparten ficheros.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject, updateRaw, ASSISTANT_IDS } from '../src/manifest.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';
import { ASSISTANTS, launchSpec, SHARED_SKILLS } from '../src/assistants.js';
import { agentArgs, agentTyped, promptArgs, promptTyped, textArgs, typedText, TYPED, shellLine } from '../src/launch.js';
import { headlessArgs } from '../src/headless.js';
import { HARNESS_PACKAGES, installSpec, installCommand, missingRequirement, refreshPath } from '../src/harness.js';
import { grokPermissions, vibePermissions, resolvePermissions } from '../src/permissions.js';

const NEW = ['grok', 'kilo', 'kiro', 'kimi', 'vibe', 'muse', 'openharness'];

test('asistentes nuevos: registrados en el manifiesto, con instalador y forma de arrancar', () => {
  for (const id of NEW) {
    assert.ok(ASSISTANT_IDS.includes(id), id);
    assert.ok(ASSISTANTS[id]?.generate, `${id} sin generador`);
    assert.ok(HARNESS_PACKAGES[id]?.docs, `${id} sin documentación`);
  }
  assert.deepEqual(Object.keys(ASSISTANTS), ASSISTANT_IDS, 'mismo orden en el dashboard y en la CLI');
  // OpenHarness: en PowerShell «oh» es Out-Host.
  assert.equal(ASSISTANTS.openharness.command, process.platform === 'win32' ? 'openh' : 'oh');
});

test('asistentes nuevos: primer mensaje, agentes y prompts', () => {
  assert.deepEqual(textArgs('grok', 'hola'), ['hola']);
  assert.deepEqual(textArgs('kiro', 'hola'), ['hola']);
  assert.deepEqual(textArgs('kilo', 'hola'), ['--prompt', 'hola']);
  // Los que no lo aceptan al arrancar: nada en los argumentos y el texto se escribe en su terminal.
  for (const id of TYPED) {
    assert.deepEqual(textArgs(id, 'hola'), [], id);
    assert.equal(typedText(id, 'hola'), 'hola', id);
  }
  assert.equal(typedText('claude', 'hola'), null);
  assert.deepEqual(agentArgs('kilo', 'architect', 'revisa'), ['--agent', 'architect', '--prompt', 'revisa']);
  assert.deepEqual(agentArgs('kiro', 'architect', 'revisa'), ['--agent', 'architect', 'revisa']);
  assert.deepEqual(agentArgs('kimi', 'architect', 'revisa'), ['--agent', 'architect']);
  assert.equal(agentTyped('kimi', 'architect', 'revisa'), 'revisa');
  assert.match(agentTyped('vibe', 'architect', 'revisa'), /agente «architect».*revisa/);
  assert.match(agentArgs('grok', 'architect', 'revisa')[0], /agente «architect».*revisa/);
  assert.deepEqual(promptArgs('kilo', 'review-pr', 'main'), ['--prompt', 'Sigue las instrucciones de .kilo/commands/review-pr.md con estos datos: main']);
  assert.match(promptArgs('grok', 'review-pr', '')[0], /\.grok\/skills\/prompt-review-pr\/SKILL\.md\.$/);
  assert.match(promptArgs('kiro', 'review-pr', '')[0], /\.kiro\/prompts\/review-pr\.md/);
  assert.deepEqual(promptArgs('muse', 'review-pr', 'x'), []);
  assert.match(promptTyped('muse', 'review-pr', 'x'), /\.agents\/skills\/prompt-review-pr\/SKILL\.md con estos datos: x/);
  assert.equal(promptTyped('claude', 'review-pr', 'x'), null);
});

test('asistentes nuevos: sin interfaz (neco review y eval)', () => {
  assert.deepEqual(headlessArgs('grok', 'x', { auto: true }), ['-p', 'x', '--always-approve']);
  assert.deepEqual(headlessArgs('kilo', 'x', { auto: true, agent: 'qa' }), ['run', '--auto', '--agent', 'qa', 'x']);
  assert.deepEqual(headlessArgs('kiro', 'x', { auto: true }), ['--no-interactive', '--trust-all-tools', 'x']);
  assert.deepEqual(headlessArgs('kimi', 'x'), ['-p', 'x']);
  assert.deepEqual(headlessArgs('vibe', 'x', { auto: true }), ['--prompt', 'x', '--trust', '--auto-approve']);
  assert.deepEqual(headlessArgs('muse', 'x', { auto: true }), ['exec', '--disable-approval', 'x']);
  assert.deepEqual(headlessArgs('openharness', 'x', { auto: true }), ['-p', 'x', '--permission-mode', 'auto']);
  // Sin agente propio en modo -p: se le pide en el texto.
  assert.match(headlessArgs('muse', 'x', { agent: 'qa' }).at(-1), /agente «qa»/);
});

test('instalación: npm, instaladores oficiales y lo que no se puede desde aquí', () => {
  const win = process.platform === 'win32';
  assert.equal(installSpec('kilo').line, 'npm install -g @kilocode/cli@latest');
  assert.equal(installSpec('kilo', 'uninstall').line, 'npm uninstall -g @kilocode/cli');
  assert.match(installSpec('grok').line, win ? /irm https:\/\/x\.ai\/cli\/install\.ps1 \| iex/ : /curl -fsSL https:\/\/x\.ai\/cli\/install\.sh \| bash/);
  assert.equal(installSpec('grok').ps, win);
  assert.equal(installSpec('grok', 'update').line, 'grok update');
  // Sin forma documentada de desinstalarlo: el dashboard no lo ofrece.
  assert.equal(installSpec('grok', 'uninstall'), null);
  assert.equal(installSpec('muse', 'uninstall'), null);
  // Muse no tiene «update» propio: se vuelve a pasar el instalador.
  assert.equal(installSpec('muse', 'update').line, installSpec('muse').line);
  assert.match(installSpec('vibe').line, win ? /uv tool install --python 3\.14 mistral-vibe/ : /mistral\.ai\/vibe\/install\.sh/);
  assert.equal(installSpec('vibe', 'uninstall').line, 'uv tool uninstall mistral-vibe');
  if (win) {
    assert.equal(installSpec('kiro'), null, 'Kiro no documenta un instalador para Windows');
    assert.match(installCommand('kiro'), /kiro\.dev\/downloads/);
  } else assert.match(installSpec('kiro').line, /cli\.kiro\.dev\/install/);
  // Kimi Code pide Node 22.19.
  const [major, minor] = process.versions.node.split('.').map(Number);
  assert.equal(!!missingRequirement('kimi'), major < 22 || (major === 22 && minor < 19));
  assert.equal(missingRequirement('claude'), null);
  refreshPath([]);
  assert.deepEqual(refreshPath([]), [], 'una segunda vez no añade nada');
});

test('permisos de Grok Build y Mistral Vibe', () => {
  const p = resolvePermissions({ profile: 'strict', allow: ['shell:npm test', 'web:example.com'], deny: ['shell:rm -rf', 'mcp:stripe', 'edit'] });
  const g = grokPermissions(p, { deny: ['Read(**/.env)'] });
  assert.deepEqual(g.permission.allow, ['Bash(npm test*)', 'WebFetch(domain:example.com)']);
  assert.deepEqual(g.permission.deny, ['Read(**/.env)', 'Bash(rm -rf*)', 'MCPTool(stripe__*)', 'Edit', 'Write']);
  assert.deepEqual(g.permission.ask, ['Bash', 'WebFetch', 'WebSearch']);
  assert.equal(g.mode, null);
  assert.equal(grokPermissions(resolvePermissions('open')).mode, 'always-approve');
  const warns = [];
  const v = vibePermissions(resolvePermissions({ profile: 'open', allow: ['shell:npm test'], deny: ['edit', 'shell:rm -rf', 'web'] }), (w) => warns.push(w));
  assert.equal(v.policy, 'auto-approve');
  assert.deepEqual(v.bash, { allowlist_extra: ['npm test'] });
  assert.deepEqual(v.disabled, ['edit', 'write_file']);
  assert.equal(warns.length, 2, warns.join(' | '));
});

test('skills compartidas en .agents/skills, roles en AGENTS.md y primer mensaje en la terminal', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-asst-'));
  try {
    initProject(root, { name: 'multi', assistants: ['opencode', 'kimi', 'vibe', 'muse'] });
    for (const [kind, name] of [['agent', 'architect'], ['prompt', 'review-pr'], ['skill', 'write-tests'], ['mcp', 'context7']]) ops.addResource(root, 'root', kind, name);
    updateRaw(root, 'root', (m) => { m.permissions = { profile: 'open' }; });
    install(root, 'root', { skipRepos: true });
    const rt = path.join(root, 'workspace', 'main');
    const has = (rel) => fs.existsSync(path.join(rt, rel));
    // Una sola copia, en .agents/skills, para todos los que la leen (también OpenCode).
    assert.ok(has('.agents/skills/write-tests/SKILL.md'));
    assert.ok(has('.agents/skills/prompt-review-pr/SKILL.md'));
    assert.ok(!has('.opencode/skills'), 'OpenCode lee .agents/skills: no se duplica');
    assert.ok(SHARED_SKILLS.includes('kimi') && !SHARED_SKILLS.includes('grok'));
    // Vibe no tiene subagentes de proyecto: AGENTS.md le enumera los roles.
    assert.ok(has('.agents/roles/architect.md'));
    assert.match(fs.readFileSync(path.join(rt, 'AGENTS.md'), 'utf8'), /\*\*architect\*\* \(`\.agents\/roles\/architect\.md`\)/);
    assert.ok(has('.agents/agents/architect.md'), 'Muse sí tiene subagentes');
    assert.ok(has('.kimi-code/mcp.json') && has('.vibe/config.toml'));
    // Perfil «Sin preguntas»: argumentos al lanzarlo, salvo sin interfaz (Kimi no admite --yolo con -p).
    assert.ok(launchSpec('kimi', rt).args.includes('--yolo'));
    assert.ok(!launchSpec('kimi', rt, { headless: true }).args.includes('--yolo'));
    assert.deepEqual(launchSpec('muse', rt).args, ['--disable-approval']);
    // Kimi y Vibe trabajan en la carpeta del proyecto con --add-dir.
    assert.deepEqual(launchSpec('vibe', rt).args, ['--add-dir', '../..']);
    assert.equal(shellLine({ command: 'kimi', args: launchSpec('kimi', rt).args }, 'linux'), 'kimi --add-dir ../.. --yolo');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
