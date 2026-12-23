// MCP de Necodemicon: le da a cualquier IA acceso al proyecto con herramientas tipadas: el resumen, los ficheros y el
// código, la documentación, la memoria y las decisiones, el planner, los servicios, los secretos (solo sus nombres) y
// git. Las IA de este ordenador lo usan por stdio (`neco mcp serve`, que Necodemicon configura en cada asistente) y las
// de la web (ChatGPT, Claude, Gemini) por HTTPS, a través de la puerta pública (mcp-http.js).
//
// Cada llamada queda en el registro del proyecto (mcp-log.js): quién, qué herramienta, con qué argumentos, qué
// devolvió, cuánto tardó y si falló. Hay dos modos: «read» (solo consulta) y «write» (además crea y cambia tickets,
// decisiones y ficheros). Nunca lee .env, claves privadas ni el almacén de secretos, y tapa con *** el valor de
// cualquier secreto del proyecto que aparezca en una respuesta.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';
import { ROOT_WS, defaultAssistant, loadManifest, runtimeDir } from './manifest.js';
import { repoFolder } from './repos.js';
import { KINDS as ABOUT, forAssistant, forget, personalMemory, remember } from './me.js';
import { addDecision, commitMemory, getSystem, listDecisions, prepareMemory, resolvedMemory, store as memoryStore } from './memory/index.js';
import { NOW, SECTIONS, nowText, readNow } from './memory/now.js';
import { docSets, docSetDir } from './docs.js';
import { allServicesStatus as servicesStatus } from './services.js';
import { listSecrets, valuesToMask } from './secrets.js';
import { folderRepos } from './gitops.js';
import { DIST, hasPlanner, isBuilt, plannerDir } from './planner.js';
import { record } from './mcp-log.js';
import { VERSION } from './version.js';
import { writeText, KINDS, NecoError, PROTECTED, exists, isInside } from './util.js';
import { getProfile } from './profile.js';
import { fetchMeta, listPocket, saveSite } from './pocket.js';
import * as notebook from './notebook.js';
import * as catalog from './catalog.js';
import { getComponent } from './components.js';
import { catalog as marketplaceItems } from './resources.js';

export const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const READ_MAX = 256 * 1024;

/* ---------- rutas: dentro del proyecto y sin secretos ---------- */

// Lo que se cambia desde el dashboard, no escribiendo ficheros: la configuración de Necodemicon y lo que genera para los asistentes.
const NO_WRITE = [/(^|\/)\.necodemicon(\/|$)/, /(^|\/)runtimes(\/|$)/, /^(manifest|planner)\//];
// En el workspace, lo que no está dentro de una app: AGENTS.md, .claude/, opencode.json…
const generated = (root, full) => { let rt; try { rt = runtimeDir(root, loadManifest(root)); } catch { return false; } const rel = relOf(rt, full); return rt !== path.resolve(root) && !rel.startsWith('..') && /^(\.|(components|agents|prompts|skills)\/|[^/]+$)/.test(rel); };
const HEAVY = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', '.next', '.turbo', '.cache', 'target', 'dist', 'build', 'coverage']);

const relOf = (root, p) => path.relative(root, p).split(path.sep).join('/') || '.';
export function safePath(root, p, { write = false } = {}) {
  const full = path.resolve(root, String(p ?? '.'));
  if (full !== path.resolve(root) && !isInside(root, full)) throw new NecoError(`${p} está fuera del proyecto`);
  const rel = relOf(root, full);
  if (PROTECTED.some((re) => re.test(rel))) throw new NecoError(`${rel} está protegido: puede contener secretos o credenciales`);
  if (write && (NO_WRITE.some((re) => re.test(rel)) || generated(root, full))) throw new NecoError(`${rel} es configuración de Necodemicon: se cambia desde el dashboard`);
  return full;
}
const visible = (rel) => !PROTECTED.some((re) => re.test(rel));

/* ---------- herramientas propias ---------- */

const S = (description, extra = {}) => ({ type: 'string', description, ...extra });
const N = (description, extra = {}) => ({ type: 'integer', description, ...extra });
const B = (description) => ({ type: 'boolean', description });
/** Las notas privadas de la persona no se enseñan a la IA, ni se le dice que están ahí. */
const shared = (id) => { if (notebook.isPrivate(id)) throw new NecoError('Esa página no existe (puede que la hayan movido o borrado)'); };
const obj = (properties = {}, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });

function git(dir, args) {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 20000 });
  if (r.status !== 0) throw new NecoError((r.stderr || r.error?.message || 'git falló').trim().split('\n').pop());
  return r.stdout;
}

/** Carpeta de un repositorio del proyecto (por nombre) o la raíz. */
function repoDirOf(root, repo) {
  if (!repo || repo === '.') return root;
  const m = loadManifest(root, ROOT_WS);
  const own = folderRepos(root).find((x) => x.id === repo || x.kind === repo);
  if (own) return own.dir;
  const r = (m.repos || []).find((x) => x.name === repo);
  if (!r) throw new NecoError(`No hay ningún repositorio «${repo}». Están: ${(m.repos || []).map((x) => x.name).join(', ') || 'ninguno'}`);
  return safePath(root, repoFolder(root, runtimeDir(root, m), r));
}

function walk(root, start, { depth = Infinity, max = 5000, skipHeavy = true, onFile }) {
  const out = [];
  const go = (dir, d) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1));
    for (const e of entries) {
      if (out.length >= max) return;
      const full = path.join(dir, e.name), rel = relOf(root, full);
      if (!visible(rel)) continue;
      if (e.isDirectory()) {
        const heavy = HEAVY.has(e.name);
        out.push({ path: `${rel}/`, dir: true, ...(heavy ? { omitted: true } : {}) });
        if (!(heavy && skipHeavy) && d < depth) go(full, d + 1);
      } else if (e.isFile()) { out.push({ path: rel }); onFile?.(full, rel); }
    }
  };
  go(start, 1);
  return out;
}

function readText(full, rel) {
  const st = fs.statSync(full);
  if (st.isDirectory()) throw new NecoError(`${rel} es una carpeta: usa list_files`);
  if (st.size > 20 * 1024 * 1024) throw new NecoError(`${rel} es demasiado grande (${Math.round(st.size / 1048576)} MB)`);
  const buf = fs.readFileSync(full);
  if (buf.subarray(0, 8000).includes(0)) throw new NecoError(`${rel} es un fichero binario`);
  return buf.toString('utf8');
}

