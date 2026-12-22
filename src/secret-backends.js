// Dónde guarda un proyecto sus secretos. Lo elige el proyecto (manifiesto root, `secrets.backend`) y lo comparte el equipo:
//
//  · necodemicon  cifrados en este ordenador (~/.necodemicon/secrets, AES-256-GCM). Lo de siempre: cero configuración.
//  · sops         un fichero cifrado en el repositorio (secrets.enc.yaml) con SOPS y claves age: cada persona del equipo
//                 tiene su clave y los secretos viajan con git. Los nombres se leen sin descifrar.
//  · pass         el gestor de contraseñas de Unix con GPG (o gopass, compatible y también para Windows).
//  · infisical    Infisical (nube o autoalojado), con su CLI y la sesión iniciada (infisical login).
//  · openbao      OpenBao (el Vault abierto), un secreto KV con un campo por nombre. Con BAO_ADDR y la sesión iniciada.
//
// Los secretos globales (los de todos tus proyectos) siguen siempre en el almacén de Necodemicon. Los valores solo se
// leen para dárselos a un proceso (un MCP, un servicio, un script): ni la IA ni el dashboard los ven nunca.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import YAML from 'yaml';
import { NecoError, exists, isInside, slug } from './util.js';
import { homePath } from './home.js';
import { readRaw, updateRaw, ROOT_WS } from './manifest.js';

const WIN = process.platform === 'win32';
const run = (cmd, args, { input, env, cwd, timeout = 30000 } = {}) => {
  // Sin shell: son ejecutables de verdad (sops.exe, gopass.exe…) y cmd.exe se comería las comillas de ["NOMBRE"].
  const r = spawnSync(cmd, args, { input, cwd, env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true, timeout });
  if (r.error?.code === 'ENOENT') return { ok: false, missing: true, out: '', err: `${cmd} no está instalado` };
  return { ok: r.status === 0, out: r.stdout || '', err: (r.stderr || r.error?.message || '').trim() };
};
const has = (cmd, args = ['--version']) => { const r = run(cmd, args, { timeout: 10000 }); return !r.missing && (r.ok || !!r.out || !!r.err); };
const firstLine = (s) => String(s || '').split(/\r?\n/).find((l) => l.trim()) || '';

export function backendConfig(root) {
  const c = readRaw(root, ROOT_WS).secrets;
  return c && typeof c === 'object' && c.backend ? c : { backend: 'necodemicon' };
}
export function setBackendConfig(root, cfg) {
  if (!BACKENDS[cfg.backend]) throw new NecoError(`No conozco el almacén «${cfg.backend}»`);
  const clean = Object.fromEntries(Object.entries(cfg).filter(([k, v]) => k === 'backend' || (BACKENDS[cfg.backend].fields || []).some((f) => f.name === k && v !== '' && v != null)));
  updateRaw(root, ROOT_WS, (m) => { if (clean.backend === 'necodemicon') delete m.secrets; else m.secrets = clean; });
  return clean;
}

