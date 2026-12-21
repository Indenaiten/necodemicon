// Sesiones de terminal para la consola web. Usa un PTY real (@lydell/node-pty,
// dependencia opcional con binarios precompilados) y, si no está disponible,
// un modo de respaldo con tuberías (sin TTY: los programas a pantalla completa
// como las TUI de los asistentes no funcionarán bien en ese modo).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NecoError } from './util.js';

// Shims para que `neco` funcione en las terminales integradas aunque no se haya hecho `npm link`
const SHIMS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'shims');

const require = createRequire(import.meta.url);
let pty = null;
let ptyError = null;
try { pty = require('@lydell/node-pty'); } catch (e) { ptyError = e.message; }

const MAX_SESSIONS = 16;
const MAX_BUFFER = 256 * 1024;

export function defaultShell() {
  if (process.platform === 'win32') return { file: 'powershell.exe', args: ['-NoLogo'] };
  return { file: process.env.SHELL || '/bin/bash', args: ['-l'] };
}

export class TerminalManager {
  constructor({ forcePipe = false } = {}) {
    this.sessions = new Map();
    this.mode = pty && !forcePipe ? 'pty' : 'pipe';
  }

  info() { return { mode: this.mode, ptyError: this.mode === 'pipe' ? (ptyError || 'modo tuberías forzado') : null, max: MAX_SESSIONS }; }

  list() {
    return [...this.sessions.values()].map((s) => ({ id: s.id, title: s.title, cwd: s.cwd, workspace: s.workspace, command: s.command, mode: s.mode, exited: s.exited, exitCode: s.exitCode, createdAt: s.createdAt, clients: s.clients.size }));
  }

  get(id) {
    const s = this.sessions.get(id);
    if (!s) throw new NecoError(`No existe la terminal ${id}`);
    return s;
  }

  /** Crea una sesión. `command` (opcional) se escribe en la shell al arrancar. */
  create({ cwd, title, command, workspace, env = {}, cols = 100, rows = 30 }) {
    if ([...this.sessions.values()].filter((s) => !s.exited).length >= MAX_SESSIONS) throw new NecoError(`Máximo ${MAX_SESSIONS} terminales abiertas`);
    const id = crypto.randomBytes(6).toString('hex');
    const shell = defaultShell();
    const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
    const fullEnv = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', ...env, [pathKey]: `${SHIMS}${path.delimiter}${process.env[pathKey] || ''}` };
    const s = { id, title: title || 'Terminal', cwd, workspace, command: command || null, mode: this.mode, buffer: '', clients: new Set(), exited: false, exitCode: null, createdAt: new Date().toISOString() };

    const onData = (d) => {
      s.buffer += d;
      if (s.buffer.length > MAX_BUFFER) s.buffer = s.buffer.slice(-MAX_BUFFER);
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
      s.kill = () => { try { p.kill(); } catch { /* ya cerrada */ } };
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
    if (command) setTimeout(() => !s.exited && s.write(`${command}\r`), this.mode === 'pty' ? 400 : 50);
    return { id, title: s.title, mode: s.mode };
  }

  /** Conecta un socket (interfaz mínima: send(str), on('message'), on('close')). */
  attach(id, socket) {
    const s = this.get(id);
    s.clients.add(socket);
    socket.send(JSON.stringify({ type: 'hello', id: s.id, title: s.title, mode: s.mode }));
    if (s.buffer) socket.send(JSON.stringify({ type: 'output', data: s.buffer }));
    if (s.exited) socket.send(JSON.stringify({ type: 'exit', code: s.exitCode }));
    socket.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (s.exited) return;
      if (msg.type === 'input' && typeof msg.data === 'string' && msg.data.length <= 64 * 1024) s.write(msg.data);
      else if (msg.type === 'resize' && Number.isInteger(msg.cols) && Number.isInteger(msg.rows)) s.resize(Math.min(msg.cols, 500), Math.min(msg.rows, 200));
    });
    socket.on('close', () => s.clients.delete(socket));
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
