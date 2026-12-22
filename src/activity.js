// Actividad de los asistentes: lo que apuntan sus hooks (bin/neco-hook.js y el plugin de OpenCode) en
// .necodemicon/logs/activity/AAAA-MM-DD.jsonl. De aquí salen el registro, la oficina en vivo y el resumen.
import fs from 'node:fs';
import path from 'node:path';
import { DIR } from './manifest.js';

export const activityDir = (root) => path.join(root, DIR, 'logs', 'activity');
const pad = (n) => String(n).padStart(2, '0');
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fileOf = (root, day) => path.join(activityDir(root), `${day}.jsonl`);

/**
 * Lectura incremental: de cada fichero solo se leen los bytes nuevos desde la última vez. La oficina pregunta
 * cada pocos segundos y así no relee el día entero. Se guardan los dos últimos ficheros leídos por proyecto.
 */
const cache = new Map();
function readDay(root, day) {
  const file = fileOf(root, day);
  let size;
  try { size = fs.statSync(file).size; } catch { return []; }
  const key = file;
  let c = cache.get(key);
  if (!c || size < c.size) c = { size: 0, rest: '', events: [] };
  if (size > c.size) {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(size - c.size);
      fs.readSync(fd, buf, 0, buf.length, c.size);
      const text = c.rest + buf.toString('utf8');
      const lines = text.split('\n');
      c.rest = lines.pop();
      for (const l of lines) { if (!l.trim()) continue; try { c.events.push(JSON.parse(l)); } catch { /* línea rota */ } }
    } finally { fs.closeSync(fd); }
    c.size = size;
  }
  cache.delete(key);
  cache.set(key, c);
  while (cache.size > 6) cache.delete(cache.keys().next().value);
  return c.events;
}

/** Los días con registro, del más reciente al más antiguo. */
export function activityDays(root) {
  try { return fs.readdirSync(activityDir(root)).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)).map((f) => f.slice(0, 10)).sort().reverse(); } catch { return []; }
}

/** Eventos de los últimos `days` días (por defecto 7), del más reciente al más antiguo. */
export function readActivity(root, { days = 7, assistant, event, q, limit = 300, offset = 0 } = {}) {
  const from = dayOf(new Date(Date.now() - (Math.max(1, days) - 1) * 864e5));
  const needle = q ? String(q).toLowerCase() : '';
  const out = [];
  let total = 0;
  for (const day of activityDays(root)) {
    if (day < from) break;
    const evs = readDay(root, day);
    for (let i = evs.length - 1; i >= 0; i--) {
      const e = evs[i];
      if (assistant && e.assistant !== assistant) continue;
      if (event && e.event !== event) continue;
      if (needle && ![e.tool, e.target, e.text, e.assistant, e.issue].some((v) => v && String(v).toLowerCase().includes(needle))) continue;
      if (total >= offset && out.length < limit) out.push(e);
      total++;
    }
  }
  return { total, items: out };
}

/** Qué hace la IA según la herramienta: escribir, leer, ejecutar, buscar en la web, delegar… */
export function toolKind(tool = '') {
  const t = String(tool).toLowerCase();
  if (/^mcp__|^mcp_/.test(t)) return 'mcp';
  if (/edit|write|replace|patch|notebook|apply|create_file|str_replace/.test(t)) return 'write';
  if (/bash|shell|exec|run_|command|terminal|powershell/.test(t)) return 'run';
  if (/web|fetch|browse|url|http/.test(t)) return 'web';
  if (/task|agent|delegate|subagent/.test(t)) return 'delegate';
  if (/read|grep|glob|search|list|ls|find|view|cat/.test(t)) return 'read';
  if (/todo|plan/.test(t)) return 'plan';
  return 'work';
}

const IDLE_GONE = 30 * 60e3; // tras 30 min sin nada, se da la sesión por cerrada
const AWAY = 2 * 60e3; // tras terminar un turno, «en pausa»

