// Ramas y PRs por ticket, uso y coste, permisos, evals, install incremental, asistente por defecto y novedades.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { initProject, loadManifest, defaultAssistant, updateRaw } from '../src/manifest.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';
import { branchName, ticketRepos, prepareBranches, getRecord, saveRecord, listRecords, allMerged, removeWorktrees, defaultBase, workDirFor } from '../src/branches.js';
import { claudeUsage, codexUsage, priceFor, estimateCost, pricing, summarize, usageLine } from '../src/usage.js';
import { resolvePermissions, claudePermissions, claudeAgentPermissions, opencodePermissions, codexPermissions, geminiPermissions, copilotArgs, isDefault } from '../src/permissions.js';
import { runCheck, newEval, loadEval, listEvals, compareEval } from '../src/evals.js';
import { buildChangelog } from '../src/changelog.js';
import { headlessArgs, parseClaudeJson } from '../src/headless.js';

const FIX = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), 'fixtures', 'usage');
const tmp = (p = 'neco-f-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const g = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
function gitRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  g(dir, 'init', '-q', '-b', 'main');
  g(dir, 'config', 'user.email', 't@t'); g(dir, 'config', 'user.name', 't'); g(dir, 'config', 'commit.gpgsign', 'false');
  fs.writeFileSync(path.join(dir, 'README.md'), '# x\n');
  g(dir, 'add', '.'); g(dir, 'commit', '-qm', 'chore: inicio');
  return dir;
}
function project(assistants) {
  const root = tmp();
  initProject(root, { name: 'demo', assistants });
  return root;
}

/* ---------- asistente por defecto ---------- */
test('proyecto nuevo: OpenCode y Claude, con OpenCode por defecto', () => {
  const root = project();
  const m = loadManifest(root, 'root');
  assert.deepEqual(m.assistants, ['opencode', 'claude']);
  assert.equal(defaultAssistant(m), 'opencode');
  ops.setDefaultAssistant(root, 'root', 'claude');
  assert.equal(defaultAssistant(loadManifest(root, 'root')), 'claude');
  updateRaw(root, 'root', (r) => { r.assistants = ['codex']; });
  assert.equal(defaultAssistant(loadManifest(root, 'root')), 'codex', 'si el de por defecto no está activo, el primero');
});

/* ---------- install incremental ---------- */
test('install incremental: la segunda vez no escribe nada; detecta y respeta lo editado', () => {
  const root = project(['claude']);
  const first = install(root, 'root', { skipRepos: true });
  assert.ok(first.changes.added.length > 0);
  const second = install(root, 'root', { skipRepos: true });
  assert.equal(second.changes.added.length + second.changes.updated.length, 0);
  assert.match(second.summary, /0 nuevos · 0 actualizados/);
  const f = path.join(root, 'runtimes', 'root', 'AGENTS.md');
  fs.appendFileSync(f, '\nMARCA-EDITADO-XYZ\n');
  const plan = install(root, 'root', { plan: true });
  assert.ok(plan.stale, 'el plan detecta que el runtime ha cambiado');
  assert.ok(fs.readFileSync(f, 'utf8').includes('MARCA-EDITADO-XYZ'), 'el plan no escribe');
  install(root, 'root', { skipRepos: true, keepEdited: true });
  assert.ok(fs.readFileSync(f, 'utf8').includes('MARCA-EDITADO-XYZ'), '--keep-edited conserva lo editado');
  install(root, 'root', { skipRepos: true });
  assert.ok(!fs.readFileSync(f, 'utf8').includes('MARCA-EDITADO-XYZ'), 'un install normal lo regenera');
});

