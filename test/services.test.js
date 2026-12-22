// Servicios: el catálogo (también los de varios contenedores), los propios en service/ y los compose de las apps.
// No arranca nada: lo que hace falta Docker se comprueba con `docker compose config` solo si Docker está.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import YAML from 'yaml';
import { initProject } from '../src/manifest.js';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const services = await import('../src/services.js');
const { setRequiredProgram } = await import('../src/machine.js');
const hasDocker = spawnSync('docker', ['compose', 'version'], { windowsHide: true }).status === 0;

function tmpProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-svc-'));
  initProject(root, { name: 'demo', assistants: ['opencode'] });
  return root;
}

test('servicios: cada servicio del catálogo está bien escrito', () => {
  const root = tmpProject();
  const cat = services.serviceCatalog(root);
  for (const name of ['penpot', 'affine', 'tolgee', 'weblate', 'graylog', 'activepieces', 'crawl4ai', 'rustdesk']) assert.ok(cat.some((s) => s.name === name), `falta ${name}`);
  for (const s of cat) {
    assert.ok(s.description, `${s.name}: sin descripción`);
    assert.ok(s.category, `${s.name}: sin categoría`);
    if (!s.compose) continue;
    for (const [k, v] of Object.entries(s.compose.services)) {
      assert.ok(k === s.name || k.startsWith(`${s.name}-`), `${s.name}: el contenedor «${k}» debe empezar por «${s.name}-» (para no chocar con otros)`);
      assert.ok(v.image, `${s.name}/${k}: sin imagen`);
      for (const vol of v.volumes || []) { const src = String(vol).split(':')[0]; if (/^[\w-]+$/.test(src)) assert.ok(src.startsWith(`${s.name}-`) && s.compose.volumes?.[src] !== undefined, `${s.name}/${k}: el volumen «${src}» debe declararse y empezar por «${s.name}-»`); }
      for (const d of [].concat(Array.isArray(v.depends_on) ? v.depends_on : Object.keys(v.depends_on || {}))) assert.ok(s.compose.services[d], `${s.name}/${k}: depende de «${d}», que no existe`);
    }
    for (const j of s.jobs || []) assert.ok(s.compose.services[j], `${s.name}: el trabajo «${j}» no existe`);
  }
  // Dos servicios del catálogo no deberían pedir el mismo puerto (salvo los que se sustituyen: redis y valkey).
  const seen = new Map();
  for (const s of cat) for (const p of services.hostPorts(s)) { if (seen.has(p) && !['redis', 'valkey'].includes(s.name)) assert.fail(`El puerto ${p} lo piden ${seen.get(p)} y ${s.name}`); seen.set(p, s.name); }
});

