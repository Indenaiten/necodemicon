// Tecnologías: Node, Java, Python, Go… en este ordenador, con varias versiones a la vez y la que pide cada proyecto.
//
// Las instala mise (https://mise.jdx.dev), un gestor de versiones de código abierto que cubre todos los lenguajes en los
// tres sistemas. No toca lo que ya haya en el ordenador (un nvm, el Java de Oracle, el Python de la tienda): eso se
// enseña como «del sistema». Las versiones de mise se usan en todo lo que abre Necodemicon (terminales, asistentes,
// VS Code): su carpeta de accesos directos va delante en el PATH (necoEnv, en util.js) y cada uno mira en qué carpeta
// se ejecuta para saber qué versión toca. Si esa carpeta no pide ninguna, se usa la de siempre del sistema.
//
// Qué versión usa cada sitio, de más a menos cercano:
//   · la app: su mise.toml, o lo que ya tenga (.nvmrc, .java-version, .python-version, .tool-versions…)
//   · el proyecto: `runtimes:` del manifiesto, que se comparte con el equipo y se copia a mise.toml en la raíz
//   · este ordenador: la que se elija por defecto
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { NecoError, exists, listDir, miseData, necoEnv, readText, runtimeShims, which, writeText } from './util.js';
import { ROOT_WS, loadManifest, readRaw, runtimeDir, updateRaw } from './manifest.js';
import { repoFolder } from './repos.js';
import { detectTool } from './machine.js';
import { track } from './tasks.js';

const WIN = process.platform === 'win32';

/**
 * Lo que se puede instalar. `line`: cuántos números nombran una rama (Node 22, Python 3.12). `sys`: cómo se pregunta su
 * versión a la que haya en el sistema. `files`: ficheros que la fijan. `lts`: ramas con soporte largo.
 */
