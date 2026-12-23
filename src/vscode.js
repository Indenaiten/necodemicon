// VS Code en el navegador (`code serve-web`), para ver y editar el proyecto desde el dashboard.
// No hace falta tener VS Code instalado: si no está `code`, Necodemicon descarga una vez el CLI
// oficial independiente (≈ 10 MB) en ~/.necodemicon/vscode y este baja el servidor web la primera
// vez que se arranca. Escucha solo en 127.0.0.1 y con un token de conexión aleatorio.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { NecoError, exists, necoEnv, whichAll } from './util.js';
import { homePath } from './home.js';

const DIR = () => homePath('vscode');
const win = process.platform === 'win32';
const standaloneBin = () => path.join(DIR(), 'bin', win ? 'code.exe' : 'code');

function onPath(cmd) {
  const lines = whichAll(cmd);
  if (!win) return lines[0] || null;
  // En Windows, el ejecutable del CLI (code-tunnel.exe) junto a code.cmd: sin shell ni comillas.
  for (const l of lines) {
    const tunnel = path.join(path.dirname(l), 'code-tunnel.exe');
    if (exists(tunnel)) return tunnel;
  }
  return lines.find((l) => /\.(exe|cmd)$/i.test(l)) || null;
}

/** El CLI a usar: NECO_CODE_CLI, el independiente descargado o `code` del sistema. */
export function findCodeCli() {
  if (process.env.NECO_CODE_CLI && exists(process.env.NECO_CODE_CLI)) return { bin: process.env.NECO_CODE_CLI, source: 'env' };
  if (exists(standaloneBin())) return { bin: standaloneBin(), source: 'necodemicon' };
  const sys = onPath('code');
  if (sys) return { bin: sys, source: 'sistema' };
  return null;
}

function platformId() {
  const arch = process.arch === 'arm64' ? 'arm64' : process.arch === 'arm' ? 'armhf' : 'x64';
  if (win) return `win32-${arch}`;
  if (process.platform === 'darwin') return `darwin-${arch}`;
  return `alpine-${arch}`; // binario estático: vale para cualquier Linux
}
export const downloadUrl = () => `https://update.code.visualstudio.com/latest/cli-${platformId()}/stable`;

