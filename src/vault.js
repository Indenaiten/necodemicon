// Las contraseñas personales de quien usa este ordenador: una caja cifrada en ~/.necodemicon/me/vault.json que solo se
// abre con su clave maestra. No es lo mismo que los secretos de un proyecto (secrets.js): esto no lo usa ni lo ve nadie más,
// tampoco la IA (no está en el MCP ni en la CLI).
//
// Cifrado: de la clave maestra sale una llave con scrypt (N=2^17, r=8, p=1, sal al azar), que cifra la llave de los datos;
// esta, al azar, cifra todas las fichas juntas. Las dos veces con AES-256-GCM, así que un cambio en el fichero se nota.
// La clave maestra no se guarda en ningún sitio: si se olvida, no hay forma de recuperar lo que hay dentro.
//
// Al abrirla, el servidor guarda la llave en memoria y da un testigo a esa pestaña; sin él no se lee nada aunque esté
// abierta. Se cierra sola tras unos minutos sin usarla, al cerrar Necodemicon o a mano.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { homePath } from './home.js';
import { NecoError } from './util.js';

const file = () => homePath('me', 'vault.json');
const AAD = Buffer.from('necodemicon-vault-v1');
const KDF = { N: 2 ** 17, r: 8, p: 1 };
const MIN = 10;

