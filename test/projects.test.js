// Proyectos del equipo: alta, lista, explorador de carpetas y la pantalla de proyectos del dashboard.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { loadManifest, runtimeDir } from '../src/manifest.js';
import { normalizeSource, parseSource, repoName } from '../src/repos.js';
import { locations } from '../src/locations.js';
import { docSets } from '../src/docs.js';
import { settings } from '../src/home.js';
import { isInside } from '../src/util.js';
import * as ops from '../src/ops.js';
import * as projects from '../src/projects.js';
import { startServer } from '../src/server.js';
import { detectAssistant, installCommand, manageAssistant, newer } from '../src/harness.js';
import { fakeBin } from './fixtures/fake-bin.js';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
Object.assign(process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' });
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-proyectos-'));
const at = (...p) => path.join(base, ...p);
const g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
const servers = [];
after(() => { for (const s of servers) { s.server.terminals.killAll(); s.server.close(); } });

test('crear un proyecto lo deja listo y cada cosa en su sitio', async () => {
  const log = [];
  const r = await projects.createProject({ dir: at('tienda'), name: 'Mi tienda', description: 'Vende cosas', assistants: ['opencode'], templates: ['basic'], memory: 'facts', docs: true }, { onLog: (level, msg) => log.push([level, msg]) });
  assert.equal(r.name, 'Mi tienda');
  assert.match(r.id, /^tienda-[0-9a-f]{6}$/);
  assert.deepEqual(r.warnings, [], 'la plantilla ya trae memoria: no es un error pedirla');
  const m = loadManifest(r.root);
  assert.deepEqual([m.name, m.description, m.assistants], ['Mi tienda', 'Vende cosas', ['opencode']]);
  // En la raíz, lo que se lee sin Necodemicon; en manifest/, la configuración del equipo; en .necodemicon/, lo privado; en workspace/, las apps y lo generado.
  assert.ok(fs.existsSync(at('tienda', 'docs', 'index.md')));
  assert.ok(fs.existsSync(at('tienda', '.necodemicon', 'memory', 'hechos', '.git')), 'la memoria tiene su git');
  assert.ok(fs.existsSync(at('tienda', 'workspace', 'AGENTS.md')));
  // Los tickets llegan a los asistentes por el MCP de Necodemicon (herramientas planner_*).
  assert.match(fs.readFileSync(at('tienda', 'workspace', 'opencode.json'), 'utf8'), /"necodemicon"/, 'los asistentes ven los tickets');
  const files = g(r.root, 'ls-files').split('\n');
  assert.ok(files.includes('docs/index.md'));
  const manifest = (...a) => g(at('tienda', 'manifest'), ...a);
  assert.ok(manifest('ls-files').split('\n').includes('manifest.yaml'), 'el manifiesto tiene su propio git');
  assert.equal(manifest('status', '--porcelain'), '');
  assert.ok(!files.some((f) => /^(workspace|manifest|planner|\.necodemicon)\//.test(f)), 'lo generado, lo privado y lo que tiene su git no van en el git del proyecto');
  assert.equal(g(r.root, 'status', '--porcelain'), '', 'queda todo en el primer commit');
  assert.ok(fs.existsSync(at('tienda', '.git', 'hooks', 'pre-commit')));
  assert.equal(settings().projectsDir, base, 'la próxima vez se propone la misma carpeta');
});

test('una carpeta con código se convierte en proyecto sin tocar su git', async () => {
  fs.mkdirSync(at('codigo'));
  fs.writeFileSync(at('codigo', 'main.js'), 'hola');
  const r = await projects.createProject({ dir: at('codigo'), planner: false });
  assert.equal(r.name, 'codigo');
  assert.equal(fs.readFileSync(at('codigo', 'main.js'), 'utf8'), 'hola');
  assert.throws(() => g(r.root, 'rev-parse', 'HEAD'), 'no hace commits por su cuenta');
  await assert.rejects(projects.createProject({ dir: at('codigo') }), /ya es un proyecto/);
});

test('los ajustes de neco init -i: perfil de permisos y repositorio remoto', async () => {
  // En otra carpeta: las pruebas de la lista y del explorador cuentan los proyectos de `base`.
  const r = await projects.createProject({ dir: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'neco-guiado-')), 'guiado'), assistants: ['claude', 'opencode'], planner: false, permissions: 'open', remote: 'https://example.com/guiado.git' });
  const m = loadManifest(r.root);
  assert.equal(m.default, 'claude', 'el primero de la lista es el asistente por defecto');
  assert.equal(m.permissions.profile, 'open');
  assert.equal(g(r.root, 'remote', 'get-url', 'origin'), 'https://example.com/guiado.git');
  // El perfil se aplica a la configuración generada: Claude Code acepta las ediciones sin preguntar.
  const runtime = JSON.parse(fs.readFileSync(path.join(runtimeDir(r.root, m), '.claude', 'settings.json'), 'utf8'));
  assert.equal(runtime.permissions.defaultMode, 'acceptEdits');
  projects.forget(r.root);
});

