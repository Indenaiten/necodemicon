// Medios: galería de media/, subidas, nombres seguros y diagramas de draw.io en diagrams/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { listMedia, mediaPath, newDiagram, readDiagram, removeMedia, renameMedia, saveDataUrl, saveDiagram, upload } from '../src/media.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'neco-md-'));
const fakeReq = (buf) => Object.assign(Readable.from([buf]), { headers: { 'content-length': String(buf.length) } });

test('medios: guardar, listar, renombrar y borrar sin salir de media/', async () => {
  const root = tmp();
  const a = saveDataUrl(root, { folder: 'capturas', name: 'Pantalla: inicio?', data: PNG });
  assert.equal(a.path, 'media/capturas/Pantalla- inicio.png');
  assert.equal(saveDataUrl(root, { folder: 'capturas', name: 'Pantalla: inicio?', data: PNG }).name, 'Pantalla- inicio-2.png', 'no pisa a otra');
  const v = await upload(root, fakeReq(Buffer.from('vídeo de prueba')), { folder: 'demo', name: 'paseo.mp4' });
  assert.equal(v.kind, 'video');
  fs.writeFileSync(path.join(root, 'media', 'notas.txt'), 'no es un medio');

  const l = listMedia(root);
  assert.deepEqual(l.items.map((x) => x.kind).sort(), ['image', 'image', 'video']);
  assert.deepEqual(l.folders, ['capturas', 'demo']);

  assert.equal(renameMedia(root, a.path, 'portada.jpg').name, 'portada.png', 'la extensión no cambia');
  assert.throws(() => renameMedia(root, 'media/capturas/portada.png', 'Pantalla- inicio-2'), /Ya hay/);
  removeMedia(root, 'media/capturas/portada.png');
  assert.equal(listMedia(root).items.length, 2);

  assert.throws(() => mediaPath(root, '../fuera.png'), /no es de los medios/);
  assert.throws(() => mediaPath(root, 'src/app.js'), /no es de los medios/);
  assert.throws(() => saveDataUrl(root, { folder: '../../', name: 'x', data: PNG }), /fuera/);
  assert.throws(() => saveDataUrl(root, { name: 'x', data: 'data:text/html;base64,PGgxPg==' }), /Solo se guardan imágenes/);
  await assert.rejects(upload(root, fakeReq(Buffer.from('x')), { name: 'script.js' }), /no es una imagen/);
});

test('medios: un diagrama nuevo se guarda como .drawio.svg y se vuelve a abrir con su XML', () => {
  const root = tmp();
  const d = newDiagram(root, 'Arquitectura');
  assert.equal(d.path, 'diagrams/Arquitectura.drawio');
  assert.match(readDiagram(root, d.path).content, /^<mxfile>/);
  assert.throws(() => saveDiagram(root, d.path, { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>' }), /con el diagrama dentro/);

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" content="&lt;mxfile host=&quot;x&quot;&gt;&lt;diagram name=&quot;P&#225;gina 1&quot;&gt;abc&lt;/diagram&gt;&lt;/mxfile&gt;"><g/></svg>';
  const saved = saveDiagram(root, d.path, { svg: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` });
  assert.equal(saved.path, 'diagrams/Arquitectura.drawio.svg');
  assert.equal(fs.existsSync(path.join(root, d.path)), false, 'el .drawio se sustituye');
  assert.equal(readDiagram(root, saved.path).content, '<mxfile host="x"><diagram name="Página 1">abc</diagram></mxfile>');
  assert.equal(listMedia(root).items[0].kind, 'diagram');
  assert.throws(() => saveDiagram(root, saved.path, { xml: '<mxfile></mxfile>' }), /se guarda como SVG/);
});