/**
 * Las sesiones vivas, para la oficina: una por asistente y sesión, con su estado según el último evento.
 *   working  pensando (después de un prompt) o con una herramienta (kind: write, read, run, web, mcp…)
 *   waiting  esperando tu aprobación o tu respuesta
 *   idle     terminó su turno y espera otro prompt
 */
export function liveSessions(root, { now = Date.now() } = {}) {
  const today = dayOf(new Date(now));
  const yesterday = dayOf(new Date(now - 864e5));
  const evs = [...readDay(root, yesterday), ...readDay(root, today)];
  // Se agrupan los eventos de ayer y hoy por sesión; luego solo quedan las que han hecho algo hace poco.
  const by = new Map();
  for (const e of evs) {
    const key = `${e.assistant}|${e.session || ''}`;
    let s = by.get(key);
    if (!s) { s = { key, assistant: e.assistant, session: e.session || null, started: e.at, tools: 0, prompts: 0, helpers: [] }; by.set(key, s); }
    s.last = e;
    if (e.event === 'tool') s.tools++;
    if (e.event === 'prompt') { s.prompts++; s.prompt = e.text; }
    if (e.issue) s.issue = e.issue;
    if (e.terminal) s.terminal = e.terminal;
    // Los subagentes que tiene trabajando: los que ha lanzado y todavía no han vuelto.
    if (e.agent && e.event === 'tool') s.helpers.push(e.agent);
    if (e.agent && e.event === 'tool-end') { const i = s.helpers.indexOf(e.agent); if (i >= 0) s.helpers.splice(i, 1); }
    if (e.event === 'turn-end' || e.event === 'session-start') s.helpers = [];
    if (e.event === 'session-start') { s.started = e.at; s.tools = 0; s.prompts = 0; }
  }
  const out = [];
  for (const s of by.values()) {
    const e = s.last;
    const age = now - Date.parse(e.at);
    if (e.event === 'session-end' || age > IDLE_GONE) continue;
    let state = 'working';
    let kind = 'think';
    if (e.event === 'waiting') state = 'waiting';
    else if (e.event === 'turn-end' || e.event === 'session-start') state = 'idle';
    else if (e.event === 'tool' || e.event === 'tool-end') kind = toolKind(e.tool);
    // Si lleva mucho rato sin hacer nada con una herramienta, probablemente ya terminó (sin hook de fin de turno).
    if (state === 'working' && age > AWAY * 5) state = 'idle';
    out.push({ key: s.key, assistant: s.assistant, session: s.session, issue: s.issue || null, state, kind: state === 'working' ? kind : null, tool: e.tool || null, target: e.target || null, text: e.event === 'waiting' ? e.text || null : null, prompt: s.prompt || null, since: e.at, started: s.started, tools: s.tools, prompts: s.prompts, terminal: s.terminal || null, helpers: s.helpers.slice(-3) });
  }
  return out.sort((a, b) => a.started.localeCompare(b.started));
}

/** Todo lo apuntado de una sesión, de más antiguo a más reciente. */
export function sessionEvents(root, assistant, session, { days = 30 } = {}) {
  const from = dayOf(new Date(Date.now() - days * 864e5)), out = [];
  for (const day of activityDays(root).filter((d) => d >= from).reverse()) for (const e of readDay(root, day)) if (e.assistant === assistant && (e.session || '') === session) out.push(e);
  return out;
}

/** Las sesiones de los últimos `days` días, de la más reciente a la más antigua: qué se pidió, cuánto duró y qué tocó. */
export function pastSessions(root, { days = 14 } = {}) {
  const from = dayOf(new Date(Date.now() - (days - 1) * 864e5)), by = new Map();
  for (const day of activityDays(root).filter((d) => d >= from).reverse()) for (const e of readDay(root, day)) {
    if (!e.session) continue;
    const key = `${e.assistant}|${e.session}`;
    let s = by.get(key);
    if (!s) { s = { key, assistant: e.assistant, session: e.session, started: e.at, tools: 0, prompts: 0, files: new Set(), failed: 0 }; by.set(key, s); }
    s.last = e.at; s.ended = e.event === 'session-end';
    if (e.event === 'tool') { s.tools++; if (toolKind(e.tool) === 'write' && e.target) s.files.add(e.target); }
    if (e.failed) s.failed++;
    if (e.event === 'prompt') { s.prompts++; s.prompt ||= e.text; }
    if (e.issue) s.issue = e.issue;
  }
  return [...by.values()].filter((s) => s.tools || s.prompts).map((s) => ({ ...s, files: s.files.size })).sort((a, b) => b.last.localeCompare(a.last));
}

