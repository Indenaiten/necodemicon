import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { initProject } from '../src/manifest.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';
import { startServer } from '../src/server.js';
import { Recording } from '../src/terminal.js';
import { detectAssistant } from '../src/harness.js';
import { fakeBin } from './fixtures/fake-bin.js';

const servers = [];
after(() => { for (const s of servers) { s.server.terminals.killAll(); s.server.close(); } });

async function boot(opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-term-'));
  initProject(root, { name: 't', assistants: ['opencode'] });
  const s = await startServer({ root, port: 0, open: false, quiet: true, ...opts });
  servers.push(s);
  const base = `http://127.0.0.1:${s.port}`;
  const api = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json() };
  };
  const info = (await api('GET', '/api/info')).data;
  return { root, s, base, api, info };
}

function connect(port, id, { token, origin } = {}) {
  return new WebSocket(`ws://127.0.0.1:${port}/api/terminal/${id}?token=${token}`, { headers: { origin: origin ?? `http://127.0.0.1:${port}` } });
}

function waitFor(ws, re, ms = 20000) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error(`timeout; salida: ${buf.slice(-400)}`)), ms);
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === 'output') buf += m.data;
      if (re.test(buf)) { clearTimeout(t); resolve(buf); }
    });
  });
}

const rejected = (ws) => new Promise((resolve) => {
  ws.on('unexpected-response', (_, res) => resolve(res.statusCode));
  ws.on('error', () => resolve('error'));
  ws.on('open', () => resolve('open'));
});

test('terminal integrada: shell real por WebSocket con eco y reconexión con historial', async () => {
  const { s, api, info } = await boot();
  assert.ok(['pty', 'pipe'].includes(info.terminal.mode));
  const { data: t } = await api('POST', '/api/terminals', { cwd: 'root', cols: 80, rows: 24 });
  const ws = connect(s.port, t.id, { token: info.terminal.token });
  await new Promise((r) => ws.on('open', r));
  const got = waitFor(ws, /necodemicon-ok-42/);
  ws.send(JSON.stringify({ type: 'input', data: 'echo necodemicon-ok-$((40+2))\r'.replace('$((40+2))', process.platform === 'win32' ? '$(40+2)' : '$((40+2))') }));
  await got;
  ws.send(JSON.stringify({ type: 'resize', cols: 120, rows: 40 }));
  ws.close();
  // una nueva conexión recibe el historial
  const ws2 = connect(s.port, t.id, { token: info.terminal.token });
  await waitFor(ws2, /necodemicon-ok-42/);
  ws2.close();
  assert.equal((await api('GET', '/api/terminals')).data.length, 1);
  assert.equal((await api('DELETE', `/api/terminals/${t.id}`)).status, 200);
  assert.equal((await api('GET', '/api/terminals')).data.length, 0);
});

test('lo grabado se repite con el tamaño que tenía cada tramo', () => {
  const r = new Recording({ cols: 150, rows: 40 });
  assert.equal(r.resize(120, 30), true, 'sin nada escrito, cambia el tramo en vez de abrir otro');
  r.write('ancho');
  assert.equal(r.resize(120, 30), false);
  r.resize(56, 49); r.write('estrecho'); r.resize(80, 24);
  assert.deepEqual(r.replay(), [{ cols: 120, rows: 30, data: 'ancho' }, { cols: 56, rows: 49, data: 'estrecho' }]);
  assert.deepEqual(r.size, { cols: 80, rows: 24 });
  for (let i = 0; i < 200; i++) { r.resize(50 + i, 20); r.write(String(i % 10)); }
  assert.ok(r.parts.length <= 40);
  assert.equal(r.parts.map((p) => p.data).join('').length, r.length);
});

