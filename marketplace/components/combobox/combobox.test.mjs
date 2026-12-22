import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchOptions, moveActive } from './combobox.js';

const o = (label, hint) => ({ value: label, label, hint });

test('busca sin acentos y pone primero lo que empieza igual', () => {
  const list = [o('Gran España'), o('España'), o('Perú', 'América'), o('Espíritu')];
  assert.deepEqual(matchOptions(list, 'esp').map((x) => x.label), ['España', 'Espíritu', 'Gran España']);
  assert.deepEqual(matchOptions(list, 'AMERICA').map((x) => x.label), ['Perú']);
  assert.equal(matchOptions(list, ' ').length, 4);
  assert.equal(matchOptions(list, '', 2).length, 2);
});

test('flechas con vuelta, y teclas que no mueven', () => {
  assert.equal(moveActive('ArrowDown', -1, 3), 0);
  assert.equal(moveActive('ArrowDown', 2, 3), 0);
  assert.equal(moveActive('ArrowUp', 0, 3), 2);
  assert.equal(moveActive('ArrowUp', -1, 3), 2);
  assert.equal(moveActive('ArrowDown', -1, 0), -1);
  assert.equal(moveActive('a', 0, 3), null);
});
