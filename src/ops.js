// Operaciones de alto nivel compartidas por la CLI y la consola web.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import YAML from 'yaml';
import { KINDS, KIND_SINGULAR, NecoError, copyDir, isInside, listDir, necoEnv, readText, rmrf, writeText, writeYaml, exists, slug, withFrontmatter } from './util.js';
import { DIR, loadManifest, listWorkspaces, updateRaw, entry, toList, ASSISTANT_IDS, ROOT_WS } from './manifest.js';
import { PROFILES, parseRule } from './permissions.js';
import { resolveResources, catalog, localBase, loadResource } from './resources.js';
import { ASSISTANTS, launchSpec } from './assistants.js';
import { shellLine } from './launch.js';
import { ensureRuntime } from './install.js';
import { assistantPath } from './harness.js';

export function normKind(k) {
  if (!k) throw new NecoError('Falta el tipo de recurso');
  const plural = KINDS.includes(k) ? k : KINDS.find((x) => KIND_SINGULAR[x] === k);
  if (!plural) throw new NecoError(`Tipo desconocido: ${k}. Usa: ${KINDS.join(', ')}`);
  return plural;
}

export function addResource(root, ws, kind, name, from) {
  kind = normKind(kind);
  const m = loadManifest(root, ws);
  const found = catalog(root, m, { kind }).find((i) => i.name === name && (!from || i.source === from));
  if (!found) throw new NecoError(`No se encontró ${KIND_SINGULAR[kind]} "${name}"${from ? ` en ${from}` : ''}. Busca con \`neco marketplace\`.`);
  updateRaw(root, ws, (raw) => {
    raw[kind] = toList(raw[kind]).filter((e) => entry(e).name !== name);
    raw[kind].push(from && from !== 'local' && found.source !== 'builtin' ? { name, from } : name);
    // De una colección de este ordenador: se apunta en el proyecto, para que se encuentre también en otros.
    if (found.source !== 'local' && !(m.marketplace || []).includes(found.source)) raw.marketplace = [...(raw.marketplace || []), found.source];
  });
  return found;
}

export function removeResource(root, ws, kind, name) {
  kind = normKind(kind);
  let removed = false;
  updateRaw(root, ws, (raw) => {
    const before = toList(raw[kind]).length;
    raw[kind] = toList(raw[kind]).filter((e) => entry(e).name !== name);
    removed = raw[kind].length !== before;
  });
  if (!removed) {
    const { resources } = resolveResources(root, loadManifest(root, ws));
    const r = resources[kind].find((x) => x.name === name);
    if (r?.fromTemplate) throw new NecoError(`"${name}" viene de la plantilla ${r.origin}: quita la plantilla para eliminarlo`);
    if (r && ws !== ROOT_WS) throw new NecoError(`"${name}" se hereda del workspace root`);
    throw new NecoError(`"${name}" no está en el workspace ${ws}`);
  }
}

export function addTemplate(root, ws, ref) {
  if (!ref.includes('#')) ref = `builtin#templates/${ref.replace(/^templates\//, '')}`;
  updateRaw(root, ws, (raw) => {
    raw.templates = raw.templates || [];
    if (raw.templates.includes(ref)) throw new NecoError(`La plantilla ya está activa: ${ref}`);
    raw.templates.push(ref);
  });
  return ref;
}

export function removeTemplate(root, ws, ref) {
  updateRaw(root, ws, (raw) => {
    const before = (raw.templates || []).length;
    raw.templates = (raw.templates || []).filter((t) => t !== ref && !t.endsWith(`#templates/${ref}`));
    if (raw.templates.length === before) throw new NecoError(`La plantilla no está en ${ws}: ${ref}`);
  });
}

export function setAssistants(root, ws, list) {
  const bad = list.filter((a) => !ASSISTANT_IDS.includes(a));
  if (bad.length) throw new NecoError(`Asistentes desconocidos: ${bad.join(', ')}. Disponibles: ${ASSISTANT_IDS.join(', ')}`);
  updateRaw(root, ws, (raw) => { raw.assistants = [...new Set(list)]; });
}

export function setDefaultAssistant(root, ws, id) {
  if (!ASSISTANT_IDS.includes(id)) throw new NecoError(`Asistente desconocido: ${id}. Disponibles: ${ASSISTANT_IDS.join(', ')}`);
  updateRaw(root, ws, (raw) => {
    const list = raw.assistants || [];
    if (!list.includes(id)) raw.assistants = [...list, id];
    raw.default = id;
  });
}

