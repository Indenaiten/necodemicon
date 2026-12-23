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

/** Una guía sin sus bloques de código, y sus anclas como las pone el visor. */
const prose = (s) => s.replace(/^ *```[\s\S]*?^ *```/gm, '');
const anchorOf = (s) => s.replace(/[*`]/g, '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/[\s-]+/g, '-');
const anchors = (body) => new Set([...prose(body).matchAll(/^#{1,4} +(.+?)\s*$|^\*\*(.+)\*\*$/gm)].map((m) => anchorOf(m[1] || m[2])));

test('ayuda: en inglés están las mismas guías, con la misma estructura y sus enlaces', async (t) => {
  const before = process.env.NECO_LANG;
  t.after(() => { if (before === undefined) delete process.env.NECO_LANG; else process.env.NECO_LANG = before; });
  const all = async (lang) => { process.env.NECO_LANG = lang; const { groups } = await helpIndex(); return { groups, pages: new Map(await Promise.all(groups.flatMap((g) => g.pages).map(async (p) => [p.id, await helpPage(p.id)]))) }; };
  const es = await all('es_ES'), en = await all('en_GB');
  const site = fileURLToPath(new URL('../website/', import.meta.url)), list = (d) => fs.readdirSync(path.join(site, d), { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => /\.mdx?$/.test(f)).sort();
  assert.deepEqual(list('docs-en_GB'), list('docs'));
  assert.deepEqual([...en.pages.keys()], [...es.pages.keys()]);
  en.groups.forEach((g, i) => { assert.notEqual(g.name, es.groups[i].name, `apartado sin traducir: ${g.name}`); if (g.text) assert.notEqual(g.text, es.groups[i].text); });
  const shape = (b) => ({ titles: [...prose(b).matchAll(/^(#{1,4}) /gm)].map((m) => m[1].length), code: [...b.matchAll(/^ *```(\w*)/gm)].map((m) => m[1]), images: [...prose(b).matchAll(/!\[[^\]]*\]\((\/img\/[^)\s]+)\)/g)].map((m) => m[1].replace('/guias/en/', '/guias/')), rows: prose(b).split('\n').filter((l) => /^\|/.test(l)).length });
  for (const [id, p] of en.pages) {
    assert.deepEqual(shape(p.body), shape(es.pages.get(id).body), `${id}: no tiene la misma estructura que en español`);
    assert.notEqual(p.description, es.pages.get(id).description, `${id}: descripción sin traducir`);
    for (const [, src] of p.body.matchAll(/\]\(\/img\/([^)\s]+)\)/g)) assert.ok(src.startsWith('guias/en/') && fs.existsSync(path.join(HELP_IMG, src)), `${id}: falta la captura en inglés ${src}`);
  }
  for (const [lang, { pages }] of [['es', es], ['en', en]]) for (const [id, p] of pages) {
    for (const [, to, hash] of prose(p.body).matchAll(/\]\((?!https?:|\/|mailto:)([^)#\s]*\.mdx?)?#([^)\s]+)\)/g)) {
      const at = to ? id.split('/').slice(0, -1) : [id];
      for (const s of (to || '').split('/')) if (s === '..') at.pop(); else if (s && s !== '.') at.push(s);
      const dest = pages.get(at.join('/').replace(/\.mdx?$/, ''));
      assert.ok(dest && anchors(dest.body).has(anchorOf(decodeURIComponent(hash).replace(/-/g, ' '))), `${lang} ${id}: no lleva a ningún título: ${to || ''}#${hash}`);
    }
  }
});

test('ayuda: el buscador busca en el idioma de las guías', async (t) => {
  const before = process.env.NECO_LANG;
  t.after(() => { if (before === undefined) delete process.env.NECO_LANG; else process.env.NECO_LANG = before; });
  process.env.NECO_LANG = 'en_GB';
  assert.equal((await helpSearch('catalogue'))[0].id, 'guias/catalogo');
});

test('README: sus imágenes existen y van en el paquete que se publica', () => {
  const root = fileURLToPath(new URL('../', import.meta.url)), at = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const images = [...at('README.md').matchAll(/!\[[^\]]*\]\((?!https?:)([^)\s]+)\)/g)].map((m) => m[1]);
  assert.ok(images.length > 0);
  for (const f of images) assert.ok(fs.existsSync(path.join(root, f)), `falta ${f}`);
  assert.match(at('.github/workflows/release.yml'), /cp -a website\/docs website\/docs-\* /);
  assert.match(at('.github/workflows/release.yml'), /cp -a website\/static\/img \.\.\/out\/website\/static\//);
});
