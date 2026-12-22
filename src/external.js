// Abre una ventana de terminal del sistema que ejecuta un comando de Necodemicon.
// El comando se escribe en un script temporal para no pelear con el entrecomillado de cmd y start.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { psArg } from './launch.js';
import { necoEnv } from './util.js';

const NECO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'neco.js');
const psq = (a) => `'${String(a).replace(/'/g, "''")}'`;
const shq = (a) => `'${String(a).replace(/'/g, "'\\''")}'`;

/** Ejecuta `neco <args>` en `cwd` dentro de una terminal nueva. */
export function openNecoTerminal(cwd, args, { title = 'Necodemicon' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-term-'));
  const env = necoEnv();
  let child;
  if (process.platform === 'win32') {
    const file = path.join(dir, 'run.ps1');
    // BOM: PowerShell 5 lee el script como UTF-8 solo si lo lleva.
    fs.writeFileSync(file, `﻿$Host.UI.RawUI.WindowTitle = ${psq(title)}\nSet-Location -LiteralPath ${psq(cwd)}\n& ${psq(process.execPath)} ${psq(NECO)} ${args.map(psArg).join(' ')}\n`);
    child = spawn('cmd.exe', ['/c', 'start', '', 'powershell.exe', '-NoLogo', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', file], { detached: true, stdio: 'ignore', windowsHide: true, env });
  } else {
    const file = path.join(dir, 'run.sh');
    fs.writeFileSync(file, `#!/bin/sh\ncd ${shq(cwd)}\n${shq(process.execPath)} ${shq(NECO)} ${args.map(shq).join(' ')}\nexec "\${SHELL:-/bin/sh}"\n`, { mode: 0o755 });
    child = process.platform === 'darwin'
      ? spawn('open', ['-a', 'Terminal', file], { detached: true, stdio: 'ignore', env })
      : spawn('x-terminal-emulator', ['-e', file], { detached: true, stdio: 'ignore', env });
  }
  child.on('error', () => {});
  child.unref();
  return { file: dir };
}
