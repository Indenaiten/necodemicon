// Verificación de servidores MCP: envía `initialize` (JSON-RPC) y espera respuesta.
import { spawn } from 'node:child_process';

const INIT = {
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'necodemicon', version: '0.1.0' } },
};

export async function verifyMcp(def, { timeout = 15000 } = {}) {
  try {
    if (def.url) return await verifyRemote(def, timeout);
    if (def.command) return await verifyStdio(def, timeout);
    return { status: 'error', detail: 'Sin command ni url' };
  } catch (e) {
    return { status: 'error', detail: e.message };
  }
}

function expandEnv(v) {
  return String(v).replace(/\$\{(\w+)\}|\$(\w+)/g, (_, a, b) => process.env[a || b] ?? '');
}

async function verifyRemote(def, timeout) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    for (const [k, v] of Object.entries(def.headers || {})) headers[k] = expandEnv(v);
    const res = await fetch(expandEnv(def.url), { method: 'POST', headers, body: JSON.stringify(INIT), signal: ctrl.signal });
    if (res.ok) return { status: 'connected', detail: `HTTP ${res.status}` };
    if (res.status === 401 || res.status === 403) return { status: 'auth', detail: `HTTP ${res.status}: requiere autenticación` };
    return { status: 'error', detail: `HTTP ${res.status}` };
  } finally { clearTimeout(t); }
}

function verifyStdio(def, timeout) {
  return new Promise((resolve) => {
    const env = { ...process.env };
    for (const [k, v] of Object.entries(def.env || {})) env[k] = expandEnv(v);
    let child;
    try {
      child = spawn(def.command, (def.args || []).map(expandEnv), { env, shell: process.platform === 'win32', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { resolve({ status: 'error', detail: e.message }); return; }
    let buf = '', errBuf = '', done = false;
    const finish = (r) => {
      if (done) return; done = true; clearTimeout(timer);
      try { child.kill(); } catch { /* ignore */ }
      if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      resolve(r);
    };
    const timer = setTimeout(() => finish({ status: 'error', detail: `Sin respuesta en ${timeout / 1000}s ${errBuf.slice(-200)}`.trim() }), timeout);
    child.stdout.on('data', (d) => {
      buf += d;
      for (const line of buf.split('\n')) {
        try {
          const msg = JSON.parse(line);
          if (msg.id === 1) finish(msg.result ? { status: 'connected', detail: msg.result.serverInfo ? `${msg.result.serverInfo.name} ${msg.result.serverInfo.version || ''}`.trim() : 'ok' } : { status: 'error', detail: msg.error?.message || 'error' });
        } catch { /* línea incompleta */ }
      }
    });
    child.stderr.on('data', (d) => { errBuf += d; });
    child.on('error', (e) => finish({ status: 'error', detail: e.message }));
    child.on('exit', (code) => finish({ status: 'error', detail: `Terminó con código ${code}. ${errBuf.slice(-200)}`.trim() }));
    child.stdin.write(JSON.stringify(INIT) + '\n');
  });
}
