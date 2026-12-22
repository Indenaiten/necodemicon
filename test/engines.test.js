// Motores de memoria que corren en el PC (Hindsight, Engram, Beads). Sin Docker ni red: se comprueba lo que se
// genera para los asistentes, el estado y la configuración del contenedor, sin arrancar nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject } from '../src/manifest.js';
import { install } from '../src/install.js';
import { addMemory, getSystem, listSystems } from '../src/memory/index.js';
import { describeEngine, engineStatus, engineAction } from '../src/memory/engines.js';
import { bankOf } from '../src/memory/hindsight.js';

function tmpProject(assistants = ['claude', 'opencode', 'codex', 'gemini']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-'));
  initProject(root, { name: 'demo', assistants });
  return root;
}
const read = (root, rel) => fs.readFileSync(path.join(root, 'workspace', 'main', rel), 'utf8');

test('motores de memoria del PC: Hindsight, Engram y Beads', async () => {
  const ids = listSystems().filter((s) => s.engine).map((s) => `${s.id}:${s.engine.kind}`);
  assert.deepEqual(ids, ['hindsight:docker', 'engram:tool', 'beads:tool']);

  // Hindsight: un banco por proyecto y el MCP por HTTP en cada asistente.
  let root = tmpProject();
  let st = addMemory(root, 'root', { system: 'hindsight', options: { provider: 'ollama', bank: 'Mi Banco', otro: 'x' } });
  assert.deepEqual(st.options, { provider: 'ollama', bank: 'Mi Banco' }, 'solo los campos que declara');
  const hs = getSystem('hindsight');
  assert.equal(bankOf(st), 'mi-banco');
  assert.match(bankOf({ root, options: {} }), /^necodemicon-[a-z0-9]+-[0-9a-f]{6}$/, 'sin banco: uno estable a partir de la carpeta');
  assert.match(fs.readFileSync(path.join(st.dir, 'README.md'), 'utf8'), /http:\/\/localhost:8888\/mcp\/mi-banco\//);
  assert.throws(() => hs.addSource(st, { text: 'x' }), /retain/);
  install(root, 'root');
  const url = 'http://localhost:8888/mcp/mi-banco/';
  assert.deepEqual(JSON.parse(read(root, '.mcp.json')).mcpServers['memory-hindsight'], { type: 'http', url });
  assert.equal(JSON.parse(read(root, 'opencode.json')).mcp['memory-hindsight'].url, url);
  assert.match(read(root, '.codex/config.toml'), /\[mcp_servers\."memory-hindsight"\]\nurl = "http:\/\/localhost:8888\/mcp\/mi-banco\/"/);
  assert.equal(JSON.parse(read(root, '.gemini/settings.json')).mcpServers['memory-hindsight'].httpUrl, url);
  assert.match(read(root, 'AGENTS.md'), /Hindsight[\s\S]*`recall`[\s\S]*`retain`/);

  // El contenedor: con Ollama no hace falta clave (y apunta al host); con un proveedor, la clave sale de Secretos.
  const local = hs.engine.env({ options: { provider: 'ollama', model: 'qwen3:8b' } });
  assert.deepEqual(local, { env: { HINDSIGHT_API_LLM_PROVIDER: 'ollama', HINDSIGHT_API_LLM_BASE_URL: 'http://host.docker.internal:11434/v1', HINDSIGHT_API_LLM_MODEL: 'qwen3:8b' }, secrets: [] });
  const paid = hs.engine.env({ options: { provider: 'openai' } });
  assert.deepEqual(paid.env, { HINDSIGHT_API_LLM_PROVIDER: 'openai' });
  assert.deepEqual(paid.secrets.map((s) => [s.name, s.as, s.required]), [['HINDSIGHT_LLM_API_KEY', 'HINDSIGHT_API_LLM_API_KEY', true]]);
  assert.equal(describeEngine(hs.engine).env, undefined, 'al dashboard no le llega la función del entorno');
  assert.ok(['en-marcha', 'parado', 'sin-crear', 'sin-docker'].includes(engineStatus(hs.engine, { root, options: st.options }).state));
  await assert.rejects(engineAction(hs.engine, 'install', { root }, () => {}), /se arranca, no se instala/);
  await assert.rejects(engineAction(hs.engine, 'borrar', { root }, () => {}), /Acción desconocida/);

  // Engram: MCP por stdio con el proyecto en el entorno.
  root = tmpProject(['claude', 'opencode']);
  st = addMemory(root, 'root', { system: 'engram' });
  install(root, 'root');
  const eg = JSON.parse(read(root, '.mcp.json')).mcpServers['memory-engram'];
  assert.deepEqual([eg.command, eg.args, eg.env.ENGRAM_PROJECT], ['engram', ['mcp', '--tools=agent'], path.basename(root).toLowerCase()]);
  assert.deepEqual(JSON.parse(read(root, 'opencode.json')).mcp['memory-engram'].command, ['engram', 'mcp', '--tools=agent']);
  assert.match(read(root, 'AGENTS.md'), /mem_context[\s\S]*mem_save/);
  const missing = engineStatus({ kind: 'tool', name: 'X', command: 'neco-no-existe-este-comando' }, { root });
  assert.deepEqual([missing.state, missing.ready], ['sin-instalar', false]);
  await assert.rejects(engineAction(getSystem('engram').engine, 'start', { root }, () => {}), /no es un servicio/);

  // Beads: sin MCP (la IA usa la CLI) y avisa si el proyecto no está preparado.
  root = tmpProject(['claude']);
  st = addMemory(root, 'root', { system: 'beads' });
  const bd = getSystem('beads');
  assert.equal(bd.mcps, undefined);
  assert.match(bd.lint(st)[0].message, /bd init/);
  assert.equal(bd.engine.setup.done(root), false);
  fs.mkdirSync(path.join(root, '.beads'));
  assert.deepEqual(bd.lint(st), []);
  assert.equal(bd.engine.setup.done(root), true);
  install(root, 'root');
  assert.match(read(root, 'AGENTS.md'), /bd prime[\s\S]*bd remember/);
  assert.ok(fs.existsSync(path.join(root, 'workspace', 'main', '.claude', 'commands', 'beads-remember.md')));
  const mcps = JSON.parse(fs.readFileSync(path.join(root, 'workspace', 'main', '.mcp.json'), 'utf8')).mcpServers;
  assert.deepEqual(Object.keys(mcps), ['necodemicon'], 'Beads no añade MCP: la IA usa bd');
});

test('grafo de la memoria: páginas enlazadas, hechos por tipo, decisiones y entidades', async () => {
  const { pageGraph, entityGraph, resolveLink, linksIn } = await import('../src/memory/links.js');
  // Enlaces: [[nombre]] (sin acentos ni mayúsculas), rutas relativas a .md y nada dentro de código.
  assert.deepEqual(linksIn('Ver [[Pagos]] y [[Café con leche|café]], [otra](../b/c.md#x), [web](https://x.dev/a.md) `[[no]]`\n```\n[[tampoco]]\n```').map((l) => l.to), ['Pagos', 'Café con leche', '../b/c.md#x']);
  assert.equal(resolveLink(['wiki/a.md', 'wiki/cafe-con-leche.md'], 'wiki/a.md', 'Café con Leche'), 'wiki/cafe-con-leche.md');
  assert.equal(resolveLink(['wiki/a.md', 'wiki/b/c.md'], 'wiki/x/y.md', '../b/c.md'), 'wiki/b/c.md');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-'));
  initProject(root, { name: 'demo', assistants: ['claude'] });
  const st = addMemory(root, 'root', { system: 'facts' });
  const facts = getSystem('facts');
  facts.addSource(st, { type: 'proyecto', title: 'Pagos', text: 'Reintenta. Ver [[Stripe]] y [[Colas]].' });
  facts.addSource(st, { type: 'referencia', title: 'Stripe', text: 'Modo test. Ver [[Pagos]].' });
  facts.addSource(st, { type: 'usuario', title: 'Ana', text: 'Lleva frontend.' });
  const g = facts.graph(st);
  const node = (id) => g.nodes.find((n) => n.id === id);
  assert.deepEqual([node('pagos.md').label, node('pagos.md').group, node('stripe.md').group], ['Pagos', 'Proyecto', 'Referencias'], 'título del índice y grupo por tipo');
  assert.ok(node('MEMORY.md').hub);
  assert.deepEqual([node('?colas').missing, node('?colas').label], [true, 'Colas'], 'enlace a un hecho que no existe');
  const pagosStripe = g.links.filter((l) => [l.source, l.target].sort().join() === 'pagos.md,stripe.md');
  assert.equal(pagosStripe.length, 1, 'ida y vuelta: un solo enlace');
  assert.ok(pagosStripe[0].both);
  assert.equal(node('pagos.md').degree, 3, 'índice, Stripe y Colas');
  assert.deepEqual(facts.titles(st)['ana.md'], 'Ana');

  // Wiki: grupo por carpeta.
  const wiki = pageGraph(path.join(st.dir), ['MEMORY.md'], { group: () => 'Índice' });
  assert.equal(wiki.nodes[0].group, 'Índice');

  // Grafo de entidades: relaciones con su nombre; las que apuntan a entidades que no existen, apagadas.
  const eg = entityGraph({ entities: [{ name: 'api', entityType: 'servicio', observations: ['a', 'b'] }], relations: [{ from: 'api', to: 'postgres', relationType: 'usa' }] });
  assert.deepEqual(eg.links, [{ source: 'api', target: 'postgres', label: 'usa' }]);
  assert.deepEqual(eg.nodes.map((n) => [n.id, n.group, !!n.missing]), [['api', 'servicio', false], ['postgres', 'Sin crear', true]]);

  // Decisiones: «sustituye a» enlaza la nueva con la antigua.
  const r2 = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-'));
  initProject(r2, { name: 'demo', assistants: ['claude'] });
  const ds = addMemory(r2, 'root', { system: 'decisions' });
  const dec = getSystem('decisions');
  dec.addSource(ds, { title: 'Usar MySQL', text: 'MySQL' });
  dec.addSource(ds, { title: 'Usar PostgreSQL', text: 'PostgreSQL', supersedes: '1' });
  const dg = dec.graph(ds);
  assert.deepEqual(dg.links.map((l) => l.label), ['sustituye a']);
  assert.deepEqual(dg.groups.map((x) => x.name).sort(), ['Sustituidas', 'Vigentes']);
  assert.ok(listSystems().find((s) => s.id === 'karpathy').graph && !listSystems().find((s) => s.id === 'notes').graph);
});