test('servicios: los de varios contenedores se generan con secretos del entorno, puertos locales y trabajos', () => {
  const root = tmpProject();
  const r = services.addServices(root, ['penpot', 'affine', 'rustdesk', 'crawl4ai']);
  const doc = YAML.parse(fs.readFileSync(r.file, 'utf8'));
  assert.deepEqual(services.expand(root, ['penpot']).sort(), ['penpot-backend', 'penpot-exporter', 'penpot-frontend', 'penpot-mcp', 'penpot-postgres', 'penpot-valkey']);
  assert.equal(doc.services['penpot-frontend'].ports[0], '127.0.0.1:9010:8080', 'solo en este equipo');
  assert.equal(doc.services['rustdesk-hbbs'].ports[0], '21115:21115', 'con lan: true se abre a la red');
  assert.match(doc.services['penpot-backend'].environment.PENPOT_SECRET_KEY, /^\$\{PENPOT_SECRET_KEY:-/, 'la clave sale del entorno, no del fichero');
  assert.equal(doc.services['affine-migration'].restart, undefined, 'un trabajo que termina no se reinicia');
  assert.equal(doc.services.affine.restart, 'unless-stopped');
  assert.equal(doc.services.crawl4ai.shm_size, '1g');
  assert.ok(doc.volumes['penpot-assets'] !== undefined && doc.volumes['affine-postgres'] !== undefined);
  assert.ok(services.servicesSecrets(root).includes('PENPOT_SECRET_KEY'));
  assert.match(services.agentsSection(root), /\*\*penpot\*\*/);
  services.removeService(root, 'affine');
  assert.ok(!YAML.parse(fs.readFileSync(r.file, 'utf8')).services.affine);
});

test('servicios: propios en service/, copiados del catálogo, y los compose de las apps', () => {
  const root = tmpProject();
  const a = services.createOwn(root, { name: 'Mi API', dockerfile: true });
  assert.equal(a.file, 'service/mi-api/compose.yaml');
  assert.ok(a.dockerfile);
  assert.match(fs.readFileSync(path.join(root, a.file), 'utf8'), /build: \./);
  const b = services.createOwn(root, { from: 'postgres', name: 'pg' });
  const pg = YAML.parse(fs.readFileSync(path.join(root, b.file), 'utf8'));
  assert.equal(pg.services.pg.environment.POSTGRES_PASSWORD, '${POSTGRES_PASSWORD:-app}');
  assert.deepEqual(pg.services.pg.ports, ['127.0.0.1:5432:5432']);
  assert.ok(pg.volumes['pg-data'] !== undefined);
  assert.throws(() => services.createOwn(root, { name: 'pg' }), /Ya existe/);
  fs.writeFileSync(path.join(root, 'compose.yaml'), 'name: tienda\nservices:\n  web:\n    image: nginx:alpine\n');
  assert.deepEqual(services.ownServices(root).map((s) => s.name), ['mi-api', 'pg']);
  assert.deepEqual(services.appComposes(root).map((s) => [s.name, s.file, s.project]), [['Proyecto', 'compose.yaml', 'tienda']]);
  assert.equal(services.target(root, 'own:pg').project, 'neco-demo-pg');
  assert.throws(() => services.target(root, 'own:nada'), /No existe/);
  services.removeOwn(root, 'pg');
  assert.ok(!fs.existsSync(path.join(root, 'service', 'pg')));
});

test('servicios: solo se editan compose, Dockerfile y .env.example del proyecto', () => {
  const root = tmpProject();
  const f = services.saveFile(root, 'service/x/compose.yaml', 'services:\n  x:\n    image: alpine\n');
  assert.equal(f.exists, true);
  assert.throws(() => services.saveFile(root, 'service/x/compose.yaml', 'services: [', { base: f.modified }), /YAML no válido/);
  assert.throws(() => services.saveFile(root, 'service/x/compose.yaml', 'a: 1\n', { base: '2000-01-01T00:00:00.000Z' }), /ha cambiado fuera/);
  for (const bad of ['package.json', '../fuera/compose.yaml', 'manifest/services/compose.yaml', 'service/x/.env']) assert.throws(() => services.readFile(root, bad), /Solo se editan/, bad);
  assert.equal(services.readFile(root, 'apps/web/Dockerfile').exists, false, 'uno nuevo se puede crear');
});

test('servicios: Docker da por bueno el compose generado con todo el catálogo', { skip: !hasDocker }, async () => {
  const root = tmpProject();
  const all = services.serviceCatalog(root).map((s) => s.name).filter((n) => n !== 'valkey');
  const r = services.addServices(root, all);
  const v = await services.validateCompose(root, r.file);
  assert.equal(v.ok, true, v.message);
});

test('servicios globales: su lista y su compose están en la carpeta de Necodemicon y no en el proyecto', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-svc-'));
  initProject(root, { name: 'Global' });
  const r = services.addServices(services.GLOBAL, ['redis']);
  assert.equal(r.file, services.composeFile(services.GLOBAL));
  assert.match(fs.readFileSync(r.file, 'utf8'), /name: neco-global[\s\S]*redis:/);
  assert.deepEqual(services.projectServices(root), []);
  const t = services.target(root, 'global:redis');
  assert.equal(t.scope, 'global');
  assert.equal(services.lastOne(t), true);
  assert.ok(t.args.includes(r.file));
  assert.ok(services.allServicesStatus(root).some((s) => s.name === 'redis' && s.scope === 'global'));
  services.removeService(services.GLOBAL, 'redis');
  assert.deepEqual(services.projectServices(services.GLOBAL), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('programas que necesita el proyecto: se apuntan en el manifiesto', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-prog-'));
  initProject(root, { name: 'Programas' });
  assert.deepEqual(setRequiredProgram(root, 'node'), ['node']);
  assert.deepEqual(setRequiredProgram(root, 'node'), ['node']);
  assert.throws(() => setRequiredProgram(root, 'no-existe'), /desconocido/);
  assert.deepEqual(setRequiredProgram(root, 'node', false), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('servicios: la terminal de un contenedor solo acepta contenedores que existen', async () => {
  const s = await import('../src/services.js');
  for (const bad of ['', 'x; rm -rf /', '$(whoami)', '-it', undefined]) await assert.rejects(s.containerShell(bad), /no válido/);
});

test('servicios comunes, privados y globales: los privados no salen del ordenador', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-svc-priv-'));
  initProject(root, { name: 'Tienda' });
  services.addServices(root, ['postgres']);
  const r = services.addServices(root, ['penpot'], { secret: true });
  assert.deepEqual(services.projectServices(root), ['postgres'], 'el manifiesto no lo sabe');
  assert.deepEqual(services.privateServices(root), ['penpot']);
  assert.match(r.private.split(path.sep).join('/'), /\.necodemicon\/private\/services\/compose\.yaml$/);
  const common = YAML.parse(fs.readFileSync(r.file, 'utf8')), mine = YAML.parse(fs.readFileSync(r.private, 'utf8'));
  assert.deepEqual(Object.keys(common.services), ['postgres']);
  assert.ok(mine.services['penpot-frontend']);
  assert.equal(mine.name, common.name, 'el mismo proyecto de compose: al compartirlo no pierde los datos');
  // Ni en lo que lee el equipo (AGENTS.md); sí en lo que se arranca aquí.
  assert.doesNotMatch(services.agentsSection(root), /penpot/);
  assert.equal(services.target(root, 'penpot').scope, 'private');
  assert.equal(services.target(root, 'penpot').args.filter((x) => x === '-f').length, 2);
  // Al quitar uno se quitan solo sus contenedores; al quitar el último, también la red.
  assert.equal(services.lastOne(services.target(root, 'penpot')), false);
  // De privado a común y de vuelta.
  services.shareService(root, 'penpot', true);
  assert.deepEqual([services.projectServices(root), services.privateServices(root)], [['postgres', 'penpot'], []]);
  assert.ok(!fs.existsSync(r.private));
  services.shareService(root, 'postgres', false);
  assert.deepEqual([services.projectServices(root), services.privateServices(root)], [['penpot'], ['postgres']]);
  // Si alguien del equipo lo hace común, deja de contar como privado.
  services.addServices(root, ['postgres']);
  assert.deepEqual(services.privateServices(root), []);
  assert.throws(() => services.shareService(root, 'redis', true), /no está instalado/);
  services.addServices(root, ['redis'], { secret: true });
  services.removeService(root, 'redis');
  assert.deepEqual(services.myServices(root), ['penpot', 'postgres']);
});