/* ---------- ramas por ticket ---------- */
test('ramas: nombre, rama en la raíz y worktree', () => {
  assert.equal(branchName('TIEN-1', 'Pantalla de pago ¡urgente!'), 'feature/tien-1-pantalla-de-pago-urgente');
  assert.equal(branchName('TIEN-7', 'El total no suma el envío', 'bug'), 'bugfix/tien-7-el-total-no-suma-el-envio', 'los bugs van a bugfix/ (Conventional Branch)');
  const root = gitRepo(project());
  fs.writeFileSync(path.join(root, '.gitignore'), 'runtimes/\n');
  g(root, 'add', '.'); g(root, 'commit', '-qm', 'chore: neco');
  const repos = ticketRepos(root, 'root', { repos: [] });
  assert.deepEqual(repos.map((r) => r.name), ['.']);
  assert.equal(defaultBase(root), 'main');

  const r1 = prepareBranches(root, 'root', { key: 'DEMO-1', title: 'Pago', repos });
  assert.equal(g(root, 'branch', '--show-current'), 'feature/demo-1-pago');
  assert.equal(r1[0].created, true);
  assert.equal(getRecord(root, 'DEMO-1').base['.'], 'main');
  g(root, 'switch', '-q', 'main');

  const r2 = prepareBranches(root, 'root', { key: 'DEMO-2', title: 'Login', repos, worktree: true });
  assert.ok(fs.existsSync(path.join(r2[0].dir, 'README.md')), 'el worktree tiene el código');
  assert.equal(g(r2[0].dir, 'branch', '--show-current'), 'feature/demo-2-login');
  assert.equal(g(root, 'branch', '--show-current'), 'main', 'la raíz no cambia de rama');
  assert.equal(workDirFor(root, 'root', 'DEMO-2', '.'), r2[0].dir);
  assert.equal(listRecords(root).length, 2);

  const rec = getRecord(root, 'DEMO-2');
  assert.equal(allMerged(rec), false, 'sin PRs no está fusionado');
  saveRecord(root, { ...rec, prs: [{ repo: '.', url: 'https://github.com/o/r/pull/3', state: 'MERGED' }] });
  assert.equal(allMerged(getRecord(root, 'DEMO-2')), true);
  removeWorktrees(root, 'root', 'DEMO-2');
  assert.ok(!fs.existsSync(r2[0].dir), 'quita el worktree');
});

/* ---------- uso y coste ---------- */
test('uso: Claude cuenta cada mensaje una vez y estima el coste', () => {
  const table = pricing();
  const u = claudeUsage('ses-1', table, path.join(FIX, '.claude', 'projects'));
  assert.equal(u.input, 4000);
  assert.equal(u.output, 1000);
  assert.equal(u.cacheRead, 5000);
  assert.equal(u.cacheWrite, 1000);
  assert.deepEqual(u.models, ['claude-sonnet-4-5']);
  assert.equal(u.cost, estimateCost(u, priceFor('claude-sonnet-4-5', table)));
  assert.ok(u.cost > 0 && u.estimated);
  assert.equal(claudeUsage('no-existe', table, path.join(FIX, '.claude', 'projects')), null);
  assert.match(usageLine(u), /4 k entrada · 1 k salida · 5 k caché · \$0\.\d+ \(estimado\)/);
});

test('uso: Codex lee el último token_count de la sesión de esa carpeta', () => {
  const base = tmp('neco-codex-');
  const cwd = path.join(base, 'work');
  const f = path.join(base, 'sessions', '2026', '12', '17', 'rollout-x.jsonl');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tc = (i, o) => ({ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: i, cached_input_tokens: 100, output_tokens: o, reasoning_output_tokens: 10 } } } });
  fs.writeFileSync(f, [{ type: 'session_meta', payload: { cwd } }, { type: 'turn_context', payload: { model: 'gpt-5' } }, tc(500, 50), tc(1100, 90)].map((x) => JSON.stringify(x)).join('\n'));
  const u = codexUsage(cwd, new Date(Date.now() - 60000).toISOString(), pricing(), path.join(base, 'sessions'));
  assert.equal(u.input, 1000);
  assert.equal(u.cacheRead, 100);
  assert.equal(u.output, 100);
  assert.deepEqual(u.models, ['gpt-5']);
  assert.equal(codexUsage(path.join(base, 'otra'), new Date(0).toISOString(), pricing(), path.join(base, 'sessions')), null);
});

