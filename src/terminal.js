// Sesiones de terminal para la consola web. Usa un PTY real (@lydell/node-pty,
// dependencia opcional con binarios precompilados) y, si no está disponible,
// un modo de respaldo con tuberías (sin TTY: los programas a pantalla completa
// como las TUI de los asistentes no funcionarán bien en ese modo).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { NecoError, necoEnv } from './util.js';
import { javaHome } from './runtimes.js';

const require = createRequire(import.meta.url);
let pty = null;
let ptyError = null;
try { pty = require('@lydell/node-pty'); } catch (e) { ptyError = e.message; }

/**
 * Los comandos que instala npm son scripts .ps1 y la política de PowerShell por defecto en Windows (Restricted) no
 * deja ejecutarlos: OpenCode o Claude Code fallarían al abrirse. Solo en ese caso, y solo en las terminales de
 * Necodemicon, se permiten los scripts locales. Una política elegida por la persona o la empresa se respeta.
 */
let policyEnv = null;
function shellPolicy() {
  policyEnv ??= process.platform !== 'win32' ? Promise.resolve({}) : new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', 'Get-ExecutionPolicy'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', () => resolve({}));
    child.on('close', () => resolve(out.trim() === 'Restricted' ? { PSExecutionPolicyPreference: 'RemoteSigned' } : {}));
  });
  return policyEnv;
}

const MAX_SESSIONS = 32;
const MAX_BUFFER = 256 * 1024;

// Modos privados que un programa activa o quita: pantalla alternativa (1049), ratón (1000…), cursor (25)…
const scanModes = (text, into) => { for (const [, list, v] of text.matchAll(/\x1b\[\?([\d;]+)([hl])/g)) for (const m of list.split(';')) into.set(m, v); return into; };

/**
 * Lo último que ha salido por una terminal, con el tamaño que tenía en cada momento. Quien se conecta después (otra
 * pestaña, el móvil) lo repite con esos tamaños y luego se ajusta al suyo: escrito con otro ancho, se descoloca.
 */
export class Recording {
  constructor({ cols, rows, max = MAX_BUFFER }) { this.parts = [{ cols, rows, data: '' }]; this.length = 0; this.max = max; this.modes = new Map(); }

  get size() { const { cols, rows } = this.parts.at(-1); return { cols, rows }; }

  write(data) {
    this.parts.at(-1).data += data;
    this.length += data.length;
    if (this.length > this.max * 1.2) this.#cut(this.length - this.max);
  }

  /** Apunta un cambio de tamaño; `false` si ya era ese. */
  resize(cols, rows) {
    const last = this.parts.at(-1);
    if (last.cols === cols && last.rows === rows) return false;
    if (last.data) this.parts.push({ cols, rows, data: '' }); else Object.assign(last, { cols, rows });
    // Arrastrar un borde deja muchos trozos pequeños: los más viejos se juntan.
    while (this.parts.length > 40) { const [a, b] = this.parts.splice(0, 2); this.parts.unshift({ ...b, data: a.data + b.data }); }
    return true;
  }

  /** Olvida lo más antiguo, pero no los modos que dejó puestos: sin ellos, un programa a pantalla completa se pinta mal. */
  #cut(n) {
    while (n > 0) {
      const first = this.parts[0], whole = n >= first.data.length && this.parts.length > 1;
      // Se corta al empezar una línea o una secuencia, no por la mitad.
      const at = whole ? first.data.length : n + Math.max(0, first.data.slice(n, n + 2000).search(/[\x1b\n]/));
      scanModes(first.data.slice(0, at), this.modes);
      if (whole) this.parts.shift(); else first.data = first.data.slice(at);
      this.length -= at; n -= at;
    }
  }

  /** ¿Hay un programa a pantalla completa (un asistente, vim…)? */
  get fullScreen() {
    const all = new Map(this.modes);
    for (const p of this.parts) scanModes(p.data, all);
    return ['1049', '1047', '47'].some((m) => all.get(m) === 'h');
  }

  /** Los trozos que hay que repetir, en orden. */
  replay() {
    const kept = [...this.modes].filter(([m, v]) => (v === 'h' ? m !== '2026' : m === '25' || m === '7')).map(([m, v]) => `\x1b[?${m}${v}`).join('');
    return this.parts.map((p, i) => (i ? p : { ...p, data: kept + p.data })).filter((p) => p.data);
  }
}

