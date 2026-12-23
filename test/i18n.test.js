// Los idiomas: el código se escribe en español y se traduce al servirlo (src/i18n.js con i18n/<idioma>.json).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, dictionary, lookup, rewrite, shown } from '../src/i18n.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), base = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-i18n-'));
process.env.NECO_HOME = path.join(base, 'home'); delete process.env.NECO_LANG;
const { createProject, projectId } = await import('../src/projects.js');
const { startServer } = await import('../src/server.js');
const { saveSettings, settings } = await import('../src/home.js');
const { flushPlanner, initPlanner, isBuilt } = await import('../src/planner.js');
const root = path.join(base, 'web'); let server;
after(async () => { server?.server.terminals.killAll(); server?.server.close(); server?.server.closeAllConnections?.(); await flushPlanner(root).catch(() => {}); fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

const files = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map((f) => `${dir}/${String(f).replaceAll('\\', '/')}`).filter((f) => f.endsWith('.js'));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
/** Los huecos que le faltan o le sobran a una traducción. Un plural pegado a la palabra («estaba{1}») se puede quitar. */
const holes = (es, to) => {
  const a = new Set(es.match(/\{\d+\}/g)), b = new Set(to.match(/\{\d+\}/g)), glued = new Set(es.match(/(?<=[a-záéíóúñ])\{\d+\}/g));
  return [...[...a].filter((x) => !b.has(x) && !glued.has(x)), ...[...b].filter((x) => !a.has(x))];
};

test('rewrite cambia los textos del código y deja lo demás', () => {
  const texts = { Guardar: 'Save', 'Hay {0} de {1}': '{1} has {0}', 'el proyecto': "the project's", Cerrar: 'Close', '=nueva': 'new', y: 'and' };
  const say = (src) => rewrite(src, lookup({ texts }, 'web/js/x.js'));
  assert.equal(say("a('Guardar', x.Guardar, /Guardar/, 'guardar')"), "a('Save', x.Guardar, /Guardar/, 'guardar')");
  assert.equal(say('`Hay ${f(`Guardar`)} de ${n}`'), '`${n} has ${f(`Save`)}`', 'los huecos se pueden mover de sitio');
  assert.equal(say("'el proyecto'"), "'the project\\'s'", 'las comillas se escapan');
  assert.equal(say('html`<b title="Cerrar" class="Cerrar${c}">Guardar <i>${x}</i> y Cerrar</b>`'), 'html`<b title="Close" class="Cerrar${c}">Save <i>${x}</i> y Cerrar</b>`');
  assert.equal(say("['nueva', 'y', a.join(' y ')] // Guardar"), "['new', 'y', a.join(' and ')] // Guardar", 'una palabra suelta solo cambia si se pide');
  assert.equal(rewrite(read('src/cli.js'), () => undefined), read('src/cli.js'), 'sin traducciones, el fichero sale igual');
});

for (const lang of Object.keys(LANGS).filter((l) => dictionary(l))) {
  const { texts } = dictionary(lang), sections = Object.entries(texts).filter(([, v]) => typeof v === 'object');

  test(`${lang}: el diccionario cuadra con el código`, () => {
    const bad = [['general', texts], ...sections].flatMap(([name, list]) => Object.entries(list).filter(([k, v]) => typeof v === 'string' && holes(k, v).length).map(([k]) => `${name}: ${k}`));
    assert.deepEqual(bad, [], 'los huecos {0}, {1}… de cada traducción son los del texto');
    const lost = sections.map(([k]) => k.slice(1)).filter((k) => k.includes('.') && !k.startsWith('planner/dist') && !fs.existsSync(path.join(ROOT, k)));
    assert.deepEqual(lost, [], 'cada sección es de un fichero que existe');
  });

  test(`${lang}: no queda nada en español en el dashboard`, () => {
    const ES = /[áéíóúñ¿¡]|(?:^|[\s(«])(?:el|la|los|las|un|una|del|con|sin|para|por|en|que|no hay|más|este|esta|o|y|al|ni)(?=[\s,.:)»]|$)/i, left = [];
    for (const f of files('web/js')) {
      const find = lookup({ texts }, f);
      rewrite(read(f), (t) => { if ((/\s/.test(t.key) || t.as === 'text' || /^[A-ZÁÉÍÓÚ¿¡]/.test(t.key)) && find(t) === undefined && ES.test(t.key.replace(/\{\d+\}/g, ' ')) && !/[\\<]|^[A-Z]+$/.test(t.key)) left.push(`${f}: ${t.key}`); });
    }
    assert.deepEqual(left, [], 'añade su traducción a i18n/');
  });

  test(`${lang}: los nombres internos no se traducen`, () => {
    const bad = [];
    for (const f of files('web/js')) { const find = lookup({ texts }, f); for (const [all, key] of read(f).matchAll(/(?:\bid: |\buseState\()'([a-záéíóúñ]+)'/g)) if (![undefined, key].includes(find({ key, as: 'str' }))) bad.push(`${f}: ${all}`); }
    assert.deepEqual(bad, [], 'su traducción va en la sección del fichero que la enseña, no en lo general');
  });

  test(`${lang}: todo el código traducido sigue siendo JavaScript`, () => {
    const list = [...files('web/js'), ...files('src'), 'bin/neco.js', ...(isBuilt() ? [...files('planner/dist')] : [])];
    const check = `import fs from 'node:fs'; import vm from 'node:vm'; import { dictionary, lookup, rewrite } from ${JSON.stringify(new URL('../src/i18n.js', import.meta.url).href)};
      for (const f of JSON.parse(fs.readFileSync(0, 'utf8'))) try { new vm.SourceTextModule(rewrite(fs.readFileSync(f, 'utf8'), lookup(dictionary('${lang}'), f)).replace(/^#!.*/, '')); } catch (e) { console.log(f, e.message); }`;
    const r = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', check], { cwd: ROOT, input: JSON.stringify(list), encoding: 'utf8' });
    assert.equal(r.stdout + r.stderr, '');
  });
}

test('los diccionarios se publican con el programa', () => assert.match(read('.github/workflows/release.yml'), /cp -a [^\n]*\bi18n\b/));

test('la consola habla el idioma elegido, y lo que genera no cambia', () => {
  const run = (lang, ...args) => spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, NECO_LANG: lang, NODE_TEST_CONTEXT: undefined } });
  assert.match(run('es_ES', 'bin/neco.js', 'help').stdout, /Uso|proyecto/);
  const help = run('en_GB', 'bin/neco.js', 'help').stdout;
  assert.match(help, /project/); assert.doesNotMatch(help, / proyecto | para /);
  const speak = `data:text/javascript,import { speak } from ${JSON.stringify(new URL('../src/i18n.js', import.meta.url).href)}; speak('en_GB');`;
  const r = run('en_GB', '--import', speak, '--test', 'test/generators.test.js');
  assert.equal(r.status, 0, `AGENTS.md, los hooks y las skills son del equipo: salen igual en cualquier idioma\n${r.stdout.slice(-1500)}`);
});

