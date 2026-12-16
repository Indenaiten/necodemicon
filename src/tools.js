// Herramientas (scripts): descriptores tools/<nombre>/tool.yaml con ciclo de vida.
//
//   description: Qué hace
//   version: 1.0.0
//   scope: workspace | global        # global = se instala una vez en la máquina
//   check:     <comando>             # exit 0 => instalada (si falta, se usa el registro de necodemicon)
//   install / uninstall / update: <comando>
//   health:    <comando>             # exit 0 => HEALTHY
//   env:       { VAR: valor }
//   goals:
//     - name: stats
//       description: …
//       inputs: [{ name: repo, description: …, required: true, default: … }]
//       run: <comando>
//
// Un <comando> es un string o { windows: …, posix: … }. Variables disponibles:
//   {{toolDir}} {{root}} {{runtime}} {{workspace}} {{config.X}} {{input.X}}
// (se sustituyen ya entrecomilladas: no las pongas entre comillas) y las mismas como
// variables de entorno: NECO_TOOL_DIR, NECO_ROOT, NECO_RUNTIME, NECO_WORKSPACE,
// NECO_CONFIG_<X>, NECO_INPUT_<X>.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { NecoError, readText, writeText, exists } from './util.js';
import { loadManifest, runtimeDir } from './manifest.js';
import { resolveResources } from './resources.js';

export const ACTIONS = ['install', 'uninstall', 'update', 'health', 'check'];
const TIMEOUTS = { check: 30e3, health: 60e3, install: 15 * 60e3, update: 15 * 60e3, uninstall: 10 * 60e3, goal: 30 * 60e3 };
const WIN = process.platform === 'win32';

/* ---------- resolución ---------- */

export function resolveTools(root, ws, { onWarn } = {}) {
  const m = loadManifest(root, ws);
  const { resources } = resolveResources(root, m, { onWarn });
  return resources.tools.filter((t) => !t.missing).map((t) => toTool(root, m, t));
}

function toTool(root, m, t) {
  const def = t.data || {};
  const { name, from, ...config } = t.entry || {};
  return {
    name: t.name, description: t.description, origin: t.origin, fromTemplate: !!t.fromTemplate,
    scope: def.scope === 'global' ? 'global' : 'workspace', version: def.version || null,
    dir: t.dir, def, config: { ...(def.config || {}), ...config },
    root, workspace: m.workspace, runtime: runtimeDir(root, m),
    goals: (def.goals || []).map((g) => ({ name: g.name, description: g.description || '', inputs: g.inputs || [] })),
    actions: ACTIONS.filter((a) => def[a]),
  };
}

export function getTool(root, ws, name) {
  const t = resolveTools(root, ws).find((x) => x.name === name);
  if (!t) throw new NecoError(`No hay ninguna herramienta "${name}" en el workspace ${ws}`);
  return t;
}

/* ---------- registro de instalación ---------- */

function registryPath(tool) {
  return tool.scope === 'global'
    ? path.join(process.env.NECO_HOME || path.join(os.homedir(), '.necodemicon'), 'tools.json')
    : path.join(tool.root, '.necodemicon', 'cache', `tools-${tool.workspace}.json`);
}
function readRegistry(tool) { try { return JSON.parse(readText(registryPath(tool), '{}')); } catch { return {}; } }
function writeRegistry(tool, fn) {
  const reg = readRegistry(tool);
  fn(reg);
  writeText(registryPath(tool), JSON.stringify(reg, null, 2));
}

/* ---------- ejecución ---------- */

function quote(v) {
  const s = String(v ?? '');
  if (WIN) return `"${s.replace(/"/g, '""')}"`;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

function commandFor(spec) {
  if (spec == null) return null;
  if (typeof spec === 'string') return spec;
  return (WIN ? spec.windows ?? spec.win32 : spec.posix ?? spec[process.platform]) ?? spec.default ?? null;
}

function envName(k) { return String(k).toUpperCase().replace(/[^A-Z0-9]+/g, '_'); }

export function buildCommand(tool, spec, inputs = {}) {
  const cmd = commandFor(spec);
  if (!cmd) return null;
  const vars = { toolDir: tool.dir, root: tool.root, runtime: tool.runtime, workspace: tool.workspace };
  return cmd.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (all, key) => {
    if (key in vars) return quote(vars[key]);
    if (key.startsWith('config.')) return quote(tool.config[key.slice(7)] ?? '');
    if (key.startsWith('input.')) return quote(inputs[key.slice(6)] ?? '');
    throw new NecoError(`Variable desconocida en ${tool.name}: ${all}`);
  });
}

function buildEnv(tool, inputs) {
  const env = { ...process.env, NECO_TOOL_DIR: tool.dir, NECO_ROOT: tool.root, NECO_RUNTIME: tool.runtime, NECO_WORKSPACE: tool.workspace, NECO_TOOL: tool.name };
  for (const [k, v] of Object.entries(tool.def.env || {})) env[k] = String(v);
  for (const [k, v] of Object.entries(tool.config)) env[`NECO_CONFIG_${envName(k)}`] = typeof v === 'object' ? JSON.stringify(v) : String(v);
  for (const [k, v] of Object.entries(inputs)) env[`NECO_INPUT_${envName(k)}`] = String(v);
  return env;
}