function searchCode(root, { query, path: where = '.', regex = false, case_sensitive: cs = false, max = 100 }) {
  if (!String(query || '').trim()) throw new NecoError('Falta query');
  const base = safePath(root, where);
  const limit = Math.min(Number(max) || 100, 300);
  const matches = [];
  // ripgrep si está: rápido y respeta .gitignore.
  const rg = spawnSync('rg', ['--json', '--max-count', '20', ...(cs ? [] : ['-i']), ...(regex ? [] : ['-F']), '--', String(query), base], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (!rg.error && rg.status !== 2) {
    for (const line of rg.stdout.split('\n')) {
      if (matches.length >= limit) break;
      if (!line.includes('"type":"match"')) continue;
      try {
        const d = JSON.parse(line).data;
        const rel = relOf(root, path.resolve(d.path.text));
        if (visible(rel)) matches.push({ path: rel, line: d.line_number, text: d.lines.text.replace(/\r?\n$/, '').slice(0, 300) });
      } catch { /* línea rara */ }
    }
    return { engine: 'ripgrep', matches, truncated: matches.length >= limit };
  }
  const re = regex ? new RegExp(String(query), cs ? '' : 'i') : null, needle = cs ? String(query) : String(query).toLowerCase();
  walk(root, base, { max: 20000, onFile: (full, rel) => {
    if (matches.length >= limit) return;
    let text;
    try { if (fs.statSync(full).size > 1024 * 1024) return; text = readText(full, rel); } catch { return; }
    text.split(/\r?\n/).forEach((l, i) => { if (matches.length < limit && (re ? re.test(l) : (cs ? l : l.toLowerCase()).includes(needle))) matches.push({ path: rel, line: i + 1, text: l.slice(0, 300) }); });
  } });
  return { engine: 'node', matches, truncated: matches.length >= limit };
}

function memoryFiles(root) {
  const m = loadManifest(root, ROOT_WS);
  return resolvedMemory(root, m).map((cfg) => ({ cfg, st: memoryStore(root, cfg) })).filter(({ st }) => exists(st.dir));
}

function projectMemory(root) {
  const cfg = resolvedMemory(root, loadManifest(root, ROOT_WS))[0];
  if (!cfg) throw new NecoError('El proyecto no tiene memoria: se crea desde la página Memoria o con `neco memory add facts`');
  if (getSystem(cfg.system).old) throw new NecoError('La memoria es de un tipo que ya no se usa: se pasa a la Memoria con `neco memory convert`');
  return prepareMemory(root, memoryStore(root, cfg));
}

/** Lo que la IA sabe de la persona. Solo desde este ordenador, y sin que quede escrito en el registro del proyecto. */
function personTools(root) {
  const W = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
  const learn = () => { const m = personalMemory(); if (!m.share || !m.learn) throw new NecoError('La persona ha desactivado que la IA apunte cosas en su memoria personal'); };
  return [
    {
      name: 'user_memory', annotations: { readOnlyHint: true, openWorldHint: false }, personal: true,
      description: 'Quién es la persona con la que trabajas: cómo quiere que le hables, sus gustos y su forma de trabajar. Es suyo y privado: léelo al empezar, adáptate y no lo copies en ficheros, commits ni tickets.',
      inputSchema: obj(),
      run: () => forAssistant() || 'La persona no comparte su memoria personal con la IA.',
    },
    {
      name: 'user_remember', annotations: W, personal: true,
      description: 'Apunta algo duradero sobre la persona (no sobre el proyecto): quién es, un gusto, cómo quiere que le trates o cómo trabaja. Una frase por apunte. No apuntes contraseñas, datos de salud ni nada que te pida no guardar.',
      inputSchema: obj({ text: S('Qué recordar, en una frase'), kind: { type: 'string', enum: Object.keys(ABOUT), description: 'De qué trata' } }, ['text']),
      run: (a) => { learn(); const it = remember({ text: a.text, kind: a.kind, by: 'IA', project: loadManifest(root, ROOT_WS).name }); return { id: it.id, known: !!it.known }; },
    },
    {
      name: 'user_forget', annotations: { ...W, destructiveHint: true }, personal: true,
      description: 'Borra un apunte de la memoria personal que ya no vale o que la persona pide olvidar. El id sale entre corchetes en user_memory.',
      inputSchema: obj({ id: S('Id del apunte') }, ['id']),
      run: (a) => { learn(); return forget(String(a.id)); },
    },
  ];
}

function ownTools(root, { via } = {}) {
  const R = { readOnlyHint: true, openWorldHint: false };
  return [
    {
      name: 'project_overview', annotations: R,
      description: 'Resumen del proyecto: nombre, descripción, perfil (lema, web, repositorio, tecnologías, equipo), asistentes, apps, memoria, planner, documentación, servicios y los últimos commits. Empieza por aquí.',
      inputSchema: obj(),
      run: () => {
        const m = loadManifest(root, ROOT_WS);
        let commits = [];
        try { commits = git(root, ['log', '-n', '8', '--pretty=format:%h\t%an\t%ad\t%s', '--date=short']).split('\n').filter(Boolean).map((l) => { const [hash, author, date, subject] = l.split('\t'); return { hash, author, date, subject }; }); } catch { /* sin git */ }
        return {
          name: m.name, description: m.description || '', root,
          profile: (() => { try { const { tagline, website, repository, license, stack, links, team } = getProfile(root); return { tagline, website, repository, license, stack, links, team: team.map(({ name, role, github }) => ({ name, role, github })) }; } catch { return null; } })(),
          assistants: { active: m.assistants, default: defaultAssistant(m) },
          workspace: relOf(root, runtimeDir(root, m)),
          repos: (m.repos || []).map((r) => ({ name: r.name, source: r.source || null, path: relOf(root, path.resolve(repoFolder(root, runtimeDir(root, m), r))) })),
          memory: resolvedMemory(root, m).map((x) => ({ name: x.name, system: x.system, path: memoryStore(root, x).path })),
          where_we_left_off: memoryFiles(root).map(({ st }) => readNow(st.dir)).filter(Boolean).map((n) => ({ updated: new Date(n.updated).toISOString().slice(0, 10), ...Object.fromEntries(n.sections.map((s) => [s.title, s.text])) }))[0],
          planner: hasPlanner(root), docs: docSets(root).map((s) => ({ id: s.id, name: s.name, pages: s.pages?.length ?? null })),
          services: (() => { try { return servicesStatus(root).map((s) => ({ name: s.name, state: s.state, ports: s.ports })); } catch { return []; } })(),
          commits,
        };
      },
    },
    {
      name: 'list_files', annotations: R,
      description: 'Lista ficheros y carpetas del proyecto. Las carpetas pesadas (node_modules, dist…) aparecen pero no se recorren.',
      inputSchema: obj({ path: S('Carpeta relativa a la raíz del proyecto (por defecto, la raíz)'), depth: N('Niveles (1-6, por defecto 2)', { minimum: 1, maximum: 6 }) }),
      run: (a) => { const base = safePath(root, a.path || '.'); const entries = walk(root, base, { depth: Math.min(Math.max(Number(a.depth) || 2, 1), 6), max: 1500 }); return { path: relOf(root, base), entries, truncated: entries.length >= 1500 }; },
    },
    {
      name: 'read_file', annotations: R,
      description: 'Lee un fichero de texto del proyecto, entero o por líneas (offset y limit). Los .env, claves y secretos no se pueden leer.',
      inputSchema: obj({ path: S('Ruta relativa a la raíz del proyecto'), offset: N('Primera línea (desde 1)', { minimum: 1 }), limit: N('Cuántas líneas (por defecto, hasta 2000)', { minimum: 1 }) }, ['path']),
      run: (a) => {
        const full = safePath(root, a.path), rel = relOf(root, full);
        if (!exists(full)) throw new NecoError(`No existe ${rel}`);
        const lines = readText(full, rel).split(/\r?\n/);
        const from = Math.max(Number(a.offset) || 1, 1), to = Math.min(lines.length, from - 1 + (Number(a.limit) || 2000));
        let content = lines.slice(from - 1, to).join('\n');
        const cut = content.length > READ_MAX;
        if (cut) content = content.slice(0, READ_MAX);
        return { path: rel, totalLines: lines.length, from, to, truncated: cut || to < lines.length, content };
      },
    },
    {
      name: 'search_code', annotations: R,
      description: 'Busca texto (o una expresión regular) en los ficheros del proyecto. Devuelve fichero, línea y texto.',
      inputSchema: obj({ query: S('Texto a buscar'), path: S('Carpeta donde buscar (por defecto, todo el proyecto)'), regex: B('query es una expresión regular'), case_sensitive: B('Distinguir mayúsculas'), max: N('Máximo de resultados (por defecto 100)', { minimum: 1, maximum: 300 }) }, ['query']),
      run: (a) => searchCode(root, a),
    },
    {
      name: 'docs_list', annotations: R,
      description: 'Los conjuntos de documentación del proyecto (docs/ y las carpetas de documentación de cada app) con sus páginas.',
      inputSchema: obj(),
      run: () => docSets(root).map((s) => ({ id: s.id, name: s.name, folder: s.dir, pages: s.pages })),
    },
    {
      name: 'docs_read', annotations: R,
      description: 'Lee una página de documentación.',
      inputSchema: obj({ set: S('id del conjunto, tal como lo da docs_list (vacío para la documentación principal)'), page: S('Página, tal como la da docs_list') }, ['page']),
      run: (a) => { const dir = docSetDir(root, String(a.set ?? '')); const full = safePath(root, path.join(dir, String(a.page))); if (!isInside(dir, full)) throw new NecoError('Esa página no es de ese conjunto'); return { set: a.set, page: a.page, content: readText(full, relOf(root, full)) }; },
    },
    {
      name: 'memory_search', annotations: R,
      description: 'Busca en la memoria del proyecto (lo que la IA ha ido aprendiendo y guardando). Sin query, lista sus ficheros.',
      inputSchema: obj({ query: S('Texto a buscar (vacío para listar)') }),
      run: (a) => {
        const q = String(a.query || '').toLowerCase().trim(), out = [];
        for (const { cfg, st } of memoryFiles(root)) {
          walk(root, st.dir, { max: 3000, onFile: (full, rel) => {
            if (!/\.(md|ya?ml|json|txt)$/i.test(rel) || out.length >= 80) return;
            if (!q) { out.push({ memory: cfg.name, file: relOf(st.dir, full) }); return; }
            let text; try { text = readText(full, rel); } catch { return; }
            const i = text.toLowerCase().indexOf(q);
            if (i >= 0) out.push({ memory: cfg.name, file: relOf(st.dir, full), excerpt: text.slice(Math.max(0, i - 160), i + 240) });
          } });
        }
        return out;
      },
    },
    {
      name: 'memory_read', annotations: R,
      description: 'Lee un fichero de la memoria (el que dio memory_search).',
      inputSchema: obj({ memory: S('Nombre de la memoria'), file: S('Fichero dentro de esa memoria') }, ['file']),
      run: (a) => {
        const all = memoryFiles(root);
        const hit = all.find(({ cfg }) => !a.memory || cfg.name === a.memory);
        if (!hit) throw new NecoError('Este proyecto no tiene esa memoria');
        const full = path.resolve(hit.st.dir, String(a.file));
        if (!isInside(hit.st.dir, full)) throw new NecoError('Ese fichero no es de la memoria');
        return { memory: hit.cfg.name, file: a.file, content: readText(safePath(root, full), relOf(root, full)) };
      },
    },
    {
      name: 'decisions_list', annotations: R,
      description: 'Las decisiones del proyecto (arquitectura, librerías, convenciones) con su estado.',
      inputSchema: obj(),
      run: () => listDecisions(root, ROOT_WS),
    },
    {
      name: 'services_status', annotations: R,
      description: 'Los servicios del proyecto (bases de datos, colas…) y si están en marcha.',
      inputSchema: obj(),
      // Los privados son de quien trabaja en este ordenador: por la conexión remota no se cuentan.
      run: () => servicesStatus(root).filter((s) => via !== 'remote' || s.scope !== 'private'),
    },
    {
      name: 'secrets_list', annotations: R,
      description: 'Los nombres de los secretos del proyecto, nunca sus valores. Para usarlos, los comandos se ejecutan con «neco secrets exec -- <comando>», que los pone en el entorno sin enseñarlos.',
      inputSchema: obj(),
      run: () => listSecrets(root).map(({ name, scope, description }) => ({ name, scope, description })),
    },
    // Lo que falla y lo que falta es de este ordenador: por la conexión remota no se ofrece.
    ...(via === 'remote' ? [] : [{
      name: 'project_health', annotations: R,
      description: 'Qué falla en el proyecto y cómo se arregla, y lo que falta en este ordenador (apps sin clonar, servicios, programas, secretos). Úsala cuando algo no funcione o al empezar en un ordenador nuevo.',
      inputSchema: obj({ all: { type: 'boolean', description: 'También lo que está bien' } }),
      run: async (a) => {
        const [{ doctor }, { missing }] = await Promise.all([import('./doctor.js'), import('./recreate.js')]);
        const [checks, absent] = await Promise.all([doctor(root, ROOT_WS), missing(root).catch(() => [])]);
        return { checks: checks.filter((c) => a.all || c.level === 'error' || c.level === 'warn').map(({ level, area, message, fix }) => ({ level, area, message, ...(fix ? { fix } : {}) })), missing: absent.map(({ kind, name, text, optional }) => ({ kind, name, text, ...(optional ? { optional } : {}) })) };
      },
    }]),
    {
      name: 'git_repos', annotations: R,
      description: 'Todos los repositorios del proyecto (la raíz, cada app, el manifiesto, el planner, el notebook, Pocket, el catálogo y la memoria) con su branch, sus cambios sin commit y si están al día con el remoto.',
      inputSchema: obj(),
      run: async () => (await (await import('./gitops.js')).overview(root, ROOT_WS)).map((r) => ({ id: r.id, name: r.name, path: r.path, branch: r.branch, changes: r.changes, conflicts: r.conflicts || undefined, ahead: r.ahead, behind: r.behind, remote: r.remote, operation: r.operation || undefined, stashes: r.stashes || undefined, error: r.error })),
    },
    {
      name: 'api_list', annotations: R,
      description: 'Las especificaciones OpenAPI del proyecto y de sus apps: título, versión, cuántas operaciones y esquemas tienen y si son válidas.',
      inputSchema: obj(),
      run: async () => (await import('./openapi.js')).listSpecs(root).map(({ path: file, title, apiVersion, operations, schemas, tags, servers, errors, warnings, error }) => ({ path: file, title, version: apiVersion, operations, schemas, tags, servers, errors, warnings, ...(error ? { error } : {}) })),
    },
    {
      name: 'api_read', annotations: R,
      description: 'Una API: sin operation, la lista de sus operaciones y los fallos de validación; con operation («GET /users/{id}» o su operationId), esa operación entera con los esquemas que usa. Más corto que leer el fichero.',
      inputSchema: obj({ path: S('Fichero de la especificación (el que da api_list)'), operation: S('Método y ruta, u operationId') }, ['path']),
      run: async (a) => {
        const oa = await import('./openapi.js'), r = oa.readSpec(root, relOf(root, safePath(root, a.path)));
        if (r.error) throw new NecoError(r.error.message);
        const ops = Object.entries(r.spec.paths || {}).flatMap(([route, item]) => ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'].filter((m) => item?.[m]).map((m) => ({ id: `${m.toUpperCase()} ${route}`, op: item[m], item })));
        if (!a.operation) return { title: r.spec.info?.title, version: r.spec.info?.version, operations: ops.map(({ id, op }) => ({ id, operationId: op.operationId, summary: op.summary, tags: op.tags, deprecated: op.deprecated })), issues: r.issues.slice(0, 50) };
        const want = String(a.operation).trim(), hit = ops.find((o) => o.id.toLowerCase() === want.toLowerCase() || o.op.operationId === want);
        if (!hit) throw new NecoError(`No hay ninguna operación «${want}» en ${r.path}`);
        const schemas = {};
        const follow = (v) => {
          if (!v || typeof v !== 'object') return;
          if (typeof v.$ref === 'string' && !(v.$ref in schemas)) { schemas[v.$ref] = oa.resolve(r.spec, v.$ref); follow(schemas[v.$ref]); }
          for (const x of Object.values(v)) follow(x);
        };
        follow(hit.op); follow(hit.item.parameters);
        return { id: hit.id, parameters: hit.item.parameters, ...hit.op, ...(Object.keys(schemas).length ? { schemas } : {}) };
      },
    },
    {
      name: 'scripts_list', annotations: R,
      description: 'Los comandos que ya tiene cada app (package.json, Makefile, justfile…) y los propios del proyecto. Para lanzarlos: neco scripts run <nombre> [--app <app>].',
      inputSchema: obj(),
      run: async () => { const { custom, places } = (await import('./scripts.js')).listScripts(root); return { project: custom.map((s) => ({ name: s.name, command: s.command, description: s.description || undefined })), apps: places.filter((x) => x.groups.length).map((x) => ({ app: x.name, dir: x.dir, scripts: x.groups.flatMap((g) => g.list.map((s) => ({ name: s.name, command: s.command, from: g.source, ...(s.description ? { description: s.description } : {}) }))) })) }; },
    },
    {
      name: 'runtimes_list', annotations: R,
      description: 'Qué versiones de Node, Java, Python, Go… hay en este ordenador, cuáles pide el proyecto y cada app, y cuáles faltan. Para fijar una: neco runtimes use <tecnología>@<versión> [--app carpeta]. Instalar en el ordenador (neco runtimes install) necesita el permiso de la persona.',
      inputSchema: obj(),
      run: async () => { const d = await (await import('./runtimes.js')).projectRuntimes(root); return { installed: d.list.filter((t) => t.versions.length || t.system).map((t) => ({ id: t.id, versions: t.versions.map((v) => v.version), default: t.default || undefined, system: t.system?.version })), folders: d.folders.filter((f) => f.wants.length).map((f) => ({ path: f.path || '.', wants: f.wants.map((w) => ({ id: w.id, version: w.version, file: w.file, state: w.state })) })), missing: d.missing.map((x) => `${x.id}@${x.version}`) }; },
    },
    {
      name: 'media_list', annotations: R,
      description: 'Las imágenes, vídeos, diagramas y documentos (PDF, hojas de cálculo…) que hay en el proyecto, con su ruta, tipo y tamaño. Sirve para no crear lo que ya existe y para enlazarlo desde la documentación.',
      inputSchema: obj({ query: S('Texto del nombre o de la carpeta'), kind: S('Solo un tipo: image, video, audio, diagram, doc…'), limit: N('Cuántos (por defecto 60)', { minimum: 1, maximum: 300 }) }),
      run: async (a) => {
        const q = String(a.query || '').toLowerCase(), { items, save } = (await import('./media.js')).listMedia(root);
        const hits = items.filter((x) => (!a.kind || x.kind === a.kind) && (!q || x.path.toLowerCase().includes(q)));
        return { total: hits.length, items: hits.slice(0, Math.min(Number(a.limit) || 60, 300)).map((x) => ({ path: x.path, kind: x.kind, size: x.size, ...(x.w ? { width: x.w, height: x.h } : {}) })), save };
      },
    },
    {
      name: 'marketplace_search', annotations: R,
      description: 'Busca en los marketplaces lo que se puede añadir al proyecto: agentes, skills, reglas, prompts, hooks, MCP, herramientas, componentes y plantillas. Para añadirlo: neco add <tipo> <nombre> y neco install, con permiso de la persona.',
      inputSchema: obj({ query: S('Qué se busca'), kind: { type: 'string', enum: [...KINDS, 'templates'], description: 'Solo un tipo' } }, ['query']),
      run: (a) => {
        const words = String(a.query).toLowerCase().split(/\s+/).filter(Boolean), have = loadManifest(root, ROOT_WS);
        return marketplaceItems(root, have, { kind: a.kind || '' }).filter((i) => words.every((w) => `${i.name} ${i.description} ${i.category || ''}`.toLowerCase().includes(w)))
          .slice(0, 40).map((i) => ({ kind: i.kind, name: i.name, description: i.description, from: i.source, installed: (have[i.kind] || []).some((e) => (e.name || e) === i.name) || undefined }));
      },
    },
    {
      name: 'git_status', annotations: R,
      description: 'Branch y cambios sin commit del proyecto o de uno de sus repositorios.',
      inputSchema: obj({ repo: S('Una app, o manifest, planner, notebook, pocket, catalog o memory (por defecto, el del proyecto)') }),
      run: (a) => ({ repo: a.repo || '.', status: git(repoDirOf(root, a.repo), ['status', '--short', '--branch']) }),
    },
    {
      name: 'git_log', annotations: R,
      description: 'Últimos commits del proyecto o de uno de sus repositorios.',
      inputSchema: obj({ repo: S('Una app, o manifest, planner, notebook, pocket, catalog o memory (por defecto, el del proyecto)'), limit: N('Cuántos (por defecto 20)', { minimum: 1, maximum: 200 }) }),
      run: (a) => git(repoDirOf(root, a.repo), ['log', '-n', String(Math.min(Number(a.limit) || 20, 200)), '--pretty=format:%h\t%an\t%ad\t%s', '--date=short']).split('\n').filter(Boolean).map((l) => { const [hash, author, date, subject] = l.split('\t'); return { hash, author, date, subject }; }),
    },
    {
      name: 'write_file', annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      description: 'Crea o sustituye un fichero de texto del proyecto. No toca la configuración de Necodemicon, git ni los secretos.',
      inputSchema: obj({ path: S('Ruta relativa a la raíz del proyecto'), content: S('Contenido completo') }, ['path', 'content']),
      write: true,
      run: (a) => { const full = safePath(root, a.path, { write: true }); const created = !exists(full); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, String(a.content)); return { path: relOf(root, full), created, bytes: Buffer.byteLength(String(a.content)) }; },
    },
    {
      name: 'decision_add', annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      description: 'Registra una decisión del proyecto (contexto, decisión y consecuencias).',
      inputSchema: obj({ title: S('Nombre corto'), decision: S('Qué se decidió'), context: S('Por qué hubo que decidir'), consequences: S('Qué implica y qué se descartó') }, ['title', 'decision']),
      write: true,
      run: (a) => addDecision(root, ROOT_WS, { title: a.title, text: a.decision, context: a.context, consequences: a.consequences }),
    },
    {
      name: 'memory_save', annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      description: 'Guarda en la memoria del proyecto algo que valga para las próximas sesiones: un dato del proyecto, una lección (una corrección o un error que no repetir) o dónde está algo. Busca antes con memory_search para no repetir. Nunca secretos ni lo que ya dice el código.',
      inputSchema: obj({ title: S('Título corto; en una memoria de tipo grafo, la entidad'), text: S('Qué hay que recordar'), type: S('En la Memoria: usuario, feedback (lecciones), proyecto o referencia. En el Grafo: el tipo de la entidad'), why: S('Por qué') }, ['title', 'text']),
      write: true,
      run: async (a) => { const st = projectMemory(root); const file = await getSystem(st.system).addSource(st, { title: a.title, text: a.text, type: a.type, why: a.why }); commitMemory(st, `Apunta: ${a.title}`); return { memory: st.name, file }; },
    },
    {
      name: 'memory_handoff', annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      description: 'Apunta dónde queda el trabajo al terminar una sesión, para que la siguiente siga sin preguntar. Sustituye a lo que hubiera: incluye lo que siga valiendo.',
      inputSchema: obj({ doing: S(SECTIONS[0]), next: S(SECTIONS[1]), blockers: S(SECTIONS[2]) }, ['doing', 'next']),
      write: true,
      run: (a) => { const st = projectMemory(root); writeText(path.join(st.dir, NOW), nowText([a.doing, a.next, a.blockers])); commitMemory(st, 'Dónde lo dejamos'); return { memory: st.name, file: NOW }; },
    },
    {
      name: 'notebook_search', annotations: R,
      description: 'Busca en el notebook del proyecto (notas, decisiones, guías, reuniones, bases de datos de tareas…) por título y contenido. Sin texto, lista todas las páginas.',
      inputSchema: obj({ query: S('Palabras a buscar') }),
      run: (a) => (a.query ? { results: notebook.search(root, a.query) } : { pages: (function all(n) { return n.flatMap((x) => [{ id: x.id, title: x.title, database: x.db || undefined }, ...all(x.children)]); })(notebook.tree(root).pages) }),
    },
    {
      name: 'notebook_read', annotations: R,
      description: 'Lee una página del notebook: su Markdown, sus subpáginas, quién la enlaza y, si es una base de datos, sus columnas y filas.',
      inputSchema: obj({ id: S('Id de la página: su ruta sin .md, p. ej. «Arquitectura/Base de datos»') }, ['id']),
      run: (a) => { shared(a.id); const p = notebook.getPage(root, a.id, { mine: false }); return { id: p.id, title: p.title, body: p.body, children: p.children.map((c) => c.id), backlinks: p.backlinks.map((b) => b.id), row: p.row ? { database: p.row.database, values: p.row.values } : undefined, database: p.database ? { properties: p.database.properties, rows: p.database.rows.map((r) => ({ id: r.id, title: r.title, values: r.values })) } : undefined }; },
    },
    {
      name: 'notebook_write', annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      description: 'Crea una página del notebook (con parent para que sea una subpágina o una fila de una base de datos) o, con id, sustituye su contenido. El contenido es Markdown; enlaza otras páginas con [[Título]].',
      inputSchema: obj({ id: S('Página que se cambia (si ya existe)'), title: S('Título de la página nueva'), parent: S('Página dentro de la que se crea'), body: S('Contenido en Markdown'), values: { type: 'object', description: 'Valores de las columnas, si es una fila de una base de datos' } }),
      write: true,
      run: (a) => { shared(a.id || a.parent); const p = a.id ? notebook.savePage(root, a.id, { body: a.body, values: a.values }) : notebook.createPage(root, { title: a.title, parent: a.parent || '', body: a.body || '', values: a.values }); notebook.flush(root); return { id: p.id, title: p.title }; },
    },
    {
      name: 'catalog_search', annotations: R,
      description: 'Busca en el catálogo del proyecto piezas ya probadas para reutilizar: elementos de interfaz, snippets, apps base y plantillas de documentos (RFC, decisión, acta…). Mira aquí antes de escribir desde cero algo habitual. Sin texto, lo lista todo.',
      inputSchema: obj({ query: S('Palabras a buscar en el nombre, la descripción, el stack y las etiquetas'), kind: S('component, snippet, app o document') }),
      run: (a) => {
        const words = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean);
        return catalog.overview(root).pieces.filter((p) => (!a.kind || p.kind === a.kind) && words.every((w) => `${p.name} ${p.title || ''} ${p.description} ${p.stack.join(' ')} ${p.tags.join(' ')}`.toLowerCase().includes(w)))
          .map((p) => ({ id: p.id, kind: p.kind, name: p.name, version: p.version, description: p.description, stack: p.stack, tested: p.test ? true : undefined }));
      },
    },
    {
      name: 'catalog_read', annotations: R,
      description: 'Una pieza del catálogo entera: cómo se usa, su código, sus cambios por versión y dónde se usa ya en el proyecto.',
      inputSchema: obj({ id: S('Id de la pieza, tal como lo da catalog_search (p. ej. component:toast)') }, ['id']),
      run: (a) => {
        const { all, controls, unreleased, editable, usages, ...p } = catalog.detail(root, ROOT_WS, a.id);
        const code = a.id.startsWith('component:') ? Object.fromEntries(p.files.map((f) => [f, fs.readFileSync(path.join(getComponent(root, ROOT_WS, p.name).dir, f), 'utf8').slice(0, 60000)])) : undefined;
        return { ...p, code, usages: usages.map((u) => ({ dest: u.dest, version: u.version, modified: u.modified.length > 0, outdated: u.outdated })) };
      },
    },
    {
      name: 'catalog_use', annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      description: 'Copia un componente o snippet del catálogo a una carpeta del proyecto, o crea un documento desde su plantilla. Queda apuntado para poder actualizarlo. No pisa ficheros. Después, adapta solo estilos, textos y props.',
      inputSchema: obj({ id: S('Id de la pieza'), dest: S('Componentes: carpeta de destino, relativa al proyecto. Documentos: fichero de destino (opcional)'), title: S('Documentos: su título'), vars: { type: 'object', description: 'Documentos: valores de sus variables' } }, ['id']),
      write: true,
      run: (a) => {
        const [kind, name] = a.id.split(':');
        if (kind === 'document') { const { path: file, title } = catalog.fillDocument(root, name, { title: a.title, vars: a.vars, dest: a.dest }); return { file, title }; }
        if (kind !== 'component') throw new NecoError('Las apps base se crean con «neco repo new <nombre> --template <app>»');
        if (!a.dest || !isInside(root, path.resolve(root, a.dest))) throw new NecoError('Indica una carpeta de destino dentro del proyecto');
        const { target, ...r } = catalog.use(root, ROOT_WS, name, a.dest);
        return r;
      },
    },
    {
      name: 'catalog_save', annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      description: 'Guarda en el catálogo código del proyecto que ya funciona y se puede reutilizar, como componente (interfaz) o snippet (función). Se copian sus ficheros, con su test si lo incluyes, y se publica como 1.0.0.',
      inputSchema: obj({ name: S('En minúsculas y con guiones'), description: S('Qué hace y cuándo usarlo'), type: S('component o snippet'), files: { type: 'array', items: { type: 'string' }, description: 'Ficheros, relativos al proyecto (incluye el test)' }, stack: { type: 'array', items: { type: 'string' }, description: 'Tecnologías (react, vue, js…)' }, tags: { type: 'array', items: { type: 'string' }, description: 'Etiquetas' }, usage: S('Ejemplo corto de uso') }, ['name', 'description', 'files']),
      write: true,
      run: (a) => catalog.harvest(root, a),
    },
    {
      name: 'pocket_search', annotations: R,
      description: 'Busca en Pocket, los sitios web guardados del proyecto (documentación, referencias, inspiración, herramientas), por texto, etiqueta, carpeta o estado. Sin filtros, los devuelve todos.',
      inputSchema: obj({ query: S('Palabras a buscar en el título, la dirección, las notas y las etiquetas'), tag: S('Solo los que tienen esta etiqueta'), folder: S('Solo los de esta carpeta (y sus subcarpetas)'), status: S('pending (por ver), exploring, seen o reference'), limit: N('Cuántos (por defecto 50)', { minimum: 1, maximum: 500 }) }),
      run: (a) => {
        const words = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean);
        const sites = listPocket(root).sites.filter((s) => !s.trashed
          && (!a.tag || s.tags.includes(a.tag)) && (!a.folder || s.folder === a.folder || s.folder.startsWith(`${a.folder}/`)) && (!a.status || s.status === a.status)
          && words.every((w) => `${s.title} ${s.url} ${s.description} ${s.tags.join(' ')}`.toLowerCase().includes(w)));
        return { total: sites.length, sites: sites.slice(0, Number(a.limit) || 50).map(({ url, title, description, folder, tags, status, rating, favorite }) => ({ url, title, notes: description, folder, tags, status, rating, favorite })) };
      },
    },
    {
      name: 'pocket_save', annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      description: 'Guarda un sitio web en Pocket (pocket/, con su git). Sin título, lo lee de la propia web. Úsalo para apuntar la documentación o las referencias que vayas encontrando.',
      inputSchema: obj({ url: S('Dirección del sitio'), title: S('Título'), notes: S('Para qué sirve o por qué se guarda'), folder: S('Carpeta (p. ej. Documentación o Diseño/Iconos)'), tags: { type: 'array', items: { type: 'string' }, description: 'Etiquetas' }, status: S('pending (por ver, por defecto), exploring, seen o reference') }, ['url']),
      write: true,
      run: async (a) => {
        let meta = {};
        if (!a.title) { try { meta = await fetchMeta(a.url); } catch { /* sin conexión: se guarda con la dirección */ } }
        const s = saveSite(root, { url: a.url, title: a.title || meta.title, description: a.notes ?? meta.description ?? '', folder: a.folder || '', tags: a.tags, status: a.status, image: meta.image, icon: meta.icon });
        return { saved: s.id, title: s.title, folder: s.folder };
      },
    },
  ];
}

