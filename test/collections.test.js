// Colecciones propias del proyecto: crearlas, llenarlas, usarlas como marketplace y quitarlas.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-col-home-')), root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-col-'));
let ops, col, res, man;
before(async () => {
  process.env.NECO_HOME = HOME;
  [ops, col, res, man] = await Promise.all(['ops', 'collections', 'resources', 'manifest'].map((x) => import(`../src/${x}.js`)));
  man.initProject(root, { name: 'Demo', assistants: ['claude'] });
});
after(() => { for (const d of [HOME, root]) fs.rmSync(d, { recursive: true, force: true }); });

test('colecciones: una propia se crea, se llena y se usa como cualquier otra', () => {
  ops.newResource(root, 'root', 'agent', 'revisor', { description: 'Revisa' });
  const { ref } = col.createCollection(root, 'root', { name: 'Mi Equipo', description: 'Lo nuestro' });
  assert.equal(ref, 'manifest/collections/mi-equipo', 'con ruta relativa: vale en el ordenador de cualquiera');
  assert.throws(() => col.createCollection(root, 'root', { name: 'mi equipo' }), /Ya hay/);
  assert.throws(() => col.addToCollection(root, { ref, kind: 'templates', name: 'todo' }), /Añade antes/);

  col.addToCollection(root, { ref, kind: 'agents', name: 'revisor', from: 'local' });
  assert.throws(() => col.addToCollection(root, { ref, kind: 'agents', name: 'revisor', from: 'local' }), /ya tiene/);
  col.addToCollection(root, { ref, kind: 'skills', name: 'Publicar app', description: 'Publica' });
  col.addToCollection(root, { ref, kind: 'templates', name: 'todo' });
  const c = col.collections(root, 'root').find((x) => x.ref === ref);
  assert.deepEqual([c.name, c.type, c.count, c.kinds], ['Mi Equipo', 'own', 3, { agents: 1, skills: 1, templates: 1 }]);

  const items = res.catalog(root, man.loadManifest(root)).filter((x) => x.source === ref);
  assert.deepEqual(items.map((x) => x.name).sort(), ['publicar-app', 'revisor', 'todo']);
  assert.deepEqual(items.find((x) => x.kind === 'templates').contents, { agents: 1, skills: 1 });
  ops.addResource(root, 'root', 'skills', 'publicar-app', ref);
  assert.ok(res.resolveResources(root, man.loadManifest(root)).resources.skills.some((s) => s.name === 'publicar-app' && !s.missing));

  col.saveCollectionItem(root, { ref, kind: 'agents', name: 'revisor', text: '---\ndescription: Mejor\n---\nHola\n' });
  assert.throws(() => col.saveCollectionItem(root, { ref, kind: 'templates', name: 'todo', text: 'a: [1' }), /YAML inválido/);
  col.removeFromCollection(root, { ref, kind: 'agents', name: 'revisor' });
  assert.equal(col.collections(root, 'root').find((x) => x.ref === ref).count, 2);
});

test('colecciones: compartirla con otros proyectos no la duplica, y solo se cambian las propias', () => {
  const ref = 'manifest/collections/mi-equipo';
  col.shareCollection(root, ref);
  const list = col.collections(root, 'root').filter((x) => x.name === 'Mi Equipo');
  assert.deepEqual(list.map((x) => [x.type, x.shared]), [['own', true]]);
  for (const bad of ['builtin', '../fuera', 'manifest/collections', 'github:a/b', '']) assert.throws(() => col.addToCollection(root, { ref: bad, kind: 'agents', name: 'x' }), /no es de este proyecto/);
  col.deleteCollection(root, 'root', ref);
  assert.equal(col.collections(root, 'root').some((x) => x.ref === ref), false);
  assert.ok(fs.readdirSync(path.join(root, '.necodemicon/cache/papelera')).some((n) => n.includes('coleccion-mi-equipo')), 'se guarda en la papelera');
});

test('marketplaces: lo que trae cada colección de este ordenador, y una que falla no rompe el resto', () => {
  const dir = path.join(HOME, 'mia');
  fs.mkdirSync(path.join(dir, 'agents'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'agents', 'revisor.md'), '---\ndescription: Revisa\n---\nRevisa.\n');
  res.addGlobalMarketplace(dir);
  let [builtin, mine] = res.globalCollections();
  assert.ok(builtin.ref === 'builtin' && builtin.items.length > 100);
  assert.deepEqual(mine.items.map((x) => [x.kind, x.name, x.description]), [['agents', 'revisor', 'Revisa']]);
  fs.rmSync(dir, { recursive: true });
  [builtin, mine] = res.globalCollections();
  assert.ok(builtin.items.length > 100 && /No existe/.test(mine.error));
  res.removeGlobalMarketplace(dir);
});
