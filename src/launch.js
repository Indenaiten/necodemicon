// Invocar agentes y prompts del proyecto con el asistente elegido.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ASSISTANTS, launchSpec } from './assistants.js';
import { loadManifest, runtimeDir, defaultAssistant } from './manifest.js';
import { resolveResources } from './resources.js';
import { ensureRuntime } from './install.js';
import { NecoError } from './util.js';

/**
 * Kimi Code, Mistral Vibe, Muse Code y OpenHarness no aceptan un primer mensaje al abrir la sesión interactiva:
 * Necodemicon lo escribe en su terminal cuando el asistente está listo (`typed` en la invocación).
 */
export const TYPED = ['kimi', 'vibe', 'muse', 'openharness'];
const agentText = (agent, task) => (task ? `Usa el agente «${agent}» para esta tarea: ${task}` : `Usa el agente «${agent}».`);

/**
 * Argumentos para empezar con un agente. Codex y OpenCode 2 no eligen agente al abrir la sesión interactiva
 * (en OpenCode solo `run`, que no es interactivo): se pide en el texto y el asistente delega en el subagente.
 */
export function agentArgs(assistant, agent, task) {
  if (assistant === 'claude' || assistant === 'kiro') return ['--agent', agent, ...(task ? [task] : [])];
  if (assistant === 'copilot') return ['--agent', agent, ...(task ? ['-i', task] : [])];
  if (assistant === 'kilo') return ['--agent', agent, ...(task ? ['--prompt', task] : [])];
  if (assistant === 'kimi') return ['--agent', agent];
  return textArgs(assistant, agentText(agent, task));
}
/** Lo que hay que escribir en la terminal al empezar con un agente (solo los de TYPED). */
export function agentTyped(assistant, agent, task) {
  if (!TYPED.includes(assistant)) return null;
  return assistant === 'kimi' ? task || null : agentText(agent, task);
}

/** Argumentos para empezar una sesión interactiva con un primer mensaje. */
export function textArgs(assistant, text) {
  if (!text) return [];
  switch (assistant) {
    case 'claude': case 'codex': case 'grok': case 'kiro': return [text];
    case 'opencode': case 'kilo': return ['--prompt', text];
    case 'gemini': case 'qwen': case 'copilot': return ['-i', text];
    case 'kimi': case 'vibe': case 'muse': case 'openharness': return [];
    default: throw new NecoError(`Asistente desconocido: ${assistant}`);
  }
}
/** El primer mensaje que se escribe en la terminal, para los que no lo aceptan al arrancar. */
export const typedText = (assistant, text) => (TYPED.includes(assistant) && text ? text : null);

/** Fichero que se genera para cada prompt en los asistentes donde no se invoca como comando al arrancar. */
const PROMPT_FILE = {
  codex: (n) => `.agents/skills/prompt-${n}/SKILL.md`, kimi: (n) => `.agents/skills/prompt-${n}/SKILL.md`, vibe: (n) => `.agents/skills/prompt-${n}/SKILL.md`,
  muse: (n) => `.agents/skills/prompt-${n}/SKILL.md`, openharness: (n) => `.agents/skills/prompt-${n}/SKILL.md`, grok: (n) => `.grok/skills/prompt-${n}/SKILL.md`,
  copilot: (n) => `.github/prompts/${n}.prompt.md`, opencode: (n) => `.opencode/commands/${n}.md`, kilo: (n) => `.kilo/commands/${n}.md`, kiro: (n) => `.kiro/prompts/${n}.md`,
};
const promptRead = (assistant, name, args) => `Sigue las instrucciones de ${PROMPT_FILE[assistant](name)}${args ? ` con estos datos: ${args}` : '.'}`;
/** Lo que hay que escribir en la terminal al empezar con un prompt (solo los de TYPED). */
export const promptTyped = (assistant, name, args) => (TYPED.includes(assistant) ? promptRead(assistant, name, args) : null);

/**
 * Argumentos para empezar con un prompt del proyecto. Donde el prompt es un comando del asistente
 * se invoca como /nombre; en el resto se le indica el fichero generado, que es corto.
 */
export function promptArgs(assistant, name, args) {
  const slash = `/${name}${args ? ` ${args}` : ''}`;
  const read = () => promptRead(assistant, name, args);
  switch (assistant) {
    case 'claude': return [slash];
    case 'gemini': case 'qwen': return ['-i', slash];
    case 'opencode': case 'kilo': return ['--prompt', read()];
    case 'codex': case 'grok': case 'kiro': return [read()];
    case 'copilot': return ['-i', read()];
    case 'kimi': case 'vibe': case 'muse': case 'openharness': return [];
    default: throw new NecoError(`Asistente desconocido: ${assistant}`);
  }
}

/** Asistente elegido y carpeta desde la que arranca, con su configuración generada (salvo en `dryRun`). */
export function prepare(root, ws, assistant, { dryRun = false } = {}) {
  const m = loadManifest(root, ws);
  const id = assistant || defaultAssistant(m);
  if (!id) throw new NecoError('No hay ningún asistente activo. Actívalo con `neco assistants add claude`.');
  if (!m.assistants.includes(id)) throw new NecoError(`${ASSISTANTS[id]?.name || id} no está activo en este workspace (activos: ${m.assistants.join(', ')}).`);
  return { m, id, cwd: dryRun ? runtimeDir(root, m) : ensureRuntime(root, ws) };
}

/** Prepara la invocación de un agente: { assistant, cwd, command, args }. */
export function agentInvocation(root, ws, name, task, { assistant } = {}) {
  const { m, id, cwd } = prepare(root, ws, assistant);
  if (!resolveResources(root, m).resources.agents.some((a) => a.name === name && !a.missing)) throw new NecoError(`No existe el agente ${name}. Míralos con \`neco agent list\`.`);
  const spec = launchSpec(id, cwd);
  return { assistant: id, cwd, command: spec.command, args: [...spec.args, ...agentArgs(id, name, task)], typed: agentTyped(id, name, task) };
}

/** Prepara la invocación de un prompt (también los de memoria, como wiki-ingest). */
export function promptInvocation(root, ws, name, args, { assistant } = {}) {
  const { id, cwd } = prepare(root, ws, assistant);
  const known = listPrompts(root, ws).some((p) => p.name === name);
  if (!known) throw new NecoError(`No existe el prompt ${name}. Míralos con \`neco prompt list\`.`);
  const spec = launchSpec(id, cwd);
  return { assistant: id, cwd, command: spec.command, args: [...spec.args, ...promptArgs(id, name, args)], typed: promptTyped(id, name, args) };
}

/** Prompts del workspace, incluidos los que añade cada memoria. */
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
  if (inv.typed) console.log(`\n${ASSISTANTS[inv.assistant]?.name || inv.assistant} no acepta un primer mensaje al abrirse. Cuando arranque, escríbele:\n\n  ${inv.typed}\n`);
  const r = spawnSync(inv.command, win ? inv.args.map(cmdQuote) : inv.args, { cwd: inv.cwd, stdio: 'inherit', shell: win, env: { ...process.env, ...env } });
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
