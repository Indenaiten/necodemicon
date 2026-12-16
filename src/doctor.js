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
import { exists } from './util.js';

const responds = (cmd) => {
  const r = spawnSync(cmd, ['--version'], { encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32', timeout: 15000 });
  return r.status === 0 && !/not found|no se encontr/i.test(`${r.stdout}${r.stderr}`);
};
const which = (cmd) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', windowsHide: true }).status === 0;

/** Lista de comprobaciones: { level: ok | warn | error, area, message, fix? }. */
export function doctor(root, ws) {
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
    if (which(a.command) && responds(a.command)) add('ok', 'asistentes', `${a.name} instalado`);
    else if (which(a.command)) add('warn', 'asistentes', `\`${a.command}\` existe pero no responde a --version`, `Comprueba la instalación de ${a.name}`);
    else add('warn', 'asistentes', `${a.name} está activo pero \`${a.command}\` no está en el PATH`, `Instálalo o desactívalo con neco assistants remove ${id}`);
  }
  if (!m.assistants.length) add('warn', 'asistentes', 'Ningún asistente activo', 'neco assistants set claude');

  const warnings = [];
  const { resources, memory } = resolveResources(root, m, { onWarn: (w) => warnings.push(w) });
  for (const w of warnings) add('error', 'recursos', w);

  const inst = installedFiles(root, ws);
  if (!inst.installed) add('warn', 'runtime', 'Runtime sin instalar', 'neco install');
  else {
    add('ok', 'runtime', `Runtime instalado (${inst.files.length} ficheros) en ${path.relative(root, runtimeDir(root, m)) || '.'}`);
    if (inst.edited.length) add('warn', 'runtime', `${inst.edited.length} ficheros generados editados a mano: ${inst.edited.slice(0, 4).join(', ')}${inst.edited.length > 4 ? '…' : ''}`, 'Lleva los cambios a .necodemicon/ y ejecuta neco install (se guarda copia)');
  }
  for (const r of m.repos || []) {
    if (!exists(path.join(runtimeDir(root, m), 'repos', r.name))) add('warn', 'repos', `${r.name} no está descargado`, 'neco install');
  }
  for (const cfg of memory) {
    try {
      const issues = getSystem(cfg.system).lint(store(root, cfg)).filter((i) => i.level === 'error');
      add(issues.length ? 'warn' : 'ok', 'memoria', `${cfg.name}${issues.length ? `: ${issues.length} errores` : ' sin errores'}`, issues.length ? `neco memory lint ${cfg.name}` : null);
    } catch (e) { add('error', 'memoria', `${cfg.name}: ${e.message}`); }
  }
  const untested = resources.components.filter((c) => !c.missing && !c.data?.test).map((c) => c.name);
  if (untested.length) add('warn', 'componentes', `Sin test: ${untested.join(', ')}`, 'Añade test: al component.yaml');
  add(hasPlanner(root) ? 'ok' : 'warn', 'planner', hasPlanner(root) ? 'Planner creado' : 'El proyecto no tiene planner', 'neco planner status');
  if (!resources.mcps.some((x) => x.name === 'planner') && hasPlanner(root)) add('warn', 'planner', 'Los agentes no ven los tickets', 'neco add mcp planner');
  add(hasDocs(root) ? 'ok' : 'info', 'docs', hasDocs(root) ? 'Documentación creada' : 'Sin documentación', 'neco docs init');
  return out;
}
