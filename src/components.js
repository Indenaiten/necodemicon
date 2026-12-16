// Componentes y snippets probados: código que la IA integra en lugar de escribirlo.
// Cada uno es una carpeta con component.yaml:
//   description, type (component | snippet), stack [vue, react, js…], tags,
//   files (lo que se copia al integrarlo), usage, preview (HTML autónomo),
//   test (comando que lo prueba), design (enlace a Figma o Penpot).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { NecoError, exists, walk } from './util.js';
import { loadManifest } from './manifest.js';
import { resolveResources } from './resources.js';

const META = new Set(['component.yaml']);

/** Datos normalizados de un componente resuelto. */
export function describe(r) {
  const d = r.data || {};
  const all = r.dir ? walk(r.dir).filter((f) => !META.has(f)) : [];
  return {
    name: r.name,
    description: r.description,
    type: d.type === 'snippet' ? 'snippet' : 'component',
    stack: [].concat(d.stack || []),
    tags: [].concat(d.tags || []),
    files: [].concat(d.files || all.filter((f) => f !== d.preview && !/\.test\./.test(f))),
    all,
    usage: d.usage || '',
    preview: d.preview || null,
    test: d.test || null,
    design: d.design || null,
    origin: r.origin,
  };
}

export function listComponents(root, ws) {
  const { resources } = resolveResources(root, loadManifest(root, ws));
  return resources.components.filter((c) => !c.missing).map((c) => ({ ...describe(c), dir: c.dir }));
}

export function getComponent(root, ws, name) {
  const c = listComponents(root, ws).find((x) => x.name === name);
  if (!c) throw new NecoError(`No hay ningún componente "${name}" en el workspace. Añádelo con \`neco add component ${name}\`.`);
  return c;
}

/** Copia los ficheros del componente a `dest` sin pisar los que ya existan. */
export function useComponent(root, ws, name, dest, { force = false } = {}) {
  const c = getComponent(root, ws, name);
  const target = path.resolve(dest || '.');
  const clash = c.files.filter((f) => exists(path.join(target, path.basename(f))));
  if (clash.length && !force) throw new NecoError(`Ya existen en ${target}: ${clash.join(', ')} (usa --force para sobrescribir)`);
  fs.mkdirSync(target, { recursive: true });
  for (const f of c.files) fs.copyFileSync(path.join(c.dir, f), path.join(target, path.basename(f)));
  return { target, files: c.files.map((f) => path.basename(f)) };
}

/** Ejecuta el test declarado del componente en su carpeta. */
export function testComponent(c, { onOutput = () => {}, timeout = 120000 } = {}) {
  if (!c.test) return Promise.resolve({ ok: null, code: null, skipped: true });
  return new Promise((resolve) => {
    const child = spawn(c.test, { cwd: c.dir, shell: true, windowsHide: true });
    const timer = setTimeout(() => { child.kill(); resolve({ ok: false, code: null, timedOut: true }); }, timeout);
    const pipe = (stream) => (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => onOutput(stream, l));
    child.stdout.on('data', pipe('stdout'));
    child.stderr.on('data', pipe('stderr'));
    child.on('error', (e) => onOutput('stderr', e.message));
    child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, code }); });
  });
}

/** Sección de AGENTS.md: un catálogo corto; el detalle se lee solo cuando hace falta. */
export function agentsSection(components) {
  if (!components.length) return [];
  const out = ['## Componentes y snippets probados', '',
    'Antes de escribir desde cero interfaz o utilidades comunes, busca aquí. Están probados: cópialos con',
    '`neco component use <nombre> <carpeta>` e intégralos adaptando solo estilos, textos y props. No reescribas su lógica;',
    'si no encaja o falla, dilo. Lee `components/<nombre>/component.yaml` solo del que vayas a usar.', '',
    '| Nombre | Tipo | Stack | Para qué |', '|---|---|---|---|'];
  for (const c of components) out.push(`| \`${c.name}\` | ${c.type} | ${c.stack.join(', ') || '—'} | ${c.description.replace(/\|/g, '\\|')} |`);
  out.push('');
  return out;
}