/* ---------- SOPS + age ---------- */
const sopsFile = (root, cfg) => {
  const f = path.resolve(root, cfg.file || 'secrets.enc.yaml');
  if (!isInside(root, f) || !/\.ya?ml$/i.test(f)) throw new NecoError('El fichero de SOPS tiene que ser un .yaml dentro del proyecto');
  return f;
};
/** La clave age de esta persona: la de SOPS_AGE_KEY_FILE, la de siempre de SOPS o la de Necodemicon. */
function ageKeyFile() {
  if (process.env.SOPS_AGE_KEY_FILE) return process.env.SOPS_AGE_KEY_FILE;
  const std = WIN ? path.join(process.env.APPDATA || os.homedir(), 'sops', 'age', 'keys.txt') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'sops', 'age', 'keys.txt') : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'sops', 'age', 'keys.txt');
  return exists(std) ? std : homePath('secrets', 'age.key');
}
export function agePublicKey() {
  try { return /public key:\s*(age1[0-9a-z]+)/i.exec(fs.readFileSync(ageKeyFile(), 'utf8'))?.[1] || null; } catch { return null; }
}
const sopsEnv = () => (process.env.SOPS_AGE_KEY ? {} : { SOPS_AGE_KEY_FILE: ageKeyFile() });
const sopsRulesFile = (root) => path.join(root, '.sops.yaml');
function sopsRules(root) {
  try { return YAML.parse(fs.readFileSync(sopsRulesFile(root), 'utf8'))?.creation_rules || []; } catch { return []; }
}
/** SOPS usa la primera regla cuyo path_regex encaja con la ruta del fichero. */
function ruleIndex(root, cfg) {
  const rel = path.relative(root, sopsFile(root, cfg)).split(path.sep).join('/');
  return sopsRules(root).findIndex((r) => { try { return !r?.path_regex || new RegExp(r.path_regex).test(rel); } catch { return false; } });
}
/** Las personas (claves públicas age) que pueden abrir el fichero, según .sops.yaml. */
export function sopsRecipients(root, cfg) {
  return String(sopsRules(root)[ruleIndex(root, cfg)]?.age || '').split(/[\s,]+/).filter(Boolean);
}
/** Cambia solo la regla de nuestro fichero: el resto de .sops.yaml (otras reglas, comentarios) se queda como está. */
function writeSopsRules(root, cfg, recipients) {
  const file = sopsRulesFile(root), at = ruleIndex(root, cfg), rule = sopsRules(root)[at];
  const rel = path.relative(root, sopsFile(root, cfg)).split(path.sep).join('/');
  if (exists(file)) {
    const doc = YAML.parseDocument(fs.readFileSync(file, 'utf8'));
    if (doc.errors.length) throw new NecoError('.sops.yaml tiene un error: corrígelo antes de seguir');
    // Una regla que vale para más ficheros no se toca: se pone delante una solo para los secretos del proyecto.
    if (rule?.path_regex && rule.path_regex === regexOf(rel)) doc.setIn(['creation_rules', at, 'age'], recipients.join(','));
    else {
      const node = doc.createNode({ path_regex: regexOf(rel), age: recipients.join(',') });
      const rules = doc.get('creation_rules');
      if (YAML.isSeq(rules)) rules.items.unshift(node); else doc.set('creation_rules', doc.createNode([node]));
    }
    fs.writeFileSync(file, doc.toString({ lineWidth: 0 }));
  } else fs.writeFileSync(file, `# Quién puede abrir los secretos del proyecto (claves públicas age). Lo gestiona Necodemicon → Secretos.\n${YAML.stringify({ creation_rules: [{ path_regex: regexOf(rel), age: recipients.join(',') }] }, { lineWidth: 0 })}`);
}
/** Crea la clave age de esta persona si no la tiene, y devuelve la pública (la que se comparte). */
export function ensureAgeKey() {
  if (!agePublicKey()) {
    const key = ageKeyFile();
    fs.mkdirSync(path.dirname(key), { recursive: true, mode: 0o700 });
    // Clave clásica (X25519): corta y la entienden también las versiones de SOPS y age del resto del equipo.
    let r = run('age-keygen', ['-pq=false', '-o', key]);
    if (!r.ok && !exists(key)) r = run('age-keygen', ['-o', key]);
    if (!r.ok && !exists(key)) throw new NecoError(r.missing ? 'Falta age: instálalo en Herramientas' : `No se pudo crear la clave age: ${firstLine(r.err)}`);
    try { fs.chmodSync(key, 0o600); } catch { /* Windows: hereda los permisos de tu carpeta */ }
  }
  return agePublicKey();
}
const regexOf = (rel) => `${rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
const sops = {
  name: 'SOPS + age', tools: ['sops', 'age'],
  about: 'Un fichero cifrado en el repositorio (secrets.enc.yaml). El equipo comparte los secretos con git y cada persona los abre con su propia clave age.',
  fields: [{ name: 'file', label: 'Fichero', value: 'secrets.enc.yaml', mono: true, hint: 'Relativo a la raíz del proyecto. Va en git: está cifrado.' }],
  check(root, cfg) {
    if (!has('sops')) return { ok: false, tool: 'sops', message: 'Falta SOPS: instálalo en Herramientas' };
    if (!has('age-keygen', ['--version']) && !agePublicKey()) return { ok: false, tool: 'age', message: 'Falta age: instálalo en Herramientas' };
    if (!agePublicKey()) return { ok: false, message: 'Todavía no tienes tu clave age', needsKey: true };
    if (!exists(sopsFile(root, cfg))) return { ok: false, message: `No existe ${path.relative(root, sopsFile(root, cfg))}: se crea al elegir SOPS` };
    if (!sopsRecipients(root, cfg).includes(agePublicKey())) return { ok: false, message: 'Tu clave no está entre las que pueden abrir el fichero: pide a alguien del equipo que te añada' };
    return { ok: true, message: sopsRecipients(root, cfg).length === 1 ? 'Listo: de momento solo tú puedes abrirlos' : `Listo: pueden abrirlos ${sopsRecipients(root, cfg).length} personas` };
  },
  /** Crea la clave age (si no hay), .sops.yaml y el fichero cifrado vacío. */
  setup(root, cfg) {
    if (!has('sops')) throw new NecoError('Falta SOPS: instálalo en Herramientas');
    const me = ensureAgeKey(), f = sopsFile(root, cfg), already = sopsRecipients(root, cfg);
    // El fichero ya existe y es de otras personas: solo ellas pueden dar acceso (hay que poder abrirlo para añadir a alguien).
    if (exists(f) && already.length && !already.includes(me)) return;
    writeSopsRules(root, cfg, [...new Set([...already, me])]);
    if (!exists(f)) {
      fs.writeFileSync(f, 'NECODEMICON: listo\n');
      const r = run('sops', ['--encrypt', '--in-place', f], { env: sopsEnv(), cwd: root });
      if (!r.ok) { fs.rmSync(f, { force: true }); throw new NecoError(`SOPS no ha podido cifrar el fichero: ${firstLine(r.err)}`); }
      run('sops', ['unset', f, '["NECODEMICON"]'], { env: sopsEnv(), cwd: root });
    }
  },
  list(root, cfg) {
    const f = sopsFile(root, cfg);
    if (!exists(f)) return [];
    const doc = YAML.parse(fs.readFileSync(f, 'utf8')) || {};
    const when = doc.sops?.lastmodified;
    return Object.keys(doc).filter((k) => k !== 'sops').map((name) => ({ name, updated: when }));
  },
  values(root, cfg) {
    const f = sopsFile(root, cfg);
    if (!exists(f)) return {};
    const r = run('sops', ['--decrypt', '--output-type', 'json', f], { env: sopsEnv(), cwd: root });
    if (!r.ok) throw new NecoError(`SOPS no puede abrir ${path.basename(f)}: ${firstLine(r.err)}`);
    return Object.fromEntries(Object.entries(JSON.parse(r.out)).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  },
  set(root, cfg, name, value) {
    const r = run('sops', ['set', '--value-stdin', sopsFile(root, cfg), `["${name}"]`], { input: JSON.stringify(String(value)), env: sopsEnv(), cwd: root });
    if (!r.ok) throw new NecoError(`SOPS no ha podido guardarlo: ${firstLine(r.err)}`);
  },
  remove(root, cfg, name) {
    const r = run('sops', ['unset', sopsFile(root, cfg), `["${name}"]`], { env: sopsEnv(), cwd: root });
    if (!r.ok) throw new NecoError(`SOPS no ha podido quitarlo: ${firstLine(r.err)}`);
  },
  /** Da (o quita) acceso a una persona con su clave pública age, y vuelve a cifrar el fichero para ella. */
  recipients(root, cfg, { add, remove }) {
    const before = sopsRecipients(root, cfg);
    let list = before;
    // Claves clásicas (age1 + 58) o postcuánticas de age 1.4 (age1pq1…, mucho más largas).
    if (add) { const k = add.trim(); if (!/^age1(pq1)?[02-9ac-hj-np-z]{50,}$/.test(k)) throw new NecoError('Eso no parece una clave pública age (empieza por age1…)'); list = [...new Set([...list, k])]; }
    if (remove) { if (remove === agePublicKey() && list.length === 1) throw new NecoError('Eres la única persona con acceso: no te quites'); list = list.filter((x) => x !== remove); }
    writeSopsRules(root, cfg, list);
    const r = run('sops', ['updatekeys', '-y', sopsFile(root, cfg)], { env: sopsEnv(), cwd: root });
    if (!r.ok) { writeSopsRules(root, cfg, before); throw new NecoError(/parse|recipient|bech32|invalid/i.test(r.err) ? 'Esa clave age no es válida: pídela otra vez (cópiala entera)' : `SOPS no ha podido volver a cifrarlo: ${firstLine(r.err.replace(/^\S+ \S+ /, ''))}`); }
    return list;
  },
};

/* ---------- pass / gopass ---------- */
const passTool = () => (has('gopass') ? 'gopass' : 'pass');
const passPrefix = (root, cfg) => (cfg.prefix || `necodemicon/${slug(readRaw(root, ROOT_WS).name || path.basename(root))}`).replace(/^\/+|\/+$/g, '');
const pass = {
  name: 'pass / gopass', slow: true, tools: [WIN ? 'gopass' : 'pass'],
  about: 'El gestor de contraseñas de Unix, cifrado con GPG (gopass es compatible y funciona también en Windows). Cada secreto es una entrada.',
  fields: [{ name: 'prefix', label: 'Carpeta en pass', mono: true, placeholder: 'necodemicon/mi-proyecto', hint: 'Dónde van las entradas del proyecto. Vacío: necodemicon/<proyecto>.' }],
  check(root, cfg) {
    const t = passTool();
    if (!has(t)) return { ok: false, tool: WIN ? 'gopass' : 'pass', message: `Falta ${t}: instálalo en Herramientas` };
    const r = t === 'gopass' ? run('gopass', ['ls', '--flat']) : run('pass', ['ls']);
    return r.ok ? { ok: true, message: `Con ${t}, en ${passPrefix(root, cfg)}/` } : { ok: false, message: `${t} no está listo: ${firstLine(r.err) || 'inicialízalo con «pass init <tu clave GPG>»'}` };
  },
  list(root, cfg) {
    const pre = `${passPrefix(root, cfg)}/`;
    if (passTool() === 'gopass') return run('gopass', ['ls', '--flat']).out.split(/\r?\n/).filter((l) => l.startsWith(pre)).map((l) => ({ name: l.slice(pre.length) })).filter((x) => !x.name.includes('/'));
    const dir = path.join(process.env.PASSWORD_STORE_DIR || path.join(os.homedir(), '.password-store'), ...pre.split('/').filter(Boolean));
    return exists(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.gpg')).map((f) => ({ name: f.slice(0, -4), updated: fs.statSync(path.join(dir, f)).mtime.toISOString() })) : [];
  },
  values(root, cfg, names) {
    const t = passTool(), out = {};
    for (const n of names || this.list(root, cfg).map((x) => x.name)) {
      // La entrada entera, no solo la primera línea: una clave privada ocupa varias.
      const r = run(t, ['show', ...(t === 'gopass' ? ['-n', '-f'] : []), `${passPrefix(root, cfg)}/${n}`]);
      if (r.ok) out[n] = r.out.replace(/\r?\n$/, '');
    }
    return out;
  },
  set(root, cfg, name, value) {
    const t = passTool(), entry = `${passPrefix(root, cfg)}/${name}`;
    const r = run(t, ['insert', '-m', '-f', entry], { input: `${value}\n` });
    if (!r.ok) throw new NecoError(`${t} no ha podido guardarlo: ${firstLine(r.err)}`);
  },
  remove(root, cfg, name) {
    const t = passTool();
    const r = run(t, ['rm', '-f', `${passPrefix(root, cfg)}/${name}`]);
    if (!r.ok) throw new NecoError(`${t} no ha podido borrarlo: ${firstLine(r.err)}`);
  },
};

/* ---------- Infisical ---------- */
const infArgs = (cfg) => [`--env=${cfg.env || 'dev'}`, ...(cfg.projectId ? [`--projectId=${cfg.projectId}`] : []), ...(cfg.path ? [`--path=${cfg.path}`] : [])];
const infisical = {
  name: 'Infisical', slow: true, tools: ['infisical'],
  about: 'Gestor de secretos para equipos (en su nube o autoalojado), con entornos, historial y permisos. Usa su CLI con tu sesión iniciada.',
  fields: [
    { name: 'projectId', label: 'Id del proyecto en Infisical', mono: true, required: true, hint: 'En Infisical: Project settings → Project ID.' },
    { name: 'env', label: 'Entorno', value: 'dev', mono: true, hint: 'dev, staging, prod… (el slug del entorno)' },
    { name: 'path', label: 'Carpeta', mono: true, placeholder: '/', hint: 'Opcional: una carpeta dentro del entorno.' },
  ],
  check(root, cfg) {
    if (!has('infisical')) return { ok: false, tool: 'infisical', message: 'Falta la CLI de Infisical: instálala en Herramientas' };
    if (!cfg.projectId) return { ok: false, message: 'Falta el id del proyecto de Infisical' };
    const r = run('infisical', ['export', '--format=json', ...infArgs(cfg)]);
    return r.ok ? { ok: true, message: `Proyecto ${cfg.projectId}, entorno ${cfg.env || 'dev'}` } : { ok: false, message: /login/i.test(r.err) ? 'Inicia sesión una vez en una terminal: infisical login' : firstLine(r.err) };
  },
  values(root, cfg) {
    const r = run('infisical', ['export', '--format=json', ...infArgs(cfg)]);
    if (!r.ok) throw new NecoError(`Infisical: ${firstLine(r.err) || 'no responde'}`);
    return Object.fromEntries((JSON.parse(r.out || '[]') || []).map((s) => [s.key, s.value]));
  },
  list(root, cfg) { return Object.keys(this.values(root, cfg)).map((name) => ({ name })); },
  set(root, cfg, name, value) {
    const r = run('infisical', ['secrets', 'set', `${name}=${value}`, ...infArgs(cfg)]);
    if (!r.ok) throw new NecoError(`Infisical no ha podido guardarlo: ${firstLine(r.err)}`);
  },
  remove(root, cfg, name) {
    const r = run('infisical', ['secrets', 'delete', name, '--type=shared', ...infArgs(cfg)]);
    if (!r.ok) throw new NecoError(`Infisical no ha podido borrarlo: ${firstLine(r.err)}`);
  },
};

/* ---------- OpenBao ---------- */
const baoEnv = (cfg) => (cfg.addr ? { BAO_ADDR: cfg.addr } : {});
const baoPath = (root, cfg) => cfg.path || `necodemicon/${slug(readRaw(root, ROOT_WS).name || path.basename(root))}`;
const baoError = (r, what) => new NecoError(/permission denied|missing client token|invalid token|403/i.test(r.err) ? 'OpenBao no te reconoce: inicia sesión una vez en una terminal con «bao login»'
  : /connection refused|no such host|actively refused/i.test(r.err) ? 'OpenBao no responde en esa dirección: comprueba que está en marcha'
    : `${what}: ${r.err.split(/\r?\n/).map((l) => l.replace(/^\s*\*\s*/, '').trim()).filter(Boolean).pop() || 'no responde'}`);
function baoRead(root, cfg) {
  const r = run('bao', ['kv', 'get', '-format=json', `-mount=${cfg.mount || 'secret'}`, baoPath(root, cfg)], { env: baoEnv(cfg) });
  if (!r.ok) { if (/no value found|404/i.test(r.err + r.out)) return {}; throw baoError(r, 'OpenBao'); }
  return JSON.parse(r.out).data?.data || {};
}
function baoWrite(root, cfg, data) {
  const r = run('bao', ['kv', 'put', `-mount=${cfg.mount || 'secret'}`, baoPath(root, cfg), '-'], { input: JSON.stringify(data), env: baoEnv(cfg) });
  if (!r.ok) throw baoError(r, 'OpenBao no ha podido guardarlo');
}
const openbao = {
  name: 'OpenBao', slow: true, tools: ['openbao'],
  about: 'El gestor de secretos abierto de la Linux Foundation (compatible con Vault). Los del proyecto van en un secreto KV, un campo por nombre.',
  fields: [
    { name: 'addr', label: 'Dirección', mono: true, placeholder: 'http://127.0.0.1:8200', hint: 'Vacío: la de BAO_ADDR.' },
    { name: 'mount', label: 'Motor KV', value: 'secret', mono: true },
    { name: 'path', label: 'Ruta', mono: true, placeholder: 'necodemicon/mi-proyecto', hint: 'Vacío: necodemicon/<proyecto>.' },
  ],
  check(root, cfg) {
    if (!has('bao', ['version'])) return { ok: false, tool: 'openbao', message: 'Falta la CLI de OpenBao (bao): instálala en Herramientas' };
    try { baoRead(root, cfg); return { ok: true, message: `${cfg.mount || 'secret'}/${baoPath(root, cfg)}` }; } catch (e) { return { ok: false, message: e.message }; }
  },
  list(root, cfg) { return Object.keys(baoRead(root, cfg)).map((name) => ({ name })); },
  values(root, cfg) { return Object.fromEntries(Object.entries(baoRead(root, cfg)).map(([k, v]) => [k, String(v)])); },
  set(root, cfg, name, value) { baoWrite(root, cfg, { ...baoRead(root, cfg), [name]: String(value) }); },
  remove(root, cfg, name) { const d = baoRead(root, cfg); delete d[name]; baoWrite(root, cfg, d); },
};

export const BACKENDS = {
  necodemicon: { name: 'Necodemicon', tools: [], fields: [], about: 'Cifrados en este ordenador (AES-256-GCM, en tu carpeta personal). Sin instalar nada; cada persona guarda los suyos.' },
  sops, pass, infisical, openbao,
};
export const backendOf = (root) => { const cfg = backendConfig(root); return { cfg, b: BACKENDS[cfg.backend] || BACKENDS.necodemicon }; };
