import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cycleFocus, confirmOptions } from './modal.js';

test('el foco da la vuelta con Tab y Mayús+Tab', () => {
  const items = ['a', 'b', 'c'];
  assert.equal(cycleFocus(items, 'c'), 'a');
  assert.equal(cycleFocus(items, 'a', true), 'c');
  assert.equal(cycleFocus(items, 'b'), 'c');
  assert.equal(cycleFocus(items, 'fuera'), 'a');
  assert.equal(cycleFocus([], 'a'), null);
});

test('opciones de confirmación con valores por defecto', () => {
  assert.deepEqual(confirmOptions('¿Seguro?'), { heading: 'Confirmar', message: '¿Seguro?', ok: 'Aceptar', cancel: 'Cancelar', danger: false });
  assert.equal(confirmOptions('x', { ok: 'Borrar', danger: true }).danger, true);
});