/* ---------- el planner, a través de su propio MCP ---------- */

// Las herramientas del MCP del planner que se ofrecen aquí (con el prefijo planner_). attach_file adjunta un fichero
// del equipo: solo en conexiones locales.
const PLANNER = {
  read_brief: 'planner_brief', project_overview: 'planner_overview', search_issues: 'planner_search_issues', search: 'planner_search',
  checklist: 'planner_checklist', get_issue: 'planner_get_issue', recent_activity: 'planner_recent_activity',
  add_brief_note: 'planner_add_brief_note', create_issue: 'planner_create_issue', update_issue: 'planner_update_issue', move_issue: 'planner_move_issue',
  add_comment: 'planner_add_comment', link_issues: 'planner_link_issues', manage_sprint: 'planner_manage_sprint', attach_file: 'planner_attach_file',
};
const PLANNER_READ = new Set(['read_brief', 'project_overview', 'search_issues', 'search', 'checklist', 'get_issue', 'recent_activity']);
const PLANNER_LOCAL = new Set(['attach_file']);
const PLANNER_ABOUT = {
  read_brief: 'Lee el brief del proyecto', project_overview: 'Estados, tipos, personas y sprints del planner', search_issues: 'Busca tickets con filtros',
  search: 'Busca en tickets y comentarios', checklist: 'Lee o marca la checklist de un ticket', get_issue: 'Lee un ticket con sus comentarios y enlaces',
  recent_activity: 'Lo último que ha pasado en el planner', add_brief_note: 'Añade una nota al brief', create_issue: 'Crea un ticket',
  update_issue: 'Cambia los campos de un ticket', move_issue: 'Cambia el estado de un ticket', add_comment: 'Comenta en un ticket',
  link_issues: 'Enlaza dos tickets', manage_sprint: 'Crea, empieza o cierra sprints', attach_file: 'Adjunta un fichero de este ordenador a un ticket',
};