test('si algo está mal se avisa antes de tocar el disco', async () => {
  await assert.rejects(projects.createProject({ dir: at('mal'), assistants: ['pepe'] }), /Asistentes desconocidos: pepe/);
  await assert.rejects(projects.createProject({ dir: at('mal'), memory: 'nada' }), /memoria/i);
  await assert.rejects(projects.createProject({ dir: at('mal'), clone: './no-existe' }), /No hay ningún repositorio/);
  await assert.rejects(projects.createProject({ dir: at('codigo', '..', 'tienda', 'docs'), clone: 'org/repo' }), /no está vacía/);
  assert.ok(!fs.existsSync(at('mal')));
});

test('crear a partir de un repositorio existente', async () => {
  fs.mkdirSync(at('origen'));
  g(at('origen'), 'init', '-q', '-b', 'main');
  fs.writeFileSync(at('origen', 'a.txt'), 'a');
  g(at('origen'), 'add', '.');
  g(at('origen'), 'commit', '-qm', 'uno');
  const r = await projects.createProject({ dir: at('clonado'), clone: at('origen'), planner: false });
  assert.ok(fs.existsSync(path.join(r.root, 'a.txt')));
  assert.equal(g(r.root, 'log', '--format=%s'), 'uno', 'no añade commits a un repositorio ajeno');
});

test('direcciones de repositorio: como las copia la gente', () => {
  const src = (s) => parseSource(base, normalizeSource(base, s));
  assert.equal(src('org/web').url, 'https://github.com/org/web.git');
  assert.deepEqual([src('https://github.com/org/web/tree/dev').url, src('https://github.com/org/web/tree/dev').ref], ['https://github.com/org/web.git', 'dev']);
  assert.equal(src('https://user@dev.azure.com/o/p/_git/web').ref, undefined, 'el usuario no es una rama');
  assert.equal(src('../web').local, path.resolve(base, '..', 'web'));
  assert.equal(repoName('git@github.com:org/web.git'), 'web');
});

test('la lista: fijar, olvidar, buscar y limpiar', async () => {
  const names = () => projects.listProjects().map((p) => p.name).sort();
  assert.deepEqual(names(), ['Mi tienda', 'clonado', 'codigo']);
  projects.pin(at('codigo'), true);
  assert.equal(projects.listProjects()[0].name, 'codigo', 'los fijados van primero');
  projects.forget(at('codigo'));
  assert.ok(fs.existsSync(at('codigo', 'manifest')), 'olvidar no toca la carpeta');
  assert.deepEqual((await projects.scan(base)).added, [at('codigo')]);
  // El planner antiguo se registraba con su propia carpeta.
  projects.register(at('tienda', 'planner'));
  assert.equal(names().length, 3);
  fs.rmSync(at('clonado'), { recursive: true, force: true });
  assert.ok(projects.listProjects().find((p) => p.name === 'clonado').missing);
  assert.equal(projects.forgetMissing(), 1);
});

test('ubicaciones: qué hay en el proyecto y qué en el ordenador', () => {
  const { items, scopes } = locations(at('tienda'));
  assert.deepEqual(Object.keys(scopes), ['root', 'manifest', 'necodemicon', 'pc']);
  const by = (re) => items.find((i) => re.test(i.path));
  assert.deepEqual([by(/^docs$/).scope, by(/^docs$/).git], ['root', true]);
  assert.equal(by(/memory/).git, 'own');
  assert.ok(items.filter((i) => i.scope === 'pc').some((i) => i.path.includes('secrets')));
  assert.ok(items.every((i) => i.why && i.name));
  assert.ok(locations(null).items.every((i) => i.scope === 'pc'), 'sin proyecto solo está lo del ordenador');
});

