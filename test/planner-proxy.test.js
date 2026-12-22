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
const { initPlanner, flushPlanner, isBuilt } = await import('../src/planner.js');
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

  // Una ruta con dos barras no saca la petición a otro servidor.
  const other = http.createServer((_, res) => res.end('fuera')); await new Promise((r) => { other.listen(0, '127.0.0.1', r); });
  assert.notEqual(await (await fetch(`${url}${APP}//127.0.0.1:${other.address().port}/`)).text(), 'fuera');
  other.close();
});
