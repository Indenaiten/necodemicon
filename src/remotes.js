// Las carpetas del proyecto con su propio git (planner, notebook, pocket, catálogo y memoria), sincronizadas con un repositorio
// remoto para tenerlas en varios ordenadores o compartirlas. Sincronizar es: commit de lo pendiente, pull (merge) y push.
//
// Si dos ordenadores han cambiado el mismo fichero y git no sabe hacer el merge, no se dejan marcas ni se pierde nada: se queda la
// versión del remoto y la de aquí se guarda al lado, como «Nota (conflicto 2026-12-22 en PORTATIL).md».
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { NecoError, exists, git as gitSync, listDir, readText, which, writeText } from './util.js';
import { loadManifest, plannerDir } from './manifest.js';
import { flushPlanner, initPlanner } from './planner.js';
import { readHomeJson, writeHomeJson } from './home.js';
import { resolvedMemory, store as memoryStore } from './memory/index.js';
import { initRepo } from './memory/git.js';
import { ensureNotebook, flush as flushNotebook } from './notebook.js';
import { ensurePocket } from './pocket.js';
import { ensureCatalog } from './catalog.js';
import { forgetRemote, snapshot } from './blueprint.js';

const posix = (p) => p.split(path.sep).join('/');
const SETTINGS = 'remotes.json';
const key = (dir) => path.resolve(dir).toLowerCase();

/** Las carpetas: su nombre, dónde están y cómo se crean si faltan. */
function folder(root, id) {
  if (id === 'notebook') return { id, name: 'Notebook', dir: path.join(root, 'notebook'), ensure: () => ensureNotebook(root), flush: () => flushNotebook(root) };
  if (id === 'planner') { const dir = plannerDir(root); return path.dirname(dir) === path.resolve(root) ? { id, name: 'Planner', dir, ensure: async () => { await initPlanner(root, loadManifest(root).name); return dir; }, flush: () => flushPlanner(root) } : null; }
  if (id === 'pocket') return { id, name: 'Pocket', dir: path.join(root, 'pocket'), ensure: () => ensurePocket(root) };
  if (id === 'catalog') return { id, name: 'Catálogo', dir: path.join(root, 'catalog'), ensure: () => ensureCatalog(root) };
  if (id === 'memory') { const cfg = resolvedMemory(root, loadManifest(root))[0], dir = cfg && memoryStore(root, cfg).dir; return dir ? { id, name: 'Memoria', dir, ensure: () => { fs.mkdirSync(dir, { recursive: true }); initRepo(dir); return dir; } } : null; }
  return null;
}
const need = (root, id) => folder(root, id) || (() => { throw new NecoError('Esa carpeta no se puede sincronizar'); })();

// Sin preguntas en la terminal: si hace falta iniciar sesión y no hay quien la pida, falla y se explica.
const ENV = { GIT_TERMINAL_PROMPT: '0', GIT_MERGE_AUTOEDIT: 'no' };
const git = (dir, args, { timeout = 120000 } = {}) => new Promise((resolve) => {
  // Finales de línea tal cual están en el repositorio: en Windows, git los cambiaría al traerlos.
  execFile('git', ['-c', 'core.quotepath=false', '-c', 'core.autocrlf=input', ...args], { cwd: dir, encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, ...ENV } }, (e, out, err) => resolve({ ok: !e, out: String(out || '').trim(), err: String(err || e?.message || '').trim() }));
});
function explain(err) {
  if (/could not resolve host|unable to access.*(timed out|resolve)|network is unreachable/i.test(err)) return 'No hay conexión con el repositorio';
  if (/authentication failed|could not read username|permission denied|403|terminal prompts disabled/i.test(err)) return 'El repositorio pide iniciar sesión, o tu cuenta no puede escribir en él. Hazlo una vez en una terminal: «gh auth login», o «git push» en esa carpeta';
  if (/repository not found|does not appear to be a git repository|not found/i.test(err)) return 'Ese repositorio no existe, o tu cuenta no puede verlo';
  return err.split(/\r?\n/).filter((l) => l.trim() && !/^(hint|warning):/i.test(l)).pop()?.replace(/^(fatal|error|remote):\s*/i, '') || 'git no ha podido terminar';
}
/** Sin usuario ni contraseña: es lo que se enseña. */
const shown = (url) => url.replace(/^(\w+:\/\/)[^@/]+@/, '$1');

