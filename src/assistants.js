// Generadores por asistente. Cada uno recibe el contexto resuelto y escribe
// sus ficheros en el runtime mediante ctx.write(rel, contenido).
import fs from 'node:fs';
import path from 'node:path';
import { withFrontmatter, tomlString, tomlMultiline } from './util.js';
import { placeholders } from './secrets.js';
import { findProjectRoot } from './manifest.js';
import { INLINE_WRITER } from './activity.js';
import { resolvePermissions, claudePermissions, claudeAgentPermissions, opencodePermissions, codexPermissions, geminiPermissions, copilotArgs, grokPermissions, vibePermissions } from './permissions.js';

/** Permisos de un agente (frontmatter `permissions:`), o null. */
const agentPerms = (ctx, r) => (r.data?.permissions ? resolvePermissions(r.data.permissions, ctx.warn) : null);

const SECRET_DENY = ['Read(**/.env)', 'Read(**/.env.*)', 'Read(~/.necodemicon/secrets/**)', 'Bash(cat ~/.necodemicon/secrets*)'];

const HOOK_EVENTS = {
  claude: { 'session-start': 'SessionStart', 'pre-tool': 'PreToolUse', 'post-tool': 'PostToolUse', 'prompt-submit': 'UserPromptSubmit', notification: 'Notification', stop: 'Stop', 'session-end': 'SessionEnd' },
  gemini: { 'session-start': 'SessionStart', 'pre-tool': 'BeforeTool', 'post-tool': 'AfterTool', 'prompt-submit': 'BeforeAgent', notification: 'Notification', stop: 'AfterAgent', 'session-end': 'SessionEnd' },
  // Grok Build usa los mismos eventos y el mismo formato que Claude Code.
  grok: { 'session-start': 'SessionStart', 'pre-tool': 'PreToolUse', 'post-tool': 'PostToolUse', 'prompt-submit': 'UserPromptSubmit', stop: 'Stop' },
};

export const ASSISTANTS = {
  claude: {
    id: 'claude', name: 'Claude Code', command: 'claude',
    files: ['CLAUDE.md', '.claude/', '.mcp.json'],
    generate: genClaude,
  },
  opencode: {
    id: 'opencode', name: 'OpenCode', command: 'opencode',
    files: ['AGENTS.md', '.opencode/', 'opencode.json'],
    generate: genOpencode,
  },
  codex: {
    id: 'codex', name: 'Codex CLI', command: 'codex',
    files: ['AGENTS.md', '.agents/skills/', '.codex/config.toml'],
    generate: genCodex,
    launchArgs: addProjectDir,
  },
  gemini: {
    id: 'gemini', name: 'Gemini CLI', command: 'gemini',
    files: ['GEMINI.md', '.gemini/'],
    generate: genGemini,
  },
  qwen: {
    id: 'qwen', name: 'Qwen Code', command: 'qwen',
    files: ['QWEN.md', '.qwen/'],
    generate: genQwen,
  },
  copilot: {
    id: 'copilot', name: 'GitHub Copilot', command: 'copilot',
    files: ['.github/', '.vscode/mcp.json', '.copilot/mcp-config.json'],
    generate: genCopilot,
    // Copilot CLI no lee los MCP del proyecto: se le pasan al lanzarlo.
    launchArgs: (rt) => [
      ...addProjectDir(rt),
      ...(fs.existsSync(path.join(rt, '.copilot', 'mcp-config.json')) ? ['--additional-mcp-config', '@.copilot/mcp-config.json'] : []),
      ...savedArgs(rt, '.copilot/neco-permissions.json'),
    ],
  },
  grok: {
    id: 'grok', name: 'Grok Build', command: 'grok',
    files: ['AGENTS.md', '.grok/'],
    generate: genGrok,
  },
  kilo: {
    id: 'kilo', name: 'Kilo Code', command: 'kilo',
    files: ['AGENTS.md', '.kilo/', 'kilo.json', '.agents/skills/'],
    generate: genKilo,
  },
  kiro: {
    id: 'kiro', name: 'Kiro CLI', command: 'kiro-cli',
    files: ['AGENTS.md', '.kiro/'],
    generate: genKiro,
    // La sesión se abre con `kiro-cli chat`; el perfil «Sin preguntas» solo se puede pasar al lanzarlo.
    launchArgs: (rt, o = {}) => ['chat', ...(o.headless ? [] : savedArgs(rt, '.kiro/neco-permissions.json'))],
  },
  kimi: {
    id: 'kimi', name: 'Kimi Code', command: 'kimi',
    files: ['AGENTS.md', '.kimi-code/', '.agents/skills/'],
    generate: genKimi,
    // --yolo no se puede combinar con -p (sin interfaz), que ya aprueba solo.
    launchArgs: (rt, o = {}) => [...addProjectDir(rt), ...(o.headless ? [] : savedArgs(rt, '.kimi-code/neco-permissions.json'))],
  },
  vibe: {
    id: 'vibe', name: 'Mistral Vibe', command: 'vibe',
    files: ['AGENTS.md', '.vibe/', '.agents/skills/'],
    generate: genVibe,
    launchArgs: addProjectDir,
  },
  muse: {
    id: 'muse', name: 'Muse Code', command: 'muse',
    files: ['AGENTS.md', '.agents/', '.muse/'],
    generate: genMuse,
    launchArgs: (rt, o = {}) => (o.headless ? [] : savedArgs(rt, '.muse/neco-permissions.json')),
  },
  openharness: {
    // En PowerShell «oh» es un alias de Out-Host: su propio README pide usar «openh».
    id: 'openharness', name: 'OpenHarness', command: process.platform === 'win32' ? 'openh' : 'oh',
    files: ['CLAUDE.md', '.agents/skills/', '.openharness/'],
    generate: genOpenharness,
    launchArgs: (rt, o = {}) => (o.headless ? [] : savedArgs(rt, '.openharness/neco-permissions.json')),
  },
};

