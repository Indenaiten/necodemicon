// Plantillas de app (`neco create`): sustitución, filtros, renombres, binarios, errores y CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fill, resolveVars, createApp, listApps, getApp } from '../src/apps.js';
import { addGlobalMarketplace, globalMarketplaces, removeGlobalMarketplace } from '../src/resources.js';
import { initProject, loadManifest, updateRaw, ROOT_WS } from '../src/manifest.js';

const NECO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'neco.js');
const tmp = (p = 'neco-apps-') => fs.mkdtempSync(path.join(os.tmpdir(), p));

/** Marketplace con una plantilla «hola»: variables, renombres, un binario y rutas con variables. */
function marketplace() {
  const mk = tmp('neco-mk-');
  const t = path.join(mk, 'apps', 'hola', 'template');
  fs.mkdirSync(path.join(t, 'src', '{{neco.nombre~slug}}'), { recursive: true });
  fs.writeFileSync(path.join(mk, 'apps', 'hola', 'app.yaml'), [
    'description: App de prueba',
    'stack: [node]',
    'variables:',
    '  - { name: nombre, required: true, description: Nombre de la app }',
    '  - { name: marca, default: "{{neco.nombre|upper}}" }',
    '  - { name: puerto, default: "3000" }',
    'after: [npm install]',
  ].join('\n'));
  fs.writeFileSync(path.join(t, 'README.md'), '# {{neco.nombre}}\n{{ neco.marca }} · {{neco.nombre|slug}} · {{neco.nombre|title}} · {{neco.carpeta}} · {{neco.anio}}\n');
  fs.writeFileSync(path.join(t, 'config.json'), '{ "name": "{{neco.nombre|json}}", "port": {{neco.puerto}} }\n');
  fs.writeFileSync(path.join(t, 'index.html'), '<title>{{neco.nombre|html}}</title>\n');
  fs.writeFileSync(path.join(t, 'src', '{{neco.nombre~slug}}', 'main.js'), "export const app = '{{neco.nombre|slug}}';\n");
  fs.writeFileSync(path.join(t, '_gitignore'), 'node_modules/\n');
  fs.writeFileSync(path.join(t, '_env.example'), 'PORT={{neco.puerto}}\n');
  // binario con una marca dentro: no se toca
  fs.writeFileSync(path.join(t, 'logo.bin'), Buffer.concat([Buffer.from([0, 1, 2, 0]), Buffer.from('{{neco.nombre}}')]));
  return mk;
}

test('fill: variables, filtros y espacios', () => {
  const vars = { n: 'Mi App «Ñandú» & <co>', p: '8080' };
  assert.equal(fill('{{neco.n|slug}}', vars), 'mi-app-nandu-co');
  assert.equal(fill('{{ neco.n | upper }}', vars), 'MI APP «ÑANDÚ» & <CO>');
  assert.equal(fill('{{neco.n|html}}', vars), 'Mi App «Ñandú» &amp; &lt;co&gt;');
  assert.equal(fill('"{{neco.n|json}}"', { n: 'a "b"\nc' }), '"a \\"b\\"\\nc"');
  assert.equal(fill('{{neco.n|lower|title}}', { n: 'HOLA MUNDO' }), 'Hola Mundo');
  assert.equal(fill('{{neco.p}} {{otra.cosa}} {{ neco }}', vars), '8080 {{otra.cosa}} {{ neco }}');
  assert.throws(() => fill('{{neco.nada}}', vars, 'a.txt'), /nada.*a\.txt/);
  assert.throws(() => fill('{{neco.n|reves}}', vars), /Filtro desconocido «reves»/);
});

