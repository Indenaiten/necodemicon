// Acceso remoto al MCP: descubrimiento OAuth, alta del cliente, PKCE, aprobación en el dashboard, tokens con
// caducidad y rotación, tokens personales, revocación y la defensa contra DNS rebinding.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const { initProject } = await import('../src/manifest.js');
const R = await import('../src/mcp-remote.js');
const log = await import('../src/mcp-log.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-remote-'));
initProject(root, { name: 'Mi Tienda', assistants: ['opencode'] });
fs.writeFileSync(path.join(root, 'README.md'), '# Tienda\n');

const server = R.createGateway();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
R.configure({ enabled: true, port });
after(() => server.close());

/** Petición a la puerta. → { status, headers, body (JSON si lo es) } */
function req(method, url, { body, headers = {}, form } = {}) {
  return new Promise((resolve, reject) => {
    const data = form ? new URLSearchParams(form).toString() : body === undefined ? null : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: url, headers: { ...(data ? { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json' } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => { let parsed = text; try { parsed = JSON.parse(text); } catch { /* html o vacío */ } resolve({ status: res.statusCode, headers: res.headers, body: parsed }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const pkce = () => { const verifier = crypto.randomBytes(32).toString('base64url'); return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') }; };

let slug, mcpUrl, client;
test('compartir un proyecto le da una URL y publica cómo autenticarse', async () => {
  slug = R.shareProject(root, { mode: 'write' });
  assert.equal(slug, 'mi-tienda');
  mcpUrl = `http://127.0.0.1:${port}/p/${slug}/mcp`;
  const noToken = await req('POST', `/p/${slug}/mcp`, { body: { jsonrpc: '2.0', id: 1, method: 'ping' } });
  assert.equal(noToken.status, 401);
  assert.match(noToken.headers['www-authenticate'], new RegExp(`resource_metadata="http://127.0.0.1:${port}/.well-known/oauth-protected-resource/p/${slug}/mcp"`));
  const prm = (await req('GET', `/.well-known/oauth-protected-resource/p/${slug}/mcp`)).body;
  assert.equal(prm.resource, mcpUrl);
  const as = (await req('GET', '/.well-known/oauth-authorization-server')).body;
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  assert.equal(as.issuer, `http://127.0.0.1:${port}`);
  assert.equal((await req('GET', '/.well-known/oauth-protected-resource/p/otro/mcp')).status, 404);
});

test('alta del cliente, aprobación en el dashboard y tokens con PKCE', async () => {
  const reg = await req('POST', '/oauth/register', { body: { client_name: 'ChatGPT', redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'] } });
  assert.equal(reg.status, 201);
  client = reg.body.client_id;
  assert.equal((await req('POST', '/oauth/register', { body: { redirect_uris: ['http://evil.example/cb'] } })).status, 400, 'solo https o localhost');

  const { verifier, challenge } = pkce();
  const q = new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect', state: 'xyz', code_challenge: challenge, code_challenge_method: 'S256', scope: 'mcp:read', resource: mcpUrl });
  const pageRes = await req('GET', `/oauth/authorize?${q}`);
  assert.equal(pageRes.status, 200);
  assert.equal(pageRes.headers['x-frame-options'], 'DENY');
  const info = R.remoteInfo(root);
  assert.equal(info.pending.length, 1);
  const [pending] = info.pending;
  assert.match(pageRes.body, new RegExp(pending.code), 'la página enseña el mismo código que el dashboard');
  assert.equal(pending.client, 'ChatGPT');
  assert.equal(pending.redirectHost, 'chatgpt.com');

  const id = R.readState().pending[0].id;
  assert.equal((await req('GET', `/oauth/authorize/status?id=${id}`)).body.status, 'pending');
  R.approve(pending.id, { mode: 'read' });
  const st = (await req('GET', `/oauth/authorize/status?id=${id}`)).body;
  const back = new URL(st.redirect);
  assert.equal(back.searchParams.get('state'), 'xyz');
  assert.equal(back.searchParams.get('iss'), `http://127.0.0.1:${port}`);
  assert.equal((await req('GET', `/oauth/authorize/status?id=${id}`)).body.redirect, undefined, 'el código se entrega una sola vez');

  const code = back.searchParams.get('code');
  const bad = await req('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, client_id: client, redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect', code_verifier: 'otro-verificador-que-no-es-el-bueno-xxxxxxxxxxxx' } });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'invalid_grant');
  // El código ya se gastó con el intento fallido: hay que empezar de nuevo.
  assert.equal((await req('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, client_id: client, code_verifier: verifier } })).body.error, 'invalid_grant');
});

async function connect(mode = 'read') {
  const { verifier, challenge } = pkce();
  await req('GET', `/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect', code_challenge: challenge, code_challenge_method: 'S256', resource: mcpUrl })}`);
  const p = R.readState().pending.at(-1);
  R.approve(p.id, { mode });
  const code = new URL((await req('GET', `/oauth/authorize/status?id=${p.id}`)).body.redirect).searchParams.get('code');
  const t = await req('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, client_id: client, redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect', code_verifier: verifier, resource: mcpUrl } });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  return t.body;
}
const rpc = (tok, method, params = {}, headers = {}) => req('POST', `/p/${slug}/mcp`, { body: { jsonrpc: '2.0', id: 1, method, params }, headers: { authorization: `Bearer ${tok}`, ...headers } });

test('con el token se usa el MCP en el modo aprobado y queda registrado como remoto', async () => {
  const t = await connect('read');
  assert.equal(t.token_type, 'Bearer');
  assert.equal(t.scope, 'mcp:read');
  const init = await rpc(t.access_token, 'initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'openai-mcp' } });
  assert.equal(init.status, 200);
  const sid = init.headers['mcp-session-id'];
  assert.ok(sid);
  const tools = (await rpc(t.access_token, 'tools/list', {}, { 'mcp-session-id': sid })).body.result.tools.map((x) => x.name);
  assert.ok(tools.includes('read_file') && !tools.includes('write_file'), 'aprobada en solo lectura');
  const r = await rpc(t.access_token, 'tools/call', { name: 'read_file', arguments: { path: 'README.md' } }, { 'mcp-session-id': sid });
  assert.match(r.body.result.content[0].text, /Tienda/);
  const [e] = log.query(root).items;
  assert.equal(e.via, 'remote');
  assert.equal(e.client.name, 'ChatGPT');
  assert.equal(e.client.connection, 'ChatGPT');
  assert.equal((await req('POST', `/p/${slug}/mcp`, { body: { jsonrpc: '2.0', method: 'notifications/initialized' }, headers: { authorization: `Bearer ${t.access_token}` } })).status, 202);
  assert.equal((await rpc('neco_at_inventado', 'ping')).status, 401);
});

test('el refresco rota el token y reutilizar uno viejo corta la conexión', async () => {
  const t = await connect('write');
  const r1 = await req('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: client } });
  assert.equal(r1.status, 200);
  assert.notEqual(r1.body.refresh_token, t.refresh_token);
  assert.equal((await rpc(r1.body.access_token, 'ping')).status, 200);
  const reuse = await req('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: client } });
  assert.equal(reuse.body.error, 'invalid_grant');
  assert.equal((await rpc(r1.body.access_token, 'ping')).status, 401, 'la conexión entera queda revocada');
});

test('modo máximo del proyecto, tokens personales, revocar y dejar de compartir', async () => {
  const t = await connect('write');
  const list = async (tok) => (await rpc(tok, 'tools/list')).body.result.tools.map((x) => x.name);
  assert.ok((await list(t.access_token)).includes('write_file'));
  R.shareProject(root, { mode: 'read' });
  assert.ok(!(await list(t.access_token)).includes('write_file'), 'si el proyecto pasa a solo lectura, la conexión también');
  R.shareProject(root, { mode: 'write' });

  const pat = R.createToken(root, { name: 'Gemini CLI', mode: 'read' });
  assert.match(pat.token, /^neco_pat_/);
  assert.equal((await rpc(pat.token, 'ping')).status, 200);
  assert.ok(!JSON.stringify(R.readState()).includes(pat.token), 'solo se guarda la huella');
  R.revokeToken(pat.id);
  assert.equal((await rpc(pat.token, 'ping')).status, 401);

  const grant = R.remoteInfo(root).grants.at(-1);
  R.revokeGrant(grant.id);
  assert.equal((await rpc(t.access_token, 'ping')).status, 401);

  R.unshareProject(root);
  assert.equal((await rpc(t.access_token, 'ping')).status, 404);
  assert.equal(R.remoteInfo(root).shared, null);
});

test('solo contesta a sus direcciones y se apaga con el interruptor', async () => {
  const evil = await new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port, path: '/.well-known/oauth-authorization-server', headers: { host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); });
  });
  assert.equal(evil, 421);
  R.configure({ enabled: false });
  assert.equal((await req('GET', '/.well-known/oauth-authorization-server')).status, 503);
  R.configure({ enabled: true });
  assert.throws(() => R.configure({ publicUrl: 'http://ejemplo.com' }), /https/);
  assert.throws(() => R.configure({ publicUrl: 'https://ejemplo.com/mcp' }), /sin ruta/);
  assert.equal(R.configure({ publicUrl: 'https://x.trycloudflare.com/' }).publicUrl, 'https://x.trycloudflare.com');
  R.configure({ publicUrl: '' });
});

test('una dirección mal escrita no cierra la puerta', async () => {
  assert.equal((await req('GET', '//')).status, 400);
  assert.notEqual((await req('GET', '/%zz')).status, 200);
  assert.notEqual((await req('GET', '/mcp/%zz')).status, 200);
  assert.equal((await req('GET', '/.well-known/oauth-authorization-server')).status, 200, 'sigue contestando');
});
