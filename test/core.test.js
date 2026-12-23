import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject, loadManifest, updateRaw, DEFAULT_RULES } from '../src/manifest.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';
import { addMemory, findStore, getSystem } from '../src/memory/index.js';
import { resolveResources } from '../src/resources.js';

function tmpProject(assistants = ['claude', 'opencode', 'codex', 'gemini']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-'));
  initProject(root, { name: 'demo', assistants });
  return root;
}
const read = (root, rel) => fs.readFileSync(path.join(root, 'workspace', rel), 'utf8');
const has = (root, rel) => fs.existsSync(path.join(root, 'workspace', rel));

test('install genera los ficheros de los cuatro asistentes', () => {
  const root = tmpProject();
  ops.addTemplate(root, 'root', 'basic');
  ops.addTemplate(root, 'root', 'fullstack');
  ops.addResource(root, 'root', 'mcp', 'filesystem');
  install(root, 'root');

  assert.match(read(root, 'AGENTS.md'), /### Estándares de código/);
  assert.match(read(root, 'AGENTS.md'), /Memoria "hechos"/);
  // Claude
  assert.match(read(root, 'CLAUDE.md'), /@AGENTS.md/);
  assert.ok(has(root, '.claude/agents/code-reviewer.md'));
  assert.ok(has(root, '.claude/skills/conventional-commits/SKILL.md'));
  assert.ok(has(root, '.claude/commands/hechos-remember.md') && has(root, '.claude/commands/hechos-handoff.md'));
  // Además de los declarados, el MCP de Necodemicon, que todo proyecto trae de serie.
  assert.deepEqual(Object.keys(JSON.parse(read(root, '.mcp.json')).mcpServers).sort(), ['context7', 'filesystem', 'necodemicon']);
  assert.ok(JSON.parse(read(root, '.claude/settings.json')).hooks.Stop);
  // OpenCode (skills compartidas en .agents/skills al estar Codex activo)
  const oc = JSON.parse(read(root, 'opencode.json'));
  assert.equal(oc.mcp.filesystem.type, 'local');
  assert.equal(oc.mcp.context7.type, 'remote');
  assert.ok(has(root, '.opencode/agents/architect.md'));
  assert.ok(has(root, '.opencode/commands/review-pr.md'));
  assert.ok(has(root, '.opencode/plugins/neco-hooks.js'));
  // Codex
  assert.ok(has(root, '.agents/skills/write-tests/SKILL.md'));
  assert.ok(has(root, '.agents/skills/memory-hechos/SKILL.md'));
  assert.match(read(root, '.codex/config.toml'), /\[mcp_servers\."filesystem"\]/);
  // Gemini
  assert.match(read(root, 'GEMINI.md'), /@\.\/AGENTS\.md/);
  assert.match(read(root, '.gemini/commands/hechos-remember.toml'), /\{\{args\}\}/);
  const gs = JSON.parse(read(root, '.gemini/settings.json'));
  assert.equal(gs.mcpServers.context7.httpUrl, 'https://mcp.context7.com/mcp');
  assert.ok(gs.hooks.AfterAgent);
  // La memoria es accesible desde el runtime
  assert.ok(has(root, '.memory/hechos/MEMORY.md'));
});

test('reinstalar elimina ficheros obsoletos', () => {
  const root = tmpProject(['claude']);
  ops.addResource(root, 'root', 'agent', 'architect');
  install(root, 'root');
  assert.ok(has(root, '.claude/agents/architect.md'));
  ops.removeResource(root, 'root', 'agent', 'architect');
  const r = install(root, 'root');
  assert.equal(has(root, '.claude/agents/architect.md'), false);
  assert.equal(r.removed, 1);
});

test('los recursos de plantilla no se eliminan sueltos', () => {
  const root = tmpProject();
  ops.addTemplate(root, 'root', 'basic');
  assert.throws(() => ops.removeResource(root, 'root', 'rule', 'coding-standards'), /plantilla/);
});

test('recursos locales tienen prioridad y se crean con newResource', () => {
  const root = tmpProject(['claude']);
  ops.newResource(root, 'root', 'skill', 'deploy', { description: 'Despliega' });
  const { resources } = resolveResources(root, loadManifest(root, 'root'));
  assert.equal(resources.skills[0].origin, 'local');
  assert.equal(resources.skills[0].description, 'Despliega');
});

test('memoria karpathy: fuentes, estado y lint', async () => {
  const root = tmpProject(['claude']);
  addMemory(root, 'root', { system: 'karpathy' });
  const st = findStore(root, loadManifest(root, 'root'), 'wiki');
  const sys = getSystem('karpathy');
  const rel = sys.addSource(st, { text: 'Usamos PostgreSQL 16', title: 'Decisión BD' });
  assert.match(rel, /^raw\/\d{4}-\d{2}-\d{2}-decision-bd\.md$/);
  assert.deepEqual(sys.status(st).pending, [rel]);
  // simulamos el ingest que haría el LLM
  fs.writeFileSync(path.join(st.dir, 'wiki/sources/decision-bd.md'), `---\ntitle: Decisión BD\ntype: source\nsources: [${rel}]\n---\n# Decisión BD\nEl equipo decidió usar PostgreSQL 16 como base de datos principal por sus extensiones y el soporte de JSONB. Ver [[inexistente]].\n`);
  fs.appendFileSync(path.join(st.dir, 'log.md'), `\n## [2026-12-15] ingest | ${rel}\n`);
  assert.deepEqual(sys.status(st).pending, []);
  const issues = sys.lint(st);
  assert.ok(issues.some((i) => i.level === 'error' && /inexistente/.test(i.message)));
  assert.ok(issues.some((i) => /huérfana/.test(i.message) && i.page === 'wiki/sources/decision-bd.md'));
  assert.ok(!issues.some((i) => /ruta\.md/.test(i.message)), 'ignora los ejemplos en bloques de código');
  assert.equal((await sys.search(st, 'postgresql')).length > 0, true);
});

test('memoria: solo se admite una memoria por proyecto', () => {
  const root = tmpProject(['codex']);
  addMemory(root, 'root', { system: 'facts' });
  assert.throws(() => addMemory(root, 'root', { system: 'karpathy' }), /ya tiene una memoria/);
  install(root, 'root');
  const agents = read(root, 'AGENTS.md');
  assert.match(agents, /Memoria "hechos"/);
  assert.ok(has(root, '.agents/skills/prompt-hechos-remember/SKILL.md'));
});

test('asistentes desconocidos se rechazan', () => {
  const root = tmpProject();
  assert.throws(() => ops.setAssistants(root, 'root', ['cursor']), /desconocidos/);
  updateRaw(root, 'root', (m) => { m.assistants = ['gemini']; });
  assert.deepEqual(loadManifest(root, 'root').assistants, ['gemini']);
});

test('memoria: repositorio git propio, commits y fields declarados', async () => {
  const { commitMemory, SYSTEMS } = await import('../src/memory/index.js');
  const git = await import('../src/memory/git.js');
  const root = tmpProject(['claude']);
  const st = addMemory(root, 'root', { system: 'facts', options: { inventado: 'x' } });
  assert.ok(git.hasRepo(st.dir), 'la memoria tiene su .git');
  assert.equal(loadManifest(root, 'root').memory[0].options, undefined, 'solo se guardan las opciones declaradas en fields');
  getSystem('facts').addSource(st, { text: 'usamos pnpm' });
  assert.equal(git.pendingChanges(st.dir), 2, 'el hecho y su línea del índice');
  assert.equal(commitMemory(st, 'Nota: pnpm'), true);
  assert.equal(commitMemory(st, 'sin cambios'), false);
  assert.deepEqual(git.log(st.dir).map((e) => e.subject), ['Nota: pnpm', 'Memoria creada']);
  assert.ok(Object.values(SYSTEMS).every((s) => Array.isArray(s.fields || [])));
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\.necodemicon\/$/m);
});

