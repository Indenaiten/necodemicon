// Versión de Necodemicon. La pone la action que publica desde main (scripts/release.mjs escribe STAMPED en la rama
// release); en una copia del código fuente se calcula con git a partir del último tag vX.Y.Z: «2.1.0», o
// «2.1.0-3-gabc1234» si hay 3 commits después.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const STAMPED = '0.0.0-development';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fromGit() {
  if (!fs.existsSync(path.join(ROOT, '.git'))) return null;
  const r = spawnSync('git', ['describe', '--tags', '--match', 'v[0-9]*.[0-9]*.[0-9]*', '--abbrev=7'], { cwd: ROOT, encoding: 'utf8', windowsHide: true, timeout: 5000 });
  const out = r.status === 0 ? r.stdout.trim() : '';
  return /^v\d+\.\d+\.\d+/.test(out) ? out.slice(1) : null;
}

export const VERSION = fromGit() ?? STAMPED;
