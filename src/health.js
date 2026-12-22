// En qué estado está Necodemicon en este ordenador: el programa, lo que necesita para funcionar, los asistentes, sus datos
// y los proyectos. Es la página Salud y `neco doctor` fuera de un proyecto; lo de cada proyecto lo mira doctor.js.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ASSISTANTS } from './assistants.js';
import { assistantUpdates, detectAssistants } from './harness.js';
import { homePath, necoHome } from './home.js';
import { layoutInfo } from './layout.js';
import { detectTool } from './machine.js';
import { gitAsync, count, exists } from './util.js';
import { isBuilt } from './planner.js';
import { dockerState } from './services.js';
import { kindOf, listEntries, projectId, projectName } from './projects.js';
import { loadManifest } from './manifest.js';
import { otherNecos } from './doctor.js';
import { checkUpdate, detectManager, installedBuild, isSourceCheckout } from './update.js';
import { VERSION } from './version.js';
import { PKG_ROOT } from './resources.js';

/* ---------- fallos recientes del servidor ---------- */
const failures = [];
/** Un error que no era de esperar: se guarda (solo en memoria) para poder verlo en la página Salud. */
export function recordFailure(error, where = '') {
  const message = String(error?.message || error), last = failures.at(-1);
  if (last?.message === message && last.where === where) { last.times++; last.at = new Date().toISOString(); return; }
  failures.push({ at: new Date().toISOString(), where, message, stack: String(error?.stack || '').split('\n').slice(1, 7).map((l) => l.trim()).join('\n'), times: 1 });
  if (failures.length > 50) failures.shift();
}
export const recentFailures = () => failures.slice().reverse();
export const clearFailures = () => { failures.length = 0; };

/* ---------- cuánto ocupa ---------- */
const PARTS = [['vscode', 'VS Code web'], ['cache', 'Marketplaces y descargas'], ['services', 'Servicios globales'], ['memory', 'Motores de memoria'], ['me', 'Tu perfil, memoria personal y contraseñas'], ['secrets', 'Secretos']];
async function sizeOf(dir, until) {
  let size = 0, entries;
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    if (Date.now() > until) break;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) size += await sizeOf(p, until); else if (e.isFile()) size += (await fs.promises.stat(p).catch(() => null))?.size || 0;
  }
  return size;
}
/** Lo que ocupan los datos de Necodemicon, de más a menos: [{ id, name, path, size }]. Se corta a los pocos segundos. */
export async function diskUsage({ ms = 4000 } = {}) {
  const until = Date.now() + ms, out = [];
  for (const e of await fs.promises.readdir(necoHome(), { withFileTypes: true }).catch(() => [])) {
    if (e.isDirectory()) out.push({ id: e.name, name: PARTS.find(([id]) => id === e.name)?.[1] || e.name, path: homePath(e.name), size: await sizeOf(homePath(e.name), until) });
  }
  return { items: out.filter((x) => x.size).sort((a, b) => b.size - a.size), partial: Date.now() > until };
}

/* ---------- comprobaciones ---------- */
export const AREAS = { neco: 'Necodemicon', programs: 'Lo que necesita', assistants: 'Asistentes', data: 'Tus datos', projects: 'Proyectos',
  ordenador: 'Este ordenador', proyecto: 'Proyecto', asistentes: 'Asistentes', runtime: 'Configuración generada', recursos: 'Recursos', mcp: 'Conexiones MCP', componentes: 'Componentes', memoria: 'Memoria', planner: 'Planner',
  repos: 'Repositorios', git: 'Git', secretos: 'Secretos', programas: 'Programas', servicios: 'Servicios', evals: 'Evaluaciones', docs: 'Documentación' };
function readable(file) {
  if (!exists(homePath(file))) return null;
  try { JSON.parse(fs.readFileSync(homePath(file), 'utf8')); return true; } catch { return false; }
}
function writable() {
  const f = homePath(`.salud-${process.pid}`);
  try { fs.mkdirSync(necoHome(), { recursive: true }); fs.writeFileSync(f, ''); fs.rmSync(f); return true; } catch { return false; }
}

