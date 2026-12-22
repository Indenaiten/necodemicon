import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-health-'));
process.env.NECO_HOME = path.join(home, 'home');
const { health, recordFailure, recentFailures, clearFailures, diskUsage, AREAS } = await import('../src/health.js');
test.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }));

const write = (f, text) => { const p = path.join(process.env.NECO_HOME, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };

test('la salud mira el programa, lo que necesita, los datos y los proyectos', async () => {
  write('projects.json', JSON.stringify([{ path: path.join(home, 'no-existe'), name: 'perdido' }]));
  write('settings.json', '{ roto');
  const h = await health({ online: false, terminal: { mode: 'pipe', ptyError: 'sin node-pty' } });
  assert.ok(h.checks.every((c) => AREAS[c.area] && ['ok', 'info', 'warn', 'error'].includes(c.level) && c.message));
  assert.ok(h.checks.some((c) => c.area === 'data' && c.level === 'error' && c.message.includes('settings.json')), 'un fichero dañado se dice');
  assert.ok(h.checks.some((c) => c.area === 'neco' && c.level === 'warn' && c.fix.includes('sin node-pty')), 'las terminales en modo básico');
  const lost = h.checks.find((c) => c.area === 'projects' && c.level === 'warn');
  assert.match(lost.message, /perdido/);
  assert.equal(lost.action.type, 'href');
  assert.equal(h.projects[0].state, 'missing');
  assert.ok(h.checks.filter((c) => c.level === 'ok').every((c) => !c.fix && !c.action), 'lo que está bien no pide nada');
});

test('los fallos recientes se agrupan, tienen tope y se pueden olvidar', () => {
  for (let i = 0; i < 3; i++) recordFailure(new Error('igual'), 'GET /x');
  assert.equal(recentFailures().length, 1);
  assert.equal(recentFailures()[0].times, 3);
  for (let i = 0; i < 60; i++) recordFailure(new Error(`n${i}`), 'GET /x');
  assert.equal(recentFailures().length, 50);
  assert.equal(recentFailures()[0].message, 'n59', 'el último, primero');
  clearFailures();
  assert.deepEqual(recentFailures(), []);
});

test('lo que ocupa cada carpeta, de más a menos', async () => {
  write('cache/a.bin', 'x'.repeat(5000)); write('vscode/b/c.bin', 'x'.repeat(9000));
  const { items } = await diskUsage();
  assert.deepEqual(items.map((x) => [x.id, x.size]), [['vscode', 9000], ['cache', 5000]]);
});
