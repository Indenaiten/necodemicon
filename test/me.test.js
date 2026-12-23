// Lo de la persona: perfil, memoria personal (la que la IA tiene sobre ella) y la caja de contraseñas cifrada.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-me-'));
process.env.NECO_HOME = HOME;
const me = await import('../src/me.js');
const vault = await import('../src/vault.js');
const { createSession } = await import('../src/neco-mcp.js');
const { initProject } = await import('../src/manifest.js');
const BIN = path.join(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..', 'bin');
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

test('memoria personal: se apunta, no se repite, se edita, se olvida y se le cuenta a la IA', () => {
  assert.equal(me.hasMemory(), false);
  me.saveMe({ name: 'Ana', style: 'Directa y sin rodeos', github: '@ana' });
  const a = me.remember({ text: 'Prefiere las respuestas cortas', kind: 'trato' });
  assert.equal(me.remember({ text: 'prefiere las respuestas cortas.' }).known, true);
  me.remember({ text: 'Le gusta el café', kind: 'inventado' });
  me.editMemory(a.id, { pinned: true });
  const m = me.personalMemory();
  assert.deepEqual(m.items.map((x) => [x.kind, !!x.pinned]), [['trato', true], ['otro', false]]);
  const text = me.forAssistant();
  assert.match(text, /Se llama Ana[\s\S]*Directa y sin rodeos[\s\S]*Prefiere las respuestas cortas[\s\S]*Le gusta el café/);
  me.forget(m.items[1].id);
  assert.equal(me.personalMemory().items.length, 1);
  me.memorySettings({ share: false });
  assert.equal(me.forAssistant(), '');
  me.memorySettings({ share: true });
  assert.throws(() => me.saveMe({ github: 'no vale' }), /GitHub/);
});

test('la IA la lee por el MCP solo desde este ordenador, y no queda en el registro del proyecto', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-me-p-'));
  initProject(root, { name: 'Tienda', assistants: ['claude'] });
  const call = async (via, name, args = {}) => { const s = createSession({ root, via, planner: false }); const r = await s.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }); s.close(); return r.result; };
  assert.match((await call('stdio', 'user_memory')).content[0].text, /Ana/);
  assert.equal((await call('remote', 'user_memory')).isError, true);
  await call('stdio', 'user_remember', { text: 'Usa pnpm siempre', kind: 'trabajo' });
  assert.ok(me.personalMemory().items.some((x) => x.text === 'Usa pnpm siempre' && x.project === 'Tienda'));
  me.memorySettings({ learn: false });
  assert.equal((await call('stdio', 'user_remember', { text: 'Otra cosa' })).isError, true);
  me.memorySettings({ learn: true });
  const logs = path.join(root, '.necodemicon', 'logs', 'mcp');
  const written = fs.readdirSync(logs).map((f) => fs.readFileSync(path.join(logs, f), 'utf8')).join('');
  assert.ok(written.includes('user_memory') && !written.includes('pnpm') && !written.includes('Ana'));
  // Claude Code la recibe al empezar la sesión, por la salida del hook.
  const hook = (event) => spawnSync(process.execPath, [path.join(BIN, 'neco-hook.js'), 'claude', event], { cwd: root, input: '{}', encoding: 'utf8', env: { ...process.env, NECO_HOME: HOME } }).stdout;
  assert.match(hook('session-start'), /Usa pnpm siempre/);
  assert.equal(hook('pre-tool'), '');
  fs.rmSync(root, { recursive: true, force: true });
});

test('contraseñas: cifradas, con clave maestra, testigo por pestaña y cambio de clave', async () => {
  await assert.rejects(vault.createVault('corta'), /10 caracteres/);
  const { token } = await vault.createVault('una frase bien larga');
  const { id } = vault.saveItem(token, { name: 'Correo', url: 'https://correo.es', user: 'ana.vega', password: 'S3creta-larga!', notes: 'nota privada', tags: ['personal', 'personal'], totp: 'JBSWY3DPEHPK3PXP' });
  vault.saveItem(token, { name: 'Foro', password: 'S3creta-larga!' });
  // Con un punto: tres letras seguidas pueden salir por azar en lo cifrado.
  const raw = fs.readFileSync(path.join(HOME, 'me', 'vault.json'), 'utf8');
  for (const s of ['S3creta', 'Correo', 'ana.vega', 'nota privada', 'correo.es']) assert.ok(!raw.includes(s), s);
  const [it] = vault.listItems(token);
  assert.ok(!('password' in it) && it.hasPassword && it.hasTotp && it.reused && !it.weak);
  assert.deepEqual(it.tags, ['personal']);
  vault.saveItem(token, { id, password: 'Otra-distinta-9' });
  const full = vault.readItem(token, id);
  assert.equal(full.password, 'Otra-distinta-9');
  assert.equal(full.history[0].password, 'S3creta-larga!');
  assert.equal(full.user, 'ana.vega');
  assert.throws(() => vault.listItems('otro'), /bloqueadas/);
  await vault.changeMaster(token, 'una frase bien larga', 'otra frase bien larga');
  assert.throws(() => { vault.lockVault(); vault.listItems(token); }, /bloqueadas/);
  await assert.rejects(vault.openVault('una frase bien larga'), /no es correcta/);
  const b = await vault.openVault('otra frase bien larga');
  assert.equal(vault.listItems(b.token).length, 2);
  assert.throws(() => vault.listItems(token), /bloqueadas/);
  // Copia y recuperación en otro ordenador.
  const copy = vault.backup(b.token);
  assert.deepEqual(vault.removeItems(b.token, id), { removed: 1 });
  await assert.rejects(vault.restore(b.token, copy.data, 'mala mala mala'), /no abre/);
  const c = await vault.restore(b.token, copy.data, 'otra frase bien larga');
  assert.equal(vault.listItems(c.token).length, 2);
  // Un cambio en el fichero se nota.
  vault.lockVault();
  const f = path.join(HOME, 'me', 'vault.json'), v = JSON.parse(fs.readFileSync(f, 'utf8')), d = Buffer.from(v.items.data, 'base64');
  d[0] ^= 1; v.items.data = d.toString('base64'); fs.writeFileSync(f, JSON.stringify(v));
  await assert.rejects(vault.openVault('otra frase bien larga'), /dañado/);
});

test('contraseñas: código en dos pasos e importar el CSV de un navegador', async () => {
  // Vectores del RFC 6238 (SHA-1, 8 cifras).
  const rfc = 'otpauth://totp/x?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&digits=8';
  assert.equal(vault.totpCode(rfc, 59000).code, '94287082');
  assert.equal(vault.totpCode(rfc, 1111111109000).code, '07081804');
  assert.throws(() => vault.totpCode('no vale 1'), /no es válida/);
  fs.rmSync(path.join(HOME, 'me', 'vault.json'));
  const { token } = await vault.createVault('una frase bien larga');
  const csv = '﻿name,url,username,password,note\r\nTienda,https://tienda.es/login,ana,"con,coma ""y"" comillas","dos\nlíneas"\r\n,https://www.blog.es/x,ana,abc,\r\n';
  assert.deepEqual(vault.importCsv(token, csv), { added: 2, skipped: 0 });
  assert.deepEqual(vault.importCsv(token, csv), { added: 0, skipped: 2 });
  const [a, b] = vault.listItems(token);
  assert.equal(vault.readItem(token, a.id).password, 'con,coma "y" comillas');
  assert.equal(b.name, 'blog.es');
  assert.equal(b.weak, true);
  assert.throws(() => vault.importCsv(token, 'a,b\n1,2'), /columna de contraseñas/);
  vault.lockVault();
});
