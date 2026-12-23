import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('health', () => {
  assert.deepEqual(createApp()({ method: 'GET', path: '/health' }), { status: 200, body: { ok: true } });
});

test('crear, ver y borrar una nota', () => {
  const app = createApp();
  const { status, body } = app({ method: 'POST', path: '/notas', body: { texto: '  hola ' } });
  assert.equal(status, 201);
  assert.equal(body.texto, 'hola');
  assert.deepEqual(app({ method: 'GET', path: `/notas/${body.id}` }).body, body);
  assert.equal(app({ method: 'DELETE', path: `/notas/${body.id}` }).status, 204);
  assert.equal(app({ method: 'GET', path: `/notas/${body.id}` }).status, 404);
});

test('errores con su código', () => {
  const app = createApp();
  assert.equal(app({ method: 'POST', path: '/notas', body: {} }).status, 400);
  assert.equal(app({ method: 'GET', path: '/nada' }).status, 404);
  assert.equal(app({ method: 'PUT', path: '/notas' }).status, 405);
});
