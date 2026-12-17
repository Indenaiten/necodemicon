// Generado por necodemicon: hooks declarados en el manifiesto.
// Compatible con OpenCode 2 (default { id, setup }) y OpenCode 1 (server() con los hooks v1).
import { execSync } from 'node:child_process';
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
export default {
  id: 'neco-hooks',
  setup(ctx) {
    ctx.tool.hook('execute.before', (event) => run('pre-tool', event.tool));
    ctx.tool.hook('execute.after', (event) => run('post-tool', event.tool));
    const controller = new AbortController();
    (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
          if (event.type === 'session.created') run('session-start');
          if (event.type === 'session.idle') run('stop');
        }
      } catch { /* suscripción cerrada */ }
    })();
    return () => controller.abort();
  },
  // OpenCode 1.x
  server: async () => ({
    'tool.execute.before': async (input) => run('pre-tool', input.tool),
    'tool.execute.after': async (input) => run('post-tool', input.tool),
    event: async ({ event }) => {
      if (event.type === 'session.created') run('session-start');
      if (event.type === 'session.idle') run('stop');
    },
  }),
};
