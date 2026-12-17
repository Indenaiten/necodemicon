// Evaluación de agentes y prompts: casos con comprobaciones que se ejecutan con un asistente sin interfaz.
//
// .necodemicon/evals/<nombre>.yaml
//   target: agent:code-reviewer        # o prompt:review-pr
//   description: …
//   fixture: fixtures/sum-con-bug      # carpeta (relativa al yaml) que se copia como proyecto de prueba; opcional
//   assistant: claude                  # opcional; por defecto el del proyecto
//   timeout: 600                       # segundos por caso
//   cases:
//     - name: detecta-el-bug
//       task: Revisa src/sum.js
//       checks:
//         - output_contains: sum.js            # la respuesta contiene el texto
//         - output_matches: "bug|error"        # expresión regular (sin distinguir mayúsculas)
//         - run: node --test                   # el comando termina con código 0
//         - file: src/sum.js                   # el fichero existe…
//           contains: "a + b"                  # …y contiene el texto
//         - file_absent: tmp.log
//
// Cada ejecución se guarda en .necodemicon/evals/results/<nombre>/<fecha>.json con la huella del recurso evaluado,
// así `neco eval compare` muestra qué casos han cambiado entre versiones del agente o del prompt.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DIR, loadManifest } from './manifest.js';
import { prepare } from './launch.js';
import { resolveResources, BUILTIN_MARKETPLACE } from './resources.js';
import { installedFiles } from './install.js';
import { runHeadless } from './headless.js';
import { NecoError, copyDir, exists, readText, readYaml, sha1, writeText, rmrf } from './util.js';

const evalsDir = (root) => path.join(root, DIR, 'evals');
const resultsDir = (root, name) => path.join(evalsDir(root), 'results', name);

export function listEvals(root) {
  if (!exists(evalsDir(root))) return [];
  return fs.readdirSync(evalsDir(root)).filter((f) => /\.ya?ml$/.test(f)).map((f) => {
    const name = f.replace(/\.ya?ml$/, '');
    const spec = readYaml(path.join(evalsDir(root), f), {}) || {};
    const last = listResults(root, name)[0];
    return { name, target: spec.target, description: spec.description || '', cases: (spec.cases || []).length, last: last ? { date: last.started, passed: last.passed, total: last.total, assistant: last.assistant } : null };
  });
}

export function loadEval(root, name) {
  const file = ['yaml', 'yml'].map((e) => path.join(evalsDir(root), `${name}.${e}`)).find(exists);
  if (!file) throw new NecoError(`No existe el eval ${name}. Créalo con \`neco eval new ${name} --target agent:<nombre>\`.`);
  const spec = readYaml(file, {}) || {};
  const m = /^(agent|prompt):(.+)$/.exec(String(spec.target || ''));
  if (!m) throw new NecoError(`${name}: «target» debe ser agent:<nombre> o prompt:<nombre>`);
  if (!Array.isArray(spec.cases) || !spec.cases.length) throw new NecoError(`${name}: no tiene casos (cases)`);
  return { ...spec, name, file, kind: m[1], targetName: m[2].trim() };
}

/** Comprueba una condición. Devuelve { desc, ok, detail }. */
export function runCheck(check, { dir, output }) {
  if (check.output_contains !== undefined) {
    const ok = output.toLowerCase().includes(String(check.output_contains).toLowerCase());
    return { desc: `la respuesta contiene «${check.output_contains}»`, ok };
  }
  if (check.output_matches !== undefined) {
    let ok = false;
    try { ok = new RegExp(String(check.output_matches), 'i').test(output); } catch (e) { return { desc: `regex ${check.output_matches}`, ok: false, detail: e.message }; }
    return { desc: `la respuesta cumple /${check.output_matches}/`, ok };
  }
  if (check.run !== undefined) {
    const r = spawnSync(String(check.run), { cwd: dir, shell: true, encoding: 'utf8', windowsHide: true, timeout: (check.timeout || 300) * 1000 });
    return { desc: `\`${check.run}\` termina bien`, ok: r.status === 0, detail: r.status === 0 ? undefined : `${(r.stdout || '') + (r.stderr || '')}`.trim().split('\n').slice(-5).join('\n') };
  }
  if (check.file_absent !== undefined) return { desc: `no existe ${check.file_absent}`, ok: !exists(path.join(dir, String(check.file_absent))) };
  if (check.file !== undefined) {
    const f = path.join(dir, String(check.file));
    if (!exists(f)) return { desc: `existe ${check.file}`, ok: false };
    if (check.contains === undefined) return { desc: `existe ${check.file}`, ok: true };
    return { desc: `${check.file} contiene «${check.contains}»`, ok: readText(f, '').includes(String(check.contains)) };
  }
  return { desc: JSON.stringify(check), ok: false, detail: 'Comprobación desconocida (usa output_contains, output_matches, run, file/contains o file_absent)' };
}

