// Lo que ha pasado en una sesión de un asistente, para verla desde la Oficina: mensajes, herramientas y ficheros tocados.
//   Claude Code   ~/.claude/projects/*/<sesión>.jsonl, leído a trozos: solo lo nuevo desde la última vez
//   OpenCode      `opencode session export <sesión>` (`opencode export` en la versión 1)
//   Codex         ~/.codex/sessions/**/rollout-*-<sesión>.jsonl
//   los demás     lo que apuntaron sus hooks (ver activity.js): qué herramienta y sobre qué, sin el texto
// Solo se lee; y solo sesiones de este proyecto: su carpeta de trabajo tiene que estar dentro.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { sessionEvents, toolKind } from './activity.js';
import { NecoError, isInside } from './util.js';

const home = () => process.env.NECO_USAGE_HOME || os.homedir();
const KEEP = 500, TEXT = 8000, OUT = 2500;
const cut = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n)}…` : t; };
const oneLine = (s) => cut(String(s ?? '').replace(/\s+/g, ' ').trim(), 220);

/** Sobre qué actúa una herramienta, en una línea. */
export function targetOf(input) {
  if (!input || typeof input !== 'object') return '';
  const v = input.file_path || input.filePath || input.path || input.notebook_path || input.command || input.pattern || input.url || input.query || input.description || input.prompt || input.skill;
  return typeof v === 'string' ? oneLine(v) : '';
}
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (typeof x === 'string' ? x : x?.text || (x?.type === 'image' ? '[imagen]' : ''))).filter(Boolean).join('\n') : '');

class Reel {
  constructor() { this.items = []; this.files = new Map(); this.tools = new Map(); this.model = null; this.title = null; this.tokens = { input: 0, output: 0 }; this.cost = null; this.cwd = null; this.dropped = 0; }
  add(it) { this.items.push(it); if (this.items.length > KEEP * 1.4) { this.dropped += this.items.length - KEEP; this.items = this.items.slice(-KEEP); } return it; }
  say(who, text, at, extra) { const t = String(text || '').trim(); if (t) this.add({ who, type: 'text', text: cut(t, TEXT), at, ...extra }); }
  tool(id, name, input, at, extra) {
    const kind = toolKind(name), target = targetOf(input), it = this.add({ who: 'ai', type: 'tool', tool: name, kind, target, at, ...extra });
    if (input?.command || input?.old_string || input?.content || input?.new_string || input?.prompt) it.input = cut(input.command || input.prompt || [input.old_string && `- ${input.old_string.replace(/\n/g, '\n- ')}`, `+ ${(input.new_string ?? input.content ?? '').replace(/\n/g, '\n+ ')}`].filter(Boolean).join('\n'), OUT);
    if (id) this.tools.set(id, it);
    const file = input?.file_path || input?.filePath || input?.notebook_path;
    if (kind === 'write' && file) this.files.set(file, { path: file, times: (this.files.get(file)?.times || 0) + 1, at });
    return it;
  }
  result(id, output, failed) { const it = this.tools.get(id); if (!it) return; it.done = true; if (failed) it.failed = true; const t = textOf(output).trim(); if (t) it.output = cut(t, OUT); this.tools.delete(id); }
}

/* ---------- Claude Code ---------- */
const reels = new Map(); // fichero → { size, rest, reel }
function claudeFile(session) {
  const base = path.join(home(), '.claude', 'projects');
  try { for (const d of fs.readdirSync(base)) { const f = path.join(base, d, `${session}.jsonl`); if (fs.existsSync(f)) return f; } } catch { /* sin Claude Code */ }
  return null;
}
const HIDDEN = /^<(command-name|command-message|local-command|system-reminder|task-notification)/;
function claudeLine(r, l) {
  if (l.cwd && !r.cwd) r.cwd = l.cwd;
  if (l.type === 'custom-title' && l.customTitle) r.title = l.customTitle;
  if (l.type === 'summary' && l.summary && !r.title) r.title = l.summary;
  if (l.isMeta || (l.type !== 'user' && l.type !== 'assistant')) return;
  const c = l.message?.content, side = l.isSidechain || undefined;
  if (l.type === 'user') {
    if (typeof c === 'string') { if (!HIDDEN.test(c.trim())) r.say(side ? 'ai' : 'you', c, l.timestamp, { side }); return; }
    for (const x of c || []) { if (x.type === 'tool_result') r.result(x.tool_use_id, x.content, x.is_error); else if (x.type === 'text' && !side && !HIDDEN.test(x.text.trim())) r.say('you', x.text, l.timestamp); }
    return;
  }
  if (l.message?.model && !l.message.model.startsWith('<')) r.model = l.message.model;
  const u = l.message?.usage;
  if (u && l.message.id !== r.lastId) { r.lastId = l.message.id; r.tokens.input += (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); r.tokens.output += u.output_tokens || 0; r.context = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); }
  for (const x of Array.isArray(c) ? c : []) {
    if (x.type === 'text') r.say('ai', x.text, l.timestamp, { side });
    else if (x.type === 'thinking' && x.thinking) r.add({ who: 'ai', type: 'think', text: cut(x.thinking, TEXT), at: l.timestamp, side });
    else if (x.type === 'tool_use') r.tool(x.id, x.name, x.input, l.timestamp, { side, agent: x.input?.subagent_type });
  }
}
function tail(file, line) {
  const size = fs.statSync(file).size;
  let c = reels.get(file);
  if (!c || size < c.size) c = { size: 0, rest: Buffer.alloc(0), reel: new Reel() };
  if (size > c.size) {
    const fd = fs.openSync(file, 'r');
    try {
      // Un fichero enorme se lee por partes. El resto de la última línea se guarda en bytes: puede partir un carácter.
      for (const part = Buffer.alloc(4 << 20); c.size < size;) {
        const n = fs.readSync(fd, part, 0, Math.min(part.length, size - c.size), c.size); if (!n) break;
        c.size += n;
        const buf = Buffer.concat([c.rest, part.subarray(0, n)]), end = buf.lastIndexOf(10);
        c.rest = Buffer.from(buf.subarray(end + 1));
        for (const l of buf.subarray(0, end + 1).toString('utf8').split('\n')) if (l) { try { line(c.reel, JSON.parse(l)); } catch { /* línea rota */ } }
      }
    } finally { fs.closeSync(fd); }
  }
  reels.delete(file); reels.set(file, c);
  while (reels.size > 6) reels.delete(reels.keys().next().value);
  return { reel: c.reel, rev: String(c.size) };
}

/* ---------- Codex ---------- */
function codexFile(session) {
  const found = [];
  const walk = (d, depth) => { let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of l) { if (e.isDirectory() && depth < 4) walk(path.join(d, e.name), depth + 1); else if (e.name.endsWith(`${session}.jsonl`)) found.push(path.join(d, e.name)); } };
  walk(path.join(home(), '.codex', 'sessions'), 0);
  return found[0] || null;
}
function codexLine(r, l) {
  const p = l.payload || {}, at = l.timestamp;
  if (l.type === 'session_meta') r.cwd = p.cwd;
  if (l.type === 'turn_context') r.model = p.model || r.model;
  if (l.type !== 'response_item') return;
  if (p.type === 'message') { const t = textOf(p.content); if (!/^<|^# AGENTS/.test(t.trim())) r.say(p.role === 'user' ? 'you' : 'ai', t, at); }
  else if (p.type === 'function_call' || p.type === 'custom_tool_call') { let a = p.arguments ?? p.input; try { a = JSON.parse(a); } catch { a = { command: a }; } if (Array.isArray(a?.command)) a.command = a.command.join(' '); if (a?.cmd) a.command = a.cmd; r.tool(p.call_id, p.name, a, at); }
  else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') { let o = p.output; try { o = JSON.parse(o).output ?? o; } catch { /* texto */ } r.result(p.call_id, o); }
}

/* ---------- OpenCode ---------- */
const exported = new Map(); // sesión → { at, value }
const runOpencode = (args, cwd) => new Promise((resolve) => execFile('opencode', args, { cwd, windowsHide: true, shell: process.platform === 'win32', timeout: 20000, maxBuffer: 64 << 20, encoding: 'utf8' }, (e, out) => resolve(e ? null : out)));
/** El JSON de una sesión de OpenCode, de la versión 2 o de la 1. */
export async function exportOpencode(session, cwd, run = runOpencode) {
  for (const args of [['session', 'export', session], ['export', session]]) {
    const out = await run(args, cwd), i = out ? out.indexOf('{') : -1;
    if (i >= 0) { try { return JSON.parse(out.slice(i)); } catch { /* otra versión */ } }
  }
  return null;
}
export function opencodeReel(d) {
  const r = new Reel(), iso = (n) => (n ? new Date(n).toISOString() : null);
  r.title = d.info?.title || null; r.cwd = d.info?.location?.directory || d.info?.directory || null;
  for (const m of d.messages || []) {
    const v1 = m.info, at = iso((v1 || m).time?.created), user = v1 ? v1.role === 'user' : m.type === 'user';
    const model = v1 ? v1.modelID : m.model?.id; if (model && !user) r.model = model;
    const t = (v1 || m).tokens; if (t) { r.tokens.input += (t.input || 0) + (t.cache?.read || 0); r.tokens.output += (t.output || 0) + (t.reasoning || 0); r.context = (t.input || 0) + (t.cache?.read || 0); }
    if (!v1 && user) { r.say('you', m.text, at); continue; }
    for (const x of (v1 ? m.parts : m.content) || []) {
      if (x.type === 'text' && !x.synthetic) r.say(user ? 'you' : 'ai', x.text, iso(x.time?.created || x.time?.start) || at);
      else if (x.type === 'reasoning' && x.text) r.add({ who: 'ai', type: 'think', text: cut(x.text, TEXT), at });
      else if (x.type === 'tool') { const id = x.id || x.callID, st = x.state || {}; r.tool(id, x.name || x.tool, st.input, iso(x.time?.created || st.time?.start) || at, { agent: st.input?.subagent_type || st.input?.agent }); if (['completed', 'error'].includes(st.status)) r.result(id, st.content || st.output || st.error, st.status === 'error'); }
    }
  }
  if (d.info?.cost) r.cost = d.info.cost;
  return r;
}

/* ---------- lo que apuntaron los hooks ---------- */
function eventsReel(events) {
  const r = new Reel();
  for (const e of events) {
    if (e.event === 'prompt') r.say('you', e.text || 'Mensaje', e.at);
    else if (e.event === 'tool') r.add({ who: 'ai', type: 'tool', tool: e.tool, kind: toolKind(e.tool), target: e.target || '', at: e.at, agent: e.agent });
    else if (e.event === 'tool-end') { const it = r.items.findLast?.((x) => x.type === 'tool' && x.tool === e.tool && !x.done) || null; if (it) { it.done = true; if (e.failed) it.failed = true; } }
    if (e.event === 'tool' && toolKind(e.tool) === 'write' && e.target) r.files.set(e.target, { path: e.target, times: (r.files.get(e.target)?.times || 0) + 1, at: e.at });
  }
  return r;
}

/**
 * Una sesión de este proyecto. `rev` es la versión que ya se tiene: si no ha cambiado, vuelve { same: true }.
 * { source: 'claude'|'codex'|'opencode'|'hooks', rev, title, model, tokens, cost, items, files, dropped, partial }
 */
export async function transcript(root, { assistant, session, rev }) {
  if (!/^[\w.:-]{4,80}$/.test(String(session || ''))) throw new NecoError('Sesión inválida');
  const events = sessionEvents(root, assistant, session);
  let got = null, source = 'hooks';
  if (assistant === 'claude' || assistant === 'codex') {
    const file = assistant === 'claude' ? claudeFile(session) : codexFile(session);
    if (file) { got = tail(file, assistant === 'claude' ? claudeLine : codexLine); source = assistant; }
  } else if (assistant === 'opencode') {
    let c = exported.get(session);
    if (!c || Date.now() - c.at > 4000) {
      const d = await exportOpencode(session, root);
      c = { at: Date.now(), value: d ? { reel: opencodeReel(d), rev: `${d.messages?.length}-${d.info?.time?.updated || JSON.stringify(d.messages?.at(-1) || '').length}` } : null };
      exported.set(session, c); while (exported.size > 8) exported.delete(exported.keys().next().value);
    }
    if (c.value) { got = c.value; source = 'opencode'; }
  }
  // De otro proyecto: como si no existiera.
  if (got && !(got.reel.cwd && (path.resolve(got.reel.cwd) === path.resolve(root) || isInside(root, got.reel.cwd)))) got = null;
  if (!got) {
    if (!events.length) throw new NecoError('No se ha encontrado esa sesión en este proyecto');
    got = { reel: eventsReel(events), rev: `h${events.length}` }; source = 'hooks';
  }
  if (rev && rev === `${source}:${got.rev}`) return { same: true };
  const r = got.reel, rel = (f) => { const a = path.resolve(root, f); return isInside(root, a) ? path.relative(root, a).split(path.sep).join('/') : null; };
  return { source, rev: `${source}:${got.rev}`, title: r.title, model: r.model, tokens: r.tokens.output ? r.tokens : null, context: r.context || null, cost: r.cost,
    items: r.items.slice(-KEEP).map((it) => (it.kind && ['write', 'read'].includes(it.kind) && it.target ? { ...it, file: rel(it.target) || undefined, target: rel(it.target) || it.target } : it)),
    files: [...r.files.values()].map((f) => ({ ...f, path: rel(f.path) || f.path, inside: !!rel(f.path) })).sort((a, b) => String(b.at).localeCompare(String(a.at))), dropped: r.dropped };
}
