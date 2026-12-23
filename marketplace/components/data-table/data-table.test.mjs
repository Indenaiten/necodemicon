import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterRows, pageOf, sortRows } from './data-table.js';

const rows = [{ n: 'Zoe', v: 9 }, { n: 'ávila', v: 10 }, { n: 'Bea', v: null }, { n: '', v: 1 }];

test('ordena texto sin fijarse en acentos y números como números, con los vacíos al final', () => {
  assert.deepEqual(sortRows(rows, { key: 'n' }).map((r) => r.n), ['ávila', 'Bea', 'Zoe', '']);
  assert.deepEqual(sortRows(rows, { key: 'n' }, 'desc').map((r) => r.n), ['Zoe', 'Bea', 'ávila', '']);
  assert.deepEqual(sortRows(rows, { key: 'v', type: 'number' }).map((r) => r.v), [1, 9, 10, null]);
  assert.equal(rows[0].n, 'Zoe', 'no cambia el original');
});

test('filtra por todas las palabras, sin acentos', () => {
  const cols = [{ key: 'n' }, { key: 'v' }];
  assert.deepEqual(filterRows(rows, cols, 'AVI 10').map((r) => r.n), ['ávila']);
  assert.equal(filterRows(rows, cols, '  ').length, 4);
});

test('páginas, sin salirse de los límites', () => {
  assert.deepEqual(pageOf([1, 2, 3, 4, 5], 9, 2), { rows: [5], page: 2, pages: 3 });
  assert.deepEqual(pageOf([], 0, 10), { rows: [], page: 0, pages: 1 });
  assert.equal(pageOf([1, 2], 0, 0).rows.length, 2);
});
