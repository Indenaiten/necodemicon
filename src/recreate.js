// Montar un proyecto entero desde su manifiesto: `neco summon .` en un clon del manifiesto, o `neco summon <repositorio>`.
// El manifiesto va a manifest/, el código de la raíz y cada app se clonan de su repositorio, el planner, las notas, los
// sitios, el catálogo y la memoria también, y se genera la configuración de los asistentes. Se puede repetir: solo hace
// lo que falte. Instalar programas, asistentes y servicios es un segundo paso, después de enseñar cuáles son.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ASSISTANTS } from './assistants.js';
import { NecoError, exists, gitAsync, gitInit, isDir, isInside, listDir, readText } from './util.js';
import { CONFIG, ROOT_WS, configName, defaultAssistant, ensureGitignore, isProject, listWorkspaces, loadManifest, readRaw, runtimeDir, wsLabel } from './manifest.js';
import { FOLDERS, bare, folderDir, originOf, origins } from './blueprint.js';
import { normalizeSource, parseSource, repoFolder } from './repos.js';
import { resolveResources } from './resources.js';
import { install } from './install.js';
import { detectAssistant, manageAssistant } from './harness.js';
import { detectTool, manageTool, requiredPrograms } from './machine.js';
import { installRuntime, miseExe, projectRuntimes } from './runtimes.js';
import * as secrets from './secrets.js';
import * as services from './services.js';
import { status as syncStatus } from './sync.js';
import { track } from './tasks.js';

const blank = (dir) => !exists(dir) || !listDir(dir).length;
const real = (e) => !['.DS_Store', 'Thumbs.db', 'desktop.ini'].includes(e.name);
/** ¿Es la carpeta (o el clon) de un manifiesto? */
export const isManifestDir = (dir) => !isProject(dir) && /^(assistants|marketplace|link_mode|runtime):/m.test(readText(path.join(dir, 'manifest.yaml'), '') || '');

/** git clone sin preguntas y cancelable desde «En marcha». Si la branch no está en el remoto, se queda en la principal. */
async function clone(url, ref, dest, { depth, log }) {
  if (String(url).startsWith('-')) throw new NecoError(`Dirección no válida: ${url}`);
  const run = (branch) => new Promise((resolve) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const child = track(spawn('git', ['clone', ...(depth ? ['--depth', String(depth)] : []), ...(branch ? ['--branch', branch] : []), '--', url, dest], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } }));
    let err = '';
    child.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    child.on('error', (e) => resolve({ ok: false, err: e.message }));
    child.on('close', (code) => resolve({ ok: code === 0, err }));
  });
  let r = await run(ref);
  if (!r.ok && ref && /remote branch .* not found/i.test(r.err)) { log('warn', `La branch ${ref} no está en el remoto: se usa la principal`); r = await run(null); }
  if (!r.ok) throw new NecoError(why(r.err));
}
function why(err) {
  if (/could not resolve host|timed out|unreachable/i.test(err)) return 'no hay conexión con el repositorio';
  if (/authentication failed|could not read username|permission denied|403|terminal prompts disabled/i.test(err)) return 'el repositorio pide iniciar sesión, o tu cuenta no tiene acceso (en una terminal: gh auth login)';
  if (/not found|does not exist|does not appear to be a git repository/i.test(err)) return 'ese repositorio no existe, o tu cuenta no puede verlo';
  return err.split(/\r?\n/).filter((l) => l.trim() && !/^(hint|warning|cloning into):?/i.test(l)).pop()?.replace(/^(fatal|error|remote):\s*/i, '') || 'git no ha podido terminar';
}

/** El clon del manifiesto está en la propia carpeta del proyecto: pasa, con su git, a manifest/. */
function tuck(root) {
  const to = path.join(root, CONFIG);
  if (!blank(to)) throw new NecoError(`${to} ya tiene otras cosas`);
  fs.mkdirSync(to, { recursive: true });
  const moved = [];
  try {
    for (const e of fs.readdirSync(root)) if (e !== CONFIG) { fs.renameSync(path.join(root, e), path.join(to, e)); moved.push(e); }
  } catch (e) {
    for (const x of moved.reverse()) fs.renameSync(path.join(to, x), path.join(root, x));
    throw new NecoError(`No se ha podido mover el manifiesto a ${CONFIG}/: ${e.code === 'EPERM' || e.code === 'EBUSY' ? 'otro programa tiene abierto algún fichero de esta carpeta' : e.message}`);
  }
}

