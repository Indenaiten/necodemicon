// Pasar un proyecto de versiones anteriores a la estructura actual sin perder nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT_WS, configName, findProjectRoot, listWorkspaces, loadManifest, plannerDir, readRaw, runtimeDir } from '../src/manifest.js';
import { layoutInfo, migrateLayout } from '../src/layout.js';
import { repoDir } from '../src/repos.js';

const g = (cwd, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }).stdout.trim();
function old() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-layout-')), w = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
  w('.necodemicon/manifest.yaml', 'name: Viejo\nassistants: [claude]\nruntime: runtimes/{workspace}\ngitignore: auto\nmarketplace: [builtin]\nrepos:\n  - { name: api, source: github:org/api, mode: clone }\n  - { name: web, source: workspace/web, mode: local }\n  - { name: lib, source: packages/lib, mode: local }\n');
  w('.necodemicon/workspaces/pagos/manifest.yaml', 'extends: root\nrepos: []\n');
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
  assert.deepEqual(listWorkspaces(root), [ROOT_WS, 'pagos']);
  assert.equal(plannerDir(root), path.join(root, 'planner'));
  assert.ok(fs.existsSync(path.join(root, 'planner', 'issues', 'VIE-1.md')));
  for (const f of ['manifest/profile.yaml', 'manifest/resources/rules/mia.md', '.necodemicon/memory/hechos/a.md', '.necodemicon/sessions/1.json', 'workspace/main/api/README.md', 'workspace/main/web/README.md', 'packages/lib/README.md', 'workspace/main/CLAUDE.md']) assert.ok(fs.existsSync(path.join(root, f)), f);
  assert.ok(!fs.existsSync(path.join(root, 'runtimes')) && !fs.existsSync(path.join(root, '.necodemicon', 'manifest.yaml')));
  assert.equal(runtimeDir(root, loadManifest(root)), path.join(root, 'workspace', 'main'));
  assert.equal(readRaw(root).repos.find((x) => x.name === 'web').source, 'workspace/main/web');
  assert.equal(repoDir(root, ROOT_WS, 'api'), path.join(root, 'workspace', 'main', 'api'));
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
  assert.ok(fs.existsSync(path.join(root, 'workspace', 'main', 'api')), 'las apps sí se llevan a su sitio');
});