/**
 * → { version, build, source, node, platform, home, program, checks: [{ level, area, message, fix, action }], projects }
 * level: ok, info, warn o error. `terminal` es lo que sabe el servidor de sus terminales ({ mode, ptyError }).
 */
export async function health({ terminal, online = true, only } = {}) {
  const checks = [], add = (level, area, message, fix, action) => checks.push({ level, area, message, ...(fix && level !== 'ok' ? { fix } : {}), ...(action && level !== 'ok' ? { action } : {}) });
  const href = (to, label) => ({ type: 'href', href: to, label });
  const major = Number(process.versions.node.split('.')[0]);
  const [update, git, gh, docker, assistants, updates, name, email] = await Promise.all([
    online ? checkUpdate().catch((e) => ({ state: 'error', error: e.message })) : { state: 'skipped' }, detectTool('git'), detectTool('gh'), dockerState(), detectAssistants(), online ? assistantUpdates().catch(() => ({})) : {},
    gitAsync(os.homedir(), ['config', '--global', 'user.name']), gitAsync(os.homedir(), ['config', '--global', 'user.email']),
  ]);

  // El programa
  if (update.state === 'outdated') add('warn', 'neco', `Hay una versión nueva: la ${update.latest.version}`, 'neco update', { type: 'update', label: 'Actualizar' });
  else if (update.state === 'current') add('ok', 'neco', `Tienes la última versión (${VERSION})`);
  else if (update.state === 'source') add('info', 'neco', `Funciona desde el código fuente (${VERSION})`, 'Se actualiza con git pull y npm run setup');
  else if (update.state === 'error') add('info', 'neco', 'No se ha podido comprobar si hay una versión nueva', update.error);
  add(isBuilt() ? 'ok' : 'error', 'neco', isBuilt() ? 'Planner compilado' : 'El planner no está compilado', isSourceCheckout() ? 'npm run setup en la carpeta de Necodemicon' : 'Vuelve a instalar Necodemicon: neco update');
  if (terminal) add(terminal.mode === 'pipe' ? 'warn' : 'ok', 'neco', terminal.mode === 'pipe' ? 'Las terminales integradas funcionan en modo básico' : 'Terminales integradas', `${terminal.ptyError || 'Falta node-pty'}. Los programas a pantalla completa pueden verse mal: ábrelos en otra ventana`);
  for (const w of otherNecos()) add('warn', 'neco', w.message, w.fix);

  // Lo que necesita
  add(major >= 20 ? 'ok' : 'error', 'programs', `Node ${process.versions.node}`, 'Necodemicon necesita Node 20 o posterior', href('/services/catalogo?q=node', 'Ver Node'));
  add(git.installed ? 'ok' : 'error', 'programs', git.installed ? `git ${git.version || ''}`.trim() : 'git no está instalado: sin él no hay historial, ni planner, ni apps', 'Instálalo desde Servicios', href('/services/catalogo?q=git', 'Instalar'));
  if (git.installed) add(name.out && email.out ? 'ok' : 'warn', 'programs', name.out && email.out ? 'git sabe quién eres' : 'git no sabe tu nombre y tu correo: los commits fallarán', 'git config --global user.name y user.email', href('/me', 'Completar mi perfil'));
  add(gh.installed ? 'ok' : 'info', 'programs', gh.installed ? `GitHub CLI ${gh.version || ''}`.trim() : 'GitHub CLI no está instalado', 'Hace falta para crear repositorios y pull requests desde Necodemicon', href('/services/catalogo?q=github', 'Instalar'));
  add(docker ? 'ok' : 'info', 'programs', docker ? `Docker en marcha${docker.version ? ` (${docker.version})` : ''}` : 'Docker no está en marcha', 'Solo hace falta para los servicios (bases de datos, Penpot…)', href('/services', 'Servicios'));

  // Asistentes
  const on = assistants.filter((a) => a.installed);
  if (!on.length) add('error', 'assistants', 'No hay ningún asistente instalado', 'Instala uno: OpenCode es de código abierto', { type: 'assistant-install', id: 'opencode', label: 'Instalar OpenCode' });
  for (const a of assistants) {
    if (a.installed && updates[a.id]?.outdated) add('info', 'assistants', `${a.name} ${a.version}: hay una versión nueva, la ${updates[a.id].latest}`, `npm install -g ${a.package}@latest`, { type: 'assistant-update', id: a.id, label: 'Actualizar' });
    else if (a.installed) add('ok', 'assistants', `${a.name} ${a.version}`);
    else if (a.broken) add('warn', 'assistants', `${a.name} está instalado pero no responde`, `${ASSISTANTS[a.id].command} --version falla: vuelve a instalarlo`, { type: 'assistant-install', id: a.id, label: 'Reinstalar' });
  }

  // Los datos de esta persona
  add(writable() ? 'ok' : 'error', 'data', writable() ? `Los datos se guardan en ${necoHome()}` : `No se puede escribir en ${necoHome()}`, 'Revisa los permisos de esa carpeta');
  for (const [file, what] of [['projects.json', 'La lista de proyectos'], ['settings.json', 'Las preferencias'], ['me/profile.json', 'Tu perfil'], ['me/memory.json', 'Tu memoria personal']]) if (readable(file) === false) add('error', 'data', `${what} no se puede leer: ${homePath(file)} está dañado`, 'Corrígelo o bórralo: se crea de nuevo vacío');

  // Proyectos
  const projects = listEntries().filter((e) => !only || projectId(e.path) === only).map((e) => {
    const id = projectId(e.path), kind = kindOf(e.path), p = { id, path: e.path, name: e.name, state: 'ok', text: '' };
    if (!kind) return { ...p, state: 'missing', text: 'Su carpeta ya no existe' };
    if (kind === 'board') return { ...p, state: 'old', text: 'Tablero de Necodemicon 1.x' };
    try { loadManifest(e.path); } catch (err) { return { ...p, state: 'broken', text: err.message.split('\n')[0] }; }
    try { if (layoutInfo(e.path).needed) return { ...p, name: projectName(e.path), state: 'old', text: 'Usa la estructura de carpetas anterior' }; } catch { /* sin permisos */ }
    return { ...p, name: projectName(e.path) };
  });
  const bad = (s) => projects.filter((p) => p.state === s);
  if (projects.length) add('ok', 'projects', `${count(projects.filter((p) => p.state === 'ok').length, 'proyecto')} en buen estado`);
  for (const p of bad('broken')) add('error', 'projects', `${p.name}: el manifiesto no se puede leer`, p.text, href(`/p/${p.id}/main`, 'Arreglarlo'));
  const old = bad('old'), names = old.slice(0, 5).map((p) => p.name).join(', ');
  if (old.length === 1) add('warn', 'projects', `${old[0].name}: ${old[0].text[0].toLowerCase()}${old[0].text.slice(1)}`, 'Se actualiza desde su página Salud o con neco migrate', href(`/p/${old[0].id}/main/health`, 'Abrirlo'));
  else if (old.length) add('warn', 'projects', `${old.length} proyectos usan la estructura de carpetas anterior: ${names}${old.length > 5 ? `… y ${old.length - 5} más` : ''}`, 'Cada uno se actualiza desde su página Salud o con neco migrate', href('/', 'Ver los proyectos'));
  if (bad('missing').length) add('warn', 'projects', `${count(bad('missing').length, 'proyecto')} ${bad('missing').length === 1 ? 'ya no está en su carpeta' : 'ya no están en su carpeta'}: ${bad('missing').map((p) => p.name).join(', ')}`, 'Dile dónde está o quítalo de la lista', href('/', 'Ver los proyectos'));

  return { version: VERSION, build: installedBuild(), source: isSourceCheckout(), manager: detectManager(), node: process.versions.node, platform: `${os.type()} ${os.release()} (${os.arch()})`, home: necoHome(), program: PKG_ROOT, checks, projects };
}