test('uso: precio por la clave más específica y totales por ticket y asistente', () => {
  const table = { claude: { input: 1, output: 1 }, 'claude-opus': { input: 15, output: 75 } };
  assert.equal(priceFor('claude-opus-4-1', table).input, 15);
  assert.equal(priceFor('claude-haiku', table).input, 1);
  assert.equal(priceFor('llama', table), null);
  assert.equal(estimateCost({ input: 1e6, output: 1e6 }, table['claude-opus']), 90);
  const s = (issue, assistant, usage, minutes = 10) => ({ issue, assistant, usage, minutes, started: '2026-12-17T10:00:00Z', ended: '2026-12-17T10:10:00Z' });
  const sum = summarize([
    s('A-1', 'claude', { input: 100, output: 10, cacheRead: 0, cost: 0.5 }),
    s('A-1', 'opencode', { input: 50, output: 5, cacheRead: 0, cost: 0.25 }),
    s('A-2', 'gemini', null, 5),
    { issue: 'A-3', assistant: 'claude', started: '2026-12-17T11:00:00Z' }, // sin terminar: no cuenta
  ]);
  assert.equal(sum.total.sessions, 3);
  assert.equal(sum.total.minutes, 25);
  assert.equal(sum.byIssue['A-1'].cost, 0.75);
  assert.equal(sum.byIssue['A-2'].costKnown, true, 'Gemini no tiene coste, pero no lo hace desconocido');
  assert.equal(sum.byAssistant.claude.input, 100);
  assert.ok(!sum.byIssue['A-3']);
});

/* ---------- permisos ---------- */
test('permisos: perfiles y reglas traducidos a cada asistente', () => {
  const warns = [];
  const p = resolvePermissions({ profile: 'strict', allow: ['shell:npm test', 'edit:src/**'], deny: ['web', 'mcp:github', 'bogus'] }, (w) => warns.push(w));
  assert.equal(p.allow.length, 2);
  assert.equal(p.deny.length, 2);
  assert.match(warns[0], /bogus/);
  assert.ok(isDefault(resolvePermissions(undefined)));
  assert.equal(resolvePermissions('nope', () => {}).profile, 'standard');

  const c = claudePermissions(p);
  assert.deepEqual(c.allow, ['Bash(npm test:*)', 'Edit(src/**)', 'Write(src/**)']);
  assert.deepEqual(c.deny, ['WebFetch', 'WebSearch', 'mcp__github']);
  assert.ok(c.ask.includes('Bash') && !c.ask.includes('WebFetch'), 'lo denegado no se pregunta');
  assert.equal(claudeAgentPermissions(p).permissionMode, 'default');

  const open = resolvePermissions({ profile: 'open', deny: ['shell'] });
  assert.ok(!claudePermissions(open).allow.includes('Bash'), 'deny gana a allow');
  assert.equal(claudePermissions(open).defaultMode, 'acceptEdits');

  const oc = opencodePermissions(p, () => {});
  assert.equal(oc.permission.webfetch, 'deny');
  assert.equal(oc.permission.bash['npm test*'], 'allow');
  assert.equal(oc.permission.bash['*'], 'ask');
  assert.equal(oc.tools['github_*'], false);

  const cw = [];
  assert.match(codexPermissions(p, (w) => cw.push(w)), /approval_policy = "untrusted"/);
  assert.equal(cw.length, 1, 'avisa de que Codex no admite reglas');
  assert.match(codexPermissions(resolvePermissions('open')), /network_access = true/);

  const gm = geminiPermissions(p, () => {});
  assert.deepEqual(gm.tools.exclude, ['web_fetch', 'google_web_search']);
  assert.deepEqual(gm.mcp.excluded, ['github']);
  assert.ok(gm.tools.allowed.includes('run_shell_command(npm test)'));

  assert.deepEqual(copilotArgs(p, () => {}), ['--allow-tool', 'shell(npm test)', '--allow-tool', 'write', '--deny-tool', 'github']);
  assert.deepEqual(copilotArgs(resolvePermissions('open')), ['--allow-all-tools']);
});

/* ---------- evals ---------- */
test('evals: comprobaciones', () => {
  const dir = tmp('neco-ev-');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), 'export const x = 1;\n');
  const ctx = { dir, output: 'He encontrado una INYECCIÓN SQL en la línea 3' };
  assert.equal(runCheck({ output_contains: 'inyección sql' }, ctx).ok, true);
  assert.equal(runCheck({ output_matches: 'sql|xss' }, ctx).ok, true);
  assert.equal(runCheck({ output_matches: '^nada$' }, ctx).ok, false);
  assert.equal(runCheck({ output_matches: '(' }, ctx).ok, false);
  assert.equal(runCheck({ file: 'src/a.js', contains: 'x = 1' }, ctx).ok, true);
  assert.equal(runCheck({ file: 'src/b.js' }, ctx).ok, false);
  assert.equal(runCheck({ file_absent: 'src/b.js' }, ctx).ok, true);
  assert.equal(runCheck({ run: 'node -e "process.exit(0)"' }, ctx).ok, true);
  const bad = runCheck({ run: 'node -e "console.log(\'mal\');process.exit(1)"' }, ctx);
  assert.equal(bad.ok, false);
  assert.match(bad.detail, /mal/);
  assert.equal(runCheck({ raro: 1 }, ctx).ok, false);
});

