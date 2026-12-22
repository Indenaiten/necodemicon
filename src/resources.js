import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homePath, necoHome } from './home.js';
import { KINDS, KIND_SINGULAR, readText, readYaml, writeYaml, exists, listDir, isDir, parseFrontmatter, git, slug, NecoError } from './util.js';
import { configDir, entry, toList } from './manifest.js';

export const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BUILTIN_MARKETPLACE = path.join(PKG_ROOT, 'marketplace');
/** El catálogo del proyecto (src/catalog.js), con la forma de un marketplace: sus componentes se ven sin añadirlos. */
export const CATALOG_DIR = 'catalog';

const globalFile = () => homePath('marketplaces.yaml');

/** Marketplaces de este ordenador: se ofrecen en todos los proyectos y al crear apps con `neco create`. */
export function globalMarketplaces() {
  const v = readYaml(globalFile(), []);
  return Array.isArray(v) ? v.map(String) : [];
}
export function addGlobalMarketplace(ref) {
  if (!ref) throw new NecoError('Uso: neco marketplace add <ruta|github:org/repo|URL> --global');
  // Las rutas se guardan absolutas: el archivo global se usa desde cualquier carpeta.
  const value = /^(github:|https?:\/\/|git@|ssh:\/\/)/.test(ref) || ref === 'builtin' ? ref : path.resolve(ref);
  const list = globalMarketplaces();
  if (!list.includes(value)) writeYaml(globalFile(), [...list, value]);
  return value;
}
export function removeGlobalMarketplace(ref) {
  const abs = path.resolve(ref);
  writeYaml(globalFile(), globalMarketplaces().filter((x) => x !== ref && x !== abs));
}

/** Lo que trae una colección, sin proyecto de por medio: [{ kind, name, description, category }]. */
export function marketplaceItems(ref) {
  const dir = marketplaceDir(necoHome(), ref);
  if (!exists(dir)) throw new NecoError(`No existe la carpeta ${dir}`);
  return [
    ...listTemplates(dir).map((t) => ({ kind: 'templates', name: t.name, description: t.description || '' })),
    ...KINDS.flatMap((kind) => listNames(dir, kind).map((name) => { const r = loadResource(dir, kind, name); return { kind, name, description: r?.description || '', category: r?.data?.category }; })),
  ];
}
/** Las colecciones de este ordenador, la de serie incluida, con lo que trae cada una (o por qué no se puede leer). */
export function globalCollections() {
  return ['builtin', ...globalMarketplaces().filter((x) => x !== 'builtin')].map((ref) => { try { return { ref, items: marketplaceItems(ref) }; } catch (e) { return { ref, items: [], error: e.message }; } });
}

