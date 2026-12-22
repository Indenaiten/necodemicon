// Documentación del proyecto.
//   docs/                 contenido en Markdown, en la raíz: se lee en el repositorio sin Necodemicon
//   .necodemicon/docs/    Docusaurus, que convierte ese contenido en una web (configuración y dependencias)
// Además, `docSets` encuentra el resto de documentación del proyecto: los Markdown de la raíz y los README y las
// carpetas de docs de cada repositorio, app o subcarpeta.
// Los proyectos creados con versiones anteriores tenían el contenido en .necodemicon/docs/docs: siguen funcionando
// y `moveDocs` lo lleva a docs/.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { ROOT_WS, configDir, plannerDir, listWorkspaces, loadManifest, runtimeDir } from './manifest.js';
import { repoFolder } from './repos.js';
import { NecoError, exists, isInside, listDir, parseFrontmatter, readText, slug, walk, writeText } from './util.js';
import { track as trackTask } from './tasks.js';

const CONFIG = 'docusaurus.config.js';
const CONTENT = 'docs';
/** Carpeta de Docusaurus. */
export const docsDir = (root) => configDir(root, 'docs');
export const hasDocs = (root) => exists(path.join(docsDir(root), CONFIG));
const isLegacy = (root) => exists(path.join(docsDir(root), 'docs')) && !readText(path.join(docsDir(root), CONFIG), '').includes(`../../${CONTENT}`);
/** Carpeta con los Markdown. */
export const contentDir = (root) => (isLegacy(root) ? path.join(docsDir(root), 'docs') : path.join(root, CONTENT));

const configFile = (name) => `// Web de la documentación. El contenido está en ${CONTENT}/, en la raíz del proyecto.
module.exports = {
  title: ${JSON.stringify(name)},
  url: 'http://localhost',
  baseUrl: '/',
  onBrokenLinks: 'warn',
  // «detect»: los .md se leen como Markdown normal y solo los .mdx admiten JSX.
  markdown: { format: 'detect', hooks: { onBrokenMarkdownLinks: 'warn' } },
  i18n: { defaultLocale: 'es', locales: ['es'] },
  presets: [['classic', { docs: { path: '../../${CONTENT}', routeBasePath: '/' }, blog: false, pages: false }]],
  themeConfig: { navbar: { title: ${JSON.stringify(name)} }, colorMode: { respectPrefersColorScheme: true } },
};
`;

/** ¿Hay ya una página que Docusaurus vaya a servir como portada? */
function hasHome(dir) {
  return listDir(dir).some((e) => e.isFile() && (/^(index|readme)\.mdx?$/i.test(e.name) || (/\.mdx?$/.test(e.name) && parseFrontmatter(readText(path.join(dir, e.name), '')).data.slug === '/')));
}

export function initDocs(root, name) {
  const dir = docsDir(root);
  if (hasDocs(root)) throw new NecoError('La documentación ya está creada');
  const put = (file, text) => writeText(path.join(dir, file), text);
  put('package.json', JSON.stringify({
    name: 'docs', private: true,
    scripts: { start: 'docusaurus start', build: 'docusaurus build' },
    dependencies: { '@docusaurus/core': '^3', '@docusaurus/preset-classic': '^3', react: '^19', 'react-dom': '^19' },
  }, null, 2) + '\n');
  put(CONFIG, configFile(name));
  put('.gitignore', 'node_modules/\nbuild/\n.docusaurus/\n');
  const content = path.join(root, CONTENT);
  fs.mkdirSync(content, { recursive: true });
  if (!hasHome(content)) writeText(path.join(content, 'index.md'), `# ${name}\n\nDocumentación del proyecto.\n`);
  return content;
}