/* ---------- estado ---------- */
async function state(f) {
  const base = { id: f.id, name: f.name, dir: f.rel, exists: exists(path.join(f.dir, '.git')) };
  if (!base.exists) return base;
  const [remote, st, last] = await Promise.all([git(f.dir, ['remote', 'get-url', 'origin']), git(f.dir, ['status', '--porcelain=v2', '--branch', '--untracked-files=all']), git(f.dir, ['log', '-1', '--format=%cI%x09%s'])]);
  const lines = st.out.split('\n'), ab = /^# branch\.ab \+(\d+) -(\d+)$/m.exec(st.out), saved = readHomeJson(SETTINGS, {})[key(f.dir)] || {};
  const [when, ...subject] = last.out.split('\t');
  return { ...base, remote: remote.ok ? shown(remote.out) : null, pending: lines.filter((l) => l && !l.startsWith('#')).length, ahead: ab ? Number(ab[1]) : null, behind: ab ? Number(ab[2]) : null, last: last.ok ? { when, subject: subject.join('\t') } : null, auto: saved.auto !== false, synced: saved.at || null, error: saved.error || null };
}
/** Las carpetas que hay (o pueden haber) en el proyecto, con su estado. */
export async function listRemotes(root) {
  const all = ['planner', 'notebook', 'pocket', 'catalog', 'memory'].map((id) => { try { return folder(root, id); } catch { return null; } }).filter(Boolean);
  return Promise.all(all.map((f) => state({ ...f, rel: posix(path.relative(root, f.dir)) })));
}
export const getRemote = (root, id) => { const f = need(root, id); return state({ ...f, rel: posix(path.relative(root, f.dir)) }); };
function remember(dir, patch) {
  const all = readHomeJson(SETTINGS, {});
  all[key(dir)] = { ...all[key(dir)], ...patch };
  writeHomeJson(SETTINGS, all);
}
export async function setAuto(root, id, auto) { remember(need(root, id).dir, { auto: !!auto }); return getRemote(root, id); }

/* ---------- sincronizar ---------- */
const busy = new Map();
/** Una a la vez por carpeta: quien llega mientras tanto espera a la que está en marcha. */
function once(dir, job) {
  const k = key(dir);
  if (!busy.has(k)) busy.set(k, job().finally(() => busy.delete(k)));
  return busy.get(k);
}
const branchOf = async (dir) => (await git(dir, ['symbolic-ref', '--short', 'HEAD'])).out || 'main';
async function commitAll(dir, message) {
  await git(dir, ['add', '-A']);
  if ((await git(dir, ['diff', '--cached', '--quiet'])).ok) return;
  const who = (await git(dir, ['config', 'user.email'])).ok ? [] : ['-c', 'user.name=Necodemicon', '-c', 'user.email=neco@localhost'];
  const r = await git(dir, [...who, 'commit', '-q', '-m', message]);
  if (!r.ok) throw new NecoError(`No se ha podido guardar lo pendiente: ${explain(r.err)}`);
}

/** Resuelve los choques de una fusión guardando las dos versiones. Devuelve las copias creadas. */
async function keepBoth(dir, id) {
  const files = (await git(dir, ['diff', '--name-only', '--diff-filter=U', '-z'])).out.split('\0').filter(Boolean), copies = [];
  const host = os.hostname().replace(/[^\w-]+/g, '-').slice(0, 30), day = new Date().toISOString().slice(0, 10);
  for (const f of files) {
    const [mine, theirs] = await Promise.all(['2', '3'].map((n) => git(dir, ['checkout-index', `--stage=${n}`, '--temp', '--', f]).then((r) => (r.ok && r.out ? path.join(dir, r.out.split('\t')[0]) : null))));
    const at = path.join(dir, f);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    const ticket = id === 'planner' && /^issues\/([A-Z][A-Z0-9]*)-(\d+)\.md$/.exec(f);
    if (mine && theirs && ticket) {
      // Dos personas con el mismo número de ticket (o el mismo ticket cambiado a la vez): el de aquí toma el siguiente.
      const last = Math.max(...listDir(path.join(dir, 'issues')).map((e) => Number(new RegExp(`^${ticket[1]}-(\\d+)`).exec(e.name)?.[1] || 0))), next = `${ticket[1]}-${last + 1}`;
      writeText(path.join(dir, 'issues', `${next}.md`), readText(mine, '').replace(/^id: .*$/m, `id: ${next}`));
      copies.push(`issues/${next}.md`);
    } else if (mine && theirs) {
      const ext = path.extname(f);
      let copy = `${f.slice(0, f.length - ext.length)} (conflicto ${day} en ${host})${ext}`;
      for (let n = 2; exists(path.join(dir, copy)); n++) copy = `${f.slice(0, f.length - ext.length)} (conflicto ${day} en ${host} ${n})${ext}`;
      fs.copyFileSync(mine, path.join(dir, copy)); copies.push(copy);
    }
    // Cambiado en un sitio y borrado en el otro: gana el que sigue existiendo.
    if (theirs || mine) fs.copyFileSync(theirs || mine, at);
    for (const t of [mine, theirs]) if (t) fs.rmSync(t, { force: true });
  }
  await git(dir, ['add', '-A']);
  return copies;
}

