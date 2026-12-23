// Colecciones de recursos: de dónde sale lo que ofrece el Marketplace, y las propias del proyecto.
//
// Una colección es una carpeta (o un repositorio) con la estructura de marketplace/: agents/, skills/, mcps/, templates/…
// y, si quiere, un marketplace.yaml con su nombre y su descripción. Las propias se crean en <manifiesto>/collections/<id>:
// van en el repositorio del manifiesto, así que las tiene todo el equipo, y su origen es una ruta relativa.
import fs from 'node:fs';
import path from 'node:path';
import { KINDS, NecoError, exists, copyDir, isInside, readYaml, rmrf, slug, writeText, writeYaml } from './util.js';
import { DIR, configDir, configName, loadManifest } from './manifest.js';
import { addGlobalMarketplace, allMarketplaces, globalMarketplaces, listNames, listTemplates, loadResource, localBase, marketplaceDir, removeGlobalMarketplace, toGitUrl } from './resources.js';
import { addMarketplace, normKind, removeMarketplace, writeNewResource } from './ops.js';
import YAML from 'yaml';

const META = 'marketplace.yaml', FOLDER = 'collections';
const homeOf = (root) => configDir(root, FOLDER);
const refOf = (root, id) => `${configName(root)}/${FOLDER}/${id}`;
const isOwn = (root, ref) => !toGitUrl(ref) && ref !== 'builtin' && !path.isAbsolute(ref) && isInside(homeOf(root), path.resolve(root, ref)) && path.resolve(root, ref) !== path.resolve(homeOf(root));

/** La carpeta de una colección propia; las demás no se cambian desde aquí. */
function ownDir(root, ref) {
  if (!isOwn(root, String(ref || ''))) throw new NecoError('Esa colección no es de este proyecto: no se puede cambiar desde aquí');
  const dir = path.resolve(root, ref);
  if (!exists(dir)) throw new NecoError(`No existe la colección ${ref}`);
  return dir;
}

function describe(dir) {
  const kinds = {};
  for (const k of KINDS) { const n = listNames(dir, k).length; if (n) kinds[k] = n; }
  const t = listTemplates(dir).length; if (t) kinds.templates = t;
  return { kinds, count: Object.values(kinds).reduce((a, b) => a + b, 0) };
}

/** [{ ref, name, description, type: 'builtin'|'own'|'folder'|'git', global, project, kinds, count, error }] */
export function collections(root, ws) {
  const m = loadManifest(root, ws), global = globalMarketplaces(), out = [];
  for (const ref of allMarketplaces(m)) {
    const base = { ref, name: ref === 'builtin' ? 'Necodemicon' : ref.replace(/^github:/, '').replace(/\.git$/, '').split(/[\\/]/).filter(Boolean).slice(-1)[0] || ref, type: ref === 'builtin' ? 'builtin' : isOwn(root, ref) ? 'own' : toGitUrl(ref) ? 'git' : 'folder', global: global.includes(ref), project: (m.marketplace || []).includes(ref) };
    try {
      const dir = marketplaceDir(root, ref);
      if (!exists(dir)) throw new Error('La carpeta ya no existe');
      const meta = readYaml(path.join(dir, META), {}) || {};
      out.push({ ...base, name: base.type === 'builtin' ? base.name : meta.name || base.name, description: base.type === 'builtin' ? 'La que viene de serie: recursos revisados, listos para usar' : meta.description || '', dir: base.type === 'folder' ? dir : undefined, shared: base.type === 'own' && global.includes(dir), ...describe(dir) });
    } catch (e) { out.push({ ...base, description: '', kinds: {}, count: 0, error: e.message }); }
  }
  // La misma carpeta puede estar en el proyecto (relativa) y en el ordenador (absoluta).
  const own = new Set(out.filter((c) => c.type === 'own').map((c) => path.resolve(root, c.ref)));
  return out.filter((c) => c.type !== 'folder' || !own.has(path.resolve(root, c.ref)));
}

export function createCollection(root, ws, { name, description = '' } = {}) {
  const id = slug(name || '');
  if (!id) throw new NecoError('Ponle un nombre a la colección');
  const dir = path.join(homeOf(root), id);
  if (exists(dir)) throw new NecoError(`Ya hay una colección «${id}»`);
  writeYaml(path.join(dir, META), { name: String(name).trim(), description: String(description).trim() });
  writeText(path.join(dir, 'README.md'), `# ${String(name).trim()}\n\n${String(description).trim() || 'Colección de recursos para asistentes de IA.'}\n\nTiene la estructura de un marketplace de Necodemicon. Para usarla en otro proyecto: Marketplace → Colecciones → Añadir.\n`);
  const ref = refOf(root, id);
  addMarketplace(root, ws, ref);
  return { ref, name: String(name).trim() };
}