const derive = (master, salt, { N, r, p }) => new Promise((ok, no) => crypto.scrypt(String(master).normalize('NFKC'), salt, 32, { N, r, p, maxmem: 512 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
function seal(key, data) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv).setAAD(AAD), d = Buffer.concat([c.update(data), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: d.toString('base64') };
}
function unseal(key, box) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'), { authTagLength: 16 }).setAAD(AAD).setAuthTag(Buffer.from(box.tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]);
}
function readFile() {
  let raw;
  try { raw = fs.readFileSync(file(), 'utf8'); } catch { return null; }
  try { const v = JSON.parse(raw); if (v.v === 1 && v.key && v.items) return v; } catch { /* abajo */ }
  throw new NecoError(`El fichero de contraseñas está dañado: ${file()}. No se ha tocado; recupera una copia.`);
}
function writeFile(v) {
  fs.mkdirSync(homePath('me'), { recursive: true, mode: 0o700 });
  const tmp = `${file()}.${process.pid}.tmp`, fd = fs.openSync(tmp, 'w', 0o600);
  // Se asegura en disco antes de sustituir al anterior: un corte de luz no puede dejar la caja a medias.
  try { fs.writeFileSync(fd, JSON.stringify(v)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file());
}

let box = null; // { key, items, tokens, last, timer, mtime } mientras está abierta
let fails = 0, wait = 0;
const minutes = () => { try { return readFile()?.lock || MIN; } catch { return MIN; } };
export function lockVault() { if (box) { clearTimeout(box.timer); box.key.fill(0); box = null; } return { locked: true }; }
function touch() { clearTimeout(box.timer); box.timer = setTimeout(lockVault, box.minutes * 60e3); box.timer.unref?.(); }
function opened(token) {
  if (!box || !token || !box.tokens.has(String(token))) throw Object.assign(new NecoError('Las contraseñas están bloqueadas'), { code: 'vault-locked' });
  touch();
  return box;
}
function start(key, items, mins) { lockVault(); const token = crypto.randomBytes(24).toString('base64url'); box = { key, items, tokens: new Set([token]), minutes: mins }; touch(); return { token, minutes: mins }; }
const save = () => { const v = readFile(); writeFile({ ...v, items: seal(box.key, Buffer.from(JSON.stringify(box.items))) }); };

const strong = (m) => { if (String(m || '').length < 10) throw new NecoError('La clave maestra necesita al menos 10 caracteres. Una frase de varias palabras es fácil de recordar'); };
export const vaultState = (token) => { const v = readFile(); return { exists: !!v, open: !!box && box.tokens.has(String(token || '')), minutes: v?.lock || MIN }; };

async function wrap(master, key) { const salt = crypto.randomBytes(16); return { kdf: { name: 'scrypt', ...KDF, salt: salt.toString('base64') }, key: seal(await derive(master, salt, KDF), key) }; }
export async function createVault(master) {
  if (readFile()) throw new NecoError('Ya tienes una caja de contraseñas');
  strong(master);
  const key = crypto.randomBytes(32);
  writeFile({ v: 1, lock: MIN, ...(await wrap(master, key)), items: seal(key, Buffer.from('[]')) });
  return start(key, [], MIN);
}
async function unwrap(master) {
  const v = readFile();
  if (!v) throw new NecoError('Todavía no hay contraseñas guardadas');
  if (Date.now() < wait) throw new NecoError(`Demasiados intentos: espera ${Math.ceil((wait - Date.now()) / 1000)} s`);
  try { const key = unseal(await derive(master, Buffer.from(v.kdf.salt, 'base64'), v.kdf), v.key); fails = 0; return { v, key }; }
  catch (e) { if (e instanceof NecoError) throw e; if (++fails >= 5) wait = Date.now() + Math.min(300, 5 * 2 ** (fails - 5)) * 1000; throw new NecoError('La clave maestra no es correcta'); }
}
export async function openVault(master) {
  const { v, key } = await unwrap(master);
  // Ya abierta en otra pestaña: se comparte, cada una con su testigo.
  if (box) { const token = crypto.randomBytes(24).toString('base64url'); box.tokens.add(token); touch(); return { token, minutes: box.minutes }; }
  let items;
  try { items = JSON.parse(unseal(key, v.items).toString('utf8')); } catch { throw new NecoError('El contenido de la caja está dañado: recupera una copia'); }
  return start(key, items, v.lock || MIN);
}
/** Cambia la clave maestra: con ella cambia también la llave de los datos. */
export async function changeMaster(token, old, next) {
  opened(token); strong(next);
  await unwrap(old);
  const key = crypto.randomBytes(32), b = opened(token), v = readFile();
  writeFile({ ...v, ...(await wrap(next, key)), items: seal(key, Buffer.from(JSON.stringify(b.items))) });
  b.key.fill(0); b.key = key; b.tokens = new Set([String(token)]);
  return { ok: true };
}
export function lockAfter(token, mins) { const b = opened(token), n = Math.min(120, Math.max(1, Math.round(Number(mins)) || MIN)); writeFile({ ...readFile(), lock: n }); b.minutes = n; touch(); return { minutes: n }; }

/* ---------- fichas ---------- */
const text = (v, max) => String(v ?? '').trim().slice(0, max);
function weakness(p) {
  if (!p) return null;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter((r) => r.test(p)).length;
  return p.length < 8 || new Set(p).size < 5 || (p.length < 12 && kinds < 3) || (p.length < 16 && kinds < 2) ? 'weak' : null;
}
/** Las fichas sin sus contraseñas: solo lo necesario para encontrarlas y ver cuáles convendría cambiar. */
export function listItems(token) {
  const b = opened(token), uses = new Map();
  for (const x of b.items) if (x.password) uses.set(x.password, (uses.get(x.password) || 0) + 1);
  return b.items.map(({ password, history, totp, notes, ...x }) => ({ ...x, hasPassword: !!password, hasTotp: !!totp, hasNotes: !!notes, weak: !!weakness(password), reused: uses.get(password) > 1, old: !!password && Date.now() - Date.parse(x.changed || x.created) > 365 * 864e5 }));
}
function find(b, id) { const it = b.items.find((x) => x.id === id); if (!it) throw new NecoError('Esa contraseña ya no está'); return it; }
export function readItem(token, id) { const b = opened(token), it = find(b, id); return { ...it, history: it.history || [] }; }
export function saveItem(token, d = {}) {
  const b = opened(token), now = new Date().toISOString();
  let it = d.id && find(b, d.id);
  const name = text(d.name, 120) || (d.name === undefined && it?.name) || text(d.url, 200).replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
  if (!name) throw new NecoError('Ponle un nombre');
  if (d.totp) totpCode(d.totp); // que valga antes de guardarla
  if (!it) { it = { id: crypto.randomBytes(8).toString('hex'), created: now }; b.items.push(it); }
  const password = String(d.password ?? it.password ?? '').slice(0, 2000);
  if (it.password && it.password !== password) it.history = [{ password: it.password, until: now }, ...(it.history || [])].slice(0, 5);
  if (it.password !== password) it.changed = now;
  Object.assign(it, { name, url: text(d.url ?? it.url, 500), user: text(d.user ?? it.user, 200), password, notes: text(d.notes ?? it.notes, 5000), totp: text(d.totp ?? it.totp, 300), fav: !!(d.fav ?? it.fav), updated: now,
    tags: [...new Set((d.tags ?? it.tags ?? []).map((t) => text(t, 30)).filter(Boolean))].slice(0, 12) });
  save();
  return { id: it.id };
}
export function removeItems(token, ids) { const b = opened(token), drop = new Set([].concat(ids)); const n = b.items.length; b.items = b.items.filter((x) => !drop.has(x.id)); save(); return { removed: n - b.items.length }; }

/** El código de verificación en dos pasos de este momento (RFC 6238), a partir de su clave o de su enlace otpauth://. */
export function totpCode(value, now = Date.now()) {
  let secret = String(value || '').trim(), digits = 6, period = 30, algo = 'sha1';
  if (/^otpauth:/i.test(secret)) { let q; try { q = new URL(secret).searchParams; } catch { throw new NecoError('Ese enlace otpauth no vale'); } digits = Number(q.get('digits')) || 6; period = Number(q.get('period')) || 30; algo = (q.get('algorithm') || 'sha1').toLowerCase(); secret = q.get('secret') || ''; }
  const s = secret.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase();
  if (s.length < 8 || !/^[A-Z2-7]+$/.test(s) || !['sha1', 'sha256', 'sha512'].includes(algo) || digits < 6 || digits > 8 || period < 10 || period > 120) throw new NecoError('La clave de verificación en dos pasos no es válida');
  let bits = ''; for (const c of s) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) || []).map((x) => parseInt(x, 2))), n = Buffer.alloc(8);
  n.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / period)));
  const h = crypto.createHmac(algo, key).update(n).digest(), o = h[h.length - 1] & 15;
  return { code: String((h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits).padStart(digits, '0'), left: period - Math.floor(now / 1000) % period, period };
}
export const itemCode = (token, id) => { const it = find(opened(token), id); if (!it.totp) throw new NecoError('No tiene verificación en dos pasos'); return totpCode(it.totp); };

