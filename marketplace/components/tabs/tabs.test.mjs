import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextIndex } from './tabs.js';

test('flechas con vuelta al principio y al final', () => {
  assert.equal(nextIndex('ArrowRight', 0, 3), 1);
  assert.equal(nextIndex('ArrowRight', 2, 3), 0);
  assert.equal(nextIndex('ArrowLeft', 0, 3), 2);
});

test('Inicio y Fin', () => {
  assert.equal(nextIndex('Home', 2, 3), 0);
  assert.equal(nextIndex('End', 0, 3), 2);
});

test('orientación vertical y teclas que no navegan', () => {
  assert.equal(nextIndex('ArrowDown', 0, 3, { orientation: 'vertical' }), 1);
  assert.equal(nextIndex('ArrowRight', 0, 3, { orientation: 'vertical' }), null);
  assert.equal(nextIndex('a', 0, 3), null);
});