/** Argumentos que el generador dejó en un fichero del runtime (permisos que solo se pueden pasar al lanzarlo). */
function savedArgs(rt, rel) {
  try { return JSON.parse(fs.readFileSync(path.join(rt, rel), 'utf8')).args || []; } catch { return []; }
}

/** Codex, Copilot, Kimi Code y Mistral Vibe solo escriben en la carpeta donde arrancan: se les añade la del proyecto. */
function addProjectDir(rt) {
  const root = findProjectRoot(rt);
  const up = root ? path.relative(rt, root).split(path.sep).join('/') : '';
  return up ? ['--add-dir', up] : [];
}

/** Comando y argumentos para lanzar un asistente en el runtime (`headless`: sin interfaz, para neco review y eval). */
export function launchSpec(id, rt, { headless = false } = {}) {
  const a = ASSISTANTS[id];
  return { command: a.command, args: a.launchArgs ? a.launchArgs(rt, { headless }) : [] };
}

/* ---------- helpers ---------- */

/** Carpetas fuera del runtime en las que el asistente trabaja: el proyecto y las memorias que no se pudieron enlazar. */
const extraDirs = (ctx) => [...(ctx.up ? [ctx.up] : []), ...ctx.memories.filter((mm) => mm.external).map((mm) => mm.absDir)];

function agentBody(r) { return r.body?.trim() || r.description || ''; }

function pick(data, ...keys) {
  return Object.fromEntries(keys.filter((k) => data?.[k] !== undefined).map((k) => [k, data[k]]));
}

function copySkill(ctx, r, destRoot) {
  const dest = `${destRoot}/${r.name}`;
  if (r.dir) ctx.copyDir(r.dir, dest);
  else ctx.write(`${dest}/SKILL.md`, withFrontmatter({ name: r.name, description: r.description }, r.body || ''));
}

/** Skills generadas desde la memoria (una por store) */
function memorySkills(ctx) {
  return ctx.memories.map((mem) => ({
    name: `memory-${mem.store.name}`,
    description: `Cómo consultar y mantener la memoria del proyecto "${mem.store.name}" (${mem.sys.name}). Úsala al empezar tareas y al aprender algo duradero.`,
    body: `${mem.instructions}\n\n## Operaciones\n${mem.prompts.map((p) => `### ${p.name}\n${p.description}\n\n${p.body.replace(/\$ARGUMENTS/g, '(lo que pida el usuario)')}`).join('\n\n')}\n`,
  }));
}

function allPrompts(ctx) {
  return [...ctx.resources.prompts.filter((p) => !p.missing), ...ctx.memories.flatMap((m) => m.prompts)];
}

/** Un prompt como skill, para los asistentes sin comandos de proyecto. */
const promptSkill = (p) => ({ name: `prompt-${p.name}`, description: p.description, body: (p.body || '').replace(/\$ARGUMENTS/g, '(lo que indique el usuario)') });

/**
 * Codex, Kilo Code, Kimi Code, Mistral Vibe, Muse Code y OpenHarness leen `.agents/skills/`: las skills, las de la
 * memoria y los prompts (como skills `prompt-<nombre>`) se escriben ahí una vez para todos.
 */
export const SHARED_SKILLS = ['codex', 'kilo', 'kimi', 'vibe', 'muse', 'openharness'];
function sharedSkills(ctx) {
  for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.agents/skills');
  for (const s of memorySkills(ctx)) copySkill(ctx, s, '.agents/skills');
  for (const p of allPrompts(ctx)) copySkill(ctx, promptSkill(p), '.agents/skills');
}

/** Para los que no tienen subagentes: el rol de cada agente en un fichero que AGENTS.md enumera (Codex ya los tiene). */
function roleFiles(ctx) {
  if (ctx.m.assistants.includes('codex')) return;
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) ctx.write(`.agents/roles/${r.name}.md`, withFrontmatter({ name: r.name, description: r.description }, agentBody(r)));
}

/** Servidores MCP en el formato más común ({ mcpServers: { nombre: { command, args, env } | { url, headers } } }). */
function mcpServers(mcps, { sse = false, disabled = false } = {}) {
  const out = {};
  for (const s of mcps) {
    out[s.name] = s.url
      ? { url: s.url, ...(s.headers ? { headers: s.headers } : {}), ...(sse && s.transport === 'sse' ? { transport: 'sse' } : {}) }
      : { command: s.command, args: s.args || [], ...(s.env ? { env: s.env } : {}), ...(disabled ? { disabled: false } : {}) };
  }
  return out;
}

