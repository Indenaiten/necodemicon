import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'neco-docs-')));
process.env.NECO_HOME = path.join(base, 'home');
const { initProject } = await import('../src/manifest.js');
const { DocsServers, buildDocs, describeSet, docSetDir, docSets } = await import('../src/docs.js');
after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

const root = path.join(base, 'tienda');
const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); };
fs.mkdirSync(root);
initProject(root, { name: 'tienda', assistants: ['opencode'] });

// Un VitePress de mentira: `dev` sirve en su puerto y `build` deja la web en su carpeta.
put('website/package.json', '{"name":"web"}');
put('website/index.md', '---\ntitle: Inicio\n---\n\n![insignia](x.svg)\n\n# Inicio\n\nCómo se usa **la tienda**, [paso a paso](a.md).\n');
put('website/.vitepress/config.js', 'export default {};');
put('website/node_modules/vitepress/package.json', '{"name":"vitepress","bin":{"vitepress":"bin.js"}}');
put('website/node_modules/vitepress/bin.js', `const [cmd, ...a] = process.argv.slice(2), http = require('node:http'), fs = require('node:fs');
if (cmd === 'build') { fs.mkdirSync('.vitepress/dist', { recursive: true }); fs.writeFileSync('.vitepress/dist/index.html', 'hola'); console.log('hecho'); }
else { const port = a[a.indexOf('--port') + 1]; http.createServer((q, r) => r.end('hola')).listen(port, '127.0.0.1', () => console.log('listo en http://localhost:' + port + '/guia/')); }
`);
put('libs/ui/README.md', '# UI\n');
put('libs/ui/.storybook/main.ts', 'export default {};');
put('libs/ui/mkdocs.yml', 'site_name: UI\n');

test('las webs de documentación se reconocen por su configuración', () => {
  const sets = docSets(root), by = (id) => sets.find((s) => s.id === id);
  assert.equal(by('website').site.tool, 'vitepress');
  assert.equal(by('website').site.installed, true);
  assert.deepEqual(by('website').pages, ['index.md']);
  // Dos en la misma carpeta: la segunda va aparte, sin páginas.
  assert.equal(by('libs/ui').site.tool, 'mkdocs');
  const story = by('libs/ui#storybook');
  assert.equal(story.name, 'ui · Storybook');
  assert.deepEqual(story.pages, []);
  assert.equal(story.site.installed, false);
  assert.throws(() => docSetDir(root, 'libs/ui#storybook'), /no tiene páginas/);
  assert.equal(by('').site, null, 'la del proyecto aún no tiene web');
});

test('una web se arranca, dice dónde está y se para; y se genera', async () => {
  const webs = new DocsServers(root);
  assert.throws(() => webs.start(''), /neco docs init/);
  assert.throws(() => webs.start('no-existe'), /No hay documentación/);
  assert.equal(webs.start('website').state, 'starting');
  const end = Date.now() + 20000;
  while (webs.info('website').state === 'starting' && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
  const { state, url, log } = webs.info('website');
  assert.equal(state, 'running', log.join('\n'));
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/guia\/$/, 'con la dirección que dice la herramienta');
  assert.equal(await (await fetch(url)).text(), 'hola');
  webs.stop('website');
  assert.equal(webs.info('website').state, 'stopped');
  await assert.rejects(async () => { for (let i = 0; i < 50; i++) { await fetch(url); await new Promise((r) => setTimeout(r, 100)); } }, 'el proceso ya no está');
  const out = [];
  assert.equal(await buildDocs(root, (l) => out.push(l), 'website'), 'website/.vitepress/dist');
  assert.ok(out.includes('hecho'));
});

test('de cada documentación se sabe de qué va', () => {
  const d = describeSet(path.join(root, 'website'), ['index.md']);
  assert.equal(d.titles['index.md'], 'Inicio');
  assert.equal(d.about, 'Cómo se usa la tienda, paso a paso.');
  assert.ok(Date.parse(d.modified) > 0 && d.dates['index.md'] > 0);
});
