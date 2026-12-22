// Uso (tokens) y coste de las sesiones de IA, leídos de lo que cada asistente guarda en local:
//   Claude Code  ~/.claude/projects/*/<session-id>.jsonl   (message.usage; el coste se estima con pricing.yaml)
//   OpenCode     `opencode export <ses_id>`                 (tokens y coste)
//   Codex        ~/.codex/sessions/**/rollout-*.jsonl        (eventos token_count; coste estimado)
//   Gemini CLI y Copilot no dejan datos fiables: solo se registran los minutos.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readYaml } from './util.js';

const PRICING_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'marketplace', 'catalog', 'pricing.yaml');
const home = () => process.env.NECO_USAGE_HOME || os.homedir();

export function pricing(overrides = {}) {
  return { ...(readYaml(PRICING_FILE, {}) || {}), ...(overrides || {}) };
}

/** Precio del modelo: la clave más larga contenida en su id. */
export function priceFor(model, table) {
  const id = String(model || '').toLowerCase();
  const key = Object.keys(table).filter((k) => id.includes(k.toLowerCase())).sort((a, b) => b.length - a.length)[0];
  return key ? table[key] : null;
}

/** Coste en USD de { input, output, cacheRead, cacheWrite } con un precio por millón de tokens. */
export function estimateCost(t, price) {
  if (!price) return null;
  const c = ((t.input || 0) * (price.input || 0) + (t.output || 0) * (price.output || 0)
    + (t.cacheRead || 0) * (price.cache_read ?? price.input ?? 0) + (t.cacheWrite || 0) * (price.cache_write ?? price.input ?? 0)) / 1e6;
  return Math.round(c * 10000) / 10000;
}

const empty = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: null, models: [], estimated: false });

function readLines(file) {
  try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; }
}

/** Claude Code: suma el uso de cada mensaje (los mensajes se repiten por streaming: cuenta cada id una vez). */
export function claudeUsage(sessionId, table, base = path.join(home(), '.claude', 'projects')) {
  let file = null;
  try {
    for (const d of fs.readdirSync(base)) {
      const f = path.join(base, d, `${sessionId}.jsonl`);
      if (fs.existsSync(f)) { file = f; break; }
    }
  } catch { return null; }
  if (!file) return null;
  const u = empty();
  const seen = new Set();
  let cost = 0, priced = true;
  for (const l of readLines(file)) {
    const msg = l.message;
    if (l.type !== 'assistant' || !msg?.usage) continue;
    const id = msg.id || l.uuid;
    if (seen.has(id)) continue;
    seen.add(id);
    const t = { input: msg.usage.input_tokens || 0, output: msg.usage.output_tokens || 0, cacheRead: msg.usage.cache_read_input_tokens || 0, cacheWrite: msg.usage.cache_creation_input_tokens || 0 };
    for (const k of ['input', 'output', 'cacheRead', 'cacheWrite']) u[k] += t[k];
    if (msg.model && !u.models.includes(msg.model)) u.models.push(msg.model);
    if (typeof l.costUSD === 'number') cost += l.costUSD;
    else { const c = estimateCost(t, priceFor(msg.model, table)); if (c === null) priced = false; else { cost += c; u.estimated = true; } }
  }
  u.cost = priced ? Math.round(cost * 10000) / 10000 : null;
  return u;
}

