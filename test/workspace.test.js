// Workspace: CHANGELOG (Keep a Changelog), TODOs del código y el resumen de cada app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { initProject, loadManifest, ROOT_WS } from '../src/manifest.js';
import { newApp } from '../src/apps.js';
import { appList, appSummary, changelogTemplate, createChangelog, linkDocs, parseChangelog, semver, todos } from '../src/workspace.js';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-ws-home-'));
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const g = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8', env }).stdout.trim();
for (const k of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL']) process.env[k] = env[k];

const SAMPLE = `# Changelog

Todos los cambios de la web.

## [Unreleased]
### Added
- Exportar pedidos a CSV.

## [1.2.0] - 2026-12-10
### Añadido
- Filtros por estado
  y por fecha.
### Corregido
- El total suma el envío.

## [1.1.1] - 2026-11-28 [YANKED]
### Fixed
- Arreglo rápido.

## [1.1.0] - 2026-11-01
### Mejoras
- Algo que no es un tipo del formato.

[Unreleased]: https://github.com/o/web/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/o/web/compare/v1.1.1...v1.2.0
`;

test('changelog: versiones, tipos en inglés y español, retiradas, saltos y avisos', () => {
  const c = parseChangelog(SAMPLE);
  assert.equal(c.title, 'Changelog');
  assert.deepEqual(c.versions.map((v) => v.version), ['Unreleased', '1.2.0', '1.1.1', '1.1.0']);
  const [next, v12, v111, v110] = c.versions;
  assert.equal(next.unreleased, true);
  assert.equal(next.url, 'https://github.com/o/web/compare/v1.2.0...HEAD', 'los enlaces de abajo van a su versión');
  assert.deepEqual(v12.sections.map((s) => s.type), ['added', 'fixed'], 'los nombres en español cuentan');
  assert.equal(v12.sections[0].items[0], 'Filtros por estado y por fecha.', 'las líneas que siguen se unen al cambio');
  assert.equal(v12.date, '2026-12-10');
  assert.equal(v12.bump, 'minor');
  assert.equal(v111.yanked, true);
  assert.equal(v111.bump, 'patch');
  assert.equal(v110.sections[0].type, 'other');
  assert.ok(c.warnings.some((w) => /Mejoras/.test(w)), 'avisa del tipo que no es del formato');
  assert.deepEqual(semver('2.0.0-beta.1'), [2, 0, 0, 'beta.1']);
  const empty = parseChangelog(changelogTemplate('web'));
  assert.deepEqual(empty.versions.map((v) => v.version), ['Unreleased']);
  assert.deepEqual(empty.warnings, [], 'la plantilla sigue el formato');
});

test('workspace: apps, resumen, CHANGELOG nuevo, docs relacionadas y TODOs', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-ws-'));
  g(root, 'init', '-q');
  initProject(root, { name: 'tienda', assistants: ['opencode'] });
  newApp(root, ROOT_WS, { name: 'web' });
  const dir = path.join(root, 'workspace', 'main', 'web');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'app.js'), [
    '// TODO: validar el código postal',
    "const TODO = 'no es un comentario';",
    '  // FIXME(ana): falla con otro huso horario',
    '/* HACK: el backend devuelve 200 con error */',
    '# NOTE no cuenta sin dos puntos? sí cuenta',
  ].join('\n'));
  fs.mkdirSync(path.join(dir, 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules', 'x', 'i.js'), '// TODO: no se mira\n');

  const apps = appList(root, ROOT_WS);
  assert.deepEqual(apps.map((a) => a.id), ['project', 'web'], 'el proyecto va primero');
  const web = await appSummary(root, apps[1]);
  assert.equal(web.path, 'workspace/main/web');
  assert.equal(web.git, true);
  assert.equal(web.changes, 2, 'cuenta los ficheros nuevos uno a uno (también dentro de carpetas nuevas)');
  assert.equal(web.changelog, null);

  const file = createChangelog(root, ROOT_WS, 'web');
  assert.equal(file, 'workspace/main/web/CHANGELOG.md');
  assert.throws(() => createChangelog(root, ROOT_WS, 'web'), /ya tiene CHANGELOG/);
  assert.equal((await appSummary(root, apps[1])).changelog, 'CHANGELOG.md');

  linkDocs(root, ROOT_WS, 'web', 'docs/web');
  assert.equal(loadManifest(root).repos.find((r) => r.name === 'web').docs, 'docs/web');
  linkDocs(root, ROOT_WS, 'web', null);
  assert.equal(loadManifest(root).repos.find((r) => r.name === 'web').docs, undefined);

  const t = todos(root, ROOT_WS, { app: 'web' });
  assert.deepEqual(t.items.map((x) => [x.kind, x.line]), [['TODO', 1], ['FIXME', 3], ['HACK', 4], ['NOTE', 5]]);
  assert.equal(t.items[1].author, 'ana');
  assert.equal(t.items[0].path, 'workspace/main/web/src/app.js');
  assert.equal(t.items[0].text, 'validar el código postal');
  assert.ok(!t.items.some((x) => x.path.includes('node_modules')), 'se salta las dependencias');
  assert.equal(t.kinds.TODO, 1);
  assert.deepEqual(todos(root, ROOT_WS).items.map((x) => x.app), ['web', 'web', 'web', 'web'], 'los de una app no salen otra vez en el proyecto');
});
