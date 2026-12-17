// Novedades de Necodemicon: el historial de Git (Conventional Commits) agrupado por versión, de la más reciente
// a la más antigua. Una versión termina en su tag (vX.Y.Z) o en el commit que la sube («chore: versión X.Y.Z»);
// lo posterior a la última es la versión actual (src/version.js). Sin Git (instalado desde npm) se usa
// changelog.json, que genera `npm run setup` con scripts/changelog.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PKG_ROOT } from './resources.js';
import { VERSION } from './version.js';

const FILE = path.join(PKG_ROOT, 'changelog.json');
const SKIP_BODY = /^(Co-Authored-By|Claude-Session|Signed-off-by|Neco-By|Neco-Agent):/i;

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
  const SEP = '\u001f';
  const commits = git(dir, ['log', '--no-merges', `--format=%H${SEP}%aI${SEP}%an${SEP}%s${SEP}%b%x1e`, 'HEAD'])
    .split('\u001e').map((r) => r.trim()).filter(Boolean).map((r) => {
      const [hash, date, author, subject, body = ''] = r.split(SEP);
      const m = /^(\w+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/.exec(subject);
      return {
        full: hash, hash: hash.slice(0, 7), date, author,
        type: m ? m[1].toLowerCase() : 'other', scope: m?.[2] || null,
        breaking: !!m?.[3] || /BREAKING CHANGE/.test(body),
        subject: m ? m[4] : subject,
        body: body.split('\n').filter((l) => l.trim() && !SKIP_BODY.test(l)).join('\n').trim(),
      };
    });
  const bumps = new Map();
  for (const line of git(dir, ['log', '--format=%H%x09%s', 'HEAD']).split('\n').filter(Boolean)) {
    const [h, subject] = line.split('\t');
    const m = /^chore(?:\([^)]*\))?:\s*(?:versión|version|release)\s+v?(\d+\.\d+\.\d+[\w.-]*)\s*$/i.exec(subject ?? '');
    if (m) bumps.set(h, m[1]);
  }
  const all = git(dir, ['log', '--format=%H', 'HEAD']).split('\n').filter(Boolean);
  const versionOf = new Map();
  let pending = [];
  for (const h of [...all].reverse()) {
    pending.push(h);
    const v = tags.get(h) ?? bumps.get(h);
    if (v) { for (const p of pending) versionOf.set(p, v); pending = []; }
  }
  for (const p of pending) versionOf.set(p, current);
  const byVersion = new Map();
  for (const c of commits) {
    const v = versionOf.get(c.full) ?? current;
    if (!byVersion.has(v)) byVersion.set(v, []);
    byVersion.get(v).push(c);
  }
  const releases = [...byVersion].map(([version, list]) => ({ version, date: list[0]?.date, commits: list.map(({ full, ...c }) => c) }))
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
