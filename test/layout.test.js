// Pasar un proyecto de versiones anteriores a la estructura actual sin perder nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT_WS, configName, findProjectRoot, loadManifest, oldWorkspaces, plannerDir, readRaw, runtimeDir } from '../src/manifest.js';
import { layoutInfo, migrateLayout } from '../src/layout.js';
import { repoDir } from '../src/repos.js';

const g = (cwd, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }).stdout.trim();
function old() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-layout-')), w = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
  w('.necodemicon/manifest.yaml', 'name: Viejo\nassistants: [claude]\nruntime: runtimes/{workspace}\ngitignore: auto\nmarketplace: [builtin]\nrepos:\n  - { name: api, source: github:org/api, mode: clone }\n  - { name: web, source: workspace/web, mode: local }\n  - { name: lib, source: packages/lib, mode: local }\n');
  w('.necodemicon/workspaces/pagos/manifest.yaml', 'extends: root\nrepos: []\nrules: [mia]\n');
  w('.necodemicon/profile.yaml', 'tagline: Hola\n');
  w('.necodemicon/resources/rules/mia.md', '---\ndescription: x\n---\nRegla\n');
  w('.necodemicon/memory/hechos/a.md', '# A\n');
  w('.necodemicon/sessions/1.json', '{}');
  w('.necodemicon/planner/necodemicon.yaml', 'name: Viejo\nkey: VIE\n');
  w('.necodemicon/planner/issues/VIE-1.md', '---\nid: VIE-1\ntitle: Uno\n---\n');
  for (const d of ['runtimes/root/repos/api', 'workspace/web', 'packages/lib']) { w(`${d}/README.md`, `# ${d}\n`); g(path.join(root, d), 'init', '-q', '-b', 'main'); }
  w('runtimes/root/AGENTS.md', 'viejo');
  g(root, 'init', '-q', '-b', 'main'); g(root, 'add', '.necodemicon'); g(root, 'commit', '-qm', 'x');
  return root;
}

test('un proyecto anterior funciona sin tocarlo, y se actualiza cuando se pide', () => {
  const root = old();
  assert.equal(findProjectRoot(path.join(root, 'packages')), root);
  assert.equal(configName(root), '.necodemicon');
  assert.equal(plannerDir(root), path.join(root, '.necodemicon', 'planner'));
  assert.equal(repoDir(root, ROOT_WS, 'api'), path.join(root, 'runtimes', 'root', 'repos', 'api'));
  const info = layoutInfo(root);
  assert.ok(info.needed);
  assert.deepEqual(info.blocked, []);

  const r = migrateLayout(root);
  assert.ok(r.tracked, 'avisa de que el git del proyecto lo ve como borrado');
  assert.equal(configName(root), 'manifest');
  assert.deepEqual(oldWorkspaces(root), []);
  assert.deepEqual(readRaw(root).rules, ['mia'], 'lo que tenía el otro workspace pasa a ser del proyecto');
  assert.equal(plannerDir(root), path.join(root, 'planner'));
  assert.ok(fs.existsSync(path.join(root, 'planner', 'issues', 'VIE-1.md')));
  for (const f of ['manifest/profile.yaml', 'manifest/resources/rules/mia.md', '.necodemicon/memory/hechos/a.md', '.necodemicon/sessions/1.json', 'workspace/api/README.md', 'workspace/web/README.md', 'packages/lib/README.md', 'workspace/CLAUDE.md']) assert.ok(fs.existsSync(path.join(root, f)), f);
  assert.ok(!fs.existsSync(path.join(root, 'runtimes')) && !fs.existsSync(path.join(root, '.necodemicon', 'manifest.yaml')));
  assert.equal(runtimeDir(root, loadManifest(root)), path.join(root, 'workspace'));
  assert.equal(readRaw(root).repos.find((x) => x.name === 'web').source, 'workspace/web');
  assert.equal(repoDir(root, ROOT_WS, 'api'), path.join(root, 'workspace', 'api'));
  assert.equal(g(path.join(root, 'manifest'), 'status', '--porcelain'), '', 'el manifiesto queda guardado en su git');
  assert.ok(g(path.join(root, 'planner'), 'ls-files').includes('issues/VIE-1.md'));
  const gi = fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split('\n');
  for (const l of ['.necodemicon/', '/manifest/', '/planner/', '/workspace/']) assert.ok(gi.includes(l), l);
  assert.equal(layoutInfo(root).needed, false);
  assert.equal(migrateLayout(root).moved, 0);
});

test('no se mueve nada encima de lo que ya hay', () => {
  const root = old();
  fs.mkdirSync(path.join(root, 'planner')); fs.writeFileSync(path.join(root, 'planner', 'index.js'), '1');
  fs.mkdirSync(path.join(root, 'manifest')); fs.writeFileSync(path.join(root, 'manifest', 'manifest.yaml'), 'kind: Deployment\n');
  assert.equal(configName(root), '.necodemicon', 'un manifest.yaml de otra cosa no es de Necodemicon');
  const { blocked } = migrateLayout(root);
  assert.equal(blocked.length, 2);
  assert.equal(configName(root), '.necodemicon');
  assert.equal(plannerDir(root), path.join(root, '.necodemicon', 'planner'));
  assert.equal(fs.readFileSync(path.join(root, 'planner', 'index.js'), 'utf8'), '1');
  assert.ok(fs.existsSync(path.join(root, 'workspace', 'api')), 'las apps sí se llevan a su sitio');
});

