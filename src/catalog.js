// Catálogo: las piezas del proyecto que ya están probadas, para no volver a escribirlas. Vive en catalog/ con su propio
// git y tiene la forma de un marketplace: subida a un repositorio, otros proyectos la añaden y usan las mismas piezas.
//
//   catalog/components/<nombre>/   un elemento de interfaz o un snippet: component.yaml, su código, test y CHANGELOG.md
//   catalog/apps/<nombre>/         una app base: app.yaml y template/ (src/apps.js)
//   catalog/documents/<nombre>.md  una plantilla de documento, con sus variables en el frontmatter
//
// Cada pieza tiene versión. Al usarla se copia (el código es tuyo, sin dependencias) y se apunta en .necodemicon/uses/
// qué versión se copió, dónde y cómo era: así, cuando la pieza mejora, la copia se actualiza fusionando los cambios que
// le hayas hecho en vez de pisarlos.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import YAML from 'yaml';
import { NecoError, PROTECTED, exists, git, isDir, isInside, listDir, parseFrontmatter, readText, readYaml, rmrf, slug, today, writeText, writeYaml } from './util.js';
import { DIR, ROOT_WS } from './manifest.js';
import { BUILTIN_MARKETPLACE, CATALOG_DIR } from './resources.js';
import { fill, listApps, resolveVars } from './apps.js';
import { getComponent, listComponents, newComponent } from './components.js';
import { commit, hasRepo, initRepo } from './memory/git.js';
import { appList, parseChangelog } from './workspace.js';

const NAME = /^[a-z0-9][a-z0-9-]{0,59}$/;
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const FIRST = '1.0.0';
const FOLDER = { component: 'components', app: 'apps', document: 'documents' };
const posix = (p) => p.split(path.sep).join('/');
export const catalogDir = (root) => path.join(root, CATALOG_DIR);
const usesDir = (root) => path.join(root, DIR, 'uses');

const README = `# Catálogo

Las piezas de este proyecto que ya están probadas. Tiene la forma de un marketplace de Necodemicon: súbelo a un
repositorio y añádelo en otros proyectos con \`neco marketplace add <repositorio>\`.

- \`components/<nombre>/\` — elementos de interfaz y snippets
- \`apps/<nombre>/\` — apps base
- \`documents/<nombre>.md\` — plantillas de documentos

Cada pieza lleva su versión y su CHANGELOG. Los publica Necodemicon (Catálogo → Publicar versión, o \`neco catalog release\`).
`;

/** Crea catalog/ con su git la primera vez que hace falta. */
export function ensureCatalog(root) {
  const dir = catalogDir(root);
  if (!exists(dir)) writeText(path.join(dir, 'README.md'), README);
  if (!hasRepo(dir) && initRepo(dir, 'Catálogo creado') && exists(path.join(root, '.git'))) {
    const gi = path.join(root, '.gitignore'), cur = readText(gi, '') || '', line = `/${CATALOG_DIR}/`;
    if (!cur.split(/\r?\n/).includes(line)) writeText(gi, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}# catálogo del proyecto, con su propio git\n${line}\n`);
  }
  return dir;
}

/* ---------- listar ---------- */
function loadDocument(file, origin) {
  const { data, body } = parseFrontmatter(readText(file, ''));
  const name = path.basename(file, '.md');
  return {
    id: `document:${name}`, kind: 'document', name, title: String(data.title || name), description: String(data.description || ''), version: String(data.version || FIRST),
    tags: [].concat(data.tags || []), dest: String(data.dest || 'docs/{{neco.titulo~slug}}.md'), origin, file, body,
    variables: [].concat(data.variables || []).map((v) => (typeof v === 'string' ? { name: v } : v)).filter((v) => /^[a-zA-Z_]\w*$/.test(v?.name || '')),
  };
}
export function listDocuments(root) {
  const seen = new Set(), out = [];
  for (const [base, origin] of [[catalogDir(root), 'catalog'], [BUILTIN_MARKETPLACE, 'builtin']]) {
    for (const e of listDir(path.join(base, 'documents'))) {
      if (!e.isFile() || !e.name.endsWith('.md') || e.name === 'README.md') continue;
      const d = loadDocument(path.join(base, 'documents', e.name), origin);
      if (!seen.has(d.name)) { seen.add(d.name); out.push(d); }
    }
  }
  return out;
}

