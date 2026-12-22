// Cómo sirve ficheros el dashboard y qué se limpia solo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { sendFile } from '../src/server/http.js';
import { emptyOldTrash } from '../src/ops.js';
import { logDir, pruneLog } from '../src/mcp-log.js';

test('servidor: los ficheros se piden por partes y no se repiten si no han cambiado', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'neco-file-')), 'a.js');
  fs.writeFileSync(f, '0123456789');
  const server = http.createServer((_, res) => sendFile(res, f)).listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  const get = (headers = {}) => fetch(`http://127.0.0.1:${server.address().port}/`, { headers });
  try {
    const r = await get();
    assert.equal(await r.text(), '0123456789');
    assert.equal((await get({ 'if-none-match': r.headers.get('etag') })).status, 304);
    const part = await get({ range: 'bytes=2-4' });
    assert.deepEqual([part.status, await part.text(), part.headers.get('content-range')], [206, '234', 'bytes 2-4/10']);
    assert.equal(await (await get({ range: 'bytes=-3' })).text(), '789');
    assert.equal((await get({ range: 'bytes=50-' })).status, 416);
    fs.writeFileSync(f, 'otra cosa');
    assert.equal((await get({ 'if-none-match': r.headers.get('etag') })).status, 200);
  } finally { server.closeAllConnections(); server.close(); }
});

test('limpieza: solo se va lo viejo', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-clean-')), trash = path.join(root, '.necodemicon', 'cache', 'papelera');
  for (const n of [`${Date.now() - 100 * 864e5}-agents-viejo`, `${Date.now() - 864e5}-agents-nuevo`, 'otra-cosa']) fs.mkdirSync(path.join(trash, n), { recursive: true });
  assert.equal(emptyOldTrash(root), 1);
  assert.equal(fs.readdirSync(trash).length, 2);
  fs.mkdirSync(logDir(root), { recursive: true });
  const month = new Date().toISOString().slice(0, 7);
  for (const m of ['2020-01', month]) fs.writeFileSync(path.join(logDir(root), `${m}.jsonl`), '{}\n');
  assert.equal(pruneLog(root), 1);
  assert.deepEqual(fs.readdirSync(logDir(root)), [`${month}.jsonl`]);
});
