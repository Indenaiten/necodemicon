import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retry, backoff } from './retry.js';

test('reintenta hasta que funciona', async () => {
  let n = 0;
  const r = await retry(() => { if (++n < 3) throw new Error('falla'); return 'ok'; }, { minDelay: 1, jitter: false });
  assert.equal(r, 'ok');
  assert.equal(n, 3);
});

test('se rinde tras los reintentos y devuelve el último error', async () => {
  let n = 0;
  await assert.rejects(retry(() => { n++; throw new Error(`e${n}`); }, { retries: 2, minDelay: 1 }), /e3/);
});

test('shouldRetry corta los errores que no se reintentan', async () => {
  let n = 0;
  await assert.rejects(retry(() => { n++; throw new Error('404'); }, { minDelay: 1, shouldRetry: (e) => e.message !== '404' }), /404/);
  assert.equal(n, 1);
});

test('backoff exponencial con tope', () => {
  assert.deepEqual([1, 2, 3, 4].map((a) => backoff(a, { minDelay: 100, maxDelay: 300, jitter: false })), [100, 200, 300, 300]);
  assert.equal(backoff(1, { minDelay: 100, random: () => 0 }), 50);
});

test('se cancela con AbortSignal', async () => {
  const ac = new AbortController();
  const p = retry(() => { throw new Error('x'); }, { minDelay: 1000, signal: ac.signal });
  setTimeout(() => ac.abort(new Error('cancelado')), 10);
  await assert.rejects(p, /cancelado/);
});
