// Perfil del proyecto: datos, validación, imagen y lo que ve la IA por el MCP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { getTeam, mergeMembers, plannerMembers, projectActivity, removeMember, saveMember } from '../src/team.js';
import { saveMe } from '../src/me.js';
import { detectStack } from '../src/stack.js';
import { initProject, readRaw, ROOT_WS } from '../src/manifest.js';
import { avatarFile, getProfile, removeAvatar, saveProfile, setAvatar, webOf } from '../src/profile.js';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-pf-home-'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('perfil: guarda, valida y deja el nombre y la descripción en el manifiesto', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-pf-'));
  initProject(root, { name: 'Tienda' });
  assert.deepEqual(getProfile(root).team, []);

  const p = saveProfile(root, { description: 'Recambios online', tagline: '  La tienda   del taller ', website: 'https://tienda.example', stack: 'React, Vite, React', links: [{ url: 'https://x.example' }], team: [{ name: 'Ana', role: 'Frontend', github: '@ana-r' }] });
  assert.equal(p.tagline, 'La tienda del taller');
  assert.deepEqual(p.stack, ['React', 'Vite']);
  assert.deepEqual(p.links, [{ label: 'https://x.example', url: 'https://x.example' }]);
  assert.deepEqual(p.team, [{ name: 'Ana', role: 'Frontend', github: 'ana-r' }]);
  assert.equal(readRaw(root, ROOT_WS).description, 'Recambios online');
  assert.ok(fs.existsSync(path.join(root, 'manifest', 'profile.yaml')));

  // Lo que no llega se queda como estaba; lo vacío desaparece del fichero.
  saveProfile(root, { license: 'MIT', tagline: '' });
  const again = getProfile(root);
  assert.equal(again.license, 'MIT');
  assert.equal(again.tagline, '');
  assert.equal(again.website, 'https://tienda.example');
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'manifest', 'profile.yaml'), 'utf8'), /tagline/);

  assert.throws(() => saveProfile(root, { website: 'tienda.example' }), /no es una dirección web/);
  assert.throws(() => saveProfile(root, { name: '  ' }), /necesita un nombre/);
  assert.throws(() => saveProfile(root, { team: [{ role: 'QA' }] }), /necesita un nombre/);
  assert.throws(() => saveProfile(root, { team: [{ name: 'X', email: 'no-es-correo' }] }), /no es un correo/);
});

test('perfil: la imagen se sustituye, se quita y solo admite imágenes pequeñas', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-pf-'));
  initProject(root, { name: 'Tienda' });
  assert.equal(setAvatar(root, PNG).file, 'avatar.png');
  setAvatar(root, `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`);
  assert.equal(path.basename(avatarFile(root)), 'avatar.svg');
  assert.equal(fs.readdirSync(path.join(root, 'manifest', 'profile')).length, 1, 'la imagen anterior se borra');
  assert.throws(() => setAvatar(root, 'data:text/html;base64,PGgxPg=='), /PNG, JPG/);
  assert.throws(() => setAvatar(root, `data:image/png;base64,${Buffer.alloc(2.1 * 1024 * 1024).toString('base64')}`), /2 MB/);
  removeAvatar(root);
  assert.equal(getProfile(root).avatar, null);
});

test('perfil: la web de un remoto de git', () => {
  assert.equal(webOf('git@github.com:org/tienda.git'), 'https://github.com/org/tienda');
  assert.equal(webOf('https://user:token@gitlab.com/org/tienda.git'), 'https://gitlab.com/org/tienda');
  assert.equal(webOf('ssh://git@github.com/org/tienda.git'), 'https://github.com/org/tienda');
  assert.equal(webOf('/srv/repos/tienda'), '');
});

test('equipo: editar a quien se detecta, ocultarlo, unir dos correos y tecnologías detectadas', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-team-'));
  initProject(root, { name: 'Equipo' });
  const g = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' });
  if (!fs.existsSync(path.join(root, '.git'))) g('init');
  g('config', 'user.name', 'Ana'); g('config', 'user.email', 'ana@x.io');
  const commit = (name, email) => g('-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '--allow-empty', '-m', `feat: de ${name}`);
  commit('Ana', 'ana@x.io'); commit('Luis Gil', 'luis@casa.es'); commit('lgil', 'luis@trabajo.es');
  const id = (n) => getTeam(root, { all: true }).find((p) => p.name === n)?.id;
  saveMember(root, id('Luis Gil'), { role: 'Diseño' });
  assert.equal(getTeam(root).find((p) => p.name === 'Luis Gil').role, 'Diseño');
  mergeMembers(root, id('lgil'), id('Luis Gil'));
  assert.deepEqual(getTeam(root).map((p) => [p.name, p.commits]), [['Ana', 1], ['Luis Gil', 2]]);
  saveMember(root, null, { name: 'Eva', email: 'eva@x.io' });
  assert.throws(() => saveMember(root, null, { name: 'Eva' }), /ya está/);
  removeMember(root, id('Eva')); removeMember(root, id('Luis Gil'));
  assert.deepEqual(getTeam(root).map((p) => p.name), ['Ana']);
  assert.equal(getTeam(root, { all: true }).find((p) => p.name === 'Luis Gil').hidden, true);
  const a = projectActivity(root);
  assert.equal(a.total, 3);
  fs.mkdirSync(path.join(root, 'apps', 'web'), { recursive: true });
  fs.writeFileSync(path.join(root, 'apps', 'web', 'package.json'), JSON.stringify({ dependencies: { react: '1' }, devDependencies: { typescript: '5' } }));
  fs.writeFileSync(path.join(root, 'compose.yaml'), 'services:\n  db:\n    image: docker.io/library/postgres:16\n');
  assert.deepEqual(detectStack([root]).sort(), ['Docker', 'PostgreSQL', 'React', 'TypeScript']);
});

test('equipo: el planner enseña a las mismas personas, con su papel y mi foto', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-team-'));
  initProject(root, { name: 'Equipo' });
  const g = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' });
  if (!fs.existsSync(path.join(root, '.git'))) g('init');
  g('config', 'user.name', 'Ana Gil'); g('config', 'user.email', 'ana@x.io');
  saveMember(root, getTeam(root).find((p) => p.me).id, { role: 'Backend' });
  saveMember(root, null, { name: 'Luis', role: 'Diseño', github: 'luisg' });
  saveMe({ photo: PNG });
  const list = plannerMembers(root, [{ id: 'ana', name: 'Anita', email: 'ana@x.io', color: '#fff', avatar: 'vieja.png' }, { id: 'ana-gil', name: 'Ana Gil' }, { id: 'pepe', name: 'Pepe' }]);
  const by = (id) => list.find((m) => m.id === id);
  assert.deepEqual([by('ana-gil').name, by('ana-gil').role, by('ana-gil').me, !!by('ana-gil').out], ['Ana Gil', 'Backend', true, false]);
  assert.match(by('ana-gil').photo, /^me\?v=\d+$/);
  assert.deepEqual([by('ana').name, by('ana').out, by('ana').me, by('ana').avatar], ['Ana Gil', true, undefined, undefined], 'el otro nombre de la misma persona se ve igual, pero no se ofrece dos veces');
  assert.deepEqual([by('luis').fresh, by('luis').photo, by('luis').role], [true, undefined, 'Diseño'], 'sin activarlas, no se piden fotos a GitHub');
  assert.equal(by('pepe').out, true);
  assert.equal(new Set(list.map((m) => m.id)).size, list.length);
});
