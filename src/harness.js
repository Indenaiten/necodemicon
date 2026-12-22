// Harnesses de IA (Claude Code, OpenCode, Codex, Gemini CLI, Copilot, Grok Build…): detectarlos, instalarlos, saber su
// versión y, para OpenCode, servir su interfaz web (`opencode serve`) para usarla en el dashboard.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { NecoError, exists, whichAll } from './util.js';
import { readHomeJson, writeHomeJson } from './home.js';
import { ASSISTANTS } from './assistants.js';
import { track } from './tasks.js';

const win = process.platform === 'win32';

// Instalador de uv (el gestor de Python con el que se instala Mistral Vibe en Windows) si no está, y su carpeta en el PATH.
const UV = 'if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { irm https://astral.sh/uv/install.ps1 | iex; $env:Path = "$env:USERPROFILE\\.local\\bin;$env:Path" }';

/**
 * Cómo se instala y actualiza cada harness: con npm (`npm`) o con su instalador oficial (`install`/`update`/`uninstall`,
 * con `win` en PowerShell y `unix` en sh). Con qué comando se conecta la cuenta (los que no tienen uno la piden al
 * abrirse), qué fichero deja al conectarla (`auth`; vacío si no se puede saber) y dónde deja el programa (`bin`).
 */
export const HARNESS_PACKAGES = {
  claude: { npm: '@anthropic-ai/claude-code', docs: 'https://docs.claude.com/claude-code', maker: 'Anthropic', login: 'claude', auth: ['.claude/.credentials.json'] },
  // OpenCode 2 se publica en otro paquete: `opencode-ai` se quedó en la 1.x e instalarlo encima bajaría de versión.
  opencode: { npm: '@opencode/cli', replaces: 'opencode-ai', docs: 'https://opencode.ai/docs', maker: 'Código abierto · cualquier modelo', login: 'opencode auth login', auth: ['.local/share/opencode/auth.json'] },
  codex: { npm: '@openai/codex', docs: 'https://github.com/openai/codex', maker: 'OpenAI', login: 'codex login', auth: ['.codex/auth.json'] },
  gemini: { npm: '@google/gemini-cli', docs: 'https://github.com/google-gemini/gemini-cli', maker: 'Google', login: 'gemini', auth: ['.gemini/oauth_creds.json'] },
  qwen: { npm: '@qwen-code/qwen-code', docs: 'https://github.com/QwenLM/qwen-code', maker: 'Alibaba · Qwen', login: 'qwen', auth: ['.qwen/oauth_creds.json'] },
  copilot: { npm: '@github/copilot', docs: 'https://docs.github.com/copilot/how-tos/use-copilot-agents/use-copilot-cli', maker: 'GitHub', login: 'copilot', auth: [] },
  grok: {
    install: { win: 'irm https://x.ai/cli/install.ps1 | iex', unix: 'curl -fsSL https://x.ai/cli/install.sh | bash' },
    update: { win: 'grok update', unix: 'grok update' }, bin: ['.grok/bin'],
    docs: 'https://github.com/xai-org/grok-build', maker: 'xAI · incluye el antiguo Cursor CLI', login: 'grok login', auth: ['.grok/auth.json'],
  },
  kilo: { npm: '@kilocode/cli', docs: 'https://kilo.ai/docs/code-with-ai/platforms/cli', maker: 'Kilo Code · código abierto', login: 'kilo auth login', auth: [] },
  kiro: {
    // En Windows no hay un instalador por línea de comandos documentado: se descarga de su web.
    install: { unix: 'curl -fsSL https://cli.kiro.dev/install | bash' }, download: 'https://kiro.dev/downloads/', bin: ['.local/bin'],
    docs: 'https://kiro.dev/docs/cli/', maker: 'Kiro · AWS', login: 'kiro-cli login', auth: [],
  },
  kimi: { npm: '@moonshot-ai/kimi-code', node: '22.19.0', docs: 'https://github.com/MoonshotAI/kimi-code', maker: 'Moonshot AI · Kimi', login: 'kimi login', auth: [] },
  vibe: {
    install: { win: `${UV}; uv tool install --python 3.14 mistral-vibe`, unix: 'curl -LsSf https://mistral.ai/vibe/install.sh | bash' },
    update: { win: 'uv tool upgrade mistral-vibe', unix: 'uv tool upgrade mistral-vibe' }, uninstall: { win: 'uv tool uninstall mistral-vibe', unix: 'uv tool uninstall mistral-vibe' }, bin: ['.local/bin'],
    docs: 'https://docs.mistral.ai/vibe/code/', maker: 'Mistral AI', login: 'vibe --setup', auth: [],
  },
  muse: {
    install: { win: 'irm https://dev.meta.ai/install.ps1 | iex', unix: 'curl -fsSL https://dev.meta.ai/install.sh | bash' },
    docs: 'https://dev.meta.ai/docs/muse-code', maker: 'Meta · de pago', login: 'muse', auth: [],
  },
  openharness: {
    install: { win: "iex (Invoke-WebRequest -UseBasicParsing -Uri 'https://raw.githubusercontent.com/HKUDS/OpenHarness/main/scripts/install.ps1').Content", unix: 'curl -fsSL https://raw.githubusercontent.com/HKUDS/OpenHarness/main/scripts/install.sh | bash' },
    docs: 'https://github.com/HKUDS/OpenHarness', maker: 'HKUDS · código abierto', login: win ? 'openh setup' : 'oh setup', auth: [],
  },
};

