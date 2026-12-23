import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './storage.js';

test('guarda y lee JSON con valor por defecto', () => {
  const s = createStore('t');
  assert.equal(s.get('x', 'def'), 'def');
  s.set('x', { a: 1 });
  assert.deepEqual(s.get('x'), { a: 1 });
  assert.deepEqual(s.keys(), ['x']);
});

test('caduca con ttl', () => {
  let t = 1000;
  const s = createStore('t', { now: () => t });
  s.set('k', 'v', { ttl: 100 });
  assert.equal(s.get('k'), 'v');
  t = 1200;
  assert.equal(s.get('k', 'caducado'), 'caducado');
});

test('espacios de nombres separados y suscripción', () => {
  const a = createStore('a'), b = createStore('b');
  const seen = [];
  const off = a.subscribe('n', (v) => seen.push(v));
  a.set('n', 1); b.set('n', 2); off(); a.set('n', 3);
  assert.deepEqual(seen, [1]);
  assert.equal(b.get('n'), 2);
});