/** Todo lo que se puede usar aquí: { exists, dir, pieces, uses }. */
export function overview(root, ws = ROOT_WS) {
  const uses = listUses(root, ws);
  const count = (id) => { const l = uses.filter((u) => u.piece === id); return { uses: l.length, outdated: l.filter((u) => u.outdated).length }; };
  const own = `./${CATALOG_DIR}`;
  const comps = listComponents(root, ws).map(({ dir, ...c }) => ({ ...c, id: `component:${c.name}`, kind: c.type }));
  const apps = listApps({ cwd: root }).map(({ dir, template, source, ...a }) => ({ ...a, id: `app:${a.name}`, kind: 'app', origin: source === own ? 'catalog' : source }));
  const docs = listDocuments(root).map(({ file, body, ...d }) => ({ ...d, stack: [] }));
  return { exists: exists(catalogDir(root)), dir: CATALOG_DIR, pieces: [...comps, ...apps, ...docs].map((x) => ({ ...x, editable: x.origin === 'catalog', ...count(x.id) })), uses };
}

/** Una pieza del catálogo del proyecto (las de los marketplaces no se pueden cambiar). */
function ownPiece(root, id) {
  const [kind, name] = String(id).split(':');
  if (!FOLDER[kind] || !NAME.test(name || '')) throw new NecoError('Esa pieza no existe');
  const p = path.join(catalogDir(root), FOLDER[kind], kind === 'document' ? `${name}.md` : name);
  if (!exists(p)) throw new NecoError(`«${name}» no está en el catálogo del proyecto: haz antes una copia propia`);
  return { kind, name, path: p, card: cardOf(kind, p) };
}
const cardOf = (kind, p) => (kind === 'document' ? p : path.join(p, kind === 'app' ? 'app.yaml' : 'component.yaml'));
const versionOf = (kind, card) => String((kind === 'document' ? parseFrontmatter(readText(card, '')).data : readYaml(card, {})).version || FIRST);

/** El detalle de una pieza: su historial de cambios, si tiene algo sin publicar y dónde se usa. */
export function detail(root, ws, id) {
  const { pieces, uses } = overview(root, ws), piece = pieces.find((x) => x.id === id);
  if (!piece) throw new NecoError('Esa pieza ya no está');
  const [kind, name] = id.split(':');
  const dir = kind === 'component' ? getComponent(root, ws, name).dir : kind === 'app' ? listApps({ cwd: root }).find((a) => a.name === name).dir : null;
  const text = (dir && readText(path.join(dir, 'CHANGELOG.md'), '')) || '';
  return {
    ...piece, changelog: text, history: text ? parseChangelog(text) : null,
    body: kind === 'document' ? listDocuments(root).find((d) => d.name === name).body : undefined,
    unreleased: piece.editable ? unreleased(root, id) : null, usages: uses.filter((u) => u.piece === id),
  };
}
const tagOf = (id, version) => `${id.replace(':', '/')}@${version}`;
const tag = (dir, id, version) => git(dir, ['tag', '-f', tagOf(id, version)]);
/** Ficheros de la pieza que han cambiado desde su última versión publicada (null: esa versión no está etiquetada). */
function unreleased(root, id) {
  const dir = catalogDir(root), own = ownPiece(root, id), rel = posix(path.relative(dir, own.path)), ref = tagOf(id, versionOf(own.kind, own.card));
  if (!hasRepo(dir) || !git(dir, ['rev-parse', '-q', '--verify', `refs/tags/${ref}`]).ok) return null;
  git(dir, ['add', '--all', '--intent-to-add', '--', rel]);
  return git(dir, ['-c', 'core.quotepath=false', 'diff', '--name-only', ref, '--', rel]).out.split('\n').filter(Boolean).map((f) => posix(path.relative(rel, f)) || path.basename(f));
}

