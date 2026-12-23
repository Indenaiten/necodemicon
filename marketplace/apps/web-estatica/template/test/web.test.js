import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { siguienteTema, temaInicial } from '../public/js/tema.js';

test('el tema elegido manda sobre el del sistema', () => {
  assert.equal(temaInicial('claro', true), 'claro');
  assert.equal(temaInicial(null, true), 'oscuro');
  assert.equal(temaInicial('raro', false), 'claro');
  assert.equal(siguienteTema('claro'), 'oscuro');
});

test('la página enlaza ficheros que existen y tiene lo básico', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const [, ruta] of html.matchAll(/(?:href|src)="(css\/[^"]+|js\/[^"]+)"/g)) assert.ok(fs.existsSync(new URL(`../public/${ruta}`, import.meta.url)), ruta);
  assert.match(html, /<html lang="/);
  assert.match(html, /<meta name="viewport"/);
  assert.equal((html.match(/<h1/g) || []).length, 1);
});
