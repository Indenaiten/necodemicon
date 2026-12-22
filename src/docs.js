// Documentación del proyecto.
//   docs/                 contenido en Markdown, en la raíz: se lee en el repositorio sin Necodemicon
//   .necodemicon/docs/    Docusaurus, que convierte ese contenido en una web (configuración y dependencias)
// Además, `docSets` encuentra el resto de documentación del proyecto: los Markdown de la raíz, los README y las carpetas
// de docs de cada repositorio, app o subcarpeta, y sus webs (Docusaurus, VitePress, Storybook…), que se pueden arrancar.
// Los proyectos creados con versiones anteriores tenían el contenido en .necodemicon/docs/docs: siguen funcionando
// y `moveDocs` lo lleva a docs/.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { ROOT_WS, configDir, plannerDir, listWorkspaces, loadManifest, runtimeDir } from './manifest.js';
import { repoFolder } from './repos.js';
import { NecoError, exists, isDir, isInside, listDir, necoEnv, parseFrontmatter, readText, slug, walk, whichAll, writeText } from './util.js';
import { pageTitle } from './memory/links.js';
import { runnerOf } from './scripts.js';
import { track as trackTask } from './tasks.js';

const posix = (p) => p.split(path.sep).join('/');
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

/* ---------- las webs: Docusaurus, VitePress, Storybook… ---------- */

const win = process.platform === 'win32', HOST = '127.0.0.1';
const config = (re, inner = '') => (dir) => listDir(path.join(dir, inner)).find((e) => e.isFile() && re.test(e.name))?.name || null;
const mentions = (re, word) => (dir) => { const f = config(re)(dir); return f && word.test(readText(path.join(dir, f), '')) ? f : null; };
/** Las herramientas de documentación que se reconocen: por su configuración, y cómo se arranca y se genera cada una. */
const TOOLS = [
  { id: 'docusaurus', name: 'Docusaurus', pkg: '@docusaurus/core', bin: 'docusaurus', port: 3000, is: config(/^docusaurus\.config\.[cm]?[jt]s$/), dev: (p) => ['start', '--no-open', '--host', HOST, '--port', p], build: ['build'], out: 'build' },
  { id: 'vitepress', name: 'VitePress', pkg: 'vitepress', bin: 'vitepress', port: 5173, is: (dir) => (isDir(path.join(dir, '.vitepress')) ? '.vitepress' : null), dev: (p) => ['dev', '.', '--host', HOST, '--port', p], build: ['build', '.'], out: '.vitepress/dist' },
  { id: 'starlight', name: 'Starlight', pkg: 'astro', bin: 'astro', port: 4321, is: mentions(/^astro\.config\.[cm]?[jt]s$/, /starlight/), dev: (p) => ['dev', '--host', HOST, '--port', p], build: ['build'], out: 'dist' },
  { id: 'nextra', name: 'Nextra', pkg: 'next', bin: 'next', port: 3000, is: mentions(/^next\.config\.[cm]?[jt]s$/, /nextra/), dev: (p) => ['dev', '-H', HOST, '-p', p], build: ['build'], out: 'out' },
  { id: 'mkdocs', name: 'MkDocs', cmd: 'mkdocs', get: 'pip install mkdocs mkdocs-material', port: 8000, is: config(/^mkdocs\.ya?ml$/), dev: (p) => ['serve', '-a', `${HOST}:${p}`], build: ['build'], out: 'site' },
  { id: 'mdbook', name: 'mdBook', cmd: 'mdbook', get: 'cargo install mdbook', port: 3000, is: config(/^book\.toml$/), dev: (p) => ['serve', '-n', HOST, '-p', p], build: ['build'], out: 'book' },
  { id: 'storybook', name: 'Storybook', pkg: 'storybook', bin: 'storybook', port: 6006, is: config(/^main\.[cm]?[jt]sx?$/, '.storybook'), dev: (p) => ['dev', '--no-open', '--ci', '--host', HOST, '-p', p], build: ['build'], out: 'storybook-static' },
];