/** Las herramientas que ofrece el MCP, para enseñarlas en el dashboard: nombre, qué hace y si cambia el proyecto. */
export function describeTools(root) {
  const own = ownTools(root).map((t) => ({ name: t.name, description: t.description, write: !!t.write, group: 'proyecto' }));
  const planner = Object.entries(PLANNER).map(([orig, name]) => ({ name, description: PLANNER_ABOUT[orig], write: !PLANNER_READ.has(orig), group: 'planner', localOnly: PLANNER_LOCAL.has(orig) }));
  return [...own, ...(isBuilt() && hasPlanner(root) ? planner : [])];
}

class PlannerBridge {
  constructor(root, clientInfo) { this.root = root; this.clientInfo = clientInfo; this.seq = 0; this.pending = new Map(); this.child = null; this.ready = null; }
  tools() {
    this.ready ??= (async () => {
      this.child = spawn(process.execPath, [path.join(DIST, 'cli.js'), 'mcp'], { cwd: plannerDir(this.root), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
      readline.createInterface({ input: this.child.stdout }).on('line', (line) => {
        let m;
        try { m = JSON.parse(line); } catch { return; }
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.error) p.reject(new NecoError(m.error.message)); else p.resolve(m.result);
      });
      this.child.on('exit', () => { for (const p of this.pending.values()) p.reject(new NecoError('El planner se ha cerrado')); this.pending.clear(); this.child = null; this.ready = null; });
      await this.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: this.clientInfo });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
      return (await this.request('tools/list', {})).tools || [];
    })();
    return this.ready;
  }
  request(method, params) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      if (!this.child) { reject(new NecoError('El planner no está en marcha')); return; }
      this.pending.set(id, { resolve, reject });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      setTimeout(() => { if (this.pending.delete(id)) reject(new NecoError('El planner no ha respondido a tiempo')); }, 60000).unref();
    });
  }
  async call(name, args) { await this.tools(); return this.request('tools/call', { name, arguments: args }); }
  close() { this.child?.kill(); this.child = null; }
}