/* ---------- crear ---------- */
const checkName = (name) => { if (!NAME.test(name || '')) throw new NecoError('Nombre no válido: minúsculas, números y guiones (p. ej. selector-fecha)'); };
const firstLog = (name, text) => `# Cambios de ${name}\n\n## [${FIRST}] - ${today()}\n\n- ${text}\n`;

/** Pieza nueva: component, snippet, app o document. */
export function create(root, { kind = 'component', name, description = '', stack, design, title } = {}) {
  checkName(name);
  const base = ensureCatalog(root), id = `${kind === 'snippet' ? 'component' : kind}:${name}`;
  if (kind === 'document') {
    const f = path.join(base, 'documents', `${name}.md`);
    if (exists(f)) throw new NecoError(`Ya existe la plantilla ${name}`);
    const card = { title: title || name, description: description || `Plantilla ${name}`, version: FIRST, tags: [], dest: 'docs/{{neco.titulo~slug}}.md', variables: [] };
    writeText(f, `---\n${YAML.stringify(card, { lineWidth: 0 })}---\n\n# {{neco.titulo}}\n\nCreado el {{neco.fecha}}.\n\n## Contexto\n\n## Detalle\n`);
  } else if (kind === 'app') {
    const d = path.join(base, 'apps', name);
    if (exists(d)) throw new NecoError(`Ya existe la app base ${name}`);
    writeYaml(path.join(d, 'app.yaml'), { description: description || `App base ${name}`, version: FIRST, stack: [].concat(stack || []), tags: [], variables: [{ name: 'nombre', description: 'Nombre de la app', required: true }], after: [] });
    writeText(path.join(d, 'template', 'README.md'), '# {{neco.nombre}}\n\nCreada el {{neco.fecha}}.\n');
    writeText(path.join(d, 'CHANGELOG.md'), firstLog(name, 'Primera versión.'));
  } else if (kind === 'component' || kind === 'snippet') {
    const { dir } = newComponent(root, { name, description, type: kind, stack: stack?.length ? stack : kind === 'snippet' ? ['js'] : ['web-component'], design, base: path.join(base, 'components') });
    writeText(path.join(dir, 'CHANGELOG.md'), firstLog(name, 'Primera versión.'));
  } else throw new NecoError('Ese tipo de pieza no existe');
  commit(base, `${name} ${FIRST}`);
  tag(base, id, FIRST);
  return { id };
}

/** Copia una pieza de un marketplace al catálogo del proyecto para cambiarla. */
export function adopt(root, ws, id) {
  const [kind, name] = String(id).split(':');
  const src = kind === 'component' ? getComponent(root, ws, name) : kind === 'app' ? listApps({ cwd: root }).find((a) => a.name === name) : listDocuments(root).find((d) => d.name === name);
  if (!src) throw new NecoError('Esa pieza ya no está');
  const base = ensureCatalog(root), to = path.join(base, FOLDER[kind], kind === 'document' ? `${name}.md` : name);
  if (exists(to)) return { id };
  const from = src.origin || src.source;
  fs.cpSync(kind === 'document' ? src.file : src.dir, to, { recursive: true });
  // La que ya era del proyecto se muda: dos copias con el mismo nombre se taparían la una a la otra.
  if (from === 'local') rmrf(src.dir);
  const version = versionOf(kind, cardOf(kind, to)), log = path.join(to, 'CHANGELOG.md');
  if (kind !== 'document' && !exists(log)) writeText(log, `# Cambios de ${name}\n\n## [${version}] - ${today()}\n\n- ${from === 'local' ? 'Entra en el catálogo' : `Copiada de ${from === 'builtin' ? 'Necodemicon' : from}`}.\n`);
  commit(base, `${name} ${version}, copiada de ${from}`);
  tag(base, id, version);
  return { id };
}