/** Resumen por día y por asistente de los últimos `days` días. */
export function activitySummary(root, { days = 30 } = {}) {
  const from = dayOf(new Date(Date.now() - (days - 1) * 864e5));
  const byDay = {};
  const byAssistant = {};
  const byKind = {};
  for (const day of activityDays(root)) {
    if (day < from) break;
    for (const e of readDay(root, day)) {
      const d = (byDay[day] ||= { tools: 0, prompts: 0, sessions: 0 });
      const a = (byAssistant[e.assistant] ||= { tools: 0, prompts: 0, sessions: 0 });
      if (e.event === 'tool') { d.tools++; a.tools++; const k = toolKind(e.tool); byKind[k] = (byKind[k] || 0) + 1; }
      if (e.event === 'prompt') { d.prompts++; a.prompts++; }
      if (e.event === 'session-start') { d.sessions++; a.sessions++; }
    }
  }
  return { byDay, byAssistant, byKind };
}

/** Borra los días anteriores a `keepDays` (por defecto 60). Devuelve cuántos ficheros borró. */
export function pruneActivity(root, { keepDays = 60 } = {}) {
  const limit = dayOf(new Date(Date.now() - keepDays * 864e5));
  let n = 0;
  for (const day of activityDays(root)) {
    if (day >= limit) continue;
    try { fs.rmSync(fileOf(root, day)); n++; } catch { /* en uso */ }
  }
  return n;
}

/**
 * Para el plugin de OpenCode, que corre dentro del asistente: escribe la línea sin lanzar ningún proceso.
 * Se genera como texto dentro del plugin (ver assistants.js), así que no puede importar nada de Necodemicon.
 */
export const INLINE_WRITER = `
// El proyecto se busca desde el propio fichero del plugin (está dentro de él, en workspace/<ws>/.opencode/plugins):
// OpenCode 2 carga los plugins en un servicio de fondo cuyo directorio de trabajo no es el del proyecto.
const NECO = (() => {
  const up = (d) => {
    for (let i = 0; d && i < 40; i++) {
      if (['manifest', '.necodemicon'].some((c) => fs.existsSync(path.join(d, c, 'manifest.yaml')))) return d;
      const p = path.dirname(d); if (p === d) return null; d = p;
    }
    return null;
  };
  let here = null;
  try { here = path.dirname(fileURLToPath(import.meta.url)); } catch { /* sin import.meta */ }
  return up(here) || up(process.cwd());
})();
const pad = (n) => String(n).padStart(2, '0');
const cut = (s) => (typeof s === 'string' && s ? (s.length > 200 ? s.slice(0, 200) + '…' : s) : undefined);
const activity = (event, extra = {}) => {
  if (!NECO || process.env.NECO_ACTIVITY === '0') return;
  try {
    const now = new Date();
    const e = { at: now.toISOString(), by: 'ai', assistant: 'opencode', event, ...extra };
    if (process.env.NECO_ISSUE) e.issue = process.env.NECO_ISSUE;
    for (const k of Object.keys(e)) if (e[k] === undefined || e[k] === null) delete e[k];
    const dir = path.join(NECO, '.necodemicon', 'logs', 'activity');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + '.jsonl'), JSON.stringify(e) + '\\n');
  } catch { /* nunca molesta al asistente */ }
};
const argAgent = (a) => cut(a?.subagent_type || a?.agent);
const argTarget = (a) => { if (!a || typeof a !== 'object') return undefined; const v = a.filePath || a.file_path || a.path || a.command || a.pattern || a.url || a.query || a.description; return cut(typeof v === 'string' ? v.replace(/\\s+/g, ' ').trim() : undefined); };
`;