export const RUNTIMES = {
  node: { name: 'Node.js', group: 'lang', line: 1, about: 'JavaScript y TypeScript fuera del navegador, con npm.', sys: ['node', ['--version']], files: ['.nvmrc', '.node-version'], lts: (v) => Number(v) % 2 === 0, docs: 'https://nodejs.org/es' },
  java: { name: 'Java', group: 'lang', line: 1, about: 'El JDK, para Spring, Android y cualquier cosa de la JVM.', sys: ['java', ['-version']], files: ['.java-version', '.sdkmanrc'], lts: (v) => [8, 11, 17, 21, 25, 29].includes(Number(v)), docs: 'https://dev.java',
    vendors: [['temurin', 'Eclipse Temurin', 'La de la comunidad. Recomendada'], ['corretto', 'Amazon Corretto', 'La que usa AWS'], ['zulu', 'Azul Zulu', 'También para versiones antiguas'], ['microsoft', 'Microsoft', 'La que usa Azure'], ['liberica', 'BellSoft Liberica', 'La que recomienda Spring'], ['graalvm-community', 'GraalVM', 'Con compilación nativa'], ['openjdk', 'OpenJDK', 'La de referencia, sin soporte largo']] },
  python: { name: 'Python', group: 'lang', line: 2, about: 'Python 3 con pip. Lo usan la ciencia de datos y muchas herramientas de IA.', sys: WIN ? ['python', ['--version']] : ['python3', ['--version']], files: ['.python-version'], docs: 'https://www.python.org' },
  go: { name: 'Go', group: 'lang', line: 2, about: 'El lenguaje de Google para servicios y herramientas de consola.', sys: ['go', ['version']], files: ['.go-version'], docs: 'https://go.dev' },
  rust: { name: 'Rust', group: 'lang', line: 2, about: 'El compilador de Rust y Cargo.', sys: ['rustc', ['--version']], files: ['rust-toolchain'], docs: 'https://www.rust-lang.org/es', note: { windows: 'Necesita las Build Tools de Visual Studio para enlazar.' } },
  dotnet: { name: '.NET', group: 'lang', line: 1, about: 'El SDK de .NET, para C# y F#.', sys: ['dotnet', ['--version']], files: [], lts: (v) => Number(v) % 2 === 0, docs: 'https://dotnet.microsoft.com' },
  php: { name: 'PHP', group: 'lang', line: 2, about: 'PHP para Laravel, Symfony o WordPress.', sys: ['php', ['--version']], files: ['.php-version'], docs: 'https://www.php.net', not: 'windows', note: { linux: 'Se compila en tu ordenador: tarda y necesita un compilador de C.', macos: 'Se compila en tu ordenador: tarda y necesita las herramientas de Xcode.' } },
  ruby: { name: 'Ruby', group: 'lang', line: 2, about: 'Ruby con gem, para Rails y muchas herramientas.', sys: ['ruby', ['--version']], files: ['.ruby-version'], docs: 'https://www.ruby-lang.org/es' },
  kotlin: { name: 'Kotlin', group: 'lang', line: 2, about: 'El compilador de Kotlin. En un proyecto con Gradle no hace falta.', sys: ['kotlinc', ['-version']], files: [], docs: 'https://kotlinlang.org', needs: 'java' },
  scala: { name: 'Scala', group: 'lang', line: 2, about: 'El compilador de Scala.', sys: ['scala', ['-version']], files: [], docs: 'https://www.scala-lang.org', needs: 'java' },
  dart: { name: 'Dart', group: 'lang', line: 2, about: 'El lenguaje de Flutter, suelto.', sys: ['dart', ['--version']], files: [], docs: 'https://dart.dev' },
  flutter: { name: 'Flutter', group: 'lang', line: 2, about: 'Apps para móvil, web y escritorio. Ya trae Dart.', sys: ['flutter', ['--version']], files: [], docs: 'https://flutter.dev' },
  zig: { name: 'Zig', group: 'lang', line: 2, about: 'Lenguaje de sistemas, y compilador de C que cruza plataformas.', sys: ['zig', ['version']], files: ['.zig-version'], docs: 'https://ziglang.org' },
  bun: { name: 'Bun', group: 'js', line: 2, about: 'JavaScript muy rápido, con su gestor de paquetes y sus tests.', sys: ['bun', ['--version']], files: ['.bun-version'], docs: 'https://bun.sh' },
  deno: { name: 'Deno', group: 'js', line: 2, about: 'JavaScript y TypeScript con permisos y todo incluido.', sys: ['deno', ['--version']], files: ['.deno-version'], docs: 'https://deno.com' },
  pnpm: { name: 'pnpm', group: 'js', line: 1, about: 'Paquetes de Node.js, rápido y ahorrando disco.', sys: ['pnpm', ['--version']], files: [], docs: 'https://pnpm.io/es', needs: 'node' },
  yarn: { name: 'Yarn', group: 'js', line: 1, about: 'Paquetes de Node.js con workspaces.', sys: ['yarn', ['--version']], files: [], docs: 'https://yarnpkg.com', needs: 'node' },
  maven: { name: 'Maven', group: 'build', line: 2, about: 'Compila y empaqueta proyectos de Java.', sys: ['mvn', ['--version']], files: [], docs: 'https://maven.apache.org', needs: 'java' },
  gradle: { name: 'Gradle', group: 'build', line: 1, about: 'Compila proyectos de Java, Kotlin y Android.', sys: ['gradle', ['--version']], files: [], docs: 'https://gradle.org', needs: 'java' },
  uv: { name: 'uv', group: 'build', line: 2, about: 'Paquetes y entornos de Python, muy rápido.', sys: ['uv', ['--version']], files: [], docs: 'https://docs.astral.sh/uv' },
  poetry: { name: 'Poetry', group: 'build', line: 2, about: 'Dependencias y publicación de paquetes de Python.', sys: ['poetry', ['--version']], files: [], docs: 'https://python-poetry.org', needs: 'python' },
  terraform: { name: 'Terraform', group: 'infra', line: 2, about: 'Infraestructura descrita en ficheros.', sys: ['terraform', ['--version']], files: ['.terraform-version'], docs: 'https://developer.hashicorp.com/terraform' },
  opentofu: { name: 'OpenTofu', group: 'infra', line: 2, about: 'La versión libre de Terraform.', sys: ['tofu', ['--version']], files: ['.opentofu-version'], docs: 'https://opentofu.org' },
  kubectl: { name: 'kubectl', group: 'infra', line: 2, about: 'Gestiona clústeres de Kubernetes.', sys: ['kubectl', ['version', '--client']], files: [], docs: 'https://kubernetes.io/es/docs/reference/kubectl/' },
  helm: { name: 'Helm', group: 'infra', line: 1, about: 'Paquetes para Kubernetes.', sys: ['helm', ['version', '--short']], files: [], docs: 'https://helm.sh/es' },
};
export const RUNTIME_GROUPS = [['lang', 'Lenguajes'], ['js', 'JavaScript'], ['build', 'Compilar y paquetes'], ['infra', 'Infraestructura']];
const PLATFORM = WIN ? 'windows' : process.platform === 'darwin' ? 'macos' : 'linux';
const spec = (id) => { const t = Object.hasOwn(RUNTIMES, id) && RUNTIMES[id]; if (!t || t.not === PLATFORM) throw new NecoError(t ? `${t.name} no se puede instalar desde aquí en este sistema (${t.docs})` : `Tecnología desconocida: ${id}`); return t; };
const ids = () => Object.keys(RUNTIMES).filter((id) => RUNTIMES[id].not !== PLATFORM);
const VERSION = /^[A-Za-z0-9][\w.+-]{0,79}$/;
const okVersion = (v) => { if (!VERSION.test(String(v || ''))) throw new NecoError(`Versión no válida: ${v}`); return String(v); };

