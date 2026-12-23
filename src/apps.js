// Plantillas de aplicación: generan una app nueva a partir de una ya probada (`neco create`).
// Viven en cualquier marketplace como apps/<nombre>/app.yaml + apps/<nombre>/template/**:
//
//   description, stack, tags, origin
//   variables: [{ name, description, default, required }]   → {{neco.<name>}} en contenidos y rutas
//   after: [comandos a ejecutar después, p. ej. npm install]
//   components: [componentes de la biblioteca que ya incluye]
//
// Variables siempre disponibles: carpeta, anio, fecha. Filtros: {{neco.nombre|slug}}, |upper, |lower,
// |title, |json (cadena JSON sin comillas) y |html (escapado); en nombres de archivo, ~ en vez de |
// ({{neco.nombre~slug}}), porque Windows no admite | en rutas. Los archivos _gitignore y _npmrc se
// renombran a .gitignore y .npmrc. Los binarios se copian tal cual.
import fs from 'node:fs';
import path from 'node:path';
import { NecoError, exists, git, isInside, readText, readYaml, slug as slugify, writeText } from './util.js';
import { BUILTIN_MARKETPLACE, CATALOG_DIR, globalMarketplaces, marketplaceDir } from './resources.js';
import { WORKSPACE, findProjectRoot, loadManifest, runtimeDir, ROOT_WS } from './manifest.js';
import { addRepo, isFlat } from './repos.js';

/** Orígenes donde buscar plantillas: --from, el proyecto actual, los globales y el integrado. */
export function appSources({ from, cwd = process.cwd() } = {}) {
  const refs = [];
  if (from) refs.push(from);
  const root = findProjectRoot(cwd);
  if (root && exists(path.join(root, CATALOG_DIR, 'apps'))) refs.push(`./${CATALOG_DIR}`);
  if (root) { try { refs.push(...(loadManifest(root, ROOT_WS).marketplace || [])); } catch { /* manifiesto roto: se ignora aquí */ } }
  refs.push(...globalMarketplaces(), 'builtin');
  const seen = new Set();
  return refs.filter((r) => !seen.has(r) && seen.add(r)).map((ref) => ({ ref, base: root || cwd }));
}

function loadApp(dir, name, source) {
  const data = readYaml(path.join(dir, 'app.yaml'), null);
  if (!data) return null;
  const variables = [].concat(data.variables || []).map((v) => (typeof v === 'string' ? { name: v } : v)).filter((v) => /^[a-zA-Z_][\w]*$/.test(v?.name || ''));
  return {
    name, source, dir, template: path.join(dir, 'template'), version: String(data.version || '1.0.0'),
    description: String(data.description || ''), stack: [].concat(data.stack || []), tags: [].concat(data.tags || []),
    origin: data.origin || '', variables, after: [].concat(data.after || []).map(String), components: [].concat(data.components || []),
    notes: String(data.notes || ''),
  };
}

/** Plantillas disponibles (la primera de cada nombre gana, en el orden de appSources). */
export function listApps(opts = {}) {
  const out = [], names = new Set(), warnings = [];
  for (const { ref, base } of appSources(opts)) {
    let dir;
    try { dir = ref === 'builtin' ? BUILTIN_MARKETPLACE : marketplaceDir(base, ref); } catch (e) { warnings.push(`${ref}: ${e.message}`); continue; }
    if (!exists(dir)) { warnings.push(`${ref}: no existe`); continue; }
    const appsDir = path.join(dir, 'apps');
    if (!exists(appsDir)) continue;
    for (const name of fs.readdirSync(appsDir).sort()) {
      if (names.has(name)) continue;
      const app = loadApp(path.join(appsDir, name), name, ref);
      if (app && exists(app.template)) { out.push(app); names.add(name); }
    }
  }
  return Object.assign(out, { warnings });
}

export function getApp(name, opts = {}) {
  const app = listApps(opts).find((a) => a.name === name);
  if (!app) throw new NecoError(`No hay ninguna plantilla de app "${name}". Mira las que hay con \`neco create\`${opts.from ? '' : ' o indica el marketplace con --from'}.`);
  return app;
}

