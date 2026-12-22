// Scripts: los comandos que ya tiene cada app (package.json, Makefile, justfile, Taskfile, composer, deno, la carpeta
// scripts/ y los habituales de Cargo, Go, Maven y Gradle), y los propios del proyecto (manifiesto root, `scripts:`).
// No se ejecutan aquí: el dashboard los abre en una terminal integrada, donde se ven y se paran como cualquier otro.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { NecoError, exists, readText } from './util.js';
import { readRaw, updateRaw, ROOT_WS } from './manifest.js';
import { appList } from './workspace.js';

const WIN = process.platform === 'win32';
const posix = (p) => p.split(path.sep).join('/');

/** De qué va un script por su nombre: para agruparlos y saber si se queda en marcha (dev, watch…). */
const KINDS = [
  ['dev', /^(dev|start|serve|watch|preview|storybook)(\b|[:_-])|[:_-](dev|watch|serve)$/i],
  ['test', /^(test|spec|e2e|coverage|vitest|jest|playwright)(\b|[:_-])|[:_-](test|e2e)$/i],
  ['build', /^(build|compile|bundle|dist|package)(\b|[:_-])|[:_-]build$/i],
  ['lint', /^(lint|format|fmt|prettier|eslint|check|typecheck|tsc|stylelint)(\b|[:_-])/i],
  ['db', /^(db|migrate|migration|seed|prisma|drizzle)(\b|[:_-])/i],
  ['deploy', /^(deploy|release|publish|ship)(\b|[:_-])/i],
];
export const kindOf = (name) => (KINDS.find(([, re]) => re.test(name)) || ['other'])[0];
const LONG = /^(dev|start|serve|watch|preview|storybook)(\b|[:_-])|[:_-](dev|watch|serve)$|--watch\b|\bnodemon\b|\bvite(\s|$)(?!build)/i;

// Los ganchos del ciclo de vida de npm no se lanzan a mano.
const NPM_HOOKS = /^(pre|post)?(install|prepare|publish|prepublishOnly|prepack|postpack|uninstall|version|shrinkwrap)$/;

/** El gestor de paquetes que usa una carpeta: lo dice su package.json o su lockfile. */
export function runnerOf(dir, pkg) {
  const pm = String(pkg.packageManager || '').split('@')[0];
  if (['pnpm', 'yarn', 'bun', 'npm'].includes(pm)) return pm;
  if (exists(path.join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (exists(path.join(dir, 'yarn.lock'))) return 'yarn';
  if (exists(path.join(dir, 'bun.lockb')) || exists(path.join(dir, 'bun.lock'))) return 'bun';
  return 'npm';
}
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
// JSONC (deno.jsonc): sin comentarios ni comas finales.
const jsonc = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s || '').replace(/,(\s*[}\]])/g, '$1')); } catch { return null; } };

function fromPackage(dir) {
  const pkg = json(path.join(dir, 'package.json'));
  if (!pkg?.scripts || typeof pkg.scripts !== 'object') return null;
  const run = runnerOf(dir, pkg), names = Object.keys(pkg.scripts);
  const list = names.filter((n) => !NPM_HOOKS.test(n) && !(/^(pre|post)./.test(n) && names.includes(n.replace(/^(pre|post)/, ''))))
    .map((n) => ({ name: n, command: run === 'yarn' ? `yarn ${n}` : `${run} run ${n}`, detail: String(pkg.scripts[n]) }));
  return { source: 'package.json', tool: run, list };
}