test('resolveVars: dados, por defecto que usan otras, integradas, obligatorias y desconocidas', () => {
  const app = { variables: [{ name: 'nombre', required: true }, { name: 'marca', default: '{{neco.nombre|upper}}' }, { name: 'extra' }] };
  const r = resolveVars(app, { nombre: 'Lola' }, { folder: '/x/mi-carpeta' });
  assert.equal(r.vars.marca, 'LOLA');
  assert.equal(r.vars.extra, '');
  assert.equal(r.vars.carpeta, 'mi-carpeta');
  assert.match(r.vars.fecha, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(r.missing, []);
  const r2 = resolveVars(app, { otra: '1', nombre: '' });
  assert.deepEqual(r2.missing.map((v) => v.name), ['nombre']);
  assert.deepEqual(r2.unknown, ['otra']);
});

test('createApp: genera, renombra, sustituye rutas y respeta los binarios', () => {
  const mk = marketplace();
  const app = getApp('hola', { from: mk, cwd: tmp() });
  assert.equal(app.description, 'App de prueba');
  const dest = path.join(tmp(), 'nueva');
  const r = createApp(app, dest, { nombre: 'Tienda Ñu' });
  const read = (f) => fs.readFileSync(path.join(dest, f), 'utf8');
  assert.deepEqual(r.files.sort(), ['.env.example', '.gitignore', 'README.md', 'config.json', 'index.html', 'logo.bin', 'src/tienda-nu/main.js']);
  assert.match(read('README.md'), new RegExp(`# Tienda Ñu\nTIENDA ÑU · tienda-nu · Tienda Ñu · nueva · ${new Date().getFullYear()}`));
  assert.deepEqual(JSON.parse(read('config.json')), { name: 'Tienda Ñu', port: 3000 });
  assert.equal(read('.env.example'), 'PORT=3000\n');
  assert.equal(read('src/tienda-nu/main.js'), "export const app = 'tienda-nu';\n");
  assert.ok(fs.readFileSync(path.join(dest, 'logo.bin')).includes('{{neco.nombre}}'));
});

test('createApp: carpeta ocupada, --force, --dry-run y errores sin dejar nada a medias', () => {
  const mk = marketplace();
  const app = getApp('hola', { from: mk });
  const dest = tmp();
  fs.writeFileSync(path.join(dest, 'ya.txt'), 'x');
  assert.throws(() => createApp(app, dest, { nombre: 'a' }), /no está vacía/);
  assert.equal(createApp(app, dest, { nombre: 'a' }, { force: true }).files.length, 7);

  const dry = path.join(tmp(), 'seco');
  assert.equal(createApp(app, dry, { nombre: 'a' }, { dryRun: true }).files.length, 7);
  assert.equal(fs.existsSync(dry), false);

  assert.throws(() => createApp(app, path.join(tmp(), 'f'), {}), /Faltan variables obligatorias: nombre \(Nombre de la app\)/);
  assert.throws(() => createApp(app, path.join(tmp(), 'f'), { nombre: 'a', color: 'x' }), /no conoce: color/);

  // una marca rota en el último archivo no deja la carpeta a medias
  fs.writeFileSync(path.join(mk, 'apps', 'hola', 'template', 'zz.txt'), '{{neco.noexiste}}');
  const half = path.join(tmp(), 'medias');
  assert.throws(() => createApp(app, half, { nombre: 'a' }), /noexiste/);
  assert.equal(fs.existsSync(half), false);
});

test('createApp: una variable no puede sacar archivos de la carpeta', () => {
  const mk = marketplace();
  const app = getApp('hola', { from: mk });
  fs.writeFileSync(path.join(app.template, '{{neco.marca}}.txt'), 'x');
  for (const marca of ['../fuera', 'C:/x', 'a\\..\\b']) {
    assert.throws(() => createApp(app, path.join(tmp(), 'f'), { nombre: 'a', marca }), /Ruta inválida/, marca);
  }
});

test('listApps: --from, marketplaces del proyecto y globales (NECO_HOME)', () => {
  const home = tmp('neco-home-');
  const old = process.env.NECO_HOME;
  process.env.NECO_HOME = home;
  try {
    const mk = marketplace();
    const outside = tmp();
    assert.equal(listApps({ cwd: outside }).some((a) => a.name === 'hola'), false);

    assert.equal(addGlobalMarketplace(mk), path.resolve(mk));
    addGlobalMarketplace(mk); // sin duplicados
    assert.deepEqual(globalMarketplaces(), [path.resolve(mk)]);
    assert.equal(listApps({ cwd: outside }).find((a) => a.name === 'hola')?.source, path.resolve(mk));
    removeGlobalMarketplace(mk);
    assert.deepEqual(globalMarketplaces(), []);

    // marketplace del proyecto
    const root = tmp('neco-proj-');
    initProject(root, { name: 'p', assistants: ['claude'] });
    updateRaw(root, ROOT_WS, (raw) => { raw.marketplace = [...(raw.marketplace || []), mk]; });
    assert.ok(loadManifest(root, ROOT_WS).marketplace.includes(mk));
    assert.ok(listApps({ cwd: path.join(root) }).some((a) => a.name === 'hola'));

    // un marketplace que no existe se avisa, no rompe la lista
    const r = listApps({ cwd: outside, from: path.join(outside, 'no-existe') });
    assert.equal(r.warnings.length, 1);
    assert.throws(() => getApp('nada', { cwd: outside }), /No hay ninguna plantilla de app "nada"/);
  } finally {
    if (old == null) delete process.env.NECO_HOME; else process.env.NECO_HOME = old;
  }
});

test('CLI: neco create lista, muestra y crea fuera de un proyecto', () => {
  const mk = marketplace();
  const cwd = tmp();
  const env = { ...process.env, NECO_HOME: tmp('neco-home-'), NO_COLOR: '1' };
  const neco = (...args) => spawnSync(process.execPath, [NECO, ...args], { cwd, env, encoding: 'utf8' });

  const list = neco('create', '--from', mk);
  assert.equal(list.status, 0, list.stderr);
  assert.match(list.stdout, /hola/);

  const show = neco('create', 'show', 'hola', '--from', mk, '--json');
  assert.equal(show.status, 0, show.stderr);
  assert.equal(JSON.parse(show.stdout).variables[0].name, 'nombre');

  const missing = neco('create', 'hola', 'app1', '--from', mk, '--yes');
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Faltan variables obligatorias/);

  const ok = neco('create', 'hola', 'app1', 'nombre=Mi Web', '--var', 'puerto=8080', '--from', mk, '--yes', '--json');
  assert.equal(ok.status, 0, ok.stderr);
  const res = JSON.parse(ok.stdout);
  assert.equal(res.vars.puerto, '8080');
  assert.equal(fs.readFileSync(path.join(cwd, 'app1', '.env.example'), 'utf8'), 'PORT=8080\n');
  assert.ok(fs.existsSync(path.join(cwd, 'app1', 'src', 'mi-web', 'main.js')));

  const dry = neco('create', 'hola', 'app2', 'nombre=x', '--from', mk, '--yes', '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(fs.existsSync(path.join(cwd, 'app2')), false);

  const glob = neco('marketplace', 'add', mk, '--global');
  assert.equal(glob.status, 0, glob.stderr);
  assert.match(neco('create').stdout, /hola/);
});

test('apps del proyecto: nuevas, con su propio git, vacías o desde una plantilla', async () => {
  const { newApp } = await import('../src/apps.js');
  const { reposState, repoDir, fetchRepos, syncRepos } = await import('../src/repos.js');
  const { install } = await import('../src/install.js');
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const g = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8', env }).stdout.trim();
  const root = tmp('neco-apps-proy-');
  g(root, 'init', '-q');
  initProject(root, { name: 'p', assistants: ['opencode'] });
  const mk = marketplace();

  const web = newApp(root, ROOT_WS, { name: 'Mi Web', template: 'hola', from: mk, vars: { puerto: '8080' } });
  assert.equal(web.name, 'mi-web');
  assert.equal(web.path, 'workspace/mi-web');
  assert.deepEqual(web.after, ['npm install']);
  const dir = path.join(root, 'workspace', 'mi-web');
  assert.match(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), /^# Mi Web\n/, 'el nombre va a la plantilla');
  assert.match(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), /"port": 8080/);
  assert.equal(g(dir, 'rev-list', '--count', 'HEAD'), '1', 'su propio git, con el primer commit');
  assert.equal(g(dir, 'status', '--porcelain'), '');
  assert.ok(fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split(/\r?\n/).includes('/workspace/mi-web/'), 'el git del proyecto no la incluye');
  assert.deepEqual(loadManifest(root).repos.find((r) => r.name === 'mi-web'), { name: 'mi-web', source: 'workspace/mi-web', mode: 'local' });

  const lib = newApp(root, ROOT_WS, { name: 'Lib', folder: 'packages/lib' });
  assert.equal(lib.path, 'packages/lib');
  assert.equal(fs.readFileSync(path.join(root, 'packages', 'lib', 'README.md'), 'utf8'), '# Lib\n\n', 'vacía: solo un README');

  const st = reposState(root, ROOT_WS);
  assert.deepEqual(st.map((r) => [r.name, r.mode, r.downloaded, r.tags[0]]), [['mi-web', 'local', true, 'LOCAL'], ['lib', 'local', true, 'LOCAL']]);
  assert.equal(repoDir(root, ROOT_WS, 'lib'), path.join(root, 'packages', 'lib'), 'se trabaja en su carpeta, no en runtimes/');
  assert.ok(fetchRepos(root, ROOT_WS).every((r) => r.ok), 'sin remoto no hay nada que consultar y no es un error');
  const log = [];
  syncRepos(root, loadManifest(root), path.join(root, 'runtimes', 'root'), { log: (m) => log.push(m) });
  assert.deepEqual(log, [], 'no se descarga nada');
  assert.ok(!fs.existsSync(path.join(root, 'runtimes', 'root', 'repos')));
  install(root, ROOT_WS, { skipRepos: true });
  const agents = fs.readFileSync(path.join(root, 'runtimes', 'root', 'AGENTS.md'), 'utf8');
  assert.match(agents, /`\.\.\/\.\.\/workspace\/mi-web` — app del proyecto, con su propio git/, 'los asistentes saben dónde está');
  assert.doesNotMatch(agents, /repos\/mi-web/);

  // Su documentación sale en la página de Documentación, como la de los repositorios descargados en runtimes/.
  const { docSets } = await import('../src/docs.js');
  updateRaw(root, ROOT_WS, (m) => { m.repos.push({ name: 'api', source: 'github:org/api', mode: 'clone' }); });
  fs.mkdirSync(path.join(root, 'runtimes', 'root', 'repos', 'api', 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'runtimes', 'root', 'repos', 'api', 'README.md'), '# API\n');
  fs.writeFileSync(path.join(root, 'runtimes', 'root', 'repos', 'api', 'docs', 'uso.md'), '# Uso\n');
  const sets = docSets(root);
  assert.deepEqual(sets.filter((x) => x.repo).map((x) => [x.id, x.name, x.pages]), [['workspace/mi-web', 'mi-web', ['README.md']], ['packages/lib', 'lib', ['README.md']], ['runtimes/root/repos/api', 'api', ['README.md', 'docs/uso.md']]]);
  assert.equal(sets.filter((x) => x.id === 'workspace/mi-web').length, 1, 'una sola vez');
  updateRaw(root, ROOT_WS, (m) => { m.repos = m.repos.filter((r) => r.name !== 'api'); });

  assert.throws(() => newApp(root, ROOT_WS, { name: 'Lib', folder: 'otra' }), /Ya hay un repositorio o una app que se llama lib/);
  assert.throws(() => newApp(root, ROOT_WS, { name: 'x', folder: '../fuera' }), /dentro del proyecto/);
  assert.throws(() => newApp(root, ROOT_WS, { name: 'y', folder: '.oculta' }), /dentro del proyecto/);
  fs.mkdirSync(path.join(root, 'ocupada'));
  fs.writeFileSync(path.join(root, 'ocupada', 'a.txt'), 'a');
  assert.throws(() => newApp(root, ROOT_WS, { name: 'z', folder: 'ocupada' }), /no está vacía/);
  assert.throws(() => newApp(root, ROOT_WS, { name: '' }), /Ponle un nombre/);
});