test('personalizar un recurso del marketplace crea una copia en el proyecto', async () => {
  const root = at('tienda');
  ops.addResource(root, 'root', 'agent', 'architect');
  const before = ops.resourceFile(root, 'root', 'agents', 'architect');
  assert.equal(before.editable, false, 'lo del marketplace no se edita');
  assert.throws(() => ops.saveResourceFile(root, 'root', 'agents', 'architect', 'x'));
  ops.customizeResource(root, 'root', 'agents', 'architect');
  const mine = ops.resourceFile(root, 'root', 'agents', 'architect');
  assert.equal(mine.editable, true);
  assert.ok(isInside(root, path.join(root, mine.path)));
  assert.equal(isInside(root, root), false);
  if (process.platform === 'win32') assert.equal(isInside('C:\\a', 'D:\\a\\b'), false, 'otra unidad no está dentro');
});

test('asistentes: detectar, instalar y desinstalar con npm', async () => {
  const bin = fakeBin({ gemini: 'exit 1' });
  assert.deepEqual((({ installed, broken }) => [installed, broken])(await detectAssistant('gemini', { refresh: true })), [false, true]);
  const f = path.join(bin.dir, process.platform === 'win32' ? 'gemini.cmd' : 'gemini');
  // Un npm de mentira que «instala» el comando y apunta con qué se le llamó.
  bin.add('npm', {
    win: `echo %*>>"${path.join(bin.dir, 'npm.log')}"\r\n(echo @echo 1.2.3)>"${f}"\r\necho added 1 package`,
    posix: `echo "$@" >> "${path.join(bin.dir, 'npm.log')}"\nprintf '#!/bin/sh\\necho 1.2.3\\n' > "${f}"\necho added 1 package`,
  });
  const out = [];
  const r = await manageAssistant('gemini', 'install', (s, l) => out.push(l));
  assert.deepEqual([r.ok, r.state.version], [true, '1.2.3'], out.join('\n'));
  assert.ok(out.includes('added 1 package'));
  assert.match(fs.readFileSync(path.join(bin.dir, 'npm.log'), 'utf8'), /install -g @google\/gemini-cli@latest/);
  assert.equal(installCommand('gemini', 'uninstall'), 'npm uninstall -g @google/gemini-cli');
  await assert.rejects(manageAssistant('gemini', 'formatear'), /no válida/);
  assert.ok(newer('2.6.6', '2.4.1') && newer('2.0.0', '2.0.0-beta.1') && !newer('1.19.6', '2.4.1'));
});

test('una petición mal escrita se contesta y no tumba el servidor', async () => {
  const http = await import('node:http'), net = await import('node:net');
  const s = await startServer({ port: 0, open: false, quiet: true });
  servers.push(s);
  const raw = (p) => new Promise((resolve, reject) => { http.get({ host: '127.0.0.1', port: s.port, path: p }, (r) => { r.resume(); r.on('end', () => resolve(r.statusCode)); }).on('error', reject); });
  for (const p of ['//', '/%zz', '/p/%zz/api/info', '/p/%zz/code/x']) assert.equal(await raw(p), 400, p);
  const upgrade = (p) => new Promise((resolve) => { const c = net.connect(s.port, '127.0.0.1', () => c.write(`GET ${p} HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`)); c.once('data', (d) => { resolve(d.toString().split('\r\n')[0]); c.destroy(); }); });
  assert.match(await upgrade('//'), /400/);
  assert.match(await upgrade('/p/%zz/code/x'), /400/);
  assert.equal(await raw('/api/ping'), 200);
});

