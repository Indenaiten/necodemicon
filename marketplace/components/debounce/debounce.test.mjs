import { test } from 'node:test';
import assert from 'node:assert/strict';
import { debounce } from './debounce.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('solo ejecuta la última llamada', async () => {
  const calls = [];
  const d = debounce((x) => calls.push(x), 20);
  d(1); d(2); d(3);
  await sleep(50);
  assert.deepEqual(calls, [3]);
});

test('cancel descarta y flush ejecuta ya', async () => {
  const calls = [];
  const d = debounce((x) => calls.push(x), 20);
  d('a'); d.cancel();
  await sleep(40);
  assert.deepEqual(calls, []);
  d('b');
  assert.equal(d.pending(), true);
  d.flush();
  assert.deepEqual(calls, ['b']);
  assert.equal(d.pending(), false);
});