/** Lo que hace falta y no hay en este ordenador para instalarlo (p. ej. una versión de Node), o null. */
export function missingRequirement(id) {
  const p = HARNESS_PACKAGES[id];
  if (p?.node && newer(p.node, process.versions.node)) return `Necesita Node ${p.node} o superior y este ordenador tiene ${process.versions.node}.`;
  return null;
}

/**
 * Cómo hacer `action` (install, update o uninstall) en este sistema: { line, ps } (`ps`: es PowerShell), o null si
 * no se puede desde aquí (sin instalador para este sistema o sin forma documentada de desinstalarlo).
 */
export function installSpec(id, action = 'install') {
  const p = HARNESS_PACKAGES[id];
  if (!p) throw new NecoError(`Harness desconocido: ${id}`);
  if (p.npm) return { line: npmLine(id, action), ps: false };
  const os_ = win ? 'win' : 'unix';
  // Sin un «update» propio, actualizar es volver a pasar el instalador (deja la última versión).
  const line = p[action]?.[os_] ?? (action === 'update' ? p.install?.[os_] : null);
  return line ? { line, ps: win } : null;
}

// VS Code pone en el PATH un «copilot» que solo explica cómo instalar el de verdad.
const SHIM = /[\\/]copilot-shim[\\/]/i;

/** Ruta del comando de un asistente, o null si no está instalado. */
export function assistantPath(id) {
  const cmd = ASSISTANTS[id]?.command;
  if (!cmd) return null;
  return whichAll(cmd).find((l) => !SHIM.test(l)) || null;
}

// La versión de cada asistente se recuerda entre arranques (~/.necodemicon/assistants.json) mientras su ejecutable no
// cambie: preguntarla son varios segundos con todos instalados, y el dashboard la necesita para pintar el proyecto.
const SEEN = 'assistants.json';
const SEEN_FOR = 24 * 60 * 60e3;
let seen = null;
const signature = (file) => { try { const s = fs.statSync(file); return `${file}|${s.size}|${Math.round(s.mtimeMs)}`; } catch { return null; } };
function remember(id, sig, version) {
  seen ??= readHomeJson(SEEN, {});
  if (version && sig) seen[id] = { sig, version, at: Date.now() }; else delete seen[id];
  try { writeHomeJson(SEEN, seen); } catch { /* sin permiso: se volverá a preguntar */ }
}
async function askVersion(id, command, sig) {
  const r = await run(command, ['--version'], { shell: win });
  const version = r.code === 0 ? (r.out.match(/\d+\.\d+\.\d+(?:[.-]?\w+)*/) || ['instalado'])[0] : null;
  remember(id, sig, version);
  return version;
}