const tomlInline = (o) => `{ ${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)} = ${tomlString(v)}`).join(', ')} }`;
const tomlList = (l) => `[${l.map(tomlString).join(', ')}]`;

/** Los hooks que declara el proyecto (recursos `hooks`). */
function hookList(ctx) { return ctx.resources.hooks.filter((h) => !h.missing).map((h) => ({ name: h.name, ...h.data })); }

/**
 * Los hooks del registro de actividad, que todo proyecto trae salvo `activity: false` en el manifiesto: cada evento
 * lanza `neco-hook <asistente> <evento>` (bin/neco-hook.js), que apunta una línea en .necodemicon/logs/activity.
 * Sin «post-tool» a propósito: cada herramienta ya queda apuntada al empezar y así el asistente espera la mitad.
 */
const ACTIVITY_EVENTS = ['session-start', 'prompt-submit', 'pre-tool', 'notification', 'stop', 'session-end'];
const activityOn = (ctx) => ctx.m?.activity !== false;
function activityHooks(ctx) {
  if (!activityOn(ctx)) return [];
  return ACTIVITY_EVENTS.map((event) => ({ name: 'neco-activity', event, activity: true, commands: Object.fromEntries(['claude', 'gemini', 'grok'].map((a) => [a, `neco-hook ${a} ${event}`])) }));
}

function mcpList(ctx) {
  // En Windows «neco» es un .cmd: los asistentes necesitan lanzarlo a través de cmd.
  // NECO_PLATFORM lo fija en los tests, para que las instantáneas sean iguales en todos los sistemas.
  const win = (d) => ((process.env.NECO_PLATFORM || process.platform) === 'win32' && d.command === 'neco' ? { ...d, command: 'cmd', args: ['/c', 'neco', ...(d.args || [])] } : d);
  // Además de los del proyecto, los que aporta la memoria (el grafo de conocimiento, por ejemplo).
  const own = ctx.resources.mcps.filter((r) => !r.missing).map((r) => ({ name: r.name, ...r.data }));
  const fromMemory = (ctx.memories || []).flatMap((m) => m.mcps || []).filter((d) => !own.some((x) => x.name === d.name));
  return [...own, ...fromMemory].map((d) => win(withSecrets(d)));
}

/**
 * MCP que usan secretos ({{secret:X}} en args/env/headers o `secrets: [X]`): se lanzan con
 * `neco secrets exec`, que los inyecta solo en ese proceso. El fichero generado (que la IA puede
 * leer) lleva el nombre, nunca el valor. Los remotos con cabeceras secretas pasan por mcp-remote.
 */
export function withSecrets(d) {
  const names = [...new Set([...(d.secrets || []), ...placeholders([d.args, d.env, d.headers])])];
  if (!names.length) return d;
  const { secrets: _s, ...rest } = d;
  const only = ['--only', names.join(',')];
  if (d.url) {
    if (!d.headers) return rest;
    const hdr = Object.entries(d.headers).flatMap(([k, v]) => ['--header', `${k}:${v}`]);
    const { url, headers, transport, ...base } = rest;
    return { ...base, command: 'neco', args: ['secrets', 'exec', ...only, '--', 'npx', '-y', 'mcp-remote', url, ...hdr] };
  }
  return { ...rest, command: 'neco', args: ['secrets', 'exec', ...only, '--', rest.command, ...(rest.args || [])] };
}

function jsonHooks(ctx, assistant) {
  const map = HOOK_EVENTS[assistant];
  const out = {};
  for (const h of [...hookList(ctx), ...activityHooks(ctx)]) {
    const ev = map[h.event];
    if (!ev) { if (!h.activity) ctx.warn(`[${assistant}] evento de hook no soportado: ${h.event} (${h.name})`); continue; }
    const cmd = (h.commands?.[assistant]) || h.command;
    if (!cmd) continue;
    (out[ev] ||= []).push({ ...(h.matcher ? { matcher: mapMatcher(h.matcher, assistant) } : {}), hooks: [{ type: 'command', command: cmd, ...(h.timeout ? { timeout: h.timeout } : {}) }] });
  }
  return out;
}

const TOOL_NAMES = {
  claude: { shell: 'Bash', edit: 'Edit|Write|MultiEdit', read: 'Read' },
  grok: { shell: 'Bash', edit: 'Edit|Write', read: 'Read' },
  gemini: { shell: 'run_shell_command', edit: 'write_file|replace', read: 'read_file' },
  opencode: { shell: 'bash', edit: 'edit|write|patch', read: 'read' },
};
function mapMatcher(m, a) { return m.split('|').map((x) => TOOL_NAMES[a]?.[x] || x).join('|'); }

/* ---------- Claude Code ---------- */
function genClaude(ctx) {
  ctx.write('CLAUDE.md', `# ${ctx.m.name}\n\n@AGENTS.md\n`);
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    const ap = agentPerms(ctx, r);
    ctx.write(`.claude/agents/${r.name}.md`, withFrontmatter({ name: r.name, description: r.description, ...pick(r.data, 'tools', 'model', 'color'), ...(ap ? claudeAgentPermissions(ap) : {}), ...(r.data?.claude || {}) }, agentBody(r)));
  }
  for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.claude/skills');
  for (const s of memorySkills(ctx)) copySkill(ctx, s, '.claude/skills');
  for (const p of allPrompts(ctx)) {
    ctx.write(`.claude/commands/${p.name}.md`, withFrontmatter({ description: p.description, 'argument-hint': p.data?.['argument-hint'] }, p.body || ''));
  }
  const mcps = mcpList(ctx);
  if (mcps.length) {
    const servers = {};
    for (const s of mcps) {
      servers[s.name] = s.url
        ? { type: s.transport === 'sse' ? 'sse' : 'http', url: s.url, ...(s.headers ? { headers: s.headers } : {}) }
        : { command: s.command, args: s.args || [], ...(s.env ? { env: s.env } : {}) };
    }
    ctx.write('.mcp.json', JSON.stringify({ mcpServers: servers }, null, 2) + '\n');
  }
  const settings = {};
  const hooks = jsonHooks(ctx, 'claude');
  if (Object.keys(hooks).length) settings.hooks = hooks;
  if (mcps.length) settings.enableAllProjectMcpServers = true;
  const extra = extraDirs(ctx);
  // Que la IA no lea secretos: ni ficheros .env ni el almacén de Necodemicon.
  const perms = claudePermissions(ctx.perms || resolvePermissions(null));
  settings.permissions = { ...perms, ...(extra.length ? { additionalDirectories: extra } : {}), deny: [...SECRET_DENY, ...(perms.deny || [])] };
  if (Object.keys(settings).length) ctx.write('.claude/settings.json', JSON.stringify(settings, null, 2) + '\n');
}

