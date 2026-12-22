// Medios: lo que hay en todo el proyecto, subidas a la carpeta elegida, nombres seguros y diagramas de draw.io.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { listMedia, mediaPath, moveMedia, newDiagram, parseSize, readDiagram, readText, removeMedia, renameMedia, saveDataUrl, saveDiagram, upload } from '../src/media.js';
import { addNode, dropNode, parsePath, transformPath, writePath } from '../web/js/svgpath.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'neco-md-'));
const fakeReq = (buf) => Object.assign(Readable.from([buf]), { headers: { 'content-length': String(buf.length) } });

test('medios: reúne lo de todo el proyecto y guarda en la carpeta que se elija', async () => {
  const root = tmp(), put = (f, c = 'x') => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), c); };
  put('manifest/manifest.yaml', 'version: 1\nname: Demo\nassistants: [claude]\n');
  const a = saveDataUrl(root, { name: 'Pantalla: inicio?', data: PNG });
  assert.equal(a.path, 'manifest/media/Pantalla- inicio.png', 'sin carpeta elegida, con el manifiesto: no se crea media/ en la raíz');
  assert.equal(fs.existsSync(path.join(root, 'media')), false);
  assert.deepEqual([a.w, a.h], [1, 1]);
  assert.equal(saveDataUrl(root, { name: 'Pantalla: inicio?', data: PNG }).name, 'Pantalla- inicio-2.png', 'no pisa a otra');
  const v = await upload(root, fakeReq(Buffer.from('vídeo de prueba')), { folder: 'apps/web/public', name: 'paseo.mp4' });
  assert.equal(v.path, 'apps/web/public/paseo.mp4');

  for (const f of ['docs/guia.md', 'docs/contrato.pdf', 'media/vieja.gif', 'notebook/adjuntos/foto.jpg', 'planner/attachments/T-1/captura.png']) put(f);
  for (const f of ['node_modules/x/logo.png', '.necodemicon/private/notebook/adjuntos/mia.png', 'notebook/Página.md', 'manifest/resources/agents/a.md', 'AGENTS.md', 'workspace/main/AGENTS.md', 'workspace/main/copia/logo.png', 'dist/x.png', 'src/app.js']) put(f);
  const l = listMedia(root, { apps: [{ name: 'web', dir: 'apps/web' }] }), by = Object.fromEntries(l.items.map((x) => [x.path, x]));
  assert.deepEqual(Object.keys(by).sort(), ['apps/web/public/paseo.mp4', 'docs/contrato.pdf', 'docs/guia.md', 'manifest/media/Pantalla- inicio-2.png', 'manifest/media/Pantalla- inicio.png', 'media/vieja.gif', 'notebook/adjuntos/foto.jpg', 'planner/attachments/T-1/captura.png']);
  assert.equal(by['apps/web/public/paseo.mp4'].origin, 'web');
  assert.equal(by['docs/contrato.pdf'].type, 'pdf');
  assert.equal(by['planner/attachments/T-1/captura.png'].locked, true);
  assert.equal(l.save.media, 'media', 'si el proyecto ya usa media/, se sigue ofreciendo');
  assert.ok(l.folders.some((f) => f.path === 'apps/web/public') && !l.folders.some((f) => f.path.startsWith('planner')));

  assert.equal(renameMedia(root, a.path, 'portada.jpg').name, 'portada.png', 'la extensión no cambia');
  assert.throws(() => renameMedia(root, 'manifest/media/portada.png', 'Pantalla- inicio-2'), /Ya hay/);
  assert.equal(moveMedia(root, 'manifest/media/portada.png', 'docs/img').path, 'docs/img/portada.png');
  await upload(root, fakeReq(Buffer.from('nuevo')), { path: 'docs/img/portada.png' });
  assert.equal(fs.readFileSync(path.join(root, 'docs/img/portada.png'), 'utf8'), 'nuevo', 'el editor guarda encima');
  removeMedia(root, 'docs/img/portada.png');
  assert.equal(readText(root, 'docs/guia.md').text, 'x');

  for (const bad of ['../fuera.png', 'src/app.js', '.necodemicon/private/notebook/adjuntos/mia.png', 'node_modules/x/logo.png']) assert.throws(() => mediaPath(root, bad), /no es de los medios/);
  assert.throws(() => removeMedia(root, 'planner/attachments/T-1/captura.png'), /un ticket/);
  for (const bad of ['../../', '.git', 'node_modules/x', 'planner/x']) assert.throws(() => saveDataUrl(root, { folder: bad, name: 'x', data: PNG }), /fuera|interna|aplicación/);
  assert.throws(() => saveDataUrl(root, { name: 'x', data: 'data:text/html;base64,PGgxPg==' }), /Solo se guardan imágenes/);
  await assert.rejects(upload(root, fakeReq(Buffer.from('x')), { name: 'script.js' }), /no es una imagen/);
});

