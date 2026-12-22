// summon, secretos, servicios, git del dashboard, hooks y MCP con secretos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { initProject, readRaw } from '../src/manifest.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';
import { parseSummon } from '../src/summon.js';
import { withSecrets } from '../src/assistants.js';
import * as gitops from '../src/gitops.js';

// Secretos y ~/.necodemicon aislados en una carpeta temporal.
process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const secrets = await import('../src/secrets.js');
const services = await import('../src/services.js');

function tmpProject(assistants = ['claude', 'opencode']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-v3-'));
  initProject(root, { name: 'demo', assistants });
  return root;
}
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' });
function tmpRepo() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-git-'));
  git(d, 'init', '-q', '-b', 'main');
  git(d, 'config', 'user.email', 't@t'); git(d, 'config', 'user.name', 't'); git(d, 'config', 'core.autocrlf', 'false');
  for (const i of [1, 2, 3]) { fs.writeFileSync(path.join(d, `f${i}`), `${i}\n`); git(d, 'add', '.'); git(d, 'commit', '-qm', `c${i}`); }
  return d;
}

test('summon: cada cosa se traduce a su comando', async () => {
  const { summon } = await import('../src/summon.js');
  const asked = async (...argv) => { const calls = []; await summon(argv, { run: (a) => { calls.push(a.join(' ')); }, log: () => {}, help: () => calls.push('ayuda'), fallback: (w) => calls.push(`? ${w}`) }); return calls; };
  assert.deepEqual(await asked('doc', 'rfc', 'Pagos'), ['catalog doc rfc Pagos']);
  assert.deepEqual(await asked('doc', 'Guía'), ['doc new Guía']);
  assert.deepEqual(await asked('note', 'Ideas', '--parent', 'Casa'), ['notebook new Ideas --parent Casa']);
  assert.deepEqual(await asked('ticket', 'Fallo', '--type', 'bug'), ['planner new Fallo --type bug']);
  assert.deepEqual(await asked('site', 'https://a.b', '--title', 'A'), ['pocket add https://a.b --title A']);
  assert.deepEqual(await asked('service', 'x', '--own', '--dockerfile'), ['service new x --dockerfile']);
  assert.deepEqual(await asked('snippet'), ['catalog list --kind snippet']);
  assert.deepEqual(await asked('template', 'docs'), ['template add builtin#templates/docs']);
  assert.deepEqual(await asked('rara'), ['? rara']);
});

test('summon: --nombre como nombre y opciones con su valor', () => {
  assert.deepEqual(parseSummon(['app', '--web-viaje', '.', '--from', 'x/y', '--yes']), { what: 'app', name: 'web-viaje', positional: ['.'], flags: ['--from', 'x/y', '--yes'] });
  assert.deepEqual(parseSummon(['service', 'postgres', 'redis']), { what: 'service', name: undefined, positional: ['postgres', 'redis'], flags: [] });
  assert.equal(parseSummon(['planner', '.', '--no-planner']).name, undefined);
});

test('secretos: cifrados fuera del proyecto, listados sin valor y con prioridad del proyecto', () => {
  const root = tmpProject();
  secrets.setSecret(root, 'API_TOKEN', 'valor-super-secreto-123');
  secrets.setSecret(null, 'API_TOKEN', 'el-global', { global: true });
  secrets.setSecret(null, 'SOLO_GLOBAL', 'g2', { global: true });
  const list = secrets.listSecrets(root);
  assert.deepEqual(list.map((s) => [s.name, s.scope]), [['API_TOKEN', 'project'], ['SOLO_GLOBAL', 'global']]);
  assert.ok(!JSON.stringify(list).includes('valor-super'));
  const raw = fs.readFileSync(path.join(process.env.NECO_HOME, 'secrets', `${secrets.projectKey(root)}.json`), 'utf8');
  assert.ok(!raw.includes('valor-super-secreto'), 'el almacén está cifrado');
  assert.equal(secrets.secretValues(root).API_TOKEN, 'valor-super-secreto-123');
  assert.equal(secrets.fillSecrets('a={{secret:API_TOKEN}} b={{secret:NO|def}}', secrets.secretValues(root)), 'a=valor-super-secreto-123 b=def');
  assert.throws(() => secrets.setSecret(root, 'mal nombre', 'x'), /inválido/);
  secrets.removeSecret(root, 'API_TOKEN');
  assert.equal(secrets.secretValues(root).API_TOKEN, 'el-global');
});

test('secretos: exec inyecta solo los pedidos y sustituye los argumentos', async () => {
  const root = tmpProject();
  secrets.setSecret(root, 'UNO', 'v1-xxxx');
  secrets.setSecret(root, 'DOS', 'v2-xxxx');
  const out = path.join(root, 'out.json');
  const code = await secrets.execWithSecrets(root, [process.execPath, '-e', `require('fs').writeFileSync(${JSON.stringify(out)}, JSON.stringify({ uno: process.env.UNO, dos: process.env.DOS ?? null, arg: process.argv[1] }))`, 'x{{secret:UNO}}'], { only: ['UNO'], stdio: 'ignore' });
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), { uno: 'v1-xxxx', dos: null, arg: 'xv1-xxxx' });
});

