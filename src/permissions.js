// Perfiles de seguridad para los agentes: se declaran una vez en el manifiesto y se traducen a cada asistente.
//
//   permissions:
//     profile: standard          # strict (pregunta antes de editar, ejecutar o ir a la web) | standard | open (no pregunta)
//     allow: ["shell:npm test", web]
//     deny:  ["shell:rm -rf", "mcp:stripe", "edit:.github/**"]
//
// Cada regla es <herramienta>[:<patrón>], con herramienta shell | edit | read | web | mcp.
// Un agente puede sobrescribirlo con `permissions:` en su frontmatter (Claude Code y OpenCode).
// Lo que un asistente no puede expresar se avisa al instalar, como los hooks.

export const PROFILES = ['strict', 'standard', 'open'];
const TOOLS = ['shell', 'edit', 'read', 'web', 'mcp'];

export function parseRule(r) {
  const s = String(r).trim();
  const i = s.indexOf(':');
  const tool = (i < 0 ? s : s.slice(0, i)).toLowerCase();
  const pattern = i < 0 ? null : s.slice(i + 1).trim() || null;
  if (!TOOLS.includes(tool)) throw new Error(`Regla de permisos desconocida: «${s}» (usa ${TOOLS.join(', ')}, con «:patrón» opcional)`);
  return { tool, pattern };
}

/** Permisos normalizados: { profile, allow: [{tool, pattern}], deny: [...] }. */
export function resolvePermissions(p, onWarn = () => {}) {
  const raw = typeof p === 'string' ? { profile: p } : (p || {});
  let profile = raw.profile || 'standard';
  if (!PROFILES.includes(profile)) { onWarn(`Perfil de permisos desconocido: ${profile} (se usa standard)`); profile = 'standard'; }
  const rules = (list) => [].concat(list || []).flatMap((r) => { try { return [parseRule(r)]; } catch (e) { onWarn(e.message); return []; } });
  return { profile, allow: rules(raw.allow), deny: rules(raw.deny) };
}

export const isDefault = (p) => p.profile === 'standard' && !p.allow.length && !p.deny.length;

/* ---------- Claude Code: settings.permissions ---------- */
function claudeRule({ tool, pattern }) {
  switch (tool) {
    // Claude compara por prefijo con «:*» (Bash(npm test:*)).
    case 'shell': return [pattern ? `Bash(${/[*:]/.test(pattern) ? pattern : `${pattern}:*`})` : 'Bash'];
    case 'edit': return pattern ? [`Edit(${pattern})`, `Write(${pattern})`] : ['Edit', 'Write'];
    case 'read': return [pattern ? `Read(${pattern})` : 'Read'];
    case 'web': return pattern ? [`WebFetch(domain:${pattern})`] : ['WebFetch', 'WebSearch'];
    case 'mcp': return [pattern ? `mcp__${pattern}` : 'mcp__*'];
    default: return [];
  }
}
export function claudePermissions(p) {
  const out = { allow: [], deny: [], ask: [] };
  if (p.profile === 'strict') out.ask.push('Bash', 'Edit', 'Write', 'WebFetch', 'WebSearch');
  if (p.profile === 'open') { out.defaultMode = 'acceptEdits'; out.allow.push('Bash', 'WebFetch', 'WebSearch', 'mcp__*'); }
  for (const r of p.allow) out.allow.push(...claudeRule(r));
  for (const r of p.deny) out.deny.push(...claudeRule(r));
  out.allow = out.allow.filter((x) => !out.deny.includes(x));
  out.ask = out.ask.filter((x) => !out.deny.includes(x) && !out.allow.includes(x));
  for (const k of ['allow', 'deny', 'ask']) { out[k] = [...new Set(out[k])]; if (!out[k].length) delete out[k]; }
  return out;
}
/** Frontmatter de un subagente de Claude Code. */
export function claudeAgentPermissions(p) {
  const out = {};
  if (p.profile === 'open') out.permissionMode = 'acceptEdits';
  if (p.profile === 'strict') out.permissionMode = 'default';
  const deny = p.deny.flatMap(claudeRule);
  if (deny.length) out.disallowedTools = deny.join(', ');
  return out;
}

