// Ayuda de la action de release (.github/workflows/release.yml), que publica al subir a main:
//   node scripts/release.mjs plan              versión que toca (key=value para $GITHUB_OUTPUT; resumen en stderr)
//   node scripts/release.mjs notes             notas de la release de GitHub, en Markdown
//   node scripts/release.mjs stamp <dir> <ver> escribe la versión en el paquete de <dir> y su build.json
// Se puede probar en local: `node scripts/release.mjs plan` dice qué versión saldría al mergear a main.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseVersion, planRelease, releaseNotes } from '../src/release.js';

const [cmd, ...args] = process.argv.slice(2);
const dir = process.cwd();
const fail = (msg) => { console.error(msg); process.exit(1); };

if (cmd === 'plan') {
  const p = planRelease(dir);
  if (p.skip) {
    console.error(`Nada que publicar: no hay commits nuevos desde ${p.last || 'el principio'}.`);
    console.log('skip=true');
  } else {
    console.error(p.tagged ? `HEAD ya es ${p.tag}: se vuelve a publicar.` : `${p.last || 'Sin tags'} → ${p.tag} (${p.commits.length} commits)`);
    console.log(['skip=false', `version=${p.version}`, `tag=${p.tag}`, `tagged=${p.tagged}`, `last=${p.last || ''}`].join('\n'));
  }
} else if (cmd === 'notes') {
  const p = planRelease(dir);
  if (p.skip) fail('No hay nada que publicar');
  process.stdout.write(releaseNotes(p, { repo: process.env.GITHUB_REPOSITORY || undefined }));
} else if (cmd === 'stamp') {
  const [out, version] = args;
  if (!out || !parseVersion(version)) fail('Uso: node scripts/release.mjs stamp <carpeta> <X.Y.Z>');
  const json = (f, fn) => { const p = path.join(out, f); if (!fs.existsSync(p)) return; const d = JSON.parse(fs.readFileSync(p, 'utf8')); fn(d); fs.writeFileSync(p, `${JSON.stringify(d, null, 2)}\n`); };
  json('package.json', (d) => { d.version = version; });
  json('package-lock.json', (d) => { d.version = version; if (d.packages?.['']) d.packages[''].version = version; });
  const vf = path.join(out, 'src', 'version.js');
  const src = fs.readFileSync(vf, 'utf8');
  if (!/^const STAMPED = '[^']*';$/m.test(src)) fail('src/version.js no tiene la línea STAMPED');
  fs.writeFileSync(vf, src.replace(/^const STAMPED = '[^']*';$/m, `const STAMPED = '${version}';`));
  const sha = process.env.GITHUB_SHA || spawnSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).stdout.trim();
  fs.writeFileSync(path.join(out, 'build.json'), `${JSON.stringify({ version, sha, date: new Date().toISOString().replace(/\.\d+Z$/, 'Z') })}\n`);
  console.error(`Paquete de ${out} con la versión ${version} (${sha.slice(0, 7)})`);
} else {
  fail('Uso: node scripts/release.mjs plan | notes | stamp <carpeta> <X.Y.Z>');
}
