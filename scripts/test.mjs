// Pasa todas las pruebas de test/. Lista los archivos aquí porque ni cmd.exe ni Node 20 expanden `test/*.test.js`.
// Con un NECO_HOME propio, para no tocar la lista de proyectos ni los secretos de quien las ejecuta.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = fs.readdirSync(path.join(root, 'test')).filter((f) => f.endsWith('.test.js')).sort().map((f) => path.join('test', f));
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-home-'));
const r = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...files], { cwd: root, stdio: 'inherit', env: { NECO_HOME: home, ...process.env } });
fs.rmSync(home, { recursive: true, force: true });
process.exit(r.status ?? 1);
