import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS, KIND_SINGULAR, readText, readYaml, exists, listDir, isDir, parseFrontmatter, git, slug, NecoError } from './util.js';
import { DIR, entry, toList } from './manifest.js';

export const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BUILTIN_MARKETPLACE = path.join(PKG_ROOT, 'marketplace');

/** Resolve a marketplace reference to a local directory (cloning git repos into the cache). */
export function marketplaceDir(root, ref, { refresh = false } = {}) {
  if (ref === 'builtin') return BUILTIN_MARKETPLACE;
  const gitUrl = toGitUrl(ref);
  if (!gitUrl) return path.resolve(root, ref);
  const dir = path.join(root, DIR, 'cache', 'marketplace', slug(ref));
  if (!exists(path.join(dir, '.git'))) {
    const r = git(root, ['clone', '--depth', '1', gitUrl, dir]);
    if (!r.ok) throw new NecoError(`No se pudo clonar el marketplace ${ref}: ${r.err}`);
  } else if (refresh) {
    git(dir, ['pull', '--ff-only']);
  }
  return dir;
}

export function toGitUrl(ref) {
  const gh = /^github:([^@#]+?)(?:@([^#]+))?$/.exec(ref);
  if (gh) return `https://github.com/${gh[1]}.git`;
  if (/^(https?:\/\/|git@|ssh:\/\/).+/.test(ref)) return ref;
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

export function localBase(root) { return path.join(root, DIR, 'resources'); }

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
  const local = localBase(root);
  const out = Object.fromEntries(KINDS.map((k) => [k, []]));
  const templates = [];
  const memory = [...(m.memory || [])];

  const find = (kind, name, from) => {
    if (!from || from === 'local') {
      const r = loadResource(local, kind, name);
      if (r) return { ...r, origin: 'local', source: 'local' };
      if (from === 'local') return null;
    }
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
  return { resources: out, templates, memory, markets };
}

/** Everything available to add: local resources + marketplaces + templates. */
export function catalog(root, m, { q = '', kind = '', refresh = false } = {}) {
  const items = [];
  const sources = [{ ref: 'local', dir: localBase(root) }];
  for (const ref of m.marketplace || []) {
    try { sources.push({ ref, dir: marketplaceDir(root, ref, { refresh }) }); } catch { /* ignore */ }
  }
  const needle = q.toLowerCase();
  for (const s of sources) {
    for (const k of KINDS) {
      if (kind && kind !== k) continue;
      for (const name of listNames(s.dir, k)) {
        const r = loadResource(s.dir, k, name);
        items.push({ kind: k, name, description: r?.description || '', source: s.ref });
      }
    }
    if (!kind || kind === 'templates') {
      if (s.ref !== 'local') for (const t of listTemplates(s.dir)) {
        const ref = `${s.ref}#templates/${t.id}`;
        items.push({ kind: 'templates', name: t.name, description: t.description, source: s.ref, ref });
      }
    }
  }
  return items.filter((i) => !needle || `${i.name} ${i.description}`.toLowerCase().includes(needle));
}

export function previewItem(root, m, { kind, name, source }) {
  const dir = source === 'local' ? localBase(root) : marketplaceDir(root, source);
  if (kind === 'templates') {
    const t = listTemplates(dir).find((x) => x.name === name || x.id === name);
    return t ? { kind, name, text: readText(path.join(dir, 'templates', t.id, 'template.yaml')) } : null;
  }
  const r = loadResource(dir, kind, name);
  return r ? { kind, name, text: readText(r.file) } : null;
}

export { isDir };
