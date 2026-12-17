// Harnesses de IA (Claude Code, OpenCode, Codex, Gemini CLI, Copilot): instalarlos, saber su
// versión y, para OpenCode, servir su interfaz web (`opencode serve`) para usarla en el dashboard.
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { NecoError } from './util.js';
import { ASSISTANTS } from './assistants.js';

/** Cómo se instala y actualiza cada harness (npm global; los oficiales de cada proyecto). */
export const HARNESS_PACKAGES = {
  claude: { npm: '@anthropic-ai/claude-code', docs: 'https://docs.claude.com/claude-code' },
  opencode: { npm: 'opencode-ai', docs: 'https://opencode.ai/docs' },
  codex: { npm: '@openai/codex', docs: 'https://github.com/openai/codex' },
  gemini: { npm: '@google/gemini-cli', docs: 'https://github.com/google-gemini/gemini-cli' },
  copilot: { npm: '@github/copilot', docs: 'https://docs.github.com/copilot/how-tos/use-copilot-agents/use-copilot-cli' },
};

export function installCommand(id, action = 'install') {
  const p = HARNESS_PACKAGES[id];
  if (!p) throw new NecoError(`Harness desconocido: ${id}`);
  if (action === 'uninstall') return `npm uninstall -g ${p.npm}`;
  return `npm install -g ${p.npm}@latest`;
}

const versions = new Map();
export function harnessVersion(id, { refresh = false } = {}) {
  if (!refresh && versions.has(id)) return versions.get(id);
  const a = ASSISTANTS[id];
  const r = spawnSync(a.command, ['--version'], { encoding: 'utf8', timeout: 15000, windowsHide: true, shell: process.platform === 'win32' });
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
      cwd, windowsHide: true, shell: process.platform === 'win32', env: { ...process.env, OPENCODE_SERVER_PASSWORD: password },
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
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(s.child.pid), '/t', '/f'], { windowsHide: true });
    else try { s.child.kill('SIGTERM'); } catch { /* ya terminó */ }
    s.state = 'stopped';
    this.byWs.delete(ws);
  }

  stopAll() { for (const ws of [...this.byWs.keys()]) this.stop(ws); }
}
