// VS Code en el navegador: el dashboard le da los textos traducidos (los del CDN de Microsoft no siempre casan con la
// versión) y le pasa todo lo demás. Con un `code serve-web` de mentira: no se descarga nada.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const { localizeWorkbench, webTranslations } = await import('../src/vscode.js');
const projects = await import('../src/projects.js');
const { startServer } = await import('../src/server.js');

const win = process.platform === 'win32';
const COMMIT = 'a'.repeat(40), OTHER = 'b'.repeat(40);
const home = (...p) => path.join(process.env.NECO_HOME, 'vscode', ...p);
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };

// Una versión de VS Code con tres textos y el paquete de español instalado, que traduce dos.
write(home('cli-data', 'serve-web', COMMIT, 'out', 'nls.keys.json'), [['vs/a', ['x', 'y']], ['vs/b', ['z']]]);
write(home('cli-data', 'serve-web', COMMIT, 'out', 'nls.messages.json'), ['X', 'Y', 'Z']);
write(home('cli-data', 'serve-web', OTHER, 'out', 'nls.keys.json'), [['vs/a', ['x', 'y']]]);
write(home('cli-data', 'serve-web', OTHER, 'out', 'nls.messages.json'), ['X']);
const pack = home('server-data', 'extensions', 'ms-ceintl.vscode-language-pack-es-1.0.0', 'translations', 'main.i18n.json');
write(pack, { version: '1.0.0', contents: { 'vs/a': { y: 'Ye' }, 'vs/b': { z: 'Zeta' } } });
write(home('server-data', 'data', 'languagepacks.json'), { es: { hash: 'h1', translations: { vscode: pack } } });

// `code serve-web` de mentira: una página que pide los textos al CDN, como la de verdad.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-code-'));
const fake = path.join(tmp, 'fake-code.mjs');
fs.writeFileSync(fake, `import http from 'node:http';
const arg = (n) => process.argv[process.argv.indexOf(n) + 1];
const base = arg('--server-base-path') || '';
http.createServer((req, res) => {
  if (!req.url.startsWith(base)) { res.writeHead(404); res.end(); return; }
  if (req.url.includes('/static/')) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end('// estático'); return; }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end('<!DOCTYPE html><script type="module" src="' + base + '/static/out/nls.messages.js"></script>'
    + '<script type="module" src="https://www.vscode-unpkg.net/nls/${COMMIT}/1.0.0/es-es/nls.messages.js"></script>'
    + '<p>' + (req.headers['accept-encoding'] || 'sin comprimir') + '</p>');
}).listen(Number(arg('--port')), '127.0.0.1');
`);
const cli = path.join(tmp, win ? 'code.cmd' : 'code');
fs.writeFileSync(cli, win ? `@echo off\r\nnode "${fake}" %*\r\n` : `#!/bin/sh\nexec node "${fake}" "$@"\n`, { mode: 0o755 });
process.env.NECO_CODE_CLI = cli;

const servers = [];
after(() => { for (const s of servers) { s.server.terminals.killAll(); s.server.close(); } });

test('los textos de VS Code web se generan con las claves de la versión que corre y el paquete instalado', () => {
  const es = webTranslations(COMMIT, 'es-ES');
  assert.match(es, /globalThis\._VSCODE_NLS_MESSAGES=\["X","Ye","Zeta"\];/, 'lo que el paquete no traduce, en inglés');
  assert.match(es, /globalThis\._VSCODE_NLS_LANGUAGE="es";/);
  assert.equal(webTranslations(COMMIT, 'fr'), '', 'sin paquete de ese idioma se queda en inglés');
  assert.equal(webTranslations(OTHER, 'es'), '', 'si las claves no cuadran con los textos, mejor en inglés que cambiados de sitio');
  assert.equal(webTranslations('../../etc', 'es'), '');
  const page = '<script type="module" src="https://www.vscode-unpkg.net/nls/' + COMMIT + '/1.151.1/es-es/nls.messages.js"></script>';
  assert.equal(localizeWorkbench(page, '/p/x/code'), `<script type="module" src="/p/x/code/__neco/nls/${COMMIT}/es-es.js"></script>`);
  // Detrás de un proxy, la página usa la dirección del navegador y no la de dentro.
  const own = localizeWorkbench('<head><script nonce="a-b_c">x</script></head>', '/p/x/code');
  assert.match(own, /<script nonce="a-b_c">\{const m=.*location\.host.*<\/script><\/head>$/);
});

test('el dashboard sirve VS Code con sus textos traducidos', async () => {
  const p = await projects.createProject({ dir: path.join(tmp, 'proyecto'), assistants: ['opencode'], planner: false });
  const s = await startServer({ port: 0, open: false, quiet: true });
  servers.push(s);
  const url = `http://127.0.0.1:${s.port}`;
  const post = (p2) => fetch(url + p2, { method: 'POST', headers: { 'x-neco': '1' } }).then((r) => r.json());
  const { id } = await fetch(`${url}/api/hub/open`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: JSON.stringify({ path: p.root }) }).then((r) => r.json());
  try {
    const info = await post(`/p/${id}/api/code/start`);
    assert.equal(info.state, 'running', JSON.stringify(info));
    const page = await fetch(url + info.url, { headers: { accept: 'text/html', 'accept-encoding': 'gzip' } }).then((r) => r.text());
    assert.ok(!page.includes('vscode-unpkg'), page);
    assert.ok(page.includes(`/p/${id}/code/__neco/nls/${COMMIT}/es-es.js`), page);
    assert.ok(page.includes(`/p/${id}/code/static/out/nls.messages.js`), 'lo demás no se toca');
    assert.ok(page.includes('<p>sin comprimir</p>'), 'la página se pide sin comprimir para poder cambiarla');
    const nls = await fetch(`${url}/p/${id}/code/__neco/nls/${COMMIT}/es-es.js`);
    assert.match(nls.headers.get('content-type'), /javascript/);
    assert.match(await nls.text(), /\["X","Ye","Zeta"\]/);
    assert.equal(await fetch(`${url}/p/${id}/code/static/out/x.js`).then((r) => r.text()), '// estático');
  } finally {
    await post(`/p/${id}/api/code/stop`);
  }
});