/* ---------- mise ---------- */
/** El programa mise, o null si no está instalado. */
export function miseExe() {
  const own = [path.join(os.homedir(), '.local', 'bin', WIN ? 'mise.exe' : 'mise'), WIN && path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'mise.exe')];
  return which('mise') || own.filter(Boolean).find(exists) || null;
}
function need() { const m = miseExe(); if (!m) throw Object.assign(new NecoError('Falta mise, el programa que instala las versiones. Instálalo desde Tecnologías, o con `neco runtimes setup`.'), { code: 'no-mise' }); return m; }
// Las lecturas se hacen desde la carpeta personal: un mise.toml en el que no se confía no estropea la lista.
function mise(args, { onOutput, timeout = 60e3, env = {} } = {}) {
  const exe = need();
  return new Promise((resolve) => {
    const child = spawn(exe, args, { cwd: os.homedir(), windowsHide: true, shell: WIN && /\.(cmd|bat)$/i.test(exe), stdio: ['ignore', 'pipe', 'pipe'], env: { ...necoEnv(), NO_COLOR: '1', MISE_YES: '1', ...env } });
    if (onOutput) track(child);
    let out = '', err = '';
    const timer = timeout && setTimeout(() => child.kill(), timeout);
    // Sobran las barras de progreso y el consejo de `mise use`: de elegir dónde se usa ya se encarga Necodemicon.
    const noise = /[█░]{3}|installed but not activated|^To install and activate|^\s+mise use /;
    const lines = (k) => (d) => { if (k === 'stdout') out += d; else err += d; if (onOutput) String(d).split(/\r?\n|\r/).map((l) => l.trimEnd()).filter((l) => l.trim() && !noise.test(l)).forEach((l) => onOutput(k, l)); };
    child.stdout.on('data', lines('stdout')); child.stderr.on('data', lines('stderr'));
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: 127, out, err: e.message }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? 1, out, err }); });
  });
}
const json = async (args) => { const r = await mise(args); if (r.code !== 0) throw new NecoError(`mise ${args[0]}: ${(r.err || r.out).trim().split('\n')[0] || `código ${r.code}`}`); try { return JSON.parse(r.out || '{}'); } catch { throw new NecoError(`mise ${args[0]} no ha devuelto lo esperado`); } };

