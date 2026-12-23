// Ejecutar un asistente sin interfaz (para `neco review` y `neco eval`) y capturar su respuesta.
// La tarea se escribe en un fichero del runtime y al asistente solo se le pide que lo lea: así no hay
// problemas de comillas ni de longitud en la línea de comandos (sobre todo en Windows).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { launchSpec } from './assistants.js';
import { NecoError, necoEnv } from './util.js';

/** Argumentos no interactivos de cada asistente. `auto` permite editar ficheros y ejecutar comandos sin preguntar. */
export function headlessArgs(assistant, text, { agent, auto = false } = {}) {
  const ask = agent && !['claude', 'copilot'].includes(assistant) ? `Usa el agente «${agent}». ${text}` : text;
  const withAgent = agent ? ['--agent', agent] : [];
  switch (assistant) {
    case 'claude': return ['-p', ask, '--output-format', 'json', ...(agent ? ['--agent', agent] : []), ...(auto ? ['--permission-mode', 'acceptEdits'] : [])];
    case 'opencode': return ['run', ask];
    case 'codex': return ['exec', ...(auto ? ['--sandbox', 'workspace-write'] : []), ask];
    case 'gemini': return ['-p', ask, ...(auto ? ['--approval-mode', 'auto_edit'] : [])];
    case 'copilot': return ['-p', ask, ...withAgent, ...(auto ? ['--allow-all-tools'] : [])];
    case 'grok': return ['-p', ask, ...(auto ? ['--always-approve'] : [])];
    default: throw new NecoError(`Asistente desconocido: ${assistant}`);
  }
}

/** Saca el texto y el uso de la salida JSON de `claude -p --output-format json`. */
export function parseClaudeJson(stdout) {
  try {
    const j = JSON.parse(stdout.trim().split('\n').filter(Boolean).pop());
    const u = j.usage || {};
    return {
      text: j.result ?? '',
      usage: {
        input: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0),
        output: u.output_tokens || 0,
        cost: typeof j.total_cost_usd === 'number' ? j.total_cost_usd : null,
      },
      sessionRef: j.session_id || null,
    };
  } catch { return null; }
}

/**
 * Ejecuta `task` con el asistente en `cwd`. Devuelve { code, text, stdout, stderr, usage, sessionRef, ms }.
 * onOutput(stream, línea) recibe la salida en vivo.
 */
export function runHeadless({ assistant, cwd, task, agent, auto = false, timeout = 30 * 60000, onOutput = () => {}, env = {} }) {
  const file = `.neco-task-${crypto.randomBytes(3).toString('hex')}.md`;
  fs.writeFileSync(path.join(cwd, file), task);
  const text = `Lee ${file} y haz exactamente lo que pide. Responde solo con el resultado.`;
  const spec = launchSpec(assistant, cwd);
  const args = [...spec.args, ...headlessArgs(assistant, text, { agent, auto })];
  const win = process.platform === 'win32';
  const started = Date.now();
  return new Promise((resolve) => {
    // En Windows hace falta shell para los .cmd de npm; los argumentos no llevan comillas dobles ni saltos de línea.
    const child = spawn(spec.command, win ? args.map((a) => (/[\s&|<>()^]/.test(a) ? `"${a}"` : a)) : args, {
      cwd, shell: win, windowsHide: true, env: { ...necoEnv(), NECO_HEADLESS: '1', ...env },
    });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill(), timeout);
    const pipe = (name) => (d) => {
      const s = String(d);
      if (name === 'stdout') stdout += s; else stderr += s;
      if (!(assistant === 'claude' && name === 'stdout')) s.split(/\r?\n/).filter(Boolean).forEach((l) => onOutput(name, l));
    };
    child.stdout.on('data', pipe('stdout'));
    child.stderr.on('data', pipe('stderr'));
    child.on('error', (e) => { stderr += e.message; });
    child.on('close', (code) => {
      clearTimeout(timer);
      try { fs.rmSync(path.join(cwd, file), { force: true }); } catch { /* ignore */ }
      const parsed = assistant === 'claude' ? parseClaudeJson(stdout) : null;
      if (parsed) parsed.text.split(/\r?\n/).forEach((l) => onOutput('stdout', l));
      resolve({ code, text: parsed ? parsed.text : stdout.trim(), stdout, stderr, usage: parsed?.usage || null, sessionRef: parsed?.sessionRef || null, ms: Date.now() - started });
    });
  });
}