/** La carpeta y las de encima, hasta la del proyecto o el repositorio que la contiene. */
function* above(root, dir) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    yield d;
    if (d === path.resolve(root) || exists(path.join(d, '.git')) || d === path.dirname(d)) return;
  }
}
/** Dónde está instalado el paquete de la herramienta, aunque sea en la raíz de un monorepo. */
const packageAt = (root, dir, pkg) => { for (const d of above(root, dir)) if (exists(path.join(d, 'node_modules', pkg, 'package.json'))) return path.join(d, 'node_modules', pkg); return null; };
const ready = (root, dir, t) => (t.cmd ? whichAll(t.cmd, necoEnv()).length > 0 : !!packageAt(root, dir, t.pkg));

/** Las webs de documentación que hay en una carpeta. */
const sitesIn = (root, dir) => TOOLS.filter((t) => t.is(dir)).map((t) => ({
  tool: t.id, toolName: t.name, dir: posix(path.relative(root, dir)) || '.', installed: ready(root, dir, t),
  built: exists(path.join(dir, t.out, 'index.html')) ? posix(path.relative(root, path.join(dir, t.out))) : null,
}));

/* ---------- toda la documentación del proyecto ---------- */

// Carpetas que no son documentación: dependencias, compilados, lo generado para los asistentes, Necodemicon…
const SKIP = new Set(['catalog', 'pocket', 'notebook', 'media', 'diagrams', 'service', 'node_modules', 'runtimes', 'dist', 'build', 'out', 'coverage', 'vendor', 'target', 'venv', '__pycache__', 'storybook-static']);
const DOC_DIR = /^(docs?|documentation|documentaci[oó]n|wiki|guides?|gu[ií]as|manual)$/i;
const SITE_DIR = /^(website|site|docs?-?(site|web)|web-?docs?|storybook|book)$/i;
const MD = /\.mdx?$/i;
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
 * en cada repositorio, app o subcarpeta (dos niveles), su README, sus carpetas de documentación y sus webs.
 * Cada uno: { id, name, dir, main, repo, pages, site }. `id`: '' la principal, '.' la raíz y la carpeta en los demás;
 * si una carpeta tiene más de una web, las otras van aparte, sin páginas y con el id `carpeta#herramienta`.
 */
export function docSets(root) {
  const main = contentDir(root);
  const taken = new Set([main, configDir(root), plannerDir(root)].map((d) => path.resolve(d)));
  /** Los Markdown de una carpeta y los de sus carpetas de documentación, y las webs que hay en ellas. */
  const own = (dir, inner = true) => {
    const pages = [], sites = sitesIn(root, dir);
    for (const e of listDir(dir)) {
      const full = path.resolve(dir, e.name);
      if (e.isFile() && MD.test(e.name)) pages.push(e.name);
      else if (e.isDirectory() && !taken.has(full) && (DOC_DIR.test(e.name) || (inner && SITE_DIR.test(e.name)))) {
        const found = sitesIn(root, full);
        if (!DOC_DIR.test(e.name) && !found.length) continue;
        taken.add(full); sites.push(...found);
        pages.push(...mdFiles(full).map((f) => `${e.name}/${f}`));
      }
    }
    return { pages: pages.sort(byName), sites };
  };
  const sets = [];
  const add = (set, sites) => {
    sets.push({ ...set, site: sites[0] || null });
    for (const s of sites.slice(1)) sets.push({ id: `${s.dir}#${s.tool}`, name: `${set.name} · ${s.toolName}`, dir: s.dir, repo: set.repo, pages: [], site: s });
  };
  const here = own(root, false), mainPages = exists(main) ? mdFiles(main).sort(byName) : [];
  const mainSites = hasDocs(root) ? sitesIn(root, docsDir(root)) : sitesIn(root, main);
  // Una web configurada en la raíz (mkdocs.yml, por ejemplo) es la de docs/ si esa no tiene otra.
  if (!mainSites.length && mainPages.length) mainSites.push(...here.sites.splice(0, 1));
  add({ id: '', name: 'Proyecto', dir: posix(path.relative(root, main)), main: true, pages: mainPages }, mainSites);
  if (here.pages.length || here.sites.length) add({ id: '.', name: 'Raíz', dir: '.', pages: here.pages }, here.sites);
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
      const { pages, sites } = own(dir);
      if (pages.length || sites.length) add({ id: rel, name: ws === ROOT_WS || r.mode === 'local' ? r.name : `${r.name} · ${ws}`, dir: rel, repo: r.name, pages }, sites);
    }
  }
  const visit = (dir, depth) => {
    for (const e of listDir(dir)) {
      if (!e.isDirectory() || skip(e.name) || DOC_DIR.test(e.name)) continue;
      const sub = path.join(dir, e.name);
      if (taken.has(path.resolve(sub))) continue;
      const { pages, sites } = own(sub);
      // Una subcarpeta cuenta si tiene README, carpeta de documentación o web: un .md suelto entre el código no.
      if (sites.length || pages.some((f) => f.includes('/') || /^readme\.mdx?$/i.test(f))) { const rel = posix(path.relative(root, sub)); add({ id: rel, name: e.name, dir: rel, pages }, sites); }
      if (depth < 2) visit(sub, depth + 1);
    }
  };
  visit(root, 1);
  return sets.slice(0, 120);
}

