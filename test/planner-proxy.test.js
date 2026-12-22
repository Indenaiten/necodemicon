// El planner servido en la misma dirección que el dashboard: /p/<id>/planner-app.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-planner-app-'));
process.env.NECO_HOME = path.join(base, 'home');
const { createProject, projectId } = await import('../src/projects.js');
const { startServer } = await import('../src/server.js');
const { createTicket, initPlanner, flushPlanner, isBuilt, openTickets, ticketTitles } = await import('../src/planner.js');
let server;
const root = path.join(base, 'web');
after(async () => { server?.server.terminals.killAll(); server?.server.close(); server?.server.closeAllConnections?.(); await flushPlanner(root); fs.rmSync(base, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }); });

test('el planner se sirve con el prefijo del proyecto y protege los cambios', { skip: !isBuilt() && 'planner sin compilar' }, async () => {
  await createProject({ dir: root, name: 'Web', assistants: ['claude'], templates: ['basic'] });
  await initPlanner(root, 'Web');
  server = await startServer({ root, port: 0, open: false, quiet: true });
  const url = `http://127.0.0.1:${server.port}`, id = projectId(root);
  const APP = `/p/${id}/planner-app`;

  const go = await fetch(`${url}/p/${id}/api/planner/go?path=/board&theme=dark`, { redirect: 'manual' });
  assert.equal(go.status, 302);
  assert.equal(go.headers.get('location'), `${APP}/board?theme=dark`, 'sin nombre de máquina: vale desde cualquier dispositivo');

  const page = await fetch(`${url}${APP}/issue/WEB-1`), html = await page.text();
  assert.match(html, new RegExp(`data-base="${APP}"`));
  assert.ok(html.includes(`src="${APP}/assets/`) && !/(src|href)="\.\//.test(html));
  assert.equal((await fetch(url + /src="([^"]+)"/.exec(html)[1])).headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal((await (await fetch(`${url}${APP}/api/project`)).json()).config.name, 'Web');

  const add = (headers) => fetch(`${url}${APP}/api/issues`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ title: 'Desde el móvil', type: 'task' }) });
  assert.equal((await add({})).status, 403, 'otra web no puede crear nada');
  assert.ok((await add({ 'x-neco': '1' })).ok);

  // Recargar una página cuya dirección acaba como un fichero abre la aplicación; un fichero que no está, no.
  const at = (p, accept) => fetch(url + p, { headers: { accept } });
  const doc = await at(`/p/${id}/main/docs/docs/pagos.md`, 'text/html,application/xhtml+xml');
  assert.deepEqual([doc.status, /<div id="app"|<body/.test(await doc.text())], [200, true]);
  assert.equal((await at('/js/no-existe.js', '*/*')).status, 404);

  // Una ruta con dos barras no saca la petición a otro servidor.
  const other = http.createServer((_, res) => res.end('fuera')); await new Promise((r) => { other.listen(0, '127.0.0.1', r); });
  assert.notEqual(await (await fetch(`${url}${APP}//127.0.0.1:${other.address().port}/`)).text(), 'fuera');
  other.close();
});

test('tickets que tocan ahora: sin épicas, con su título', { skip: !isBuilt() && 'planner sin compilar' }, async () => {
  const epic = await createTicket(root, { title: 'Pagos', type: 'epic' }), one = await createTicket(root, { title: 'Pagar con Bizum' });
  const ids = (l) => l.map((t) => t.id);
  assert.ok(ids(await openTickets(root)).includes(epic.id));
  const next = await openTickets(root, 5, { next: true });
  assert.ok(ids(next).includes(one.id) && !ids(next).includes(epic.id));
  await flushPlanner(root);
  assert.deepEqual(ticketTitles(root, [one.id, '../../secreto', 'WEB-999']), { [one.id]: 'Pagar con Bizum' });
});