test('pantalla de proyectos: API sin ningún proyecto abierto', async () => {
  const s = await startServer({ port: 0, open: false, quiet: true });
  servers.push(s);
  const url = `http://127.0.0.1:${s.port}`;
  const call = async (method, p, body, headers = { 'x-neco': '1' }) => {
    const r = await fetch(url + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    return { status: r.status, text, data: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  assert.match((await call('GET', '/')).text, /<!doctype html>/i);
  const hub = (await call('GET', '/api/hub')).data;
  assert.equal(hub.current, null);
  assert.ok(hub.projects.some((p) => p.name === 'Mi tienda' && p.memory && p.docs));
  assert.equal((await call('GET', '/api/info')).status, 404, 'no hay proyecto que abra el servidor');
  assert.equal((await call('POST', '/api/hub/mkdir', { parent: base, name: 'x' }, {})).status, 403, 'hace falta la cabecera propia');

  const dir = await call('GET', `/api/hub/browse?dir=${encodeURIComponent(base)}`);
  assert.equal(dir.data.dirs.find((d) => d.name === 'tienda').kind, 'project');
  assert.equal((await call('POST', '/api/hub/mkdir', { parent: base, name: '../fuera' })).status, 400);

  const made = await call('POST', '/api/hub/projects', { dir: at('desde-la-web'), assistants: ['claude'], planner: false });
  const lines = made.text.trim().split('\n').map((l) => JSON.parse(l));
  const end = lines.at(-1);
  assert.deepEqual([end.done, end.ok], [true, true], made.text);
  const info = await call('GET', `/p/${end.id}/api/info`);
  assert.deepEqual([info.status, info.data.name, info.data.base], [200, 'desde-la-web', `/p/${end.id}`]);
  // Dos proyectos a la vez en el mismo servidor.
  const other = (await call('POST', '/api/hub/open', { path: at('tienda') })).data;
  assert.equal((await call('GET', `/p/${other.id}/api/info`)).data.name, 'Mi tienda');
  assert.equal((await call('GET', '/p/no-existe-000000/api/info')).data.code, 'no-project');

  const fail = (await call('POST', '/api/hub/projects', { dir: at('desde-la-web') })).text.trim().split('\n').map((l) => JSON.parse(l)).at(-1);
  assert.deepEqual([fail.ok, /ya es un proyecto/.test(fail.error)], [false, true]);
  await call('PUT', '/api/hub/settings', { theme: 'light' });
  assert.equal(settings().theme, 'light');
  assert.equal((await call('POST', `/api/hub/projects/${end.id}/forget`)).status, 200);
  assert.ok(!(await call('GET', '/api/hub')).data.projects.some((p) => p.id === end.id));
});

test('neco start: un dashboard solo para un proyecto', async () => {
  const other = await projects.createProject({ dir: at('otro'), assistants: ['opencode'], planner: false });
  const s = await startServer({ root: at('tienda'), single: true, port: 0, open: false, quiet: true });
  servers.push(s);
  const url = `http://127.0.0.1:${s.port}`, id = projects.projectId(at('tienda'));
  const call = async (method, p, body) => {
    const r = await fetch(url + p, { method, headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  assert.equal((await call('GET', '/api/ping')).data.single, id, 'neco start lo encuentra si ya está abierto');
  const hub = (await call('GET', '/api/hub')).data;
  assert.equal(hub.single, id);
  assert.deepEqual(hub.projects.map((p) => p.id), [id], 'los demás proyectos no se ven');
  assert.deepEqual(Object.keys((await call('GET', '/api/hub/git')).data), [id]);
  const home = await fetch(`${url}/`, { redirect: 'manual' });
  assert.deepEqual([home.status, home.headers.get('location')], [302, `/p/${id}`], 'la pantalla de proyectos lleva al proyecto');
  assert.equal((await call('GET', `/p/${id}/api/info`)).data.name, 'Mi tienda');
  assert.equal((await call('GET', `/p/${other.id}/api/info`)).data.code, 'no-project', 'ni se abren');
  assert.equal((await call('POST', '/api/hub/open', { path: at('otro') })).data.code, 'single');
  assert.equal((await call('POST', '/api/hub/projects', { dir: at('nuevo') })).data.code, 'single');
  assert.ok(!fs.existsSync(at('nuevo')), 'ni se crean');

  // Fuera de un proyecto, neco start lo dice y no arranca nada.
  const cli = spawnSync(process.execPath, [path.resolve('bin/neco.js'), 'start', base, '--no-open'], { encoding: 'utf8', env: process.env });
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /no es un proyecto de Necodemicon/);
});

test('descargar una app trabaja en su proyecto aunque el dashboard se arrancara con NECO_PROJECT de otro', async () => {
  const src = at('app-origen');
  fs.mkdirSync(src); fs.writeFileSync(path.join(src, 'README.md'), '# App');
  g(src, 'init', '-q', '-b', 'main'); g(src, 'add', '.'); g(src, 'commit', '-qm', 'feat: primera');
  const { id, root } = await projects.createProject({ dir: at('con-app'), planner: false, assistants: ['claude'] });
  process.env.NECO_PROJECT = at('tienda');
  const s = await startServer({ port: 0, open: false, quiet: true });
  servers.push(s);
  assert.equal(process.env.NECO_PROJECT, undefined);
  const post = (u, b) => fetch(`${s.url.replace(/\/$/, '')}/p/${id}/api/workspaces/root${u}`, { method: 'POST', headers: { 'X-Neco': '1', 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.text());
  assert.match(await post('/repos', { source: src, name: 'app' }), /"name":"app"/);
  assert.match(await post('/install', {}), /"ok":true/);
  assert.ok(fs.existsSync(path.join(root, 'workspace', 'app', 'README.md')));
});

test('documentación: la de docs/ y la del resto del proyecto, por conjuntos', async () => {
  const put = (f, text) => { fs.mkdirSync(path.dirname(at('tienda', f)), { recursive: true }); fs.writeFileSync(at('tienda', f), text); };
  put('README.md', '# La tienda\n');
  put('repos/api/README.md', '# API\n');
  put('repos/api/docs/uso.md', '# Uso de la API\n');
  put('repos/api/node_modules/x/README.md', '# no\n');
  put('lib/notas.md', '# Un .md suelto entre el código\n');
  const sets = docSets(at('tienda'));
  assert.deepEqual(sets.map((x) => x.id), ['', '.', 'repos/api']);
  assert.ok(sets[0].main && sets[0].pages.includes('index.md'));
  assert.deepEqual(sets[2].pages, ['README.md', 'docs/uso.md'], 'el README primero; sin dependencias');

  const s = await startServer({ port: 0, open: false, quiet: true });
  servers.push(s);
  const url = `http://127.0.0.1:${s.port}`;
  const call = async (method, p, body) => {
    const r = await fetch(url + p, { method, headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  const { id } = (await call('POST', '/api/hub/open', { path: at('tienda') })).data;
  const D = `/p/${id}/api/docs`;
  const d = (await call('GET', D)).data;
  assert.equal(d.sets.find((x) => x.id === 'repos/api').titles['docs/uso.md'], 'Uso de la API');
  assert.equal((await call('GET', `${D}/file?path=docs/uso.md&set=repos/api`)).data.content, '# Uso de la API\n');
  await call('PUT', `${D}/file?path=docs/nueva.md&set=repos/api`, { create: true, content: '# Nueva\n' });
  assert.ok(fs.existsSync(at('tienda', 'repos', 'api', 'docs', 'nueva.md')), 'se escribe en su carpeta');
  assert.equal((await call('GET', `${D}/file?path=../../README.md&set=repos/api`)).status, 400, 'no se sale de su carpeta');
  assert.equal((await call('GET', `${D}/file?path=x.md&set=lib`)).status, 400, 'una carpeta que no es documentación no vale');
  assert.equal((await call('GET', `${D}/file?path=index.md`)).data.content.length > 0, true, 'sin set, la de docs/');
});

test('dashboard: historial de la memoria, decisiones y colecciones de todo el equipo', async () => {
  const s = await startServer({ port: 0, open: false, quiet: true });
  servers.push(s);
  const url = `http://127.0.0.1:${s.port}`;
  const call = async (method, p, body) => {
    const r = await fetch(url + p, { method, headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    return { status: r.status, text, data: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  const { id } = (await call('POST', '/api/hub/open', { path: at('tienda') })).data;
  const W = `/p/${id}/api/workspaces/root`, M = `${W}/memory/hechos`;

  // La memoria guarda versiones con su propio git: se ven los cambios, se guardan y se puede volver atrás.
  const first = (await call('GET', M)).data;
  assert.ok(first.history.length >= 1 && first.fixed.includes('MEMORY.md'), first.text);
  // Lo que escribe la IA por su cuenta queda pendiente hasta que se guarda una versión.
  fs.writeFileSync(at('tienda', '.necodemicon', 'memory', 'hechos', 'envios.md'), '# Envíos\n\nEn 24 horas.\n');
  assert.match((await call('GET', `${M}/changes`)).data.diff, /En 24 horas/, 'lo pendiente se ve antes de guardarlo');
  assert.equal((await call('POST', `${M}/commit`, { message: 'Envíos' })).status, 200);
  assert.equal((await call('GET', `${M}/changes`)).data.diff, '');
  // Lo que se edita en el dashboard se guarda como versión al momento.
  assert.equal((await call('PUT', `${M}/file?path=pagos.md`, { content: '# Pagos\n\nCon tarjeta.\n' })).status, 200);
  const after1 = (await call('GET', M)).data;
  assert.equal(after1.titles['pagos.md'], 'Pagos');
  assert.equal(after1.history.length, first.history.length + 2);
  assert.match((await call('GET', `${M}/changes?commit=${after1.history[0].hash}`)).data.diff, /Con tarjeta/);
  assert.equal((await call('DELETE', `${M}/file?path=raw/nada.md`)).status, 400, 'las fuentes no se borran desde aquí');
  assert.equal((await call('DELETE', `${M}/file?path=pagos.md`)).status, 200);
  assert.ok(!fs.existsSync(at('tienda', '.necodemicon', 'memory', 'hechos', 'pagos.md')));
  assert.equal((await call('POST', `${M}/restore`, { commit: after1.history[0].hash })).status, 200);
  assert.ok(fs.existsSync(at('tienda', '.necodemicon', 'memory', 'hechos', 'pagos.md')), 'vuelve la página borrada');
  assert.equal((await call('POST', `${M}/restore`, { commit: '--hard' })).status, 400);

  // Decisiones: sin memoria de decisiones van a docs/decisions y se pueden corregir.
  const d = (await call('POST', `${W}/decisions`, { title: 'Usar Stripe', context: 'Cobrar', text: 'Stripe' })).data;
  const file = path.basename(d.file);
  assert.match(file, /^0001-/, JSON.stringify(d));
  assert.equal((await call('PUT', `${W}/decisions/file?path=${file}`, { content: '# Usar Stripe\n\nCorregida.\n' })).status, 200);
  assert.match(fs.readFileSync(at('tienda', 'docs', 'decisions', file), 'utf8'), /Corregida/);
  assert.equal((await call('PUT', `${W}/decisions/file?path=../manifest.md`, { content: 'x' })).status, 400);

  // Una colección añadida para todo el equipo aparece en el marketplace de cada proyecto y en las plantillas.
  const col = at('coleccion');
  fs.mkdirSync(path.join(col, 'agents'), { recursive: true });
  fs.mkdirSync(path.join(col, 'templates', 'tienda-base'), { recursive: true });
  fs.writeFileSync(path.join(col, 'agents', 'vendedor.md'), '---\ndescription: Vende\n---\nVende cosas.\n');
  fs.writeFileSync(path.join(col, 'templates', 'tienda-base', 'template.yaml'), 'name: Tienda base\ndescription: Para tiendas\n');
  assert.equal((await call('POST', '/api/hub/marketplaces', { ref: at('no-existe') })).status, 400);
  assert.equal((await call('POST', '/api/hub/marketplaces', { ref: col })).status, 200);
  assert.ok((await call('GET', '/api/hub/templates')).data.templates.some((t) => t.id === `${col}#templates/tienda-base`));
  const market = (await call('GET', `${W}/marketplace?kind=agents`)).data;
  assert.ok(market.sources.includes(col) && market.items.some((x) => x.name === 'vendedor'), market.text);
  assert.equal((await call('DELETE', `/api/hub/marketplaces?ref=${encodeURIComponent(col)}`)).status, 200);
  assert.ok(!(await call('GET', `${W}/marketplace`)).data.sources.includes(col));
});