/** Un proyecto de la 2.6: la configuración ya en su sitio y las apps en workspace/<ws>/. */
function v26() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-layout-')), w = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
  w('manifest/manifest.yaml', 'name: Tienda\nassistants: [claude]\nruntime: workspace/{workspace}\ngitignore: auto\nmarketplace: [builtin]\nrules: [semver]\nrepos:\n  - { name: api, source: github:org/api, mode: clone }\n  - { name: web, source: workspace/main/web, mode: local }\n');
  w('manifest/workspaces/pagos/manifest.yaml', 'extends: root\nassistants: [codex]\nrepos:\n  - { name: pagos, source: workspace/pagos/pagos, mode: local }\n  - { name: web, source: workspace/pagos/web, mode: local }\nrules: [semver, conventional-commits]\n');
  w('manifest/workspaces.yaml', 'main: { icon: star }\n');
  w('manifest/uses/boton.yaml', 'to: workspace/main/web/src/boton.js\notra: workspace/main/webs\nmas: [workspace/pagos/pagos/web/x.js]\n');
  for (const d of ['workspace/main/api', 'workspace/main/web', 'workspace/pagos/pagos', 'workspace/pagos/web', 'workspace/pagos/api']) { w(`${d}/README.md`, `# ${d}\n`); g(path.join(root, d), 'init', '-q', '-b', 'main'); g(path.join(root, d), 'add', '-A'); g(path.join(root, d), 'commit', '-qm', 'x'); }
  w('workspace/main/.claude/settings.local.json', '{"mio":1}');
  w('workspace/pagos/AGENTS.md', 'generado');
  return { root, w };
}

test('los workspaces de antes se juntan en uno sin perder ninguna app', () => {
  const { root } = v26(), info = layoutInfo(root), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  assert.deepEqual([info.needed, info.blocked, info.old], [true, [], ['pagos']]);
  assert.equal(repoDir(root, ROOT_WS, 'web'), path.join(root, 'workspace', 'main', 'web'), 'mientras tanto sigue funcionando');
  migrateLayout(root);
  assert.deepEqual(oldWorkspaces(root), []);
  const m = readRaw(root);
  assert.equal(m.runtime, 'workspace');
  assert.deepEqual(m.assistants, ['claude', 'codex']);
  assert.deepEqual(m.rules, ['semver', 'conventional-commits']);
  assert.deepEqual(m.repos.map((r) => [r.name, r.source]), [['api', 'github:org/api'], ['web', 'workspace/web'], ['api-pagos', 'github:org/api'], ['web-pagos', 'workspace/web-pagos'], ['pagos', 'workspace/pagos']]);
  assert.equal(read('workspace/web/README.md'), '# workspace/main/web\n');
  assert.equal(read('workspace/pagos/README.md'), '# workspace/pagos/pagos\n', 'la app se llama igual que su workspace');
  assert.equal(read('workspace/web-pagos/README.md'), '# workspace/pagos/web\n');
  assert.equal(read('workspace/api-pagos/README.md'), '# workspace/pagos/api\n', 'la copia heredada tenía commits sin subir');
  assert.equal(read('workspace/.claude/settings.local.json'), '{"mio":1}');
  assert.equal(read('manifest/uses/boton.yaml'), 'to: workspace/web/src/boton.js\notra: workspace/main/webs\nmas: [workspace/pagos/web/x.js]\n');
  assert.ok(!fs.existsSync(path.join(root, 'workspace', 'main')) && !fs.existsSync(path.join(root, 'manifest', 'workspaces')) && !fs.existsSync(path.join(root, 'manifest', 'workspaces.yaml')));
  assert.match(read('workspace/AGENTS.md'), /# Tienda/);
  assert.ok(fs.readdirSync(path.join(root, '.necodemicon', 'cache', 'papelera')).some((f) => /workspace-pagos$/.test(f)), 'lo generado va a la papelera');
  assert.deepEqual([layoutInfo(root).needed, migrateLayout(root).moved], [false, 0]);
});

test('con algo en medio o con worktrees no se mueve ninguna app', () => {
  const { root, w } = v26();
  w('workspace/web/otra.txt', '1');
  assert.match(layoutInfo(root).blocked.join(), /workspace\/web ya existe/);
  assert.equal(migrateLayout(root).moved, 0);
  assert.ok(fs.existsSync(path.join(root, 'workspace', 'main', 'web', 'README.md')) && fs.existsSync(path.join(root, 'workspace', 'pagos', 'pagos')));
  const other = v26();
  other.w('workspace/main/worktrees/T-1/web/x', '1');
  assert.match(layoutInfo(other.root).blocked.join(), /worktrees/);
  assert.equal(layoutInfo(other.root).needed, false);
});
