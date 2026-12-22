// Perfil del proyecto: datos, validación, imagen y lo que ve la IA por el MCP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
  assert.ok(fs.existsSync(path.join(root, '.necodemicon', 'profile.yaml')));

  // Lo que no llega se queda como estaba; lo vacío desaparece del fichero.
  saveProfile(root, { license: 'MIT', tagline: '' });
  const again = getProfile(root);
  assert.equal(again.license, 'MIT');
  assert.equal(again.tagline, '');
  assert.equal(again.website, 'https://tienda.example');
  assert.doesNotMatch(fs.readFileSync(path.join(root, '.necodemicon', 'profile.yaml'), 'utf8'), /tagline/);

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
  assert.equal(fs.readdirSync(path.join(root, '.necodemicon', 'profile')).length, 1, 'la imagen anterior se borra');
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
