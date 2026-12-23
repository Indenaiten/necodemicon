// Trazados SVG: leerlos, cambiarlos por sus nodos y volver a escribirlos. Todo en coordenadas absolutas.
const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const r = (n) => Math.round(n * 100) / 100;

/** «M10 10 h5 …» → [{ c: 'M', p: [10, 10] }, { c: 'L', p: [15, 10] }…] con solo M, L, C, Q, A y Z. */
export function parsePath(d) {
  const out = [], re = /([a-zA-Z])|([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/gi;
  const tok = [];
  // En los arcos, las dos marcas pueden ir pegadas a lo siguiente («a5 5 0 0110 10»): se separan al leerlas.
  for (let m; (m = re.exec(d));) tok.push(m[1] ? { c: m[1] } : { n: m[2], at: m.index });
  let x = 0, y = 0, sx = 0, sy = 0, i = 0, cmd = null, last = null;
  const num = () => { const t = tok[i++]; return t && t.n !== undefined ? Number(t.n) : NaN; };
  const flag = () => { const t = tok[i]; if (!t?.n) return NaN; const f = t.n[0]; if (t.n.length > 1) t.n = t.n.slice(1); else i++; return Number(f); };
  while (i < tok.length) {
    if (tok[i].c) cmd = tok[i++].c; else if (cmd === 'M') cmd = 'L'; else if (cmd === 'm') cmd = 'l';
    if (!cmd) break;
    const C = cmd.toUpperCase(), rel = cmd !== C, n = ARGS[C];
    if (n === undefined) break;
    if (C === 'Z') { out.push({ c: 'Z', p: [] }); x = sx; y = sy; last = null; if (tok[i]?.n) break; continue; }
    const a = C === 'A' ? [num(), num(), num(), flag(), flag(), num(), num()] : Array.from({ length: n }, num);
    if (a.some(Number.isNaN)) break;
    if (rel) { if (C === 'H') a[0] += x; else if (C === 'V') a[0] += y; else if (C === 'A') { a[5] += x; a[6] += y; } else for (let k = 0; k < n; k++) a[k] += k % 2 ? y : x; }
    const end = (nx, ny) => { x = nx; y = ny; };
    if (C === 'M') { out.push({ c: 'M', p: a }); end(a[0], a[1]); sx = x; sy = y; last = null; }
    else if (C === 'L') { out.push({ c: 'L', p: a }); end(a[0], a[1]); last = null; }
    else if (C === 'H') { out.push({ c: 'L', p: [a[0], y] }); end(a[0], y); last = null; }
    else if (C === 'V') { out.push({ c: 'L', p: [x, a[0]] }); end(x, a[0]); last = null; }
    else if (C === 'C') { out.push({ c: 'C', p: a }); last = ['C', a[2], a[3]]; end(a[4], a[5]); }
    else if (C === 'S') { const p = last?.[0] === 'C' ? [2 * x - last[1], 2 * y - last[2]] : [x, y]; out.push({ c: 'C', p: [...p, ...a] }); last = ['C', a[0], a[1]]; end(a[2], a[3]); }
    else if (C === 'Q') { out.push({ c: 'Q', p: a }); last = ['Q', a[0], a[1]]; end(a[2], a[3]); }
    else if (C === 'T') { const p = last?.[0] === 'Q' ? [2 * x - last[1], 2 * y - last[2]] : [x, y]; out.push({ c: 'Q', p: [...p, ...a] }); last = ['Q', ...p]; end(a[0], a[1]); }
    else if (C === 'A') { out.push({ c: 'A', p: a }); end(a[5], a[6]); last = null; }
  }
  return out;
}
export const writePath = (segs) => segs.map((s) => s.c + s.p.map(r).join(' ')).join('');

/** El punto donde acaba cada tramo. */
export const endOf = (s) => (s.p.length ? [s.p.at(-2), s.p.at(-1)] : null);
/** Los puntos que se pueden arrastrar: { i, k, x, y, kind: 'node' | 'ctrl', from } (from: el nodo del que sale un control). */
export function nodesOf(segs) {
  const out = [];
  let prev = null, start = null;
  segs.forEach((s, i) => {
    const e = endOf(s);
    if (s.c === 'M') start = e;
    if (s.c === 'C') { out.push({ i, k: 0, x: s.p[0], y: s.p[1], kind: 'ctrl', from: prev }, { i, k: 2, x: s.p[2], y: s.p[3], kind: 'ctrl', from: e }); }
    if (s.c === 'Q') out.push({ i, k: 0, x: s.p[0], y: s.p[1], kind: 'ctrl', from: prev });
    if (e) out.push({ i, k: s.p.length - 2, x: e[0], y: e[1], kind: 'node' });
    prev = s.c === 'Z' ? start : e;
  });
  return out;
}
/** Mueve un punto. Un nodo se lleva sus controles, para que la curva no se deforme al moverlo. */
export function moveNode(segs, n, x, y) {
  const next = segs.map((s) => ({ c: s.c, p: [...s.p] })), s = next[n.i], dx = x - s.p[n.k], dy = y - s.p[n.k + 1];
  s.p[n.k] = x; s.p[n.k + 1] = y;
  if (n.kind === 'node') {
    if (s.c === 'C') { s.p[2] += dx; s.p[3] += dy; }
    const after = next[n.i + 1];
    if (after?.c === 'C') { after.p[0] += dx; after.p[1] += dy; }
  }
  return next;
}
const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** Parte en dos el tramo que pasa más cerca de (x, y). */
export function addNode(segs, x, y) {
  let best = null, prev = null, start = null;
  segs.forEach((s, i) => {
    const e = s.c === 'Z' ? start : endOf(s);
    if (s.c === 'M') start = e;
    else if (prev && e) for (let t = 0.05; t < 1; t += 0.05) {
      const at = s.c === 'C' ? bez(prev, s.p, t) : s.c === 'Q' ? mid(mid(prev, s.p, t), mid(s.p, s.p.slice(2), t), t) : mid(prev, e, t), dist = Math.hypot(at[0] - x, at[1] - y);
      if (s.c !== 'A' && (!best || dist < best.dist)) best = { i, t, dist, from: prev, to: e, at };
    }
    prev = e;
  });
  if (!best) return segs;
  const { i, t, from, to, at } = best, s = segs[i], out = segs.map((x2) => ({ c: x2.c, p: [...x2.p] }));
  if (s.c === 'C') {
    const [a, b, c, d] = [from, s.p.slice(0, 2), s.p.slice(2, 4), s.p.slice(4)], ab = mid(a, b, t), bc = mid(b, c, t), cd = mid(c, d, t), abc = mid(ab, bc, t), bcd = mid(bc, cd, t);
    out.splice(i, 1, { c: 'C', p: [...ab, ...abc, ...mid(abc, bcd, t)] }, { c: 'C', p: [...bcd, ...cd, ...d] });
  } else if (s.c === 'Q') { const q = s.p.slice(0, 2), d = s.p.slice(2), a = mid(from, q, t), b = mid(q, d, t); out.splice(i, 1, { c: 'Q', p: [...a, ...mid(a, b, t)] }, { c: 'Q', p: [...b, ...d] }); }
  else if (s.c === 'Z') out.splice(i, 0, { c: 'L', p: at });
  else out.splice(i, 1, { c: 'L', p: at }, { c: 'L', p: to });
  return out;
}
const bez = (a, p, t) => { const b = p.slice(0, 2), c = p.slice(2, 4), d = p.slice(4), ab = mid(a, b, t), bc = mid(b, c, t), cd = mid(c, d, t); return mid(mid(ab, bc, t), mid(bc, cd, t), t); };
/** Quita un nodo; si el trazado se queda en nada, devuelve null. */
export function dropNode(segs, i) {
  const out = segs.map((s) => ({ c: s.c, p: [...s.p] }));
  if (out[i].c === 'M') { const next = out[i + 1]; if (!next || next.c === 'Z') return null; out.splice(i, 2, { c: 'M', p: endOf(next) }); } else out.splice(i, 1);
  return out.filter((s) => s.c !== 'Z').length > 1 ? out : null;
}
/** Convierte un nodo en esquina (rectas) o en curva suave. */
export function toggleNode(segs, i) {
  const out = segs.map((s) => ({ c: s.c, p: [...s.p] })), s = out[i], prev = endOf(out[i - 1] || s), next = out[i + 1];
  if (s.c === 'M' || !prev) return out;
  const e = endOf(s);
  if (s.c === 'C' || s.c === 'Q') { out[i] = { c: 'L', p: e }; return out; }
  const to = next && next.c !== 'Z' ? endOf(next) : e, dx = (to[0] - prev[0]) / 6, dy = (to[1] - prev[1]) / 6;
  out[i] = { c: 'C', p: [...mid(prev, e, 1 / 3), e[0] - dx, e[1] - dy, ...e] };
  if (next?.c === 'L') out[i + 1] = { c: 'C', p: [e[0] + dx, e[1] + dy, ...mid(e, to, 2 / 3), ...to] };
  return out;
}
/** Aplica una matriz { a, b, c, d, e, f } a todos los puntos (null si hay arcos: no se pueden deformar así). */
export function transformPath(segs, m) {
  if (segs.some((s) => s.c === 'A')) return null;
  return segs.map((s) => ({ c: s.c, p: s.p.flatMap((_, k) => (k % 2 ? [] : [m.a * s.p[k] + m.c * s.p[k + 1] + m.e, m.b * s.p[k] + m.d * s.p[k + 1] + m.f])) }));
}
/** Los puntos de un trazo a mano → curvas suaves. */
export function smooth(pts, tol = 1) {
  const keep = simplify(pts, tol);
  if (keep.length < 3) return writePath([{ c: 'M', p: keep[0] }, { c: 'L', p: keep.at(-1) }]);
  const out = [{ c: 'M', p: keep[0] }];
  for (let i = 0; i < keep.length - 1; i++) {
    const [p0, p1, p2, p3] = [keep[i - 1] || keep[i], keep[i], keep[i + 1], keep[i + 2] || keep[i + 1]];
    out.push({ c: 'C', p: [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, ...p2] });
  }
  return writePath(out);
}
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = len ? Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / len : Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1]);
    if (d > far) { far = d; at = i; }
  }
  return far > tol ? [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)] : [a, b];
}
