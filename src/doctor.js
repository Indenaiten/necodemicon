// `neco doctor`: comprueba que este ordenador y el proyecto están listos.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ASSISTANTS } from './assistants.js';
import { OLD_ASSISTANTS, defaultAssistant, loadManifest, runtimeDir } from './manifest.js';
import { PKG_ROOT, resolveResources } from './resources.js';
import { installedFiles } from './install.js';
import { isBuilt, hasPlanner } from './planner.js';
import { hasDocs } from './docs.js';
import { getSystem, store } from './memory/index.js';
import { engineStatus } from './memory/engines.js';
import { count, exists, git, which, whichAll } from './util.js';
import { VERSION } from './version.js';
import { isSourceCheckout } from './update.js';
import { install } from './install.js';
import { detectAssistant, installCommand } from './harness.js';
import { ghAvailable, listRecords } from './branches.js';
import { projectServices, dockerAvailable } from './services.js';
import { hasGitHook } from './secrets.js';
import { detectTool, requiredPrograms } from './machine.js';
import { projectRuntimes } from './runtimes.js';
import { verifyMcp } from './mcp.js';
import { listComponents, testComponent } from './components.js';
import { listEvals } from './evals.js';
import { repoFolder } from './repos.js';
import { layoutInfo } from './layout.js';

/** Los `neco` del PATH que no son esta versión: los asistentes podrían lanzar uno antiguo o roto. */
export function otherNecos() {
  const shims = path.join(PKG_ROOT, 'bin', 'shims'), out = [], seen = new Set();
  for (const file of whichAll('neco')) {
    const dir = path.dirname(file);
    if (seen.has(dir) || path.resolve(dir) === path.resolve(shims)) continue;
    seen.add(dir);
    const win = process.platform === 'win32';
    const r = spawnSync(win ? `"${file}"` : file, ['--version'], { shell: win, encoding: 'utf8', timeout: 8000, windowsHide: true });
    const v = /\d+\.\d+\.\d+\S*/.exec(r.stdout || '')?.[0];
    if (r.status !== 0 || !v) out.push({ file, message: `Hay un neco que no funciona en ${dir}: si un asistente lo encuentra antes, no podrá usar el MCP de Necodemicon`, fix: `Borra ${file} o quita esa carpeta del PATH` });
    else if (v !== VERSION && !isSourceCheckout()) out.push({ file, message: `Hay otro neco (${v}) en ${dir}, y este es el ${VERSION}: los asistentes pueden lanzar el que no toca`, fix: 'Actualízalo o desinstálalo, y reinicia el dashboard si lo tenías abierto al actualizar' });
  }
  return out;
}

/**
 * Lista de comprobaciones: { level: ok | warn | error | info, area, message, fix?, action? }.
 * Con deep también conecta con cada MCP y ejecuta los tests de los componentes (más lento).
 */
