// Registro de lo que hacen las IA a través del MCP de Necodemicon: quién (cliente y conexión), qué herramienta, con
// qué argumentos, qué devolvió, cuánto tardó y si falló. Se guarda en el proyecto, fuera de git, un fichero JSON por
// línea y por mes: .necodemicon/logs/mcp/AAAA-MM.jsonl. El dashboard lo busca, filtra, ordena y borra.
//
// Antes de guardar se tapan los valores que parecen secretos (claves con nombre de contraseña o token, y los valores
// de los secretos del proyecto si aparecen en el texto), y la respuesta se recorta a un extracto.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DIR } from './manifest.js';

const PREVIEW = 4000;
const MAX_CACHED = 16 * 1024 * 1024;
const SECRET_KEY = /pass(word)?|secret|token|api[_-]?key|authorization|cookie|credential|private[_-]?key/i;
const MONTH = /^\d{4}-\d{2}\.jsonl$/;

export const logDir = (root) => path.join(root, DIR, 'logs', 'mcp');

/** Borra los meses anteriores a los últimos `keepMonths`. */
export function pruneLog(root, { keepMonths = 6 } = {}) {
  const d = new Date();
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - keepMonths + 1, 1)).toISOString().slice(0, 7);
  const old = files(root).filter((f) => f.slice(0, 7) < first);
  for (const f of old) fs.rmSync(path.join(logDir(root), f), { force: true });
  return old.length;
}

/** Copia de `value` con los secretos tapados: por nombre de clave y por valor conocido. */
export function redact(value, known = []) {
  const hide = (s) => known.reduce((t, k) => (k && k.length >= 4 ? t.split(k).join('***') : t), s);
  const walk = (v, key = '') => {
    if (typeof v === 'string') return SECRET_KEY.test(key) && v ? '***' : hide(v);
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(value);
}

const files = (root) => {
  try { return fs.readdirSync(logDir(root)).filter((f) => MONTH.test(f)).sort().reverse(); } catch { return []; }
};
/**
 * Las entradas de un mes. El registro solo crece, así que de cada fichero se leen solo los bytes nuevos desde la
 * última vez; si encoge (se borraron entradas) se relee entero. Se guardan los últimos meses leídos.
 */
const months = new Map();
function readMonth(file) {
  let size;
  try { size = fs.statSync(file).size; } catch { months.delete(file); return []; }
  let c = months.get(file);
  if (!c || size < c.size) c = { size: 0, rest: '', items: [] };
  if (size > c.size) {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(size - c.size);
      fs.readSync(fd, buf, 0, buf.length, c.size);
      const lines = (c.rest + buf.toString('utf8')).split('\n');
      c.rest = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        try { c.items.push(JSON.parse(line)); } catch { /* línea rota */ }
      }
    } finally { fs.closeSync(fd); }
    c.size = size;
  }
  months.delete(file);
  months.set(file, c);
  // Con mucho uso un mes son decenas de MB: se guardan pocos y se relee lo demás cuando haga falta.
  const total = () => [...months.values()].reduce((n, m) => n + m.size, 0);
  while (months.size > 8 || (months.size > 1 && total() > MAX_CACHED)) months.delete(months.keys().next().value);
  return c.items;
}
function readAll(root) {
  const out = [];
  for (const f of files(root)) out.push(...readMonth(path.join(logDir(root), f)));
  return out;
}

/** Apunta una llamada. → la entrada guardada. */
export function record(root, entry, { known = [] } = {}) {
  const at = entry.at || new Date().toISOString();
  const text = typeof entry.result === 'string' ? entry.result : entry.result === undefined ? '' : JSON.stringify(entry.result);
  const e = {
    id: crypto.randomBytes(6).toString('hex'), at,
    client: entry.client || { name: 'desconocido' }, via: entry.via || 'stdio', ip: entry.ip || null,
    tool: entry.tool, args: redact(entry.args ?? {}, known), ok: entry.ok !== false, error: entry.error ? redact(String(entry.error), known) : null,
    ms: Math.round(entry.ms ?? 0), bytes: Buffer.byteLength(text), preview: redact(text.length > PREVIEW ? `${text.slice(0, PREVIEW)}…` : text, known),
  };
  fs.mkdirSync(logDir(root), { recursive: true });
  fs.appendFileSync(path.join(logDir(root), `${at.slice(0, 7)}.jsonl`), `${JSON.stringify(e)}\n`);
  return e;
}

