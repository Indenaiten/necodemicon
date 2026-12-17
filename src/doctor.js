// `neco doctor`: comprueba que el equipo y el proyecto están listos.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ASSISTANTS } from './assistants.js';
import { loadManifest, runtimeDir } from './manifest.js';
import { resolveResources } from './resources.js';
import { installedFiles } from './install.js';
import { isBuilt, hasPlanner } from './planner.js';
import { hasDocs } from './docs.js';
import { getSystem, store } from './memory/index.js';
import { exists, git } from './util.js';
import { install } from './install.js';
import { harnessVersion } from './harness.js';
import { defaultAssistant } from './manifest.js';
import { ghAvailable, listRecords } from './branches.js';
import { projectServices, dockerAvailable } from './services.js';
import { hasGitHook } from './secrets.js';
import { verifyMcp } from './mcp.js';
import { listComponents, testComponent } from './components.js';
import { listEvals } from './evals.js';

const responds = (cmd) => {
  const r = spawnSync(cmd, ['--version'], { encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32', timeout: 15000 });
  return r.status === 0 && !/not found|no se encontr/i.test(`${r.stdout}${r.stderr}`);
};
const which = (cmd) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', windowsHide: true }).status === 0;

/**
 * Lista de comprobaciones: { level: ok | warn | error | info, area, message, fix? }.
 * Con deep también conecta con cada MCP y ejecuta los tests de los componentes (más lento).
 */
export async function doctor(root, ws, { deep = false } = {}) {
  const out = [];
  const add = (level, area, message, fix) => out.push({ level, area, message, ...(fix ? { fix } : {}) });

  const major = Number(process.versions.node.split('.')[0]);
  add(major >= 20 ? 'ok' : 'error', 'equipo', `Node ${process.versions.node}`, major >= 20 ? null : 'Instala Node 20 o posterior');
  add(which('git') ? 'ok' : 'error', 'equipo', which('git') ? 'git disponible' : 'git no está en el PATH', 'Instala git');
  add(isBuilt() ? 'ok' : 'error', 'equipo', isBuilt() ? 'Planner compilado' : 'Planner sin compilar', 'npm run setup en la carpeta de Necodemicon');

  if (!root) { add('warn', 'proyecto', 'No estás en un proyecto de Necodemicon', 'neco init'); return out; }
  const m = loadManifest(root, ws);
  for (const id of m.assistants) {
    const a = ASSISTANTS[id];
    const v = which(a.command) ? harnessVersion(id) : null;
    if (v) add('ok', 'asistentes', `${a.name} ${v}${id === defaultAssistant(m) ? ' (por defecto)' : ''}`);
    else if (which(a.command) && responds(a.command)) add('ok', 'asistentes', `${a.name} instalado`);
    else if (which(a.command)) add('warn', 'asistentes', `\`${a.command}\` existe pero no responde a --version`, `Comprueba la instalación de ${a.name}`);
    else add('warn', 'asistentes', `${a.name} está activo pero \`${a.command}\` no está en el PATH`, `Instálalo o desactívalo con neco assistants remove ${id}`);
  }
  if (!m.assistants.length) add('warn', 'asistentes', 'Ningún asistente activo', 'neco assistants set opencode');
  else if (m.default && !m.assistants.includes(m.default)) add('warn', 'asistentes', `El asistente por defecto (${m.default}) no está activo; se usa ${defaultAssistant(m)}`, `neco assistants default ${defaultAssistant(m)}`);

  const warnings = [];
  const { resources, memory } = resolveResources(root, m, { onWarn: (w) => warnings.push(w) });
  for (const w of warnings) add('error', 'recursos', w);

  const inst = installedFiles(root, ws);
  if (!inst.installed) add('warn', 'runtime', 'Runtime sin instalar', 'neco install');
  else {
    add('ok', 'runtime', `Runtime instalado (${inst.files.length} ficheros) en ${path.relative(root, runtimeDir(root, m)) || '.'}`);
    try {
      const plan = install(root, ws, { plan: true });
      const n = plan.changes.added.length + plan.changes.updated.length + plan.changes.removed.length;
      if (n) add('warn', 'runtime', `Runtime desactualizado respecto a .necodemicon/: ${n} ficheros cambiarían (${[...plan.changes.added, ...plan.changes.updated, ...plan.changes.removed].slice(0, 3).join(', ')}${n > 3 ? '…' : ''})`, 'neco install (o neco install --dry-run para ver qué cambia)');
      else add('ok', 'runtime', 'Runtime al día con el manifiesto');
    } catch (e) { add('error', 'runtime', `No se pudo comprobar el runtime: ${e.message}`); }
    if (inst.edited.length) add('warn', 'runtime', `${inst.edited.length} ficheros generados editados a mano: ${inst.edited.slice(0, 4).join(', ')}${inst.edited.length > 4 ? '…' : ''}`, 'Lleva los cambios a .necodemicon/ y ejecuta neco install (se guarda copia)');
  }
  for (const r of m.repos || []) {
    if (!exists(path.join(runtimeDir(root, m), 'repos', r.name))) add('warn', 'repos', `${r.name} no está descargado`, 'neco install');
  }
  for (const cfg of memory) {
    try {
      const sys = getSystem(cfg.system), st = store(root, cfg);
      const issues = sys.lint(st).filter((i) => i.level === 'error');
      add(issues.length ? 'warn' : 'ok', 'memoria', `${cfg.name}${issues.length ? `: ${issues.length} errores` : ' sin errores'}`, issues.length ? `neco memory lint ${cfg.name}` : null);
      const pending = sys.status?.(st)?.pending || [];
      if (pending.length) add('warn', 'memoria', `${cfg.name}: ${pending.length} fuentes pendientes de ingest`, `/${cfg.name}-ingest en tu asistente`);
    } catch (e) { add('error', 'memoria', `${cfg.name}: ${e.message}`); }
  }
  const untested = resources.components.filter((c) => !c.missing && !c.data?.test).map((c) => c.name);
  if (untested.length) add('warn', 'componentes', `Sin test: ${untested.join(', ')}`, 'Añade test: al component.yaml');
  add(hasPlanner(root) ? 'ok' : 'warn', 'planner', hasPlanner(root) ? 'Planner creado' : 'El proyecto no tiene planner', 'neco planner status');
  if (!resources.mcps.some((x) => x.name === 'planner') && hasPlanner(root)) add('warn', 'planner', 'Los agentes no ven los tickets', 'neco add mcp planner');
  // Ramas, PRs y worktrees de tickets
  const recs = listRecords(root);
  if (recs.length || hasPlanner(root)) {
    const g = ghAvailable();
    if (g.authenticated) add('ok', 'git', 'gh autenticado (neco pr puede abrir PRs)');
    else if (g.installed) add('warn', 'git', 'gh instalado pero sin sesión: neco pr solo dará el enlace para abrir el PR', 'gh auth login');
    else add('info', 'git', 'gh no está instalado: neco pr solo dará el enlace para abrir el PR', 'Instala GitHub CLI (https://cli.github.com)');
  }
  const rt = runtimeDir(root, m);
  for (const r of recs) {
    if (r.prs.length && r.prs.every((p) => p.state === 'MERGED') && exists(path.join(rt, 'worktrees', r.issue))) add('warn', 'git', `${r.issue}: PR fusionado pero su worktree sigue en el runtime`, `neco pr status ${r.issue}`);
  }
  // Seguridad: pre-commit de secretos en el proyecto y en los repos
  const repoDirs = [root, ...(m.repos || []).map((r) => path.join(rt, 'repos', r.name)).filter(exists)];
  const unprotected = repoDirs.filter((d) => hasGitHook(d) === false).map((d) => (d === root ? '.' : path.basename(d)));
  if (unprotected.length) add('warn', 'secretos', `Sin pre-commit de secretos: ${unprotected.join(', ')}`, 'neco secrets protect');
  else if (repoDirs.some((d) => hasGitHook(d))) add('ok', 'secretos', 'Pre-commit de secretos instalado');
  // Servicios
  const svcs = projectServices(root);
  if (svcs.length) add(dockerAvailable() ? 'ok' : 'error', 'servicios', dockerAvailable() ? `Docker disponible para ${svcs.join(', ')}` : `Hay servicios (${svcs.join(', ')}) pero Docker no responde`, 'Arranca Docker Desktop o instala Docker');
  // Evaluaciones
  for (const e of listEvals(root)) {
    if (e.last && e.last.passed < e.last.total) add('warn', 'evals', `${e.name}: ${e.last.passed}/${e.last.total} en la última ejecución`, `neco eval compare ${e.name}`);
  }
  if (deep) {
    for (const mcp of resources.mcps.filter((x) => !x.missing)) {
      try {
        const r = await verifyMcp(mcp.data || {});
        const ok = r.status === 'connected';
        add(ok ? 'ok' : r.status === 'auth' ? 'info' : 'warn', 'mcp', `${mcp.name}: ${ok ? 'conecta' : r.detail || r.status}`, ok ? null : `neco mcp verify ${mcp.name}`);
      } catch (e) { add('warn', 'mcp', `${mcp.name}: ${e.message}`); }
    }
    for (const comp of listComponents(root, ws).filter((x) => x.test)) {
      const r = await testComponent(comp);
      add(r.ok ? 'ok' : 'error', 'componentes', `${comp.name}: test ${r.ok ? 'en verde' : 'falla'}`, r.ok ? null : `neco component test ${comp.name} --verbose`);
    }
  }
  add(hasDocs(root) ? 'ok' : 'info', 'docs', hasDocs(root) ? 'Documentación creada' : 'Sin documentación', 'neco docs init');
  return out;
}