/** Convierte código que ya está en una app en una pieza del catálogo; el original queda enlazado a ella como un uso. */
export function harvest(root, { name, description = '', type = 'component', stack = [], tags = [], files = [], usage = '' } = {}) {
  checkName(name);
  const list = [...new Set([].concat(files).map((f) => posix(path.normalize(String(f).trim()))).filter((f) => f && f !== '.'))];
  if (!list.length) throw new NecoError('Elige al menos un fichero');
  const abs = list.map((f) => {
    const p = path.resolve(root, f);
    if (!isInside(root, p) || posix(path.relative(root, p)).split('/').some((s) => s === '.git' || s === DIR)) throw new NecoError(`${f} no está en el código del proyecto`);
    if (!exists(p) || isDir(p)) throw new NecoError(`No existe el fichero ${f}`);
    // Lo mismo que protege el MCP: si no, una IA de fuera podría leerlo pasando por el catálogo.
    if (PROTECTED.some((re) => re.test(posix(path.relative(root, p))))) throw new NecoError(`${f} puede llevar contraseñas: no se guarda en el catálogo`);
    return p;
  });
  const base = ensureCatalog(root), dir = path.join(base, 'components', name);
  if (exists(dir)) throw new NecoError(`Ya hay una pieza «${name}» en el catálogo`);
  // La carpeta común de todos: lo que cuelga de ella se conserva dentro de la pieza.
  let common = path.dirname(abs[0]);
  while (!abs.every((f) => isInside(common, f))) common = path.dirname(common);
  const rel = abs.map((f) => posix(path.relative(common, f))), from = posix(path.relative(root, common)) || 'la raíz';
  abs.forEach((f, i) => copyTo(f, path.join(dir, rel[i])));
  const tests = rel.filter((f) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(f)), code = rel.filter((f) => !tests.includes(f));
  if (!code.length) { rmrf(dir); throw new NecoError('Solo has elegido tests: añade el código'); }
  writeYaml(path.join(dir, 'component.yaml'), {
    description: description || `Sacado de ${from}`, version: FIRST, type: type === 'snippet' ? 'snippet' : 'component', stack: [].concat(stack), tags: [].concat(tags), files: code,
    ...(tests.some((f) => /\.[cm]?js$/.test(f)) ? { test: 'node --test' } : {}), ...(usage ? { usage } : {}),
  });
  writeText(path.join(dir, 'CHANGELOG.md'), firstLog(name, `Primera versión, sacada de ${from}.`));
  commit(base, `${name} ${FIRST}, sacado de ${from}`);
  tag(base, `component:${name}`, FIRST);
  recordUse(root, { piece: `component:${name}`, version: FIRST, dest: common, dir, files: code });
  return { id: `component:${name}`, files: rel };
}

/** Quita una pieza del catálogo. Sigue en su git, y las copias que se hayan usado no se tocan. */
export function removePiece(root, id) {
  const own = ownPiece(root, id);
  rmrf(own.path);
  commit(catalogDir(root), `Quita ${own.name}`);
}

/** La ficha de una pieza (component.yaml, app.yaml o la plantilla entera de un documento), para editarla. */
export const readCard = (root, id) => { const own = ownPiece(root, id); return { text: readText(own.card, ''), path: posix(path.relative(root, own.card)) }; };
export function saveCard(root, id, text) {
  const own = ownPiece(root, id);
  let data;
  try { data = YAML.parse(own.kind === 'document' ? /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '' : text); } catch (e) { throw new NecoError(`La ficha no es YAML válido: ${e.message.split('\n')[0]}`); }
  if (!data || typeof data !== 'object') throw new NecoError(own.kind === 'document' ? 'Falta la ficha del principio (entre ---)' : 'La ficha está vacía');
  writeText(own.card, text);
}

/** Guarda un fichero de código de una pieza del catálogo. */
export function saveFile(root, id, file, text) {
  const own = ownPiece(root, id), f = path.resolve(own.path, String(file || ''));
  if (own.kind === 'document' || !isInside(own.path, f) || !exists(f)) throw new NecoError('Ese fichero no es de la pieza');
  writeText(f, String(text));
}

