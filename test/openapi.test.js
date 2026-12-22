// API: encuentra las especificaciones OpenAPI/Swagger, las valida, no guarda una rota y solo prueba APIs permitidas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, copySpec, deleteSpec, editSpec, findSpecs, listSpecs, newSpec, readSpec, renameSpec, saveSpec, tryRequest, validate } from '../src/openapi.js';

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

test('openapi: la edición visual cambia solo lo suyo y conserva comentarios y estilo', () => {
  const root = tmp();
  const src = `# La API de la tienda
openapi: 3.0.3
info:
  title: Tienda # el nombre público
  version: 1.0.0
paths:
  /users/{id}:
    # lo usa la web
    get:
      tags: [Users]
      summary: Un usuario
      parameters:
      - name: id
        in: path
        required: true
        schema: { type: string }
      responses:
        200:
          description: Bien
          content:
            application/json:
              schema: { $ref: '#/components/schemas/User' }
  /health:
    get: { responses: { 200: { description: ok } } }
components:
  schemas:
    User:
      type: object # siempre
      properties:
        name: { type: string }
`;
  fs.writeFileSync(path.join(root, 'openapi.yaml'), src);
  const r = editSpec(root, 'openapi.yaml', [
    { op: 'set', path: ['info', 'version'], value: '1.1.0' },
    { op: 'rename', path: ['components', 'schemas', 'User'], to: 'Person' },
    { op: 'set', path: ['components', 'schemas', 'Person'], value: { type: 'object', required: ['name'], properties: { name: { type: 'string' }, age: { type: 'integer' } } } },
  ]);
  assert.deepEqual(r.issues.filter((i) => i.level === 'error'), []);
  assert.match(r.text, /# La API de la tienda/);
  assert.match(r.text, /title: Tienda # el nombre público/);
  assert.match(r.text, /# lo usa la web/);
  assert.match(r.text, /tags: \[Users\]/);
  assert.match(r.text, /parameters:\n {6}- name: id/);
  assert.match(r.text, /#\/components\/schemas\/Person/);
  assert.equal(r.spec.components.schemas.Person.properties.age.type, 'integer');

  const op = r.spec.paths['/users/{id}'].get;
  const m = editSpec(root, 'openapi.yaml', [{ op: 'operation', path: ['paths', '/users/{id}', 'get'], route: '/people/{id}', method: 'get', value: { ...op, summary: 'Una persona', responses: { ...op.responses, 404: { description: 'No existe' } } } }]);
  assert.deepEqual(Object.keys(m.spec.paths), ['/people/{id}', '/health'], 'la ruta cambia de nombre en su sitio');
  assert.equal(m.spec.paths['/people/{id}'].get.summary, 'Una persona');
  assert.equal(m.spec.paths['/people/{id}'].get.responses[404].description, 'No existe');
  assert.match(m.text, /# lo usa la web/);

  const n = editSpec(root, 'openapi.yaml', [{ op: 'operation', create: true, path: ['paths', '/people', 'post'], route: '/people', method: 'post', value: { summary: 'Crea', responses: { 201: { description: 'Creada' } } } }, { op: 'remove', path: ['paths', '/health', 'get'] }]);
  assert.equal(n.spec.paths['/people'].post.summary, 'Crea');
  assert.equal(n.spec.paths['/health'].get, undefined);
  assert.throws(() => editSpec(root, 'openapi.yaml', [{ op: 'operation', create: true, path: ['paths', '/people', 'post'], route: '/people', method: 'post', value: {} }]), /Ya existe POST/);
  assert.throws(() => editSpec(root, 'openapi.yaml', [{ op: 'set', path: ['openapi'], value: '2' }]), /no se puede editar/);

  fs.writeFileSync(path.join(root, 'swagger.json'), '{\n    "swagger": "2.0",\n    "info": { "title": "A", "version": "1" },\n    "paths": {}\n}\n');
  assert.match(editSpec(root, 'swagger.json', [{ op: 'set', path: ['info', 'title'], value: 'B' }]).text, /^\{\n {4}"swagger"/);
});

test('varias API: la lista con sus operaciones, renombrar, duplicar (también a JSON) y borrar', () => {
  const root = tmp();
  newSpec(root, { path: 'openapi.yaml', title: 'Tienda' });
  newSpec(root, { path: 'apps/pagos/openapi.yaml', title: 'Pagos' });
  fs.writeFileSync(path.join(root, 'rota.openapi.yaml'), 'openapi: 3.1.0\ninfo: {title: Rota\n  - no\n');
  const by = (p) => listSpecs(root).find((s) => s.path === p);
  assert.equal(by('openapi.yaml').operations, 1);
  assert.deepEqual(by('openapi.yaml').methods, { get: 1 });
  assert.equal(by('openapi.yaml').errors, 0);
  assert.match(by('rota.openapi.yaml').error, /YAML no válido/);
  const r = renameSpec(root, 'apps/pagos/openapi.yaml', { title: 'Cobros', to: 'apps/pagos/cobros.openapi.yaml' });
  assert.equal(r.path, 'apps/pagos/cobros.openapi.yaml');
  assert.equal(by('apps/pagos/cobros.openapi.yaml').title, 'Cobros');
  assert.equal(by('apps/pagos/openapi.yaml'), undefined);
  assert.throws(() => renameSpec(root, 'openapi.yaml', { to: 'apps/pagos/cobros.openapi.yaml' }), /Ya existe/);
  assert.throws(() => renameSpec(root, 'openapi.yaml', { to: '../fuera.yaml' }), /fuera del proyecto/);
  const c = copySpec(root, 'openapi.yaml', { title: 'Tienda (copia)', to: 'tienda.openapi.json' });
  assert.equal(c.spec.info.title, 'Tienda (copia)');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'tienda.openapi.json'), 'utf8')).info.title, 'Tienda (copia)');
  const gone = deleteSpec(root, 'tienda.openapi.json');
  assert.ok(!fs.existsSync(path.join(root, 'tienda.openapi.json')) && gone.text.includes('copia'));
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"x"}');
  assert.throws(() => deleteSpec(root, 'package.json'), /no es una especificación/);
});