/* ---------- la sesión: protocolo, modos y registro ---------- */

/** Nombres amables de los clientes más comunes (vienen en clientInfo.name). */
const NICE = { 'claude-code': 'Claude Code', 'claude-ai': 'Claude', claude: 'Claude', 'openai-mcp': 'ChatGPT', chatgpt: 'ChatGPT', codex: 'Codex', 'codex-mcp-client': 'Codex', 'gemini-cli-mcp-client': 'Gemini CLI', gemini: 'Gemini', opencode: 'OpenCode', cursor: 'Cursor', vscode: 'VS Code', 'Visual Studio Code': 'VS Code' };
export const niceClient = (name) => NICE[name] || NICE[String(name || '').toLowerCase()] || String(name || 'IA');

/**
 * Una conexión de una IA. handle(mensaje JSON-RPC) → respuesta (o null si era una notificación).
 *   mode: 'read' | 'write'   via: 'stdio' | 'local' | 'remote'   connection: nombre de la conexión (las de HTTP)
 *   planner: false para no ofrecer las herramientas del planner (si el proyecto ya tiene su MCP aparte)
 */
export function createSession({ root, mode = 'write', via = 'stdio', ip = null, connection = null, planner = true, log = true }) {
  let client = { name: 'IA', version: '', connection };
  let bridge = null;
  let known;
  const secrets = () => {
    known ??= valuesToMask(root);
    return known;
  };
  const mask = (text) => secrets().reduce((t, v) => t.split(v).join('***'), text);
  const own = [...(via === 'remote' ? [] : personTools(root)), ...ownTools(root, { via })];
  const usePlanner = planner && isBuilt() && hasPlanner(root);

  async function tools() {
    const list = own.filter((t) => mode === 'write' || !t.write).map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations }));
    if (usePlanner) {
      bridge ??= new PlannerBridge(root, { name: client.name, version: client.version });
      const theirs = await bridge.tools().catch(() => []);
      for (const t of theirs) {
        const alias = PLANNER[t.name];
        if (!alias || (mode === 'read' && !PLANNER_READ.has(t.name)) || (via === 'remote' && PLANNER_LOCAL.has(t.name))) continue;
        list.push({ name: alias, description: `[Planner] ${t.description}`, inputSchema: t.inputSchema, annotations: { readOnlyHint: PLANNER_READ.has(t.name), openWorldHint: false } });
      }
    }
    return list;
  }

  async function call(name, args) {
    const t = own.find((x) => x.name === name);
    if (t) {
      if (t.write && mode !== 'write') throw new NecoError(`${name} cambia el proyecto y esta conexión es de solo lectura`);
      const out = await t.run(args || {});
      return mask(typeof out === 'string' ? out : JSON.stringify(out, null, 2));
    }
    const original = Object.keys(PLANNER).find((k) => PLANNER[k] === name);
    if (original && usePlanner) {
      if (mode === 'read' && !PLANNER_READ.has(original)) throw new NecoError(`${name} cambia el proyecto y esta conexión es de solo lectura`);
      if (via === 'remote' && PLANNER_LOCAL.has(original)) throw new NecoError(`${name} solo está disponible desde este ordenador`);
      bridge ??= new PlannerBridge(root, { name: client.name, version: client.version });
      const r = await bridge.call(original, args || {});
      const text = mask((r?.content || []).map((c) => c.text || '').join('\n'));
      if (r?.isError) throw new NecoError(text || 'El planner devolvió un error');
      return text;
    }
    throw new NecoError(`Herramienta desconocida: ${name}`);
  }

  async function handle(msg) {
    const { id, method } = msg || {};
    const params = msg?.params || {};
    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    const fail = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
    if (!msg || msg.jsonrpc !== '2.0' || typeof method !== 'string') return id === undefined ? null : fail(-32600, 'Petición JSON-RPC no válida');
    if (id === undefined) return null; // notificaciones (initialized, cancelled…)
    try {
      if (method === 'initialize') {
        const info = params.clientInfo || {};
        client = { name: niceClient(info.name), version: info.version || '', connection };
        return ok({
          protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : '2025-06-18',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'necodemicon', title: 'Necodemicon', version: VERSION },
          instructions: `Necodemicon reúne el proyecto «${loadManifest(root, ROOT_WS).name}»: código, documentación, memoria, decisiones, planner y servicios. ` +
            'Empieza con project_overview. Busca con search_code y memory_search antes de leer ficheros enteros. Los tickets se gestionan con las herramientas planner_*. ' +
            `${via === 'remote' ? '' : 'Lee user_memory para saber con quién trabajas. '}Los secretos solo se ven por su nombre (secrets_list). ${mode === 'read' ? 'Esta conexión es de solo lectura. ' : ''}Todo lo que hagas queda registrado.`,
        });
      }
      if (method === 'ping') return ok({});
      if (method === 'tools/list') return ok({ tools: await tools() });
      if (method === 'resources/list') return ok({ resources: [] });
      if (method === 'resources/templates/list') return ok({ resourceTemplates: [] });
      if (method === 'prompts/list') return ok({ prompts: [] });
      if (method === 'tools/call') {
        const started = Date.now(), name = String(params.name || ''), args = params.arguments || {};
        let text, error = null;
        try { text = await call(name, args); } catch (e) { error = e.message || String(e); }
        if (log) {
          const personal = own.find((t) => t.name === name)?.personal;
          try { record(root, { client, via, ip, tool: name, args: personal ? {} : args, ok: !error, error, ms: Date.now() - started, result: error ? '' : personal ? '(privado)' : text }, { known: secrets() }); } catch { /* el registro no debe tumbar la llamada */ }
        }
        return ok(error ? { content: [{ type: 'text', text: error }], isError: true } : { content: [{ type: 'text', text }] });
      }
      return fail(-32601, `Método no soportado: ${method}`);
    } catch (e) {
      return fail(-32603, e.message || String(e));
    }
  }

  return { handle, close: () => bridge?.close(), get client() { return client; }, mode, via };
}

/** `neco mcp serve`: el MCP por stdio, una petición JSON-RPC por línea. */
export async function serveStdio({ root, mode = 'write', planner = true }) {
  const s = createSession({ root, mode, via: 'stdio', planner });
  const write = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON no válido' } }); return; }
    // Una tras otra: las escrituras no deben cruzarse.
    queue = queue.then(async () => { for (const m of [].concat(msg)) { const r = await s.handle(m); if (r) write(r); } });
  });
  await new Promise((resolve) => rl.on('close', resolve));
  await queue;
  s.close();
}
