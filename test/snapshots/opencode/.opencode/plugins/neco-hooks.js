// Generado por necodemicon: registro de actividad y hooks declarados en el manifiesto.
// Compatible con OpenCode 2 (default { id, setup }) y OpenCode 1 (server() con los hooks v1).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
    fs.appendFileSync(path.join(dir, now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + '.jsonl'), JSON.stringify(e) + '\n');
  } catch { /* nunca molesta al asistente */ }
};
const argAgent = (a) => cut(a?.subagent_type || a?.agent);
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
const busy = new Map(); // sesión → trabajando, para apuntar solo el cambio
const onEvent = (event) => {
  if (!event?.type) return;
  const d = event.data || event.properties || {};
  const session = (event?.data || event?.properties || {}).sessionID || (event?.data || event?.properties || {}).info?.id;
  if (event.type === 'session.created') { activity('session-start', { session }); run('session-start'); }
  // OpenCode 2 avisa de cada turno con session.status (busy → idle).
  if (event.type === 'session.status' && d.status?.type === 'busy' && !busy.get(session)) { busy.set(session, true); activity('prompt', { session }); }
  if (event.type === 'session.idle' || (event.type === 'session.status' && d.status?.type === 'idle')) { if (busy.get(session) === false) return; busy.set(session, false); activity('turn-end', { session }); run('stop'); }
  if (event.type === 'permission.updated' || event.type === 'permission.asked') activity('waiting', { session, text: cut(d.title || d.permission) });
  if (event.type === 'session.deleted') { busy.delete(session); activity('session-end', { session }); }
};
export default {
  id: 'neco-hooks',
  setup(ctx) {
    ctx.tool.hook('execute.before', (event) => { busy.set(event.sessionID, true); activity('tool', { tool: event.tool, target: argTarget(event.input || event.args), agent: argAgent(event.input || event.args), session: event.sessionID }); run('pre-tool', event.tool); });
    ctx.tool.hook('execute.after', (event) => { const agent = argAgent(event.input || event.args); if (agent) activity('tool-end', { tool: event.tool, agent, session: event.sessionID }); run('post-tool', event.tool); });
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
    'tool.execute.before': async (input, output) => { activity('tool', { tool: input.tool, target: argTarget(output?.args), agent: argAgent(output?.args), session: input.sessionID }); run('pre-tool', input.tool); },
    'tool.execute.after': async (input) => { const agent = argAgent(input.args); if (agent) activity('tool-end', { tool: input.tool, agent, session: input.sessionID }); run('post-tool', input.tool); },
    event: async ({ event }) => onEvent(event),
  }),
};
