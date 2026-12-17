import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, rules as r } from './validate.js';

const schema = {
  email: [r.required(), r.email()],
  clave: [r.required(), r.minLength(8)],
  repetir: [r.match('clave', 'Las claves no coinciden')],
  edad: [r.min(18)],
};

test('datos válidos', () => {
  assert.deepEqual(validate({ email: 'a@b.es', clave: '12345678', repetir: '12345678', edad: '30' }, schema), { valid: true, errors: {} });
});

test('primer error de cada campo', () => {
  const { valid, errors } = validate({ email: 'malo', clave: '', repetir: 'x', edad: 10 }, schema);
  assert.equal(valid, false);
  assert.deepEqual(errors, { email: 'Email no válido', clave: 'Obligatorio', repetir: 'Las claves no coinciden', edad: 'Debe ser al menos 18' });
});

test('los opcionales vacíos no fallan', () => {
  assert.equal(validate({ edad: '' }, { edad: [r.min(18)] }).valid, true);
});

test('regla personalizada', () => {
  const s = { user: [r.custom((v) => v !== 'admin', 'Nombre reservado')] };
  assert.equal(validate({ user: 'admin' }, s).errors.user, 'Nombre reservado');
});