/* ---------- sustitución ---------- */

const FILTERS = {
  slug: (s) => slugify(s),
  upper: (s) => s.toUpperCase(),
  lower: (s) => s.toLowerCase(),
  title: (s) => s.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()),
  json: (s) => JSON.stringify(s).slice(1, -1),
  html: (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
};
// El separador de filtros es | o ~ (en nombres de archivo: Windows no admite |).
const TOKEN = /\{\{\s*neco\.([a-zA-Z_]\w*)((?:\s*[|~]\s*[a-z]+)*)\s*\}\}/g;

/** Sustituye {{neco.var|filtro}}. Una variable desconocida es un error: mejor que dejar marcas sueltas. */
export function fill(text, vars, where = '') {
  return text.replace(TOKEN, (_, name, filters) => {
    if (!(name in vars)) throw new NecoError(`La plantilla usa {{neco.${name}}}${where ? ` en ${where}` : ''}, pero esa variable no está definida en app.yaml.`);
    return filters.split(/[|~]/).map((f) => f.trim()).filter(Boolean).reduce((v, f) => {
      if (!FILTERS[f]) throw new NecoError(`Filtro desconocido «${f}» en {{neco.${name}}}${where ? ` (${where})` : ''}. Hay: ${Object.keys(FILTERS).join(', ')}.`);
      return FILTERS[f](v);
    }, String(vars[name]));
  });
}

const RENAME = { _gitignore: '.gitignore', _npmrc: '.npmrc', _dockerignore: '.dockerignore', '_env.example': '.env.example' };
const isBinary = (buf) => buf.subarray(0, 8000).includes(0);

function walkFiles(dir, rel = '') {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    const r = rel ? `${rel}/${e.name}` : e.name;
    return e.isDirectory() ? walkFiles(dir, r) : e.isFile() ? [r] : [];
  });
}

/** Variables finales: las del usuario, los valores por defecto (que pueden usar otras variables) y las integradas. */
export function resolveVars(app, given = {}, { folder = '' } = {}) {
  const now = new Date();
  const vars = { carpeta: path.basename(folder || '.'), anio: String(now.getFullYear()), fecha: now.toISOString().slice(0, 10) };
  const missing = [];
  for (const v of app.variables) {
    if (given[v.name] != null && given[v.name] !== '') vars[v.name] = String(given[v.name]);
    else if (v.default != null) {
      // Un valor por defecto que usa una variable que falta no es el error: el error es que falta.
      try { vars[v.name] = fill(String(v.default), vars, `el valor por defecto de ${v.name}`); } catch (e) { if (!missing.length) throw e; vars[v.name] = ''; }
    }
    else if (v.required) missing.push(v);
    else vars[v.name] = '';
  }
  const unknown = Object.keys(given).filter((k) => !app.variables.some((v) => v.name === k));
  return { vars, missing, unknown };
}

/**
 * Crea la app en `dest`. No pisa una carpeta con contenido salvo con force.
 * @returns {{ dest: string, files: string[], vars: Record<string,string>, app: object }}
 */
