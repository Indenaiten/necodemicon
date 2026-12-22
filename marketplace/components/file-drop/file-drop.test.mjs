import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accepts, checkFiles, parseSize } from './file-drop.js';

const f = (name, type = '', size = 10) => ({ name, type, size });

test('tamaños', () => {
  assert.equal(parseSize('2MB'), 2 * 1024 * 1024);
  assert.equal(parseSize('1,5 kb'), 1536);
  assert.equal(parseSize('100'), 100);
  assert.equal(parseSize(null), Infinity);
});

test('tipos como en el accept de HTML', () => {
  assert.ok(accepts(f('a.PNG', 'image/png'), 'image/*'));
  assert.ok(accepts(f('a.PDF'), '.pdf, image/*'));
  assert.ok(accepts(f('x'), ''));
  assert.ok(!accepts(f('a.exe', 'application/x-msdownload'), 'image/*,.pdf'));
});

test('separa los que no valen y dice por qué', () => {
  const r = checkFiles([f('a.png', 'image/png'), f('b.png', 'image/png', 99), f('c.txt', 'text/plain'), f('d.png', 'image/png')], { accept: 'image/*', maxSize: 50, multiple: false });
  assert.deepEqual(r.files.map((x) => x.name), ['a.png']);
  assert.deepEqual(r.rejected.map((x) => [x.file.name, x.reason]), [['b.png', 'Pesa demasiado'], ['c.txt', 'No es de un tipo permitido'], ['d.png', 'Solo se puede uno']]);
});