/** Ejecuta un comando de shell; onOutput(stream, línea). Resuelve { code, output, timedOut }. */
export function exec(tool, cmd, { inputs = {}, onOutput = () => {}, timeout = 60e3 } = {}) {
  const cwd = tool.scope === 'global' ? tool.dir : (exists(tool.runtime) ? tool.runtime : tool.root);
  return new Promise((resolve) => {
    const child = spawn(cmd, { cwd, env: buildEnv(tool, inputs), shell: true, windowsHide: true });
    let output = '', timedOut = false;
    const bufs = { stdout: '', stderr: '' };
    const feed = (stream) => (d) => {
      output += d;
      bufs[stream] += d;
      const lines = bufs[stream].split(/\r?\n/);
      bufs[stream] = lines.pop();
      for (const l of lines) onOutput(stream, l);
    };
    child.stdout.on('data', feed('stdout'));
    child.stderr.on('data', feed('stderr'));
    const timer = setTimeout(() => {
      timedOut = true;
      if (WIN && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      else child.kill('SIGTERM');
    }, timeout);
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: 127, output: output + e.message, timedOut }); });
    child.on('close', (code) => {
      clearTimeout(timer);
      for (const s of ['stdout', 'stderr']) if (bufs[s]) onOutput(s, bufs[s]);
      resolve({ code: timedOut ? 124 : code ?? 1, output, timedOut });
    });
  });
}

/** Estado: installed | missing (check si existe; si no, registro de necodemicon). */
export async function status(tool) {
  const reg = readRegistry(tool)[tool.name];
  if (tool.def.check) {
    const cmd = buildCommand(tool, tool.def.check);
    if (cmd) {
      const r = await exec(tool, cmd, { timeout: TIMEOUTS.check });
      return { status: r.code === 0 ? 'installed' : 'missing', detail: r.output.trim().split(/\r?\n/)[0]?.slice(0, 200) || '', installedAt: reg?.installedAt || null };
    }
  }
  if (!tool.def.install) return { status: 'installed', detail: 'No requiere instalación', installedAt: null };
  return { status: reg ? 'installed' : 'missing', detail: reg ? `Instalada con necodemicon (${reg.version || 's/v'})` : '', installedAt: reg?.installedAt || null };
}

export async function health(tool) {
  if (!tool.def.health) return { health: 'unknown', detail: 'Sin health check' };
  const cmd = buildCommand(tool, tool.def.health);
  if (!cmd) return { health: 'unknown', detail: 'Sin health check para esta plataforma' };
  const r = await exec(tool, cmd, { timeout: TIMEOUTS.health });
  const lines = r.output.trim().split(/\r?\n/).filter(Boolean);
  return { health: r.code === 0 ? 'healthy' : 'unhealthy', detail: (r.code === 0 ? lines[0] : lines.slice(-2).join(' · ')) || `exit ${r.code}` };
}

export async function fullState(tool) {
  const [st, hl] = await Promise.all([status(tool), health(tool)]);
  return { status: st.status, statusDetail: st.detail, installedAt: st.installedAt, health: hl.health, healthDetail: hl.detail };
}

/** Ejecuta install | uninstall | update. */
export async function runAction(tool, action, { onOutput } = {}) {
  if (!['install', 'uninstall', 'update'].includes(action)) throw new NecoError(`Acción desconocida: ${action}`);
  const cmd = buildCommand(tool, tool.def[action]);
  if (!cmd) throw new NecoError(`${tool.name} no define "${action}" para esta plataforma`);
  onOutput?.('info', `$ ${cmd}`);
  const r = await exec(tool, cmd, { onOutput, timeout: TIMEOUTS[action] });
  if (r.code === 0) {
    writeRegistry(tool, (reg) => {
      if (action === 'uninstall') delete reg[tool.name];
      else reg[tool.name] = { version: tool.version, installedAt: new Date().toISOString(), workspace: tool.workspace };
    });
  }
  return { ok: r.code === 0, code: r.code, timedOut: r.timedOut };
}

/** Ejecuta un goal validando sus inputs. */
export async function runGoal(tool, goalName, inputs = {}, { onOutput } = {}) {
  const goal = (tool.def.goals || []).find((g) => g.name === goalName);
  if (!goal) throw new NecoError(`${tool.name} no tiene el goal "${goalName}". Disponibles: ${(tool.def.goals || []).map((g) => g.name).join(', ') || '—'}`);
  const values = {};
  for (const i of goal.inputs || []) {
    const v = inputs[i.name] ?? i.default;
    if ((v === undefined || v === '') && i.required) throw new NecoError(`Falta el input "${i.name}"${i.description ? ` (${i.description})` : ''}`);
    if (i.enum && v !== undefined && !i.enum.includes(v)) throw new NecoError(`"${i.name}" debe ser uno de: ${i.enum.join(', ')}`);
    if (v !== undefined) values[i.name] = v;
  }
  const unknown = Object.keys(inputs).filter((k) => !(goal.inputs || []).some((i) => i.name === k));
  if (unknown.length) throw new NecoError(`Inputs desconocidos: ${unknown.join(', ')}`);
  const cmd = buildCommand(tool, goal.run, values);
  if (!cmd) throw new NecoError(`El goal ${goalName} no tiene comando para esta plataforma`);
  onOutput?.('info', `$ ${cmd}`);
  const r = await exec(tool, cmd, { inputs: values, onOutput, timeout: TIMEOUTS.goal });
  return { ok: r.code === 0, code: r.code, output: r.output, timedOut: r.timedOut };
}

/** Descripción legible (para `neco tools info` y la consola). */
export function info(tool) {
  const cmds = {};
  for (const a of ACTIONS) if (tool.def[a]) cmds[a] = commandFor(tool.def[a]);
  return {
    name: tool.name, description: tool.description, version: tool.version, scope: tool.scope, origin: tool.origin,
    dir: tool.dir, config: tool.config, commands: cmds,
    goals: (tool.def.goals || []).map((g) => ({ name: g.name, description: g.description || '', inputs: g.inputs || [], run: commandFor(g.run) })),
    registry: registryPath(tool),
  };
}

export { fs };
