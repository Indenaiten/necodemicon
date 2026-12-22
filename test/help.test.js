// La ayuda del dashboard: todas las guías se abren, sus enlaces llevan a otra guía y ninguna queda fuera del índice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { helpIndex, helpPage, helpSearch } from '../src/help.js';

test('ayuda: índice completo, sin guías sueltas ni enlaces rotos', async () => {
  const { groups } = await helpIndex(), ids = groups.flatMap((g) => g.pages.map((p) => p.id));
  const docs = fileURLToPath(new URL('../website/docs/', import.meta.url));
  const files = fs.readdirSync(docs, { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => /\.mdx?$/.test(f)).map((f) => f.replace(/\.mdx?$/, ''));
  assert.deepEqual([...ids].sort(), files.sort());
  for (const id of ids) {
    const p = await helpPage(id);
    assert.ok(p.title && p.description, `${id}: sin título o descripción`);
    assert.doesNotMatch(p.body.replace(/```[\s\S]*?```/g, ''), /^<\/?Tab|^import /m, `${id}: queda algo de Docusaurus`);
    for (const [, to] of p.body.replace(/```[\s\S]*?```/g, '').matchAll(/\]\((?!https?:|#|\/|mailto:)([^)#\s]+\.mdx?)(?:#[^)]*)?\)/g)) {
      const at = id.split('/').slice(0, -1);
      for (const s of to.split('/')) if (s === '..') at.pop(); else if (s !== '.') at.push(s);
      assert.ok(ids.includes(at.join('/').replace(/\.mdx?$/, '')), `${id}: enlaza a ${to}`);
    }
  }
  await assert.rejects(() => helpPage('../../package'), /no existe/);
});

test('ayuda: el buscador no distingue acentos y pone primero lo que va en el título', async () => {
  assert.equal((await helpSearch('catalogo'))[0].id, 'guias/catalogo');
  assert.deepEqual(await helpSearch(' '), []);
});
