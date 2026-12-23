// Workspace: las apps del proyecto (el propio proyecto y cada repositorio) con su README, su CHANGELOG y los TODO
// de su código. El CHANGELOG sigue Keep a Changelog 1.1.0 (https://keepachangelog.com/es-ES/1.1.0/) y las versiones,
// SemVer (https://semver.org/lang/es/).
import fs from 'node:fs';
import path from 'node:path';
import { loadManifest, runtimeDir, updateRaw } from './manifest.js';
import { webOf } from './profile.js';
import { repoFolder } from './repos.js';
import { NecoError, exists, git, gitAsync, readText, writeText } from './util.js';

export const PROJECT = 'project';
const posix = (p) => p.split(path.sep).join('/');

/** Las apps: el proyecto y cada repositorio del workspace. → [{ id, name, dir, mode, docs, project? }] */
export function appList(root, ws) {
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  return [
    { id: PROJECT, name: m.name || 'Proyecto', dir: root, mode: 'project', project: true, docs: null },
    ...(m.repos || []).map((r) => ({ id: r.name, name: r.name, dir: repoFolder(root, rt, r), mode: r.mode || 'clone', docs: r.docs || null, description: r.description || '' })),
  ];
}

export function getApp(root, ws, id) {
  const a = appList(root, ws).find((x) => x.id === id);
  if (!a) throw new NecoError(`No hay ninguna app «${id}» en el workspace`);
  return a;
}

/** El fichero de una carpeta cuyo nombre encaja, prefiriendo el .md. */
function pick(dir, re) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => re.test(f)); } catch { return null; }
  names.sort((a, b) => Number(!/\.md$/i.test(a)) - Number(!/\.md$/i.test(b)) || a.localeCompare(b));
  return names[0] ? path.join(dir, names[0]) : null;
}
export const readmeFile = (dir) => pick(dir, /^readme(\.(md|markdown|mdx|txt))?$/i);
export const changelogFile = (dir) => pick(dir, /^(changelog|changes|history)(\.(md|markdown))?$/i);

/** Resumen de una app para la lista: ficheros que tiene y su git. */
export async function appSummary(root, a) {
  const there = exists(a.dir);
  const readme = there && readmeFile(a.dir), changelog = there && changelogFile(a.dir);
  const isGit = there && exists(path.join(a.dir, '.git'));
  let branch = null, changes = 0, remote = '', lastCommit = null;
  if (isGit) {
    const [st, url, last] = await Promise.all([gitAsync(a.dir, ['status', '--porcelain=v1', '--branch', '--untracked-files=all']), gitAsync(a.dir, ['remote', 'get-url', 'origin']), gitAsync(a.dir, ['log', '-1', '--format=%cI'])]);
    remote = url.ok ? webOf(url.raw.trim()) : '';
    lastCommit = (last.ok && last.raw.trim()) || null;
    const lines = st.ok ? st.raw.split(/\r?\n/).filter(Boolean) : [];
    branch = (lines[0] || '').replace(/^## /, '').replace(/\.\.\..*$/, '').replace(/^No commits yet on /, '') || null;
    changes = Math.max(0, lines.length - 1);
  }
  let latest = null;
  if (changelog) { const c = parseChangelog(readText(changelog, '')); latest = c.versions.find((v) => !v.unreleased)?.version || null; }
  return {
    id: a.id, name: a.name, mode: a.mode, project: !!a.project, description: a.description || '', docs: a.docs,
    path: posix(path.relative(root, a.dir)) || '.', exists: there, git: isGit, branch, changes, remote, lastCommit,
    readme: readme ? path.basename(readme) : null, changelog: changelog ? path.basename(changelog) : null, version: latest,
  };
}

/* ---------- CHANGELOG (Keep a Changelog 1.1.0) ---------- */

// Los seis tipos de cambio del formato, con los nombres en inglés (los que usan las herramientas) y en español.
export const CHANGE_TYPES = ['added', 'changed', 'deprecated', 'removed', 'fixed', 'security'];
const TYPE_NAMES = {
  added: ['added', 'add', 'new', 'features', 'añadido', 'añadidos', 'nuevo', 'nuevos', 'novedades', 'agregado'],
  changed: ['changed', 'changes', 'cambiado', 'cambiados', 'cambios', 'modificado'],
  deprecated: ['deprecated', 'obsoleto', 'obsoletos', 'en desuso', 'desaconsejado'],
  removed: ['removed', 'eliminado', 'eliminados', 'quitado', 'borrado'],
  fixed: ['fixed', 'fixes', 'bug fixes', 'corregido', 'corregidos', 'arreglado', 'arreglos', 'correcciones'],
  security: ['security', 'seguridad'],
};
const typeOf = (name) => {
  const n = name.trim().toLowerCase();
  return CHANGE_TYPES.find((t) => TYPE_NAMES[t].includes(n)) || 'other';
};

/** «1.2.3-beta.1» → [1, 2, 3, 'beta.1']; null si no es SemVer. */
export function semver(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(v || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] || null] : null;
}
/** Qué subió de una versión a la siguiente: major, minor, patch o pre. */
function bump(from, to) {
  const a = semver(from), b = semver(to);
  if (!a || !b) return null;
  if (b[0] !== a[0]) return 'major';
  if (b[1] !== a[1]) return 'minor';
  if (b[2] !== a[2]) return 'patch';
  return 'pre';
}

