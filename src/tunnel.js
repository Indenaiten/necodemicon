// Túneles para publicar la puerta del MCP (mcp-remote.js) en una URL https:
//  - Cloudflare Quick Tunnel: sin cuenta; Necodemicon lo arranca y lo para. La URL cambia en cada arranque.
//  - Tailscale Funnel y ngrok: URL fija; se arrancan en la terminal del dashboard (donde se ven y se paran) y aquí
//    solo se averigua su URL.
// Ninguno se instala solo: están en la página Herramientas.
import { spawn, spawnSync } from 'node:child_process';
import { NecoError } from './util.js';

const which = (cmd) => {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() || null : null;
};
/** Qué túneles hay instalados en este equipo. */
export const tunnelTools = () => ({ cloudflared: which('cloudflared'), tailscale: which('tailscale'), ngrok: which('ngrok') });

/** Los comandos que se escriben en la terminal para los túneles con URL fija. */
export const tunnelCommand = (kind, port) => ({ tailscale: `tailscale funnel ${port}`, ngrok: `ngrok http ${port}` })[kind] || null;

export const QUICK_URL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
let quick = null;

/** El Quick Tunnel de este proceso: { url, port, running } o null. */
export const quickTunnel = () => (quick ? { url: quick.url, port: quick.port, running: quick.child.exitCode === null } : null);

/** Arranca un Quick Tunnel hacia 127.0.0.1:port. → la URL https (tarda unos segundos). */
export function startQuickTunnel(port, { timeout = 45000, bin = 'cloudflared' } = {}) {
  stopQuickTunnel();
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const tail = [];
    let done = false;
    const finish = (err, url) => { if (done) return; done = true; clearTimeout(timer); if (err) { child.kill(); quick = null; reject(err); } else resolve(url); };
    const timer = setTimeout(() => finish(new NecoError(`cloudflared no dio una URL en ${timeout / 1000} s:\n${tail.slice(-6).join('\n')}`)), timeout);
    const onData = (buf) => {
      for (const line of String(buf).split(/\r?\n/).filter(Boolean)) {
        tail.push(line);
        if (tail.length > 40) tail.shift();
        const m = QUICK_URL.exec(line);
        if (m && !done) { quick = { child, url: m[0], port }; finish(null, m[0]); }
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (e) => finish(new NecoError(e.code === 'ENOENT' ? 'cloudflared no está instalado. Instálalo desde la página Herramientas.' : e.message)));
    child.on('exit', (code) => { if (quick?.child === child) quick = null; finish(new NecoError(`cloudflared se ha cerrado (código ${code}):\n${tail.slice(-6).join('\n')}`)); });
  });
}

export function stopQuickTunnel() {
  if (!quick) return false;
  const { child } = quick;
  quick = null;
  child.kill();
  return true;
}

/** URL de Funnel de este equipo (https://<equipo>.<red>.ts.net), si Tailscale está conectado. */
export function tailscaleUrl() {
  const r = spawnSync('tailscale', ['status', '--json'], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  if (r.error?.code === 'ENOENT') throw new NecoError('Tailscale no está instalado');
  let dns = '';
  try { dns = JSON.parse(r.stdout).Self?.DNSName || ''; } catch { /* sin conexión */ }
  if (!dns) throw new NecoError('Tailscale no está conectado: abre Tailscale e inicia sesión');
  return `https://${dns.replace(/\.$/, '')}`;
}

/** URL https del túnel de ngrok que apunta a este puerto (su API local en el puerto 4040). */
export async function ngrokUrl(port) {
  let data;
  try {
    const r = await fetch('http://127.0.0.1:4040/api/tunnels', { signal: AbortSignal.timeout(3000) });
    data = await r.json();
  } catch { throw new NecoError('ngrok no está en marcha (arráncalo antes en la terminal)'); }
  const t = (data.tunnels || []).find((x) => String(x.public_url).startsWith('https://') && String(x.config?.addr || '').endsWith(`:${port}`))
    || (data.tunnels || []).find((x) => String(x.public_url).startsWith('https://'));
  if (!t) throw new NecoError('ngrok está en marcha pero no tiene ningún túnel https');
  return String(t.public_url).replace(/\/+$/, '');
}
