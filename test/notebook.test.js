// Notebook: páginas anidadas en Markdown en notebook/ (con su git), enlaces [[…]] que se arreglan al renombrar,
// bases de datos (filas = subpáginas), búsqueda, grafo, historial, y el conversor Markdown ⇄ bloques del editor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cleanTitle, createPage, deletePage, duplicatePage, flush, getPage, graph, history, makeDatabase, movePage, renamePage, restore, saveDatabase, savePage, search, tree } from '../src/notebook.js';
import { parse, serialize } from '../web/js/mdblocks.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'neco-nb-'));
const hasGit = spawnSync('git', ['--version']).status === 0;
const file = (root, rel) => fs.readFileSync(path.join(root, 'notebook', rel), 'utf8');

test('notebook: páginas anidadas, en Markdown, con su git', () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, '.git'));
  const a = createPage(root, { title: 'Arquitectura', icon: '🏗️', body: 'La web y la API. Ver [[Base de datos]].' });
  const b = createPage(root, { parent: a.id, title: 'Base de datos' });
  assert.equal(b.id, 'Arquitectura/Base de datos');
  assert.ok(fs.existsSync(path.join(root, 'notebook', 'Arquitectura', 'Base de datos.md')), 'la subpágina va en la carpeta del mismo nombre');
  assert.match(file(root, 'Arquitectura.md'), /^---\nicon: 🏗️\n/);
  assert.equal(createPage(root, { title: 'Arquitectura' }).id, 'Arquitectura 2', 'no pisa otra con el mismo título');
  assert.equal(cleanTitle('¿Qué: hacer/ahora?'), '¿Qué hacer ahora', 'sin caracteres que no valen en un nombre de fichero');
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\/notebook\/$/m);
  const t = tree(root);
  assert.deepEqual(t.pages.map((p) => p.id), ['Arquitectura', 'Arquitectura 2', 'Bienvenida']);
  assert.deepEqual(t.pages[0].children.map((p) => p.id), ['Arquitectura/Base de datos']);
  const page = getPage(root, b.id);
  assert.deepEqual(page.crumbs.map((c) => c.title), ['Arquitectura']);
  assert.deepEqual(page.backlinks.map((x) => x.id), ['Arquitectura'], 'sabe quién la enlaza');
  if (hasGit) assert.ok(fs.existsSync(path.join(root, 'notebook', '.git')));
});

test('notebook: renombrar arregla los enlaces; mover, duplicar y borrar', () => {
  const root = tmp();
  const a = createPage(root, { title: 'Guía', body: 'Paso a paso.' });
  createPage(root, { title: 'Índice', body: '- [[Guía]]\n- [[Guía|la guía]] y [[Otra]]' });
  createPage(root, { parent: a.id, title: 'Anexo', body: 'Vuelve a [[Guía]].' });
  const r = renamePage(root, a.id, 'Guía de uso');
  assert.equal(r.id, 'Guía de uso');
  assert.match(file(root, 'Índice.md'), /- \[\[Guía de uso\]\]\n- \[\[Guía de uso\|la guía\]\] y \[\[Otra\]\]/, 'cambia los [[enlaces]] (y deja los que no son)');
  assert.match(file(root, 'Guía de uso/Anexo.md'), /\[\[Guía de uso\]\]/, 'también los de sus subpáginas, que se mueven con ella');
  const m = movePage(root, 'Guía de uso/Anexo', '');
  assert.equal(m.id, 'Anexo');
  assert.throws(() => movePage(root, 'Guía de uso', 'Guía de uso'), /sí misma/);
  const d = duplicatePage(root, 'Índice');
  assert.equal(d.id, 'Índice (copia)');
  assert.equal(deletePage(root, 'Guía de uso'), 1);
  assert.ok(!fs.existsSync(path.join(root, 'notebook', 'Guía de uso.md')));
  const g = graph(root);
  assert.ok(g.nodes.some((n) => n.missing && n.label === 'Otra'), 'el grafo enseña las páginas enlazadas que no existen');
  assert.equal(search(root, 'paso')[0]?.id, undefined, 'lo borrado no sale al buscar');
  assert.deepEqual(search(root, 'vuelve').map((x) => x.id), ['Anexo']);
});