/* ---------- versiones ---------- */
const nums = (v) => (String(v).match(/\d+/g) || []).map(Number);
export const compareVersions = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
/** Java 1.8.0 es Java 8. */
const plain = (id, v) => (id === 'java' ? String(v).replace(/^1\.(\d+)/, '$1') : String(v));
/** «temurin-21.0.5» → ['temurin', '21.0.5']; «21» → ['', '21']. */
export const splitVendor = (v) => { const m = /^([a-z][a-z-]*?)-(\d.*)$/.exec(v); return m ? [m[1], m[2]] : ['', String(v)]; };
const lineOf = (id, v) => { const [vendor, n] = splitVendor(plain(id, v)), k = nums(n.split(/[+-]/)[0]).slice(0, RUNTIMES[id].line).join('.'); return vendor ? `${vendor}-${k}` : k; };
/** ¿La versión `have` cumple lo que se pide (`22`, `3.12`, `temurin-21`, `lts`)? */
export function satisfies(id, want, have) {
  const [wv, w] = splitVendor(plain(id, String(want))), [hv, h] = splitVendor(plain(id, String(have)));
  if (/^(latest|lts)/.test(want)) return !/^lts/.test(want) || !RUNTIMES[id].lts || RUNTIMES[id].lts(nums(h)[0]);
  return (!wv || wv === hv) && (h === w || (h.startsWith(w) && /^[.+-]/.test(h.slice(w.length))));
}
/** Un rango de package.json o de pyproject (`>=20`, `^18 || ^20`): ¿vale esta versión? */
function inRange(range, have) {
  const H = nums(have);
  return String(range).split('||').some((part) => {
    const min = />=\s*([\d.]+)/.exec(part), max = /<(?!=)\s*([\d.]+)/.exec(part);
    if (min || max) return (!min || compareVersions(have, min[1]) >= 0) && (!max || compareVersions(have, max[1]) < 0);
    const [a, b] = nums(part); if (a === undefined) return true;
    return H[0] === a && (b === undefined || (/~/.test(part) ? H[1] === b : (H[1] || 0) >= b));
  });
}