/** Lleva el contenido de .necodemicon/docs/docs (versiones anteriores) a docs/ sin pisar nada. */
export function moveDocs(root, name) {
  if (!hasDocs(root)) throw new NecoError('No hay documentación que mover');
  if (!isLegacy(root)) throw new NecoError(`La documentación ya está en ${CONTENT}/`);
  const from = path.join(docsDir(root), 'docs');
  const to = path.join(root, CONTENT);
  const clash = walk(from).filter((f) => exists(path.join(to, f)));
  if (clash.length) throw new NecoError(`Ya existen en ${CONTENT}/: ${clash.slice(0, 3).join(', ')}${clash.length > 3 ? '…' : ''}. Renómbralos y vuelve a intentarlo.`);
  fs.cpSync(from, to, { recursive: true });
  fs.rmSync(from, { recursive: true, force: true });
  // Una configuración personalizada se conserva: solo se le dice dónde está ahora el contenido.
  const file = path.join(docsDir(root), CONFIG);
  const cur = readText(file, '');
  const next = cur.replace(/docs:\s*\{/, `docs: { path: '../../${CONTENT}', `);
  writeText(file, next === cur ? configFile(name) : next);
  return to;
}

/** Las páginas de la documentación: ruta, título y carpeta. */
export function listPages(root) {
  const dir = contentDir(root);
  return walk(dir).filter((f) => /\.mdx?$/.test(f) && !f.split('/').some((s) => /^[._]|^node_modules$/.test(s))).sort((a, b) => a.localeCompare(b)).map((f) => {
    const text = readText(path.join(dir, f), '') || '', { data, body } = parseFrontmatter(text);
    return { path: posix(path.relative(root, path.join(dir, f))), title: String(data.title || /^#\s+(.+)$/m.exec(body)?.[1] || path.basename(f).replace(/\.mdx?$/, '')), text };
  });
}
/** Una página nueva en blanco, en `folder` dentro de la documentación. */
export function newPage(root, title, { folder = '' } = {}) {
  const t = String(title || '').trim(), dir = contentDir(root), name = slug(t);
  if (!name) throw new NecoError('Ponle un título');
  const file = path.resolve(dir, String(folder || ''), `${name}.md`);
  if (!isInside(dir, file)) throw new NecoError('La carpeta tiene que estar dentro de la documentación');
  if (exists(file)) throw new NecoError(`Ya existe ${posix(path.relative(root, file))}`);
  writeText(file, `# ${t}\n\n`);
  return posix(path.relative(root, file));
}

export function docsInfo(root) {
  const dir = contentDir(root);
  const rel = (p) => path.relative(root, p).split(path.sep).join('/');
  const pages = exists(dir) ? walk(dir).filter((f) => /\.mdx?$/.test(f) && !f.includes('node_modules/')).sort((a, b) => a.localeCompare(b)) : [];
  return {
    created: hasDocs(root), legacy: hasDocs(root) && isLegacy(root), content: rel(dir), site: rel(docsDir(root)), pages,
    installed: exists(path.join(docsDir(root), 'node_modules', '@docusaurus', 'core')),
    built: exists(path.join(docsDir(root), 'build', 'index.html')) ? rel(path.join(docsDir(root), 'build')) : null,
  };
}

/* ---------- toda la documentación del proyecto ---------- */

// Carpetas que no son documentación: dependencias, compilados, lo generado para los asistentes, Necodemicon…
const SKIP = new Set(['catalog', 'pocket', 'notebook', 'media', 'diagrams', 'service', 'node_modules', 'runtimes', 'dist', 'build', 'out', 'coverage', 'vendor', 'target', 'venv', '__pycache__']);
const DOC_DIR = /^(docs?|documentation|documentaci[oó]n|wiki|guides?|gu[ií]as|manual)$/i;
const MD = /\.mdx?$/i;
const posix = (p) => p.split(path.sep).join('/');
const skip = (name) => SKIP.has(name) || name.startsWith('.');
// README e índices primero; después, por nombre.
const first = (f) => (/^(readme|index|intro)\.mdx?$/i.test(path.posix.basename(f)) ? 0 : 1);
const byName = (a, b) => a.split('/').length - b.split('/').length || first(a) - first(b) || a.localeCompare(b);

/** Los Markdown que hay dentro de `dir` (rutas relativas a ella). */
function mdFiles(dir, depth = 6) {
  const out = [];
  const visit = (d, prefix, left) => {
    for (const e of listDir(d)) {
      if (e.isFile() && MD.test(e.name)) out.push(prefix + e.name);
      else if (e.isDirectory() && left > 0 && !skip(e.name)) visit(path.join(d, e.name), `${prefix}${e.name}/`, left - 1);
    }
  };
  visit(dir, '', depth);
  return out;
}

/**
 * Toda la documentación del proyecto, por conjuntos: la de docs/ (la principal, con su web), los Markdown de la raíz y,
 * en cada repositorio, app o subcarpeta (dos niveles), su README y sus carpetas de documentación.
 * Cada uno: { id, name, dir, main, pages }. `id`: '' la principal, '.' la raíz y la carpeta en los demás.
 */
export function docSets(root) {
  const main = contentDir(root);
  const taken = new Set([main, configDir(root), plannerDir(root)].map((d) => path.resolve(d)));
  /** Los Markdown de una carpeta y los de sus carpetas de documentación. */
  const own = (dir) => {
    const pages = [];
    for (const e of listDir(dir)) {
      const full = path.resolve(dir, e.name);
      if (e.isFile() && MD.test(e.name)) pages.push(e.name);
      else if (e.isDirectory() && DOC_DIR.test(e.name) && !taken.has(full)) { taken.add(full); pages.push(...mdFiles(full).map((f) => `${e.name}/${f}`)); }
    }
    return pages.sort(byName);
  };
  const sets = [{ id: '', name: 'Proyecto', dir: posix(path.relative(root, main)), main: true, pages: exists(main) ? mdFiles(main).sort(byName) : [] }];
  const rootPages = own(root);
  if (rootPages.length) sets.push({ id: '.', name: 'Raíz', dir: '.', pages: rootPages });
  // Los repositorios y apps del proyecto, de todos los workspaces: también los descargados.
  let workspaces = [];
  try { workspaces = listWorkspaces(root); } catch { /* sin manifiesto */ }
  for (const ws of workspaces) {
    let m;
    try { m = loadManifest(root, ws); } catch { continue; }
    for (const r of m.repos || []) {
      const dir = path.resolve(repoFolder(root, runtimeDir(root, m), r));
      const rel = posix(path.relative(root, dir));
      if (taken.has(dir) || rel.startsWith('..') || !exists(dir)) continue;
      taken.add(dir);
      const pages = own(dir);
      if (pages.length) sets.push({ id: rel, name: ws === ROOT_WS || r.mode === 'local' ? r.name : `${r.name} · ${ws}`, dir: rel, repo: r.name, pages });
    }
  }
  const visit = (dir, depth) => {
    for (const e of listDir(dir)) {
      if (!e.isDirectory() || skip(e.name) || DOC_DIR.test(e.name)) continue;
      const sub = path.join(dir, e.name);
      if (taken.has(path.resolve(sub))) continue;
      const pages = own(sub);
      // Una subcarpeta cuenta si tiene README o carpeta de documentación: un .md suelto entre el código no.
      if (pages.some((f) => f.includes('/') || /^readme\.mdx?$/i.test(f))) { const rel = posix(path.relative(root, sub)); sets.push({ id: rel, name: e.name, dir: rel, pages }); }
      if (depth < 2) visit(sub, depth + 1);
    }
  };
  visit(root, 1);
  return sets.slice(0, 60);
}

/** Carpeta de un conjunto de documentación (el de docs/ si `id` está vacío). */
export function docSetDir(root, id) {
  if (!id) return contentDir(root);
  const set = docSets(root).find((s) => s.id === id && !s.main);
  if (!set) throw new NecoError(`No hay documentación en ${id}`);
  return path.join(root, set.dir);
}

/* ---------- Docusaurus ---------- */

const win = process.platform === 'win32';
const needsInstall = (dir) => !exists(path.join(dir, 'node_modules', '@docusaurus', 'core'));

/** `start` o `build` en esta terminal; instala las dependencias la primera vez. */
export function runDocs(root, script) {
  const dir = docsDir(root);
  if (!hasDocs(root)) throw new NecoError('No hay documentación. Créala con `neco docs init`.');
  const npm = (args) => spawnSync('npm', args, { cwd: dir, stdio: 'inherit', shell: win }).status ?? 1;
  if (needsInstall(dir) && npm(['install']) !== 0) throw new NecoError('npm install ha fallado.');
  return npm(['run', script]);
}

/** Ejecuta npm en la carpeta de Docusaurus emitiendo cada línea. Resuelve el código de salida. */
function npmStream(dir, args, onLine, onChild = () => {}) {
  return new Promise((resolve) => {
    const child = trackTask(spawn('npm', args, { cwd: dir, shell: win, windowsHide: true, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } }));
    onChild(child);
    const feed = (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach(onLine);
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', (e) => { onLine(e.message); resolve(127); });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

/** Genera la web estática en .necodemicon/docs/build. */
export async function buildDocs(root, onLine = () => {}) {
  const dir = docsDir(root);
  if (!hasDocs(root)) throw new NecoError('No hay documentación. Créala primero.');
  if (needsInstall(dir)) {
    onLine('Instalando Docusaurus (solo la primera vez; puede tardar un par de minutos)…');
    if (await npmStream(dir, ['install', '--no-audit', '--no-fund'], onLine) !== 0) throw new NecoError('npm install ha fallado.');
  }
  const code = await npmStream(dir, ['run', 'build'], onLine);
  if (code !== 0) throw new NecoError(`Docusaurus terminó con código ${code}`);
  return docsInfo(root).built;
}

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

/** La web de la documentación en marcha (`docusaurus start`), para verla en el dashboard mientras se edita. */
export class DocsServer {
  constructor(root) { this.root = root; this.state = 'stopped'; this.url = null; this.log = []; this.child = null; }

  info() { return { state: this.state, url: this.state === 'running' ? this.url : null, log: this.log.slice(-12) }; }

  #push(line) { this.log.push(line); if (this.log.length > 200) this.log.splice(0, this.log.length - 200); }

  /** Arranca en segundo plano: el estado se consulta con info(). */
  start() {
    if (!hasDocs(this.root)) throw new NecoError('No hay documentación. Créala primero.');
    if (['installing', 'starting', 'running'].includes(this.state)) return this.info();
    this.log = [];
    this.state = needsInstall(docsDir(this.root)) ? 'installing' : 'starting';
    this.#run().catch((e) => { this.#push(e.message); this.state = 'error'; });
    return this.info();
  }

  async #run() {
    const dir = docsDir(this.root);
    const track = (child) => { this.child = child; };
    if (this.state === 'installing') {
      const code = await npmStream(dir, ['install', '--no-audit', '--no-fund'], (l) => this.#push(l), track);
      if (this.state !== 'installing') return; // se detuvo mientras instalaba
      if (code !== 0) throw new NecoError('npm install ha fallado.');
    }
    this.state = 'starting';
    const port = await freePort();
    const url = `http://127.0.0.1:${port}/`;
    const child = spawn(process.execPath, [path.join('node_modules', '@docusaurus', 'core', 'bin', 'docusaurus.mjs'), 'start', '--no-open', '--host', '127.0.0.1', '--port', String(port)], { cwd: dir, windowsHide: true, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
    track(child);
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => this.#push(l)));
    child.on('error', (e) => this.#push(e.message));
    child.on('exit', (code) => { if (this.child === child) { this.#push(`[docusaurus terminó: ${code}]`); this.child = null; if (this.state !== 'stopped') this.state = 'error'; } });
    const end = Date.now() + 120000;
    while (Date.now() < end && this.child === child) {
      try { if ((await fetch(url)).status < 500) { this.url = url; this.state = 'running'; return; } } catch { /* aún no */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    if (this.child === child) { this.stop(); throw new NecoError('Docusaurus no respondió a tiempo'); }
  }

  stop() {
    const child = this.child;
    this.child = null;
    this.state = 'stopped';
    if (!child?.pid) return;
    if (win) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
    else child.kill('SIGTERM');
  }
}