export function addMarketplace(root, ws, ref) {
  updateRaw(root, ws, (raw) => {
    raw.marketplace = raw.marketplace || [];
    if (!raw.marketplace.includes(ref)) raw.marketplace.push(ref);
  });
}

export function removeMarketplace(root, ws, ref) {
  updateRaw(root, ws, (raw) => { raw.marketplace = (raw.marketplace || []).filter((x) => x !== ref); });
}

/** Crea un recurso propio del proyecto (en resources/ del manifiesto) y lo activa. */
export function newResource(root, ws, kind, name, opts) {
  const r = writeNewResource(localBase(root), kind, name, opts);
  addResource(root, ws, r.kind, r.name, 'local');
  return r;
}

/** Escribe los ficheros de un recurso nuevo en una carpeta con la estructura de un marketplace. */
export function writeNewResource(base, kind, name, { description = '', body = '' } = {}) {
  kind = normKind(kind);
  const n = slug(name);
  if (!n) throw new NecoError('Nombre inválido');
  if (loadResource(base, kind, n)) throw new NecoError(`Ya existe ${kind}/${n}`);
  const desc = description || `Describe aquí el ${KIND_SINGULAR[kind]} ${n}`;
  switch (kind) {
    case 'skills':
      writeText(path.join(base, 'skills', n, 'SKILL.md'), withFrontmatter({ name: n, description: desc }, body || `# ${n}\n\nInstrucciones paso a paso de la skill.\n`));
      break;
    case 'hooks':
      writeYaml(path.join(base, 'hooks', `${n}.yaml`), { description: desc, event: 'post-tool', matcher: 'edit', command: 'echo "hook ' + n + '"' });
      break;
    case 'mcps':
      writeYaml(path.join(base, 'mcps', `${n}.yaml`), { description: desc, transport: 'stdio', command: 'npx', args: ['-y', 'cambia-esto-por-el-paquete'] });
      break;
    case 'tools':
      writeYaml(path.join(base, 'tools', n, 'tool.yaml'), {
        description: desc, scope: 'workspace',
        check: 'node --version',
        install: { windows: 'echo instalar en Windows', posix: 'echo instalar en Linux/macOS' },
        health: 'node --version',
        goals: [{ name: 'hola', description: 'Ejemplo de goal con un input', inputs: [{ name: 'nombre', default: 'mundo' }], run: 'node -e "console.log(\'hola \' + process.env.NECO_INPUT_NOMBRE)"' }],
      });
      break;
    case 'components':
      writeYaml(path.join(base, 'components', n, 'component.yaml'), {
        description: desc, type: 'snippet', stack: ['js'], tags: [], files: [`${n}.js`], test: 'node --test',
        usage: `import { ${n.replace(/-(.)/g, (_, x) => x.toUpperCase())} } from './${n}.js'\n`,
      });
      writeText(path.join(base, 'components', n, `${n}.js`), `// Código probado que la IA integrará tal cual.\nexport function ${n.replace(/-(.)/g, (_, x) => x.toUpperCase())}() {\n  return true;\n}\n`);
      writeText(path.join(base, 'components', n, `${n}.test.mjs`), `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { ${n.replace(/-(.)/g, (_, x) => x.toUpperCase())} } from './${n}.js';\n\ntest('funciona', () => assert.equal(${n.replace(/-(.)/g, (_, x) => x.toUpperCase())}(), true));\n`);
      break;
    case 'agents':
      writeText(path.join(base, 'agents', `${n}.md`), withFrontmatter({ description: desc }, body || `Eres un agente especializado en ${n}.\n`));
      break;
    default:
      writeText(path.join(base, kind, `${n}.md`), withFrontmatter({ description: desc }, body || `# ${n}\n\n`));
  }
  return loadResource(base, kind, n);
}