test('al olvidar lo más antiguo se conservan los modos del programa y no se corta una secuencia', () => {
  const r = new Recording({ cols: 80, rows: 24, max: 1000 });
  r.write('\x1b[?1049h\x1b[?1002;1006h\x1b[?25l\x1b[?2004h');
  assert.equal(r.fullScreen, true);
  for (let i = 0; i < 300; i++) r.write(`\x1b[${i % 24};1Hfila ${i}`);
  assert.ok(r.length <= 1200);
  assert.equal(r.fullScreen, true);
  const [first] = r.replay();
  assert.match(first.data, /^\x1b\[\?1049h\x1b\[\?1002h\x1b\[\?1006h\x1b\[\?25l\x1b\[\?2004h\x1b\[\d+;1Hfila/);
  r.write('\x1b[?1049l\x1b[?25h');
  assert.equal(r.fullScreen, false);
});

test('la terminal tiene un solo tamaño: manda la última pantalla y las demás se enteran', async () => {
  const { s, api, info } = await boot();
  const { data: t } = await api('POST', '/api/terminals', { cwd: 'root', cols: 100, rows: 30 });
  const screen = async () => {
    const ws = connect(s.port, t.id, { token: info.terminal.token }), got = [];
    ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.type === 'size' || m.type === 'hello') got.push(`${m.cols}x${m.rows}`); if (m.type === 'ready') got.ready = true; });
    await new Promise((r) => ws.on('open', r));
    return { ws, got, until: async (size) => { for (let i = 0; i < 200 && got.at(-1) !== size; i++) await new Promise((r) => setTimeout(r, 25)); assert.equal(got.at(-1), size); } };
  };
  const pc = await screen(), phone = await screen();
  await pc.until('100x30');
  pc.ws.send(JSON.stringify({ type: 'resize', cols: 150, rows: 40 }));
  await phone.until('150x40');
  phone.ws.send(JSON.stringify({ type: 'resize', cols: 56, rows: 9999 }));
  await pc.until('56x200');
  // Quien llega después repite lo de antes y acaba con el tamaño de ahora.
  const late = await screen();
  await late.until('56x200');
  assert.equal(late.got.ready, true, 'avisa de dónde acaba lo repetido');
  for (const x of [pc, phone, late]) x.ws.close();
  await api('DELETE', `/api/terminals/${t.id}`);
});

test('el WebSocket exige token y origen propio', async () => {
  const { s, api, info } = await boot();
  const { data: t } = await api('POST', '/api/terminals', { cwd: 'root' });
  assert.equal(await rejected(connect(s.port, t.id, { token: 'malo' })), 401);
  assert.equal(await rejected(connect(s.port, t.id, { token: info.terminal.token, origin: 'https://evil.example' })), 403);
  assert.equal(await rejected(connect(s.port, 'abcdef', { token: info.terminal.token })), 404);
  // la API REST también exige la cabecera anti-CSRF
  const r = await fetch(`http://127.0.0.1:${s.port}/api/terminals`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 403);
  await api('DELETE', `/api/terminals/${t.id}`);
});

test('modo de respaldo sin PTY ejecuta comandos', async () => {
  const { s, api, info } = await boot({ terminals: { forcePipe: true } });
  assert.equal(info.terminal.mode, 'pipe');
  const { data: t } = await api('POST', '/api/terminals', { cwd: 'root' });
  const ws = connect(s.port, t.id, { token: info.terminal.token });
  await new Promise((r) => ws.on('open', r));
  const got = waitFor(ws, /pipe-ok/);
  ws.send(JSON.stringify({ type: 'input', data: 'echo pipe-ok\r' }));
  await got;
  ws.close();
  await api('DELETE', `/api/terminals/${t.id}`);
});

test('cerrar una terminal sin PTY termina la shell', { skip: process.platform === 'win32' && 'en Windows se usa taskkill' }, async () => {
  const { s, api, info } = await boot({ terminals: { forcePipe: true } });
  const { data: t } = await api('POST', '/api/terminals', { cwd: 'root' });
  const ws = connect(s.port, t.id, { token: info.terminal.token });
  await new Promise((r) => ws.on('open', r));
  const got = waitFor(ws, /pid=\d+/);
  ws.send(JSON.stringify({ type: 'input', data: 'echo pid=$$\r' }));
  const pid = Number((await got).match(/pid=(\d+)/)[1]);
  await api('DELETE', `/api/terminals/${t.id}`);
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (let i = 0; i < 50 && alive(); i++) await new Promise((r) => setTimeout(r, 100));
  const left = alive();
  if (left) process.kill(pid, 'SIGKILL');
  assert.equal(left, false, 'la shell sigue viva tras cerrar la terminal');
});

test('lanzar un asistente: si falta se avisa y, si está, se genera su configuración', async () => {
  const { root, api } = await boot();
  const bin = fakeBin({ opencode: 'exit 1' });
  await detectAssistant('opencode', { refresh: true });
  const r = await api('POST', '/api/workspaces/root/assistants/opencode/launch', { mode: 'integrated' });
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'assistant-missing');
  assert.match(r.data.error, /no está instalado/);
  bin.add('opencode', 'echo 9.9.9');
  assert.equal((await detectAssistant('opencode', { refresh: true })).version, '9.9.9');
  const ok = await api('POST', '/api/workspaces/root/assistants/opencode/launch', { mode: 'integrated' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.match(ok.data.title, /OpenCode/);
  assert.ok(fs.existsSync(path.join(root, 'workspace', 'main', 'AGENTS.md')), 'no hay que ejecutar neco install antes');
  await api('DELETE', `/api/terminals/${ok.data.id}`);
});

test('el plugin de hooks de OpenCode usa el formato v2 con compatibilidad v1', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-oc-'));
  initProject(root, { name: 'oc', assistants: ['opencode'] });
  ops.addResource(root, 'root', 'hook', 'git-status-on-stop');
  install(root, 'root');
  const f = path.join(root, 'workspace', 'main', '.opencode', 'plugins', 'neco-hooks.js');
  const mod = await import(`file:///${f.replace(/\\/g, '/')}`);
  assert.equal(mod.default.id, 'neco-hooks');
  assert.equal(typeof mod.default.setup, 'function');
  assert.equal(typeof mod.default.server, 'function');
  const hooks = [];
  const cleanup = mod.default.setup({ tool: { hook: (n) => hooks.push(n) }, event: { subscribe: () => ({ async *[Symbol.asyncIterator]() {} }) } });
  assert.deepEqual(hooks, ['execute.before', 'execute.after']);
  assert.equal(typeof cleanup, 'function');
  cleanup();
  const v1 = await mod.default.server();
  assert.equal(typeof v1['tool.execute.before'], 'function');
});