/** Carpetas donde suele ir una pieza (para elegir) y ficheros de código que se pueden guardar como pieza. */
const SKIP = /^(node_modules|dist|build|out|coverage|vendor|target|public|static|assets|\..*)$/;
export function places(root, ws = ROOT_WS) {
  const dirs = [], files = [];
  const visit = (abs, rel, depth) => {
    if (dirs.length >= 400 || files.length >= 4000) return;
    for (const e of listDir(abs)) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP.test(e.name) && depth < 7) { dirs.push(r); visit(path.join(abs, e.name), r, depth + 1); } } else if (/\.(m?[jt]sx?|vue|svelte|astro|css|scss|html|py|go|rs|java|kt|php|rb|cs|sql|sh)$/i.test(e.name)) files.push(r);
    }
  };
  for (const a of appList(root, ws)) if (!a.project && exists(a.dir) && isInside(root, a.dir)) { const r = posix(path.relative(root, a.dir)); dirs.push(r); visit(a.dir, r, 0); }
  if (!dirs.length) for (const e of listDir(root)) if (e.isDirectory() && !SKIP.test(e.name) && !['docs', 'notebook', 'pocket', 'media', 'diagrams', 'runtimes', CATALOG_DIR].includes(e.name)) { dirs.push(e.name); visit(path.join(root, e.name), e.name, 1); }
  return { dirs, files };
}

/* ---------- versiones ---------- */
export function bump(version, level) {
  const [a, b, c] = (SEMVER.exec(version)?.slice(1) || [1, 0, 0]).map(Number);
  return level === 'major' ? `${a + 1}.0.0` : level === 'minor' ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;
}
/** Publica una versión: sube el número, apunta los cambios en su CHANGELOG y la etiqueta en el git del catálogo. */
export function release(root, id, { level = 'patch', notes = '' } = {}) {
  const own = ownPiece(root, id), dir = ensureCatalog(root);
  const lines = [].concat(notes).flatMap((n) => String(n).split(/\r?\n/)).map((l) => l.replace(/^\s*[-*]\s*/, '').trim()).filter(Boolean);
  if (!lines.length) throw new NecoError('Cuenta qué ha cambiado: es lo que leerá quien la use');
  if (unreleased(root, id)?.length === 0) throw new NecoError('No hay cambios desde la última versión');
  const version = bump(versionOf(own.kind, own.card), level), text = readText(own.card, '');
  // Se cambia solo el número: los comentarios y el orden de la ficha se conservan.
  const front = own.kind === 'document' ? /^---\r?\n([\s\S]*?)\r?\n---/.exec(text) : null, doc = YAML.parseDocument(front ? front[1] : text);
  doc.set('version', version);
  const card = doc.toString({ lineWidth: 0 });
  writeText(own.card, front ? `---\n${card.trimEnd()}\n---${text.slice(front[0].length)}` : card);
  if (own.kind !== 'document') {
    const log = path.join(own.path, 'CHANGELOG.md'), cur = readText(log, '') || `# Cambios de ${own.name}\n`;
    const entry = `## [${version}] - ${today()}\n\n${lines.map((l) => `- ${l}`).join('\n')}\n`, at = cur.search(/^## /m);
    writeText(log, at < 0 ? `${cur.trimEnd()}\n\n${entry}` : `${cur.slice(0, at)}${entry}\n${cur.slice(at)}`);
  }
  commit(dir, `${own.name} ${version}: ${lines[0]}`);
  tag(dir, id, version);
  return { id, version };
}

/* ---------- usar ---------- */
const lf = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const hash = (file) => { try { return crypto.createHash('sha1').update(lf(file)).digest('hex'); } catch { return null; } };
function copyTo(from, to) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); }

/** Guarda qué se copió y cómo era: la base con la que se fusionará la próxima versión. */
function recordUse(root, { piece, version, dest, dir, files }) {
  const rel = posix(path.relative(root, dest)) || '.';
  const id = `${piece.replace(':', '-')}--${slug(rel).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'raiz'}`.slice(0, 120), at = path.join(usesDir(root), id);
  rmrf(at);
  for (const f of files) copyTo(path.join(dir, f), path.join(at, 'base', f));
  writeYaml(path.join(at, 'use.yaml'), { piece, version, dest: rel, files, date: today() });
  return id;
}

