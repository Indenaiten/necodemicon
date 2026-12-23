// Invocar agentes y prompts del proyecto con el asistente elegido.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ASSISTANTS, launchSpec } from './assistants.js';
import { loadManifest, runtimeDir, defaultAssistant } from './manifest.js';
import { resolveResources } from './resources.js';
import { ensureRuntime } from './install.js';
import { NecoError, necoEnv } from './util.js';

const agentText = (agent, task) => (task ? `Usa el agente «${agent}» para esta tarea: ${task}` : `Usa el agente «${agent}».`);

/**
 * Argumentos para empezar con un agente. Codex y OpenCode 2 no eligen agente al abrir la sesión interactiva
 * (en OpenCode solo `run`, que no es interactivo): se pide en el texto y el asistente delega en el subagente.
 */
export function agentArgs(assistant, agent, task) {
  if (assistant === 'claude') return ['--agent', agent, ...(task ? [task] : [])];
  if (assistant === 'copilot') return ['--agent', agent, ...(task ? ['-i', task] : [])];
  return textArgs(assistant, agentText(agent, task));
}
/** Argumentos para empezar una sesión interactiva con un primer mensaje. */
export function textArgs(assistant, text) {
  if (!text) return [];
  switch (assistant) {
    case 'claude': case 'codex': case 'grok': return [text];
    case 'opencode': return ['--prompt', text];
    case 'gemini': case 'copilot': return ['-i', text];
    default: throw new NecoError(`Asistente desconocido: ${assistant}`);
  }
}
/** Fichero que se genera para cada prompt en los asistentes donde no se invoca como comando al arrancar. */
const PROMPT_FILE = {
  codex: (n) => `.agents/skills/prompt-${n}/SKILL.md`, grok: (n) => `.grok/skills/prompt-${n}/SKILL.md`,
  copilot: (n) => `.github/prompts/${n}.prompt.md`, opencode: (n) => `.opencode/commands/${n}.md`,
};
const promptRead = (assistant, name, args) => `Sigue las instrucciones de ${PROMPT_FILE[assistant](name)}${args ? ` con estos datos: ${args}` : '.'}`;
/**
 * Argumentos para empezar con un prompt del proyecto. Donde el prompt es un comando del asistente
 * se invoca como /nombre; en el resto se le indica el fichero generado, que es corto.
 */
export function promptArgs(assistant, name, args) {
  const slash = `/${name}${args ? ` ${args}` : ''}`;
  const read = () => promptRead(assistant, name, args);
  switch (assistant) {
    case 'claude': return [slash];
    case 'gemini': return ['-i', slash];
    case 'opencode': return ['--prompt', read()];
    case 'codex': case 'grok': return [read()];
    case 'copilot': return ['-i', read()];
    default: throw new NecoError(`Asistente desconocido: ${assistant}`);
  }
}

/** Asistente elegido y carpeta desde la que arranca, con su configuración generada (salvo en `dryRun`). */
export function prepare(root, ws, assistant, { dryRun = false } = {}) {
  const m = loadManifest(root, ws);
  const id = assistant || defaultAssistant(m);
  if (!id) throw new NecoError('No hay ningún asistente activo. Actívalo con `neco assistants add claude`.');
  if (!m.assistants.includes(id)) throw new NecoError(`${ASSISTANTS[id]?.name || id} no está activo en el proyecto (activos: ${m.assistants.join(', ')}).`);
  return { m, id, cwd: dryRun ? runtimeDir(root, m) : ensureRuntime(root, ws) };
}

/** Prepara la invocación de un agente: { assistant, cwd, command, args }. */
export function agentInvocation(root, ws, name, task, { assistant } = {}) {
  const { m, id, cwd } = prepare(root, ws, assistant);
  if (!resolveResources(root, m).resources.agents.some((a) => a.name === name && !a.missing)) throw new NecoError(`No existe el agente ${name}. Míralos con \`neco agent list\`.`);
  const spec = launchSpec(id, cwd);
  return { assistant: id, cwd, command: spec.command, args: [...spec.args, ...agentArgs(id, name, task)] };
}

/** Prepara la invocación de un prompt (también los de memoria, como wiki-ingest). */
export function promptInvocation(root, ws, name, args, { assistant } = {}) {
  const { id, cwd } = prepare(root, ws, assistant);
  const known = listPrompts(root, ws).some((p) => p.name === name);
  if (!known) throw new NecoError(`No existe el prompt ${name}. Míralos con \`neco prompt list\`.`);
  const spec = launchSpec(id, cwd);
  return { assistant: id, cwd, command: spec.command, args: [...spec.args, ...promptArgs(id, name, args)] };
}

/** Prompts del proyecto, incluidos los que añade cada memoria. */
export function listPrompts(root, ws) {
  const m = loadManifest(root, ws);
  const { resources, memory } = resolveResources(root, m);
  const own = resources.prompts.filter((p) => !p.missing).map((p) => ({ name: p.name, description: p.description, hint: p.data?.['argument-hint'] || '' }));
  const mem = memory.flatMap((cfg) => MEMORY_PROMPTS[cfg.system]?.map((op) => ({ name: `${cfg.name}-${op}`, description: `Memoria ${cfg.name}: ${op}`, hint: '' })) || []);
  return [...own, ...mem];
}
const MEMORY_PROMPTS = { karpathy: ['ingest', 'query', 'lint', 'save'], notes: ['remember'], facts: ['remember'], journal: ['handoff'], lessons: ['learn'], graph: ['remember'], hindsight: ['remember'], engram: ['remember'], beads: ['remember'], decisions: ['decide'] };

// En Windows los CLI son .cmd y necesitan la shell: se entrecomilla y se rechaza lo que cmd interpretaría.
function cmdQuote(arg) {
  if (/["%!^\r\n]/.test(arg)) throw new NecoError('En Windows el texto no puede llevar comillas dobles, %, !, ^ ni saltos de línea. Usa el dashboard o la terminal integrada.');
  return /[\s&|<>()]/.test(arg) ? `"${arg}"` : arg;
}

/** Ejecuta la invocación en esta terminal. */
export function runInvocation(inv, env = {}) {
  const win = process.platform === 'win32';
  const r = spawnSync(inv.command, win ? inv.args.map(cmdQuote) : inv.args, { cwd: inv.cwd, stdio: 'inherit', shell: win, env: necoEnv(env) });
  return r.status ?? 1;
}

/**
 * Un argumento para un programa, escrito en PowerShell 5. No escapa las comillas dobles al pasárselo (se perderían):
 * hay que dárselas ya escapadas, igual que las barras que tengan delante.
 */
export function psArg(a) {
  const s = String(a).replace(/[\r\n]+/g, ' ').replace(/(\\*)"/g, '$1$1\\"');
  return `'${(/\s/.test(s) ? s.replace(/(\\+)$/, '$1$1') : s).replace(/'/g, "''")}'`;
}

/** La invocación como línea de shell (PowerShell en Windows, sh en el resto), para la terminal integrada. */
export function shellLine(inv, platform = process.platform) {
  const q = platform === 'win32'
    ? (a) => (/^[\w./:=-]+$/.test(a) ? a : psArg(a))
    : (a) => (/^[\w./:=-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`);
  // En PowerShell "&" permite que el comando vaya seguido de argumentos entrecomillados.
  return `${platform === 'win32' ? '& ' : ''}${[inv.command, ...inv.args].map(q).join(' ')}`;
}