/** OpenCode: `opencode session export <id>` (`opencode export` en la versión 1) da los mensajes con sus tokens y su coste. */
export function opencodeUsage(sessionId, cwd, run = (args) => spawnSync('opencode', args, { cwd, encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32', timeout: 30000 })) {
  let data = null;
  for (const args of [['session', 'export', sessionId], ['export', sessionId]]) {
    const r = run(args);
    if (r.status !== 0 || !r.stdout) continue;
    try { data = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); break; } catch { /* la otra forma */ }
  }
  if (!data) return null;
  const u = empty();
  let cost = 0;
  for (const m of data.messages || []) {
    const info = m.info || m;
    if ((info.role || info.type) !== 'assistant') continue;
    const t = info.tokens || {};
    u.input += t.input || 0;
    u.output += (t.output || 0) + (t.reasoning || 0);
    u.cacheRead += t.cache?.read || 0;
    u.cacheWrite += t.cache?.write || 0;
    cost += info.cost || 0;
    const model = info.modelID || info.model?.id || info.model;
    if (model && !u.models.includes(model)) u.models.push(model);
  }
  u.cost = Math.round(cost * 10000) / 10000;
  return u;
}

/** Codex: la última cuenta de tokens del rollout de esa carpeta que empezó después de la sesión. */
export function codexUsage(cwd, startedIso, table, base = path.join(home(), '.codex', 'sessions')) {
  const started = Date.parse(startedIso);
  const files = [];
  const walk = (d, depth) => {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 4) walk(p, depth + 1);
      else if (e.name.startsWith('rollout-') && e.name.endsWith('.jsonl')) {
        try { const st = fs.statSync(p); if (st.mtimeMs >= started) files.push({ p, t: st.mtimeMs }); } catch { /* ignore */ }
      }
    }
  };
  walk(base, 0);
  const norm = (x) => path.resolve(String(x || '')).toLowerCase();
  for (const f of files.sort((a, b) => b.t - a.t)) {
    const lines = readLines(f.p);
    const meta = lines.find((l) => l.type === 'session_meta')?.payload;
    if (!meta || norm(meta.cwd) !== norm(cwd)) continue;
    const model = lines.filter((l) => l.type === 'turn_context').pop()?.payload?.model || meta.model;
    const total = lines.filter((l) => l.type === 'event_msg' && l.payload?.type === 'token_count' && l.payload.info).pop()?.payload.info.total_token_usage;
    if (!total) return null;
    const u = empty();
    u.cacheRead = total.cached_input_tokens || 0;
    u.input = (total.input_tokens || 0) - u.cacheRead;
    u.output = (total.output_tokens || 0) + (total.reasoning_output_tokens || 0);
    if (model) u.models.push(model);
    u.cost = estimateCost(u, priceFor(model, table));
    u.estimated = u.cost !== null;
    return u;
  }
  return null;
}

/** Uso de una sesión de `neco work` (o null si el asistente no deja datos). */
export function sessionUsage(s, { pricing: overrides } = {}) {
  const table = pricing(overrides);
  try {
    if (s.assistant === 'claude' && s.ref) return claudeUsage(s.ref, table);
    if (s.assistant === 'opencode' && s.ref) return opencodeUsage(s.ref, s.cwd);
    if (s.assistant === 'codex') return codexUsage(s.cwd, s.started, table);
  } catch { /* sin datos */ }
  return null;
}

export const fmtTokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n));
export const fmtCost = (c) => (c === null || c === undefined ? '—' : `$${c < 1 ? c.toFixed(3) : c.toFixed(2)}`);

/** Línea legible: «12 k entrada · 3 k salida · 40 k caché · $0.120 (estimado)». */
export function usageLine(u) {
  if (!u) return null;
  return [`${fmtTokens(u.input)} entrada`, `${fmtTokens(u.output)} salida`, u.cacheRead ? `${fmtTokens(u.cacheRead)} caché` : null,
    u.cost !== null ? `${fmtCost(u.cost)}${u.estimated ? ' (estimado)' : ''}` : null, u.models.length ? u.models.join(', ') : null].filter(Boolean).join(' · ');
}

/** Totales de una lista de sesiones, por ticket, asistente y día. */
export function summarize(sessions) {
  const add = (map, k, s) => {
    const t = map[k] ||= { sessions: 0, minutes: 0, input: 0, output: 0, cacheRead: 0, cost: 0, costKnown: true };
    t.sessions++; t.minutes += s.minutes || 0;
    if (s.usage) { t.input += s.usage.input; t.output += s.usage.output; t.cacheRead += s.usage.cacheRead || 0; if (s.usage.cost === null) t.costKnown = false; else t.cost += s.usage.cost; }
    else if (['claude', 'opencode', 'codex'].includes(s.assistant)) t.costKnown = false;
  };
  const out = { total: {}, byIssue: {}, byAssistant: {}, byDay: {} };
  for (const s of sessions.filter((x) => x.ended)) {
    add(out.total, 'all', s); add(out.byIssue, s.issue, s); add(out.byAssistant, s.assistant, s); add(out.byDay, s.started.slice(0, 10), s);
  }
  out.total = out.total.all || { sessions: 0, minutes: 0, input: 0, output: 0, cacheRead: 0, cost: 0, costKnown: true };
  for (const g of [out.byIssue, out.byAssistant, out.byDay, { t: out.total }]) for (const v of Object.values(g)) v.cost = Math.round(v.cost * 10000) / 10000;
  return out;
}