/* ---------- qué pide cada carpeta ---------- */
const ALIAS = { nodejs: 'node', golang: 'go', 'dotnet-core': 'dotnet', 'core:node': 'node', tofu: 'opentofu' };
const SDKMAN = { tem: 'temurin', amzn: 'corretto', zulu: 'zulu', ms: 'microsoft', librca: 'liberica', graalce: 'graalvm-community', open: 'openjdk' };
/** Las líneas de [tools] de un mise.toml: { node: '22' }. */
export function readTools(text) {
  const out = {};
  let on = false;
  for (const line of String(text).split(/\r?\n/)) {
    const h = /^\s*\[([^\]]+)\]/.exec(line);
    if (h) { on = h[1].trim() === 'tools'; continue; }
    const m = on && /^\s*"?([\w:@/.-]+?)"?\s*=\s*(?:"([^"]+)"|'([^']+)'|\[\s*["']([^"']+)["']|\{[^}]*version\s*=\s*["']([^"']+)["'])/.exec(line);
    if (m) out[ALIAS[m[1]] || m[1]] = m[2] || m[3] || m[4] || m[5];
  }
  return out;
}
/** Pone, cambia o quita (`version` null) una tecnología en [tools], sin tocar lo demás del fichero. */
export function writeTool(text, id, version) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n', lines = String(text || '').split(/\r?\n/), line = `${id} = "${version}"`;
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  const start = lines.findIndex((l) => /^\s*\[tools\]/.test(l));
  if (start < 0) { if (version) lines.push(...(lines.length ? [''] : []), '[tools]', line); return lines.length ? lines.join(eol) + eol : ''; }
  let end = lines.findIndex((l, i) => i > start && /^\s*\[/.test(l)); if (end < 0) end = lines.length;
  const names = [id, ...Object.keys(ALIAS).filter((k) => ALIAS[k] === id)];
  const at = lines.findIndex((l, i) => i > start && i < end && names.includes(/^\s*"?([\w:@/.-]+?)"?\s*=/.exec(l)?.[1]));
  if (at >= 0) lines.splice(at, 1, ...(version ? [line] : [])); else if (version) lines.splice(start + 1, 0, line);
  if (!version && !lines.slice(start + 1).some((l) => l.trim() && !/^\s*\[/.test(l)) && !lines.slice(0, start).some((l) => l.trim())) return '';
  return lines.join(eol) + eol;
}
/** Lo que pide una carpeta por sí misma: [{ id, version, file, range }]. `range`: no fija la versión, solo dice cuáles valen. */
export function wantedIn(dir) {
  const out = [], read = (f) => readText(path.join(dir, f), null) ?? '', seen = new Set();
  const add = (id, version, file, range = false) => {
    const v = String(version || '').trim().replace(/^v(?=\d)/, '');
    if (!RUNTIMES[id] || !v || v === 'system' || seen.has(id) || v.length > 80) return;
    seen.add(id); out.push({ id, version: v, file, range });
  };
  for (const f of ['mise.local.toml', '.mise.local.toml', 'mise.toml', '.mise.toml', '.config/mise.toml']) for (const [id, v] of Object.entries(readTools(read(f)))) add(id, v, f);
  for (const l of read('.tool-versions').split(/\r?\n/)) { const [n, v] = l.replace(/#.*/, '').trim().split(/\s+/); if (v) add(ALIAS[n] || n, v, '.tool-versions'); }
  const sdk = /^\s*java\s*=\s*([\d.]+)(?:[\w.]*)-(\w+)/m.exec(read('.sdkmanrc')); if (sdk) add('java', `${SDKMAN[sdk[2]] ? `${SDKMAN[sdk[2]]}-` : ''}${sdk[1]}`, '.sdkmanrc');
  for (const [id, t] of Object.entries(RUNTIMES)) for (const f of t.files) if (f !== '.sdkmanrc') { const v = read(f).split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).find(Boolean); if (v && /^[\w./*+-]+$/.test(v)) add(id, v.replace(/^lts\/\*$/, 'lts').replace('lts/', 'lts-'), f); }
  let pkg = {}; try { pkg = JSON.parse(read('package.json') || '{}') || {}; } catch { /* no es JSON */ }
  if (pkg.volta?.node) add('node', pkg.volta.node, 'package.json');
  const pm = /^(pnpm|yarn|bun)@(\d[\w.-]*)/.exec(pkg.packageManager || ''); if (pm) add(pm[1], pm[2], 'package.json', true);
  if (typeof pkg.engines?.node === 'string') add('node', pkg.engines.node, 'package.json', true);
  add('go', /^go\s+(\d[\d.]*)/m.exec(read('go.mod'))?.[1], 'go.mod', true);
  const pom = read('pom.xml'); add('java', /<(?:java\.version|maven\.compiler\.(?:release|source)|release)>\s*([\d.]+)\s*</.exec(pom)?.[1], 'pom.xml', true);
  for (const f of ['build.gradle', 'build.gradle.kts']) add('java', /JavaLanguageVersion\.of\((\d+)\)/.exec(read(f))?.[1], f, true);
  add('python', /requires-python\s*=\s*["']([^"']+)["']/.exec(read('pyproject.toml'))?.[1], 'pyproject.toml', true);
  try { add('dotnet', JSON.parse(read('global.json') || '{}')?.sdk?.version, 'global.json', true); } catch { /* no es JSON */ }
  return out;
}

/** Las carpetas de un proyecto donde se puede elegir versión: la raíz y cada app descargada. */
export function runtimeFolders(root) {
  const out = [{ path: '', name: 'Todo el proyecto', dir: root }], m = loadManifest(root), rt = runtimeDir(root, m);
  for (const r of m.repos || []) {
    const dir = repoFolder(root, rt, r), rel = path.relative(root, dir).split(path.sep).join('/');
    if (rel && exists(dir) && !out.some((x) => x.path === rel)) out.push({ path: rel, name: r.name, dir });
  }
  return out;
}
const shared = (root) => { const r = readRaw(root, ROOT_WS).runtimes; return r && typeof r === 'object' && !Array.isArray(r) ? r : {}; };

/* ---------- estado ---------- */
const probe = (cmd, args) => new Promise((resolve) => {
  // La del sistema: sin los accesos de mise por delante.
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH', skip = path.resolve(path.join(miseData(), 'shims')).toLowerCase();
  const env = { ...process.env, NO_COLOR: '1', [key]: (process.env[key] || '').split(path.delimiter).filter((d) => d && path.resolve(d).toLowerCase() !== skip).join(path.delimiter) };
  const at = which(cmd); if (!at) { resolve(null); return; }
  let out = '', child;
  try { child = spawn(cmd, args, { shell: WIN, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env, cwd: os.homedir() }); } catch { resolve(null); return; }
  const timer = setTimeout(() => { child.kill(); resolve(null); }, 15e3);
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d; });
  child.on('error', () => { clearTimeout(timer); resolve(null); });
  child.on('close', (code) => { clearTimeout(timer); const v = /\d+\.\d+(?:\.\d+)*/.exec(out)?.[0]; resolve(code === 0 && v ? { version: v, path: at } : null); });
});
let system = null;
const systemVersions = (refresh) => { if (!system || refresh) system = Promise.all(ids().map(async (id) => [id, await probe(...RUNTIMES[id].sys)])).then(Object.fromEntries); return system; };

/** Lo instalado y elegido en este ordenador: { engine, groups, list: [{ id, name, versions, system, default, … }] }. */
export async function runtimes({ refresh = false } = {}) {
  const exe = miseExe(), [sys, engine] = await Promise.all([systemVersions(refresh), detectTool('mise', { refresh })]);
  let have = {}, glob = {}, error = null;
  if (exe) try { [have, glob] = await Promise.all([json(['ls', '--json']), json(['ls', '--global', '--json'])]); } catch (e) { error = e.message; }
  const list = ids().map((id) => {
    const t = RUNTIMES[id], def = glob[id]?.[0];
    const versions = (have[id] || []).filter((v) => v.installed && !v.symlinked_to).map((v) => ({ version: v.version, path: v.install_path, line: lineOf(id, v.version), default: !!def && def.version === v.version })).sort((a, b) => compareVersions(splitVendor(b.version)[1], splitVendor(a.version)[1]));
    return { id, name: t.name, group: t.group, about: t.about, docs: t.docs, note: t.note?.[PLATFORM] || null, needs: t.needs || null, vendors: (t.vendors || []).map(([v, name, hint]) => ({ id: v, name, hint })), versions, system: sys[id], default: def ? def.requested_version || def.version : null };
  });
  return { engine: { ...engine, installed: !!exe }, groups: RUNTIME_GROUPS, list, error };
}

/** Lo mismo, con lo que pide cada carpeta del proyecto y si se cumple aquí. */
export async function projectRuntimes(root, { refresh = false } = {}) {
  const all = await runtimes({ refresh }), team = shared(root), byId = new Map(all.list.map((t) => [t.id, t]));
  const judge = (w) => {
    const t = byId.get(w.id); if (!t) return { ...w, state: 'unknown' };
    const ok = (v) => (w.range ? inRange(w.version, plain(w.id, splitVendor(v)[1])) : satisfies(w.id, w.version, v));
    const mine = t.versions.find((v) => ok(v.version)), sys = t.system && ok(plain(w.id, t.system.version));
    return { ...w, name: t.name, state: mine ? 'ok' : sys ? 'system' : 'missing', have: mine?.version || (sys ? t.system.version : null), suggest: w.range ? suggestion(w.id, w.version) : w.version };
  };
  const folders = runtimeFolders(root).map((f) => {
    const own = wantedIn(f.dir);
    // El manifiesto manda sobre la raíz, aunque su mise.toml aún no se haya escrito.
    if (!f.path) for (const [id, v] of Object.entries(team)) { const i = own.findIndex((x) => x.id === id); const w = { id, version: String(v), file: 'manifiesto', range: false, team: true }; if (i >= 0) own[i] = w; else own.push(w); }
    return { path: f.path, name: f.name, ws: f.ws, wants: own.map(judge) };
  });
  return { ...all, folders, missing: missingOf(folders) };
}
/** De un rango, la rama que se instalaría: `^18 || ^20` → 20. */
const suggestion = (id, range) => { const all = String(range).split('||').map((p) => /(\d+(?:\.\d+)?)/.exec(p)?.[1]).filter(Boolean).sort(compareVersions); return all.length ? nums(all.at(-1)).slice(0, RUNTIMES[id].line).join('.') : 'latest'; };
const missingOf = (folders) => { const out = []; for (const f of folders) for (const w of f.wants) if (w.state === 'missing' && !out.some((x) => x.id === w.id && x.version === w.suggest)) out.push({ id: w.id, name: w.name, version: w.suggest, folder: f.path, file: w.file }); return out; };

// Las listas las publica mise. Con él instalado se le piden a él, que sabe cuáles hay para este sistema; antes, a la misma
// web de donde las saca, para poder elegir la versión sin tenerlo todavía.
const HOST = 'https://mise-versions.jdx.dev/tools';
/** Las líneas de una lista publicada: `"22.11.0" = { created_at = 2024-10-29T00:00:00.000Z }`. */
export const readPublished = (text) => [...String(text).matchAll(/^"?([^"\s=]+)"?\s*=\s*\{(?:[^}]*?created_at\s*=\s*"?([\d-]{10}))?/gm)].map(([, version, date]) => ({ version, created_at: date }));
async function published(id) {
  const r = await fetch(`${process.env.NECO_VERSIONS_HOST || HOST}/${id}.toml`, { signal: AbortSignal.timeout(15e3) }).catch(() => null);
  if (!r?.ok) throw new NecoError('No se puede ver qué versiones hay: comprueba la conexión a internet.');
  return readPublished(await r.text());
}
const remote = new Map();
const listed = (id) => {
  const own = !!miseExe(), hit = remote.get(id);
  if (hit && hit.own === own && Date.now() - hit.at < 6 * 3600e3) return hit.job;
  const job = own ? json(['ls-remote', id, '--json']) : published(id);
  remote.set(id, { at: Date.now(), own, job }); job.catch(() => remote.delete(id));
  return job;
};
/** Las versiones que se pueden instalar: { lines: [{ line, latest, date, lts }], all: […] }, de la más nueva a la más antigua. */
export async function availableVersions(id, { vendor = '' } = {}) {
  const t = spec(id), v = t.vendors ? vendor || t.vendors[0][0] : '';
  if (v && !t.vendors?.some(([x]) => x === v)) throw new NecoError(`Distribución desconocida: ${v}`);
  const job = listed(id);
  const mine = v && v !== 'openjdk' ? `${v}-` : '';
  const all = (await job).map((x) => ({ version: x.version, date: x.created_at?.slice(0, 10) || null }))
    .filter((x) => x.version.startsWith(mine) && /^\d/.test(x.version.slice(mine.length)) && !/(alpha|beta|rc|dev|canary|nightly|preview|milestone|snapshot|-ea|[-.]?m\d+$|\d[ab]\d)/i.test(x.version.slice(mine.length)))
    .sort((a, b) => compareVersions(b.version.slice(mine.length), a.version.slice(mine.length)));
  const lines = [];
  for (const x of all) { const line = lineOf(id, x.version); if (!lines.some((l) => l.line === line)) lines.push({ line, latest: x.version, date: x.date, lts: !!t.lts?.(splitVendor(line)[1]) }); }
  return { id, vendor: v, lines, all: all.slice(0, 1500) };
}
/** Las ramas más nuevas de cada tecnología, para elegir sin abrir nada: { node: [{ line, latest, date, lts }], … }. Las que no se han podido leer no salen. */
export async function newestLines({ limit = 10 } = {}) {
  const out = {}, queue = ids();
  await Promise.all(Array.from({ length: 5 }, async () => { for (let id = queue.shift(); id; id = queue.shift()) try { out[id] = (await availableVersions(id)).lines.slice(0, limit); } catch { /* sin conexión, o mise no la conoce */ } }));
  return out;
}