/* ---------- OpenCode: permission en opencode.json o en el frontmatter del agente ---------- */
export function opencodePermissions(p, warn = () => {}, tag = 'opencode') {
  const base = { strict: 'ask', standard: null, open: 'allow' }[p.profile];
  const out = {};
  if (base) { out.edit = base; out.bash = base; out.webfetch = base; }
  const bash = {};
  const tools = {};
  for (const [list, val] of [[p.allow, 'allow'], [p.deny, 'deny']]) {
    for (const r of list) {
      if (r.tool === 'shell') { if (r.pattern) bash[r.pattern.includes('*') ? r.pattern : `${r.pattern}*`] = val; else out.bash = val; }
      else if (r.tool === 'edit') { if (r.pattern) warn(`[${tag}] los permisos de edición no admiten patrón (${r.pattern}): se aplica a toda edición`); out.edit = val; }
      else if (r.tool === 'web') out.webfetch = val;
      else if (r.tool === 'mcp') { if (val === 'deny') tools[`${r.pattern || '*'}_*`] = false; }
      else if (r.tool === 'read') warn(`[${tag}] no hay permiso de lectura: la regla «read» se ignora`);
    }
  }
  if (Object.keys(bash).length) out.bash = { '*': typeof out.bash === 'string' ? out.bash : 'ask', ...bash };
  return { permission: Object.keys(out).length ? out : null, tools: Object.keys(tools).length ? tools : null };
}

/* ---------- Codex CLI: approval_policy y sandbox_mode ---------- */
export function codexPermissions(p, warn = () => {}) {
  const lines = [];
  if (p.profile === 'strict') lines.push('approval_policy = "untrusted"', 'sandbox_mode = "read-only"');
  if (p.profile === 'open') {
    lines.push('approval_policy = "never"', 'sandbox_mode = "workspace-write"');
    if (!p.deny.some((r) => r.tool === 'web')) lines.push('', '[sandbox_workspace_write]', 'network_access = true');
  }
  if (p.allow.length || p.deny.length) warn('[codex] Codex no admite reglas allow/deny por herramienta: solo se aplica el perfil');
  return lines.join('\n');
}

/* ---------- Gemini CLI y Qwen Code (derivado de Gemini): tools.exclude / tools.allowed ---------- */
const GEMINI = { shell: ['run_shell_command'], edit: ['write_file', 'replace'], read: ['read_file', 'read_many_files'], web: ['web_fetch', 'google_web_search'] };
// Qwen Code cambia el nombre de algunas herramientas: replace → edit y google_web_search → web_search.
const QWEN = { shell: ['run_shell_command'], edit: ['write_file', 'edit'], read: ['read_file', 'read_many_files'], web: ['web_fetch', 'web_search'] };
export function geminiPermissions(p, warn = () => {}, { qwen = false } = {}) {
  const T = qwen ? QWEN : GEMINI, tag = qwen ? 'qwen' : 'gemini';
  const tools = {}, mcp = {};
  const name = (r) => (r.tool === 'shell' && r.pattern ? [`run_shell_command(${r.pattern})`] : T[r.tool] || []);
  const allowed = [], exclude = [], mcpExcluded = [];
  if (p.profile === 'open') allowed.push('run_shell_command', ...T.edit, 'web_fetch');
  for (const r of p.allow) { if (r.tool === 'mcp') continue; if (r.pattern && r.tool !== 'shell') warn(`[${tag}] «${r.tool}:${r.pattern}»: el patrón solo se admite en shell`); allowed.push(...name(r)); }
  for (const r of p.deny) {
    if (r.tool === 'mcp') { if (r.pattern) mcpExcluded.push(r.pattern); else warn(`[${tag}] «mcp» sin nombre no se puede denegar`); continue; }
    if (r.pattern && r.tool !== 'shell') { warn(`[${tag}] «${r.tool}:${r.pattern}»: el patrón solo se admite en shell; se omite`); continue; }
    exclude.push(...name(r));
  }
  if (p.profile === 'strict') warn(`[${tag}] perfil strict: ${qwen ? 'Qwen Code' : 'Gemini CLI'} ya pide confirmación por defecto`);
  if (allowed.length) tools.allowed = [...new Set(allowed)].filter((x) => !exclude.includes(x));
  if (exclude.length) tools.exclude = [...new Set(exclude)];
  if (mcpExcluded.length) mcp.excluded = mcpExcluded;
  return { tools: Object.keys(tools).length ? tools : null, mcp: Object.keys(mcp).length ? mcp : null };
}

