// Operaciones de alto nivel compartidas por la CLI y la consola web.
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { KINDS, KIND_SINGULAR, NecoError, writeText, writeYaml, exists, slug, withFrontmatter } from './util.js';
import { loadManifest, updateRaw, runtimeDir, entry, toList, ASSISTANT_IDS, ROOT_WS } from './manifest.js';
import { resolveResources, catalog, localBase, loadResource } from './resources.js';
import { ASSISTANTS, launchSpec } from './assistants.js';
import { shellLine } from './launch.js';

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

/** Crea un recurso local en .necodemicon/resources y lo activa. */
export function newResource(root, ws, kind, name, { description = '', body = '' } = {}) {
  kind = normKind(kind);
  const n = slug(name);
  if (!n) throw new NecoError('Nombre inválido');
  const base = localBase(root);
  if (loadResource(base, kind, n)) throw new NecoError(`Ya existe el recurso local ${kind}/${n}`);
  const desc = description || `Describe aquí el ${KIND_SINGULAR[kind]} ${n}`;
  switch (kind) {
    case 'skills':
      writeText(path.join(base, 'skills', n, 'SKILL.md'), withFrontmatter({ name: n, description: desc }, body || `# ${n}\n\nInstrucciones paso a paso de la skill.\n`));
      break;
    case 'hooks':
      writeYaml(path.join(base, 'hooks', `${n}.yaml`), { description: desc, event: 'post-tool', matcher: 'edit', command: 'echo "hook ' + n + '"' });
      break;
    case 'mcps':
      writeYaml(path.join(base, 'mcps', `${n}.yaml`), { description: desc, transport: 'stdio', command: 'npx', args: ['-y', 'paquete-mcp'] });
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
  addResource(root, ws, kind, n, 'local');
  return loadResource(base, kind, n);
}

/** Lanza un asistente en una terminal nueva dentro del runtime. */
export function launchAssistant(root, ws, id, { inline = false } = {}) {
  const a = ASSISTANTS[id];
  if (!a) throw new NecoError(`Asistente desconocido: ${id}`);
  const m = loadManifest(root, ws);
  const cwd = runtimeDir(root, m);
  if (!exists(path.join(cwd, 'AGENTS.md'))) throw new NecoError('El runtime no está instalado. Ejecuta `neco install` primero.');
  const spec = launchSpec(id, cwd);
  if (inline) {
    const r = spawnSync(spec.command, spec.args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
    return { cwd, code: r.status };
  }
  const opts = { cwd, detached: true, stdio: 'ignore', windowsHide: false };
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

export function openUrl(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref(); } catch { /* sin navegador */ }
}

export function assistantAvailable(id) {
  const cmd = ASSISTANTS[id]?.command;
  if (!cmd) return false;
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', windowsHide: true });
  return r.status === 0;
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
