// Comandos de mentira al principio del PATH: así las pruebas no dependen de lo que haya instalado en el equipo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const win = process.platform === 'win32';
const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';

/** `commands`: { nombre: 'cuerpo' }, en cmd (Windows) o sh. Un cuerpo puede ser { win, posix }. */
export function fakeBin(commands = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-bin-'));
  const add = (name, body) => {
    const text = typeof body === 'string' ? body : win ? body.win : body.posix;
    const file = path.join(dir, win ? `${name}.cmd` : name);
    fs.writeFileSync(file, win ? `@echo off\r\n${text}\r\n` : `#!/bin/sh\n${text}\n`, { mode: 0o755 });
    return file;
  };
  for (const [name, body] of Object.entries(commands)) add(name, body);
  process.env[key] = `${dir}${path.delimiter}${process.env[key]}`;
  return { dir, add };
}
