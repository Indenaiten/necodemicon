// Versiones y publicación: la versión sale de los commits desde el último tag, y la action la estampa en el paquete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { compareVersions, nextVersion, parseCommit, planRelease, releaseNotes } from '../src/release.js';
import { buildChangelog } from '../src/changelog.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const g = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8' }).trim();
function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-release-'));
  g(dir, 'init', '-q', '-b', 'main');
  return dir;
}
const commit = (dir, msg) => { fs.appendFileSync(path.join(dir, 'f.txt'), `${msg}\n`); g(dir, 'add', '.'); g(dir, 'commit', '-qm', msg); };
const c = (subject, body = '') => parseCommit({ hash: '0123456789abcdef', subject, body });

test('la versión siguiente sale del tipo de los commits', () => {
  assert.equal(nextVersion('2.0.3', [c('fix: algo'), c('docs: más')]), '2.0.4');
  assert.equal(nextVersion('2.0.3', [c('fix: algo'), c('feat(cli): nuevo')]), '2.1.0');
  assert.equal(nextVersion('2.0.3', [c('feat!: cambia la API')]), '3.0.0');
  assert.equal(nextVersion('2.0.3', [c('refactor: otra', 'BREAKING CHANGE: ya no existe X')]), '3.0.0');
  assert.equal(nextVersion('2.0.3', [c('chore: lo que sea')]), '2.0.4', 'cualquier cambio publica al menos un parche');
  assert.equal(nextVersion('2.0.3', [c('fix: algo', 'Release-As: 4.0.0')]), '4.0.0', 'Release-As la fija a mano');
  assert.equal(nextVersion('2.0.3', [c('fix: algo', 'Release-As: 1.0.0')]), '2.0.4', 'pero nunca hacia atrás');
  assert.equal(nextVersion(null, [c('feat: primera')]), '1.0.0');
  assert.ok(compareVersions('v2.10.0', '2.9.9') > 0);
  assert.equal(c('fix: algo', 'Release-As: 4.0.0\nCo-Authored-By: X <x@x>').body, '', 'los pies no son parte del cuerpo');
});

test('plan de la release: desde el último tag, sin tags y con HEAD ya publicada', () => {
  const dir = repo();
  commit(dir, 'feat: primera cosa');
  assert.deepEqual(['skip', 'version', 'tagged'].map((k) => planRelease(dir)[k]), [undefined, '1.0.0', false], 'sin tags empieza en 1.0.0');
  g(dir, 'tag', '-a', 'v1.0.0', '-m', 'v1.0.0');
  const again = planRelease(dir);
  assert.deepEqual([again.version, again.tagged, again.last], ['1.0.0', true, null], 'HEAD con su tag: se vuelve a publicar la misma');
  commit(dir, 'fix: un arreglo');
  g(dir, 'tag', 'v0.9.0-beta');
  let p = planRelease(dir);
  assert.deepEqual([p.version, p.tag, p.last, p.commits.length], ['1.0.1', 'v1.0.1', 'v1.0.0', 1], 'ignora los tags que no son X.Y.Z');
  commit(dir, 'feat(dashboard): algo nuevo');
  g(dir, 'checkout', '-q', '-b', 'develop');
  commit(dir, 'fix: en develop');
  g(dir, 'checkout', '-q', 'main');
  g(dir, 'merge', '-q', '--no-ff', 'develop', '-m', 'Merge branch develop');
  p = planRelease(dir);
  assert.deepEqual([p.version, p.commits.length], ['1.1.0', 3], 'el merge no cuenta, sus commits sí');
  g(dir, 'tag', '-a', 'v1.1.0', '-m', 'v1.1.0');
  p = planRelease(dir);
  assert.deepEqual([p.version, p.tagged, p.last, p.commits.length], ['1.1.0', true, 'v1.0.0', 3], 'relanzar la action retoma el tag');
  const notes = releaseNotes(p, { repo: 'org/neco' });
  assert.match(notes, /## Novedades\n\n- \*\*dashboard\*\*: algo nuevo \([0-9a-f]{7}\)/);
  assert.match(notes, /## Arreglos\n\n- un arreglo .*\n- en develop/);
  assert.match(notes, /compare\/v1\.0\.0\.\.\.v1\.1\.0/);
  assert.match(notes, /pnpm add -g github:org\/neco#release/);
  assert.doesNotMatch(notes, /Merge branch/);

  // Un merge sin commits nuevos desde el último tag no publica nada.
  const other = repo();
  commit(other, 'feat: a');
  g(other, 'checkout', '-q', '-b', 'develop');
  commit(other, 'fix: b');
  g(other, 'tag', 'v1.0.0');
  g(other, 'checkout', '-q', 'main');
  g(other, 'merge', '-q', '--no-ff', 'develop', '-m', 'Merge branch develop');
  assert.deepEqual(planRelease(other), { skip: true, last: 'v1.0.0' });
});

test('el paquete de la rama release lleva la versión estampada', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-stamp-'));
  fs.mkdirSync(path.join(out, 'src'));
  for (const f of ['package.json', 'package-lock.json', 'src/version.js']) fs.copyFileSync(path.join(ROOT, f), path.join(out, f));
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'release.mjs'), 'stamp', out, '2.1.0'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, GITHUB_SHA: 'abc1234def' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'package.json'), 'utf8')).version, '2.1.0');
  const lock = JSON.parse(fs.readFileSync(path.join(out, 'package-lock.json'), 'utf8'));
  assert.deepEqual([lock.version, lock.packages[''].version], ['2.1.0', '2.1.0']);
  const build = JSON.parse(fs.readFileSync(path.join(out, 'build.json'), 'utf8'));
  assert.deepEqual([build.version, build.sha], ['2.1.0', 'abc1234def']);
  // Instalada (sin .git) la versión es la estampada.
  const { VERSION } = await import(pathToFileURL(path.join(out, 'src', 'version.js')).href);
  assert.equal(VERSION, '2.1.0');
  assert.equal(spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'release.mjs'), 'stamp', out, 'v2'], { encoding: 'utf8' }).status, 1);
});

test('novedades: lo posterior al último tag lleva la versión que le tocará y se marca sin publicar', () => {
  const dir = repo();
  commit(dir, 'feat: primera');
  g(dir, 'tag', 'v1.0.0');
  commit(dir, 'fix: arreglo');
  const ch = buildChangelog(dir, '0.0.0-development');
  assert.deepEqual(ch.releases.map((r) => [r.version, !!r.unreleased]), [['1.0.1', true], ['1.0.0', false]]);
  commit(dir, 'feat: otra');
  assert.equal(buildChangelog(dir, '1.0.0-2-gabcdef0').releases[0].version, '1.1.0');
  g(dir, 'tag', 'v1.1.0');
  assert.deepEqual(buildChangelog(dir, '1.1.0').releases.map((r) => [r.version, !!r.unreleased]), [['1.1.0', false], ['1.0.0', false]]);
});
