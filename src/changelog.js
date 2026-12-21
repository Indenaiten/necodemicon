// Novedades de Necodemicon: el historial de Git (Conventional Commits) agrupado por versión, de la más reciente
// a la más antigua. Una versión termina en su tag (vX.Y.Z, que pone la action al publicar desde main) o en el
// commit que la subía a mano («chore: versión X.Y.Z»); lo posterior a la última está sin publicar y lleva la
// versión que le tocará. Sin Git (la rama release) se usa changelog.json, que genera scripts/changelog.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PKG_ROOT } from './resources.js';
import { VERSION } from './version.js';
import { compareVersions, nextVersion, parseVersion, readCommits } from './release.js';

const FILE = path.join(PKG_ROOT, 'changelog.json');

const git = (dir, args) => {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(r.stderr || 'git');
  return r.stdout;
};

/** Construye el changelog desde el repositorio `dir`. Lanza si no hay Git o historial. */
export function buildChangelog(dir = PKG_ROOT, current = VERSION) {
  const tags = new Map();
  for (const line of git(dir, ['tag', '--list', 'v*', '--format=%(refname:short)%09%(*objectname)%09%(objectname)']).split('\n').filter(Boolean)) {
    const [name, peeled, obj] = line.split('\t');
    tags.set(peeled || obj, name.replace(/^v/, ''));
  }
  const commits = readCommits(dir, 'HEAD');
  const bumps = new Map();
  for (const line of git(dir, ['log', '--format=%H%x09%s', 'HEAD']).split('\n').filter(Boolean)) {
    const [h, subject] = line.split('\t');
    const m = /^chore(?:\([^)]*\))?:\s*(?:versión|version|release)\s+v?(\d+\.\d+\.\d+[\w.-]*)\s*$/i.exec(subject ?? '');
    if (m) bumps.set(h, m[1]);
  }
  const all = git(dir, ['log', '--format=%H', 'HEAD']).split('\n').filter(Boolean);
  const versionOf = new Map();
  let pending = [], last = null;
  for (const h of [...all].reverse()) {
    pending.push(h);
    const v = tags.get(h) ?? bumps.get(h);
    if (v) { for (const p of pending) versionOf.set(p, v); pending = []; last = v; }
  }
  // Lo que va después de la última versión: la que se le dará al publicarlo.
  const loose = new Set(pending), unpublished = commits.filter((c) => loose.has(c.full));
  const next = parseVersion(current) && (!parseVersion(last) || compareVersions(current, last) > 0) ? current : nextVersion(last, unpublished);
  for (const p of pending) versionOf.set(p, next);
  const byVersion = new Map();
  for (const c of commits) {
    const v = versionOf.get(c.full) ?? next;
    if (!byVersion.has(v)) byVersion.set(v, []);
    byVersion.get(v).push(c);
  }
  const releases = [...byVersion].map(([version, list]) => ({ version, date: list[0]?.date, ...(unpublished.length && version === next && list.some((c) => loose.has(c.full)) ? { unreleased: true } : {}), commits: list.map(({ full, releaseAs, ...c }) => c) }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return { version: current, generated: new Date().toISOString(), releases };
}

let cache = null;
/** Changelog de esta instalación: desde Git si se puede; si no, desde changelog.json. */
export function getChangelog({ refresh = false } = {}) {
  if (cache && !refresh) return cache;
  try { cache = { ...buildChangelog(), source: 'git' }; } catch {
    try { cache = { ...JSON.parse(fs.readFileSync(FILE, 'utf8')), version: VERSION, source: 'file' }; } catch { cache = { version: VERSION, releases: [], source: 'none' }; }
  }
  return cache;
}

export function writeChangelogFile() {
  const c = buildChangelog();
  fs.writeFileSync(FILE, JSON.stringify(c) + '\n');
  return c;
}
