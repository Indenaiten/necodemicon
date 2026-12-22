// Los enlaces de los tickets con el resto del proyecto: buscar, resolver, los tickets de cada cosa y el prompt de la IA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject } from '../src/manifest.js';
import { createTicket, initPlanner, isBuilt, openPlanner, plannerDir, servePlanner } from '../src/planner.js';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const refs = await import('../src/refs.js');
const notebook = await import('../src/notebook.js');
const catalog = await import('../src/catalog.js');
const { startSession } = await import('../src/sessions.js');
const skip = !isBuilt() && 'el planner no está compilado';

async function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-refs-'));
  initProject(root, { name: 'demo', assistants: ['opencode'] });
  const write = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
  write('docs/guias/pagos.md', '---\ntitle: Cómo se paga\n---\n\nHola\n');
  write('apps/api/openapi.yaml', 'openapi: 3.1.0\ninfo:\n  title: API de pagos\n  version: 1.0.0\npaths: {}\n');
  notebook.createPage(root, { title: 'Ideas de diseño', body: 'x' });
  catalog.create(root, { kind: 'snippet', name: 'importe', description: 'Formatea importes' });
  await initPlanner(root, 'demo');
  return root;
}

test('enlaces: se encuentra cada cosa por su nombre, sin acentos, y las direcciones se pegan tal cual', { skip }, async () => {
  const root = await project();
  const ids = (q, kind) => refs.searchRefs(root, 'root', { q, kind }).map((r) => r.id);
  assert.deepEqual(ids('como se paga'), ['doc:docs/guias/pagos.md']);
  assert.deepEqual(ids('api de pagos'), ['api:apps/api/openapi.yaml']);
  assert.deepEqual(ids('diseno'), ['note:Ideas de diseño']);
  assert.deepEqual(ids('importe'), ['piece:component:importe']);
  assert.ok(ids('', 'piece').every((i) => i.startsWith('piece:')));
  const [url] = refs.searchRefs(root, 'root', { q: 'https://www.figma.com/design/abc123/Pantalla-de-pago?node-id=1' });
  assert.deepEqual([url.kind, url.title, url.detail], ['url', 'Pantalla de pago', 'Diseño en Figma · www.figma.com']);
  assert.deepEqual(ids('javascript:alert(1)'), []);
  const [doc, gone, bad] = refs.resolveRefs(root, 'root', ['doc:docs/guias/pagos.md', 'doc:docs/borrada.md', 'url:javascript:alert(1)']);
  assert.deepEqual([doc.title, doc.view], ['Cómo se paga', 'docs/guias/pagos.md']);
  assert.equal(gone.missing, true); assert.equal(bad.missing, true); assert.equal(bad.url, undefined);
});

test('enlaces: el ticket los guarda, cada cosa sabe sus tickets y la IA los recibe', { skip }, async () => {
  const root = await project();
  const t = await createTicket(root, { title: 'Pagar con Bizum', refs: ['doc:docs/guias/pagos.md'] });
  await refs.changeRefs(root, t.id, { add: ['piece:component:importe', 'doc:docs/guias/pagos.md'] });
  const file = path.join(plannerDir(root), 'issues', `${t.id}.md`);
  assert.match(fs.readFileSync(file, 'utf8'), /refs:\n\s+- doc:docs\/guias\/pagos\.md\n\s+- piece:component:importe/);
  assert.deepEqual((await refs.ticketsFor(root, 'doc:docs/guias/pagos.md')).map((x) => [x.id, x.title, x.category]), [[t.id, 'Pagar con Bizum', 'todo']]);
  assert.deepEqual(await refs.ticketsFor(root, 'app:web'), []);
  await assert.rejects(() => refs.changeRefs(root, t.id, { add: ['raro:x'] }), /no se puede enlazar/);
  await assert.rejects(() => refs.changeRefs(root, 'NADA-9', { add: ['app:web'] }), /No existe el ticket/);

  // Cambiar otra cosa del ticket no se lleva los enlaces, y queda en su historial.
  const { p, flush } = await openPlanner(root);
  p.update(t.id, { title: 'Otro título' }); await flush();
  assert.equal(p.issue(t.id).refs.length, 2);
  assert.throws(() => p.update(t.id, { refs: ['sin tipo'] }), /Enlace no válido/);
  assert.ok(p.detail(t.id).history.some((h) => h.field === 'refs'));

  const { inv } = await startSession(root, 'root', { issue: t.id, dryRun: true, branch: false });
  assert.match(JSON.stringify(inv), /«Cómo se paga» \(lee docs\/guias\/pagos\.md\)/);

  await refs.changeRefs(root, t.id, { remove: ['piece:component:importe', 'doc:docs/guias/pagos.md'] });
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /^refs:/m);
});

test('enlaces: la web del planner los busca y los resuelve', { skip }, async () => {
  const root = await project();
  const { server, url } = await servePlanner(root);
  try {
    const found = await (await fetch(`${url}api/refs?q=pagos&kind=doc`)).json();
    assert.equal(found.items[0].id, 'doc:docs/guias/pagos.md'); assert.equal(found.kinds.doc, 'Documentación');
    const r = await fetch(`${url}api/refs/resolve`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: JSON.stringify({ ids: ['note:Ideas de diseño'] }) });
    assert.equal((await r.json())[0].title, 'Ideas de diseño');
  } finally { server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
});