/* ---------- instalar, quitar y elegir ---------- */
const done = (r, text) => { if (r.code !== 0) throw new NecoError(`${text}: ${(r.err || r.out).split('\n').map((l) => l.replace(/^mise (ERROR )?/, '').trim()).find((l) => l && !/[█░]{3}/.test(l)) || `código ${r.code}`}`); };
export async function installRuntime(id, version, onOutput = () => {}) {
  spec(id); const v = okVersion(version);
  onOutput('info', `$ mise install ${id}@${v}`);
  done(await mise(['install', `${id}@${v}`], { onOutput, timeout: 0 }), `${RUNTIMES[id].name} ${v} no se ha instalado`);
  const r = await json(['ls', id, '--json']), got = (Array.isArray(r) ? r : r[id] || []).filter((x) => x.installed && satisfies(id, v, x.version));
  if (!got.length && !/^(lts|latest)/.test(v)) throw new NecoError(`${RUNTIMES[id].name} ${v} no aparece instalado`);
  return { ok: true, version: got.map((x) => x.version).sort(compareVersions).at(-1) || v };
}
export async function uninstallRuntime(id, version, onOutput = () => {}) {
  spec(id); const v = okVersion(version);
  onOutput('info', `$ mise uninstall ${id}@${v}`);
  done(await mise(['uninstall', `${id}@${v}`], { onOutput, timeout: 120e3 }), `${RUNTIMES[id].name} ${v} no se ha quitado`);
  return { ok: true };
}
/** La de este ordenador, para lo que no pida otra. Sin versión, vuelve a usarse la del sistema. */
export async function setDefault(id, version, onOutput = () => {}) {
  spec(id);
  if (version) done(await mise(['use', '--global', `${id}@${okVersion(version)}`], { onOutput, timeout: 0 }), 'No se ha podido elegir');
  else done(await mise(['unuse', '--global', '--no-prune', id], { onOutput }), 'No se ha podido quitar');
  return { ok: true };
}