export function createApp(app, dest, given = {}, { force = false, dryRun = false } = {}) {
  const target = path.resolve(dest);
  if (exists(target) && fs.readdirSync(target).length && !force) throw new NecoError(`${target} ya existe y no está vacía. Usa otra carpeta o --force.`);
  const { vars, missing, unknown } = resolveVars(app, given, { folder: target });
  if (unknown.length) throw new NecoError(`Variables que la plantilla no conoce: ${unknown.join(', ')}. Tiene: ${app.variables.map((v) => v.name).join(', ') || '(ninguna)'}.`);
  if (missing.length) throw new NecoError(`Faltan variables obligatorias: ${missing.map((v) => `${v.name}${v.description ? ` (${v.description})` : ''}`).join(', ')}. Pásalas como nombre=valor.`);
  const files = [];
  const plan = walkFiles(app.template).map((rel) => {
    const parts = rel.split('/').map((p) => RENAME[p] || p);
    const out = fill(parts.join('/'), vars, rel);
    if (out.split('/').some((p) => !p || p === '..' || p === '.' || /[:\\]/.test(p))) throw new NecoError(`Ruta inválida al generar ${rel}: «${out}».`);
    // Todo se sustituye antes de escribir: un error no deja la app a medias.
    const buf = fs.readFileSync(path.join(app.template, rel));
    return { out, content: isBinary(buf) ? buf : Buffer.from(fill(buf.toString('utf8'), vars, rel), 'utf8') };
  });
  const outs = new Set();
  for (const { out } of plan) { if (outs.has(out)) throw new NecoError(`Dos archivos de la plantilla acaban en la misma ruta: ${out}.`); outs.add(out); }
  for (const { out, content } of plan) {
    files.push(out);
    if (dryRun) continue;
    const file = path.join(target, out);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return { dest: target, files, vars, app };
}

/**
 * Una app nueva dentro del proyecto, con su propio git: vacía (un README) o desde una plantilla. Queda en `folder`
 * (por defecto workspace/<nombre>), fuera del git del proyecto, y en sus repositorios como `local`: el dashboard y los
 * asistentes la tratan como a los demás, pero no se descarga de ningún sitio.
 * @returns {{ name: string, path: string, files: number, after: string[], notes: string }}
 */
export function newApp(root, ws, { name, folder, template, vars = {}, from } = {}) {
  const n = slugify(name || '');
  if (!n) throw new NecoError('Ponle un nombre a la app');
  const rt = runtimeDir(root, loadManifest(root, ws)), rel = String(folder || path.posix.join(isFlat(rt) ? path.relative(root, rt).split(path.sep).join('/') : WORKSPACE, n)).trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const dest = path.resolve(root, rel);
  if (!isInside(root, dest) || rel.split('/').some((s) => !s || s === '..' || s.startsWith('.'))) throw new NecoError('La carpeta de la app tiene que estar dentro del proyecto (y no ser oculta)');
  if (exists(dest) && fs.readdirSync(dest).length) throw new NecoError(`${rel} ya existe y no está vacía`);
  if ((loadManifest(root, ws).repos || []).some((r) => r.name === n)) throw new NecoError(`Ya hay un repositorio o una app que se llama ${n}`);
  if (!git(root, ['--version']).ok) throw new NecoError('Hace falta git para crear la app');
  let app = null, files = 1;
  if (template) {
    app = getApp(template, { from, cwd: root });
    // El nombre se pasa a la plantilla si lo pide; el resto de variables, tal cual.
    const given = { ...(app.variables.some((v) => v.name === 'nombre') ? { nombre: name } : {}), ...vars };
    files = createApp(app, dest, given).files.length;
  } else writeText(path.join(dest, 'README.md'), `# ${name}\n\n`);
  // Su propio git, con un primer commit (con la identidad de git del equipo o, si no hay, la de Necodemicon).
  const who = git(dest, ['config', 'user.email']).ok ? [] : ['-c', 'user.name=Necodemicon', '-c', 'user.email=neco@localhost'];
  if (!git(dest, ['init', '-q', '-b', 'main']).ok) throw new NecoError(`No se pudo crear el repositorio de git en ${rel}`);
  git(dest, ['add', '-A']);
  git(dest, [...who, 'commit', '-q', '-m', app ? `App creada con Necodemicon desde ${app.name}` : 'App creada con Necodemicon']);
  // El git del proyecto no la incluye: tiene el suyo.
  if (exists(path.join(root, '.git'))) {
    const gi = path.join(root, '.gitignore'), cur = readText(gi, ''), line = `/${rel}/`;
    if (!cur.split(/\r?\n/).some((l) => l === line || (l === '/workspace/' && rel.startsWith('workspace/')))) writeText(gi, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}# app del proyecto con su propio git\n${line}\n`);
  }
  addRepo(root, ws, { name: n, source: rel, mode: 'local' });
  return { name: n, path: rel, files, after: app?.after || [], notes: app?.notes || '' };
}
