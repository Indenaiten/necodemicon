import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, formatRelative } from './format-date.js';

const now = new Date('2026-06-15T12:00:00Z');

test('formatDate con estilo e idioma', () => {
  assert.equal(formatDate('2026-06-15T12:00:00Z', { locale: 'en-US', style: 'short', timeZone: 'UTC' }), '6/15/26');
  assert.match(formatDate(now, { locale: 'es', style: 'long', timeZone: 'UTC' }), /15 de junio de 2026/);
});

test('formatDate con fecha inválida devuelve vacío', () => assert.equal(formatDate('no es fecha'), ''));

test('formatRelative elige la unidad', () => {
  assert.equal(formatRelative(new Date(now - 5 * 60e3), { locale: 'en', now }), '5 minutes ago');
  assert.equal(formatRelative(new Date(+now + 2 * 864e5), { locale: 'en', now }), 'in 2 days');
  assert.equal(formatRelative(new Date(now - 864e5), { locale: 'es', now }), 'ayer');
});
