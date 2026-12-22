// Motores de memoria que corren en el PC, fuera del proyecto: un contenedor de Docker para todo el equipo (Hindsight,
// con un banco por proyecto) o una herramienta instalada (Engram, Beads). Cada sistema de memoria lo describe en
// `engine`; aquí se comprueba su estado, se instala, se arranca y se para.
//
//   engine: { kind: 'docker', name, container, image, ports: ['8888:8888'], volumes: ['vol:/ruta'], args: [], env(ctx), ui, mcp }
//   engine: { kind: 'tool', name, command, install: { npm } | { go, url }, setup: { args, done(root), label }, tui }
import { spawn, spawnSync } from 'node:child_process';
import { NecoError } from '../util.js';
import { secretValues } from '../secrets.js';

const win = process.platform === 'win32';
const which = (cmd) => {
  const r = spawnSync(win ? 'where' : 'which', [cmd], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? r.stdout.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || null : null;
};
const docker = (args) => spawnSync('docker', args, { encoding: 'utf8', windowsHide: true });
export const dockerReady = () => docker(['info', '--format', '{{.ServerVersion}}']).status === 0;

/** Ejecuta un comando y emite cada línea. Resuelve { ok, code }. */
function stream(file, args, onOutput, { shell = false, env, cwd } = {}) {
  onOutput('info', `$ ${[file, ...args].join(' ')}`);
  return new Promise((resolve) => {
    const child = spawn(file, args, { shell, cwd, windowsHide: true, env: { ...process.env, NO_COLOR: '1', ...env } });
    for (const s of ['stdout', 'stderr']) child[s].on('data', (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => onOutput(s, l)));
    child.on('error', (e) => { onOutput('stderr', e.code === 'ENOENT' ? `${file} no está instalado o no está en el PATH.` : e.message); resolve({ ok: false, code: 127 }); });
    child.on('close', (code) => resolve({ ok: code === 0, code }));
  });
}

/** Lo que el dashboard necesita saber del motor, sin secretos. */
export function describeEngine(engine) {
  const { env: _e, ...rest } = engine;
  return rest;
}

/** Estado del motor: { state, ready, … }. state: en-marcha | parado | sin-crear | sin-docker | instalado | sin-instalar. */
export function engineStatus(engine, ctx = {}) {
  if (engine.kind === 'docker') {
    if (!which('docker')) return { state: 'sin-docker', ready: false, docker: false };
    const r = docker(['inspect', '-f', '{{.State.Running}}', engine.container]);
    if (r.status !== 0) return { state: dockerReady() ? 'sin-crear' : 'sin-docker', ready: false, docker: true };
    const running = r.stdout.trim() === 'true';
    return { state: running ? 'en-marcha' : 'parado', ready: running, docker: true };
  }
  const file = which(engine.command);
  const setup = engine.setup && ctx.root ? !!engine.setup.done(ctx.root) : null;
  return { state: file ? 'instalado' : 'sin-instalar', ready: !!file && setup !== false, path: file, setup };
}

/** Variables de entorno del contenedor: las del motor y los secretos que pida (se pasan por el entorno, no en la línea de órdenes). */
function containerEnv(engine, ctx) {
  const { env = {}, secrets = [] } = engine.env ? engine.env(ctx) : {};
  const vals = secrets.length ? secretValues(ctx.root, secrets.map((s) => s.name)) : {};
  for (const s of secrets) if (s.required && !vals[s.name]) throw new NecoError(`Falta el secreto ${s.name} (${s.description}). Guárdalo en Secretos o con: neco secrets set ${s.name} --global`);
  return { env, passed: Object.fromEntries(secrets.filter((s) => vals[s.name]).map((s) => [s.as, vals[s.name]])) };
}

/** Arranca el motor: crea el contenedor la primera vez (descarga la imagen) o lo vuelve a poner en marcha. */
export async function startEngine(engine, ctx, onOutput = () => {}) {
  if (engine.kind !== 'docker') throw new NecoError(`${engine.name} no es un servicio: no hace falta arrancarlo`);
  if (!dockerReady()) throw new NecoError('Docker no está en marcha. Abre Docker Desktop (o arranca el servicio de Docker) y vuelve a intentarlo.');
  const st = engineStatus(engine, ctx);
  if (st.state === 'en-marcha') { onOutput('info', `${engine.name} ya está en marcha`); return { ok: true }; }
  if (st.state === 'parado') return stream('docker', ['start', engine.container], onOutput);
  const { env, passed } = containerEnv(engine, ctx);
  const args = ['run', '-d', '--name', engine.container, '--restart', 'unless-stopped', ...(engine.args || []),
    ...engine.ports.flatMap((p) => ['-p', p]), ...(engine.volumes || []).flatMap((v) => ['-v', v]),
    ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), ...Object.keys(passed).flatMap((k) => ['-e', k]), engine.image];
  onOutput('info', `Primera vez: se descarga ${engine.image} (puede tardar unos minutos)`);
  return stream('docker', args, onOutput, { env: passed });
}

export async function stopEngine(engine, onOutput = () => {}) {
  if (engine.kind !== 'docker') throw new NecoError(`${engine.name} no es un servicio`);
  return stream('docker', ['stop', engine.container], onOutput);
}

/** Vuelve a crear el contenedor con la configuración actual. Los datos están en un volumen y se conservan. */
export async function recreateEngine(engine, ctx, onOutput = () => {}) {
  if (engine.kind !== 'docker') throw new NecoError(`${engine.name} no es un servicio`);
  if (engineStatus(engine, ctx).state !== 'sin-crear') await stream('docker', ['rm', '-f', engine.container], onOutput);
  return startEngine(engine, ctx, onOutput);
}

/** Instala la herramienta del motor (npm o go). */
export async function installEngine(engine, onOutput = () => {}) {
  if (engine.kind !== 'tool') throw new NecoError(`${engine.name} se arranca, no se instala`);
  const i = engine.install || {};
  if (i.npm) return stream(`npm install -g ${i.npm}@latest`, [], onOutput, { shell: true, env: { npm_config_fund: 'false', npm_config_audit: 'false' } });
  if (i.go) {
    if (!which('go')) throw new NecoError(`Para instalar ${engine.name} hace falta Go (https://go.dev/dl/) o descargar su binario de ${i.url} y ponerlo en el PATH.`);
    return stream('go', ['install', i.go], onOutput);
  }
  throw new NecoError(`${engine.name} se instala a mano: ${i.url || ''}`);
}

/** Prepara el proyecto para el motor (por ejemplo, `bd init`). */
export async function setupEngine(engine, root, onOutput = () => {}) {
  if (!engine.setup) throw new NecoError(`${engine.name} no necesita preparar el proyecto`);
  if (!which(engine.command)) throw new NecoError(`Instala antes ${engine.name}`);
  return stream(engine.command, engine.setup.args, onOutput, { cwd: root, shell: win });
}

export async function engineAction(engine, action, ctx, onOutput) {
  const run = { start: () => startEngine(engine, ctx, onOutput), stop: () => stopEngine(engine, onOutput), recreate: () => recreateEngine(engine, ctx, onOutput), install: () => installEngine(engine, onOutput), setup: () => setupEngine(engine, ctx.root, onOutput) }[action];
  if (!run) throw new NecoError(`Acción desconocida: ${action}`);
  const r = await run();
  return { ...r, status: engineStatus(engine, ctx) };
}