test('evals: esqueleto, ejemplo del marketplace y comparación de ejecuciones', () => {
  const root = project();
  assert.throws(() => newEval(root, 'x'), /--target/);
  newEval(root, 'mio', { target: 'agent:architect' });
  newEval(root, 'rev', { example: 'code-reviewer' });
  assert.throws(() => newEval(root, 'rev', { example: 'code-reviewer' }), /Ya existe/);
  assert.deepEqual(listEvals(root).map((e) => e.name).sort(), ['mio', 'rev']);
  const spec = loadEval(root, 'rev');
  assert.equal(spec.kind, 'agent');
  assert.equal(spec.targetName, 'code-reviewer');
  assert.ok(fs.existsSync(path.join(root, '.necodemicon', 'evals', 'fixtures', 'rev')));

  const res = path.join(root, '.necodemicon', 'evals', 'results', 'rev');
  fs.mkdirSync(res, { recursive: true });
  const run = (ts, hash, a, b) => fs.writeFileSync(path.join(res, `${ts}.json`), JSON.stringify({ started: ts, hash, assistant: 'claude', passed: [a, b].filter(Boolean).length, total: 2, cases: [{ name: 'a', ok: a }, { name: 'b', ok: b }] }));
  run('2026-12-01T10-00-00', 'h1', true, false);
  run('2026-12-02T10-00-00', 'h2', true, true);
  const cmp = compareEval(root, 'rev');
  assert.equal(cmp.runs.length, 2);
  assert.equal(cmp.runs[0].hash, 'h2', 'la más reciente primero');
  assert.deepEqual(cmp.changes.map((c) => [c.case, c.from, c.to, c.hashChanged]), [['b', false, true, true]]);
});

/* ---------- modo sin interfaz ---------- */
test('headless: argumentos por asistente y respuesta JSON de Claude', () => {
  assert.deepEqual(headlessArgs('claude', 'hola', { agent: 'code-reviewer', auto: true }).slice(0, 3), ['-p', 'hola', '--output-format']);
  assert.ok(headlessArgs('claude', 'x', { auto: true }).includes('acceptEdits'));
  assert.equal(headlessArgs('opencode', 'x')[0], 'run');
  assert.equal(headlessArgs('codex', 'x')[0], 'exec');
  assert.ok(headlessArgs('copilot', 'x', { auto: true }).includes('--allow-all-tools'));
  const r = parseClaudeJson(JSON.stringify({ type: 'result', result: 'Todo bien', session_id: 's1', usage: { input_tokens: 10, output_tokens: 2 } }));
  assert.equal(r.text, 'Todo bien');
});

/* ---------- novedades ---------- */
test('novedades: commits agrupados por versión, de la más reciente a la más antigua', () => {
  const dir = gitRepo(tmp('neco-cl-'));
  const commit = (msg, date) => { fs.appendFileSync(path.join(dir, 'README.md'), `${msg}\n`); g(dir, 'add', '.'); spawnSync('git', ['commit', '-qm', msg], { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } }); };
  commit('feat(cli): primera cosa', '2026-01-02T10:00:00Z');
  g(dir, 'tag', 'v1.0.0');
  commit('fix: un arreglo\n\nCon detalle.\n\nCo-Authored-By: X <x@x>', '2026-02-01T10:00:00Z');
  commit('chore: versión 1.1.0', '2026-02-02T10:00:00Z');
  commit('feat!: algo que rompe', '2026-03-01T10:00:00Z');
  const ch = buildChangelog(dir, '2.0.0');
  assert.equal(ch.version, '2.0.0');
  assert.deepEqual(ch.releases.map((r) => r.version), ['2.0.0', '1.1.0', '1.0.0']);
  assert.equal(ch.releases[0].commits[0].breaking, true);
  const fix = ch.releases[1].commits.find((c) => c.type === 'fix');
  assert.equal(fix.subject, 'un arreglo');
  assert.equal(fix.body, 'Con detalle.', 'sin las líneas de coautoría');
  assert.equal(ch.releases[2].commits.find((c) => c.type === 'feat').scope, 'cli');
});
