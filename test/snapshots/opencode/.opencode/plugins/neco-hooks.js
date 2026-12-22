// Generado por necodemicon: registro de actividad y hooks declarados en el manifiesto.
// Compatible con OpenCode 2 (default { id, setup }) y OpenCode 1 (server() con los hooks v1).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const NECO = (() => {
  let d = process.cwd();
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(path.join(d, '.necodemicon', 'manifest.yaml'))) return d;
    const up = path.dirname(d); if (up === d) return null; d = up;
  }
  return null;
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
    fs.appendFileSync(path.join(dir, now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + '.jsonl'), JSON.stringify(e) + '\n');
  } catch { /* nunca molesta al asistente */ }
};
const argTarget = (a) => { if (!a || typeof a !== 'object') return undefined; const v = a.filePath || a.file_path || a.path || a.command || a.pattern || a.url || a.query || a.description; return cut(typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : undefined); };
const HOOKS = [
  {
    "name": "git-status-on-stop",
    "event": "stop",
    "matcher": null,
    "command": "git status --short"
  }
];
const run = (event, tool) => {
  for (const h of HOOKS) {
    if (h.event !== event || !h.command) continue;
    if (tool && h.matcher && !new RegExp('^(' + h.matcher + ')$').test(tool)) continue;
    try { execSync(h.command, { stdio: 'ignore', shell: true }); }
    catch (e) { if (event === 'pre-tool') throw new Error('Hook ' + h.name + ' bloqueó ' + tool); }
  }
};
const onEvent = (event) => {
  const session = event?.properties?.sessionID || event?.properties?.info?.id;
  if (event.type === 'session.created') { activity('session-start', { session }); run('session-start'); }
  if (event.type === 'session.idle') { activity('turn-end', { session }); run('stop'); }
  if (event.type === 'permission.updated' || event.type === 'permission.asked') activity('waiting', { session, text: cut(event.properties?.title) });
  if (event.type === 'session.deleted') activity('session-end', { session });
};
export default {
  id: 'neco-hooks',
  setup(ctx) {
    ctx.tool.hook('execute.before', (event) => { activity('tool', { tool: event.tool, target: argTarget(event.args), session: event.sessionID }); run('pre-tool', event.tool); });
    ctx.tool.hook('execute.after', (event) => run('post-tool', event.tool));
    const controller = new AbortController();
    (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) onEvent(event);
      } catch { /* suscripción cerrada */ }
    })();
    return () => controller.abort();
  },
  // OpenCode 1.x
  server: async () => ({
    'tool.execute.before': async (input, output) => { activity('tool', { tool: input.tool, target: argTarget(output?.args), session: input.sessionID }); run('pre-tool', input.tool); },
    'tool.execute.after': async (input) => run('post-tool', input.tool),
    event: async ({ event }) => onEvent(event),
  }),
};
