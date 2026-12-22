// Lo privado de cada persona (notas y sitios) y el equipo único del proyecto.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as notebook from '../src/notebook.js';
import { deleteSite, exportSites, listPocket, removeFolder, renameFolder, renameTag, restoreSite, saveSite, siteHistory, trashSite, visitSite } from '../src/pocket.js';
import { getTeam } from '../src/team.js';
import { saveProfile } from '../src/profile.js';

const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function project(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-priv-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  fs.mkdirSync(path.join(root, 'manifest'));
  fs.writeFileSync(path.join(root, 'manifest', 'manifest.yaml'), 'version: 1\nname: Demo\nassistants: [claude]\n');
  return root;
}
const own = (root, ...p) => path.join(root, '.necodemicon', 'private', ...p);

test('una nota privada no va a git ni sale si no se pide', (t) => {
  const root = project(t);
  const a = notebook.createPage(root, { title: 'Del equipo', body: 'Hola' });
  const b = notebook.createPage(root, { title: 'Mi plan', body: 'Enlaza [[Del equipo]]', private: true });
  assert.equal(b.id, '~/Mi plan');
  assert.equal(b.private, true);
  assert.deepEqual(b.crumbs, []);
  const sub = notebook.createPage(root, { title: 'Detalle', parent: b.id });
  assert.equal(sub.id, '~/Mi plan/Detalle');
  assert.ok(fs.existsSync(own(root, 'notebook', 'Mi plan', 'Detalle.md')));
  notebook.savePage(root, b.id, { body: 'Secreto [[Del equipo]]' });
  notebook.renamePage(root, a.id, 'Compartida');
  assert.match(fs.readFileSync(own(root, 'notebook', 'Mi plan.md'), 'utf8'), /\[\[Compartida\]\]/);
  assert.ok(!/plan|Detalle/i.test(sh(path.join(root, 'notebook'), 'log', '--format=%B')));

  assert.equal(notebook.tree(root).private, undefined);
  assert.equal(notebook.tree(root, { mine: true }).private.length, 1);
  assert.deepEqual(notebook.search(root, 'secreto'), []);
  assert.equal(notebook.search(root, 'secreto', { mine: true }).length, 1);
  assert.deepEqual(notebook.getPage(root, 'Compartida', { mine: false }).backlinks, []);
  assert.equal(notebook.getPage(root, 'Compartida').backlinks[0].id, '~/Mi plan');
  assert.ok(!notebook.graph(root).nodes.some((n) => n.id.startsWith('~')));
});

