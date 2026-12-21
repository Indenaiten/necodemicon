// Versiones de Necodemicon a partir de los commits (Conventional Commits) y de los tags vX.Y.Z. Lo usan la action
// que publica al subir a main (scripts/release.mjs), las novedades (changelog.js) y la versión de una copia del
// código fuente (version.js no, para no cargar nada: hace su propio `git describe`).
//
// Regla para la siguiente versión, con los commits desde el último tag:
//   «tipo!:» o «BREAKING CHANGE» en el cuerpo → mayor · feat → menor · cualquier otra cosa → parche.
//   Un pie «Release-As: X.Y.Z» en algún commit la fija a mano (si es mayor que la última).
import { spawnSync } from 'node:child_process';

const git = (dir, args) => {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error((r.stderr || `git ${args[0]}`).trim());
  return r.stdout;
};

/** «v2.1.0» o «2.1.0» → [2, 1, 0]; null si no es una versión X.Y.Z. */
export const parseVersion = (v) => { const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v ?? '').trim()); return m ? m.slice(1).map(Number) : null; };
export const compareVersions = (a, b) => { const x = parseVersion(a), y = parseVersion(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const highest = (list) => list.filter(parseVersion).sort(compareVersions).pop() ?? null;

const SKIP_BODY = /^(Co-Authored-By|Claude-Session|Signed-off-by|Neco-By|Neco-Agent|Release-As):/i;
/** Un commit con su tipo, ámbito y si rompe compatibilidad. */
export function parseCommit({ hash, date = null, author = null, subject = '', body = '' }) {
  const m = /^(\w+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/.exec(subject);
  return {
    full: hash, hash: hash.slice(0, 7), date, author,
    type: m ? m[1].toLowerCase() : 'other', scope: m?.[2] || null,
    breaking: !!m?.[3] || /^BREAKING[ -]CHANGE:/m.test(body),
    subject: m ? m[4] : subject,
    body: body.split('\n').filter((l) => l.trim() && !SKIP_BODY.test(l)).join('\n').trim(),
    releaseAs: /^Release-As:\s*v?(\d+\.\d+\.\d+)\s*$/mi.exec(body)?.[1] ?? null,
  };
}

/** Commits de `range` (sin los de merge), del más reciente al más antiguo. */
export function readCommits(dir, range = 'HEAD') {
  const SEP = '\u001f';
  return git(dir, ['log', '--no-merges', `--format=%H${SEP}%aI${SEP}%an${SEP}%s${SEP}%b%x1e`, range])
    .split('\u001e').map((r) => r.trim()).filter(Boolean)
    .map((r) => { const [hash, date, author, subject, body = ''] = r.split(SEP); return parseCommit({ hash, date, author, subject, body }); });
}

export function bumpOf(commits) {
  if (commits.some((c) => c.breaking)) return 'major';
  if (commits.some((c) => c.type === 'feat')) return 'minor';
  return 'patch';
}

/** La versión que toca después de `last` (sin «v») con estos commits. */
export function nextVersion(last, commits) {
  const forced = highest(commits.map((c) => c.releaseAs).filter((v) => v && (!last || compareVersions(v, last) > 0)));
  if (forced) return forced;
  if (!parseVersion(last)) return '1.0.0';
  const [major, minor, patch] = parseVersion(last), bump = bumpOf(commits);
  return bump === 'major' ? `${major + 1}.0.0` : bump === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
}

const tagsAt = (dir, args) => git(dir, ['tag', ...args, '--list', 'v*']).split('\n').map((t) => t.trim()).filter((t) => parseVersion(t));

/**
 * Qué publicar desde HEAD:
 *   { skip: true, last }                         si no hay commits nuevos desde el último tag;
 *   { version, tag, tagged, last, commits }      tagged: HEAD ya tiene su tag (se vuelve a publicar la misma).
 */
export function planRelease(dir) {
  const reachable = tagsAt(dir, ['--merged', 'HEAD']), here = highest(tagsAt(dir, ['--points-at', 'HEAD']));
  if (here) {
    const prev = highest(reachable.filter((t) => compareVersions(t, here) < 0));
    return { version: here.slice(1), tag: here, tagged: true, last: prev, commits: readCommits(dir, prev ? `${prev}..HEAD` : 'HEAD') };
  }
  const last = highest(reachable);
  const commits = readCommits(dir, last ? `${last}..HEAD` : 'HEAD');
  if (!commits.length) return { skip: true, last };
  const version = nextVersion(last?.slice(1), commits);
  return { version, tag: `v${version}`, tagged: false, last, commits };
}

const SECTIONS = [
  ['Cambios que rompen compatibilidad', (c) => c.breaking],
  ['Novedades', (c) => c.type === 'feat'],
  ['Arreglos', (c) => c.type === 'fix'],
  ['Otros cambios', () => true],
];
/** Notas de la release de GitHub, en Markdown. */
export function releaseNotes({ version, last, commits }, { repo = 'Indenaiten/necodemicon' } = {}) {
  const left = [...commits].reverse(), out = [];
  for (const [title, test] of SECTIONS) {
    const list = left.filter(test);
    if (!list.length) continue;
    for (const c of list) left.splice(left.indexOf(c), 1);
    const other = title === 'Otros cambios';
    const line = (c) => (other && c.type !== 'other' ? `${c.type}${c.scope ? `(${c.scope})` : ''}: ` : c.scope ? `**${c.scope}**: ` : '');
    out.push(`## ${title}\n\n${list.map((c) => `- ${line(c)}${c.subject} (${c.hash})`).join('\n')}`);
  }
  if (last) out.push(`Todos los cambios: https://github.com/${repo}/compare/${last}...v${version}`);
  out.push(`## Instalar o actualizar\n\n\`\`\`\npnpm add -g github:${repo}#release\n\`\`\`\n\nSi ya lo tienes: \`neco update\` (o el aviso del dashboard).`);
  return `${out.join('\n\n')}\n`;
}
