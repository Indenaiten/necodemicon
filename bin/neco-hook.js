#!/usr/bin/env node
// Registro de actividad de los asistentes. Lo lanzan sus hooks (Claude Code, Codex, Copilot, Gemini CLI, Grok Build) así:
//   neco-hook <asistente> <evento>      con los datos del evento en JSON por stdin
// y añade una línea a .necodemicon/logs/activity/AAAA-MM-DD.jsonl del proyecto.
//
// Va aparte de `neco` a propósito: solo usa node:fs y node:path para arrancar en pocos milisegundos, porque
// el asistente espera a que termine. Nunca falla: si algo va mal, sale y el asistente sigue. Lo único que escribe es, al
// empezar una sesión, la memoria personal de quien la abre: así la tiene en cuenta desde la primera frase.
import fs from 'node:fs';
import path from 'node:path';

const EVENTS = { 'session-start': 'session-start', 'prompt-submit': 'prompt', 'pre-tool': 'tool', 'post-tool': 'tool-end', notification: 'waiting', stop: 'turn-end', 'session-end': 'session-end' };
const MAX = 200;
const cut = (s) => (typeof s === 'string' && s ? (s.length > MAX ? `${s.slice(0, MAX)}…` : s) : undefined);

/** La carpeta del proyecto: la primera, subiendo, que tenga manifest/manifest.yaml (o .necodemicon/, en los anteriores). */
function findRoot(start) {
  let d = path.resolve(start);
  for (let i = 0; i < 40; i++) {
    if (['manifest', '.necodemicon'].some((c) => fs.existsSync(path.join(d, c, 'manifest.yaml')))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
  return null;
}

/** Sobre qué actúa la herramienta: un fichero, una orden, un patrón, una URL… Solo un resumen, nunca el contenido. */
function target(args) {
  if (!args || typeof args !== 'object') return undefined;
  // Los cambios de Codex llegan como un parche entero: lo que interesa es qué ficheros toca.
  const files = [...String(args.command || args.input || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map((m) => m[1].trim());
  if (files.length) return cut(files.join(', '));
  if (Array.isArray(args.command)) return cut(args.command.join(' '));
  const v = args.file_path || args.filePath || args.absolute_path || args.path || args.notebook_path || args.command || args.pattern || args.url || args.query || args.description || args.prompt;
  return cut(typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : undefined);
}

function failed(r) {
  if (!r || typeof r !== 'object') return undefined;
  if (r.success === false || r.is_error === true || r.isError === true || (typeof r.error === 'string' && r.error)) return true;
  return undefined;
}

const kind = process.argv[3] || 'unknown';
let assistant = process.argv[2] || 'unknown', input = {};
if (!process.stdin.isTTY) {
  try { const raw = fs.readFileSync(0, 'utf8'); if (raw.trim()) input = JSON.parse(raw); } catch { /* sin datos */ }
}
// Copilot también lanza los hooks de .claude/settings.json: sus datos llevan la hora, los de Claude Code no.
if (assistant === 'claude' && process.env.COPILOT_CLI === '1' && (process.env.COPILOT_HOOK_DIR || input?.timestamp)) assistant = 'copilot';

function main() {
  const root = process.env.NECO_PROJECT || findRoot(input.cwd || process.cwd());
  if (!root || process.env.NECO_ACTIVITY === '0') return;
  const now = new Date();
  const e = { at: now.toISOString(), by: 'ai', assistant, event: EVENTS[kind] || kind, session: cut(input.session_id || input.sessionId || process.env.NECO_SESSION_ID) };
  const tool = input.tool_name || input.toolName;
  if (tool) { e.tool = cut(String(tool)); let a = input.tool_input || input.toolInput || input.toolArgs || input.args; if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = { command: a }; } } e.target = target(a); e.agent = cut(a?.subagent_type || a?.agent_type || a?.agent_name); }
  if (kind === 'post-tool' && failed(input.tool_response || input.toolResponse)) e.failed = true;
  if (kind === 'prompt-submit') e.text = cut(input.prompt);
  // Codex no manda un aviso, sino la herramienta para la que pide permiso.
  if (kind === 'notification') e.text = cut(input.message || (tool ? `Permiso para ${tool}` : undefined));
  if (kind === 'session-start' && input.source) e.source = cut(String(input.source));
  if (kind === 'session-end' && input.reason) e.reason = cut(String(input.reason));
  if (process.env.NECO_ISSUE) e.issue = cut(process.env.NECO_ISSUE);
  // La terminal del dashboard en la que corre, para poder abrirla desde la Oficina.
  if (process.env.NECO_TERMINAL) e.terminal = cut(process.env.NECO_TERMINAL);
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  // La fecha local del fichero, para que «hoy» sea el día de quien mira el dashboard.
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const dir = path.join(root, '.necodemicon', 'logs', 'activity');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `${day}.jsonl`), `${JSON.stringify(e)}\n`);
}

try { main(); } catch { /* el registro nunca debe molestar al asistente */ }
// Cómo añade contexto cada uno al empezar: Claude Code y Codex, el texto tal cual; Copilot y Gemini CLI, en JSON.
const AS_CONTEXT = { claude: (t) => t, codex: (t) => t, copilot: (t) => JSON.stringify({ additionalContext: t }), gemini: (t) => JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: t } }) };
if (kind === 'session-start' && AS_CONTEXT[assistant]) {
  try { const me = await import('../src/me.js'); if (me.hasMemory()) process.stdout.write(AS_CONTEXT[assistant](me.forAssistant())); } catch { /* sin memoria personal */ }
}