/** De qué va un conjunto y cuándo se tocó por última vez: { titles, dates, about, modified }. */
export function describeSet(dir, pages) {
  const titles = {}, dates = {};
  let modified = 0, about = '';
  for (const f of pages) {
    const file = path.join(dir, f), text = readText(file, '') || '';
    titles[f] = pageTitle(f, text);
    dates[f] = Math.round(fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs || 0);
    modified = Math.max(modified, dates[f]);
    if (!about && first(f) === 0 && !/^>\s*(Índice g|G)enerado por /m.test(text)) about = firstParagraph(text);
  }
  return { titles, dates, about, modified: modified ? new Date(modified).toISOString() : null };
}
/** El primer párrafo de una página, sin formato: ni títulos, insignias, avisos o HTML. */
function firstParagraph(text) {
  const { data, body } = parseFrontmatter(text);
  if (typeof data.description === 'string' && data.description.trim()) return data.description.trim().slice(0, 240);
  const block = body.replace(/```[\s\S]*?```/g, '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n\s*\r?\n/).map((b) => b.trim())
    .find((b) => b && !/^(#|:::|\||[-*+] |\d+\. |import |export |---)/.test(b) && b.replace(/!?\[[^\]]*\]\([^)]*\)|<[^>]+>/g, '').trim());
  return (block || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/^>\s?/gm, '').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 240);
}

const setOf = (root, id) => { const set = docSets(root).find((s) => s.id === (id || '')); if (!set) throw new NecoError(`No hay documentación en ${id}`); return set; };
/** Carpeta de un conjunto de documentación (el de docs/ si `id` está vacío). */
export function docSetDir(root, id) {
  if (!id) return contentDir(root);
  const set = setOf(root, id);
  if (id.includes('#')) throw new NecoError(`${set.name} no tiene páginas`);
  return path.join(root, set.dir);
}

/* ---------- arrancarlas y generarlas ---------- */

/** La web de un conjunto, con su herramienta y su carpeta. */
function siteOf(root, id) {
  const set = setOf(root, id);
  if (!set.site) throw new NecoError(set.main ? 'No hay documentación. Créala con `neco docs init`.' : `${set.name} no tiene web: solo páginas`);
  return { ...set.site, set: set.id, name: set.main ? 'La documentación del proyecto' : set.name, tool: TOOLS.find((t) => t.id === set.site.tool), dir: path.join(root, set.site.dir) };
}

/** [programa, argumentos] para lanzar la herramienta: su paquete con Node, o su programa. */
function launch(root, { tool, dir }, args) {
  const env = necoEnv(), find = (cmd) => whichAll(cmd, env)[0];
  if (tool.cmd) {
    const bin = find(tool.cmd);
    if (!bin) throw new NecoError(`Falta ${tool.name} en este ordenador. Se instala con: ${tool.get}`);
    return [bin, args];
  }
  const at = packageAt(root, dir, tool.pkg), { bin } = JSON.parse(readText(path.join(at, 'package.json'), '{}'));
  return [find('node') || process.execPath, [path.join(at, typeof bin === 'string' ? bin : bin[tool.bin]), ...args]];
}

/** Cómo se instalan sus dependencias: el gestor de paquetes que use el proyecto, y desde la raíz si es un monorepo. */
function installer(root, { dir, name }) {
  const dirs = [...above(root, dir)], own = dirs.findIndex((d) => exists(path.join(d, 'package.json')));
  if (own < 0) throw new NecoError(`${name}: falta su package.json, así que no se sabe qué instalar`);
  const pkgOf = (d) => { try { return JSON.parse(readText(path.join(d, 'package.json'), '{}')); } catch { return {}; } };
  const mono = dirs.slice(own + 1).find((d) => exists(path.join(d, 'pnpm-workspace.yaml')) || (exists(path.join(d, 'package.json')) && pkgOf(d).workspaces));
  const cwd = mono || dirs[own], pm = runnerOf(cwd, pkgOf(cwd));
  if (!whichAll(pm, necoEnv()).length) throw new NecoError(`Este proyecto usa ${pm} y no está en este ordenador. Se instala con: npm install -g ${pm}`);
  return { cwd, pm, args: pm === 'npm' ? ['install', '--no-audit', '--no-fund'] : ['install'] };
}

const quiet = () => ({ ...necoEnv(), NO_COLOR: '1', FORCE_COLOR: '0', BROWSER: 'none', DISABLE_TELEMETRY: '1', ASTRO_TELEMETRY_DISABLED: '1', NEXT_TELEMETRY_DISABLED: '1' });
/** spawn que también vale para los .cmd de Windows, que necesitan la shell y sus rutas entre comillas. */
const start = (cmd, args, opts) => {
  const shell = win && !/\.(exe|com)$/i.test(cmd), q = (a) => (shell && /[\s&()]/.test(a) ? `"${a}"` : a);
  return spawn(q(cmd), args.map(String).map(q), { windowsHide: true, shell, ...opts });
};
const eachLine = (child, onLine) => { for (const s of [child.stdout, child.stderr]) s.on('data', (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach(onLine)); };
/** Ejecuta un programa emitiendo cada línea. Resuelve el código de salida. */
function follow(cmd, args, cwd, onLine, onChild = () => {}) {
  return new Promise((resolve) => {
    const child = trackTask(start(cmd, args, { cwd, env: quiet() }));
    onChild(child);
    eachLine(child, onLine);
    child.on('error', (e) => { onLine(e.message); resolve(127); });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

/** Arranca o genera una web en esta terminal (`start` o `build`); instala sus dependencias la primera vez. */
export function runDocs(root, script, id = '', { port } = {}) {
  const site = siteOf(root, id), run = (cmd, args, cwd) => { const shell = win && !/\.(exe|com)$/i.test(cmd); return spawnSync(shell ? `"${cmd}"` : cmd, args.map(String), { cwd, stdio: 'inherit', shell, env: necoEnv() }).status ?? 1; };
  if (!ready(root, site.dir, site.tool) && !site.tool.cmd) {
    const i = installer(root, site);
    if (run(i.pm, i.args, i.cwd) !== 0) throw new NecoError(`${i.pm} install ha fallado.`);
  }
  return run(...launch(root, site, script === 'build' ? site.tool.build : site.tool.dev(port || site.tool.port)), site.dir);
}

/** Genera la web estática de un conjunto y dice dónde ha quedado. */
export async function buildDocs(root, onLine = () => {}, id = '') {
  const site = siteOf(root, id), { tool, dir } = site;
  if (!tool.cmd && !ready(root, dir, tool)) {
    const i = installer(root, site);
    onLine(`Instalando ${tool.name} (solo la primera vez; puede tardar un par de minutos)…`);
    if (await follow(i.pm, i.args, i.cwd, onLine) !== 0) throw new NecoError(`${i.pm} install ha fallado.`);
  }
  const code = await follow(...launch(root, site, tool.build), dir, onLine);
  if (code !== 0) throw new NecoError(`${tool.name} terminó con código ${code}`);
  return docSets(root).find((s) => s.id === id)?.site?.built;
}

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, HOST, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

/** Las webs de documentación de un proyecto en marcha, una por conjunto, para verlas mientras se editan. */
export class DocsServers {
  constructor(root) { this.root = root; this.all = new Map(); }

  info(id = '', lines = 12) { const w = this.all.get(id); return w ? { state: w.state, url: w.state === 'running' ? w.url : null, name: w.name, tool: w.tool, log: w.log.slice(-lines) } : { state: 'stopped', url: null, log: [] }; }

  /** El estado de todas las que se han arrancado, por conjunto. */
  list() { return Object.fromEntries([...this.all.keys()].map((id) => [id, this.info(id)])); }

  /** Arranca en segundo plano: el estado se consulta con info(). */
  start(id = '') {
    const site = siteOf(this.root, id), cur = this.all.get(id);
    if (cur && ['installing', 'starting', 'running'].includes(cur.state)) return this.info(id);
    const w = { state: 'starting', url: null, log: [], child: null, name: site.name, tool: site.toolName };
    const push = (line) => { w.log.push(line); if (w.log.length > 400) w.log.splice(0, w.log.length - 400); };
    this.all.set(id, w);
    if (!site.tool.cmd && !ready(this.root, site.dir, site.tool)) w.state = 'installing';
    this.#run(site, w, push).catch((e) => { push(e.message); if (w.state !== 'stopped') w.state = 'error'; });
    return this.info(id);
  }

  async #run(site, w, push) {
    const { tool, dir } = site;
    if (w.state === 'installing') {
      const i = installer(this.root, site), code = await follow(i.pm, i.args, i.cwd, push, (child) => { w.child = child; });
      if (w.state !== 'installing') return; // se detuvo mientras instalaba
      if (code !== 0) throw new NecoError(`${i.pm} install ha fallado.`);
    }
    w.state = 'starting';
    const port = await freePort(), [cmd, args] = launch(this.root, site, tool.dev(port));
    if (w.state !== 'starting') return;
    const child = w.child = start(cmd, args, { cwd: dir, env: quiet() });
    eachLine(child, push);
    child.on('error', (e) => push(e.message));
    child.on('exit', (code) => { if (w.child === child) { push(`[${tool.name} terminó: ${code}]`); w.child = null; if (w.state !== 'stopped') w.state = 'error'; } });
    const end = Date.now() + 180000;
    while (Date.now() < end && w.child === child) {
      try {
        if ((await fetch(`http://${HOST}:${port}/`, { signal: AbortSignal.timeout(20000) })).status < 500) {
          // Con otra dirección de base (/docs/…), la que dice la propia herramienta.
          const base = w.log.map((l) => new RegExp(`https?://(?:localhost|127\\.0\\.0\\.1):${port}(/[^\\s"']*)`).exec(l)?.[1]).find(Boolean) || '/';
          w.url = `http://${HOST}:${port}${base}`; w.state = 'running';
          return;
        }
      } catch { /* aún no */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    if (w.child === child) { this.stop(site.set); w.state = 'error'; push(`${tool.name} no respondió a tiempo`); }
  }

  stop(id = '') {
    const w = this.all.get(id), child = w?.child;
    if (!w) return;
    w.child = null; w.state = 'stopped';
    if (!child?.pid) return;
    if (win) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
    else child.kill('SIGTERM');
  }

  stopAll() { for (const id of this.all.keys()) this.stop(id); }
}