/** Copia una pieza a una carpeta (relativa a `cwd`, por defecto la raíz del proyecto) y lo apunta. */
export function use(root, ws, name, dest, { force = false, cwd = root } = {}) {
  const c = getComponent(root, ws, name), target = path.resolve(cwd, dest || '.'), rel = posix(path.relative(root, target)) || '.';
  const clash = c.files.filter((f) => exists(path.join(target, f)));
  if (clash.length && !force) throw new NecoError(`Ya existen en ${rel}: ${clash.join(', ')} (usa --force para sobrescribir)`);
  for (const f of c.files) copyTo(path.join(c.dir, f), path.join(target, f));
  // Fuera del proyecto se copia, pero no se apunta.
  if (rel === '.' || isInside(root, target)) recordUse(root, { piece: `component:${name}`, version: c.version, dest: target, dir: c.dir, files: c.files });
  return { target, dest: rel, files: c.files, version: c.version, usage: c.usage };
}

/**
 * Dónde se usa cada pieza y cómo está: `modified` (ficheros que has cambiado), `outdated` (hay una versión nueva) y
 * `missing` (ficheros que ya no están).
 */
export function listUses(root, ws = ROOT_WS) {
  const entries = listDir(usesDir(root)).filter((e) => e.isDirectory());
  if (!entries.length) return [];
  const comps = new Map(listComponents(root, ws).map((c) => [`component:${c.name}`, c]));
  return entries.map((e) => {
    const at = path.join(usesDir(root), e.name), u = readYaml(path.join(at, 'use.yaml'), null);
    if (!u?.piece || !Array.isArray(u.files)) return null;
    const c = comps.get(u.piece), dest = path.join(root, u.dest), base = Object.fromEntries(u.files.map((f) => [f, hash(path.join(at, 'base', f))]));
    const missing = u.files.filter((f) => !exists(path.join(dest, f)));
    return {
      id: e.name, piece: u.piece, name: u.piece.split(':')[1], version: u.version, latest: c?.version || null, dest: u.dest, files: u.files, date: String(u.date || ''), missing, gone: !c,
      modified: u.files.filter((f) => !missing.includes(f) && hash(path.join(dest, f)) !== base[f]),
      outdated: !!c && c.files.some((f) => !u.files.includes(f) || hash(path.join(c.dir, f)) !== base[f]),
    };
  }).filter(Boolean).sort((a, b) => a.dest.localeCompare(b.dest) || a.name.localeCompare(b.name));
}
/** Deja de seguir una copia (el código se queda). */
export function forgetUse(root, id) {
  if (!/^[\w-]+$/.test(id || '')) throw new NecoError('Ese uso no existe');
  rmrf(path.join(usesDir(root), id));
}