/** Lanza un asistente en una terminal nueva dentro del runtime. */
export function launchAssistant(root, ws, id, { inline = false } = {}) {
  const a = ASSISTANTS[id];
  if (!a) throw new NecoError(`Asistente desconocido: ${id}`);
  const cwd = ensureRuntime(root, ws);
  const spec = launchSpec(id, cwd);
  if (inline) {
    const r = spawnSync(spec.command, spec.args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
    return { cwd, code: r.status };
  }
  const opts = { cwd, detached: true, stdio: 'ignore', windowsHide: false, env: necoEnv({ NECO_ROOT: root, NECO_WORKSPACE: ws }) };
  let child;
  if (process.platform === 'win32') {
    child = spawn('cmd.exe', ['/c', 'start', `"${a.name}"`, 'cmd.exe', '/k', [spec.command, ...spec.args].join(' ')], { ...opts, shell: false, windowsVerbatimArguments: true });
  } else if (process.platform === 'darwin') {
    const script = `tell application "Terminal" to do script "cd ${cwd.replace(/"/g, '\\"')} && ${[spec.command, ...spec.args].join(' ')}"`;
    child = spawn('osascript', ['-e', script], opts);
  } else {
    child = spawn('x-terminal-emulator', ['-e', `bash -lc 'cd "${cwd}" && ${[spec.command, ...spec.args].join(' ')}; exec bash'`], opts);
  }
  child.on('error', () => {});
  child.unref();
  return { cwd, command: shellLine(spec) };
}

/** Abre una dirección en el navegador o una carpeta en el explorador del sistema. */
export function openUrl(target) {
  // En Windows no se usa `cmd /c start`: cmd interpretaría los «&» de la dirección.
  const [cmd, args] = process.platform === 'win32' ? (/^https?:/.test(target) ? ['rundll32', ['url.dll,FileProtocolHandler', target]] : ['explorer.exe', [target]]) : process.platform === 'darwin' ? ['open', [target]] : ['xdg-open', [target]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); } catch { /* sin navegador */ }
}

export const assistantAvailable = (id) => assistantPath(id) !== null;

/* ---------- ver y editar recursos ---------- */

const isLocal = (root, r) => isInside(localBase(root), r.file || r.dir);

function resolved(root, ws, kind, name) {
  const r = resolveResources(root, loadManifest(root, ws)).resources[kind].find((x) => x.name === name && !x.missing);
  if (!r) throw new NecoError(`"${name}" no está en el workspace ${ws}`);
  return r;
}

/** Fichero principal de un recurso. Solo se editan los propios del proyecto; los demás se personalizan antes. */
export function resourceFile(root, ws, kind, name) {
  const r = resolved(root, ws, normKind(kind), name);
  const editable = isLocal(root, r);
  return { kind: normKind(kind), name, origin: r.origin, editable, path: editable ? path.relative(root, r.file).split(path.sep).join('/') : null, text: readText(r.file, '') };
}

export function saveResourceFile(root, ws, kind, name, text) {
  const r = resolved(root, ws, normKind(kind), name);
  if (!isLocal(root, r)) throw new NecoError(`"${name}" es del marketplace: personalízalo para poder editarlo`);
  if (/\.ya?ml$/.test(r.file)) { try { YAML.parse(text); } catch (e) { throw new NecoError(`YAML inválido: ${e.message.split('\n')[0]}`); } }
  if (!String(text || '').trim()) throw new NecoError('El recurso no puede quedar vacío');
  writeText(r.file, text);
}

/** Copia un recurso del marketplace a .necodemicon/resources: la copia lo sustituye y ya se puede editar. */
export function customizeResource(root, ws, kind, name) {
  kind = normKind(kind);
  const r = resolved(root, ws, kind, name);
  if (isLocal(root, r)) return r.file;
  const base = path.join(localBase(root), kind);
  if (r.dir) copyDir(r.dir, path.join(base, name)); else { fs.mkdirSync(base, { recursive: true }); fs.copyFileSync(r.file, path.join(base, path.basename(r.file))); }
  addResource(root, ws, kind, name, 'local');
  return loadResource(localBase(root), kind, name).file;
}

/** Vacía de la papelera del proyecto lo que lleva más de `days` días. */
export function emptyOldTrash(root, { days = 90 } = {}) {
  const dir = path.join(root, DIR, 'cache', 'papelera'), before = Date.now() - days * 864e5;
  let n = 0;
  for (const e of listDir(dir)) {
    // Cada cosa se guarda como «<cuándo>-<qué>».
    const at = Number(/^(\d{13})-/.exec(e.name)?.[1]);
    if (at && at < before) { rmrf(path.join(dir, e.name)); n++; }
  }
  return n;
}