/* ---------- traer y llevar ---------- */
function parseCsv(src) {
  const rows = [[]]; let cell = '', q = false;
  const s = String(src).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { rows.at(-1).push(cell); cell = ''; } else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); } else cell += c;
  }
  rows.at(-1).push(cell.replace(/\r$/, ''));
  return rows.filter((r) => r.length > 1 || r[0]);
}
const COLS = { name: ['name', 'title', 'nombre', 'account'], url: ['url', 'login_uri', 'website', 'web site', 'login url', 'web'], user: ['username', 'login_username', 'user', 'usuario', 'login', 'email'], password: ['password', 'login_password', 'contraseña'], notes: ['note', 'notes', 'extra', 'notas', 'comments'], totp: ['totp', 'login_totp', 'otpauth', 'otp'], tags: ['folder', 'grouping', 'group', 'tags'] };
/** Importa el CSV que exportan Chrome, Edge, Firefox, Bitwarden, 1Password, LastPass o KeePass. Lo que ya esté igual, se salta. */
export function importCsv(token, csv) {
  const b = opened(token), rows = parseCsv(csv), head = (rows.shift() || []).map((x) => x.trim().toLowerCase());
  const at = Object.fromEntries(Object.entries(COLS).map(([k, names]) => [k, names.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1]));
  if (at.password < 0) throw new NecoError('Ese fichero no tiene una columna de contraseñas. Exporta un CSV desde tu navegador o tu gestor');
  const now = new Date().toISOString(), known = new Set(b.items.map((x) => `${x.url}|${x.user}|${x.password}`));
  let added = 0, skipped = 0;
  for (const r of rows) {
    const get = (k, max) => (at[k] < 0 ? '' : k === 'password' ? String(r[at[k]] ?? '').slice(0, max) : text(r[at[k]], max));
    const x = { url: get('url', 500), user: get('user', 200), password: get('password', 2000), notes: get('notes', 5000), totp: get('totp', 300) };
    if (!x.password && !x.notes && !x.user) continue;
    const k = `${x.url}|${x.user}|${x.password}`;
    if (known.has(k)) { skipped++; continue; }
    known.add(k);
    try { if (x.totp) totpCode(x.totp); } catch { x.notes = `${x.notes}\nDos pasos: ${x.totp}`.trim(); x.totp = ''; }
    b.items.push({ id: crypto.randomBytes(8).toString('hex'), name: get('name', 120) || x.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] || 'Sin nombre', ...x, tags: at.tags >= 0 && r[at.tags] ? [text(r[at.tags], 30)] : [], fav: false, created: now, updated: now, changed: now });
    added++;
  }
  save();
  return { added, skipped };
}
/** La copia de seguridad es el propio fichero: va cifrada y se abre con la misma clave maestra. */
export function backup(token) { opened(token); return { name: `necodemicon-contraseñas-${new Date().toISOString().slice(0, 10)}.json`, data: fs.readFileSync(file(), 'utf8') }; }
/** Recupera una copia. Si ya hay una caja, hace falta tenerla abierta, y se guarda al lado con la fecha. */
export async function restore(token, data, master) {
  let v;
  try { v = JSON.parse(data); } catch { v = null; }
  if (v?.v !== 1 || !v.kdf?.salt || !v.key || !v.items || v.kdf.N > 2 ** 20 || v.kdf.r > 16 || v.kdf.p > 4) throw new NecoError('Ese fichero no es una copia de las contraseñas de Necodemicon');
  let key, items;
  try { key = unseal(await derive(master, Buffer.from(v.kdf.salt, 'base64'), v.kdf), v.key); items = JSON.parse(unseal(key, v.items).toString('utf8')); } catch { throw new NecoError('Esa clave maestra no abre la copia'); }
  if (readFile()) { opened(token); fs.copyFileSync(file(), homePath('me', `vault.antes-de-recuperar-${Date.now()}.json`)); }
  writeFile(v);
  return start(key, items, v.lock || MIN);
}
