import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [mode = 'summary', daysArg = '30'] = process.argv.slice(2);
const days = Number(daysArg);
if (!Number.isFinite(days) || days <= 0) { console.error('days debe ser un número positivo'); process.exit(2); }
const reposDir = path.join(process.env.NECO_RUNTIME || '.', 'repos');
const wanted = (process.env.NECO_CONFIG_REPOS || 'all').split(',').map((s) => s.trim()).filter(Boolean);
const repos = fs.existsSync(reposDir) ? fs.readdirSync(reposDir).filter((r) => wanted.includes('all') || wanted.includes(r)) : [];
if (!repos.length) { console.log('No hay repositorios descargados en el runtime.'); process.exit(0); }
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' }).stdout || '';
const since = `--since=${days}.days`;
const authors = new Map();
for (const r of repos) {
  const dir = path.join(reposDir, r);
  const log = git(dir, 'log', since, '--format=%an').split('\n').filter(Boolean);
  for (const a of log) authors.set(a, (authors.get(a) || 0) + 1);
  if (mode === 'summary') {
    const files = new Set(git(dir, 'log', since, '--name-only', '--format=').split('\n').filter(Boolean));
    console.log(`${r.padEnd(24)} ${String(log.length).padStart(5)} commits  ${String(new Set(log).size).padStart(3)} autores  ${String(files.size).padStart(5)} ficheros  (${days} días)`);
  }
}
if (mode === 'authors') for (const [a, n] of [...authors].sort((x, y) => y[1] - x[1])) console.log(`${String(n).padStart(5)}  ${a}`);