/** Quita un recurso propio de todos los workspaces y guarda sus ficheros en .necodemicon/cache/papelera. */
export function deleteResource(root, kind, name) {
  kind = normKind(kind);
  const r = loadResource(localBase(root), kind, name);
  if (!r) throw new NecoError(`No hay ningún recurso propio ${kind}/${name}`);
  for (const ws of listWorkspaces(root)) updateRaw(root, ws, (raw) => { if (raw[kind]) raw[kind] = toList(raw[kind]).filter((e) => entry(e).name !== name); });
  const from = r.dir || r.file;
  const to = path.join(root, DIR, 'cache', 'papelera', `${Date.now()}-${kind}-${path.basename(from)}`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
  return to;
}

const lines = (v) => (Array.isArray(v) ? v : String(v || '').split(/\r?\n/)).map((x) => String(x).trim()).filter(Boolean);
const pairs = (v, sep) => (v && typeof v === 'object' && !Array.isArray(v) ? v : Object.fromEntries(lines(v).map((l) => { const i = l.indexOf(sep); if (i < 1) throw new NecoError(`Falta «${sep}» en «${l}»`); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })));

/** Crea o edita un MCP propio: remoto (url y cabeceras) o local (comando, argumentos y variables). */
export function saveMcp(root, ws, name, d = {}) {
  const n = slug(name || '');
  if (!n) throw new NecoError('Nombre inválido');
  let prev = {};
  try { prev = resolved(root, ws, 'mcps', n).data || {}; } catch { /* nuevo */ }
  // Lo que el formulario no enseña (requisitos, secretos, licencia…) se conserva.
  const doc = { description: String(d.description || prev.description || `MCP ${n}`), ...Object.fromEntries(['requires', 'secrets', 'license', 'info'].filter((k) => prev[k]).map((k) => [k, prev[k]])) };
  if (d.url) {
    if (!/^https?:\/\//.test(d.url)) throw new NecoError('La dirección debe empezar por http:// o https://');
    const headers = pairs(d.headers, ':');
    Object.assign(doc, { transport: d.transport === 'sse' ? 'sse' : 'http', url: String(d.url).trim(), ...(Object.keys(headers).length ? { headers } : {}) });
  } else if (d.command) {
    // Se admite el comando entero en una línea: «npx -y paquete».
    const [command, ...inline] = String(d.command).trim().split(/\s+/);
    const args = [...inline, ...lines(d.args)], env = pairs(d.env, '=');
    Object.assign(doc, { transport: 'stdio', command, ...(args.length ? { args } : {}), ...(Object.keys(env).length ? { env } : {}) });
  } else throw new NecoError('Indica el comando que lo arranca o su dirección');
  const file = path.join(localBase(root), 'mcps', `${n}.yaml`);
  const isNew = !exists(file);
  writeYaml(file, doc);
  if (isNew) addResource(root, ws, 'mcps', n, 'local');
  return { name: n, created: isNew };
}

/** Permisos de los asistentes: perfil y reglas (ver permissions.js). */
export function setPermissions(root, ws, { profile, allow, deny } = {}) {
  if (!PROFILES.includes(profile)) throw new NecoError(`Perfil desconocido: ${profile} (${PROFILES.join(', ')})`);
  const rules = (v) => { const l = lines(v); for (const r of l) { try { parseRule(r); } catch (e) { throw new NecoError(e.message); } } return l; };
  const a = rules(allow), b = rules(deny);
  updateRaw(root, ws, (raw) => {
    if (profile === 'standard' && !a.length && !b.length) delete raw.permissions;
    else raw.permissions = { profile, ...(a.length ? { allow: a } : {}), ...(b.length ? { deny: b } : {}) };
  });
}

export const HOOK_EVENT_IDS = ['session-start', 'prompt-submit', 'pre-tool', 'post-tool', 'stop'];
/** Crea o edita un hook local (si venía del marketplace, la copia local lo sustituye). */
export function saveHook(root, ws, name, data = {}) {
  const n = slug(name);
  if (!n) throw new NecoError('Nombre inválido');
  if (!HOOK_EVENT_IDS.includes(data.event)) throw new NecoError(`Evento no válido: ${data.event} (${HOOK_EVENT_IDS.join(', ')})`);
  if (!String(data.command || '').trim()) throw new NecoError('Falta el comando');
  const base = localBase(root);
  const isNew = !loadResource(base, 'hooks', n);
  const doc = { ...(data.description ? { description: String(data.description) } : {}), event: data.event };
  if (data.matcher) doc.matcher = String(data.matcher);
  doc.command = String(data.command);
  if (data.timeout) doc.timeout = Number(data.timeout);
  if (data.commands && Object.keys(data.commands).length) doc.commands = data.commands;
  writeYaml(path.join(base, 'hooks', `${n}.yaml`), doc);
  try { addResource(root, ws, 'hooks', n, 'local'); } catch (e) { if (isNew) throw e; }
  return { name: n, created: isNew };
}
