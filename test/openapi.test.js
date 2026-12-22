// API: encuentra las especificaciones OpenAPI/Swagger, las valida, no guarda una rota y solo prueba APIs permitidas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, findSpecs, newSpec, readSpec, saveSpec, tryRequest, validate } from '../src/openapi.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'neco-oa-'));

test('openapi: encuentra las especificaciones del proyecto y de sus apps', () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'apps/api/docs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'node_modules/x'), { recursive: true });
  fs.writeFileSync(path.join(root, 'apps/api/openapi.yaml'), 'openapi: 3.0.3\ninfo:\n  title: Tienda\n  version: 1.0.0\npaths: {}\n');
  fs.writeFileSync(path.join(root, 'apps/api/docs/pagos.json'), '{"swagger": "2.0", "info": {"title": "Pagos", "version": "1"}, "paths": {}}');
  fs.writeFileSync(path.join(root, 'node_modules/x/openapi.yaml'), 'openapi: 3.0.0\n');
  fs.writeFileSync(path.join(root, 'config.yaml'), 'openapi: 3.0.0\n');
  fs.writeFileSync(path.join(root, 'api.yaml'), 'name: no es una especificación\n');
  assert.deepEqual(findSpecs(root).map((s) => [s.path, s.kind, s.title]), [['apps/api/docs/pagos.json', 'swagger', 'Pagos'], ['apps/api/openapi.yaml', 'openapi', 'Tienda']]);
});

test('openapi: valida lo que más falla', () => {
  const issues = validate({
    openapi: '3.0.3', info: { title: 'X' },
    paths: {
      '/users/{id}': { get: { operationId: 'a', responses: { 200: { $ref: '#/components/responses/Nada' } } } },
      '/users': { post: { operationId: 'a', summary: 'Crea', parameters: [{ name: 'x', in: 'path' }] } },
    },
  }).map((i) => `${i.level}: ${i.message}`);
  for (const m of ['error: Falta la versión (info.version)', 'error: Falta declarar el parámetro de ruta «id»', 'error: $ref roto: #/components/responses/Nada', 'error: No tiene respuestas (responses)', 'warning: El parámetro de ruta «x» no aparece en la ruta']) assert.ok(issues.includes(m), `falta «${m}» en ${JSON.stringify(issues)}`);
  assert.ok(issues.some((m) => /operationId «a» repetido/.test(m)));
  assert.match(check('openapi: [3\n  x: :', 'yaml').error.message, /YAML no válido en la línea 1/);
  assert.equal(check('{"openapi": ', 'json').error.message.startsWith('JSON no válido'), true);
});

test('openapi: crea, guarda y no pisa con algo roto o que cambió fuera', () => {
  const root = tmp();
  const s = newSpec(root, { path: 'apps/api/openapi.yaml', title: 'Tienda: API' });
  assert.equal(s.spec.info.title, 'Tienda  API');
  assert.deepEqual(s.issues, [], 'la plantilla no tiene avisos');
  assert.throws(() => newSpec(root, { path: 'apps/api/openapi.yaml' }), /Ya existe/);
  assert.throws(() => saveSpec(root, s.path, 'openapi: [', { base: s.modified }), /No se guarda/);
  assert.equal(readSpec(root, s.path).text, s.text, 'el fichero bueno sigue ahí');
  assert.throws(() => saveSpec(root, s.path, s.text, { base: '2000-01-01T00:00:00.000Z' }), /ha cambiado fuera/);
  assert.equal(saveSpec(root, s.path, s.text.replace('0.1.0', '0.2.0'), { base: s.modified }).spec.info.version, '0.2.0');
  assert.throws(() => readSpec(root, '../fuera.yaml'), /fuera del proyecto/);
  assert.equal(newSpec(root, { path: 'b.json', title: 'B' }).spec.paths['/health'].get.operationId, 'getHealth');
});

test('openapi: «Probar» solo llama a este equipo o a los servidores de la especificación', async () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'openapi.yaml'), 'openapi: 3.1.0\ninfo: { title: T, version: "1" }\nservers:\n  - url: https://api.ejemplo.com/v1\npaths: {}\n');
  await assert.rejects(tryRequest(root, { spec: 'openapi.yaml', url: 'https://otra.com/x' }), /Por seguridad/);
  await assert.rejects(tryRequest(root, { spec: 'openapi.yaml', url: 'file:///etc/passwd' }), /Solo http/);
  await assert.rejects(tryRequest(root, { spec: 'openapi.yaml', url: 'http://127.0.0.1:1/x' }), /No se ha podido conectar/);
});