test('notebook: bases de datos con columnas, filas y valores', () => {
  const root = tmp();
  const db = createPage(root, { title: 'Tareas', database: true });
  assert.deepEqual(db.database.properties.map((p) => p.name), ['Estado', 'Etiquetas', 'Fecha']);
  assert.deepEqual(db.database.views.map((v) => v.type), ['table', 'board']);
  const row = createPage(root, { parent: db.id, title: 'Preparar la demo', values: { Estado: 'En curso', Etiquetas: 'demo, web', Fecha: '2026-12-28T10:00' } });
  assert.deepEqual(row.row.values, { Estado: 'En curso', Etiquetas: ['demo', 'web'], Fecha: '2026-12-28' });
  assert.match(file(root, 'Tareas/Preparar la demo.md'), /Estado: En curso/, 'los valores van en el frontmatter, como en Obsidian');
  savePage(root, row.id, { values: { Estado: 'Hecho', Fecha: null } });
  assert.deepEqual(getPage(root, db.id).database.rows[0].values, { Estado: 'Hecho', Etiquetas: ['demo', 'web'], Fecha: null });
  const r2 = saveDatabase(root, db.id, { properties: [{ name: 'Fase', type: 'select', options: [{ name: 'Hecho', color: 'green' }] }, { name: 'Etiquetas', type: 'multi', options: [] }, { name: 'Horas', type: 'number' }], rename: { from: 'Estado', to: 'Fase' } });
  assert.equal(r2.database.views.find((v) => v.type === 'board').groupBy, 'Fase', 'renombrar una columna cambia el tablero');
  assert.deepEqual(r2.database.rows[0].values, { Fase: 'Hecho', Etiquetas: ['demo', 'web'], Horas: null });
  assert.doesNotMatch(file(root, 'Tareas/Preparar la demo.md'), /Fecha|Estado/, 'las columnas quitadas o renombradas se van de las filas');
  assert.throws(() => saveDatabase(root, db.id, { properties: [{ name: 'icon', type: 'text' }] }), /reservado/);
  assert.throws(() => savePage(root, db.id, { values: { x: 1 } }), /no es una fila/);
  const p = createPage(root, { title: 'Ideas' });
  createPage(root, { parent: p.id, title: 'Una' });
  assert.equal(makeDatabase(root, p.id).database.rows.length, 1, 'las subpáginas pasan a ser filas');
});

test('notebook: historial, volver a una versión y no pisar cambios de fuera', { skip: !hasGit }, () => {
  const root = tmp();
  const a = createPage(root, { title: 'Notas', body: 'Primera versión' });
  const v2 = savePage(root, a.id, { body: 'Segunda versión', base: a.updated });
  flush(root);
  assert.throws(() => savePage(root, a.id, { body: 'Pisaría', base: a.updated }), /ha cambiado fuera/, 'con una base vieja no se guarda');
  const h = history(root, a.id);
  assert.ok(h.length >= 2);
  const first = h[h.length - 1].hash;
  assert.equal(restore(root, a.id, first).body.trim(), 'Primera versión');
  assert.ok(history(root, a.id).length > h.length, 'volver atrás es un cambio más');
  void v2;
});

test('bloques: el Markdown vuelve a salir igual', () => {
  const md = `# Título

Un párrafo con **negrita**, *cursiva*, \`código\` y [[Otra página]].
Segunda línea del mismo párrafo.

- uno
  - dos
- [x] hecha
- [ ] pendiente
1. primero
2. segundo

> Una cita

> [!WARNING]
> Cuidado con esto

\`\`\`js
const a = 1;
\`\`\`

---

![Captura](../adjuntos/captura.png)

[[Arquitectura]]

| a | b |
| --- | --- |
| 1 | 2 |
`;
  const blocks = parse(md);
  assert.deepEqual(blocks.map((b) => b.type), ['h1', 'p', 'ul', 'ul', 'todo', 'todo', 'ol', 'ol', 'quote', 'callout', 'code', 'hr', 'image', 'page', 'raw']);
  assert.equal(blocks[3].indent, 1);
  assert.equal(blocks[9].kind, 'warning');
  assert.equal(serialize(blocks), md);
  assert.equal(serialize(parse(':::tip Ojo\nTexto\n:::')), '> [!TIP]\n> Texto\n', 'los avisos de Docusaurus se leen y se escriben como los de GitHub/Obsidian');
  assert.equal(serialize([{ type: 'p', text: '# no es un título' }]), '\\# no es un título\n', 'un párrafo que empieza como un título se escapa');
});