test('los textos de los datos solo cambian si son frases de Necodemicon', () => {
  const [es, en] = Object.entries(dictionary('en_GB').texts['@data']).find(([k]) => k.length > 30);
  const list = [{ id: 'x', title: 'Memoria', name: es, description: es, nested: [{ description: `${es} (mía)` }] }];
  assert.deepEqual(shown(list, 'en_GB'), [{ id: 'x', title: 'Memoria', name: es, description: en, nested: [{ description: `${es} (mía)` }] }]);
  assert.equal(shown(list, 'es_ES'), list);
});

test('el dashboard y el planner se sirven en el idioma de los ajustes', async () => {
  await createProject({ dir: root, name: 'Web', assistants: ['claude'], templates: ['basic'] });
  server = await startServer({ root, port: 0, open: false, quiet: true });
  const url = `http://127.0.0.1:${server.port}`, id = projectId(root), get = async (p, headers) => { const r = await fetch(url + p, { headers }); return { status: r.status, etag: r.headers.get('etag'), body: await r.text() }; };
  assert.equal(settings().lang, 'es_ES', 'de serie, en español');
  const es = await get('/js/lib.js');
  assert.match((await get('/')).body, /<html lang="es"/); assert.match(es.body, /ahora/);
  const bad = await fetch(`${url}/api/hub/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: JSON.stringify({ lang: 'xx' }) });
  assert.ok(!bad.ok || settings().lang === 'es_ES', 'un idioma que no existe no se guarda');

  saveSettings({ lang: 'en_GB' });
  const en = await get('/js/lib.js');
  assert.match((await get('/')).body, /<html lang="en-GB"/); assert.notEqual(en.body, es.body); assert.notEqual(en.etag, es.etag);
  assert.equal((await get('/js/lib.js', { 'if-none-match': en.etag })).status, 304);
  assert.equal((await get('/js/lib.js', { 'if-none-match': es.etag })).status, 200, 'lo guardado en el otro idioma no vale');

  if (!isBuilt()) return;
  await initPlanner(root, 'Web');
  const APP = `/p/${id}/planner-app`, html = (await get(`${APP}/board`)).body, src = /src="([^"]+)"/.exec(html)[1];
  assert.match(html, /lang="en-GB"/); assert.match(src, /\/assets\/en_GB~\w+\/index-/, 'con otra dirección, el navegador no usa el que guardó en español');
  assert.match((await get(src)).body, /"Create issue"/);
  const file = path.join(root, 'planner', 'necodemicon.yaml'), before = fs.readFileSync(file, 'utf8'), { config } = JSON.parse((await get(`${APP}/api/project`)).body);
  assert.deepEqual(config.statuses.map((s) => s.name), ['Backlog', 'To do', 'In progress', 'In review', 'Done']);
  config.statuses[1].name = 'Next'; config.description = 'Tienda';
  const put = await fetch(`${url}${APP}/api/config`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-neco': '1' }, body: JSON.stringify({ config, renames: {} }) });
  assert.equal(put.status, 200);
  const now = fs.readFileSync(file, 'utf8');
  assert.match(before, /name: Por hacer/); assert.match(now, /name: Next/); assert.match(now, /name: En curso/, 'lo que no se ha tocado sigue como estaba en el fichero'); assert.doesNotMatch(now, /In progress|My open issues/);

  saveSettings({ lang: 'es_ES' });
  assert.equal((await get('/js/lib.js')).body, es.body);
  assert.match((await get(`${APP}/board`)).body, /lang="es"[^]*\/assets\/index-/);
});