export async function doctor(root, ws, { deep = false } = {}) {
  const out = [];
  // `action` es lo que el dashboard puede hacer con un botón; `fix`, lo mismo explicado para la terminal.
  const add = (level, area, message, fix, action) => out.push({ level, area, message, ...(fix ? { fix } : {}), ...(action && level !== 'ok' ? { action } : {}) });

  const major = Number(process.versions.node.split('.')[0]);
  add(major >= 20 ? 'ok' : 'error', 'ordenador', `Node ${process.versions.node}`, major >= 20 ? null : 'Instala Node 20 o posterior');
  add(which('git') ? 'ok' : 'error', 'ordenador', which('git') ? 'git disponible' : 'git no está en el PATH', 'Instala git');
  add(isBuilt() ? 'ok' : 'error', 'ordenador', isBuilt() ? 'Planner compilado' : 'Planner sin compilar', 'npm run setup en la carpeta de Necodemicon');

  // Los asistentes lanzan el MCP con el primer `neco` del PATH: si es otra versión, puede no conocer lo que se le pide.
  for (const w of otherNecos()) add('warn', 'ordenador', w.message, w.fix);

  if (!root) { add('warn', 'proyecto', 'No estás en un proyecto de Necodemicon', 'neco init'); return out; }
  const m = loadManifest(root, ws);
  for (const id of m.assistants) {
    const a = ASSISTANTS[id];
    const st = await detectAssistant(id);
    if (st.installed) add('ok', 'asistentes', `${a.name} ${st.version}${id === defaultAssistant(m) ? ' (por defecto)' : ''}`);
    else if (st.broken) add('warn', 'asistentes', `\`${a.command}\` existe pero no responde a --version`, `Reinstala ${a.name} (${installCommand(id)})`, { type: 'assistant-install', id, label: `Reinstalar ${a.name}` });
    else add('warn', 'asistentes', `${a.name} está activo pero no está instalado en este ordenador`, `Instálalo (${installCommand(id)}) o desactívalo con neco assistants remove ${id}`, { type: 'assistant-install', id, label: `Instalar ${a.name}` });
  }
  if (m.gone.length) { const names = m.gone.map((id) => OLD_ASSISTANTS[id]); add('info', 'asistentes', `${names.join(', ')} ya no ${names.length === 1 ? 'está' : 'están'} en Necodemicon: el proyecto sigue con ${m.assistants.map((id) => ASSISTANTS[id].name).join(', ')}`, `En tu ordenador ${names.length === 1 ? 'sigue instalado' : 'siguen instalados'}. Para quitar el aviso, vuelve a elegir los asistentes: neco assistants set ${m.assistants.join(',')}`, { type: 'view', view: 'assistants', label: 'Elegir asistentes' }); }
  if (!m.assistants.length) add('warn', 'asistentes', 'Ningún asistente activo', 'neco assistants set opencode', { type: 'view', view: 'assistants', label: 'Elegir asistente' });
  else if (m.default && !m.assistants.includes(m.default)) add('warn', 'asistentes', `El asistente por defecto (${m.default}) no está activo; se usa ${defaultAssistant(m)}`, `neco assistants default ${defaultAssistant(m)}`, { type: 'assistant-default', id: defaultAssistant(m), label: `Usar ${ASSISTANTS[defaultAssistant(m)]?.name}` });

  const warnings = [];
  const { resources, memory } = resolveResources(root, m, { onWarn: (w) => warnings.push(w) });
  for (const w of warnings) add('error', 'recursos', w);

  const inst = installedFiles(root, ws);
  if (!inst.installed) add('warn', 'runtime', 'La configuración de los asistentes no está generada', 'neco install', { type: 'apply', label: 'Generar ahora' });
  else {
    add('ok', 'runtime', `Configuración generada (${count(inst.files.length, 'fichero')}) en ${path.relative(root, runtimeDir(root, m)).split(path.sep).join('/') || '.'}`);
    try {
      const plan = install(root, ws, { plan: true });
      const n = plan.changes.added.length + plan.changes.updated.length + plan.changes.removed.length;
      if (n) add('warn', 'runtime', `Hay cambios sin aplicar a los asistentes: ${count(n, 'fichero')}`, 'neco install (o neco install --dry-run para ver qué cambia)', { type: 'apply', label: 'Aplicar cambios' });
      else add('ok', 'runtime', 'Configuración al día con el manifiesto');
    } catch (e) { add('error', 'runtime', `No se pudo comprobar el runtime: ${e.message}`); }
    if (inst.edited.length) add('warn', 'runtime', `${count(inst.edited.length, 'fichero generado editado a mano', 'ficheros generados editados a mano')}: ${inst.edited.slice(0, 4).join(', ')}${inst.edited.length > 4 ? '…' : ''}`, 'Lleva los cambios a .necodemicon/ y ejecuta neco install (se guarda copia)');
  }
  for (const r of m.repos || []) {
    if (r.mode === 'local' && !exists(repoFolder(root, runtimeDir(root, m), r))) add('warn', 'repos', `La app ${r.name} ya no está en ${r.source}`, 'Quítala de Repositorios o vuelve a ponerla en su carpeta');
    else if (!exists(repoFolder(root, runtimeDir(root, m), r))) add('warn', 'repos', `${r.name} no está descargado`, 'neco install', { type: 'apply', repos: true, label: 'Descargar' });
  }
  for (const cfg of memory) {
    try {
      const sys = getSystem(cfg.system), st = store(root, cfg);
      const issues = sys.lint(st).filter((i) => i.level === 'error');
      add(issues.length ? 'warn' : 'ok', 'memoria', `${cfg.name}${issues.length ? `: ${count(issues.length, 'error', 'errores')}` : ' sin errores'}`, issues.length ? `neco memory lint ${cfg.name}` : null, { type: 'view', view: 'memory', label: 'Revisar' });
      if (sys.engine) {
        // Hindsight, Engram, Beads: la memoria depende de un servicio o de una herramienta del PC.
        const e = engineStatus(sys.engine, { root, options: st.options });
        const how = { parado: 'neco memory engine start', 'sin-crear': 'neco memory engine start', 'sin-docker': 'Abre Docker Desktop', 'sin-instalar': 'neco memory engine install' }[e.state] || (e.setup === false ? 'neco memory engine setup' : null);
        if (!e.ready) add('warn', 'memoria', `${sys.engine.name}: ${{ parado: 'el servicio está parado', 'sin-crear': 'el servicio no se ha arrancado nunca', 'sin-docker': 'Docker no está en marcha', 'sin-instalar': 'no está instalado' }[e.state] || 'falta preparar el proyecto'}; la IA no podrá usar la memoria`, how, { type: 'view', view: 'memory', label: 'Ver' });
      }
      const pending = sys.status?.(st)?.pending || [];
      if (pending.length) add('warn', 'memoria', `${cfg.name}: ${count(pending.length, 'fuente pendiente', 'fuentes pendientes')} de incorporar`, `/${cfg.name}-ingest en tu asistente`);
    } catch (e) { add('error', 'memoria', `${cfg.name}: ${e.message}`); }
  }
  const untested = resources.components.filter((c) => !c.missing && !c.data?.test).map((c) => c.name);
  if (untested.length) add('warn', 'componentes', `Sin test: ${untested.join(', ')}`, 'Añade test: al component.yaml');
  if (layoutInfo(root).needed) add('warn', 'proyecto', 'El proyecto usa la estructura de carpetas anterior: ahora hay un solo workspace, con todas las apps en workspace/, y la configuración y el planner van en la raíz, cada uno con su git', 'neco migrate', { type: 'layout', label: 'Actualizar la estructura' });
  add(hasPlanner(root) ? 'ok' : 'warn', 'planner', hasPlanner(root) ? 'Planner creado' : 'El proyecto no tiene planner', 'neco planner status', { type: 'planner-init', label: 'Crear planner' });
  if (!resources.mcps.some((x) => x.name === 'planner' || x.name === 'necodemicon') && hasPlanner(root)) add('warn', 'planner', 'Los agentes no ven los tickets', 'neco add mcp planner', { type: 'add', kind: 'mcps', name: 'planner', label: 'Conectar el planner' });
  // Ramas, PRs y worktrees de tickets
  const recs = listRecords(root);
  if (recs.length || hasPlanner(root)) {
    const g = ghAvailable();
    if (g.authenticated) add('ok', 'git', 'gh autenticado (neco pr puede abrir PRs)');
    else if (g.installed) add('warn', 'git', 'gh instalado pero sin sesión: neco pr solo dará el enlace para abrir el PR', 'gh auth login', { type: 'terminal', command: 'gh auth login', label: 'Iniciar sesión' });
    else add('info', 'git', 'gh no está instalado: neco pr solo dará el enlace para abrir el PR', 'Instala GitHub CLI (https://cli.github.com)');
  }
  const rt = runtimeDir(root, m);
  for (const r of recs) {
    if (r.prs.length && r.prs.every((p) => p.state === 'MERGED') && exists(path.join(rt, 'worktrees', r.issue))) add('warn', 'git', `${r.issue}: el PR ya tiene el merge pero su worktree sigue en el workspace`, `neco pr status ${r.issue}`);
  }
  // Seguridad: pre-commit de secretos en el proyecto y en los repos
  const repoDirs = [root, ...(m.repos || []).map((r) => repoFolder(root, rt, r)).filter(exists)];
  const hooks = new Map(await Promise.all(repoDirs.map(async (d) => [d, await hasGitHook(d)])));
  const unprotected = repoDirs.filter((d) => hooks.get(d) === false).map((d) => (d === root ? '.' : path.basename(d)));
  if (unprotected.length) add('warn', 'secretos', `Sin pre-commit de secretos: ${unprotected.join(', ')}`, 'neco secrets protect', { type: 'secrets-protect', label: 'Proteger' });
  else if (repoDirs.some((d) => hooks.get(d))) add('ok', 'secretos', 'Pre-commit de secretos instalado');
  // Servicios
  for (const id of requiredPrograms(root)) {
    const s = await detectTool(id);
    add(s.installed ? 'ok' : 'warn', 'programas', s.installed ? `${s.name} ${s.version || 'instalado'}` : `El proyecto necesita ${s.name} y no está instalado`, s.installed ? null : `Instálalo desde Servicios${s.lines.install ? ` (${s.lines.install})` : ''}`, { type: 'view', view: 'services', label: 'Instalar' });
  }
  const tech = await projectRuntimes(root).catch(() => ({ missing: [], folders: [] }));
  for (const x of tech.missing) add('warn', 'programas', `${x.folder || 'El proyecto'} pide ${x.name} ${x.version} (${x.file}) y no está instalado`, `neco runtimes install ${x.id}@${x.version}`, { href: 'runtimes', label: 'Tecnologías' });
  if (!tech.missing.length && tech.folders.some((f) => f.wants.length)) add('ok', 'programas', 'Están las versiones de Node, Java, Python… que piden las apps');
  const svcs = projectServices(root);
  if (svcs.length) add(dockerAvailable() ? 'ok' : 'error', 'servicios', dockerAvailable() ? `Docker disponible para ${svcs.join(', ')}` : `Hay servicios (${svcs.join(', ')}) pero Docker no responde`, 'Arranca Docker Desktop o instala Docker');
  // Evaluaciones
  for (const e of listEvals(root)) {
    if (e.last && e.last.passed < e.last.total) add('warn', 'evals', `${e.name}: ${e.last.passed}/${e.last.total} en la última ejecución`, `neco eval compare ${e.name}`);
  }
  if (deep) {
    for (const mcp of resources.mcps.filter((x) => !x.missing)) {
      try {
        const r = await verifyMcp(mcp.data || {}, { root });
        const ok = r.status === 'connected';
        add(ok ? 'ok' : r.status === 'auth' ? 'info' : 'warn', 'mcp', `${mcp.name}: ${ok ? 'conecta' : r.detail || r.status}`, ok ? null : `neco mcp verify ${mcp.name}`);
      } catch (e) { add('warn', 'mcp', `${mcp.name}: ${e.message}`); }
    }
    for (const comp of listComponents(root, ws).filter((x) => x.test)) {
      const r = await testComponent(comp);
      add(r.ok ? 'ok' : 'error', 'componentes', `${comp.name}: test ${r.ok ? 'en verde' : 'falla'}`, r.ok ? null : `neco component test ${comp.name} --verbose`);
    }
  }
  add(hasDocs(root) ? 'ok' : 'info', 'docs', hasDocs(root) ? 'Documentación creada' : 'Sin documentación', 'neco docs init', { type: 'docs-init', label: 'Crear' });
  return out;
}