/* ---------- OpenCode ---------- */
function genOpencode(ctx) {
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    const ap = agentPerms(ctx, r);
    const op = ap ? opencodePermissions(ap, ctx.warn) : null;
    ctx.write(`.opencode/agents/${r.name}.md`, withFrontmatter({ description: r.description, mode: r.data?.mode || 'subagent', ...pick(r.data, 'model', 'temperature'), ...(op?.permission ? { permission: op.permission } : {}), ...(op?.tools ? { tools: op.tools } : {}), ...(r.data?.opencode || {}) }, agentBody(r)));
  }
  // OpenCode también lee .agents/skills: si otro asistente ya las escribe ahí, se comparten.
  if (!ctx.m.assistants.some((a) => SHARED_SKILLS.includes(a))) {
    for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.opencode/skills');
    for (const s of memorySkills(ctx)) copySkill(ctx, s, '.opencode/skills');
  }
  for (const p of allPrompts(ctx)) {
    ctx.write(`.opencode/commands/${p.name}.md`, withFrontmatter({ description: p.description, ...pick(p.data, 'agent', 'model') }, p.body || ''));
  }
  const cfg = { $schema: 'https://opencode.ai/config.json' };
  const mcps = mcpList(ctx);
  if (mcps.length) cfg.mcp = opencodeMcp(mcps);
  const op = opencodePermissions(ctx.perms || resolvePermissions(null), ctx.warn);
  if (op.permission) cfg.permission = op.permission;
  // Leer y escribir en el proyecto no es «salir» de él; editar y ejecutar siguen pidiendo lo que diga el perfil.
  if (ctx.up) cfg.permission = { ...cfg.permission, external_directory: { [`${ctx.root.split(path.sep).join('/')}/**`]: 'allow' } };
  if (op.tools) cfg.tools = op.tools;
  ctx.write('opencode.json', JSON.stringify(cfg, null, 2) + '\n');
  const hooks = hookList(ctx);
  if (hooks.length || activityOn(ctx)) ctx.write('.opencode/plugins/neco-hooks.js', opencodeHooksPlugin(hooks, { activity: activityOn(ctx) }));
}

/** MCP en el formato de OpenCode (también el de Kilo Code). */
function opencodeMcp(mcps) {
  const out = {};
  for (const s of mcps) {
    out[s.name] = s.url
      ? { type: 'remote', url: s.url, enabled: true, ...(s.headers ? { headers: s.headers } : {}) }
      : { type: 'local', command: [s.command, ...(s.args || [])], enabled: true, ...(s.env ? { environment: s.env } : {}) };
  }
  return out;
}

/**
 * El plugin de OpenCode: los hooks del proyecto (que lanzan su orden) y el registro de actividad, que escribe la
 * línea desde dentro de OpenCode, sin lanzar ningún proceso.
 */
