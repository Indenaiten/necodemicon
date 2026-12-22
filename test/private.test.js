// Lo privado de cada persona (notas y sitios) y el equipo único del proyecto.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as notebook from '../src/notebook.js';
import { listPocket, removeFolder, renameTag, saveSite, exportSites } from '../src/pocket.js';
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
  assert.deepEqual(notebook.history(root, b.id), []);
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
