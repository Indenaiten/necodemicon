// Memoria Supermemory: configuración, MCP para los asistentes, API REST v5 y CLI contra un servidor falso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initProject, updateRaw, loadManifest } from '../src/manifest.js';
import { install } from '../src/install.js';
import { addMemory, findStore, getSystem, listSystems } from '../src/memory/index.js';
import { config, MCP_URL } from '../src/memory/supermemory.js';
import { doctor } from '../src/doctor.js';

const NECO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'neco.js');
const sm = getSystem('supermemory');

function project(name = 'Mi Proyecto') {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-sm-'));
  const root = path.join(base, name);
  fs.mkdirSync(root);
  initProject(root, { name: 'demo', assistants: ['claude', 'opencode', 'codex', 'gemini'] });
  return root;
}
const rt = (root, rel) => fs.readFileSync(path.join(root, 'runtimes', 'root', rel), 'utf8');

/** Sustituye fetch el tiempo de una prueba y guarda las peticiones. */
async function withFetch(handler, fn) {
  const calls = [];
  const old = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init, body: init?.body ? JSON.parse(init.body) : null }); return handler(String(url), init); };
  try { return await fn(calls); } finally { globalThis.fetch = old; }
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('supermemory está registrada y su namespace por defecto es neco:<proyecto>', () => {
  assert.ok(listSystems().some((s) => s.id === 'supermemory'));
  const root = project();
  const st = addMemory(root, 'root', { system: 'supermemory' });
  assert.equal(st.name, 'supermemory');
  const cfg = config(st);
  assert.equal(cfg.namespace, 'neco:mi-proyecto');
  assert.equal(cfg.mode, 'cloud');
  assert.equal(cfg.api, 'https://api.supermemory.ai');
  assert.ok(fs.existsSync(path.join(st.dir, 'SUPERMEMORY.md')));
  assert.equal(loadManifest(root, 'root').memory[0].options, undefined);
});

test('install: MCP remoto para los cuatro asistentes e instrucciones con el namespace', () => {
  const root = project();
  addMemory(root, 'root', { system: 'supermemory', options: { namespace: 'equipo:web' } });
  install(root, 'root', { skipRepos: true });
  const mcp = JSON.parse(rt(root, '.mcp.json')).mcpServers.supermemory;
  assert.deepEqual(mcp, { type: 'http', url: MCP_URL });
  assert.match(rt(root, 'opencode.json'), /"supermemory": \{\s*"type": "remote",\s*"url": "https:\/\/mcp\.supermemory\.ai\/mcp"/);
  assert.match(rt(root, '.codex/config.toml'), /\[mcp_servers\."supermemory"\][\s\S]*url = "https:\/\/mcp\.supermemory\.ai\/mcp"/);
  assert.match(rt(root, '.gemini/settings.json'), /"httpUrl": "https:\/\/mcp\.supermemory\.ai\/mcp"/);
  const agents = rt(root, 'AGENTS.md');
  assert.match(agents, /Memoria "supermemory" — Supermemory \(namespace `equipo:web`\)/);
  assert.match(agents, /search_memory/);
  assert.match(agents, /namespace: "equipo:web"/);
  assert.match(rt(root, '.claude/commands/supermemory-recall.md'), /search_memory/);
});

test('install: en modo local no hay MCP y un MCP del proyecto con el mismo nombre gana', () => {
  const root = project();
  addMemory(root, 'root', { system: 'supermemory', options: { mode: 'local' } });
  install(root, 'root', { skipRepos: true });
  assert.equal(fs.existsSync(path.join(root, 'runtimes', 'root', '.mcp.json')), false);
  assert.match(rt(root, 'AGENTS.md'), /neco memory search supermemory/);

  const root2 = project();
  addMemory(root2, 'root', { system: 'supermemory' });
  fs.mkdirSync(path.join(root2, '.necodemicon', 'resources', 'mcps'), { recursive: true });
  fs.writeFileSync(path.join(root2, '.necodemicon', 'resources', 'mcps', 'supermemory.yaml'), 'description: propio\ntransport: http\nurl: https://example.test/mcp\n');
  updateRaw(root2, 'root', (m) => { m.mcps = ['supermemory']; });
  install(root2, 'root', { skipRepos: true });
  assert.equal(JSON.parse(rt(root2, '.mcp.json')).mcpServers.supermemory.url, 'https://example.test/mcp');
});

test('addSource y search usan la API v5 con la clave y el namespace', async () => {
  const root = project();
  const st = addMemory(root, 'root', { system: 'supermemory', options: { namespace: 'neco:prueba' } });
  process.env.SUPERMEMORY_API_KEY = 'sm_test';
  try {
    await withFetch((url) => (url.endsWith('/document') ? json(200, { id: 'doc1', status: 'queued' })
      : json(200, { results: [{ id: 'm1', memory: 'Usamos  pnpm\nen todo', similarity: 0.87 }, { id: 'c1', chunk: 'trozo', similarity: 0.4 }], searchTime: 12 })), async (calls) => {
      assert.equal(await sm.addSource(st, { text: 'Usamos pnpm', title: 'convenciones' }), 'supermemory:neco:prueba/doc1 (queued)');
      const hits = await sm.search(st, 'gestor de paquetes');
      assert.deepEqual(hits.map((h) => [h.id, h.text, h.score]), [['m1', 'Usamos pnpm en todo', 0.87], ['c1', 'trozo', 0.4]]);
      assert.equal(calls[0].url, 'https://api.supermemory.ai/ns/neco%3Aprueba/document');
      assert.equal(calls[0].init.headers.authorization, 'Bearer sm_test');
      assert.equal(calls[0].body.content, 'convenciones\n\nUsamos pnpm');
      assert.deepEqual(calls[0].body.metadata, { source: 'necodemicon', memory: 'supermemory', title: 'convenciones' });
      assert.equal(calls[1].url, 'https://api.supermemory.ai/ns/neco%3Aprueba/search');
      assert.deepEqual(calls[1].body, { query: 'gestor de paquetes', limit: 10 });
      assert.deepEqual(await sm.search(st, '  '), []);
      assert.equal(calls.length, 2);
    });
    await withFetch(() => json(401, { error: 'Invalid API key' }), async () => {
      await assert.rejects(sm.search(st, 'x'), /401.*Invalid API key.*SUPERMEMORY_API_KEY/);
    });
    await withFetch(() => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); }, async () => {
      await assert.rejects(sm.search(st, 'x'), /No se pudo conectar.*ECONNREFUSED/);
    });
  } finally { delete process.env.SUPERMEMORY_API_KEY; }
  await assert.rejects(sm.search(st, 'x'), /Falta la clave de Supermemory: define SUPERMEMORY_API_KEY/);
});