/** El git de la raíz: el código que no es de ninguna app (README, documentación…). */
async function restoreRoot(root, remote, log) {
  if (exists(path.join(root, '.git'))) return true;
  if (!gitInit(root)) throw new NecoError('No se ha podido crear el repositorio de la raíz: ¿está git instalado?');
  if (!remote) return true;
  const git = (...a) => gitAsync(root, a, { env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } });
  await git('remote', 'add', 'origin', remote);
  const got = await git('fetch', '--tags', 'origin');
  if (!got.ok) { log('warn', `Código del proyecto: ${why(got.err)}`); return false; }
  await git('remote', 'set-head', 'origin', '--auto');
  const heads = (await git('for-each-ref', '--format=%(refname:lstrip=3)', 'refs/remotes/origin')).out.split('\n').filter((h) => h && h !== 'HEAD');
  const main = (await git('symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD')).out.replace(/^origin\//, '') || ['main', 'master'].find((h) => heads.includes(h)) || heads[0];
  if (!main) return true; // un repositorio todavía vacío
  const r = await git('checkout', '-f', '-B', main, '--track', `origin/${main}`);
  if (!r.ok) { log('warn', `Código del proyecto: ${why(r.err)}`); return false; }
  return true;
}

/**
 * Monta el proyecto en `dir`. `source`: el repositorio del manifiesto (dirección, org/repo o carpeta); sin él, `dir` ya es
 * un clon del manifiesto o un proyecto al que le falta algo. → { root, id, name, warnings, recreated: true }
 */
export async function recreate({ source, dir } = {}, { onLog = () => {} } = {}) {
  const root = path.resolve(dir || '.'), warnings = [];
  const log = (level, msg) => { if (level === 'warn') warnings.push(msg); onLog(level, msg); };
  if (source) {
    if (isProject(root)) throw new NecoError(`${root} ya es un proyecto de Necodemicon. Para traer lo que le falte: neco summon . dentro de él`);
    if (exists(root) && listDir(root).filter(real).length) throw new NecoError(`${root} no está vacía. Elige otra carpeta.`);
    const src = parseSource(process.cwd(), normalizeSource(process.cwd(), source));
    if (src.local && !exists(src.local)) throw new NecoError(`No hay ningún repositorio en ${src.local}. Escribe una dirección (https://…, git@…), «org/repo» de GitHub o una carpeta que exista.`);
    log('info', `Clonando ${bare(source)}…`);
    try { await clone(src.url, src.ref, root, { log }); } catch (e) { throw new NecoError(`No se ha podido clonar: ${e.message}`); }
  }
  if (!isProject(root)) {
    if (!isManifestDir(root)) throw new NecoError(blank(root) ? `${root} está vacía. Clona aquí el manifiesto de un proyecto, o dime cuál es: neco summon <repositorio> .` : `${root} no es el manifiesto de un proyecto de Necodemicon. Para convertir esta carpeta en uno: neco init`);
    tuck(root);
    log('info', `Manifiesto en ${CONFIG}/`);
  }
  const m = loadManifest(root), raw = readRaw(root), step = (msg) => log('info', msg);
  const attempt = async (what, fn) => { try { return await fn(); } catch (e) { log('warn', `${what}: ${e.message}`); return null; } };

  if (configName(root) === CONFIG) {
    if (!exists(path.join(root, '.git'))) {
      if (raw.project?.remote) step(`Código del proyecto: ${raw.project.remote}`);
      await attempt('Código del proyecto', () => restoreRoot(root, raw.project?.remote, log));
    }
    ensureGitignore(root, m);
    const { connect } = await import('./remotes.js');
    for (const [id, url] of Object.entries(raw.remotes || {})) {
      if (!FOLDERS[id] || typeof url !== 'string') continue;
      const at = folderDir(root, id);
      if (!at || !blank(at)) continue; // Lo que ya tiene algo no se mezcla sin preguntar.
      await attempt(FOLDERS[id], async () => { await connect(root, id, { url }); step(`${FOLDERS[id]}: ${url}`); });
    }
  }
  for (const ws of listWorkspaces(root)) {
    const wm = loadManifest(root, ws), rt = runtimeDir(root, wm), where = ws === ROOT_WS ? '' : ` (${wsLabel(ws)})`;
    for (const r of wm.repos || []) {
      const dest = repoFolder(root, rt, r);
      if (!isInside(root, dest) || !blank(dest)) continue;
      await attempt(`App ${r.name}${where}`, async () => {
        const src = r.mode === 'local' ? (r.remote ? { url: r.remote, ref: r.ref } : null) : parseSource(root, r.source, r.ref);
        if (!src) throw new NecoError('no tiene repositorio remoto, así que su código sigue solo en el ordenador donde se creó');
        if (src.local && !exists(src.local)) throw new NecoError(`sale de ${r.source}, una carpeta que aquí no existe`);
        step(`App ${r.name}${where}: ${r.remote || r.source}`);
        await clone(src.url, src.ref, dest, { depth: r.depth, log });
      });
    }
    await attempt(`Configuración de ${wsLabel(ws)}`, () => install(root, ws, { skipRepos: true, onLog: (level, msg) => { if (level === 'warn' || level === 'error') log('warn', msg); } }));
  }
  step('Configuración de los asistentes generada');
  try { if (secrets.installGitHook(root).changed) step('Los commits se revisan para que no lleven secretos'); } catch { /* sin git */ }
  const { projectId, register } = await import('./projects.js');
  register(root, { name: m.name });
  log('success', `Proyecto ${m.name} listo`);
  return { root, id: projectId(root), name: m.name, warnings, recreated: true };
}

