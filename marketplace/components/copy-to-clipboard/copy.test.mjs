import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyText } from './copy.js';

test('usa la API Clipboard si existe', async () => {
  let copied = null;
  assert.equal(await copyText('hola', { nav: { clipboard: { writeText: async (t) => { copied = t; } } } }), true);
  assert.equal(copied, 'hola');
});

test('usa el respaldo con textarea si la API falla', async () => {
  const calls = [];
  const ta = { style: {}, setAttribute() {}, select: () => calls.push('select'), remove: () => calls.push('remove') };
  const doc = { createElement: () => ta, body: { append: () => calls.push('append') }, execCommand: (c) => { calls.push(c); return true; } };
  const nav = { clipboard: { writeText: async () => { throw new Error('denegado'); } } };
  assert.equal(await copyText('x', { nav, doc }), true);
  assert.equal(ta.value, 'x');
  assert.deepEqual(calls, ['append', 'select', 'copy', 'remove']);
});

test('sin API ni documento devuelve false', async () => assert.equal(await copyText('x', { nav: {}, doc: null }), false));
