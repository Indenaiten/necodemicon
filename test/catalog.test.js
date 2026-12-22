// Catálogo: crear, guardar código propio, publicar versiones, usar piezas y actualizar las copias sin perder cambios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import YAML from 'yaml';
import { initProject } from '../src/manifest.js';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const cat = await import('../src/catalog.js');
const { storyPage, getComponent } = await import('../src/components.js');

const project = (files = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-cat-'));
  spawnSync('git', ['init', '-q'], { cwd: root });
  initProject(root, { name: 'demo', assistants: ['opencode'] });
  write(root, files);
  return root;
};
const write = (root, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); } };
const read = (root, f) => fs.readFileSync(path.join(root, f), 'utf8');
const LINES = Array.from({ length: 12 }, (_, i) => `linea ${i + 1}`).join('\n');

test('catálogo: una pieza nueva tiene versión, historial y git propio, y los asistentes la ven sin añadirla', async () => {
  const root = project();
  assert.equal(cat.overview(root).exists, false);
  cat.create(root, { kind: 'component', name: 'tarjeta-precio', description: 'Precio con oferta' });
  const p = cat.detail(root, 'root', 'component:tarjeta-precio');
  assert.deepEqual([p.version, p.origin, p.editable, p.unreleased], ['1.0.0', 'catalog', true, []]);
  assert.match(p.changelog, /## \[1\.0\.0\]/);
  assert.match(read(root, '.gitignore'), /^\/catalog\/$/m);
  assert.ok(fs.existsSync(path.join(root, 'catalog', '.git')));
  const { testComponent } = await import('../src/components.js');
  assert.equal((await testComponent(getComponent(root, 'root', 'tarjeta-precio'))).ok, true, 'el esqueleto pasa su test');
  assert.match(storyPage(getComponent(root, 'root', 'tarjeta-precio'), 0), /<tarjeta-precio text="Hola">[\s\S]*src="\.\/tarjeta-precio\.js"/);
  for (const bad of ['Mayus', '../x', '', 'a b']) assert.throws(() => cat.create(root, { name: bad }), /Nombre no válido/);
  assert.throws(() => cat.create(root, { name: 'tarjeta-precio' }), /Ya existe/);
});

test('catálogo: guardar código de una app como pieza lo deja enlazado a ella', () => {
  const root = project({ 'apps/web/src/ui/boton.js': 'export const a = 1;\n', 'apps/web/src/ui/css/boton.css': 'a{}', 'apps/web/src/ui/boton.test.js': '', '.env': 'X=1' });
  const r = cat.harvest(root, { name: 'boton', files: ['apps/web/src/ui/boton.js', 'apps/web/src/ui/css/boton.css', 'apps/web/src/ui/boton.test.js'], stack: ['js'] });
  assert.deepEqual(r.files, ['boton.js', 'css/boton.css', 'boton.test.js']);
  const p = cat.detail(root, 'root', r.id);
  assert.deepEqual(p.files, ['boton.js', 'css/boton.css']); assert.equal(p.test, 'node --test');
  assert.deepEqual(p.usages.map((u) => [u.dest, u.modified, u.outdated]), [['apps/web/src/ui', [], false]]);
  write(root, { 'apps/web/.npmrc': '//r/:_authToken=x', 'apps/web/id_rsa': 'x' });
  for (const f of ['.env', 'apps/web/.npmrc', 'apps/web/id_rsa']) assert.throws(() => cat.harvest(root, { name: 'x', files: [f] }), /contraseñas/);
  assert.throws(() => cat.harvest(root, { name: 'x', files: ['../fuera.js'] }), /no está en el código/);
  assert.throws(() => cat.harvest(root, { name: 'x', files: ['.necodemicon/manifest.yaml'] }), /no está en el código/);
  assert.throws(() => cat.harvest(root, { name: 'x', files: [] }), /al menos un fichero/);
});

test('catálogo: publicar sube la versión, conserva la ficha y exige contar el cambio', () => {
  const root = project();
  cat.create(root, { kind: 'snippet', name: 'suma' });
  const card = cat.readCard(root, 'component:suma');
  cat.saveCard(root, 'component:suma', `# comentario mío\n${card.text}`);
  assert.throws(() => cat.saveCard(root, 'component:suma', 'a: [1'), /YAML/);
  assert.throws(() => cat.release(root, 'component:suma', { notes: ' ' }), /Cuenta qué ha cambiado/);
  assert.deepEqual(cat.detail(root, 'root', 'component:suma').unreleased, ['component.yaml']);
  assert.equal(cat.release(root, 'component:suma', { level: 'minor', notes: '- Suma decimales\n- Más rápida' }).version, '1.1.0');
  const p = cat.detail(root, 'root', 'component:suma');
  assert.match(p.changelog, /## \[1\.1\.0\][^\n]*\n\n- Suma decimales\n- Más rápida\n\n## \[1\.0\.0\]/);
  assert.match(cat.readCard(root, 'component:suma').text, /^# comentario mío\n[\s\S]*version: 1\.1\.0/);
  assert.throws(() => cat.release(root, 'component:suma', { notes: 'nada' }), /No hay cambios/);
  assert.deepEqual(['patch', 'minor', 'major'].map((l) => cat.bump('1.2.3', l)), ['1.2.4', '1.3.0', '2.0.0']);
});

test('catálogo: actualizar una copia fusiona tus cambios, y si chocan no escribe nada sin pedirlo', () => {
  const root = project({ 'apps/web/lib.js': `${LINES}\n` });
  cat.harvest(root, { name: 'lib', type: 'snippet', files: ['apps/web/lib.js'] });
  cat.use(root, 'root', 'lib', 'apps/otra');
  assert.throws(() => cat.use(root, 'root', 'lib', 'apps/otra'), /Ya existen/);
  // Tu cambio (con finales de línea de Windows) y uno distinto en la pieza.
  write(root, { 'apps/otra/lib.js': `${LINES}\n`.replace('linea 2', 'linea 2 mía').replace(/\n/g, '\r\n') });
  cat.saveFile(root, 'component:lib', 'lib.js', `${LINES}\n`.replace('linea 11', 'linea 11 nueva'));
  cat.release(root, 'component:lib', { notes: 'Cambia la 11' });
  const uses = Object.fromEntries(cat.listUses(root).map((u) => [u.dest, u]));
  assert.deepEqual([uses['apps/web'].outdated, uses['apps/web'].modified, uses['apps/otra'].outdated, uses['apps/otra'].modified], [true, [], true, ['lib.js']]);
  const plan = cat.previewUpdate(root, 'root', uses['apps/otra'].id);
  assert.deepEqual([plan.from, plan.to, plan.conflicts, plan.files[0].action], ['1.0.0', '1.0.1', 0, 'fusiona']);
  assert.match(plan.diff, /-linea 11\n\+linea 11 nueva/);
  cat.updateUse(root, 'root', uses['apps/otra'].id);
  const mine = read(root, 'apps/otra/lib.js');
  assert.ok(mine.includes('linea 2 mía\r\n') && mine.includes('linea 11 nueva\r\n'), 'lo tuyo y lo nuevo, con tus finales de línea');
  assert.deepEqual(cat.listUses(root).find((u) => u.dest === 'apps/otra').outdated, false);

  // La misma línea en los dos sitios.
  write(root, { 'apps/web/lib.js': `${LINES}\n`.replace('linea 11', 'linea 11 distinta') });
  assert.throws(() => cat.updateUse(root, 'root', uses['apps/web'].id), /chocan/);
  assert.match(read(root, 'apps/web/lib.js'), /linea 11 distinta/);
  assert.equal(cat.updateUse(root, 'root', uses['apps/web'].id, { conflicts: true }).conflicts, 1);
  assert.match(read(root, 'apps/web/lib.js'), /<<<<<<< Tu copia\nlinea 11 distinta\n[\s\S]*linea 11 nueva\n>>>>>>> lib 1\.0\.1/);
  cat.removePiece(root, 'component:lib');
  assert.equal(cat.listUses(root).every((u) => u.gone), true);
  cat.forgetUse(root, uses['apps/web'].id);
  assert.equal(cat.listUses(root).length, 1);
  assert.throws(() => cat.forgetUse(root, '../../x'), /no existe/);
});

test('catálogo: copia propia de una pieza de Necodemicon', async () => {
  const root = project(), { addResource } = await import('../src/ops.js');
  addResource(root, 'root', 'component', 'toast');
  assert.throws(() => cat.readCard(root, 'component:toast'), /copia propia/);
  cat.adopt(root, 'root', 'component:toast');
  const p = cat.detail(root, 'root', 'component:toast');
  assert.equal(p.origin, 'catalog'); assert.equal(p.editable, true);
});

test('catálogo: documentos desde plantilla', () => {
  const root = project();
  for (const d of cat.listDocuments(root)) {
    const vars = Object.fromEntries(d.variables.map((v) => [v.name, 'x']));
    const r = cat.fillDocument(root, d.name, { title: `Prueba de ${d.name}`, vars, write: false });
    assert.ok(d.description && r.text.length > 60 && /\.md$/.test(r.path), d.name);
    assert.ok(!/\{\{/.test(r.text + r.path), `${d.name}: queda algo sin rellenar`);
  }
  cat.create(root, { kind: 'document', name: 'acta-equipo', title: 'Acta' });
  const r = cat.fillDocument(root, 'acta-equipo', { title: 'Lunes ñ' });
  assert.equal(r.path, 'docs/lunes-n.md'); assert.match(read(root, r.path), /^# Lunes ñ/);
  assert.throws(() => cat.fillDocument(root, 'acta-equipo', { title: 'Lunes ñ' }), /Ya existe/);
  assert.throws(() => cat.fillDocument(root, 'acta-equipo', { title: 'x', dest: '../fuera.md' }), /dentro del proyecto/);
  assert.throws(() => cat.fillDocument(root, 'acta-equipo', { title: 'x', dest: 'src/x.js' }), /\.md/);
  assert.throws(() => cat.fillDocument(root, 'acta-equipo', { title: '' }), /título/);
});

test('catálogo: las piezas de Necodemicon están completas', () => {
  const base = path.resolve(import.meta.dirname, '..', 'marketplace', 'components');
  for (const n of fs.readdirSync(base)) {
    const d = YAML.parse(fs.readFileSync(path.join(base, n, 'component.yaml'), 'utf8'));
    assert.ok(d.description && d.files?.length && d.test && d.usage, `${n}: incompleta`);
    if (d.type === 'component') assert.ok(d.stories?.length || d.preview, `${n}: sin vista previa`);
    for (const f of [...d.files, d.preview].filter(Boolean)) assert.ok(fs.existsSync(path.join(base, n, f)), `${n}: falta ${f}`);
  }
});
