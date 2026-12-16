// Invocar un agente del proyecto con el asistente elegido.
import { spawnSync } from 'node:child_process';
import { ASSISTANTS } from './assistants.js';
import { loadManifest, runtimeDir } from './manifest.js';
import { resolveResources } from './resources.js';
import { NecoError, exists } from './util.js';
import path from 'node:path';

/** Argumentos de cada CLI. Codex y Gemini no eligen agente por opción: se pide en el texto. */
export function agentArgs(assistant, agent, prompt) {
  const ask = prompt ? `Usa el agente "${agent}" para esta tarea: ${prompt}` : `Usa el agente "${agent}".`;
  if (assistant === 'claude') return ['--agent', agent, ...(prompt ? [prompt] : [])];
  if (assistant === 'opencode') return ['--agent', agent, ...(prompt ? ['--prompt', prompt] : [])];
  if (assistant === 'codex') return [ask];
  if (assistant === 'gemini') return ['-i', ask];
  throw new NecoError(`Asistente desconocido: ${assistant}`);
}

// En Windows los CLI son .cmd y necesitan la shell: se entrecomilla y se rechaza lo que cmd interpretaría.
function quote(arg) {
  if (/["%!\r\n]/.test(arg)) throw new NecoError('El texto no puede contener comillas dobles, %, ! ni saltos de línea en Windows.');
  return `"${arg}"`;
}

export function runAgent(root, ws, name, prompt, { assistant, dryRun } = {}) {
  const m = loadManifest(root, ws);
  const id = assistant || m.assistants[0];
  if (!m.assistants.includes(id)) throw new NecoError(`El asistente ${id} no está activo en este workspace.`);
  if (!resolveResources(root, m).resources.agents.some((a) => a.name === name && !a.missing)) throw new NecoError(`No existe el agente ${name}. Míralos con \`neco agent list\`.`);
  const cwd = runtimeDir(root, m);
  const command = ASSISTANTS[id].command;
  const args = agentArgs(id, name, prompt);
  if (dryRun) return { cwd, command, args };
  if (!exists(path.join(cwd, 'AGENTS.md'))) throw new NecoError('El runtime no está instalado. Ejecuta `neco install` primero.');
  const win = process.platform === 'win32';
  const r = spawnSync(command, win ? args.map(quote) : args, { cwd, stdio: 'inherit', shell: win });
  return { cwd, command, args, code: r.status ?? 1 };
}