export function editCollection(root, { ref, name, description }) {
  const file = path.join(ownDir(root, ref), META), data = readYaml(file, {}) || {};
  if (!String(name || '').trim()) throw new NecoError('Ponle un nombre a la colección');
  writeYaml(file, { ...data, name: String(name).trim(), description: String(description || '').trim() });
}

const trash = (root, from, tag) => {
  const to = path.join(root, DIR, 'cache', 'papelera', `${Date.now()}-${tag}`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try { fs.renameSync(from, to); } catch { if (fs.statSync(from).isDirectory()) copyDir(from, to); else fs.copyFileSync(from, to); rmrf(from); }
  return to;
};

/** Borra una colección propia: la quita del proyecto y guarda su carpeta en la papelera. */
export function deleteCollection(root, ws, ref) {
  const dir = ownDir(root, ref);
  removeMarketplace(root, ws, ref);
  removeGlobalMarketplace(dir);
  return trash(root, dir, `coleccion-${path.basename(dir)}`);
}

/** Mete en la colección un recurso propio del proyecto (una copia) o crea uno nuevo. */
export function addToCollection(root, { ref, kind, name, from, description = '' }) {
  const dir = ownDir(root, ref);
  if (kind === 'templates') return newTemplate(dir, name, description);
  kind = normKind(kind);
  if (from !== 'local') return writeNewResource(dir, kind, name, { description });
  const r = loadResource(localBase(root), kind, name);
  if (!r) throw new NecoError(`No hay ningún recurso propio «${name}»`);
  if (loadResource(dir, kind, name)) throw new NecoError(`La colección ya tiene «${name}»`);
  if (r.dir) copyDir(r.dir, path.join(dir, kind, name)); else { fs.mkdirSync(path.join(dir, kind), { recursive: true }); fs.copyFileSync(r.file, path.join(dir, kind, path.basename(r.file))); }
  return loadResource(dir, kind, name);
}

/** Una plantilla con todo lo que hay en la colección, para añadirlo de una vez. */
function newTemplate(dir, name, description) {
  const id = slug(name || '');
  if (!id) throw new NecoError('Ponle un nombre a la plantilla');
  const file = path.join(dir, 'templates', id, 'template.yaml');
  if (exists(file)) throw new NecoError(`La colección ya tiene la plantilla «${id}»`);
  const lists = Object.fromEntries(KINDS.map((k) => [k, listNames(dir, k)]).filter(([, l]) => l.length));
  if (!Object.keys(lists).length) throw new NecoError('Añade antes algún recurso a la colección: la plantilla los reúne');
  writeYaml(file, { name: id, description: description || `Todo lo de ${path.basename(dir)}`, ...lists });
  return { kind: 'templates', name: id, file };
}

function itemFile(dir, kind, name) {
  if (kind === 'templates') { const t = listTemplates(dir).find((x) => x.name === name || x.id === name); return t ? { file: path.join(dir, 'templates', t.id, 'template.yaml'), dir: path.join(dir, 'templates', t.id) } : null; }
  return loadResource(dir, normKind(kind), name);
}

export function saveCollectionItem(root, { ref, kind, name, text }) {
  const r = itemFile(ownDir(root, ref), kind, name);
  if (!r) throw new NecoError(`La colección no tiene «${name}»`);
  if (!String(text || '').trim()) throw new NecoError('No puede quedar vacío');
  if (/\.ya?ml$/.test(r.file)) { try { YAML.parse(text); } catch (e) { throw new NecoError(`YAML inválido: ${e.message.split('\n')[0]}`); } }
  writeText(r.file, text);
}

export function removeFromCollection(root, { ref, kind, name }) {
  const r = itemFile(ownDir(root, ref), kind, name);
  if (!r) throw new NecoError(`La colección no tiene «${name}»`);
  return trash(root, r.dir || r.file, `${kind}-${path.basename(r.dir || r.file)}`);
}

/** Que se ofrezca también en los demás proyectos de este ordenador. */
export const shareCollection = (root, ref) => addGlobalMarketplace(ownDir(root, ref));