const SORTS = { at: (e) => e.at, ms: (e) => e.ms, tool: (e) => e.tool, client: (e) => e.client?.name || '', bytes: (e) => e.bytes };

/**
 * Busca en el registro. Filtros: q (texto en herramienta, argumentos, respuesta y error), client, tool,
 * status ('ok' | 'error'), via, from y to (fechas ISO). Orden: at | ms | tool | client | bytes.
 * → { total, items (sin la respuesta completa), clients, tools, errors }
 */
export function query(root, { q = '', client, tool, status, via, from, to, sort = 'at', order = 'desc', limit = 100, offset = 0 } = {}) {
  const all = readAll(root);
  const needle = String(q).trim().toLowerCase();
  const list = all.filter((e) => (!client || e.client?.name === client) && (!tool || e.tool === tool) && (!via || (e.via === 'remote') === (via === 'remote'))
    && (!status || (status === 'ok' ? e.ok : !e.ok)) && (!from || e.at >= from) && (!to || e.at <= to)
    && (!needle || `${e.tool}\n${JSON.stringify(e.args)}\n${e.preview}\n${e.error || ''}\n${e.client?.name || ''}`.toLowerCase().includes(needle)));
  const key = SORTS[sort] || SORTS.at, dir = order === 'asc' ? 1 : -1;
  // A igualdad (varias llamadas en el mismo milisegundo), manda el orden en que se apuntaron.
  const seq = new Map(all.map((e, i) => [e, i]));
  list.sort((a, b) => { const x = key(a), y = key(b); return x < y ? -dir : x > y ? dir : (seq.get(a) - seq.get(b)) * dir; });
  const count = (f) => Object.entries(all.reduce((m, e) => { const k = f(e); m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
  return {
    total: list.length, errors: list.filter((e) => !e.ok).length,
    items: list.slice(Number(offset) || 0, (Number(offset) || 0) + Math.min(Number(limit) || 100, 500)).map(({ preview, ...e }) => ({ ...e, preview: preview.slice(0, 240) })),
    clients: count((e) => e.client?.name || 'desconocido'), tools: count((e) => e.tool), vias: count((e) => (e.via === 'remote' ? 'remote' : 'stdio')),
  };
}

/** Una entrada completa, con su respuesta. */
export const getEntry = (root, id) => readAll(root).find((e) => e.id === id) || null;

/** Borra entradas: las de `ids`, las anteriores a `before` (fecha ISO) o todas (`all`). → cuántas se borraron. */
export function removeEntries(root, { ids, before, all = false } = {}) {
  let removed = 0;
  const drop = new Set(ids || []);
  for (const f of files(root)) {
    const file = path.join(logDir(root), f);
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim());
    const keep = lines.filter((l) => {
      let e;
      try { e = JSON.parse(l); } catch { return false; }
      const gone = all || drop.has(e.id) || (before && e.at < before);
      if (gone) removed++;
      return !gone;
    });
    if (keep.length === lines.length) continue;
    months.delete(file);
    if (keep.length) fs.writeFileSync(file, `${keep.join('\n')}\n`);
    else fs.rmSync(file);
  }
  return removed;
}

/** Resumen por día de los últimos `days` días: llamadas, errores y tiempo medio. */
export function summary(root, { days = 30 } = {}) {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const recent = readAll(root).filter((e) => e.at >= since);
  const byDay = {};
  for (const e of recent) {
    const d = (byDay[e.at.slice(0, 10)] ||= { calls: 0, errors: 0, ms: 0 });
    d.calls++; if (!e.ok) d.errors++; d.ms += e.ms;
  }
  return { calls: recent.length, errors: recent.filter((e) => !e.ok).length, avgMs: recent.length ? Math.round(recent.reduce((s, e) => s + e.ms, 0) / recent.length) : 0, byDay };
}