/* ---------- GitHub Copilot CLI: --allow-tool / --deny-tool al lanzarlo ---------- */
export function copilotArgs(p, warn = () => {}) {
  const tool = (r) => {
    if (r.tool === 'shell') return r.pattern ? `shell(${r.pattern})` : 'shell';
    if (r.tool === 'edit') return 'write';
    if (r.tool === 'mcp') return r.pattern || null;
    warn(`[copilot] la regla «${r.tool}» no tiene equivalente`);
    return null;
  };
  const args = [];
  if (p.profile === 'open') args.push('--allow-all-tools');
  for (const r of p.allow) { const t = tool(r); if (t) args.push('--allow-tool', t); }
  for (const r of p.deny) { const t = tool(r); if (t) args.push('--deny-tool', t); }
  return args;
}

/* ---------- Grok Build: [permission] en .grok/config.toml, con reglas al estilo de Claude Code ---------- */
function grokRule({ tool, pattern }) {
  switch (tool) {
    case 'shell': return [pattern ? `Bash(${pattern.includes('*') ? pattern : `${pattern}*`})` : 'Bash'];
    case 'edit': return pattern ? [`Edit(${pattern})`, `Write(${pattern})`] : ['Edit', 'Write'];
    case 'read': return [pattern ? `Read(${pattern})` : 'Read'];
    case 'web': return pattern ? [`WebFetch(domain:${pattern})`] : ['WebFetch', 'WebSearch'];
    case 'mcp': return [pattern ? `MCPTool(${pattern}__*)` : 'MCPTool'];
    default: return [];
  }
}
/** → { permission: { allow, ask, deny } | null, mode: '[ui] permission_mode' | null } */
export function grokPermissions(p, { deny = [] } = {}) {
  const out = { allow: [], ask: [], deny: [...deny] };
  if (p.profile === 'strict') out.ask.push('Bash', 'Edit', 'Write', 'WebFetch', 'WebSearch');
  for (const r of p.allow) out.allow.push(...grokRule(r));
  for (const r of p.deny) out.deny.push(...grokRule(r));
  out.allow = out.allow.filter((x) => !out.deny.includes(x));
  out.ask = out.ask.filter((x) => !out.deny.includes(x) && !out.allow.includes(x));
  for (const k of Object.keys(out)) { out[k] = [...new Set(out[k])]; if (!out[k].length) delete out[k]; }
  return { permission: Object.keys(out).length ? out : null, mode: p.profile === 'open' ? 'always-approve' : null };
}

/* ---------- Mistral Vibe: default_approval_policy, disabled_tools y [tools.bash] ---------- */
export function vibePermissions(p, warn = () => {}) {
  const out = { policy: { strict: 'ask', standard: null, open: 'auto-approve' }[p.profile], disabled: [], bash: null };
  const bash = {};
  for (const [list, allow] of [[p.allow, true], [p.deny, false]]) {
    for (const r of list) {
      if (r.tool === 'shell' && !r.pattern) bash.permission = allow ? 'always' : 'never';
      // allowlist_extra se suma a la lista de serie; no hay una forma documentada de añadir prohibidos sin sustituirla.
      else if (r.tool === 'shell' && allow) (bash.allowlist_extra ||= []).push(r.pattern);
      else if (r.tool === 'edit' && !allow && !r.pattern) out.disabled.push('edit', 'write_file');
      else warn(`[vibe] la regla «${r.tool}${r.pattern ? `:${r.pattern}` : ''}» no tiene equivalente en Mistral Vibe`);
    }
  }
  if (Object.keys(bash).length) out.bash = bash;
  return out;
}
