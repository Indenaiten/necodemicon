// Documentación del proyecto.
//   docs/                 contenido en Markdown, en la raíz: se lee en el repositorio sin Necodemicon
//   .necodemicon/docs/    Docusaurus, que convierte ese contenido en una web (configuración y dependencias)
// Los proyectos creados con versiones anteriores tenían el contenido en .necodemicon/docs/docs: siguen funcionando
// y `moveDocs` lo lleva a docs/.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { DIR } from './manifest.js';
import { NecoError, exists, listDir, parseFrontmatter, readText, walk, writeText } from './util.js';

const CONFIG = 'docusaurus.config.js';
const CONTENT = 'docs';
/** Carpeta de Docusaurus. */
export const docsDir = (root) => path.join(root, DIR, 'docs');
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
    const child = spawn('npm', args, { cwd: dir, shell: win, windowsHide: true, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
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