test('una nota privada tiene historial solo en este ordenador, que va con ella y se borra con ella', (t) => {
  const root = project(t), hist = (...p) => own(root, 'history', 'notebook', ...p);
  const subjects = (id) => notebook.history(root, id).map((v) => v.subject);
  // Una de antes de que hubiera historial: se conserva cómo estaba.
  fs.mkdirSync(own(root, 'notebook'), { recursive: true });
  fs.writeFileSync(own(root, 'notebook', 'Vieja.md'), 'Primera');
  notebook.savePage(root, '~/Vieja', { body: 'Segunda' });
  const old = notebook.history(root, '~/Vieja');
  assert.deepEqual(old.map((v) => v.subject), ['Editada', 'Como estaba']);
  assert.equal(notebook.pageAt(root, '~/Vieja', old[1].hash).trim(), 'Primera');

  // Lo escrito seguido es una sola versión, y guardar sin cambiar nada no hace otra.
  const p = notebook.createPage(root, { title: 'Plan', body: 'Uno', private: true });
  notebook.savePage(root, p.id, { body: 'Uno y dos' });
  assert.deepEqual(subjects(p.id), ['Creada']);
  notebook.savePage(root, p.id, { body: 'Uno y dos' });
  assert.equal(subjects(p.id).length, 1);
  notebook.savePage(root, p.id, { body: 'Tres' });
  fs.writeFileSync(own(root, 'notebook', 'Plan.md'), 'Desde otro editor');
  assert.equal(notebook.pageAt(root, p.id, notebook.history(root, p.id)[0].hash).trim(), 'Desde otro editor');

  // Al cambiar de nombre (aunque solo cambien las mayúsculas) y de sitio, el historial va detrás, también el de las subpáginas.
  notebook.createPage(root, { title: 'Detalle', parent: p.id, body: 'x' });
  assert.equal(subjects(`${p.id}/Detalle`).length, 1);
  notebook.renamePage(root, p.id, 'plan');
  notebook.movePage(root, '~/plan', '~/Vieja');
  assert.equal(subjects('~/Vieja/plan/Detalle').length, 1);
  const v = notebook.history(root, '~/Vieja/plan');
  assert.equal(v.length, 2);
  assert.equal(notebook.restore(root, '~/Vieja/plan', v[1].hash).body.trim(), 'Uno y dos');
  assert.deepEqual(subjects('~/Vieja/plan'), ['Vuelta a una versión anterior', 'Editada', 'Creada']);
  assert.throws(() => notebook.pageAt(root, '~/Vieja/plan', '../../x'), /No se encuentra/);

  // Nada de esto llega al git del notebook, y al compartirla o borrarla no queda nada.
  assert.ok(!fs.existsSync(path.join(root, '.necodemicon', 'private', '.git')));
  assert.ok(!/plan|Vieja|Detalle/i.test(sh(path.join(root, 'notebook'), 'log', '--name-only', '--format=%B')));
  notebook.movePage(root, '~/Vieja/plan');
  assert.ok(!fs.existsSync(hist('Vieja', 'plan')) && !fs.existsSync(hist('Vieja', 'plan.md')));
  assert.ok(!notebook.history(root, 'plan').some((x) => x.subject === 'Editada'));
  notebook.deletePage(root, '~/Vieja');
  assert.ok(!fs.existsSync(hist('Vieja.md')) && !fs.existsSync(hist('Vieja')));
});

test('las versiones de una nota del equipo se leen aunque entonces se llamara de otra forma', (t) => {
  const root = project(t);
  notebook.createPage(root, { title: 'Antes', body: 'Texto largo para que git la siga al cambiarla de nombre.' });
  notebook.renamePage(root, 'Antes', 'Después');
  const list = notebook.history(root, 'Después');
  assert.equal(list.length, 2);
  assert.match(notebook.pageAt(root, 'Después', list[1].hash), /Texto largo/);
});

test('un sitio enseña qué cambió en cada versión, sea del equipo o privado, y se puede volver a una', (t) => {
  const root = project(t);
  for (const priv of [false, true]) {
    let s = saveSite(root, { url: 'https://uno.dev', title: 'Uno', folder: 'Docs', tags: ['a'], private: priv });
    visitSite(root, s.id); // de «Por ver» a «Explorando»
    visitSite(root, s.id); // solo suma una visita: no es una versión
    s = saveSite(root, { description: 'Mis notas', rating: 4 }, s.id);
    const h = siteHistory(root, s.id), all = h.flatMap((v) => v.changes || []);
    assert.equal(h.at(-1).changes, null);
    assert.deepEqual([...new Set(all.map((c) => c.field))].sort(), ['description', 'rating', 'status']);
    assert.equal(!!h[0].author, !priv);
    const back = restoreSite(root, s.id, h.at(-1).hash);
    assert.deepEqual([back.status, back.description, back.rating, back.visits], ['pending', '', 0, 2]);
    assert.equal(siteHistory(root, s.id).length, h.length + 1);
  }
  renameFolder(root, 'Docs', 'Guías');
  assert.ok(siteHistory(root, '~/Guías/uno').length > 2);
  removeFolder(root, 'Guías');
  assert.ok(siteHistory(root, '~/uno').length > 2);
  trashSite(root, '~/uno');
  assert.equal(siteHistory(root, '~/uno')[0].changes[0].field, 'trashed');
  deleteSite(root, '~/uno');
  assert.deepEqual(fs.readdirSync(own(root, 'history', 'pocket')), []);
  assert.ok(!sh(path.join(root, 'pocket'), 'log', '--name-only', '--format=').includes('private'));
});