/* ---------- lo que le falta a este ordenador ---------- */
/** Los secretos que usan los MCP y los servicios del proyecto y que aquí no tienen valor: [{ name, usedBy }]. */
export function missingSecrets(root) {
  const need = resolveResources(root, loadManifest(root)).resources.mcps.filter((r) => !r.missing).flatMap((r) => [...(r.data.secrets || []), ...secrets.placeholders([r.data.url, r.data.args, r.data.env, r.data.headers])].map((name) => ({ name, usedBy: r.name })));
  for (const s of services.myServices(root)) { try { for (const name of new Set(services.getService(root, s).secrets || [])) need.push({ name, usedBy: s }); } catch { /* servicio retirado del catálogo */ } }
  const have = new Set(secrets.listSecrets(root).map((s) => s.name));
  return need.filter((n) => !have.has(n.name));
}

/**
 * Lo que el proyecto usa y aquí no está: [{ kind, id, name, text, install, optional }]. kind: program, runtime, assistant, service,
 * secret, app o folder. `install`: se puede instalar desde Necodemicon sin preguntar nada más.
 */
export async function missing(root) {
  const out = [], m = loadManifest(root), raw = readRaw(root);
  for (const ws of listWorkspaces(root)) {
    const wm = loadManifest(root, ws), rt = runtimeDir(root, wm);
    for (const r of wm.repos || []) if (!exists(repoFolder(root, rt, r)) && !out.some((x) => x.kind === 'app' && x.id === r.name)) out.push({ kind: 'app', id: r.name, name: r.name, text: r.mode === 'local' && !r.remote ? 'No tiene repositorio remoto: su código está solo en el ordenador donde se creó' : `Se clona de ${r.remote || r.source}`, clone: r.mode !== 'local' || !!r.remote });
  }
  for (const [id, url] of Object.entries(raw.remotes || {})) {
    if (!FOLDERS[id]) continue;
    const at = folderDir(root, id);
    if (at && !originOf(at)) out.push({ kind: 'folder', id, name: FOLDERS[id], text: blank(at) ? `Se clona de ${url}` : `El equipo lo comparte en ${url} y aquí no está conectado`, clone: blank(at), url });
  }
  const programs = await Promise.all(requiredPrograms(root).map((id) => detectTool(id)));
  for (const t of programs) if (!t.installed) out.push({ kind: 'program', id: t.id, name: t.name, text: t.about || 'Programa que necesita el proyecto', install: true });
  const lang = (await projectRuntimes(root)).missing;
  if (lang.length && !miseExe() && !out.some((x) => x.id === 'mise')) out.push({ kind: 'program', id: 'mise', name: 'mise', text: 'Instala las versiones que pide el proyecto (Node, Java, Python…)', install: true });
  for (const x of lang) out.push({ kind: 'runtime', id: `${x.id}@${x.version}`, name: `${x.name} ${x.version}`, text: `Lo pide ${x.folder || 'el proyecto'} (${x.file})`, install: true });
  const helpers = await Promise.all(m.assistants.map((id) => detectAssistant(id))), any = helpers.some((a) => a.installed);
  // Con uno se puede trabajar: los demás los usa otra gente del equipo.
  for (const a of helpers) if (!a.installed) out.push({ kind: 'assistant', id: a.id, name: ASSISTANTS[a.id].name, text: a.requires || 'Asistente que usa el proyecto', install: a.installable && !a.requires, optional: any && a.id !== defaultAssistant(m) });
  const docker = await services.dockerState();
  if (docker) for (const id of await services.pendingServices(root)) out.push({ kind: 'service', id, name: id, text: 'Servicio común del proyecto (Docker)', install: true });
  else for (const id of services.projectServices(root)) out.push({ kind: 'service', id, name: id, text: 'Servicio común del proyecto: hace falta Docker en marcha', install: false });
  // Los servicios traen un valor de desarrollo: sin el secreto arrancan igual.
  const mine = new Set(services.myServices(root));
  for (const s of missingSecrets(root)) if (!out.some((x) => x.kind === 'secret' && x.id === s.name)) out.push({ kind: 'secret', id: s.name, name: s.name, text: `Secreto que usa ${s.usedBy}${mine.has(s.usedBy) ? ': sin él se usa el valor de desarrollo' : ''}`, install: false, optional: mine.has(s.usedBy) });
  return out;
}