test('secretos: el escáner encuentra claves conocidas, .env y valores guardados', () => {
  const root = tmpProject();
  secrets.setSecret(root, 'DB_PASS', 'contraseña-muy-larga');
  fs.writeFileSync(path.join(root, 'a.js'), 'const k = "AKIAABCDEFGHIJKLMNOP";\nconst p = "contraseña-muy-larga";\nconst ok = "{{secret:DB_PASS}}";\n');
  const kinds = secrets.scan(root, root, { files: ['a.js', '.env'] }).map((h) => `${h.line}:${h.kind}`);
  assert.deepEqual(kinds, ['1:AWS access key', '2:Valor del secreto DB_PASS']);
  fs.writeFileSync(path.join(root, '.env'), 'X=1\n');
  assert.equal(secrets.scan(root, root, { files: ['.env'] })[0].kind, 'Fichero .env (usa neco secrets)');
  assert.equal(secrets.scan(root, root, { files: ['.env.example'] }).length, 0);
});

test('secretos: pre-commit bloquea un commit con un secreto', () => {
  const d = tmpRepo();
  const r = secrets.installGitHook(d);
  assert.ok(r.changed);
  assert.equal(secrets.installGitHook(d).changed, false, 'idempotente');
  assert.match(fs.readFileSync(r.file, 'utf8'), /neco secrets scan --staged/);
  fs.writeFileSync(path.join(d, 'k.txt'), 'ghp_' + 'a'.repeat(36) + '\n');
  git(d, 'add', 'k.txt');
  assert.equal(secrets.scan(null, d, { staged: true })[0].kind, 'Token de GitHub');
});

test('gitignore: init añade .env y claves', () => {
  const root = tmpProject();
  const gi = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  for (const l of ['.env', '.env.*', '!.env.example', '*.pem']) assert.ok(gi.split(/\r?\n/).includes(l), l);
});

test('MCP con secretos: se lanzan con neco secrets exec y el fichero no lleva el valor', () => {
  assert.deepEqual(withSecrets({ name: 'g', command: 'uvx', args: ['mcp-grafana'], secrets: ['TOKEN'] }),
    { name: 'g', command: 'neco', args: ['secrets', 'exec', '--only', 'TOKEN', '--', 'uvx', 'mcp-grafana'] });
  const remote = withSecrets({ name: 'r', transport: 'http', url: 'https://x/mcp', headers: { Authorization: 'Bearer {{secret:R_TOKEN}}' } });
  assert.equal(remote.command, 'neco');
  assert.deepEqual(remote.args.slice(-4), ['mcp-remote', 'https://x/mcp', '--header', 'Authorization:Bearer {{secret:R_TOKEN}}']);
  assert.deepEqual(withSecrets({ name: 'n', command: 'npx', args: ['a'] }), { name: 'n', command: 'npx', args: ['a'] });

  const root = tmpProject(['claude']);
  ops.addResource(root, 'root', 'mcp', 'grafana');
  install(root, 'root');
  const mcp = fs.readFileSync(path.join(root, 'workspace', 'main', '.mcp.json'), 'utf8');
  assert.match(mcp, /"secrets",\s*"exec",\s*"--only",\s*"GRAFANA_SERVICE_ACCOUNT_TOKEN"/);
  const settings = JSON.parse(fs.readFileSync(path.join(root, 'workspace', 'main', '.claude', 'settings.json'), 'utf8'));
  assert.ok(settings.permissions.deny.includes('Read(**/.env)'));
  assert.match(fs.readFileSync(path.join(root, 'workspace', 'main', 'AGENTS.md'), 'utf8'), /## Secretos/);
});

test('servicios: compose sin contraseñas, puertos locales y volúmenes con nombre', () => {
  const root = tmpProject();
  assert.ok(services.serviceCatalog(root).some((s) => s.name === 'postgres'));
  const r = services.addServices(root, ['postgres', 'redis']);
  assert.deepEqual(readRaw(root).services, ['postgres', 'redis']);
  const y = fs.readFileSync(r.file, 'utf8');
  assert.match(y, /POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD:-app\}/);
  assert.match(y, /127\.0\.0\.1:5432:5432/);
  assert.match(y, /postgres-data:\/var\/lib\/postgresql\/data/);
  assert.deepEqual(services.servicesSecrets(root), ['POSTGRES_PASSWORD']);
  assert.match(services.agentsSection(root), /postgres:\/\/app:\$\{POSTGRES_PASSWORD:-app\}@localhost:5432\/app/);
  services.removeService(root, 'redis');
  assert.deepEqual(readRaw(root).services, ['postgres']);
  assert.throws(() => services.addServices(root, ['no-existe']), /No hay ningún servicio/);
});