const run = (file, args, { shell = false, timeout = 15000 } = {}) => new Promise((resolve) => {
  let out = '';
  const child = spawn(file, args, { shell, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const timer = setTimeout(() => { child.kill(); resolve({ code: null, out }); }, timeout);
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('error', () => { clearTimeout(timer); resolve({ code: 127, out }); });
  child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
});

const detected = new Map();
const TTL = 5 * 60e3;
/**
 * Estado de un asistente en este ordenador, sin bloquear el servidor. `broken`: el comando existe pero no responde.
 * → { id, name, command, installed, version, broken, account, package, docs, maker }
 */
export async function detectAssistant(id, { refresh = false } = {}) {
  const hit = detected.get(id);
  if (hit && !refresh && Date.now() - hit.at < TTL) return hit.state;
  const a = ASSISTANTS[id], p = HARNESS_PACKAGES[id];
  const file = assistantPath(id);
  let version = null;
  if (file) {
    seen ??= readHomeJson(SEEN, {});
    const sig = signature(file), known = !refresh && seen[id]?.sig === sig ? seen[id] : null;
    version = known?.version?.replace(/\.$/, '') || await askVersion(id, a.command, sig);
    // Pasado un día se comprueba por detrás, por si se actualiza sin tocar su lanzador.
    if (known && Date.now() - known.at > SEEN_FOR) { known.at = Date.now(); void askVersion(id, a.command, sig).then((v) => { if (v !== version) detected.delete(id); }); }
  }
  const state = {
    id, name: a.name, command: a.command, package: p.npm, docs: p.docs, maker: p.maker,
    installed: !!version, version, broken: !!file && !version,
    // null: no se puede saber desde fuera (lo guarda en el llavero del sistema o no lo documenta).
    account: p.auth.length ? p.auth.some((f) => exists(path.join(os.homedir(), f))) : null,
    via: p.npm ? 'npm' : 'instalador oficial', installable: !!installSpec(id, 'install'), uninstallable: !!installSpec(id, 'uninstall'),
    download: p.download || null, requires: missingRequirement(id), requiresTag: missingRequirement(id) && p.node ? `Necesita Node ${p.node}` : null,
  };
  detected.set(id, { at: Date.now(), state });
  return state;
}
export const detectAssistants = (opts) => Promise.all(Object.keys(ASSISTANTS).map((id) => detectAssistant(id, opts)));

const latest = new Map();
/** Última versión publicada en npm, o null si no se puede consultar. */
export async function latestVersion(id) {
  if (!HARNESS_PACKAGES[id]?.npm) return null;
  const hit = latest.get(id);
  if (hit && Date.now() - hit.at < 60 * 60e3) return hit.version;
  let version = null;
  try {
    const r = await fetch(`https://registry.npmjs.org/${HARNESS_PACKAGES[id].npm.replace('/', '%2F')}/latest`, { signal: AbortSignal.timeout(6000) });
    if (r.ok) version = (await r.json()).version || null;
  } catch { /* sin red: no se avisa de novedades */ }
  if (version) latest.set(id, { at: Date.now(), version });
  return version;
}

/** ¿La versión `a` es más nueva que `b`? */
export function newer(a, b) {
  const p = (v) => { const [core, pre] = String(v || '').split(/-(.*)/s); return [...core.split('.').map((n) => parseInt(n, 10) || 0), pre ? 0 : 1]; };
  const x = p(a), y = p(b);
  for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** Qué asistentes instalados tienen una versión más nueva en npm: { [id]: { latest, outdated } }. */
export async function assistantUpdates() {
  const list = await detectAssistants();
  const found = await Promise.all(list.map(async (a) => [a.id, await latestVersion(a.id)]));
  return Object.fromEntries(found.map(([id, version]) => [id, { latest: version, outdated: !!version && newer(version, list.find((a) => a.id === id).version) && list.find((a) => a.id === id).installed }]));
}

/** Instala, actualiza o desinstala un asistente emitiendo cada línea de npm o de su instalador. */
export async function manageAssistant(id, action, onOutput = () => {}) {
  if (!['install', 'update', 'uninstall'].includes(action)) throw new NecoError('Acción no válida');
  const name = ASSISTANTS[id]?.name || id, p = HARNESS_PACKAGES[id];
  const need = action !== 'uninstall' && missingRequirement(id);
  if (need) throw new NecoError(`${name}: ${need}`);
  const spec = installSpec(id, action);
  if (!spec) throw new NecoError(action === 'uninstall' ? `${name} no documenta cómo desinstalarlo: sigue su guía (${p.docs}).` : `${name} no tiene instalador para este sistema: descárgalo de ${p.download || p.docs}.`);
  onOutput('info', `$ ${spec.line}`);
  const env = { ...process.env, NO_COLOR: '1', npm_config_fund: 'false', npm_config_audit: 'false', npm_config_progress: 'false' };
  const code = await new Promise((resolve) => {
    const child = track(spec.ps
      ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', spec.line], { windowsHide: true, env })
      : spawn(spec.line, { shell: true, windowsHide: true, env }));
    for (const s of ['stdout', 'stderr']) child[s].on('data', (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => onOutput(s, l)));
    child.on('error', (e) => { onOutput('stderr', e.message); resolve(127); });
    child.on('close', (c) => resolve(c ?? 1));
  });
  versions.delete(id);
  // Los instaladores dejan el programa en una carpeta nueva del PATH del sistema, que este proceso aún no ve.
  if (code === 0) refreshPath(p.bin);
  const state = await detectAssistant(id, { refresh: true });
  const done = action === 'uninstall' ? !state.installed : state.installed;
  if (code === 0 && !done) onOutput('stderr', action === 'uninstall' ? `${state.name} sigue en el PATH: hay otra instalación aparte de la de npm.` : `Instalado, pero \`${state.command}\` no aparece en el PATH de este proceso. Cierra Necodemicon, abre otra terminal y vuelve a entrar.`);
  return { ok: code === 0 && done, code, state };
}

/** El comando para mostrarlo (en el diagnóstico, por ejemplo), o dónde descargarlo si no hay. */
export function installCommand(id, action = 'install') {
  const p = HARNESS_PACKAGES[id];
  if (!p) throw new NecoError(`Harness desconocido: ${id}`);
  return installSpec(id, action)?.line || `descárgalo de ${p.download || p.docs}`;
}

function npmLine(id, action) {
  const p = HARNESS_PACKAGES[id];
  // El paquete antiguo ocupa el mismo comando: npm no instala el nuevo encima.
  const old = p.replaces && ownedBy(id, p.replaces) ? `npm uninstall -g ${p.replaces}` : null;
  if (action === 'uninstall') return old || `npm uninstall -g ${p.npm}`;
  return [old, `npm install -g ${p.npm}@latest`].filter(Boolean).join(' && ');
}

/** ¿El comando instalado es del paquete npm `pkg`? */
function ownedBy(id, pkg) {
  const file = assistantPath(id);
  if (!file) return false;
  try {
    // En Windows es un script que apunta a node_modules\\<paquete>; en el resto, un enlace.
    const target = win ? fs.readFileSync(file, 'utf8').slice(0, 4000) : fs.realpathSync(file);
    return target.replace(/\\/g, '/').includes(`node_modules/${pkg}/`);
  } catch { return false; }
}

/**
 * Añade al PATH de este proceso las carpetas que un instalador acaba de poner en el del sistema (en Windows, las del
 * registro) y las de `extra` (relativas a la carpeta personal) si existen. Devuelve las añadidas.
 */
export function refreshPath(extra = []) {
  const key = win ? Object.keys(process.env).find((k) => k.toLowerCase() === 'path') || 'Path' : 'PATH';
  const cur = (process.env[key] || '').split(path.delimiter).filter(Boolean);
  const add = extra.map((d) => path.join(os.homedir(), d));
  if (win) {
    for (const hive of ['HKCU\\Environment', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment']) {
      const r = spawnSync('reg', ['query', hive, '/v', 'Path'], { encoding: 'utf8', windowsHide: true });
      const m = /Path\s+REG_(?:EXPAND_)?SZ\s+(.*)/i.exec(r.stdout || '');
      if (m) add.push(...m[1].trim().split(';').map((d) => d.replace(/%([^%]+)%/g, (all, v) => process.env[v] ?? all)));
    }
  }
  const norm = (d) => path.resolve(d).replace(/[\\/]+$/, '').toLowerCase();
  const seen = new Set(cur.map(norm));
  const fresh = [...new Set(add.filter((d) => d && !seen.has(norm(d)) && exists(d)))];
  if (fresh.length) process.env[key] = [...cur, ...fresh].join(path.delimiter);
  return fresh;
}

const versions = new Map();
export function harnessVersion(id, { refresh = false } = {}) {
  if (!refresh && versions.has(id)) return versions.get(id);
  const a = ASSISTANTS[id];
  const r = spawnSync(a.command, ['--version'], { encoding: 'utf8', timeout: 15000, windowsHide: true, shell: win });
  const v = r.status === 0 ? ((r.stdout || r.stderr).match(/\d+\.\d+\.\d+[\w.-]*/) || [null])[0] : null;
  versions.set(id, v);
  return v;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

/** `opencode serve` en el runtime del workspace, con contraseña aleatoria y solo en local. */
export class OpencodeWeb {
  constructor() { this.byWs = new Map(); }

  info(ws) {
    const s = this.byWs.get(ws);
    return s ? { state: s.state, url: s.url, password: s.password, log: s.log.slice(-20) } : { state: 'stopped' };
  }

  async start(ws, cwd) {
    const cur = this.byWs.get(ws);
    if (cur && (cur.state === 'running' || cur.state === 'starting')) return cur.ready;
    const port = await freePort();
    const password = crypto.randomBytes(12).toString('base64url');
    const s = { state: 'starting', url: `http://127.0.0.1:${port}/`, password, log: [], child: null };
    this.byWs.set(ws, s);
    const child = spawn('opencode', ['serve', '--hostname', '127.0.0.1', '--port', String(port)], {
      cwd, windowsHide: true, shell: win, env: { ...process.env, OPENCODE_SERVER_PASSWORD: password },
    });
    s.child = child;
    const push = (d) => { s.log.push(...String(d).split(/\r?\n/).filter(Boolean)); s.log.splice(0, Math.max(0, s.log.length - 200)); };
    child.stdout.on('data', push);
    child.stderr.on('data', push);
    child.on('error', (e) => { push(e.message); s.state = 'error'; });
    child.on('exit', (code) => { push(`[opencode serve terminó: ${code}]`); s.state = 'stopped'; });
    s.ready = (async () => {
      const end = Date.now() + 60000;
      while (Date.now() < end && s.state === 'starting') {
        try { const r = await fetch(s.url); if (r.ok) { s.state = 'running'; return this.info(ws); } } catch { /* aún no */ }
        await new Promise((r) => setTimeout(r, 500));
      }
      if (s.state !== 'running') { this.stop(ws); throw new NecoError(`OpenCode no arrancó: ${s.log.slice(-3).join(' · ') || '¿está instalado?'}`); }
      return this.info(ws);
    })();
    return s.ready;
  }

  /** Enlace de emparejamiento de un solo uso: el navegador entra sin escribir la contraseña. */
  async pairUrl(ws) {
    const s = this.byWs.get(ws);
    if (s?.state !== 'running') throw new NecoError('OpenCode web no está arrancado');
    const r = await fetch(`${s.url}api/pair`, { method: 'POST', headers: { authorization: `Basic ${Buffer.from(`opencode:${s.password}`).toString('base64')}` } });
    if (!r.ok) throw new NecoError(`OpenCode no dio el enlace de emparejamiento (HTTP ${r.status})`);
    const { code } = await r.json();
    return { url: `${s.url}auth/connect/${encodeURIComponent(code)}` };
  }

  stop(ws) {
    const s = this.byWs.get(ws);
    if (!s?.child) return;
    if (win) spawnSync('taskkill', ['/pid', String(s.child.pid), '/t', '/f'], { windowsHide: true });
    else try { s.child.kill('SIGTERM'); } catch { /* ya terminó */ }
    s.state = 'stopped';
    this.byWs.delete(ws);
  }

  stopAll() { for (const ws of [...this.byWs.keys()]) this.stop(ws); }
}