/** Instala lo que falte de los tipos (o elementos `tipo:id`) pedidos; sin nada, todo lo que no sea opcional. */
export async function installMissing(root, only, onOutput = () => {}) {
  const pick = [].concat(only || []), want = (x) => (pick.length ? pick.includes(x.kind) || pick.includes(`${x.kind}:${x.id}`) : !x.optional);
  const order = ['program', 'runtime', 'assistant', 'service'], failed = [];
  const list = (await missing(root)).filter((x) => x.install && want(x)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  for (const x of list) {
    onOutput('info', `── ${x.name}`);
    try {
      const at = x.id.indexOf('@');
      const r = x.kind === 'program' ? await manageTool(x.id, 'install', { onOutput }) : x.kind === 'runtime' ? await installRuntime(x.id.slice(0, at), x.id.slice(at + 1), onOutput) : x.kind === 'assistant' ? await manageAssistant(x.id, 'install', onOutput)
        : (services.addServices(root, [x.id]), await services.act(root, x.id, 'up', onOutput));
      if (!r.ok) failed.push(x.name);
    } catch (e) { onOutput('stderr', e.message); failed.push(x.name); }
  }
  return { ok: !failed.length, installed: list.length - failed.length, failed, ...(failed.length ? { error: `No se ha podido instalar ${failed.join(', ')}` } : {}) };
}

/* ---------- ¿se puede recrear? ---------- */
const LOCAL = /^([a-z]:[\\/]|\/|\.{1,2}[\\/]|file:)/i;
/**
 * Qué se recrearía en otro ordenador y qué se perdería: { command, remote, items: [{ kind, id, name, remote, state, text }] }.
 * state: ok (publicado), changes (hay algo sin publicar), local (el remoto es una carpeta de este ordenador) o missing.
 */
export async function blueprint(root) {
  if (configName(root) !== CONFIG) return { legacy: true, items: [] };
  const now = origins(root), items = [], s = syncStatus(root), remote = s.remote && bare(s.remote);
  const pending = async (dir) => {
    const r = await gitAsync(dir, ['status', '--porcelain=v2', '--branch']);
    const lines = r.out.split('\n'), ab = /^# branch\.ab \+(\d+)/m.exec(r.out), changes = lines.filter((l) => l && !l.startsWith('#')).length;
    return { changes, ahead: Number(ab?.[1] || 0), tracked: !!ab };
  };
  const add = async (kind, id, name, dir, remote, none) => {
    if (!remote) { items.push({ kind, id, name, remote: null, state: 'missing', text: none }); return; }
    const p = await pending(dir), text = [!p.tracked && 'la branch actual no está en el remoto', p.changes && `${p.changes} sin commit`, p.ahead && `${p.ahead} sin push`].filter(Boolean).join(', ');
    items.push({ kind, id, name, remote, state: LOCAL.test(remote) ? 'local' : text ? 'changes' : 'ok', text: LOCAL.test(remote) ? 'Es una carpeta: en otro ordenador no estará' : text });
  };
  items.push({ kind: 'manifest', id: 'manifest', name: 'Manifiesto', remote, state: !s.remote ? 'missing' : LOCAL.test(s.remote) ? 'local' : s.status === 'in-sync' || s.status === 'behind' ? 'ok' : 'changes', text: !s.remote ? 'Sin publicar: es lo primero que hace falta' : s.changes.length ? `${s.changes.length} sin publicar` : s.ahead ? `${s.ahead} sin publicar` : '' });
  if (exists(path.join(root, '.git'))) await add('project', 'project', 'Raíz del proyecto', root, now.project, 'El README, la documentación y lo demás de la raíz están solo en este ordenador');
  else if (fs.readdirSync(root).some((f) => !f.startsWith('.') && ![CONFIG, 'workspace', ...Object.keys(FOLDERS)].includes(f))) items.push({ kind: 'project', id: 'project', name: 'Raíz del proyecto', remote: null, state: 'missing', text: 'No tiene git: la documentación, los medios y lo demás de la raíz están solo en este ordenador' });
  for (const [id, name] of Object.entries(FOLDERS)) { const dir = folderDir(root, id); if (dir && isDir(path.join(dir, '.git'))) await add('folder', id, name, dir, now.folders[id], 'Solo está en este ordenador'); }
  for (const ws of listWorkspaces(root)) {
    const m = loadManifest(root, ws), rt = runtimeDir(root, m);
    for (const r of m.repos || []) {
      const dir = repoFolder(root, rt, r);
      if (items.some((x) => x.kind === 'app' && x.id === r.name) || !exists(path.join(dir, '.git'))) continue;
      await add('app', r.name, r.name, dir, originOf(dir), 'Su código está solo en este ordenador');
    }
  }
  return { remote, command: remote ? `neco summon ${remote} ${path.basename(root).replace(/\s+/g, '-')}` : null, items };
}