/** Recurso evaluado y su huella (cambia cuando cambia el agente o el prompt). */
function target(root, m, spec) {
  const kind = spec.kind === 'agent' ? 'agents' : 'prompts';
  const r = resolveResources(root, m).resources[kind].find((x) => x.name === spec.targetName && !x.missing);
  if (!r) throw new NecoError(`El ${spec.kind === 'agent' ? 'agente' : 'prompt'} ${spec.targetName} no está en el workspace. Añádelo y ejecuta neco install.`);
  return { resource: r, hash: sha1(readText(r.file, '')).slice(0, 10) };
}

/** Ejecuta los casos de un eval. onOutput(stream, línea) recibe el progreso. */
export async function runEval(root, ws, name, { assistant, caseName, onOutput = () => {} } = {}) {
  const spec = loadEval(root, name);
  const { m, id, cwd } = prepare(root, ws, assistant || spec.assistant);
  const inst = installedFiles(root, ws);
  if (!inst.installed) throw new NecoError('El runtime no está instalado. Ejecuta `neco install` primero.');
  const { resource, hash } = target(root, m, spec);
  const fixture = spec.fixture ? path.resolve(path.dirname(spec.file), spec.fixture) : null;
  if (fixture && !exists(fixture)) throw new NecoError(`No existe el fixture ${spec.fixture}`);
  const cases = spec.cases.filter((c) => !caseName || c.name === caseName);
  if (!cases.length) throw new NecoError(`No hay ningún caso ${caseName}`);

  const run = { eval: name, target: spec.target, hash, assistant: id, started: new Date().toISOString(), cases: [], passed: 0, total: cases.length };
  for (const c of cases) {
    onOutput('info', `▸ ${c.name}`);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `neco-eval-${name}-`));
    try {
      // La configuración generada del runtime (agentes, skills, MCPs…) y encima el fixture.
      for (const f of inst.files) {
        if (f.startsWith('repos/')) continue;
        const src = path.join(cwd, f);
        if (!exists(src)) continue;
        fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
        fs.copyFileSync(src, path.join(dir, f));
      }
      if (fixture) copyDir(fixture, dir);
      if (!exists(path.join(dir, '.git'))) spawnSync('git', ['init', '-q'], { cwd: dir, windowsHide: true });
      const task = spec.kind === 'prompt'
        ? (resource.body || '').replace(/\$ARGUMENTS/g, c.task || '')
        : String(c.task || '');
      const r = await runHeadless({ assistant: id, cwd: dir, task, agent: spec.kind === 'agent' ? spec.targetName : undefined, auto: true, timeout: (c.timeout || spec.timeout || 600) * 1000, onOutput: (s, l) => onOutput('stdout', `  ${l}`) });
      const checks = (c.checks || []).map((ch) => runCheck(ch, { dir, output: r.text || '' }));
      const ok = r.code === 0 && checks.every((x) => x.ok);
      for (const ch of checks) onOutput(ch.ok ? 'info' : 'stderr', `  ${ch.ok ? '✔' : '✖'} ${ch.desc}${ch.detail ? `\n    ${ch.detail.replace(/\n/g, '\n    ')}` : ''}`);
      if (r.code !== 0) onOutput('stderr', `  ✖ el asistente terminó con código ${r.code}`);
      run.cases.push({ name: c.name, ok, code: r.code, ms: r.ms, usage: r.usage, checks, output: (r.text || '').slice(0, 4000) });
      if (ok) run.passed++;
    } finally {
      try { rmrf(dir); } catch { /* Windows puede tener ficheros abiertos */ }
    }
  }
  run.ended = new Date().toISOString();
  const file = path.join(resultsDir(root, name), `${run.started.replace(/[:.]/g, '-')}.json`);
  writeText(file, JSON.stringify(run, null, 2) + '\n');
  onOutput('info', `${run.passed}/${run.total} casos superados · ${path.relative(root, file)}`);
  return { ...run, file, ok: run.passed === run.total };
}