const TEXT = '# Versiones de las tecnologías de este proyecto. Las escribe Necodemicon desde «Tecnologías» (runtimes, en el manifiesto).\n';
function edit(dir, id, version) {
  const f = ['mise.toml', '.mise.toml'].map((x) => path.join(dir, x)).find(exists) || path.join(dir, 'mise.toml');
  const before = readText(f, null) ?? '', after = writeTool(before, id, version);
  if (after === before) return;
  // Si solo queda lo que puso Necodemicon, el fichero sobra.
  if (!after.replace(TEXT, '').replace(/^\s*\[tools\]\s*$/m, '').trim()) fs.rmSync(f, { force: true }); else writeText(f, after);
}
/** Fija la versión en el proyecto (`folder` vacío: manifiesto y raíz) o en una app (su mise.toml). Sin versión, la quita. */
export function setProjectRuntime(root, folder, id, version) {
  spec(id); const v = version ? okVersion(version) : null;
  const f = runtimeFolders(root).find((x) => x.path === (folder || '')); if (!f) throw new NecoError(`No hay ninguna app en ${folder}`);
  if (!f.path) {
    updateRaw(root, ROOT_WS, (m) => { const r = { ...(m.runtimes || {}) }; if (v) r[id] = v; else delete r[id]; if (Object.keys(r).length) m.runtimes = r; else delete m.runtimes; });
    if (v && !exists(path.join(root, 'mise.toml')) && !exists(path.join(root, '.mise.toml'))) writeText(path.join(root, 'mise.toml'), TEXT);
  }
  edit(f.dir, id, v);
  return { ok: true };
}
/** Copia a la raíz lo que pide el manifiesto: al recrear un proyecto o al recibir cambios del equipo. */
export function applyRuntimes(root) {
  const team = shared(root), now = {}; for (const f of ['.mise.toml', 'mise.toml']) Object.assign(now, readTools(readText(path.join(root, f), null) ?? ''));
  const ch = Object.entries(team).filter(([id, v]) => RUNTIMES[id] && VERSION.test(String(v)) && now[id] !== String(v));
  if (ch.length && !exists(path.join(root, 'mise.toml')) && !exists(path.join(root, '.mise.toml'))) writeText(path.join(root, 'mise.toml'), TEXT);
  for (const [id, v] of ch) edit(root, id, String(v));
  return ch.length;
}
/** Instala lo que pide el proyecto y aquí no está. */
export async function installMissingRuntimes(root, onOutput = () => {}) {
  const { missing } = await projectRuntimes(root), failed = [];
  for (const x of missing) try { onOutput('info', `── ${x.name} ${x.version}`); await installRuntime(x.id, x.version, onOutput); } catch (e) { onOutput('stderr', e.message); failed.push(`${x.name} ${x.version}`); }
  if (failed.length) throw new NecoError(`No se ha podido instalar ${failed.join(', ')}`);
  return { ok: true, installed: missing.length };
}

/** JAVA_HOME del Java que toca en `dir`: Maven y Gradle miran esa variable antes que el PATH. */
export function javaHome(dir, root) {
  if (!runtimeShims()) return null;
  let want = null;
  for (let d = path.resolve(dir); !want; d = path.dirname(d)) {
    want = wantedIn(d).find((x) => x.id === 'java' && !x.range)?.version;
    if ((root && path.resolve(root) === d) || path.dirname(d) === d) break;
  }
  if (!want) want = readTools(readText(path.join(process.env.MISE_CONFIG_DIR || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'mise'), 'config.toml'), null) ?? '').java;
  if (!want) return null;
  const at = path.join(miseData(), 'installs', 'java'), hit = listDir(at).filter((e) => e.isDirectory() && /\d/.test(e.name) && satisfies('java', want, e.name)).map((e) => e.name).sort(compareVersions).at(-1);
  return hit ? path.join(at, hit) : null;
}