test('git: un push o un pull que no puede ser se explica en claro', () => {
  const d = tmpRepo(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-git-')), bare = path.join(dir, 'r.git'), other = path.join(dir, 'otro');
  const g = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'pipe' });
  g(dir, 'init', '-q', '--bare', '-b', 'main', bare); g(d, 'remote', 'add', 'origin', bare); gitops.act(d, 'push');
  g(dir, 'clone', '-q', bare, other); fs.writeFileSync(path.join(other, 'f1'), 'suyo\n'); g(other, '-c', 'user.name=o', '-c', 'user.email=o@t', 'commit', '-qam', 'suyo'); g(other, 'push', '-q');
  fs.writeFileSync(path.join(d, 'f1'), 'mío\n');
  assert.throws(() => gitops.act(d, 'pull'), /sin commit que se perderían en f1\. Haz commit o stash/);
  gitops.act(d, 'commit', { message: 'mío', all: true });
  assert.throws(() => gitops.act(d, 'push'), /El remoto tiene commits que aquí no están\. Haz pull/);
  assert.throws(() => gitops.act(d, 'pull'), /Hay conflictos en f1/);
  gitops.act(d, 'resolve', { path: 'f1', side: 'ours' }); gitops.act(d, 'continue'); gitops.act(d, 'push');
  assert.equal(gitops.status(d).ahead, 0);
  g(d, 'remote', 'set-url', 'origin', path.join(dir, 'no-existe.git'));
  assert.throws(() => gitops.act(d, 'push'), /no-existe/, 'lo que no se reconoce, tal cual');
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('git: reword de un commit antiguo, squash, ramas y conflictos', () => {
  const d = tmpRepo();
  const subjects = () => gitops.log(d).map((c) => c.subject);
  gitops.act(d, 'reword', { hash: gitops.log(d)[1].hash, message: 'segundo' });
  assert.deepEqual(subjects(), ['c3', 'segundo', 'c1']);
  gitops.act(d, 'reword', { hash: gitops.log(d)[0].hash, message: 'tercero' });
  assert.deepEqual(subjects(), ['tercero', 'segundo', 'c1']);
  gitops.act(d, 'squash', { hash: gitops.log(d)[1].hash, message: 'dos y tres' });
  assert.deepEqual(subjects(), ['dos y tres', 'c1']);

  gitops.act(d, 'checkout', { name: 'feat', create: true });
  gitops.act(d, 'branch-rename', { from: 'feat', to: 'feature' });
  assert.equal(gitops.status(d).branch, 'feature');
  fs.writeFileSync(path.join(d, 'f1'), 'feature\n'); gitops.act(d, 'commit', { message: 'f', all: true });
  gitops.act(d, 'checkout', { name: 'main' });
  fs.writeFileSync(path.join(d, 'f1'), 'main\n'); gitops.act(d, 'commit', { message: 'm', all: true });
  assert.throws(() => gitops.act(d, 'merge', { name: 'feature' }), /Hay conflictos en f1\. .*y continúa/);
  const st = gitops.status(d);
  assert.equal(st.operation, 'merge');
  assert.deepEqual(st.files.filter((f) => f.conflict).map((f) => f.path), ['f1']);
  gitops.act(d, 'resolve', { path: 'f1', side: 'theirs' });
  gitops.act(d, 'continue');
  assert.equal(gitops.status(d).operation, null);
  assert.equal(fs.readFileSync(path.join(d, 'f1'), 'utf8'), 'feature\n');

  fs.writeFileSync(path.join(d, 'nuevo'), 'x');
  gitops.act(d, 'stash-push', { untracked: true, message: 'wip' });
  assert.equal(gitops.status(d).stashes[0].message, 'On main: wip');
  gitops.act(d, 'stash-pop', { ref: 'stash@{0}' });
  assert.ok(fs.existsSync(path.join(d, 'nuevo')));
  assert.throws(() => gitops.act(d, 'checkout', { name: '--orphan' }), /no válida/);
});

test('hooks: crear y editar desde el formulario', () => {
  const root = tmpProject();
  assert.equal(ops.saveHook(root, 'root', 'Formatear', { event: 'post-tool', matcher: 'edit', command: 'npx prettier --write .' }).created, true);
  assert.equal(ops.saveHook(root, 'root', 'formatear', { event: 'stop', command: 'git status' }).created, false);
  const y = fs.readFileSync(path.join(root, 'manifest', 'resources', 'hooks', 'formatear.yaml'), 'utf8');
  assert.match(y, /event: stop/);
  assert.doesNotMatch(y, /matcher/);
  assert.throws(() => ops.saveHook(root, 'root', 'x', { event: 'nunca', command: 'a' }), /Evento no válido/);
});