export function listResults(root, name) {
  const d = resultsDir(root, name);
  if (!exists(d)) return [];
  return fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort().reverse().map((f) => { try { return JSON.parse(readText(path.join(d, f))); } catch { return null; } }).filter(Boolean);
}

/** Últimas ejecuciones con el resultado de cada caso y los cambios respecto a la anterior. */
export function compareEval(root, name, { limit = 8 } = {}) {
  const runs = listResults(root, name).slice(0, limit);
  const cases = [...new Set(runs.flatMap((r) => r.cases.map((c) => c.name)))];
  const changes = [];
  for (let i = 0; i < runs.length - 1; i++) {
    const cur = runs[i], prev = runs[i + 1];
    for (const c of cur.cases) {
      const p = prev.cases.find((x) => x.name === c.name);
      if (p && p.ok !== c.ok) changes.push({ case: c.name, from: p.ok, to: c.ok, run: cur.started, hashChanged: cur.hash !== prev.hash, assistantChanged: cur.assistant !== prev.assistant });
    }
  }
  return { name, cases, runs: runs.map((r) => ({ started: r.started, hash: r.hash, assistant: r.assistant, passed: r.passed, total: r.total, results: Object.fromEntries(r.cases.map((c) => [c.name, c.ok])) })), changes };
}

/** Evals de ejemplo del marketplace integrado (marketplace/evals/<nombre>.yaml). */
export function exampleEvals() {
  const d = path.join(BUILTIN_MARKETPLACE, 'evals');
  return exists(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.yaml')).map((f) => f.slice(0, -5)) : [];
}

/** Crea el esqueleto de un eval y su fixture, o copia un ejemplo del marketplace (--example code-reviewer). */
export function newEval(root, name, { target: t, example } = {}) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name || '')) throw new NecoError('Nombre inválido: usa minúsculas, números y guiones');
  if (example) {
    const src = path.join(BUILTIN_MARKETPLACE, 'evals', `${example}.yaml`);
    if (!exists(src)) throw new NecoError(`No hay ningún ejemplo ${example}. Ejemplos: ${exampleEvals().join(', ')}`);
    const file = path.join(evalsDir(root), `${name}.yaml`);
    if (exists(file)) throw new NecoError(`Ya existe ${path.relative(root, file)}`);
    writeText(file, readText(src).replace(/fixture: fixtures\/[^\n]+/, `fixture: fixtures/${name}`));
    const fx = path.join(BUILTIN_MARKETPLACE, 'evals', 'fixtures', example);
    if (exists(fx)) copyDir(fx, path.join(evalsDir(root), 'fixtures', name));
    return file;
  }
  if (!/^(agent|prompt):.+$/.test(t || '')) throw new NecoError('Indica qué evaluar con --target agent:<nombre> o --target prompt:<nombre>');
  const file = path.join(evalsDir(root), `${name}.yaml`);
  if (exists(file)) throw new NecoError(`Ya existe ${path.relative(root, file)}`);
  writeText(file, [
    `target: ${t}`,
    'description: Qué debe hacer bien',
    `fixture: fixtures/${name}`,
    'timeout: 600',
    'cases:',
    '  - name: caso-basico',
    '    task: Describe aquí la tarea',
    '    checks:',
    '      - output_matches: "palabra|otra"',
    '      # - run: node --test',
    '      # - file: src/x.js',
    '      #   contains: "texto"',
    '',
  ].join('\n'));
  writeText(path.join(evalsDir(root), 'fixtures', name, 'README.md'), `# Fixture de ${name}\n\nFicheros del proyecto de prueba sobre el que trabaja el asistente en cada caso.\n`);
  return file;
}