function opencodeHooksPlugin(hooks, { activity = false } = {}) {
  const spec = hooks.map((h) => ({ name: h.name, event: h.event, matcher: h.matcher ? mapMatcher(h.matcher, 'opencode') : null, command: h.commands?.opencode || h.command }));
  // OpenCode 2 pone los datos del evento en .data; OpenCode 1, en .properties.
  const sid = (e) => `(${e}?.data || ${e}?.properties || {}).sessionID || (${e}?.data || ${e}?.properties || {}).info?.id`;
  return `// Generado por necodemicon: ${activity ? 'registro de actividad y ' : ''}hooks declarados en el manifiesto.
// Compatible con OpenCode 2 (default { id, setup }) y OpenCode 1 (server() con los hooks v1).
import { execSync } from 'node:child_process';
${activity ? `import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
${INLINE_WRITER.trim()}` : `const activity = () => {};
const argTarget = () => undefined;
const cut = (s) => s;`}
const HOOKS = ${JSON.stringify(spec, null, 2)};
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
  const session = ${sid('event')};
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
`;
}

/* ---------- Codex CLI ---------- */
function genCodex(ctx) {
  // Codex no tiene comandos de proyecto: los prompts se exponen como skills.
  sharedSkills(ctx);
  // Los agentes se describen en AGENTS.md (sección añadida por install) y en ficheros de rol.
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    ctx.write(`.codex/agents/${r.name}.md`, withFrontmatter({ name: r.name, description: r.description }, agentBody(r)));
  }
  const mcps = mcpList(ctx);
  let toml = '# Generado por necodemicon. Codex solo carga este fichero si el proyecto es de confianza.\n';
  const cp = codexPermissions(ctx.perms || resolvePermissions(null), ctx.warn);
  // Las claves de primer nivel van antes de las tablas; [sandbox_workspace_write] va al final.
  const [cpTop, cpTable = ''] = cp.split(/\n\n(?=\[)/);
  if (cpTop) toml += `${cpTop}\n`;
  for (const s of mcps) {
    toml += `\n[mcp_servers.${JSON.stringify(s.name)}]\n`;
    if (s.url) toml += `url = ${tomlString(s.url)}\n`;
    else {
      toml += `command = ${tomlString(s.command)}\n`;
      toml += `args = [${(s.args || []).map(tomlString).join(', ')}]\n`;
      if (s.env) toml += `env = { ${Object.entries(s.env).map(([k, v]) => `${JSON.stringify(k)} = ${tomlString(v)}`).join(', ')} }\n`;
    }
  }
  if (cpTable) toml += `\n${cpTable}\n`;
  if (mcps.length || cp) ctx.write('.codex/config.toml', toml);
  if (hookList(ctx).length) ctx.warn('[codex] los hooks no se generan para Codex CLI');
}

/* ---------- Gemini CLI ---------- */
function genGemini(ctx) {
  ctx.write('GEMINI.md', `# ${ctx.m.name}\n\n@./AGENTS.md\n`);
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    ctx.write(`.gemini/agents/${r.name}.md`, withFrontmatter({ name: r.name, description: r.description, ...(r.data?.gemini || {}) }, agentBody(r)));
  }
  for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.gemini/skills');
  for (const s of memorySkills(ctx)) copySkill(ctx, s, '.gemini/skills');
  for (const p of allPrompts(ctx)) {
    const body = (p.body || '').replace(/\$ARGUMENTS/g, '{{args}}');
    ctx.write(`.gemini/commands/${p.name}.toml`, `description = ${tomlString(p.description || p.name)}\nprompt = ${tomlMultiline(body.endsWith('\n') ? body : body + '\n')}\n`);
  }
  const settings = {};
  const mcps = mcpList(ctx);
  if (mcps.length) {
    settings.mcpServers = {};
    for (const s of mcps) {
      settings.mcpServers[s.name] = s.url
        ? { [s.transport === 'sse' ? 'url' : 'httpUrl']: s.url, ...(s.headers ? { headers: s.headers } : {}) }
        : { command: s.command, args: s.args || [], ...(s.env ? { env: s.env } : {}) };
    }
  }
  const hooks = jsonHooks(ctx, 'gemini');
  if (Object.keys(hooks).length) settings.hooks = hooks;
  const extra = extraDirs(ctx);
  if (extra.length) settings.context = { includeDirectories: extra };
  const gp = geminiPermissions(ctx.perms || resolvePermissions(null), ctx.warn);
  if (gp.tools) settings.tools = gp.tools;
  if (gp.mcp) settings.mcp = gp.mcp;
  if (Object.keys(settings).length) ctx.write('.gemini/settings.json', JSON.stringify(settings, null, 2) + '\n');
}

