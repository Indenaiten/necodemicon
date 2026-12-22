// Dónde se guardan los secretos del proyecto. Lo que necesita SOPS y age solo se prueba si están instalados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { initProject, readRaw, ROOT_WS } from '../src/manifest.js';

const HOME = process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
process.env.SOPS_AGE_KEY_FILE = path.join(HOME, 'age.txt');
delete process.env.SOPS_AGE_KEY;
const s = await import('../src/secrets.js');
const hasSops = ['sops', 'age-keygen'].every((c) => spawnSync(c, ['--version'], { windowsHide: true }).status === 0);
const project = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-sec-')); initProject(root, { name: 'demo', assistants: ['opencode'] }); return root; };
const pointTo = (root, cfg) => { const f = path.join(root, '.necodemicon', 'manifest.yaml'); fs.appendFileSync(f, `\nsecrets: ${JSON.stringify(cfg)}\n`); };

test('secretos: por defecto en este equipo, y el proyecto no apunta nada', () => {
  const root = project();
  assert.deepEqual(s.backendConfig(root), { backend: 'necodemicon' });
  assert.equal(s.backendStatus(root).ok, true);
  assert.throws(() => s.switchBackend(root, { backend: 'nada' }), /No conozco/);
  assert.throws(() => s.switchBackend(root, { backend: 'infisical' }), /Falta «Id del proyecto/);
  assert.equal(readRaw(root, ROOT_WS).secrets, undefined);
});

test('secretos: con SOPS los nombres se leen sin descifrar, y el fichero no puede salir del proyecto', () => {
  const root = project();
  pointTo(root, { backend: 'sops', file: 'secrets.enc.yaml' });
  s.setSecret(root, 'COMUN', 'valor-global', { global: true });
  fs.writeFileSync(path.join(root, 'secrets.enc.yaml'), 'API: ENC[AES256_GCM,data:x]\nsops:\n    lastmodified: "2026-01-01T00:00:00Z"\n');
  assert.deepEqual(s.listSecrets(root).map((x) => [x.name, x.scope, x.backend]), [['API', 'project', 'sops'], ['COMUN', 'global', undefined]]);
  assert.ok(s.valuesToMask(root).includes('valor-global'), 'si el almacén no se puede abrir, se siguen tapando los de este equipo');
  const out = project();
  pointTo(out, { backend: 'sops', file: '../fuera.yaml' });
  assert.throws(() => s.listSecrets(out, { strict: true }), /dentro del proyecto/);
});

test('secretos: SOPS + age de verdad (cambiar, compartir y volver)', { skip: !hasSops && 'sops y age no están instalados' }, () => {
  const root = project(), odd = 'c"o\'n $raro \\ ñ {x}=1\nsegunda línea\n\ntercera';
  fs.writeFileSync(path.join(root, '.sops.yaml'), '# Mío\ncreation_rules:\n  # Los del despliegue\n  - path_regex: deploy/.*\n    pgp: ABC\n');
  s.setSecret(root, 'A', odd); s.setSecret(root, 'B', '--parece-opcion');
  assert.equal(s.switchBackend(root, { backend: 'sops', file: 'secrets.enc.yaml' }, { migrate: true }).moved, 2);
  const file = fs.readFileSync(path.join(root, 'secrets.enc.yaml'), 'utf8');
  assert.ok(!file.includes('segunda') && !file.includes('parece-opcion') && !file.includes('NECODEMICON'));
  assert.equal(s.secretValues(root).A, odd);
  assert.equal(s.secretValues(root).B, '--parece-opcion');
  const rules = () => fs.readFileSync(path.join(root, '.sops.yaml'), 'utf8');
  assert.match(rules(), /# Mío[\s\S]*# Los del despliegue[\s\S]*pgp: ABC/, 'lo que ya había en .sops.yaml se conserva');

  // Otra persona: solo puede abrirlo mientras tiene acceso.
  const other = path.join(HOME, 'otra.txt');
  spawnSync('age-keygen', ['-pq=false', '-o', other], { windowsHide: true });
  const pub = /public key: (age1\S+)/.exec(fs.readFileSync(other, 'utf8'))[1];
  const opens = () => spawnSync('sops', ['-d', 'secrets.enc.yaml'], { cwd: root, windowsHide: true, env: { ...process.env, SOPS_AGE_KEY_FILE: other } }).status === 0;
  assert.equal(opens(), false);
  assert.equal(s.sopsRecipients(root, { add: pub }).length, 2); assert.equal(opens(), true);
  assert.equal(s.sopsRecipients(root, { remove: pub }).length, 1); assert.equal(opens(), false);
  const before = rules();
  assert.throws(() => s.sopsRecipients(root, { add: `age1${'q'.repeat(58)}` }), /no es válida/);
  assert.equal(rules(), before, 'una clave mala no deja nada cambiado');
  assert.throws(() => s.sopsRecipients(root, { remove: s.backendStatus(root).publicKey }), /única persona/);

  // Quien llega nuevo a un proyecto con SOPS se hace su clave, pero no se da acceso a sí mismo.
  const mine = process.env.SOPS_AGE_KEY_FILE;
  process.env.SOPS_AGE_KEY_FILE = path.join(HOME, 'nueva.txt');
  try {
    assert.equal(s.backendStatus(root).needsKey, true);
    assert.match(s.ensureAgeKey(), /^age1/);
    s.switchBackend(root, { backend: 'sops', file: 'secrets.enc.yaml' });
    assert.equal(rules(), before);
    assert.match(s.backendStatus(root).message, /pide a alguien/);
  } finally { process.env.SOPS_AGE_KEY_FILE = mine; }

  assert.equal(s.switchBackend(root, { backend: 'necodemicon' }, { migrate: true }).moved, 2);
  assert.equal(s.secretValues(root).A, odd);
  assert.equal(readRaw(root, ROOT_WS).secrets, undefined);
});