test('medios: el tamaño de una imagen se lee de su cabecera', () => {
  assert.deepEqual(parseSize(Buffer.from('<svg xmlns="x" viewBox="0 0 40 20">'), 'svg'), [40, 20]);
  assert.deepEqual(parseSize(Buffer.from('<?xml?><svg width="30px" height="10" viewBox="0 0 1 1">'), 'svg'), [30, 10]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0, 100, 0, 200, 3]), Buffer.alloc(12)]);
  assert.deepEqual(parseSize(jpg, 'jpg'), [200, 100]);
  assert.equal(parseSize(Buffer.from('nada'), 'png'), null);
});

test('trazados: leer, cambiar nodos y volver a escribir', () => {
  assert.equal(writePath(parsePath('m10 10h5v-5s2 2 3 3z')), 'M10 10L15 10L15 5C15 5 17 7 18 8Z');
  assert.equal(writePath(parsePath('M0 0a5 5 0 0110 10')), 'M0 0A5 5 0 0 1 10 10', 'las marcas del arco pueden ir pegadas');
  assert.equal(writePath(addNode(parsePath('M0 0L10 0L10 10Z'), 5, 0)), 'M0 0L5 0L10 0L10 10Z');
  assert.equal(writePath(dropNode(parsePath('M0 0L10 0L10 10Z'), 1)), 'M0 0L10 10Z');
  assert.equal(writePath(transformPath(parsePath('M1 1L2 2'), { a: 2, b: 0, c: 0, d: 2, e: 1, f: 0 })), 'M3 2L5 4');
});

test('medios: un diagrama nuevo se guarda como .drawio.svg y se vuelve a abrir con su XML', () => {
  const root = tmp();
  const d = newDiagram(root, 'Arquitectura');
  assert.equal(d.path, 'manifest/diagrams/Arquitectura.drawio');
  assert.match(readDiagram(root, d.path).content, /^<mxfile>/);
  assert.throws(() => saveDiagram(root, d.path, { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>' }), /con el diagrama dentro/);

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" content="&lt;mxfile host=&quot;x&quot;&gt;&lt;diagram name=&quot;P&#225;gina 1&quot;&gt;abc&lt;/diagram&gt;&lt;/mxfile&gt;"><g/></svg>';
  const saved = saveDiagram(root, d.path, { svg: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` });
  assert.equal(saved.path, 'manifest/diagrams/Arquitectura.drawio.svg');
  assert.equal(fs.existsSync(path.join(root, d.path)), false, 'el .drawio se sustituye');
  assert.equal(readDiagram(root, saved.path).content, '<mxfile host="x"><diagram name="Página 1">abc</diagram></mxfile>');
  assert.equal(listMedia(root).items[0].kind, 'diagram');
  assert.throws(() => saveDiagram(root, saved.path, { xml: '<mxfile></mxfile>' }), /se guarda como SVG/);
});