/** Aplica sobre `mine` lo que cambia entre `base` y `theirs`. → { text, conflicts } */
function merge3(mine, base, theirs, labels) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-merge-'));
  try {
    for (const [k, v] of Object.entries({ mine, base, theirs })) fs.writeFileSync(path.join(tmp, k), v);
    const r = git(tmp, ['merge-file', '-p', ...labels.flatMap((l) => ['-L', l]), 'mine', 'base', 'theirs']);
    const conflicts = r.ok ? 0 : (r.raw.match(/^<{7} /gm) || []).length;
    if (!r.ok && !conflicts) throw new NecoError(`No se ha podido fusionar: ${r.err.split('\n')[0] || 'hace falta git'}`);
    return { text: r.raw, conflicts };
  } finally { rmrf(tmp); }
}
/** Lo que haría actualizar un uso: por fichero, qué cambia y si choca con lo tuyo. */
function planUpdate(root, ws, id, { replace = false } = {}) {
  const u = listUses(root, ws).find((x) => x.id === id);
  if (!u) throw new NecoError('Ese uso ya no está apuntado');
  if (u.gone) throw new NecoError(`«${u.name}» ya no está en el catálogo ni en los marketplaces`);
  const c = getComponent(root, ws, u.name), base = path.join(usesDir(root), id, 'base'), dest = path.join(root, u.dest);
  const read = (f) => (exists(f) ? lf(f) : null);
  const files = c.files.map((file) => {
    const theirs = read(path.join(c.dir, file)), mine = read(path.join(dest, file)), old = read(path.join(base, file));
    if (mine === null) return { file, action: 'nuevo', text: theirs, conflicts: 0 };
    if (mine === theirs) return { file, action: 'igual', text: mine, conflicts: 0, mine };
    if (replace || mine === old) return { file, action: 'actualiza', text: theirs, conflicts: 0, mine };
    return { file, action: 'fusiona', mine, ...merge3(mine, old ?? '', theirs, ['Tu copia', `${u.name} ${u.version}`, `${u.name} ${c.version}`]) };
  });
  return { use: u, piece: c, files, conflicts: files.reduce((n, f) => n + f.conflicts, 0), leftovers: u.files.filter((f) => !c.files.includes(f) && !u.missing.includes(f)) };
}
/** Un diff de git con lo que va a cambiar, para verlo antes. */
export function previewUpdate(root, ws, id, opts) {
  const plan = planUpdate(root, ws, id, opts), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-diff-'));
  try {
    const diff = plan.files.filter((f) => f.action !== 'igual').map((f) => {
      writeText(path.join(tmp, 'a', f.file), f.mine ?? ''); writeText(path.join(tmp, 'b', f.file), f.text);
      return git(tmp, ['-c', 'core.quotepath=false', '-c', 'core.autocrlf=false', 'diff', '--no-index', '--no-color', '--', `a/${f.file}`, `b/${f.file}`]).raw.replace(/^diff --git .*$/m, `diff --git a/${f.file} b/${f.file}`);
    }).join('');
    return { name: plan.use.name, from: plan.use.version, to: plan.piece.version, dest: plan.use.dest, modified: plan.use.modified, conflicts: plan.conflicts, files: plan.files.map(({ file, action, conflicts }) => ({ file, action, conflicts })), leftovers: plan.leftovers, diff };
  } finally { rmrf(tmp); }
}
/** Actualiza una copia a la versión de ahora. Si choca no escribe nada, salvo que se pida dejar los choques marcados. */
export function updateUse(root, ws, id, { replace = false, conflicts: allow = false } = {}) {
  const plan = planUpdate(root, ws, id, { replace }), dest = path.join(root, plan.use.dest);
  if (plan.conflicts && !allow) throw new NecoError(`Tus cambios chocan con la versión nueva en ${plan.files.filter((f) => f.conflicts).map((f) => f.file).join(', ')}`);
  for (const f of plan.files) {
    if (f.action === 'igual') continue;
    const to = path.join(dest, f.file), crlf = exists(to) && fs.readFileSync(to, 'utf8').includes('\r\n');
    writeText(to, crlf ? f.text.replace(/\n/g, '\r\n') : f.text);
  }
  recordUse(root, { piece: plan.use.piece, version: plan.piece.version, dest, dir: plan.piece.dir, files: plan.piece.files });
  return { name: plan.use.name, version: plan.piece.version, conflicts: plan.conflicts, dest: plan.use.dest, leftovers: plan.leftovers };
}

/* ---------- documentos ---------- */
/** Rellena una plantilla de documento. Sin `write`, solo dice cómo quedaría. */
export function fillDocument(root, name, { title, vars = {}, dest, write = true } = {}) {
  const d = listDocuments(root).find((x) => x.name === name);
  if (!d) throw new NecoError(`No hay ninguna plantilla de documento «${name}»`);
  if (!String(title || '').trim()) throw new NecoError('Ponle un título');
  const { vars: values, missing, unknown } = resolveVars({ variables: d.variables }, vars, { folder: root });
  if (unknown.length) throw new NecoError(`La plantilla no usa: ${unknown.join(', ')}`);
  if (missing.length) throw new NecoError(`Falta: ${missing.map((v) => v.description || v.name).join(', ')}`);
  const all = { ...values, titulo: String(title).trim() };
  const rel = posix(path.normalize(fill(dest || d.dest, all, 'el destino'))), file = path.resolve(root, rel), text = fill(d.body, all, name).replace(/^\s+/, '');
  if (!isInside(root, file) || !/\.mdx?$/i.test(rel) || rel.split('/').some((s) => s === '.git' || s === DIR)) throw new NecoError('El documento tiene que ser un .md dentro del proyecto');
  if (write) { if (exists(file)) throw new NecoError(`Ya existe ${rel}`); writeText(file, text); }
  return { path: rel, title: all.titulo, text };
}