async function run(f) {
  const { dir } = f, was = (await git(dir, ['rev-parse', 'HEAD'])).out;
  await f.flush?.();
  await commitAll(dir, `Cambios en ${os.hostname()}`);
  const fetched = await git(dir, ['fetch', '--prune', 'origin']);
  if (!fetched.ok) throw new NecoError(explain(fetched.err));
  const branch = await branchOf(dir), theirs = `origin/${branch}`;
  let copies = [], pulled = 0;
  if ((await git(dir, ['rev-parse', '-q', '--verify', theirs])).ok) {
    pulled = Number((await git(dir, ['rev-list', '--count', `HEAD..${theirs}`])).out) || 0;
    if (pulled) {
      const who = (await git(dir, ['config', 'user.email'])).ok ? [] : ['-c', 'user.name=Necodemicon', '-c', 'user.email=neco@localhost'];
      const m = await git(dir, [...who, 'merge', '--no-edit', '--allow-unrelated-histories', theirs]);
      if (!m.ok) {
        if (!(await git(dir, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).ok) throw new NecoError(`No se ha podido juntar: ${explain(m.err)}`);
        copies = await keepBoth(dir, f.id);
        const c = await git(dir, [...who, 'commit', '-q', '--no-edit']);
        if (!c.ok) { await git(dir, ['merge', '--abort']); throw new NecoError(`No se ha podido juntar: ${explain(c.err)}`); }
      }
    }
  }
  const ahead = Number((await git(dir, ['rev-list', '--count', (await git(dir, ['rev-parse', '-q', '--verify', theirs])).ok ? `${theirs}..HEAD` : 'HEAD'])).out) || 0;
  if (ahead) {
    const push = await git(dir, ['push', '--follow-tags', '--set-upstream', 'origin', branch]);
    if (!push.ok) throw new NecoError(/rejected|fetch first|non-fast-forward/i.test(push.err) ? 'Alguien acaba de subir cambios: vuelve a sincronizar' : explain(push.err));
  }
  if (f.id === 'catalog') await git(dir, ['push', '--tags', 'origin']);
  return { pulled, pushed: ahead, copies, changed: was !== (await git(dir, ['rev-parse', 'HEAD'])).out && pulled > 0 };
}
/** Guarda, trae, junta y sube. → { pulled, pushed, copies } */
export function syncFolder(root, id) {
  const f = need(root, id);
  if (!exists(path.join(f.dir, '.git'))) throw new NecoError(`${f.name} todavía no tiene nada`);
  if (!gitSync(f.dir, ['remote', 'get-url', 'origin']).ok) throw new NecoError(`${f.name} no está conectado a ningún repositorio`);
  return once(f.dir, async () => {
    try { const r = await run(f); remember(f.dir, { at: new Date().toISOString(), error: null }); return r; } catch (e) { remember(f.dir, { error: e.message }); throw e; }
  });
}

/* ---------- conectar ---------- */
const URL_OK = /^(https?:\/\/|ssh:\/\/|file:\/\/|git@[\w.-]+:).+|^([a-z]:[\\/]|\/|\.{1,2}[\\/]).+/i;
/** Crea un repositorio en GitHub con la cuenta de gh. → su dirección */
export async function createRepo(root, create, description) {
  if (!which('gh')) throw new NecoError('Falta GitHub CLI: instálala en Herramientas y conecta tu cuenta');
  if (!/^\w[\w.-]*(\/\w[\w.-]*)?$/.test(create.name || '')) throw new NecoError('Nombre de repositorio no válido');
  const r = await new Promise((resolve) => execFile('gh', ['repo', 'create', create.name, create.public ? '--public' : '--private', '--description', `${description}`], { encoding: 'utf8', windowsHide: true, timeout: 60000 }, (e, out, err) => resolve({ ok: !e, out: String(out).trim(), err: String(err || e?.message || '') })));
  if (!r.ok) throw new NecoError(/auth login|not logged/i.test(r.err) ? 'Conecta antes tu cuenta de GitHub: Herramientas → GitHub CLI → Conectar cuenta' : /already exists/i.test(r.err) ? `Ya tienes un repositorio que se llama ${create.name}` : explain(r.err));
  return `${/https:\/\/\S+/.exec(r.out)?.[0] || `https://github.com/${create.name}`}.git`;
}

/**
 * Conecta una carpeta con un repositorio. Si la carpeta no existe aquí, se clona (es el segundo ordenador); si las dos
 * partes tienen contenido, se juntan. `create`: crea antes el repositorio en GitHub con gh.
 */
export async function connect(root, id, { url, create } = {}) {
  const f = need(root, id);
  let to = String(url || '').trim();
  if (create) to = await createRepo(root, create, `${f.name} de ${loadManifest(root).name || path.basename(root)}`);
  if (/^[\w.-]+\/[\w.-]+$/.test(to)) to = `https://github.com/${to}.git`;
  if (!URL_OK.test(to) || to.startsWith('-')) throw new NecoError('Escribe la dirección del repositorio, o usuario/repositorio si es de GitHub');
  if (/^https?:\/\/[^/]*:[^/]*@/.test(to)) throw new NecoError('No pongas la contraseña en la dirección: git la pedirá una vez y la guardará en el almacén de tu sistema');
  const probe = await git(root, ['ls-remote', '--heads', to], { timeout: 45000 });
  if (!probe.ok) throw new NecoError(explain(probe.err));

  const fresh = !exists(f.dir) || !listDir(f.dir).length;
  if (fresh && probe.out) {
    const r = await git(root, ['clone', to, f.dir]);
    if (!r.ok) throw new NecoError(explain(r.err));
    await f.ensure(); // Deja la carpeta fuera del git del proyecto, como si se hubiera creado aquí.
    ignore(root, f);
    remember(f.dir, { at: new Date().toISOString(), error: null });
    snapshot(root);
    return { cloned: true, ...(await getRemote(root, id)) };
  }
  await f.ensure();
  const had = await git(f.dir, ['remote', 'get-url', 'origin']);
  await git(f.dir, had.ok ? ['remote', 'set-url', 'origin', to] : ['remote', 'add', 'origin', to]);
  // La branch del remoto manda: puede llamarse de otra forma.
  const heads = probe.out.split('\n').map((l) => l.split('refs/heads/')[1]).filter(Boolean), mine = await branchOf(f.dir);
  if (heads.length && !heads.includes(mine)) await git(f.dir, ['branch', '-m', heads.includes('main') ? 'main' : heads.includes('master') ? 'master' : heads[0]]);
  try { await syncFolder(root, id); } catch (e) {
    await git(f.dir, had.ok ? ['remote', 'set-url', 'origin', had.out] : ['remote', 'remove', 'origin']);
    throw e;
  }
  snapshot(root);
  return getRemote(root, id);
}
function ignore(root, f) {
  const line = `/${posix(path.relative(root, f.dir))}/`, gi = path.join(root, '.gitignore'), cur = readText(gi, '') || '';
  if (exists(path.join(root, '.git')) && !cur.split(/\r?\n/).includes(line)) writeText(gi, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}# ${f.name.toLowerCase()} del proyecto, con su propio git\n${line}\n`);
}
/** Deja de sincronizar. Ni lo de aquí ni lo del remoto se borra. */
export async function disconnect(root, id) {
  const f = need(root, id);
  await git(f.dir, ['remote', 'remove', 'origin']);
  remember(f.dir, { error: null, at: null });
  forgetRemote(root, id);
  return getRemote(root, id);
}

/* ---------- sola ---------- */
const timers = new Map();
const EVERY = 5 * 60e3, AFTER = 45e3;
const auto = (root, id) => {
  let f;
  try { f = folder(root, id); } catch { return null; }
  if (!f || !exists(path.join(f.dir, '.git'))) return null;
  const s = readHomeJson(SETTINGS, {})[key(f.dir)] || {};
  // Leer el fichero cuesta menos que preguntar a git: esto pasa cada vez que se abre una página.
  return s.auto !== false && /\[remote "origin"\]/.test(readText(path.join(f.dir, '.git', 'config'), '') || '') ? { f, s } : null;
};
/** Al abrir la página: trae lo nuevo si hace rato que no se mira. Al cambiar algo (`wrote`): lo sube al parar. */
export function nudge(root, id, { wrote = false } = {}) {
  const a = auto(root, id);
  if (!a) return;
  const k = key(a.f.dir);
  if (!wrote && Date.now() - Date.parse(a.s.at || 0) < EVERY) return;
  clearTimeout(timers.get(k));
  const t = setTimeout(() => { timers.delete(k); try { syncFolder(root, id).catch(() => {}); } catch { /* se ha desconectado */ } }, wrote ? AFTER : 0);
  t.unref?.();
  timers.set(k, t);
}