/** Carpeta local de un marketplace. Los de git se clonan una vez en ~/.necodemicon/cache y los comparten todos los proyectos. */
export function marketplaceDir(root, ref, { refresh = false } = {}) {
  if (ref === 'builtin') return BUILTIN_MARKETPLACE;
  const gitUrl = toGitUrl(ref);
  if (!gitUrl) return path.resolve(root, ref);
  const dir = homePath('cache', 'marketplace', slug(ref));
  if (!exists(path.join(dir, '.git'))) {
    const branch = /^github:[^@#]+@([^#]+)$/.exec(ref)?.[1];
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    const r = git(path.dirname(dir), ['clone', '--depth', '1', ...(branch ? ['--branch', branch] : []), gitUrl, dir]);
    if (!r.ok) throw new NecoError(`No se pudo clonar el marketplace ${ref}: ${r.err.split('\n').pop()}`);
  } else if (refresh) {
    git(dir, ['pull', '--ff-only']);
  }
  return dir;
}

export function toGitUrl(ref) {
  const gh = /^github:([^@#]+?)(?:@([^#]+))?$/.exec(ref);
  if (gh) return `https://github.com/${gh[1]}.git`;
  if (/^(https?:\/\/|git@|ssh:\/\/|file:\/\/).+/.test(ref)) return ref;
  return null;
}

/** Load one resource of a kind by name from a base directory. */
export function loadResource(base, kind, name) {
  let file, dir;
  if (kind === 'skills') {
    dir = path.join(base, 'skills', name);
    file = path.join(dir, 'SKILL.md');
  } else if (kind === 'tools' || kind === 'components') {
    dir = path.join(base, kind, name);
    file = path.join(dir, kind === 'tools' ? 'tool.yaml' : 'component.yaml');
    if (!exists(file)) return null;
    const data = readYaml(file) || {};
    return { kind, name, description: data.description || '', data, file, dir };
  } else if (kind === 'hooks' || kind === 'mcps') {
    file = [path.join(base, kind, `${name}.yaml`), path.join(base, kind, `${name}.yml`), path.join(base, kind, `${name}.json`)].find(exists);
  } else {
    file = path.join(base, kind, `${name}.md`);
  }
  if (!file || !exists(file)) return null;
  const text = readText(file);
  if (kind === 'hooks' || kind === 'mcps') {
    const data = readYaml(file) || {};
    return { kind, name, description: data.description || '', data, file };
  }
  const { data, body } = parseFrontmatter(text);
  return { kind, name, description: data.description || firstLine(body), data, body, file, dir };
}

function firstLine(body) {
  const l = (body || '').split(/\r?\n/).map((s) => s.replace(/^#+\s*/, '').trim()).find(Boolean);
  return l ? l.slice(0, 140) : '';
}

/** List names of all resources of a kind in a base directory. */
export function listNames(base, kind) {
  const d = path.join(base, kind);
  if (kind === 'skills') return listDir(d).filter((e) => e.isDirectory() && exists(path.join(d, e.name, 'SKILL.md'))).map((e) => e.name);
  if (kind === 'tools') return listDir(d).filter((e) => e.isDirectory() && exists(path.join(d, e.name, 'tool.yaml'))).map((e) => e.name);
  if (kind === 'components') return listDir(d).filter((e) => e.isDirectory() && exists(path.join(d, e.name, 'component.yaml'))).map((e) => e.name);
  const exts = kind === 'hooks' || kind === 'mcps' ? /\.(ya?ml|json)$/ : /\.md$/;
  return listDir(d).filter((e) => e.isFile() && exts.test(e.name) && e.name !== 'README.md').map((e) => e.name.replace(exts, ''));
}

export function localBase(root) { return configDir(root, 'resources'); }

export function listTemplates(base) {
  const d = path.join(base, 'templates');
  return listDir(d).filter((e) => e.isDirectory() && exists(path.join(d, e.name, 'template.yaml'))).map((e) => {
    const t = readYaml(path.join(d, e.name, 'template.yaml')) || {};
    return { name: t.name || e.name, id: e.name, description: t.description || '', data: t };
  });
}

/** Parse "marketplaceRef#templates/name". */
export function parseTemplateRef(ref) {
  const i = ref.lastIndexOf('#');
  if (i < 0) return { market: 'builtin', path: ref.startsWith('templates/') ? ref : `templates/${ref}` };
  return { market: ref.slice(0, i), path: ref.slice(i + 1) };
}

/**
 * Resolve every resource of the manifest: templates first, then direct entries
 * (direct entries override template ones with the same name).
 */
export function resolveResources(root, m, { onWarn = () => {} } = {}) {
  const markets = (m.marketplace || []).map((ref) => {
    try { return { ref, dir: marketplaceDir(root, ref) }; } catch (e) { onWarn(e.message); return null; }
  }).filter(Boolean);
  const local = localBase(root), own = path.join(root, CATALOG_DIR);
  const out = Object.fromEntries(KINDS.map((k) => [k, []]));
  const templates = [];
  const memory = [...(m.memory || [])];

  const find = (kind, name, from) => {
    if (!from || from === 'local') {
      const r = loadResource(local, kind, name);
      if (r) return { ...r, origin: 'local', source: 'local' };
      if (from === 'local') return null;
    }
    if (kind === 'components' && !from) { const r = loadResource(own, kind, name); if (r) return { ...r, origin: 'catalog', source: 'catalog' }; }
    for (const mk of markets) {
      if (from && from !== mk.ref) continue;
      const r = loadResource(mk.dir, kind, name);
      if (r) return { ...r, origin: mk.ref, source: mk.ref };
    }
    return null;
  };

  for (const tref of m.templates || []) {
    const { market, path: tpath } = parseTemplateRef(tref);
    let dir;
    try { dir = marketplaceDir(root, market); } catch (e) { onWarn(e.message); continue; }
    const t = readYaml(path.join(dir, tpath, 'template.yaml'));
    if (!t) { onWarn(`Plantilla no encontrada: ${tref}`); continue; }
    const tname = t.name || path.basename(tpath);
    const count = { total: 0 };
    for (const k of KINDS) {
      for (const e of toList(t[k]).map(entry)) {
        // template resources: template folder first, then its marketplace
        let r = loadResource(path.join(dir, tpath), k, e.name) || loadResource(dir, k, e.name);
        if (!r) { onWarn(`[${tname}] ${KIND_SINGULAR[k]} no encontrado: ${e.name}`); continue; }
        out[k].push({ ...r, origin: tname, source: market, fromTemplate: true, template: tref, entry: e });
        count.total++;
      }
    }
    for (const mem of t.memory || []) if (!memory.find((x) => x.name === mem.name)) memory.push({ ...mem, fromTemplate: true, template: tref });
    templates.push({ ref: tref, name: tname, description: t.description || '', repo: market, path: tpath, resources: count.total });
  }

  for (const k of KINDS) {
    for (const e of m[k] || []) {
      const r = find(k, e.name, e.from);
      if (!r) { onWarn(`${KIND_SINGULAR[k]} no encontrado: ${e.name}${e.from ? ` (${e.from})` : ''}`); out[k].push({ kind: k, name: e.name, description: '', origin: e.from || '?', missing: true }); continue; }
      out[k] = out[k].filter((x) => x.name !== e.name);
      out[k].push({ ...r, fromTemplate: false, entry: e });
    }
  }
  for (const name of listNames(own, 'components')) {
    if (!out.components.some((x) => x.name === name)) out.components.push({ ...loadResource(own, 'components', name), origin: 'catalog', source: 'catalog', fromTemplate: false });
  }
  const mcp = necodemiconMcp(m, out.mcps);
  if (mcp) out.mcps.push(mcp);
  // La skill que explica cómo se trabaja en un proyecto de Necodemicon va con su MCP.
  if (m.necodemicon_mcp !== false && !out.skills.some((r) => r.name === 'necodemicon')) out.skills.push({ ...loadResource(BUILTIN_MARKETPLACE, 'skills', 'necodemicon'), builtin: true, fromTemplate: false, origin: 'necodemicon', source: 'necodemicon' });
  return { resources: out, templates, memory, markets };
}

/**
 * El MCP de Necodemicon, que va en todos los proyectos salvo con `necodemicon_mcp: false` en el manifiesto: da a la
 * IA el proyecto entero (código, documentación, memoria, decisiones, planner, servicios y git) y registra cada
 * llamada. Si el proyecto también tiene el MCP del planner, este no repite sus herramientas.
 */
export function necodemiconMcp(m, mcps = []) {
  if (m.necodemicon_mcp === false || mcps.some((r) => r.name === 'necodemicon')) return null;
  const planner = mcps.some((r) => r.name === 'planner' && !r.missing);
  return {
    kind: 'mcps', name: 'necodemicon', builtin: true, fromTemplate: false, origin: 'necodemicon', source: 'necodemicon',
    description: 'El proyecto para la IA: código, documentación, memoria, decisiones, planner, servicios y git. Cada llamada queda registrada.',
    data: { command: 'neco', args: ['mcp', 'serve', ...(planner ? ['--no-planner'] : [])] },
  };
}

/** Los del proyecto y los de este ordenador. */
export const allMarketplaces = (m) => [...new Set([...(m.marketplace || []), ...globalMarketplaces()])];

/** Everything available to add: local resources + marketplaces + templates. */
export function catalog(root, m, { q = '', kind = '', refresh = false } = {}) {
  const items = [];
  const sources = [{ ref: 'local', dir: localBase(root) }];
  for (const ref of allMarketplaces(m)) {
    try { sources.push({ ref, dir: marketplaceDir(root, ref, { refresh }) }); } catch { /* sin conexión o ya no existe */ }
  }
  const needle = q.toLowerCase();
  for (const s of sources) {
    for (const k of KINDS) {
      if (kind && kind !== k) continue;
      for (const name of listNames(s.dir, k)) {
        const r = loadResource(s.dir, k, name);
        const d = r?.data || {};
        items.push({ kind: k, name, description: r?.description || '', source: s.ref, category: d.category, requires: d.requires, license: d.license, info: d.info, ...(k === 'components' ? { type: d.type === 'snippet' ? 'snippet' : 'component', stories: Array.isArray(d.stories) ? d.stories.length : 0, preview: d.preview || null } : {}) });
      }
    }
    if (!kind || kind === 'templates') {
      if (s.ref !== 'local') for (const t of listTemplates(s.dir)) {
        const ref = `${s.ref}#templates/${t.id}`;
        items.push({ kind: 'templates', name: t.name, description: t.description, source: s.ref, ref, contents: Object.fromEntries(KINDS.map((k) => [k, toList(t.data[k]).length]).filter(([, c]) => c)) });
      }
    }
  }
  return items.filter((i) => !needle || `${i.name} ${i.description}`.toLowerCase().includes(needle));
}

export function previewItem(root, m, { kind, name, source }) {
  const dir = source === 'local' ? localBase(root) : marketplaceDir(root, source);
  if (kind === 'templates') {
    const t = listTemplates(dir).find((x) => x.name === name || x.id === name);
    if (!t) return null;
    const file = path.join(dir, 'templates', t.id, 'template.yaml'), data = readYaml(file, {}) || {};
    // Lo que trae la plantilla, por tipos.
    const contents = Object.fromEntries(KINDS.map((k) => [k, toList(data[k]).map((e) => entry(e).name)]).filter(([, l]) => l.length));
    return { kind, name, text: readText(file), contents: { ...contents, ...(data.memory ? { memory: [].concat(data.memory).map((x) => x.system || x.name || x) } : {}) } };
  }
  const r = loadResource(dir, kind, name);
  return r ? { kind, name, text: readText(r.file) } : null;
}

export { isDir };