test('lint y doctor: namespace inválido es error; sin clave, aviso', async () => {
  const root = project();
  addMemory(root, 'root', { system: 'supermemory', options: { namespace: 'con espacios/raro' } });
  assert.equal(sm.lint(findStore(root, loadManifest(root, 'root'), 'supermemory'))[0].level, 'error');
  assert.ok(JSON.stringify(await doctor(root, 'root')).includes('supermemory'));
  const root2 = project();
  addMemory(root2, 'root', { system: 'supermemory', options: { mode: 'local' } });
  assert.equal(sm.lint(findStore(root2, loadManifest(root2, 'root'), 'supermemory')).find((i) => i.page === 'SUPERMEMORY_API_KEY').level, 'warn');
});

test('CLI: memory add/status/note/search contra un servidor local falso', async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body || '{}') });
      res.setHeader('content-type', 'application/json');
      if (req.url.endsWith('/document')) res.end(JSON.stringify({ id: 'abc', status: 'queued' }));
      else res.end(JSON.stringify({ results: [{ id: 'x', memory: 'El despliegue es con Docker', similarity: 0.91 }] }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const root = project();
  const env = { ...process.env, NO_COLOR: '1', SUPERMEMORY_API_KEY: 'sm_local' };
  const neco = (...args) => new Promise((resolve) => {
    const p = spawn(process.execPath, [NECO, ...args], { cwd: root, env });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ code, out, err }));
  });
  try {
    let r = await neco('memory', 'add', 'supermemory', '--local', '--url', url, '--namespace', 'neco:cli', '--no-mcp');
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(loadManifest(root, 'root').memory[0].options, { namespace: 'neco:cli', mode: 'local', url, mcp: false });
    r = await neco('memory', 'status', 'supermemory');
    assert.match(r.out, new RegExp(`servidor ${url} · namespace neco:cli · MCP no · clave API sí`));
    r = await neco('memory', 'note', 'supermemory', 'Desplegamos con Docker', '--title', 'infra');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /supermemory:neco:cli\/abc/);
    r = await neco('memory', 'search', 'supermemory', 'despliegue', '--json');
    assert.equal(r.code, 0, r.err);
    assert.equal(JSON.parse(r.out)[0].text, 'El despliegue es con Docker');
    assert.deepEqual(seen.map((s) => s.url), ['/ns/neco%3Acli/document', '/ns/neco%3Acli/search']);
    assert.ok(seen.every((s) => s.auth === 'Bearer sm_local'));
  } finally { server.close(); }
});