function fromMake(dir) {
  const file = ['Makefile', 'makefile', 'GNUmakefile'].map((f) => path.join(dir, f)).find(exists);
  if (!file) return null;
  const seen = new Set(), list = [];
  for (const line of readText(file, '').split(/\r?\n/)) {
    // objetivo: [dependencias] [## descripción] — sin variables (:=), sin patrones (%) ni objetivos especiales (.PHONY)
    const m = /^([A-Za-z0-9][\w./-]*)\s*:(?![:=])([^#]*)(?:##\s*(.*))?$/.exec(line);
    if (!m || seen.has(m[1]) || m[1].includes('%')) continue;
    seen.add(m[1]);
    list.push({ name: m[1], command: `make ${m[1]}`, description: (m[3] || '').trim() });
  }
  return { source: path.basename(file), tool: 'make', list };
}

function fromJust(dir) {
  const file = ['justfile', 'Justfile', '.justfile'].map((f) => path.join(dir, f)).find(exists);
  if (!file) return null;
  const list = [];
  let comment = '';
  for (const line of readText(file, '').split(/\r?\n/)) {
    if (/^#(?!!)/.test(line)) { comment = line.replace(/^#\s?/, '').trim(); continue; }
    const m = /^@?([A-Za-z_][\w-]*)((?:\s[^:]*)?):(?!=)/.exec(line);
    if (m && !/^(set|alias|import|export|mod)$/.test(m[1])) list.push({ name: m[1], command: `just ${m[1]}`, description: comment, args: m[2].trim() || undefined });
    if (!/^\s/.test(line)) comment = '';
  }
  return { source: path.basename(file), tool: 'just', list: list.filter((x) => !x.name.startsWith('_')) };
}

function fromTaskfile(dir) {
  const file = ['Taskfile.yml', 'Taskfile.yaml', 'taskfile.yml', 'taskfile.yaml'].map((f) => path.join(dir, f)).find(exists);
  if (!file) return null;
  let doc;
  try { doc = YAML.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  const tasks = doc?.tasks && typeof doc.tasks === 'object' ? doc.tasks : {};
  return { source: path.basename(file), tool: 'task', list: Object.entries(tasks).filter(([, t]) => !t?.internal).map(([n, t]) => ({ name: n, command: `task ${n}`, description: String(t?.desc || t?.summary || '') })) };
}

function fromComposer(dir) {
  const c = json(path.join(dir, 'composer.json'));
  if (!c?.scripts) return null;
  return { source: 'composer.json', tool: 'composer', list: Object.entries(c.scripts).filter(([n]) => !/^(pre|post)-/.test(n)).map(([n, v]) => ({ name: n, command: `composer run-script ${n}`, detail: [].concat(v).join(' && '), description: String(c['scripts-descriptions']?.[n] || '') })) };
}

function fromDeno(dir) {
  const file = ['deno.json', 'deno.jsonc'].map((f) => path.join(dir, f)).find(exists);
  const d = file && jsonc(file);
  if (!d?.tasks) return null;
  return { source: path.basename(file), tool: 'deno', list: Object.entries(d.tasks).map(([n, v]) => ({ name: n, command: `deno task ${n}`, detail: typeof v === 'string' ? v : String(v?.command || ''), description: String(v?.description || '') })) };
}

/** Los de siempre de cada lenguaje, cuando la app no trae los suyos. */
function fromToolchain(dir) {
  const gradlew = WIN ? '.\\gradlew.bat' : './gradlew';
  const sets = [
    ['Cargo.toml', 'cargo', [['run', 'cargo run'], ['build', 'cargo build --release'], ['test', 'cargo test'], ['lint', 'cargo clippy'], ['fmt', 'cargo fmt']]],
    ['go.mod', 'go', [['run', 'go run .'], ['build', 'go build ./...'], ['test', 'go test ./...'], ['vet', 'go vet ./...']]],
    ['pom.xml', 'mvn', [['package', 'mvn package'], ['test', 'mvn test'], ['clean', 'mvn clean'], ...(/spring-boot/.test(readText(path.join(dir, 'pom.xml'), '')) ? [['run', 'mvn spring-boot:run']] : [])]],
    [exists(path.join(dir, 'build.gradle.kts')) ? 'build.gradle.kts' : 'build.gradle', 'gradle', [['build', `${exists(path.join(dir, WIN ? 'gradlew.bat' : 'gradlew')) ? gradlew : 'gradle'} build`], ['test', `${exists(path.join(dir, WIN ? 'gradlew.bat' : 'gradlew')) ? gradlew : 'gradle'} test`], ['run', `${exists(path.join(dir, WIN ? 'gradlew.bat' : 'gradlew')) ? gradlew : 'gradle'} run`]]],
  ];
  return sets.filter(([f]) => exists(path.join(dir, f))).map(([f, tool, cmds]) => ({ source: f, tool, list: cmds.map(([n, c]) => ({ name: n, command: c })) }));
}

const RUN_FILE = {
  '.sh': (f) => `bash ${f}`, '.mjs': (f) => `node ${f}`, '.js': (f) => `node ${f}`, '.cjs': (f) => `node ${f}`,
  '.ts': (f) => `npx tsx ${f}`, '.py': (f) => `${WIN ? 'python' : 'python3'} ${f}`,
  '.ps1': (f) => (WIN ? `powershell -NoProfile -ExecutionPolicy Bypass -File ${f}` : `pwsh -File ${f}`),
  ...(WIN ? { '.cmd': (f) => `.\\${f.replace(/\//g, '\\')}`, '.bat': (f) => `.\\${f.replace(/\//g, '\\')}` } : {}),
};
/** La primera línea de comentario del fichero, como descripción. */
function headComment(file) {
  let txt = '';
  try { const fd = fs.openSync(file, 'r'); const b = Buffer.alloc(1024); const n = fs.readSync(fd, b, 0, 1024, 0); fs.closeSync(fd); txt = b.subarray(0, n).toString('utf8'); } catch { return ''; }
  for (const l of txt.split(/\r?\n/)) {
    if (/^#!/.test(l) || !l.trim() || /^\s*(@echo|set -|'use strict'|"use strict"|import |from |param\s*\()/.test(l)) continue;
    const m = /^\s*(?:#|\/\/|::|rem\s|REM\s|--)\s*(.+)$/.exec(l);
    return m ? m[1].replace(/\s*\*\/\s*$/, '').trim().slice(0, 160) : '';
  }
  return '';
}
function fromFolder(dir) {
  const out = [];
  for (const folder of ['scripts']) {
    const d = path.join(dir, folder);
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name); } catch { continue; }
    const list = names.filter((n) => RUN_FILE[path.extname(n).toLowerCase()]).sort().map((n) => {
      const rel = `${folder}/${n}`;
      return { name: n, command: RUN_FILE[path.extname(n).toLowerCase()](rel), description: headComment(path.join(d, n)) };
    });
    if (list.length) out.push({ source: `${folder}/`, tool: 'file', list });
  }
  return out;
}

const finish = (list) => list.map((s) => ({ ...s, kind: kindOf(s.name), long: LONG.test(s.name) || LONG.test(s.detail || '') }));

/** Los comandos de una carpeta, agrupados por de dónde salen. */
export function scriptsIn(dir) {
  if (!exists(dir)) return [];
  const own = [fromPackage(dir), fromMake(dir), fromJust(dir), fromTaskfile(dir), fromComposer(dir), fromDeno(dir)].filter((g) => g?.list.length);
  const tool = own.length ? [] : fromToolchain(dir);
  return [...own, ...tool, ...fromFolder(dir)].map((g) => ({ ...g, list: finish(g.list) }));
}

/* ---------- los propios del proyecto ---------- */
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} _.:-]{0,59}$/u;
export function customScripts(root) {
  const list = readRaw(root, ROOT_WS).scripts;
  return Array.isArray(list) ? list.filter((s) => s && typeof s.name === 'string' && typeof s.command === 'string') : [];
}
export function saveCustom(root, { name, command, dir = '', description = '', secrets = false, previous }) {
  name = String(name || '').trim(); command = String(command || '').trim(); dir = String(dir || '').trim().replace(/\\/g, '/').replace(/^\.\/?|\/+$/g, '');
  if (!NAME.test(name)) throw new NecoError('Ponle un nombre corto (letras, números, espacios, - _ . :)');
  if (!command) throw new NecoError('Falta el comando');
  if (/\r|\n/.test(command)) throw new NecoError('Un solo comando por script: si son varios, únelos con && (o usa un fichero en scripts/)');
  if (dir && (path.isAbsolute(dir) || dir.split('/').includes('..'))) throw new NecoError('La carpeta va relativa al proyecto, sin salir de él');
  if (dir && !exists(path.join(root, dir))) throw new NecoError(`No existe la carpeta ${dir}`);
  updateRaw(root, ROOT_WS, (m) => {
    const list = Array.isArray(m.scripts) ? m.scripts : [];
    const at = list.findIndex((s) => s?.name === (previous || name));
    if (list.some((s, i) => s?.name === name && i !== at)) throw new NecoError(`Ya hay un script «${name}»`);
    const item = { name, command, ...(dir ? { dir } : {}), ...(description ? { description: String(description).trim() } : {}), ...(secrets ? { secrets: true } : {}) };
    if (at >= 0) list[at] = item; else list.push(item);
    m.scripts = list;
  });
  return { name };
}
export function removeCustom(root, name) {
  updateRaw(root, ROOT_WS, (m) => {
    m.scripts = (Array.isArray(m.scripts) ? m.scripts : []).filter((s) => s?.name !== name);
    if (!m.scripts.length) delete m.scripts;
  });
}

/** Todo: los del proyecto, los de la raíz y los de cada app del workspace (la carpeta relativa, para abrir la terminal ahí). */
export function listScripts(root, ws = ROOT_WS) {
  const apps = (() => { try { return appList(root, ws); } catch { return appList(root, ROOT_WS); } })();
  const places = apps.map((a) => ({ id: a.id, name: a.name, project: !!a.project, dir: posix(path.relative(root, a.dir)), exists: exists(a.dir) }))
    .filter((p) => p.exists).map((p) => ({ ...p, groups: scriptsIn(path.join(root, p.dir)) }));
  const custom = finish(customScripts(root).map((s) => ({ ...s, custom: true })));
  return { custom, places: places.filter((p) => p.groups.length || p.project) };
}