/* ---------- Qwen Code (derivado de Gemini CLI: QWEN.md y .qwen/) ---------- */
function genQwen(ctx) {
  ctx.write('QWEN.md', `# ${ctx.m.name}\n\n@./AGENTS.md\n`);
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    ctx.write(`.qwen/agents/${r.name}.md`, withFrontmatter({ name: r.name, description: r.description, ...(r.data?.qwen || {}) }, agentBody(r)));
  }
  for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.qwen/skills');
  for (const s of memorySkills(ctx)) copySkill(ctx, s, '.qwen/skills');
  for (const p of allPrompts(ctx)) {
    const body = (p.body || '').replace(/\$ARGUMENTS/g, '{{args}}');
    ctx.write(`.qwen/commands/${p.name}.toml`, `description = ${tomlString(p.description || p.name)}\nprompt = ${tomlMultiline(body.endsWith('\n') ? body : body + '\n')}\n`);
  }
  const settings = {};
  const mcps = mcpList(ctx);
  if (mcps.length) {
    settings.mcpServers = {};
    for (const s of mcps) {
      settings.mcpServers[s.name] = s.url
        ? { [s.transport === 'sse' ? 'url' : 'httpUrl']: s.url, ...(s.headers ? { headers: s.headers } : {}) }
        : { command: s.command, args: s.args || [], ...(s.env ? { env: s.env } : {}) };
    }
  }
  const extra = extraDirs(ctx);
  if (extra.length) settings.context = { includeDirectories: extra };
  const qp = geminiPermissions(ctx.perms || resolvePermissions(null), ctx.warn, { qwen: true });
  if (qp.tools) settings.tools = qp.tools;
  if (qp.mcp) settings.mcp = qp.mcp;
  if (Object.keys(settings).length) ctx.write('.qwen/settings.json', JSON.stringify(settings, null, 2) + '\n');
  if (hookList(ctx).length) ctx.warn('[qwen] los hooks no se generan para Qwen Code');
}

export function launchCommand(id) { return ASSISTANTS[id]?.command; }
export { path };

/* ---------- GitHub Copilot (VS Code y Copilot CLI) ---------- */
function genCopilot(ctx) {
  // Copilot lee AGENTS.md; este fichero solo apunta a él para no duplicar tokens.
  ctx.write('.github/copilot-instructions.md', `# ${ctx.m.name}\n\nSigue las instrucciones de [AGENTS.md](../AGENTS.md).\n`);
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    ctx.write(`.github/agents/${r.name}.agent.md`, withFrontmatter({ name: r.name, description: r.description, ...(r.data?.copilot || {}) }, agentBody(r)));
  }
  // Copilot también lee .claude/skills: si Claude está activo no se duplican.
  if (!ctx.m.assistants.includes('claude')) {
    for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.github/skills');
    for (const s of memorySkills(ctx)) copySkill(ctx, s, '.github/skills');
  }
  for (const p of allPrompts(ctx)) {
    const body = (p.body || '').replace(/\$ARGUMENTS/g, '${input:args}');
    ctx.write(`.github/prompts/${p.name}.prompt.md`, withFrontmatter({ description: p.description, 'argument-hint': p.data?.['argument-hint'] }, body));
  }
  const mcps = mcpList(ctx);
  if (mcps.length) {
    const vscode = {}, cli = {};
    for (const s of mcps) {
      if (s.url) {
        const remote = { type: s.transport === 'sse' ? 'sse' : 'http', url: s.url, ...(s.headers ? { headers: s.headers } : {}) };
        vscode[s.name] = remote;
        cli[s.name] = { ...remote, tools: ['*'] };
      } else {
        const local = { command: s.command, args: s.args || [], ...(s.env ? { env: s.env } : {}) };
        vscode[s.name] = { type: 'stdio', ...local };
        cli[s.name] = { type: 'local', ...local, tools: ['*'] };
      }
    }
    ctx.write('.vscode/mcp.json', JSON.stringify({ servers: vscode }, null, 2) + '\n');
    ctx.write('.copilot/mcp-config.json', JSON.stringify({ mcpServers: cli }, null, 2) + '\n');
  }
  const ca = copilotArgs(ctx.perms || resolvePermissions(null), ctx.warn);
  if (ca.length) ctx.write('.copilot/neco-permissions.json', JSON.stringify({ args: ca }, null, 2) + '\n');
  if (hookList(ctx).length) ctx.warn('[copilot] los hooks no se generan para GitHub Copilot');
}

/* ---------- Grok Build (xAI; incluye el antiguo Cursor CLI): AGENTS.md y .grok/ ---------- */
function genGrok(ctx) {
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    ctx.write(`.grok/agents/${r.name}.md`, withFrontmatter({ name: r.name, description: r.description, ...(r.data?.grok || {}) }, agentBody(r)));
  }
  for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.grok/skills');
  for (const s of memorySkills(ctx)) copySkill(ctx, s, '.grok/skills');
  // Sus comandos son las skills con `user-invocable`: /prompt-<nombre> seguido de los datos.
  for (const p of allPrompts(ctx)) {
    const s = promptSkill(p);
    ctx.write(`.grok/skills/${s.name}/SKILL.md`, withFrontmatter({ name: s.name, description: s.description, 'user-invocable': true }, s.body));
  }
  const gp = grokPermissions(ctx.perms || resolvePermissions(null), { deny: SECRET_DENY });
  let toml = '# Generado por necodemicon. Grok Build solo lo carga si confías en la carpeta.\n';
  if (gp.permission) {
    toml += '\n[permission]\n';
    for (const k of ['allow', 'ask', 'deny']) if (gp.permission[k]) toml += `${k} = ${tomlList(gp.permission[k])}\n`;
  }
  if (gp.mode) toml += `\n[ui]\npermission_mode = ${tomlString(gp.mode)}\n`;
  for (const s of mcpList(ctx)) {
    toml += `\n[mcp_servers.${JSON.stringify(s.name)}]\n`;
    if (s.url) toml += `url = ${tomlString(s.url)}\n${s.headers ? `headers = ${tomlInline(s.headers)}\n` : ''}`;
    else toml += `command = ${tomlString(s.command)}\nargs = ${tomlList(s.args || [])}\n${s.env ? `env = ${tomlInline(s.env)}\n` : ''}`;
    toml += 'enabled = true\n';
  }
  ctx.write('.grok/config.toml', toml);
  // Grok Build pide confiar en los hooks del proyecto la primera vez (/hooks-trust).
  const hooks = jsonHooks(ctx, 'grok');
  if (Object.keys(hooks).length) ctx.write('.grok/hooks/necodemicon.json', JSON.stringify({ hooks }, null, 2) + '\n');
}

