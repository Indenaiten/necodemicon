// Tareas en segundo plano: siguen sin nadie mirando, van de una en una en su carril y se pueden cancelar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cancelTask, clearTasks, followTask, listTasks, startTask, taskView, track } from '../src/tasks.js';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('tareas: carriles, fallos, seguimiento tardío y cancelar', async () => {
  const order = [];
  const a = startTask({ title: 'A', lane: 'npm' }, async (out) => { order.push('a1'); out('stdout', 'hola'); await wait(80); order.push('a2'); return { ok: true, id: 7 }; });
  const b = startTask({ title: 'B', lane: 'npm' }, async () => { order.push('b'); throw new Error('sin red'); });
  assert.equal(taskView(b.id).state, 'queued');
  assert.equal((await a.done).ok, true);
  assert.deepEqual(await b.done, { ok: false, error: 'sin red' });
  assert.deepEqual(order, ['a1', 'a2', 'b']);
  assert.equal(taskView(b.id).error, 'sin red');
  // Quien llega tarde recibe lo escrito y el resultado.
  const got = [];
  assert.equal(followTask(a.id, (m) => got.push(m)), null);
  assert.equal(got[0].line, 'hola');
  assert.deepEqual(got.at(-1), { ok: true, id: 7, done: true });

  const c = startTask({ title: 'C' }, () => new Promise((resolve) => { const p = track(spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { windowsHide: true, stdio: 'ignore' })); p.on('close', (code) => resolve({ ok: code === 0, code })); }));
  await wait(150);
  assert.equal(taskView(c.id).cancelable, true);
  cancelTask(c.id);
  assert.equal((await c.done).error, 'Cancelada');
  assert.equal(taskView(c.id).state, 'canceled');
  assert.ok(listTasks().some((t) => t.id === b.id));
  clearTasks();
  assert.equal(listTasks().length, 0);
  assert.throws(() => taskView(a.id), /ya no está/);
});