/**
 * Lee un CHANGELOG en formato Keep a Changelog.
 * → { title, intro, versions: [{ version, unreleased, date, yanked, url, bump, sections: [{ type, name, items }] }], warnings }
 */
export function parseChangelog(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const links = {};
  for (const l of lines) { const m = /^\s*\[([^\]]+)\]:\s*(\S+)/.exec(l); if (m) links[m[1].toLowerCase()] = m[2]; }
  let title = '', intro = [];
  const versions = [];
  let v = null, sec = null, item = null, fence = false;
  const close = () => { item = null; };
  for (const raw of lines) {
    const l = raw.replace(/\s+$/, '');
    if (/^\s*```/.test(l)) fence = !fence;
    if (!fence && /^\s*\[[^\]]+\]:\s*\S+/.test(l)) continue;
    const h1 = !fence && /^#\s+(.*)$/.exec(l);
    if (h1 && !title && !v) { title = h1[1].trim(); continue; }
    const h2 = !fence && /^##\s+(.*)$/.exec(l);
    if (h2) {
      close();
      const head = h2[1].trim();
      const m = /^\[?([^\]\s]+)\]?(?:\s*[-–—]\s*(\d{4}-\d{2}-\d{2}))?(.*)$/.exec(head) || [];
      const name = m[1] || head;
      const unreleased = /^(unreleased|sin publicar|sin versión|próxima)$/i.test(name.replace(/[[\]]/g, '')) || /^\[?(unreleased|sin publicar)\]?$/i.test(head);
      v = { version: unreleased ? 'Unreleased' : name.replace(/^v(?=\d)/, ''), unreleased, date: m[2] || null, yanked: /\[(YANKED|RETIRADA)\]/i.test(head), url: links[name.toLowerCase()] || links[`v${name}`.toLowerCase()] || null, sections: [], notes: [] };
      versions.push(v); sec = null; continue;
    }
    const h3 = !fence && /^###\s+(.*)$/.exec(l);
    if (h3 && v) { close(); sec = { type: typeOf(h3[1]), name: h3[1].trim(), items: [] }; v.sections.push(sec); continue; }
    if (!v) { if (l.trim()) intro.push(l); else if (intro.length) intro.push(''); continue; }
    const li = !fence && /^[-*+]\s+(.*)$/.exec(l);
    if (li) {
      if (!sec) { sec = { type: 'other', name: 'Cambios', items: [] }; v.sections.push(sec); }
      item = li[1]; sec.items.push(item); continue;
    }
    // Lo que sigue sangrado pertenece al cambio: una sublista va en su línea; el texto partido se une con un espacio.
    if (item !== null && sec && /^\s+\S/.test(l)) { const t = l.replace(/^\s{2,4}/, ''); sec.items[sec.items.length - 1] += /^\s*([-*+]|\d+\.)\s/.test(t) ? `\n${t}` : ` ${t.trim()}`; continue; }
    if (l.trim()) { close(); v.notes.push(l); }
  }
  // Lo que se sale del formato, para avisar sin dejar de enseñarlo.
  const warnings = [];
  const released = versions.filter((x) => !x.unreleased);
  for (const [i, x] of released.entries()) {
    if (!semver(x.version)) warnings.push(`«${x.version}» no es una versión SemVer (MAYOR.MENOR.PARCHE)`);
    if (!x.date) warnings.push(`La versión ${x.version} no tiene fecha (AAAA-MM-DD)`);
    const older = released[i + 1];
    x.bump = older ? bump(older.version, x.version) : null;
    if (older && semver(x.version) && semver(older.version) && cmp(semver(x.version), semver(older.version)) < 0) warnings.push(`${x.version} está encima de ${older.version}: van de la más nueva a la más antigua`);
  }
  for (const x of versions) for (const s of x.sections) if (s.type === 'other') warnings.push(`«${s.name}» (en ${x.version}) no es un tipo de Keep a Changelog: Added, Changed, Deprecated, Removed, Fixed o Security`);
  return { title, intro: intro.join('\n').trim(), versions, warnings: [...new Set(warnings)].slice(0, 12) };
}
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || (a[3] === b[3] ? 0 : !a[3] ? 1 : !b[3] ? -1 : String(a[3]).localeCompare(String(b[3])));

/** CHANGELOG.md vacío, con la cabecera de Keep a Changelog. */
export function changelogTemplate(name) {
  return `# Changelog

Todos los cambios importantes de ${name} se apuntan en este fichero.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y las versiones siguen [Semantic Versioning](https://semver.org/lang/es/).

## [Unreleased]

### Added

- Este CHANGELOG.
`;
}

export function createChangelog(root, ws, id) {
  const a = getApp(root, ws, id);
  if (!exists(a.dir)) throw new NecoError(`${a.name} no está descargada`);
  const cur = changelogFile(a.dir);
  if (cur) throw new NecoError(`${a.name} ya tiene ${path.basename(cur)}`);
  const file = path.join(a.dir, 'CHANGELOG.md');
  writeText(file, changelogTemplate(a.name));
  return posix(path.relative(root, file));
}

/** Enlaza una documentación del proyecto (su carpeta) con una app; null la desenlaza. */
export function linkDocs(root, ws, id, dir) {
  if (id === PROJECT) throw new NecoError('La documentación del proyecto es la de docs/');
  getApp(root, ws, id);
  updateRaw(root, ws, (m) => {
    const r = (m.repos || []).find((x) => x.name === id);
    if (!r) throw new NecoError(`${id} es de otro workspace: enlázala desde allí`);
    if (dir) r.docs = posix(String(dir)); else delete r.docs;
  });
}

/* ---------- TODO del código ---------- */

export const TODO_KINDS = ['FIXME', 'BUG', 'TODO', 'HACK', 'XXX', 'NOTE'];
// Solo cuenta si va en un comentario: // # /* * <!-- -- ; ' o REM, para no confundirlo con un nombre del código.
const TODO_LINE = new RegExp(`(?:^|\\s|^\\s*)(?://+|/\\*+|\\*|#+|<!--|--|;+|'|\\bREM\\b)\\s*@?(${TODO_KINDS.join('|')})\\b\\s*(?:\\(([^)]{1,40})\\))?\\s*[:\\-–]?\\s*(.*)$`);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', 'vendor', 'target', 'coverage', '.venv', 'venv', '__pycache__', '.necodemicon', 'runtimes', '.turbo', '.cache']);
const SKIP_FILE = /(\.min\.(js|css)|\.map|\.lock|lock\.(json|yaml)|\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|woff2?|ttf|mp4|mp3|wasm|exe|dll|so|bin))$/i;

/** Las líneas con TODO, FIXME… de una carpeta: con git grep si es un repositorio (respeta el .gitignore), si no, recorriéndola. */
function grepTodos(dir, max) {
  const out = [];
  const take = (file, line, text) => {
    if (out.length >= max || SKIP_FILE.test(file) || text.length > 400) return;
    if (file.split('/').some((p) => SKIP_DIRS.has(p))) return;
    const m = TODO_LINE.exec(text);
    if (!m) return;
    const body = m[3].replace(/\s*(\*\/|-->)\s*$/, '').trim();
    out.push({ file, line, kind: m[1], author: m[2]?.trim() || null, text: body || m[1] });
  };
  if (exists(path.join(dir, '.git'))) {
    const r = git(dir, ['grep', '-n', '-I', '-w', '--untracked', '--no-color', '-E', TODO_KINDS.join('|')], { maxBuffer: 32 * 1024 * 1024 });
    // git grep sale con 1 si no encuentra nada.
    for (const l of (r.raw || '').split(/\r?\n/)) {
      const m = /^(.+?):(\d+):(.*)$/.exec(l);
      if (m) take(m[1], Number(m[2]), m[3]);
    }
    return out;
  }
  let files = 0;
  const walk = (d, rel) => {
    let list = [];
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (out.length >= max || files > 20000) return;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(path.join(d, e.name), r); continue; }
      if (!e.isFile() || SKIP_FILE.test(e.name)) continue;
      files++;
      let text;
      try { const st = fs.statSync(path.join(d, e.name)); if (st.size > 1024 * 1024) continue; text = fs.readFileSync(path.join(d, e.name), 'utf8'); } catch { continue; }
      if (text.includes('\u0000') || !/(TODO|FIXME|HACK|XXX|BUG|NOTE)/.test(text)) continue;
      text.split(/\r?\n/).forEach((t, i) => take(r, i + 1, t));
    }
  };
  walk(dir, '');
  return out;
}

/**
 * Los TODO, FIXME, HACK… de todas las apps del workspace (o de una).
 * → { items: [{ app, appName, file, path, line, kind, author, text }], apps: [{ id, name, n }], kinds: { TODO: n… }, truncated }
 */
export function todos(root, ws, { app } = {}) {
  const max = 3000;
  const items = [];
  const apps = [];
  let truncated = false;
  const all = appList(root, ws);
  for (const a of all) {
    if (app && a.id !== app) continue;
    if (!exists(a.dir)) continue;
    // Una app dentro de otra (las del proyecto) cuenta sus líneas ella; la de fuera, no.
    const inner = all.filter((b) => b !== a && b.dir.startsWith(a.dir + path.sep)).map((b) => `${posix(path.relative(a.dir, b.dir))}/`);
    const found = grepTodos(a.dir, max).filter((t) => !inner.some((d) => t.file.startsWith(d)));
    if (found.length >= max) truncated = true;
    const base = posix(path.relative(root, a.dir));
    for (const t of found) items.push({ app: a.id, appName: a.name, ...t, path: base && base !== '.' ? `${base}/${t.file}` : t.file });
    apps.push({ id: a.id, name: a.name, n: found.length });
  }
  const kinds = Object.fromEntries(TODO_KINDS.map((k) => [k, items.filter((t) => t.kind === k).length]));
  return { items, apps, kinds, truncated };
}
