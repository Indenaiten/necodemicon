// Generadores por asistente. Cada uno recibe el contexto resuelto y escribe
// sus ficheros en el runtime mediante ctx.write(rel, contenido).
import fs from 'node:fs';
import path from 'node:path';
import { withFrontmatter, tomlString, tomlMultiline } from './util.js';
import { placeholders } from './secrets.js';
import { findProjectRoot } from './manifest.js';
import { resolvePermissions, claudePermissions, claudeAgentPermissions, opencodePermissions, codexPermissions, geminiPermissions, copilotArgs } from './permissions.js';

/** Permisos de un agente (frontmatter `permissions:`), o null. */
const agentPerms = (ctx, r) => (r.data?.permissions ? resolvePermissions(r.data.permissions, ctx.warn) : null);

const SECRET_DENY = ['Read(**/.env)', 'Read(**/.env.*)', 'Read(~/.necodemicon/secrets/**)', 'Bash(cat ~/.necodemicon/secrets*)'];

const HOOK_EVENTS = {
  claude: { 'session-start': 'SessionStart', 'pre-tool': 'PreToolUse', 'post-tool': 'PostToolUse', 'prompt-submit': 'UserPromptSubmit', stop: 'Stop' },
  gemini: { 'session-start': 'SessionStart', 'pre-tool': 'BeforeTool', 'post-tool': 'AfterTool', 'prompt-submit': 'BeforeAgent', stop: 'AfterAgent' },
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
      ...(() => { try { return JSON.parse(fs.readFileSync(path.join(rt, '.copilot', 'neco-permissions.json'), 'utf8')).args || []; } catch { return []; } })(),
    ],
  },
};

/** Codex y Copilot solo escriben en la carpeta donde arrancan: se les añade la del proyecto. */
function addProjectDir(rt) {
  const root = findProjectRoot(rt);
  const up = root ? path.relative(rt, root).split(path.sep).join('/') : '';
  return up ? ['--add-dir', up] : [];
}

/** Comando y argumentos para lanzar un asistente en el runtime. */
export function launchSpec(id, rt) {
  const a = ASSISTANTS[id];
  return { command: a.command, args: a.launchArgs ? a.launchArgs(rt) : [] };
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

function hookList(ctx) { return ctx.resources.hooks.filter((h) => !h.missing).map((h) => ({ name: h.name, ...h.data })); }

function mcpList(ctx) {
  // En Windows «neco» es un .cmd: los asistentes necesitan lanzarlo a través de cmd.
  const win = (d) => (process.platform === 'win32' && d.command === 'neco' ? { ...d, command: 'cmd', args: ['/c', 'neco', ...(d.args || [])] } : d);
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
  for (const h of hookList(ctx)) {
    const ev = map[h.event];
    if (!ev) { ctx.warn(`[${assistant}] evento de hook no soportado: ${h.event} (${h.name})`); continue; }
    const cmd = (h.commands?.[assistant]) || h.command;
    if (!cmd) continue;
    (out[ev] ||= []).push({ ...(h.matcher ? { matcher: mapMatcher(h.matcher, assistant) } : {}), hooks: [{ type: 'command', command: cmd, ...(h.timeout ? { timeout: h.timeout } : {}) }] });
  }
  return out;
}

const TOOL_NAMES = {
  claude: { shell: 'Bash', edit: 'Edit|Write|MultiEdit', read: 'Read' },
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
  // OpenCode también lee .agents/skills: si Codex está activo, se comparten.
  if (!ctx.m.assistants.includes('codex')) {
    for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.opencode/skills');
    for (const s of memorySkills(ctx)) copySkill(ctx, s, '.opencode/skills');
  }
  for (const p of allPrompts(ctx)) {
    ctx.write(`.opencode/commands/${p.name}.md`, withFrontmatter({ description: p.description, ...pick(p.data, 'agent', 'model') }, p.body || ''));
  }
  const cfg = { $schema: 'https://opencode.ai/config.json' };
  const mcps = mcpList(ctx);
  if (mcps.length) {
    cfg.mcp = {};
    for (const s of mcps) {
      cfg.mcp[s.name] = s.url
        ? { type: 'remote', url: s.url, enabled: true, ...(s.headers ? { headers: s.headers } : {}) }
        : { type: 'local', command: [s.command, ...(s.args || [])], enabled: true, ...(s.env ? { environment: s.env } : {}) };
    }
  }
  const op = opencodePermissions(ctx.perms || resolvePermissions(null), ctx.warn);
  if (op.permission) cfg.permission = op.permission;
  // Leer y escribir en el proyecto no es «salir» de él; editar y ejecutar siguen pidiendo lo que diga el perfil.
  if (ctx.up) cfg.permission = { ...cfg.permission, external_directory: { [`${ctx.root.split(path.sep).join('/')}/**`]: 'allow' } };
  if (op.tools) cfg.tools = op.tools;
  ctx.write('opencode.json', JSON.stringify(cfg, null, 2) + '\n');
  const hooks = hookList(ctx);
  if (hooks.length) ctx.write('.opencode/plugins/neco-hooks.js', opencodeHooksPlugin(hooks));
}

function opencodeHooksPlugin(hooks) {
  const spec = hooks.map((h) => ({ name: h.name, event: h.event, matcher: h.matcher ? mapMatcher(h.matcher, 'opencode') : null, command: h.commands?.opencode || h.command }));
  return `// Generado por necodemicon: hooks declarados en el manifiesto.
// Compatible con OpenCode 2 (default { id, setup }) y OpenCode 1 (server() con los hooks v1).
import { execSync } from 'node:child_process';
const HOOKS = ${JSON.stringify(spec, null, 2)};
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
`;
}

/* ---------- Codex CLI ---------- */
function genCodex(ctx) {
  for (const r of ctx.resources.skills.filter((s) => !s.missing)) copySkill(ctx, r, '.agents/skills');
  for (const s of memorySkills(ctx)) copySkill(ctx, s, '.agents/skills');
  // Codex no tiene comandos de proyecto: los prompts se exponen como skills.
  for (const p of allPrompts(ctx)) {
    copySkill(ctx, { name: `prompt-${p.name}`, description: p.description, body: p.body.replace(/\$ARGUMENTS/g, '(lo que indique el usuario)') }, '.agents/skills');
  }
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
