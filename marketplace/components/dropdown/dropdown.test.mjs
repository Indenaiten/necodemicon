import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuIndex } from './dropdown.js';

const labels = ['Editar', 'Duplicar', 'Descargar', 'Borrar'];

test('flechas con vuelta y saltando deshabilitados', () => {
  assert.equal(menuIndex('ArrowDown', 0, labels), 1);
  assert.equal(menuIndex('ArrowDown', 3, labels), 0);
  assert.equal(menuIndex('ArrowUp', 0, labels), 3);
  assert.equal(menuIndex('ArrowDown', 0, labels, [1]), 2);
});

test('Inicio y Fin', () => {
  assert.equal(menuIndex('Home', 2, labels), 0);
  assert.equal(menuIndex('End', 0, labels, [3]), 2);
});

test('búsqueda por letra, siguiendo desde el actual', () => {
  assert.equal(menuIndex('d', 0, labels), 1);
  assert.equal(menuIndex('d', 1, labels), 2);
  assert.equal(menuIndex('b', 0, labels), 3);
  assert.equal(menuIndex('z', 0, labels), 0);
  assert.equal(menuIndex('Shift', 0, labels), null);
});
