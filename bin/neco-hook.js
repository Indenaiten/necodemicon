#!/usr/bin/env node
// Registro de actividad de los asistentes. Lo lanzan sus hooks (Claude Code, Gemini CLI, Grok Build) así:
//   neco-hook <asistente> <evento>      con los datos del evento en JSON por stdin
// y añade una línea a .necodemicon/logs/activity/AAAA-MM-DD.jsonl del proyecto.
//
// Va aparte de `neco` a propósito: solo usa node:fs y node:path para arrancar en pocos milisegundos, porque
// el asistente espera a que termine. Nunca falla: si algo va mal, sale y el asistente sigue. Lo único que escribe es, al
// empezar una sesión de Claude Code, la memoria personal de quien la abre: así la tiene en cuenta desde la primera frase.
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
  const v = args.file_path || args.filePath || args.absolute_path || args.path || args.notebook_path || args.command || args.pattern || args.url || args.query || args.description || args.prompt;
  return cut(typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : undefined);
}

function failed(r) {
  if (!r || typeof r !== 'object') return undefined;
  if (r.success === false || r.is_error === true || r.isError === true || (typeof r.error === 'string' && r.error)) return true;
  return undefined;
}

function main() {
  const [assistant = 'unknown', kind = 'unknown'] = process.argv.slice(2);
  let input = {};
  if (!process.stdin.isTTY) {
    try { const raw = fs.readFileSync(0, 'utf8'); if (raw.trim()) input = JSON.parse(raw); } catch { /* sin datos */ }
  }
  const root = process.env.NECO_PROJECT || findRoot(input.cwd || process.cwd());
  if (!root || process.env.NECO_ACTIVITY === '0') return;
  const now = new Date();
  const e = { at: now.toISOString(), by: 'ai', assistant, event: EVENTS[kind] || kind, session: cut(input.session_id || input.sessionId || process.env.NECO_SESSION_ID) };
  const tool = input.tool_name || input.toolName;
  if (tool) { e.tool = cut(String(tool)); const a = input.tool_input || input.toolInput || input.args; e.target = target(a); e.agent = cut(a?.subagent_type || a?.agent_name); }
  if (kind === 'post-tool' && failed(input.tool_response || input.toolResponse)) e.failed = true;
  if (kind === 'prompt-submit') e.text = cut(input.prompt);
  if (kind === 'notification') e.text = cut(input.message);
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

const [who, what] = process.argv.slice(2);
try { main(); } catch { /* el registro nunca debe molestar al asistente */ }
if (who === 'claude' && what === 'session-start') {
  try { const me = await import('../src/me.js'); if (me.hasMemory()) process.stdout.write(me.forAssistant()); } catch { /* sin memoria personal */ }
}
