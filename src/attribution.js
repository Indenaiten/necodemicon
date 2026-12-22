// Quién ha escrito el código: la IA (con qué asistente y modelo) o las personas. Sale de git, sin servicios aparte:
//   1. Git AI (usegitai.com), si está instalado: deja en refs/notes/ai qué líneas de cada commit escribió la IA. Exacto.
//   2. Las sesiones de Necodemicon: los commits hechos por un asistente trabajando en un ticket.
//   3. Los trailers Co-Authored-By de un asistente (Claude, Copilot, Gemini…) o un autor que es un bot de IA.
// En 2 y 3 se atribuye a la IA el commit entero: es una estimación y se marca como tal.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { loadManifest, runtimeDir, ROOT_WS } from './manifest.js';
import { repoFolder } from './repos.js';
import { listSessions } from './sessions.js';

const run = promisify(execFile);
const git = async (cwd, args) => (await run('git', args, { cwd, maxBuffer: 64 * 1024 * 1024, windowsHide: true })).stdout;

/** Nombre de asistente (el id de Necodemicon cuando lo hay) a partir de un nombre, un correo o un id de herramienta. */
const AI_NAMES = [
  [/claude|anthropic/i, 'claude'], [/opencode/i, 'opencode'], [/codex|openai|chatgpt/i, 'codex'], [/gemini|jules/i, 'gemini'],
  [/copilot/i, 'copilot'], [/qwen/i, 'qwen'], [/kimi|moonshot/i, 'kimi'], [/grok|x\.ai\b/i, 'grok'], [/kilo/i, 'kilo'], [/kiro/i, 'kiro'],
  [/mistral|vibe/i, 'vibe'], [/cursor/i, 'cursor'], [/windsurf|codeium/i, 'windsurf'], [/deepseek/i, 'deepseek'], [/\bglm\b|zhipu|z\.ai/i, 'glm'],
  [/aider/i, 'aider'], [/devin/i, 'devin'], [/openhands|all-hands/i, 'openhands'], [/\bamp\b|ampcode|sourcegraph/i, 'amp'], [/junie/i, 'junie'],
  [/openharness/i, 'openharness'], [/\bmuse\b/i, 'muse'], [/droid|factory\.ai/i, 'droid'], [/continue\.dev/i, 'continue'],
];
export function aiName(text = '') {
  for (const [re, id] of AI_NAMES) if (re.test(text)) return id;
  return null;
}

/** «1-10,15-20,25» → 17 líneas. */
export function countRanges(ranges) {
  let n = 0;
  for (const part of String(ranges).split(',')) {
    const m = /^\s*(\d+)(?:-(\d+))?\s*$/.exec(part);
    if (m) n += m[2] ? Math.max(0, Number(m[2]) - Number(m[1]) + 1) : 1;
  }
  return n;
}

/**
 * Una nota de Git AI (authorship/3.x): por cada fichero, una línea con su ruta y debajo, sangradas, «<autor> <rangos>»
 * («s_…::t_…» es una sesión de IA, «h_…» una persona). Tras «---», un JSON con los datos de cada sesión.
 */
export function parseNote(note) {
  const text = String(note || '').replace(/\r\n/g, '\n');
  const cut = text.search(/\n---\s*\n/);
  const att = cut >= 0 ? text.slice(0, cut) : text;
  let meta = {};
  if (cut >= 0) { try { meta = JSON.parse(text.slice(text.indexOf('\n', cut + 1) + 1).trim()); } catch { /* sin metadatos */ } }
  const sessions = meta.sessions || meta.prompts || {};
  const files = {};
  const by = {};
  let total = 0;
  let file = null;
  for (const line of att.split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) { file = line.trim(); continue; }
    const m = /^\s+(\S+)\s+(.+)$/.exec(line);
    if (!m || !file || m[1].startsWith('h_')) continue;
    const n = countRanges(m[2]);
    const id = m[1].split('::')[0];
    const s = sessions[id] || sessions[m[1]] || {};
    const agent = s.agent_id || s.agent || s;
    const tool = aiName(agent.tool || '') || agent.tool || 'ia';
    const key = `${tool}::${agent.model || ''}`;
    files[file] = (files[file] || 0) + n;
    by[key] = (by[key] || 0) + n;
    total += n;
  }
  return { files, by, total };
}

/** Los repositorios del proyecto con git: el propio proyecto y los del workspace principal. */
export function projectRepos(root) {
  const out = [];
  const seen = new Set();
  const add = (name, dir) => {
    let real;
    try { real = fs.realpathSync(dir); } catch { return; }
    if (seen.has(real) || !fs.existsSync(path.join(dir, '.git'))) return;
    seen.add(real);
    out.push({ name, dir });
  };
  add('proyecto', root);
  try {
    const m = loadManifest(root, ROOT_WS);
    for (const r of m.repos || []) add(r.name, repoFolder(root, runtimeDir(root, m), r));
  } catch { /* sin manifiesto legible */ }
  return out;
}

const cache = new Map();
const SEP = '\x1e';
const F = '\x1f';

