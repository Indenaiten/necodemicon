import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject, loadManifest, createWorkspace, updateRaw, DEFAULT_RULES } from '../src/manifest.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';
import { addMemory, findStore, getSystem } from '../src/memory/index.js';
import { resolveResources } from '../src/resources.js';

function tmpProject(assistants = ['claude', 'opencode', 'codex', 'gemini']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'necodemicon-'));
  initProject(root, { name: 'demo', assistants });
  return root;
}
const read = (root, rel) => fs.readFileSync(path.join(root, 'runtimes', 'root', rel), 'utf8');
const has = (root, rel) => fs.existsSync(path.join(root, 'runtimes', 'root', rel));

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
  assert.ok(has(root, '.claude/commands/hechos-remember.md'));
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

test('los workspaces heredan del root', () => {
  const root = tmpProject(['claude']);
  ops.addResource(root, 'root', 'rule', 'security-basics');
  createWorkspace(root, 'pagos');
  ops.addResource(root, 'pagos', 'rule', 'language-es');
  const m = loadManifest(root, 'pagos');
  assert.deepEqual(m.rules.map((r) => r.name), [...DEFAULT_RULES, 'security-basics', 'language-es'], 'las convenciones por defecto, las del root y las del workspace');
  assert.deepEqual(loadManifest(root, 'root').rules.map((r) => r.name), [...DEFAULT_RULES, 'security-basics']);
  const res = install(root, 'pagos');
  assert.ok(res.runtime.endsWith(path.join('runtimes', 'pagos')));
});

test('recursos locales tienen prioridad y se crean con newResource', () => {
  const root = tmpProject(['claude']);
  ops.newResource(root, 'root', 'skill', 'deploy', { description: 'Despliega' });
  const { resources } = resolveResources(root, loadManifest(root, 'root'));
  assert.equal(resources.skills[0].origin, 'local');
  assert.equal(resources.skills[0].description, 'Despliega');
});

test('memoria karpathy: fuentes, estado y lint', () => {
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
  assert.equal(sys.search(st, 'postgresql').length > 0, true);
});

test('memoria notes: solo se admite una memoria por proyecto', () => {
  const root = tmpProject(['codex']);
  addMemory(root, 'root', { system: 'notes' });
  assert.throws(() => addMemory(root, 'root', { system: 'karpathy' }), /ya tiene una memoria/);
  install(root, 'root');
  const agents = read(root, 'AGENTS.md');
  assert.match(agents, /Memoria "notes"/);
  assert.ok(has(root, '.agents/skills/prompt-notes-remember/SKILL.md'));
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
  const st = addMemory(root, 'root', { system: 'notes', options: { inventado: 'x' } });
  assert.ok(git.hasRepo(st.dir), 'la memoria tiene su .git');
  assert.equal(loadManifest(root, 'root').memory[0].options, undefined, 'solo se guardan las opciones declaradas en fields');
  getSystem('notes').addSource(st, { text: 'usamos pnpm' });
  assert.equal(git.pendingChanges(st.dir), 1);
  assert.equal(commitMemory(st, 'Nota: pnpm'), true);
  assert.equal(commitMemory(st, 'sin cambios'), false);
  assert.deepEqual(git.log(st.dir).map((e) => e.subject), ['Nota: pnpm', 'Memoria creada']);
  assert.ok(Object.values(SYSTEMS).every((s) => Array.isArray(s.fields || [])));
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /\.necodemicon\/memory\//);
});