/* ---------- Kilo Code (derivado de OpenCode): kilo.json y .kilo/ ---------- */
function genKilo(ctx) {
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    const ap = agentPerms(ctx, r);
    const op = ap ? opencodePermissions(ap, ctx.warn, 'kilo') : null;
    ctx.write(`.kilo/agents/${r.name}.md`, withFrontmatter({ description: r.description, mode: r.data?.mode || 'subagent', ...pick(r.data, 'model', 'color'), ...(op?.permission ? { permission: op.permission } : {}), ...(r.data?.kilo || {}) }, agentBody(r)));
  }
  sharedSkills(ctx);
  for (const p of allPrompts(ctx)) {
    ctx.write(`.kilo/commands/${p.name}.md`, withFrontmatter({ description: p.description, ...pick(p.data, 'agent', 'model') }, p.body || ''));
  }
  const cfg = { $schema: 'https://app.kilo.ai/config.json' };
  const mcps = mcpList(ctx);
  if (mcps.length) cfg.mcp = opencodeMcp(mcps);
  const op = opencodePermissions(ctx.perms || resolvePermissions(null), ctx.warn, 'kilo');
  // En Kilo las herramientas de un MCP también son permisos ({servidor}_{herramienta}).
  const mcpDeny = Object.fromEntries(Object.keys(op.tools || {}).map((k) => [k, 'deny']));
  if (op.permission || Object.keys(mcpDeny).length) cfg.permission = { ...op.permission, ...mcpDeny };
  if (ctx.up) cfg.permission = { ...cfg.permission, external_directory: { [`${ctx.root.split(path.sep).join('/')}/**`]: 'allow' } };
  ctx.write('kilo.json', JSON.stringify(cfg, null, 2) + '\n');
  if (hookList(ctx).length) ctx.warn('[kilo] los hooks no se generan para Kilo Code');
}

/* ---------- Kiro CLI: AGENTS.md y .kiro/ ---------- */
function genKiro(ctx) {
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    // Los agentes de Kiro no cargan AGENTS.md por su cuenta: se les pasa como recurso.
    ctx.write(`.kiro/agents/${r.name}.json`, JSON.stringify({ name: r.name, description: r.description, prompt: agentBody(r), tools: ['*'], includeMcpJson: true, resources: ['file://AGENTS.md'], ...(r.data?.kiro || {}) }, null, 2) + '\n');
  }
  for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.kiro/skills');
  for (const s of memorySkills(ctx)) copySkill(ctx, s, '.kiro/skills');
  // Los prompts de Kiro admiten $ARGUMENTS tal cual: /nombre seguido de los datos.
  for (const p of allPrompts(ctx)) ctx.write(`.kiro/prompts/${p.name}.md`, p.body || '');
  const mcps = mcpList(ctx);
  if (mcps.length) ctx.write('.kiro/settings/mcp.json', JSON.stringify({ mcpServers: mcpServers(mcps, { disabled: true }) }, null, 2) + '\n');
  const p = ctx.perms || resolvePermissions(null);
  if (p.profile === 'open') ctx.write('.kiro/neco-permissions.json', JSON.stringify({ args: ['--trust-all-tools'] }, null, 2) + '\n');
  if (p.allow.length || p.deny.length) ctx.warn('[kiro] Kiro CLI no admite reglas allow/deny desde el proyecto: solo se aplica el perfil');
  const TRIGGER = { 'pre-tool': 'PreToolUse', stop: 'Stop' };
  const hooks = [];
  for (const h of hookList(ctx)) {
    const cmd = h.commands?.kiro || h.command;
    if (!TRIGGER[h.event] || h.matcher) { ctx.warn(`[kiro] hook no soportado en Kiro CLI: ${h.name} (${h.event}${h.matcher ? `, ${h.matcher}` : ''})`); continue; }
    if (cmd) hooks.push({ name: h.name, trigger: TRIGGER[h.event], action: { type: 'command', command: cmd } });
  }
  if (hooks.length) ctx.write('.kiro/hooks/necodemicon.json', JSON.stringify({ version: 'v1', hooks }, null, 2) + '\n');
}

