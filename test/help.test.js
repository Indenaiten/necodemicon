// La ayuda del dashboard: todas las guías se abren, sus enlaces llevan a otra guía y ninguna queda fuera del índice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { HELP_IMG, helpIndex, helpPage, helpSearch } from '../src/help.js';

test('ayuda: índice completo, sin guías sueltas ni enlaces rotos', async () => {
  const { groups } = await helpIndex(), ids = groups.flatMap((g) => g.pages.map((p) => p.id));
  const docs = fileURLToPath(new URL('../website/docs/', import.meta.url));
  const files = fs.readdirSync(docs, { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => /\.mdx?$/.test(f)).map((f) => f.replace(/\.mdx?$/, ''));
  assert.deepEqual([...ids].sort(), files.sort());
  for (const id of ids) {
    const p = await helpPage(id);
    for (const [, src] of p.body.matchAll(/!\[[^\]]*\]\(\/img\/([^)\s]+)\)/g)) assert.ok(fs.existsSync(path.join(HELP_IMG, src)), `${id}: falta la imagen ${src}`);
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

test('README: sus imágenes existen y van en el paquete que se publica', () => {
  const root = fileURLToPath(new URL('../', import.meta.url)), at = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const images = [...at('README.md').matchAll(/!\[[^\]]*\]\((?!https?:)([^)\s]+)\)/g)].map((m) => m[1]);
  assert.ok(images.length > 0);
  for (const f of images) assert.ok(fs.existsSync(path.join(root, f)), `falta ${f}`);
  assert.match(at('.github/workflows/release.yml'), /cp -a website\/static\/img \.\.\/out\/website\/static\//);
});
