// Verificación de servidores MCP: envía `initialize` (JSON-RPC) y espera respuesta.
import { spawn } from 'node:child_process';
import { fillSecrets, placeholders, secretValues } from './secrets.js';
import { necoEnv } from './util.js';

const INIT = {
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'necodemicon', version: '0.1.0' } },
};

/** `root`: proyecto del que se leen los secretos ({{secret:X}} o `secrets: [X]`) que necesite el MCP. */
export async function verifyMcp(def, { timeout = 15000, root } = {}) {
  try {
    // Primero las variables de entorno y luego los secretos: un secreto puede llevar «$».
    const names = [...new Set([...(def.secrets || []), ...placeholders([def.url, def.args, def.env, def.headers])])];
    const vals = names.length ? secretValues(root, names) : {};
    const missing = new Set((def.secrets || []).filter((n) => !(n in vals)));
    const fill = (v) => fillSecrets(expandEnv(v), vals, missing);
    const each = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, fill(v)]));
    const ready = { url: def.url && fill(def.url), headers: each(def.headers), command: def.command, args: (def.args || []).map(fill), env: { ...vals, ...each(def.env) } };
    if (missing.size) return { status: 'auth', detail: `Faltan secretos: ${[...missing].join(', ')}`, missing: [...missing] };
    if (ready.url) return await verifyRemote(ready, timeout);
    if (ready.command) return await verifyStdio(ready, timeout, root);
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
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...def.headers };
    const res = await fetch(def.url, { method: 'POST', headers, body: JSON.stringify(INIT), signal: ctrl.signal });
    if (res.ok) return { status: 'connected', detail: `HTTP ${res.status}` };
    if (res.status === 401 || res.status === 403) return { status: 'auth', detail: `HTTP ${res.status}: requiere autenticación` };
    return { status: 'error', detail: `HTTP ${res.status}` };
  } finally { clearTimeout(t); }
}

function verifyStdio(def, timeout, cwd) {
  return new Promise((resolve) => {
    const env = { ...necoEnv({ NO_COLOR: '1' }), ...def.env };
    let child;
    try {
      child = spawn(def.command, def.args, { cwd: cwd || undefined, env, shell: process.platform === 'win32', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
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
    child.stdin.on('error', () => {}); // el proceso puede haber terminado ya: lo cuenta «exit»
    child.stdin.write(JSON.stringify(INIT) + '\n');
  });
}