/** Descarga e instala el CLI independiente de VS Code (licencia de Microsoft, gratuito). */
export async function installCodeCli({ onLog = () => {} } = {}) {
  const url = downloadUrl();
  onLog(`Descargando VS Code CLI de ${url}`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new NecoError(`No se pudo descargar VS Code CLI (HTTP ${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  const binDir = path.join(DIR(), 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const archive = path.join(DIR(), win || process.platform === 'darwin' ? 'cli.zip' : 'cli.tar.gz');
  fs.writeFileSync(archive, buf);
  onLog(`Descomprimiendo (${(buf.length / 1e6).toFixed(1)} MB)`);
  // tar (bsdtar) abre zip en Windows 10+ y macOS.
  const r = spawnSync('tar', ['-xf', archive, '-C', binDir], { encoding: 'utf8', windowsHide: true });
  fs.rmSync(archive, { force: true });
  if (r.status !== 0) throw new NecoError(`No se pudo descomprimir: ${r.stderr}`);
  if (!exists(standaloneBin())) throw new NecoError('El paquete descargado no trae el ejecutable code');
  if (!win) fs.chmodSync(standaloneBin(), 0o755);
  onLog('VS Code CLI instalado');
  return standaloneBin();
}

// Traducciones. VS Code web pide los textos de su idioma al CDN de Microsoft, pero ese archivo no siempre casa con la
// versión que se descarga (en la 1.151.1 trae 1034 textos más) y entonces todos los textos salen cambiados de sitio.
// El dashboard los genera aquí como lo hace VS Code de escritorio: las claves de la versión que corre y el paquete de
// idioma instalado; lo que el paquete no traduzca, en inglés.
const NLS_CDN = /https?:\/\/[^"'\s]+?\/nls\/([0-9a-f]{40})\/[^/"'\s]+\/([^/"'\s]+)\/nls\.messages\.js/g;
const nlsCache = new Map();
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

// VS Code apunta en su página la dirección por la que le llega la petición. Detrás de un proxy (desde el móvil, con https) esa
// es la de dentro: se cambia por la que tiene el navegador, o sus WebSocket irían a localhost.
const HERE = "{const m=document.getElementById('vscode-workbench-web-configuration'),s=m?.dataset.settings,a=s&&JSON.parse(s).remoteAuthority;if(a&&a!==location.host)m.dataset.settings=s.split('http://'+a).join(location.origin).split(a).join(location.host)}";
const rehost = (page) => { const nonce = /<script nonce="([\w+/=-]+)"/.exec(page)?.[1]; return nonce ? page.replace('</head>', () => `<script nonce="${nonce}">${HERE}</script></head>`) : page; };

/** La página de VS Code, con sus textos traducidos servidos por el dashboard (`basePath`/__neco/nls/…) y la dirección del navegador. */
export const localizeWorkbench = (page, basePath) => rehost(page).replace(NLS_CDN, (_, commit, locale) => `${basePath}/__neco/nls/${commit}/${encodeURIComponent(decodeURIComponent(locale))}.js`);

/** Los textos de VS Code web en `locale`, para la versión `commit` (un script que los deja en globalThis). */
export function webTranslations(commit, locale) {
  if (!/^[0-9a-f]{40}$/.test(commit)) return '';
  const lang = String(locale).toLowerCase();
  const packs = readJson(path.join(DIR(), 'server-data', 'data', 'languagepacks.json')) || {};
  const id = packs[lang] ? lang : packs[lang.split('-')[0]] ? lang.split('-')[0] : null;
  const pack = id && packs[id];
  const key = `${commit}|${id}|${pack?.hash || ''}`;
  if (!nlsCache.has(key)) {
    let body = '';
    const out = path.join(DIR(), 'cli-data', 'serve-web', commit, 'out');
    const keys = pack && readJson(path.join(out, 'nls.keys.json'));
    const english = keys && readJson(path.join(out, 'nls.messages.json'));
    const contents = english && readJson(pack.translations?.vscode || '')?.contents;
    if (contents) {
      const messages = [];
      for (const [module, names] of keys) for (const name of names) messages.push(contents[module]?.[name] ?? english[messages.length]);
      if (messages.length === english.length) body = `globalThis._VSCODE_NLS_MESSAGES=${JSON.stringify(messages)};\nglobalThis._VSCODE_NLS_LANGUAGE=${JSON.stringify(id)};\n`;
    }
    nlsCache.set(key, body);
  }
  return nlsCache.get(key);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function waitHttp(url, child, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (child.exitCode != null) return false;
    try { const r = await fetch(url, { redirect: 'manual' }); if (r.status < 500) return true; } catch { /* aún no */ }
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}

/** Un servidor por proceso de Necodemicon (el dashboard o `neco code`). */
export class CodeServer {
  constructor(root, { basePath } = {}) { this.basePath = basePath; this.root = root; this.state = 'stopped'; this.log = []; this.child = null; this.url = null; this.starting = null; }

  info() {
    const cli = findCodeCli();
    return { state: this.state, url: this.state === 'running' ? (this.basePath ? `${this.basePath}/?tkn=${this.token}` : this.url) : null, cli: cli ? { source: cli.source } : null, log: this.log.slice(-30) };
  }

  push(line) { for (const l of String(line).split(/\r?\n/)) if (l.trim()) this.log.push(l.replace(/tkn=[^&\s]+/g, 'tkn=…')); if (this.log.length > 300) this.log.splice(0, this.log.length - 300); }

  start({ install = true } = {}) {
    if (this.state === 'running') return Promise.resolve(this.info());
    this.starting ||= this._start(install).finally(() => { this.starting = null; });
    return this.starting;
  }

  async _start(install) {
    this.state = 'starting';
    try {
      let cli = findCodeCli();
      if (!cli) {
        if (!install) throw new NecoError('VS Code no está disponible');
        this.state = 'installing';
        await installCodeCli({ onLog: (m) => this.push(m) });
        cli = findCodeCli();
      }
      this.state = 'starting';
      const port = await freePort();
      const token = crypto.randomBytes(18).toString('hex');
      const args = ['serve-web', '--host', '127.0.0.1', '--port', String(port), '--connection-token', token,
        '--accept-server-license-terms', '--default-folder', this.root, ...(this.basePath ? ['--server-base-path', this.basePath] : []),
        '--server-data-dir', path.join(DIR(), 'server-data'), '--cli-data-dir', path.join(DIR(), 'cli-data')];
      this.push(`$ code serve-web (${cli.source})`);
      // `code` del sistema es un .cmd en Windows: necesita shell.
      const child = spawn(cli.bin, args, { cwd: this.root, windowsHide: true, env: necoEnv(), shell: win && /\.(cmd|bat)$/i.test(cli.bin) });
      this.child = child;
      // Uno que se cerró y termina tarde no cambia el estado del que ya haya arrancado después.
      const mine = () => this.child === child || !this.child;
      child.on('error', (e) => { this.push(e.message); if (mine()) { this.state = 'error'; this.child = null; } });
      child.stdout.on('data', (d) => this.push(d));
      child.stderr.on('data', (d) => this.push(d));
      child.on('exit', (code) => { this.push(`[code serve-web terminó con código ${code}]`); if (mine()) { this.state = 'stopped'; this.child = null; } });
      const base = `http://127.0.0.1:${port}${this.basePath || ''}`;
      // La primera vez descarga el servidor: puede tardar.
      if (!(await waitHttp(`${base}/?tkn=${token}`, child, 240e3))) { this.stop(); throw new NecoError(`VS Code no arrancó: ${this.log.slice(-3).join(' · ')}`); }
      this.url = `${base}/?tkn=${token}`;
      this.token = token;
      this.port = port;
      this.state = 'running';
      return this.info();
    } catch (e) {
      this.state = 'error';
      this.push(e.message);
      throw e;
    }
  }

  stop() {
    if (!this.child) return;
    const pid = this.child.pid;
    if (win) spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { windowsHide: true });
    else try { this.child.kill('SIGTERM'); } catch { /* ya terminó */ }
    this.child = null;
    this.state = 'stopped';
  }
}