test('compartir una nota se lleva subpáginas y adjuntos; al revés no se puede', (t) => {
  const root = project(t);
  notebook.createPage(root, { title: 'Guía' });
  const p = notebook.createPage(root, { title: 'Idea', body: '![](adjuntos/foto.png)', private: true });
  notebook.createPage(root, { title: 'Sub', parent: p.id });
  fs.mkdirSync(own(root, 'notebook', 'adjuntos'), { recursive: true });
  fs.writeFileSync(own(root, 'notebook', 'adjuntos', 'foto.png'), 'x');
  const moved = notebook.movePage(root, p.id, 'Guía');
  assert.equal(moved.id, 'Guía/Idea');
  assert.match(moved.body, /\(\.\.\/adjuntos\/foto\.png\)/);
  assert.equal(moved.children[0].id, 'Guía/Idea/Sub');
  assert.ok(fs.existsSync(path.join(root, 'notebook', 'adjuntos', 'foto.png')));
  assert.equal(sh(path.join(root, 'notebook'), 'status', '--porcelain'), '');
  assert.throws(() => notebook.movePage(root, 'Guía', '~'), /historial de git/);
  assert.throws(() => notebook.getPage(root, '~/../../manifest/manifest'), /fuera del notebook/);
});

test('un sitio privado se guarda aparte y se puede compartir', (t) => {
  const root = project(t);
  saveSite(root, { url: 'https://uno.dev', title: 'Uno', folder: 'Docs', tags: ['a'] });
  const s = saveSite(root, { url: 'https://dos.dev', title: 'Dos', folder: 'Docs', tags: ['a'], private: true });
  assert.equal(s.id, '~/Docs/dos');
  assert.equal(s.folder, 'Docs');
  assert.equal(listPocket(root).sites.length, 1);
  assert.equal(listPocket(root, { mine: true }).sites.length, 2);
  assert.ok(!exportSites(root).includes('dos.dev'));
  assert.ok(!sh(path.join(root, 'pocket'), 'log', '--format=%B').includes('Dos'));
  assert.equal(renameTag(root, 'a', 'b'), 2);
  removeFolder(root, 'Docs');
  assert.deepEqual(listPocket(root, { mine: true }).sites.map((x) => x.id).sort(), ['uno', '~/dos']);
  const shared = saveSite(root, { private: false }, '~/dos');
  assert.equal(shared.id, 'dos');
  assert.throws(() => saveSite(root, { private: true }, 'uno'), /historial de git/);
});

test('el equipo son los del perfil y quienes hacen commits, sin repetir', (t) => {
  const root = project(t);
  sh(root, 'init', '-q'); sh(root, 'config', 'user.name', 'Ana'); sh(root, 'config', 'user.email', 'ana@x.io');
  const commit = (name, email) => { fs.appendFileSync(path.join(root, 'f'), name); sh(root, 'add', 'f'); sh(root, '-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '-qm', 'x'); };
  commit('Ana', 'ana@x.io'); commit('Luis Gil', '77+luisg@users.noreply.github.com'); commit('dependabot[bot]', 'b@x.io'); commit('Externo', 'e@x.io');
  saveProfile(root, { team: [{ name: 'Luis Gil Pérez', github: 'luisg', role: 'Diseño' }, { name: 'Externo', email: 'e@x.io', hidden: true }] });
  const team = getTeam(root);
  assert.deepEqual(team.map((p) => p.name), ['Ana', 'Luis Gil Pérez']);
  assert.equal(team[0].me, true);
  assert.equal(team[1].github, 'luisg');
  assert.equal(team[1].commits, 1);
  assert.equal(getTeam(root, { all: true }).length, 3);
});