export function defaultShell() {
  if (process.platform === 'win32') return { file: 'powershell.exe', args: ['-NoLogo'] };
  return { file: process.env.SHELL || '/bin/bash', args: ['-l'] };
}

export class TerminalManager {
  constructor({ forcePipe = false } = {}) {
    this.sessions = new Map();
    this.mode = pty && !forcePipe ? 'pty' : 'pipe';
    this.policy = {};
    shellPolicy().then((env) => { this.policy = env; });
  }

  info() { return { mode: this.mode, ptyError: this.mode === 'pipe' ? (ptyError || 'modo tuberías forzado') : null, max: MAX_SESSIONS }; }

  /** Terminales abiertas; con `project`, solo las de ese proyecto. */
  list(project) {
    return [...this.sessions.values()].filter((s) => !project || s.project === project).map((s) => ({ id: s.id, project: s.project, title: s.title, cwd: s.cwd, workspace: s.workspace, command: s.command, mode: s.mode, exited: s.exited, exitCode: s.exitCode, createdAt: s.createdAt, clients: s.clients.size }));
  }

  get(id) {
    const s = this.sessions.get(id);
    if (!s) throw new NecoError(`No existe la terminal ${id}`);
    return s;
  }

  /**
   * Crea una sesión. `command` (opcional) se escribe en la shell al arrancar; `type`, en el programa que lanza
   * cuando su interfaz está lista (para los asistentes que no aceptan un primer mensaje como argumento).
   */
  create({ cwd, title, command, type, workspace, project, env = {}, cols = 100, rows = 30 }) {
    if ([...this.sessions.values()].filter((s) => !s.exited).length >= MAX_SESSIONS) throw new NecoError(`Máximo ${MAX_SESSIONS} terminales abiertas`);
    const id = crypto.randomBytes(6).toString('hex');
    const shell = defaultShell();
    const java = javaHome(cwd);
    const fullEnv = necoEnv({ TERM: 'xterm-256color', COLORTERM: 'truecolor', ...(java && { JAVA_HOME: java }), ...this.policy, ...env, NECO_TERMINAL: id });
    const s = { id, title: title || 'Terminal', cwd, workspace, project: project || null, command: command || null, mode: this.mode, tape: new Recording({ cols, rows }), clients: new Set(), exited: false, exitCode: null, createdAt: new Date().toISOString() };

    const onData = (d) => {
      s.chunks = (s.chunks || 0) + 1; s.lastOutput = Date.now();
      s.tape.write(d);
      this.#broadcast(s, { type: 'output', data: d });
    };
    const onExit = (code) => {
      if (s.exited) return;
      s.exited = true; s.exitCode = code;
      this.#broadcast(s, { type: 'exit', code });
    };

    if (this.mode === 'pty') {
      const p = pty.spawn(shell.file, shell.args, { name: 'xterm-256color', cols, rows, cwd, env: fullEnv, useConpty: true });
      p.onData(onData);
      p.onExit(({ exitCode }) => onExit(exitCode));
      s.write = (d) => p.write(d);
      s.resize = (c, r) => { try { p.resize(Math.max(2, c), Math.max(2, r)); } catch { /* sesión cerrada */ } };
      s.kill = () => {
        try { p.kill(); } catch { /* ya cerrada */ }
        // Una shell que aún está arrancando puede no hacer caso del SIGHUP, y se quedaría viva.
        if (process.platform !== 'win32') setTimeout(() => { if (!s.exited) try { p.kill('SIGKILL'); } catch { /* ya cerrada */ } }, 2000).unref();
      };
    } else {
      // Respaldo sin TTY: la shell en modo interactivo forzado cuando es posible
      const args = process.platform === 'win32' ? ['-NoLogo', '-NoExit', '-Command', '-'] : ['-i'];
      const child = spawn(shell.file, args, { cwd, env: fullEnv, windowsHide: true });
      child.stdout.on('data', (d) => onData(d.toString()));
      child.stderr.on('data', (d) => onData(d.toString()));
      child.on('exit', (code) => onExit(code));
      child.on('error', (e) => { onData(`\r\n${e.message}\r\n`); onExit(127); });
      s.write = (d) => {
        // eco local y fin de línea: sin TTY la shell no hace eco de lo tecleado
        const norm = d.replace(/\r/g, '\n');
        this.#broadcast(s, { type: 'output', data: d.replace(/\r/g, '\r\n') });
        child.stdin.write(norm);
      };
      s.resize = () => {};
      s.kill = () => {
        if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
        else {
          // una shell interactiva ignora SIGTERM: SIGHUP es la señal de «terminal cerrada»
          child.kill('SIGHUP');
          const t = setTimeout(() => child.kill('SIGKILL'), 2000);
          child.once('exit', () => clearTimeout(t));
        }
      };
      onData(`\x1b[33m[necodemicon] Terminal en modo básico (sin PTY: ${ptyError || 'forzado'}). Las aplicaciones a pantalla completa pueden no mostrarse bien.\x1b[0m\r\n`);
    }
    this.sessions.set(id, s);
    if (command) setTimeout(() => { if (s.exited) return; s.write(`${command}\r`); if (type && this.mode === 'pty') this.#typeWhenReady(s, type); }, this.mode === 'pty' ? 400 : 50);
    return { id, title: s.title, mode: s.mode, project: s.project };
  }

  /** Escribe `text` cuando el programa recién lanzado ha pintado su interfaz y lleva un rato quieto (como mucho, a los 25 s). */
  #typeWhenReady(s, text) {
    const t0 = Date.now(), base = s.chunks || 0;
    const timer = setInterval(() => {
      if (s.exited) { clearInterval(timer); return; }
      const painted = (s.chunks || 0) - base > 3 && Date.now() - t0 > 2500;
      if ((painted && Date.now() - s.lastOutput > 1800) || Date.now() - t0 > 25000) {
        clearInterval(timer);
        s.write(String(text).replace(/[\r\n]+/g, ' '));
        setTimeout(() => !s.exited && s.write('\r'), 300);
      }
    }, 300);
    timer.unref?.();
  }

  /**
   * Conecta un socket (interfaz mínima: send(str), on('message'), on('close')). La terminal tiene un solo tamaño, el de
   * la última pantalla que se usa; a las demás se les dice cuál es para que lo pinten igual.
   */
  attach(id, socket) {
    const s = this.get(id);
    let fresh = true;
    s.clients.add(socket);
    socket.send(JSON.stringify({ type: 'hello', id: s.id, title: s.title, mode: s.mode, ...s.tape.size }));
    for (const { cols, rows, data } of s.tape.replay()) { socket.send(JSON.stringify({ type: 'size', cols, rows })); socket.send(JSON.stringify({ type: 'output', data })); }
    socket.send(JSON.stringify({ type: 'size', ...s.tape.size }));
    socket.send(JSON.stringify({ type: 'ready' }));
    if (s.exited) socket.send(JSON.stringify({ type: 'exit', code: s.exitCode }));
    socket.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (s.exited) return;
      if (msg.type === 'input' && typeof msg.data === 'string' && msg.data.length <= 64 * 1024) s.write(msg.data);
      else if (msg.type === 'resize' && Number.isInteger(msg.cols) && Number.isInteger(msg.rows)) {
        const cols = Math.min(Math.max(msg.cols, 2), 500), rows = Math.min(Math.max(msg.rows, 2), 200);
        if (s.tape.resize(cols, rows)) { s.resize(cols, rows); this.#broadcast(s, { type: 'size', cols, rows }); }
        // Con el mismo tamaño nadie le pide que se redibuje, y lo guardado puede no traer la pantalla entera.
        else if (fresh && s.tape.fullScreen) { s.resize(cols, rows - 1); setTimeout(() => { if (!s.exited) s.resize(s.tape.size.cols, s.tape.size.rows); }, 80); }
        fresh = false;
      }
    });
    socket.on('close', () => s.clients.delete(socket));
  }

  /** Escribe un mensaje en el programa que corre en la terminal, como si se tecleara, y pulsa Intro. */
  say(id, text) {
    const s = this.get(id), t = String(text || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 8000);
    if (s.exited) throw new NecoError('Esa terminal ya se ha cerrado');
    if (!t) throw new NecoError('Escribe algo');
    s.write(t);
    setTimeout(() => !s.exited && s.write('\r'), 250);
    return { ok: true };
  }

  rename(id, title) { const s = this.get(id); s.title = String(title || '').slice(0, 60) || s.title; return { ok: true }; }

  kill(id) {
    const s = this.get(id);
    if (!s.exited) s.kill();
    for (const c of s.clients) { try { c.close(); } catch { /* ignore */ } }
    this.sessions.delete(id);
  }

  killAll() { for (const id of [...this.sessions.keys()]) this.kill(id); }

  #broadcast(s, msg) {
    const str = JSON.stringify(msg);
    for (const c of s.clients) { try { c.send(str); } catch { /* cliente caído */ } }
  }
}