test('neco decide funciona aunque la memoria no sea de decisiones', async () => {
  const { spawnSync } = await import('node:child_process');
  const root = tmpProject(['claude']);
  addMemory(root, 'root', { system: 'notes' });
  const r = spawnSync(process.execPath, [path.resolve('bin/neco.js'), 'decide', 'Usar Vite'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  // Fuera de la memoria, las decisiones van con la documentación: se versionan y se leen sin Necodemicon.
  assert.ok(fs.existsSync(path.join(root, 'docs/decisions/0001-usar-vite.md')));
  assert.match(fs.readFileSync(path.join(root, 'docs/decisions/INDEX.md'), 'utf8'), /Usar Vite/);
});

test('memorias para la IA: de agente, diario, lecciones y grafo', () => {
  // Memoria de agente: un hecho por fichero, con su tipo, y su línea en el índice.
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
  assert.match(index, /## Feedback\n- \[Despliegues\]\(despliegues\.md\) — Nunca se despliega en viernes\.\n- \[Despliegues\]\(despliegues-2\.md\)/);
  assert.deepEqual(facts.status(st).byType, { usuario: 0, feedback: 2, proyecto: 0, referencia: 0 });
  fs.writeFileSync(path.join(st.dir, 'suelto.md'), '---\nname: suelto\n---\nVer [[nada]]');
  const issues = facts.lint(st).map((i) => `${i.page}: ${i.message}`).join('\n');
  assert.match(issues, /suelto\.md: No está en el índice/);
  assert.match(issues, /suelto\.md: Sin description/);
  assert.match(issues, /suelto\.md: Enlace a \[\[nada\]\]/);
  install(root, 'root');
  assert.match(read(root, 'AGENTS.md'), /memoria de agente/);
  assert.ok(has(root, '.claude/commands/hechos-remember.md'));

  // Diario: NOW.md y una entrada por sesión en el día de hoy.
  root = tmpProject(['claude']);
  st = addMemory(root, 'root', { system: 'journal', options: { recent: '5' } });
  const journal = getSystem('journal');
  const day = journal.addSource(st, { title: 'Migración', text: 'Pasamos a PostgreSQL 16' });
  assert.match(day, /^journal\/\d{4}-\d{2}-\d{2}\.md$/);
  journal.addSource(st, { title: 'Tests', text: 'Arreglados' });
  assert.equal(journal.status(st).entries, 2);
  assert.deepEqual(journal.pages(st), ['NOW.md', day]);
  assert.ok(journal.lint(st).some((i) => /NOW\.md está sin rellenar/.test(i.message)));
  assert.match(journal.instructions(st, '.memory/diario'), /los 5 días más recientes/);

  // Lecciones: «cuando… → …» bajo su área.
  root = tmpProject(['claude']);
  st = addMemory(root, 'root', { system: 'lessons' });
  const lessons = getSystem('lessons');
  lessons.addSource(st, { area: 'herramientas', title: 'Cuando haya que instalar dependencias', text: 'usar pnpm', why: 'el lockfile es de pnpm' });
  lessons.addSource(st, { area: 'herramientas', title: 'haya que instalar dependencias', text: 'usar pnpm', why: 'el lockfile es de pnpm' });
  assert.match(fs.readFileSync(path.join(st.dir, 'LESSONS.md'), 'utf8'), /## Herramientas y comandos\n- \[\d{4}-\d{2}-\d{2}\] Cuando haya que instalar dependencias → usar pnpm\. Por qué: el lockfile es de pnpm\./);
  assert.equal(lessons.status(st).facts, 2);
  assert.ok(lessons.lint(st).some((i) => /repetida/.test(i.message)));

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
  assert.equal(graph.search(st, 'postgresql')[0].text, 'api-pagos (servicio): Usa PostgreSQL');
  install(root, 'root');
  const mcp = JSON.parse(read(root, '.mcp.json')).mcpServers['memory-grafo'];
  assert.deepEqual([mcp.command, mcp.args], ['npx', ['-y', '@modelcontextprotocol/server-memory']]);
  assert.equal(mcp.env.MEMORY_FILE_PATH, path.join(st.dir, 'graph.jsonl'), 'ruta absoluta: el servidor la resuelve desde su propia carpeta');
  assert.ok(JSON.parse(read(root, '.gemini/settings.json')).mcpServers['memory-grafo']);
});
