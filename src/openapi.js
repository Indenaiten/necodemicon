// OpenAPI / Swagger: encuentra las especificaciones del proyecto (openapi.yaml, swagger.json…), las lee, las valida,
// las guarda y prueba sus peticiones contra la API (solo en este ordenador o en los servidores que declara la propia
// especificación, para no convertirse en un proxy abierto).
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { NecoError, exists, isInside } from './util.js';

const SKIP = new Set(['worktrees', 'node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', 'coverage', 'vendor', 'target', '.venv', 'venv', '__pycache__', 'runtimes', '.necodemicon', 'notebook', 'pocket', 'media', '.docusaurus']);
const NAME = /^(openapi|swagger|api|spec|.+\.(openapi|swagger))\.(ya?ml|json)$/i;
const MAX = 5 * 1024 * 1024;
const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const posix = (p) => p.split(path.sep).join('/');

function specPath(root, rel) {
  const abs = path.resolve(root, String(rel || ''));
  if (!isInside(root, abs) || !/\.(ya?ml|json)$/i.test(abs)) throw new NecoError('Esa especificación está fuera del proyecto o no es YAML ni JSON');
  return abs;
}

/** Las especificaciones del proyecto (y de sus apps): por el nombre del fichero y por su contenido. */
export function findSpecs(root) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 6 || out.length >= 200) return;
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (e.isDirectory()) { if (!SKIP.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name), depth + 1); continue; }
      if (!e.isFile() || !/\.(ya?ml|json)$/i.test(e.name)) continue;
      const abs = path.join(dir, e.name);
      // Por el nombre, o un .yaml/.json cualquiera de una carpeta api/, docs/ o spec/ que empiece como una especificación.
      if (!NAME.test(e.name) && !/(^|[\\/])(api|apis|docs|spec|specs|openapi|swagger)$/i.test(dir)) continue;
      let head = '';
      try { const fd = fs.openSync(abs, 'r'); const b = Buffer.alloc(4096); const n = fs.readSync(fd, b, 0, 4096, 0); fs.closeSync(fd); head = b.toString('utf8', 0, n); } catch { continue; }
      const v = /(?:^|[\n{,])\s*["']?(openapi|swagger)["']?\s*:\s*["']?(\d[\d.]*)/.exec(head);
      if (!v) continue;
      const title = /(?:^|[\n{,])\s*["']?title["']?\s*:\s*["']?([^"'\n,}]+)/.exec(head)?.[1]?.trim();
      out.push({ path: posix(path.relative(root, abs)), kind: v[1].toLowerCase(), version: v[2], title: title || e.name, size: fs.statSync(abs).size });
    }
  };
  walk(root, 0);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

const seen = new Map();
/** Las mismas, leídas: qué operaciones tiene cada una, sus servidores y sus avisos (para las cards). Se recuerdan mientras no cambien. */
export function listSpecs(root) {
  return findSpecs(root).map((s) => {
    const abs = path.join(root, s.path), at = fs.statSync(abs).mtime.toISOString(), had = seen.get(abs);
    if (had?.modified === at) return { ...had, path: s.path };
    let more = { error: null };
    try {
      const r = readSpec(root, s.path), sp = r.spec, methods = {};
      if (r.error) more.error = r.error.message;
      else {
        const ops = Object.values(sp.paths || {}).flatMap((item) => METHODS.filter((m) => item?.[m]).map((m) => { methods[m] = (methods[m] || 0) + 1; return item[m]; }));
        more = { error: null, title: String(sp.info?.title || s.title), about: String(sp.info?.description || sp.info?.summary || ''), apiVersion: String(sp.info?.version ?? ''), methods, operations: ops.length, schemas: Object.keys(sp.components?.schemas || sp.definitions || {}).length,
          tags: [...new Set([...(sp.tags || []).map((t) => t?.name), ...ops.flatMap((o) => o.tags || [])])].filter(Boolean).slice(0, 12), servers: (sp.servers || []).map((x) => String(x?.url || '')).filter(Boolean), errors: r.issues.filter((i) => i.level === 'error').length, warnings: r.issues.filter((i) => i.level === 'warning').length };
      }
    } catch (e) { more.error = e.message; }
    const out = { ...s, ...more, modified: at };
    seen.set(abs, out);
    return out;
  });
}

/** YAML o JSON → objeto. Los errores dicen la línea. */
export function parseSpec(text, format) {
  const t = String(text || '');
  if (format === 'json' || (!format && /^\s*[{[]/.test(t))) {
    try { return { spec: JSON.parse(t), format: 'json' }; } catch (e) {
      const at = /position (\d+)/.exec(e.message)?.[1];
      const line = at ? t.slice(0, Number(at)).split('\n').length : null;
      return { spec: null, format: 'json', error: { line, message: `JSON no válido${line ? ` en la línea ${line}` : ''}: ${e.message.replace(/^.*?:\s*/, '')}` } };
    }
  }
  const doc = YAML.parseDocument(t, { prettyErrors: true, uniqueKeys: false });
  if (doc.errors.length) { const e = doc.errors[0]; return { spec: null, format: 'yaml', error: { line: e.linePos?.[0]?.line ?? null, message: `YAML no válido${e.linePos?.[0]?.line ? ` en la línea ${e.linePos[0].line}` : ''}: ${e.message.split('\n')[0]}` } }; }
  return { spec: doc.toJS({ maxAliasCount: 200 }), format: 'yaml' };
}

/** Comprobaciones que más fallan: versión, info, rutas, respuestas, $ref rotos, operationId repetidos, parámetros de ruta. */
export function validate(spec) {
  const issues = [];
  const add = (level, where, message) => issues.push({ level, path: where, message });
  if (!spec || typeof spec !== 'object') return [{ level: 'error', path: '', message: 'La especificación está vacía' }];
  const v3 = typeof spec.openapi === 'string', v2 = String(spec.swagger || '') === '2.0';
  if (!v3 && !v2) add('error', 'openapi', 'Falta «openapi: 3.x» (o «swagger: "2.0"»)');
  if (v3 && !/^3\.[01]\.\d+$/.test(spec.openapi)) add('warning', 'openapi', `Versión ${spec.openapi}: se esperan 3.0.x o 3.1.x`);
  if (!spec.info?.title) add('error', 'info.title', 'Falta el título (info.title)');
  if (!spec.info?.version) add('error', 'info.version', 'Falta la versión (info.version)');
  if (!spec.paths || typeof spec.paths !== 'object') add(v3 && spec.openapi.startsWith('3.1') ? 'warning' : 'error', 'paths', 'No hay rutas (paths)');
  const ids = new Map();
  for (const [p, item] of Object.entries(spec.paths || {})) {
    if (!p.startsWith('/')) add('error', `paths.${p}`, `La ruta «${p}» debe empezar por /`);
    const tpl = [...p.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
    for (const m of METHODS) {
      const op = item?.[m];
      if (!op) continue;
      const where = `${m.toUpperCase()} ${p}`;
      if (!op.responses || !Object.keys(op.responses).length) add('error', where, 'No tiene respuestas (responses)');
      if (op.operationId) { if (ids.has(op.operationId)) add('error', where, `operationId «${op.operationId}» repetido (también en ${ids.get(op.operationId)})`); else ids.set(op.operationId, where); }
      const params = [...(item.parameters || []), ...(op.parameters || [])].map((x) => (x?.$ref ? resolve(spec, x.$ref) : x)).filter(Boolean);
      for (const name of tpl) if (!params.some((x) => x.in === 'path' && x.name === name)) add('error', where, `Falta declarar el parámetro de ruta «${name}»`);
      for (const x of params) if (x.in === 'path' && !tpl.includes(x.name)) add('warning', where, `El parámetro de ruta «${x.name}» no aparece en la ruta`);
      if (!op.summary && !op.description) add('info', where, 'Sin resumen (summary): ayuda a entender la operación');
    }
  }
  // $ref que no llevan a ningún sitio.
  const seen = new Set();
  const walk = (node, where) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (typeof node.$ref === 'string' && node.$ref.startsWith('#/') && resolve(spec, node.$ref) === undefined) add('error', where, `$ref roto: ${node.$ref}`);
    for (const [k, v] of Object.entries(node)) walk(v, where ? `${where}.${k}` : k);
  };
  walk(spec, '');
  return issues.slice(0, 300);
}
export function resolve(spec, ref) {
  let cur = spec;
  for (const part of String(ref).replace(/^#\//, '').split('/')) { cur = cur?.[part.replace(/~1/g, '/').replace(/~0/g, '~')]; if (cur === undefined) return undefined; }
  return cur;
}

export function readSpec(root, rel) {
  const abs = specPath(root, rel);
  if (!exists(abs)) throw new NecoError(`No existe ${rel}`);
  if (fs.statSync(abs).size > MAX) throw new NecoError('La especificación pasa de 5 MB');
  const text = fs.readFileSync(abs, 'utf8');
  const r = parseSpec(text, /\.json$/i.test(abs) ? 'json' : 'yaml');
  return { path: posix(path.relative(root, abs)), text, format: r.format, spec: r.spec, error: r.error || null, issues: r.spec ? validate(r.spec) : [], modified: fs.statSync(abs).mtime.toISOString() };
}

/** Lo que se escribe en el editor, sin guardar: para la vista previa y los avisos. */
export function check(text, format) {
  const r = parseSpec(text, format);
  return { spec: r.spec, error: r.error || null, issues: r.spec ? validate(r.spec) : [] };
}

/** Guarda (solo si se puede leer: un YAML roto no pisa el fichero bueno). */
export function saveSpec(root, rel, text, { base } = {}) {
  const abs = specPath(root, rel);
  if (base && exists(abs) && fs.statSync(abs).mtime.toISOString() !== base) throw new NecoError('El fichero ha cambiado fuera de aquí desde que lo abriste');
  const r = parseSpec(text, /\.json$/i.test(abs) ? 'json' : 'yaml');
  if (r.error) throw new NecoError(`No se guarda: ${r.error.message}`);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, String(text));
  return readSpec(root, rel);
}

/* ---------- edición visual: cambios sueltos, sin tocar el resto del fichero (ni sus comentarios) ---------- */
const keyOf = (pair) => String(pair.key?.value ?? pair.key);
const pairAt = (map, key) => (YAML.isMap(map) ? map.items.find((p) => keyOf(p) === String(key)) : undefined);
const nodeAt = (doc, where) => where.reduce((n, k) => (YAML.isSeq(n) ? n.items[Number(k)] : pairAt(n, k)?.value), doc.contents);
/** Deja `node` con lo que dice `value`, cambiando solo lo distinto: los comentarios y el estilo de lo demás se conservan. */
function merge(doc, node, value) {
  const plain = value && typeof value === 'object' && !Array.isArray(value);
  if (plain && YAML.isMap(node)) {
    const keys = Object.keys(value);
    node.items = node.items.filter((p) => keys.includes(keyOf(p)));
    for (const k of keys) { const p = pairAt(node, k); if (p) p.value = merge(doc, p.value, value[k]); else node.items.push(doc.createPair(k, value[k])); }
    node.items.sort((a, b) => keys.indexOf(keyOf(a)) - keys.indexOf(keyOf(b)));
    return node;
  }
  if (Array.isArray(value) && YAML.isSeq(node)) { node.items = value.map((v, i) => merge(doc, node.items[i], v)); return node; }
  if (YAML.isScalar(node) && !plain && !Array.isArray(value)) { if (node.value !== value) node.value = value; return node; }
  if (YAML.isAlias(node) && JSON.stringify(node.toJS(doc)) === JSON.stringify(value)) return node;
  return doc.createNode(value);
}
function setAt(doc, where, value) {
  if (!YAML.isMap(doc.contents)) doc.contents = doc.createNode({});
  let n = doc.contents;
  for (const k of where.slice(0, -1)) {
    let next = YAML.isSeq(n) ? n.items[Number(k)] : pairAt(n, k)?.value;
    if (!YAML.isCollection(next)) { next = doc.createNode({}); const p = pairAt(n, k); if (p) p.value = next; else n.items.push(new YAML.Pair(doc.createNode(k), next)); }
    if (next.flow && !next.items.length) next.flow = false;
    n = next;
  }
  const last = where.at(-1);
  if (YAML.isSeq(n)) { n.items[Number(last)] = merge(doc, n.items[Number(last)], value); return; }
  const p = pairAt(n, last);
  if (p) p.value = merge(doc, p.value, value); else n.items.push(value instanceof YAML.Pair ? value : doc.createPair(String(last), value));
}
function removeAt(doc, where) {
  const parent = nodeAt(doc, where.slice(0, -1)), last = where.at(-1);
  if (YAML.isSeq(parent)) parent.items.splice(Number(last), 1); else if (YAML.isMap(parent)) parent.items = parent.items.filter((p) => keyOf(p) !== String(last));
}
/** Cambia el nombre de una clave sin moverla de sitio. */
function renameAt(doc, where, name) {
  const parent = nodeAt(doc, where.slice(0, -1)), p = pairAt(parent, where.at(-1));
  if (!p) throw new NecoError(`No existe «${where.at(-1)}» en la especificación`);
  if (String(name) === keyOf(p)) return;
  if (pairAt(parent, name)) throw new NecoError(`Ya existe «${name}»`);
  if (YAML.isScalar(p.key)) p.key.value = String(name); else p.key = doc.createNode(String(name));
}
function changeRefs(doc, from, to) {
  YAML.visit(doc, { Pair(_, p) { if (keyOf(p) === '$ref' && p.value?.value === from) p.value.value = to; } });
}
const EDIT_ROOTS = ['info', 'servers', 'tags', 'paths', 'components', 'definitions', 'externalDocs', 'security'];
function applyEdit(doc, e) {
  const where = Array.isArray(e.path) ? e.path.map(String) : [];
  if (!where.length || !EDIT_ROOTS.includes(where[0]) || where.some((k) => k === '__proto__')) throw new NecoError('Esa parte de la especificación no se puede editar así');
  if (e.op === 'remove') { removeAt(doc, where); return; }
  if (e.op === 'rename') {
    renameAt(doc, where, e.to);
    const kind = where.slice(0, -1).join('/');
    if (/^(components\/\w+|definitions)$/.test(kind)) changeRefs(doc, `#/${kind}/${where.at(-1)}`, `#/${kind}/${e.to}`);
    return;
  }
  if (e.op === 'operation') { // una operación entera, que puede cambiar de método o de ruta: path = ['paths', ruta, método]
    const [, route, method] = where, to = { route: String(e.route || ''), method: String(e.method || '').toLowerCase() };
    if (!to.route.startsWith('/')) throw new NecoError('La ruta debe empezar por /');
    if (!METHODS.includes(to.method)) throw new NecoError('Ese método no existe');
    const moved = to.route !== route || to.method !== method;
    if ((e.create || moved) && nodeAt(doc, ['paths', to.route, to.method])) throw new NecoError(`Ya existe ${to.method.toUpperCase()} ${to.route}`);
    if (moved && !e.create) {
      const item = nodeAt(doc, ['paths', route]);
      if (to.route !== route && item?.items.filter((p) => METHODS.includes(keyOf(p))).length === 1 && !nodeAt(doc, ['paths', to.route])) renameAt(doc, ['paths', route], to.route);
      else if (to.route !== route) {
        const pair = pairAt(item, method);
        removeAt(doc, where);
        if (pair) setAt(doc, ['paths', to.route, method], doc.createNode({})), pairAt(nodeAt(doc, ['paths', to.route]), method).value = pair.value;
      }
      if (to.method !== method) renameAt(doc, ['paths', to.route, method], to.method);
    }
    setAt(doc, ['paths', to.route, to.method], e.value || {});
    return;
  }
  if (e.op !== 'set') throw new NecoError('Cambio desconocido');
  setAt(doc, where, e.value);
}
/** Las líneas que solo cambian en los espacios de `[ a ]` o `{ a }` vuelven a como las escribió su autor. */
function keepLines(before, after) {
  const norm = (l) => l.replace(/([[{]) +/g, '$1').replace(/ +([\]}])/g, '$1').trimEnd();
  const lines = before.split(/\r?\n/), exact = new Set(lines), by = new Map(lines.map((l) => [norm(l), l]));
  return after.split('\n').map((l) => (exact.has(l) ? l : by.get(norm(l)) ?? l)).join('\n');
}
/** Aplica cambios sueltos ({ op, path, … }) y guarda. El YAML conserva comentarios, orden y estilo; el JSON, su sangría. */
export function editSpec(root, rel, edits, { base } = {}) {
  const now = readSpec(root, rel);
  if (now.error) throw new NecoError(`No se puede editar hasta corregirla: ${now.error.message}`);
  const json = now.format === 'json', text = now.text;
  const doc = json ? new YAML.Document(now.spec) : YAML.parseDocument(text, { uniqueKeys: false });
  for (const e of (Array.isArray(edits) ? edits : []).slice(0, 200)) applyEdit(doc, e || {});
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const out = json
    ? `${JSON.stringify(doc.toJS(), null, /\n(\s+)"/.exec(text)?.[1]?.replace(/\r/g, '') || 2)}\n`
    : keepLines(text, doc.toString({ lineWidth: 0, singleQuote: (text.match(/(^|[\s[{])'/gm) || []).length >= (text.match(/(^|[\s[{])"/gm) || []).length, indent: Math.min(8, Math.max(2, /^( +)[^\s#-]/m.exec(text)?.[1].length || 2)), indentSeq: !/^( *)[^\s#-][^\n]*:\r?\n\1- /m.test(text), flowCollectionPadding: /[[{] +[^\s\]}]/.test(text) }));
  return saveSpec(root, rel, eol === '\n' ? out : out.replace(/\r?\n/g, eol), { base: base || now.modified });
}

const STARTER = (title) => `openapi: 3.1.0
info:
  title: ${title}
  version: 0.1.0
  description: Qué hace esta API y para quién es.
servers:
  - url: http://localhost:3000
    description: En este ordenador
tags:
  - name: Salud
paths:
  /health:
    get:
      tags: [Salud]
      summary: Comprueba que la API responde
      operationId: getHealth
      responses:
        '200':
          description: Todo bien
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Health'
components:
  schemas:
    Health:
      type: object
      required: [status]
      properties:
        status:
          type: string
          example: ok
`;
export function newSpec(root, { path: rel = 'openapi.yaml', title = 'Mi API' } = {}) {
  const abs = specPath(root, rel);
  if (exists(abs)) throw new NecoError(`Ya existe ${rel}`);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, /\.json$/i.test(abs) ? `${JSON.stringify(YAML.parse(STARTER(title)), null, 2)}\n` : STARTER(String(title).replace(/[:#\n]/g, ' ')));
  return readSpec(root, rel);
}

/** Cambia el título, el fichero o los dos. */
export function renameSpec(root, rel, { title, to } = {}) {
  const now = readSpec(root, rel);
  if (to && posix(path.normalize(String(to))) !== now.path) {
    const a = specPath(root, rel), b = specPath(root, to);
    if (path.extname(a).toLowerCase() === '.json' !== (path.extname(b).toLowerCase() === '.json')) throw new NecoError('Cambiar entre YAML y JSON no es cambiar el nombre: duplícala con el otro formato');
    if (exists(b)) throw new NecoError(`Ya existe ${to}`);
    fs.mkdirSync(path.dirname(b), { recursive: true });
    fs.renameSync(a, b);
    rel = posix(path.relative(root, b));
  }
  const t = String(title || '').trim();
  return t && t !== now.spec?.info?.title ? editSpec(root, rel, [{ op: 'set', path: ['info', 'title'], value: t }]) : readSpec(root, rel);
}
/** Una copia con otro nombre, también de YAML a JSON o al revés. */
export function copySpec(root, rel, { title, to } = {}) {
  const from = readSpec(root, rel), abs = specPath(root, to);
  if (exists(abs)) throw new NecoError(`Ya existe ${to}`);
  const json = /\.json$/i.test(abs), same = json === (from.format === 'json');
  if (!same && from.error) throw new NecoError(`No se puede convertir hasta corregirla: ${from.error.message}`);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, same ? from.text : json ? `${JSON.stringify(from.spec, null, 2)}\n` : YAML.stringify(from.spec, { lineWidth: 0 }));
  return from.error ? readSpec(root, to) : renameSpec(root, to, { title });
}
/** La borra y devuelve su texto, para poder deshacerlo. */
export function deleteSpec(root, rel) {
  const s = readSpec(root, rel);
  if (!s.error && !s.spec?.openapi && !s.spec?.swagger) throw new NecoError(`${rel} no es una especificación OpenAPI`);
  fs.rmSync(specPath(root, rel));
  return { path: s.path, text: s.text };
}

/* ---------- probar una petición ---------- */
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|[\w-]+\.localhost|[\w.-]+\.test)$/i;
/** Hace la petición desde el servidor (el navegador no puede por CORS). Solo a este ordenador o a un servidor de la especificación. */
export async function tryRequest(root, { spec: rel, method = 'GET', url, headers = {}, body }) {
  let u;
  try { u = new URL(String(url)); } catch { throw new NecoError('La dirección no es válida'); }
  if (!/^https?:$/.test(u.protocol)) throw new NecoError('Solo http o https');
  const servers = rel ? (readSpec(root, rel).spec?.servers || []).map((s) => { try { return new URL(String(s.url).replace(/\{[^}]+\}/g, 'x')).origin; } catch { return null; } }).filter(Boolean) : [];
  if (!LOCAL.test(u.hostname) && !servers.includes(u.origin)) throw new NecoError(`Por seguridad solo se prueban APIs de este ordenador o los servidores de la especificación (${u.host} no está en «servers»)`);
  const m = String(method).toUpperCase();
  if (!METHODS.includes(m.toLowerCase())) throw new NecoError('Método no válido');
  const clean = Object.fromEntries(Object.entries(headers || {}).filter(([k, v]) => /^[\w-]+$/.test(k) && v !== '' && v != null && !/^(host|content-length|connection)$/i.test(k)).map(([k, v]) => [k, String(v)]));
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 30000);
  const start = Date.now();
  try {
    const res = await fetch(u, { method: m, headers: clean, body: m === 'GET' || m === 'HEAD' || body == null || body === '' ? undefined : String(body), redirect: 'manual', signal: ctrl.signal });
    const chunks = []; let size = 0, cut = false;
    if (res.body) for await (const c of res.body) { size += c.length; if (size > 1024 * 1024) { cut = true; break; } chunks.push(c); }
    return { status: res.status, statusText: res.statusText, ms: Date.now() - start, headers: Object.fromEntries(res.headers), body: Buffer.concat(chunks).toString('utf8'), size, cut };
  } catch (e) {
    throw new NecoError(e.name === 'AbortError' ? 'La API no contesta (30 s)' : `No se ha podido conectar con ${u.host}: ¿está arrancada?`);
  } finally { clearTimeout(t); }
}
