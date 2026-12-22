// Pocket: sitios web guardados en pocket/ (un Markdown por sitio), con su propio git, carpetas, etiquetas, papelera,
// importar marcadores del navegador y exportarlos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createFolder, deleteSite, emptyTrash, exportSites, importSites, listPocket, parseImport, removeFolder, renameFolder, renameTag, saveSite, trashSite, visitSite } from '../src/pocket.js';
import { parseFrontmatter } from '../src/util.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'neco-pk-'));
const hasGit = spawnSync('git', ['--version']).status === 0;

test('pocket: guardar un sitio escribe su ficha en Markdown, en su carpeta y con su git', () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, '.git')); // el proyecto tiene git: pocket/ va al .gitignore
  const s = saveSite(root, { url: 'lucide.dev', title: 'Lucide Icons — Beautiful & consistent icons', description: 'Iconos SVG', folder: 'Diseño/Iconos', tags: 'iconos, #svg, iconos', rating: 4.3, favorite: true });
  assert.equal(s.url, 'https://lucide.dev/', 'añade https:// a una dirección sin protocolo');
  assert.equal(s.id, 'Diseño/Iconos/lucide-icons', 'nombre de fichero corto, sin la coletilla del título');
  assert.deepEqual(s.tags, ['iconos', 'svg'], 'etiquetas sin # ni repetidas');
  assert.equal(s.rating, 4.5, 'valoración en medias estrellas');
  const { data, body } = parseFrontmatter(fs.readFileSync(path.join(root, 'pocket', 'Diseño', 'Iconos', 'lucide-icons.md'), 'utf8'));
  assert.equal(data.url, 'https://lucide.dev/');
  assert.equal(data.status, 'pending');
  assert.equal(body.trim(), 'Iconos SVG', 'las notas van en el cuerpo');
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\/pocket\/$/m);
  if (hasGit) assert.ok(fs.existsSync(path.join(root, 'pocket', '.git')), 'pocket/ tiene su propio git');

  const moved = saveSite(root, { folder: 'Referencias', status: 'reference' }, s.id);
  assert.equal(moved.id, 'Referencias/lucide-icons', 'cambiar de carpeta mueve el fichero');
  assert.equal(moved.description, 'Iconos SVG', 'lo que no se cambia se conserva');
  assert.equal(visitSite(root, moved.id).visits, 1);
  assert.throws(() => saveSite(root, { url: 'javascript:alert(1)' }), /http o https/);
  assert.equal(saveSite(root, { url: 'https://x.dev', folder: '../fuera' }).folder, 'fuera', 'una carpeta con .. se queda dentro de pocket/');
  if (hasGit) assert.ok(spawnSync('git', ['log', '--oneline'], { cwd: path.join(root, 'pocket'), encoding: 'utf8' }).stdout.split('\n').filter(Boolean).length >= 3, 'cada cambio es un commit');
});

test('pocket: carpetas, etiquetas y papelera', () => {
  const root = tmp();
  createFolder(root, 'Diseño');
  const a = saveSite(root, { url: 'https://figma.com', title: 'Figma', folder: 'Diseño', tags: ['ui', 'diseño'] });
  const b = saveSite(root, { url: 'https://penpot.app', title: 'Penpot', folder: 'Diseño', tags: ['ui'] });
  assert.deepEqual(listPocket(root).tags, { ui: 2, 'diseño': 1 });
  assert.equal(renameTag(root, 'ui', 'interfaz'), 2);
  assert.deepEqual(listPocket(root).tags, { interfaz: 2, 'diseño': 1 });
  renameFolder(root, 'Diseño', 'UI');
  assert.deepEqual(listPocket(root).sites.map((s) => s.folder).sort(), ['UI', 'UI']);
  assert.equal(removeFolder(root, 'UI'), 2, 'borrar una carpeta no borra sus sitios');
  assert.deepEqual(listPocket(root).sites.map((s) => s.folder), ['', '']);
  assert.deepEqual(listPocket(root).folders, []);

  const ids = listPocket(root).sites.map((s) => s.id);
  assert.throws(() => deleteSite(root, ids[0]), /papelera/, 'solo se borra para siempre lo que está en la papelera');
  trashSite(root, ids[0]);
  assert.equal(Object.keys(listPocket(root).tags).length, 1, 'lo de la papelera no cuenta en las etiquetas');
  assert.equal(trashSite(root, ids[0], true).trashed, null, 'se recupera');
  trashSite(root, ids[0]); trashSite(root, ids[1]);
  assert.equal(emptyTrash(root), 2);
  assert.equal(listPocket(root).sites.length, 0);
  void a; void b;
});

test('pocket: importa los marcadores del navegador sin duplicar y los vuelve a exportar', () => {
  const root = tmp();
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>Barra de marcadores</H3>
  <DL><p>
    <DT><A HREF="https://developer.mozilla.org/" ADD_DATE="1700000000">MDN &amp; amigos</A>
    <DT><H3>Diseño</H3>
    <DL><p>
      <DT><A HREF="https://lucide.dev" TAGS="iconos,svg">Lucide</A>
      <DD>Iconos bonitos
    </DL><p>
    <DT><A HREF="javascript:void(0)">Bookmarklet</A>
  </DL><p>
</DL><p>`;
  const items = parseImport(html);
  assert.deepEqual(items.map((i) => [i.title, i.folder]), [['MDN & amigos', ''], ['Lucide', 'Diseño']], 'las carpetas del navegador se respetan y la barra de marcadores no cuenta');
  assert.equal(items[1].description, 'Iconos bonitos');
  assert.deepEqual(items[1].tags, ['iconos', 'svg']);
  assert.deepEqual(importSites(root, html), { added: 2, skipped: 0, failed: 0, total: 2 });
  assert.equal(importSites(root, html).skipped, 2, 'lo que ya está no se duplica');
  assert.equal(importSites(root, JSON.stringify([{ url: 'https://web.dev', title: 'web.dev', tags: ['web'] }])).added, 1, 'también un JSON');

  const out = exportSites(root);
  assert.match(out, /<!DOCTYPE NETSCAPE-Bookmark-file-1>/);
  assert.match(out, /<H3>Diseño<\/H3>/);
  assert.match(out, /HREF="https:\/\/lucide.dev\/"[^>]*TAGS="iconos,svg"/);
  assert.equal(parseImport(out).length, 3, 'lo exportado se vuelve a importar');
  assert.equal(JSON.parse(exportSites(root, 'json')).length, 3);
});