test('neco decide funciona aunque la memoria no sea de decisiones', async () => {
  const { spawnSync } = await import('node:child_process');
  const root = tmpProject(['claude']);
  addMemory(root, 'root', { system: 'facts' });
  const r = spawnSync(process.execPath, [path.resolve('bin/neco.js'), 'decide', 'Usar Vite'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  // Fuera de la memoria, las decisiones van con la documentación: se versionan y se leen sin Necodemicon.
  assert.ok(fs.existsSync(path.join(root, 'docs/decisions/0001-usar-vite.md')));
  assert.match(fs.readFileSync(path.join(root, 'docs/decisions/INDEX.md'), 'utf8'), /Usar Vite/);
});

test('memorias para la IA: hechos, lecciones y grafo', async () => {
  // Memoria: un hecho por fichero, con su tipo, y su línea en el índice.
  let root = tmpProject(['claude']);
  let st = addMemory(root, 'root', { system: 'facts' });
  assert.equal(st.name, 'hechos');
  const facts = getSystem('facts');
  assert.equal(facts.addSource(st, { type: 'feedback', title: 'Despliegues', text: 'Nunca se despliega en viernes. Lo dijo el equipo.', why: 'No hay guardia', how: 'Propón el lunes' }), 'despliegues.md');
  assert.equal(facts.addSource(st, { type: 'feedback', title: 'Despliegues', text: 'Otro' }), 'despliegues-2.md', 'no pisa uno que ya existe');
  const fact = fs.readFileSync(path.join(st.dir, 'despliegues.md'), 'utf8');
  assert.match(fact, /^---\nname: despliegues\ndescription: Nunca se despliega en viernes\.\ntype: feedback\n---/);
  assert.match(fact, /\*\*Por qué:\*\* No hay guardia\n\n\*\*Cómo aplicarlo:\*\* Propón el lunes/);
  const index = fs.readFileSync(path.join(st.dir, 'MEMORY.md'), 'utf8');
  assert.match(index, /## Lecciones\n- \[Despliegues\]\(despliegues\.md\) — Nunca se despliega en viernes\.\n- \[Despliegues\]\(despliegues-2\.md\)/);
  assert.deepEqual(facts.status(st).byType, { usuario: 0, feedback: 2, proyecto: 0, referencia: 0 });
  fs.writeFileSync(path.join(st.dir, 'suelto.md'), '---\nname: suelto\n---\nVer [[nada]]');
  const issues = facts.lint(st).map((i) => `${i.page}: ${i.message}`).join('\n');
  assert.match(issues, /suelto\.md: No está en el índice/);
  assert.match(issues, /suelto\.md: Sin description/);
  assert.match(issues, /suelto\.md: Enlace a \[\[nada\]\]/);
  install(root, 'root');
  assert.match(read(root, 'AGENTS.md'), /Dónde lo dejamos.*NOW\.md/);
  assert.ok(has(root, '.claude/commands/hechos-remember.md') && has(root, '.claude/commands/hechos-handoff.md'));

  // Corregir y olvidar un hecho mantiene el índice; una memoria de antes, con «Feedback», sigue valiendo.
  facts.update(st, 'despliegues-2.md', { title: 'Despliegues los lunes', type: 'proyecto', body: 'Se despliega los lunes.' });
  assert.match(fs.readFileSync(path.join(st.dir, 'MEMORY.md'), 'utf8'), /## Proyecto\n- \[Despliegues los lunes\]\(despliegues-2\.md\) — Se despliega los lunes\./);
  facts.remove(st, 'despliegues-2.md');
  assert.ok(!/despliegues-2/.test(fs.readFileSync(path.join(st.dir, 'MEMORY.md'), 'utf8')) && !fs.existsSync(path.join(st.dir, 'despliegues-2.md')));
  assert.throws(() => facts.remove(st, '../manifest.yaml'), /No existe el hecho/);
  fs.writeFileSync(path.join(st.dir, 'MEMORY.md'), '# Memoria\n\n## Feedback\n- [Despliegues](despliegues.md) — x\n');
  facts.addSource(st, { type: 'feedback', title: 'Ramas', text: 'Se trabaja en develop' });
  assert.match(fs.readFileSync(path.join(st.dir, 'MEMORY.md'), 'utf8'), /## Feedback\n- \[Despliegues\].*\n- \[Ramas\]/);
  assert.deepEqual(facts.items(st).map((x) => [x.file, x.title, x.type, x.indexed]), [['despliegues.md', 'Despliegues', 'feedback', true], ['ramas.md', 'Ramas', 'feedback', true], ['suelto.md', 'suelto', 'proyecto', false]]);

  // Grafo: JSONL del MCP de memoria, su vista legible y el MCP en la configuración de los asistentes.
  root = tmpProject(['claude', 'gemini']);
  st = addMemory(root, 'root', { system: 'graph' });
  const graph = getSystem('graph');
  graph.addSource(st, { title: 'api-pagos', type: 'servicio', text: 'Reintenta tres veces' });
  graph.addSource(st, { title: 'api-pagos', text: 'Usa  PostgreSQL' });
  fs.appendFileSync(path.join(st.dir, 'graph.jsonl'), '{"type":"relation","from":"api-pagos","to":"postgres","relationType":"usa"}\nesto no es json\n');
  const lines = fs.readFileSync(path.join(st.dir, 'graph.jsonl'), 'utf8').trim().split('\n');
  assert.deepEqual(JSON.parse(lines[0]), { type: 'entity', name: 'api-pagos', entityType: 'servicio', observations: ['Reintenta tres veces', 'Usa PostgreSQL'] });
  const s = graph.status(st);
  assert.deepEqual([s.entities, s.relations], [1, 1]);
  assert.match(fs.readFileSync(path.join(st.dir, 'GRAFO.md'), 'utf8'), /## servicio\n\n### api-pagos\n\n- Reintenta tres veces\n- Usa PostgreSQL\n- → usa \*\*postgres\*\*/);
  const g = graph.lint(st).map((i) => i.message).join('\n');
  assert.match(g, /1 líneas que no se entienden/);
  assert.match(g, /apunta a «postgres», que no existe/);
  assert.equal((await graph.search(st, 'postgresql'))[0].text, 'api-pagos (servicio): Usa PostgreSQL');
  install(root, 'root');
  const mcp = JSON.parse(read(root, '.mcp.json')).mcpServers['memory-grafo'];
  assert.deepEqual([mcp.command, mcp.args], ['npx', ['-y', '@modelcontextprotocol/server-memory']]);
  assert.equal(mcp.env.MEMORY_FILE_PATH, path.join(st.dir, 'graph.jsonl'), 'ruta absoluta: el servidor la resuelve desde su propia carpeta');
  assert.ok(JSON.parse(read(root, '.gemini/settings.json')).mcpServers['memory-grafo']);
  // Corregirlo a mano: relacionar, cambiar el nombre y olvidar.
  graph.addSource(st, { title: 'postgres', type: 'base de datos', text: 'Versión 16' });
  graph.edit(st, { action: 'relate', name: 'postgres', to: 'api-pagos', type: 'guarda los datos de' });
  graph.edit(st, { action: 'rename', name: 'api-pagos', to: 'pagos' });
  assert.equal(graph.status(st).relations, 2);
  assert.match(fs.readFileSync(path.join(st.dir, 'GRAFO.md'), 'utf8'), /- → guarda los datos de \*\*pagos\*\*/);
  graph.edit(st, { action: 'forget-observation', name: 'pagos', observation: 'Usa PostgreSQL' });
  graph.edit(st, { action: 'forget', name: 'postgres' });
  assert.deepEqual([graph.status(st).entities, graph.status(st).relations], [1, 0]);
  assert.throws(() => graph.edit(st, { action: 'relate', name: 'pagos', to: 'nadie' }), /No existe la entidad/);
});

test('memorias que ya no existen: se leen, no se crean y se pasan a la Memoria', async () => {
  const { convertMemory } = await import('../src/memory/index.js');
  const { readNow } = await import('../src/memory/now.js');
  const old = (system, name, files) => {
    const root = tmpProject(['claude']);
    updateRaw(root, 'root', (m) => { m.memory = [{ name, system }]; });
    const dir = path.join(root, '.necodemicon/memory', name);
    for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }
    return { root, dir };
  };
  assert.throws(() => addMemory(tmpProject(), 'root', { system: 'notes' }), /ya no se usa.*facts/);
  assert.throws(() => addMemory(tmpProject(), 'root', { system: 'nada' }), /desconocido/);

  let { root, dir } = old('lessons', 'lecciones', { 'LESSONS.md': '# Lecciones\n\n## Código\n\n- [2026-01-02] Cuando haya que instalar → usar pnpm. Por qué: el lockfile es de pnpm.\n' });
  install(root, 'root');
  assert.match(read(root, 'AGENTS.md'), /solo lectura/);
  let r = convertMemory(root, 'root');
  assert.deepEqual([r.facts, r.type, loadManifest(root, 'root').memory[0].system], [1, 'Lecciones aprendidas', 'facts']);
  assert.match(fs.readFileSync(path.join(root, r.path, 'cuando-haya-que-instalar.md'), 'utf8'), /type: feedback[\s\S]*usar pnpm[\s\S]*\*\*Por qué:\*\* el lockfile/);
  assert.ok(fs.existsSync(path.join(dir, 'LESSONS.md')), 'lo de antes no se borra');
  assert.throws(() => convertMemory(root, 'root'), /ya es de un tipo actual/);

  ({ root } = old('notes', 'notes', { 'MEMORY.md': '# Memoria\n\n> Formato: - [fecha] hecho\n\n## Convenciones\n\n- [2026-01-02] **Commits**: en español\n\n## Decisiones\n\n- [2026-01-03] Usamos PostgreSQL\n' }));
  r = convertMemory(root, 'root');
  const facts = getSystem('facts'), st = findStore(root, loadManifest(root, 'root'), 'hechos');
  assert.deepEqual(facts.items(st).map((x) => [x.title, x.type]).sort(), [['Commits', 'feedback'], ['Usamos PostgreSQL (2026-01-03)', 'proyecto']]);

  ({ root } = old('journal', 'diario', { 'NOW.md': '# Ahora\n\n> Nota\n\n## En qué estamos\n\nEn los pagos\n\n## Siguiente paso\n\n## Bloqueos y dudas abiertas\n', 'journal/2026-01-02.md': '# 2026-01-02\n\n## 10:00 · Pagos\n\nHecho\n' }));
  r = convertMemory(root, 'root');
  assert.deepEqual([r.now, r.facts], [true, 1]);
  assert.deepEqual(readNow(path.join(root, r.path)).sections, [{ title: 'En qué estamos', text: 'En los pagos' }]);

  ({ root } = old('decisions', 'decisiones', { 'decisions/0001-usar-npm.md': '---\nid: "0001"\ntitle: Usar npm\nstatus: vigente\n---\n## Decisión\n\nnpm\n' }));
  r = convertMemory(root, 'root');
  assert.equal(r.decisions, 1);
  assert.match(fs.readFileSync(path.join(root, 'docs/decisions/INDEX.md'), 'utf8'), /Usar npm/);

  ({ root } = old('hindsight', 'hindsight', {}));
  install(root, 'root');
  assert.match(convertMemory(root, 'root').left, /Hindsight/);

  // Cambiar de tipo se lleva «Dónde lo dejamos» y deja lo demás donde estaba.
  fs.writeFileSync(path.join(root, '.necodemicon/memory/hechos/NOW.md'), '# Dónde lo dejamos\n\n## Siguiente paso\n\nProbar\n');
  const g = addMemory(root, 'root', { system: 'grafo', replace: true });
  assert.equal(readNow(g.dir).sections[0].text, 'Probar');
  assert.ok(fs.existsSync(path.join(root, '.necodemicon/memory/hechos/MEMORY.md')));
});
