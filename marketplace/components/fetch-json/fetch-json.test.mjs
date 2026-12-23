import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fetchJson, HttpError } from './fetch-json.js';

let server, base;
before(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url === '/ok') return res.end(JSON.stringify({ hola: 'mundo' }));
      if (req.url === '/echo') return res.end(body);
      if (req.url === '/slow') return setTimeout(() => res.end('{}'), 500);
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'No existe' }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

test('devuelve el JSON', async () => {
  assert.deepEqual(await fetchJson(`${base}/ok`), { hola: 'mundo' });
});

test('serializa el body', async () => {
  assert.deepEqual(await fetchJson(`${base}/echo`, { method: 'POST', body: { a: 1 } }), { a: 1 });
});

test('lanza HttpError con status y mensaje del servidor', async () => {
  await assert.rejects(fetchJson(`${base}/nada`), (e) => e instanceof HttpError && e.status === 404 && e.message === 'No existe');
});

test('respeta el tiempo límite', async () => {
  await assert.rejects(fetchJson(`${base}/slow`, { timeout: 50 }), (e) => e.name === 'TimeoutError');
});