/** Los commits de un repositorio en los últimos `days` días, ya clasificados. */
async function repoCommits(repo, { days, sessionCommits }) {
  const head = (await git(repo.dir, ['rev-parse', '--verify', '-q', 'HEAD']).catch(() => '')).trim();
  if (!head) return { commits: [], notes: false };
  const notesRef = (await git(repo.dir, ['rev-parse', '--verify', '-q', 'refs/notes/ai']).catch(() => '')).trim();
  const key = `${repo.dir}|${head}|${notesRef}|${days}|${sessionCommits.size}`;
  if (cache.has(key)) return cache.get(key);
  const args = ['log', '--no-merges', '-n', '3000', `--since=${days} days ago`, `--format=${SEP}%H${F}%aI${F}%an${F}%ae${F}%s${F}%(trailers:key=Co-authored-by,valueonly,separator=%x1d)${F}${notesRef ? '%N' : ''}${F}`, '--numstat'];
  if (notesRef) args.splice(1, 0, '--notes=ai');
  const out = await git(repo.dir, args).catch(() => '');
  const commits = [];
  for (const chunk of out.split(SEP)) {
    if (!chunk.trim()) continue;
    const [sha, date, author, email, subject, trailers, note, stat = ''] = chunk.split(F);
    const files = [];
    for (const l of stat.split('\n')) {
      const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(l.trim());
      if (m && m[1] !== '-') files.push({ file: m[3], added: Number(m[1]), removed: Number(m[2]) });
    }
    const added = files.reduce((s, f) => s + f.added, 0);
    const c = { repo: repo.name, sha, short: sha.slice(0, 8), date, author, subject, added, removed: files.reduce((s, f) => s + f.removed, 0), ai: 0, human: added, assistant: null, model: null, source: 'human', files: [] };
    const parsed = note && note.trim() ? parseNote(note) : null;
    const session = [...sessionCommits.keys()].find((h) => sha.startsWith(h));
    const bot = /\[bot\]|noreply/i.test(`${author} ${email}`) ? aiName(`${author} ${email}`) : null;
    const coauthor = trailers ? trailers.split('\x1d').map((t) => aiName(t)).find(Boolean) : null;
    if (parsed && parsed.total > 0) {
      c.ai = Math.min(added, parsed.total);
      c.human = added - c.ai;
      const [top] = Object.entries(parsed.by).sort((a, b) => b[1] - a[1]);
      [c.assistant, c.model] = top[0].split('::');
      c.model ||= null;
      c.by = parsed.by;
      c.source = 'git-ai';
      c.files = files.map((f) => ({ ...f, ai: Math.min(f.added, parsed.files[f.file] || 0) }));
    } else if (session || bot || coauthor) {
      c.ai = added;
      c.human = 0;
      c.assistant = (session && sessionCommits.get(session)) || bot || coauthor;
      c.source = session ? 'session' : bot ? 'bot' : 'coauthor';
      c.files = files.map((f) => ({ ...f, ai: f.added }));
    } else {
      c.files = files.map((f) => ({ ...f, ai: 0 }));
    }
    commits.push(c);
  }
  const res = { commits, notes: !!notesRef };
  cache.set(key, res);
  while (cache.size > 30) cache.delete(cache.keys().next().value);
  return res;
}

/**
 * Las líneas añadidas por la IA y por las personas en los últimos `days` días, en todos los repositorios del
 * proyecto: totales, por asistente y modelo, por persona, por día, los ficheros con más código de IA y los commits.
 */
export async function codeAttribution(root, { days = 90, repo } = {}) {
  const sessionCommits = new Map();
  for (const s of listSessions(root, { limit: 100000 })) for (const c of s.commits || []) if (c.hash) sessionCommits.set(c.hash, s.assistant);
  const repos = projectRepos(root).filter((r) => !repo || r.name === repo);
  const all = [];
  let notes = false;
  for (const r of repos) {
    const res = await repoCommits(r, { days, sessionCommits });
    all.push(...res.commits);
    notes ||= res.notes;
  }
  all.sort((a, b) => b.date.localeCompare(a.date));
  const total = { added: 0, ai: 0, human: 0, exact: 0, estimated: 0, commits: all.length, aiCommits: 0 };
  const byAssistant = {};
  const byAuthor = {};
  const byDay = {};
  const byFile = {};
  for (const c of all) {
    total.added += c.added; total.ai += c.ai; total.human += c.human;
    if (c.ai) { total.aiCommits++; if (c.source === 'git-ai') total.exact += c.ai; else total.estimated += c.ai; }
    const day = c.date.slice(0, 10);
    const d = (byDay[day] ||= { ai: 0, human: 0 });
    d.ai += c.ai; d.human += c.human;
    const h = (byAuthor[c.author] ||= { ai: 0, human: 0, commits: 0 });
    h.ai += c.ai; h.human += c.human; h.commits++;
    if (c.ai) {
      for (const [k, n] of Object.entries(c.by || { [`${c.assistant}::${c.model || ''}`]: c.ai })) {
        const [a, model] = k.split('::');
        const x = (byAssistant[a] ||= { lines: 0, commits: 0, models: {} });
        x.lines += n;
        if (model) x.models[model] = (x.models[model] || 0) + n;
      }
      byAssistant[c.assistant] && byAssistant[c.assistant].commits++;
    }
    for (const f of c.files) {
      const k = c.repo === 'proyecto' ? f.file : `${c.repo}/${f.file}`;
      const x = (byFile[k] ||= { ai: 0, human: 0 });
      x.ai += f.ai; x.human += f.added - f.ai;
    }
  }
  const files = Object.entries(byFile).map(([file, v]) => ({ file, ...v })).filter((f) => f.ai > 0).sort((a, b) => b.ai - a.ai).slice(0, 15);
  return { days, repos: repos.map((r) => r.name), notes, total, byAssistant, byAuthor, byDay, files, commits: all.slice(0, 60).map(({ files: _f, by: _b, ...c }) => c) };
}