/* ---------- Kimi Code (Moonshot AI): AGENTS.md, .kimi-code/ y .agents/skills/ ---------- */
function genKimi(ctx) {
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    ctx.write(`.kimi-code/agents/${r.name}.md`, withFrontmatter({ name: r.name, description: r.description || r.name, ...(r.data?.kimi || {}) }, agentBody(r)));
  }
  sharedSkills(ctx);
  const mcps = mcpList(ctx);
  if (mcps.length) ctx.write('.kimi-code/mcp.json', JSON.stringify({ mcpServers: mcpServers(mcps, { sse: true }) }, null, 2) + '\n');
  const p = ctx.perms || resolvePermissions(null);
  if (p.profile === 'open') ctx.write('.kimi-code/neco-permissions.json', JSON.stringify({ args: ['--yolo'] }, null, 2) + '\n');
  if (p.allow.length || p.deny.length) ctx.warn('[kimi] Kimi Code no admite reglas allow/deny desde el proyecto: solo se aplica el perfil');
  if (hookList(ctx).length) ctx.warn('[kimi] los hooks no se generan para Kimi Code');
}

/* ---------- Mistral Vibe: AGENTS.md, .vibe/config.toml y .agents/skills/ ---------- */
function genVibe(ctx) {
  roleFiles(ctx);
  sharedSkills(ctx);
  const vp = vibePermissions(ctx.perms || resolvePermissions(null), ctx.warn);
  // Las claves de primer nivel van antes de cualquier tabla.
  let toml = '# Generado por necodemicon. Mistral Vibe solo lo carga si confías en la carpeta.\n';
  if (vp.policy) toml += `default_approval_policy = ${tomlString(vp.policy)}\n`;
  if (vp.disabled.length) toml += `disabled_tools = ${tomlList(vp.disabled)}\n`;
  if (vp.bash) {
    toml += '\n[tools.bash]\n';
    for (const [k, v] of Object.entries(vp.bash)) toml += `${k} = ${Array.isArray(v) ? tomlList(v) : tomlString(v)}\n`;
  }
  for (const s of mcpList(ctx)) {
    toml += `\n[[mcp_servers]]\nname = ${tomlString(s.name)}\n`;
    if (s.url) {
      toml += `transport = ${tomlString(s.transport === 'sse' ? 'http' : 'streamable-http')}\nurl = ${tomlString(s.url)}\n`;
      if (s.headers) toml += `\n[mcp_servers.auth]\ntype = "static"\nheaders = ${tomlInline(s.headers)}\n`;
    } else {
      toml += `transport = "stdio"\ncommand = ${tomlString(s.command)}\nargs = ${tomlList(s.args || [])}\n${s.env ? `env = ${tomlInline(s.env)}\n` : ''}`;
    }
  }
  ctx.write('.vibe/config.toml', toml);
  if (hookList(ctx).length) ctx.warn('[vibe] los hooks no se generan para Mistral Vibe');
}

/* ---------- Muse Code (Meta): AGENTS.md, .agents/agents/ y .agents/skills/ ---------- */
function genMuse(ctx) {
  for (const r of ctx.resources.agents.filter((a) => !a.missing)) {
    ctx.write(`.agents/agents/${r.name}.md`, withFrontmatter({ name: r.name, description: r.description, ...(r.data?.muse || {}) }, agentBody(r)));
  }
  sharedSkills(ctx);
  if (mcpList(ctx).length) ctx.warn('[muse] Muse Code solo lee los MCP de ~/.config/muse/settings.json: añádelos allí (Necodemicon no toca tu carpeta personal)');
  const p = ctx.perms || resolvePermissions(null);
  if (p.profile === 'open') ctx.write('.muse/neco-permissions.json', JSON.stringify({ args: ['--disable-approval'] }, null, 2) + '\n');
  if (p.allow.length || p.deny.length) ctx.warn('[muse] Muse Code no admite reglas allow/deny desde el proyecto: solo se aplica el perfil');
  if (hookList(ctx).length) ctx.warn('[muse] los hooks no se generan para Muse Code');
}

/* ---------- OpenHarness (HKUDS): CLAUDE.md y .agents/skills/ ---------- */
function genOpenharness(ctx) {
  // Lee CLAUDE.md: si Claude Code no lo genera ya, se escribe uno que remite a AGENTS.md.
  if (!ctx.m.assistants.includes('claude')) ctx.write('CLAUDE.md', `# ${ctx.m.name}\n\nLas instrucciones del proyecto están en AGENTS.md: léelo entero antes de empezar.\n\n@AGENTS.md\n`);
  roleFiles(ctx);
  sharedSkills(ctx);
  const p = ctx.perms || resolvePermissions(null);
  if (p.profile === 'open') ctx.write('.openharness/neco-permissions.json', JSON.stringify({ args: ['--permission-mode', 'auto'] }, null, 2) + '\n');
  if (p.allow.length || p.deny.length) ctx.warn('[openharness] OpenHarness no admite reglas allow/deny desde el proyecto: solo se aplica el perfil');
  if (mcpList(ctx).length) ctx.warn('[openharness] OpenHarness no documenta el formato de sus MCP: no se generan');
  if (hookList(ctx).length) ctx.warn('[openharness] los hooks no se generan para OpenHarness');
}
