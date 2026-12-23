// Vista de grafo estilo Obsidian: nodos con física (se repelen, los enlaces tiran como muelles y una gravedad suave los
// mantiene en el centro), zoom con la rueda, arrastrar el fondo o un nodo, vecinos resaltados al pasar por encima y
// clic para abrir. Los nombres aparecen al acercarse. Se usa para la memoria y para el notebook.
//   data: { nodes: [{ id, label, group, degree, missing, hub, detail }], links: [{ source, target, label, both }], groups: [{ name, count }] }
import { html, useEffect, useMemo, useRef, useState, cx, fold } from './lib.js';
import { Icon } from './icons.js';

const PALETTE = ['#a78bfa', '#4ade80', '#60a5fa', '#f472b6', '#fbbf24', '#2dd4bf', '#fb923c', '#f87171', '#a3e635', '#e879f9', '#38bdf8', '#facc15'];
const MISSING = 'Sin crear';
export const groupColor = (groups, name) => (name === MISSING ? null : PALETTE[Math.max(0, groups.findIndex((g) => g.name === name)) % PALETTE.length]);
const radius = (n) => Math.min(18, 4.5 + Math.sqrt(n.degree || 0) * 2.4) + (n.hub ? 3 : 0);
const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** Nodos a `depth` saltos de `focus` (el grafo local de una página). */
function around(data, focus, depth) {
  // Sin pasar por el índice (enlaza con todo): con él, el grafo local sería el grafo entero.
  const hub = new Set(data.nodes.filter((n) => n.hub && n.id !== focus).map((n) => n.id));
  const near = new Set([focus]);
  let edge = new Set([focus]);
  for (let i = 0; i < depth; i++) {
    const next = new Set();
    for (const l of data.links) {
      if (hub.has(l.source) || hub.has(l.target)) continue;
      if (edge.has(l.source) && !near.has(l.target)) next.add(l.target);
      if (edge.has(l.target) && !near.has(l.source)) next.add(l.source);
    }
    next.forEach((n) => near.add(n)); edge = next;
  }
  return near;
}

export function GraphView({ data, onOpen, height = 560, focus = null, depth = 2, compact = false, label = 'Grafo' }) {
  const wrap = useRef(), canvas = useRef(), state = useRef(null);
  // El índice (hub) enlaza con todo: empieza oculto para que se vea la estructura; se enseña desde la leyenda.
  const [q, setQ] = useState(''), [off, setOff] = useState(() => new Set(data.nodes.filter((n) => n.hub).map((n) => n.group))), [orphans, setOrphans] = useState(true), [missing, setMissing] = useState(true);
  const hasMissing = data.nodes.some((n) => n.missing);

  // Qué se ve: filtros de grupo, huérfanas, índice y nodos sin crear; o solo el vecindario de `focus`.
  const visible = useMemo(() => {
    const near = focus ? around(data, focus, depth) : null;
    const ok = new Set(data.nodes.filter((n) => (near ? near.has(n.id) : (!off.has(n.group) && (missing || !n.missing)))).map((n) => n.id));
    if (!near && !orphans) {
      const linked = new Set(data.links.filter((l) => ok.has(l.source) && ok.has(l.target)).flatMap((l) => [l.source, l.target]));
      for (const id of [...ok]) if (!linked.has(id)) ok.delete(id);
    }
    return ok;
  }, [data, off, orphans, missing, focus, depth]);

  // La simulación vive fuera de Preact: un bucle con requestAnimationFrame que solo dibuja mientras algo se mueve.
  useEffect(() => {
    const el = canvas.current, box = wrap.current, ctx = el.getContext('2d');
    const old = new Map((state.current?.nodes || []).map((n) => [n.id, n]));
    const nodes = data.nodes.map((n, i) => {
      const prev = old.get(n.id), a = i * 2.399963, r = 12 * Math.sqrt(i + 0.5);
      return { ...n, r: radius(n), x: prev?.x ?? Math.cos(a) * r, y: prev?.y ?? Math.sin(a) * r, vx: 0, vy: 0 };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const links = data.links.map((l) => ({ ...l, s: byId.get(l.source), t: byId.get(l.target) })).filter((l) => l.s && l.t);
    const nbrs = new Map(nodes.map((n) => [n.id, new Set()]));
    for (const l of links) { nbrs.get(l.s.id).add(l.t.id); nbrs.get(l.t.id).add(l.s.id); }
    const s = state.current = { nodes, links, nbrs, byId, alpha: 1, target: 0, view: state.current?.view || { k: 1, x: 0, y: 0 }, hover: null, drag: null, w: 0, h: 0, raf: 0, held: !!state.current?.held, visible, q: '' };
    const colors = () => ({ text: css('--text', '#ddd'), muted: css('--text-3', '#888'), line: css('--border', '#444'), accent: css('--accent', '#7c3aed'), bg: css('--surface', '#111') });
    let theme = colors();

    const tick = () => {
      const vis = nodes.filter((n) => s.visible.has(n.id)), a = s.alpha;
      // Repulsión entre todos (n² basta para unos cientos de nodos), hasta una distancia.
      for (let i = 0; i < vis.length; i++) {
        const n = vis[i];
        for (let j = i + 1; j < vis.length; j++) {
          const m = vis[j]; let dx = m.x - n.x, dy = m.y - n.y, d2 = dx * dx + dy * dy;
          if (d2 > 160000) continue;
          if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
          const f = (-420 * a) / d2;
          n.vx += dx * f; n.vy += dy * f; m.vx -= dx * f; m.vy -= dy * f;
        }
      }
      for (const l of links) {
        if (!s.visible.has(l.s.id) || !s.visible.has(l.t.id)) continue;
        const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        const rest = 46 + (l.s.r + l.t.r) * 1.6, k = ((d - rest) / d) * 0.06 * a;
        l.s.vx += dx * k; l.s.vy += dy * k; l.t.vx -= dx * k; l.t.vy -= dy * k;
      }
      for (const n of vis) {
        n.vx -= n.x * 0.012 * a; n.vy -= n.y * 0.012 * a;
        if (n === s.drag?.node) { n.vx = n.vy = 0; continue; }
        n.x += (n.vx *= 0.58); n.y += (n.vy *= 0.58);
      }
      s.alpha += (s.target - s.alpha) * 0.025;
    };
    // Se encuadra mientras el grafo se coloca, hasta que se mueve algo a mano (s.held).
    const fit = () => {
      const vis = nodes.filter((n) => s.visible.has(n.id));
      if (!vis.length || !s.w) return;
      // Margen: arriba está la barra de filtros y abajo el pie; los nombres van debajo de cada nodo.
      const xs = vis.map((n) => n.x), ys = vis.map((n) => n.y), [top, bottom, side] = compact ? [16, 30, 20] : [70, 46, 36];
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const k = Math.max(0.25, Math.min(2.2, Math.min((s.w - side * 2) / (x1 - x0 || 1), (s.h - top - bottom) / (y1 - y0 || 1))));
      s.view = { k, x: -((x0 + x1) / 2) * k, y: -((y0 + y1) / 2) * k + (top - bottom) / 2 };
    };
    s.fit = () => { s.held = false; fit(); draw(); };
    const toScreen = (n) => [n.x * s.view.k + s.view.x + s.w / 2, n.y * s.view.k + s.view.y + s.h / 2];
    const toWorld = (px, py) => [(px - s.w / 2 - s.view.x) / s.view.k, (py - s.h / 2 - s.view.y) / s.view.k];

    const draw = () => {
      const { k } = s.view, dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, s.w, s.h);
      const q = fold(s.q), hits = q ? new Set(nodes.filter((n) => fold(n.label).includes(q)).map((n) => n.id)) : null;
      const lit = s.hover ? new Set([s.hover.id, ...s.nbrs.get(s.hover.id)]) : hits;
      const on = (n) => s.visible.has(n.id);
      ctx.save(); ctx.translate(s.w / 2 + s.view.x, s.h / 2 + s.view.y); ctx.scale(k, k);
      // Enlaces
      for (const l of links) {
        if (!on(l.s) || !on(l.t)) continue;
        const hot = s.hover && (l.s === s.hover || l.t === s.hover);
        ctx.globalAlpha = hot ? 0.95 : lit ? 0.08 : 0.32;
        ctx.strokeStyle = hot ? theme.accent : theme.muted; ctx.lineWidth = (hot ? 1.6 : 0.9) / k;
        ctx.beginPath(); ctx.moveTo(l.s.x, l.s.y); ctx.lineTo(l.t.x, l.t.y); ctx.stroke();
        if (hot && l.label && k > 0.7) {
          ctx.globalAlpha = 0.9; ctx.fillStyle = theme.muted; ctx.font = `${11 / k}px ${css('--font', 'sans-serif')}`; ctx.textAlign = 'center';
          ctx.fillText(l.label, (l.s.x + l.t.x) / 2, (l.s.y + l.t.y) / 2 - 3 / k);
        }
      }
      // Nodos
      for (const n of nodes) {
        if (!on(n)) continue;
        const dim = lit && !lit.has(n.id), color = n.missing ? theme.muted : groupColor(data.groups, n.group);
        ctx.globalAlpha = dim ? 0.18 : n.missing ? 0.55 : 1;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.missing ? theme.bg : color; ctx.fill();
        if (n.missing) { ctx.setLineDash([2 / k, 2 / k]); ctx.strokeStyle = theme.muted; ctx.lineWidth = 1.2 / k; ctx.stroke(); ctx.setLineDash([]); }
        if (n.id === focus || n === s.hover) { ctx.globalAlpha = 1; ctx.strokeStyle = theme.accent; ctx.lineWidth = 2.2 / k; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 3 / k, 0, Math.PI * 2); ctx.stroke(); }
      }
      // Nombres: aparecen al acercarse; siempre los de los nodos resaltados y los más enlazados.
      const big = new Set(nodes.filter(on).sort((x, y) => y.degree - x.degree).slice(0, compact ? 4 : 10).map((n) => n.id));
      const fade = compact ? 1 : Math.max(0, Math.min(1, (k - 0.55) / 0.6));
      ctx.font = `${12 / k}px ${css('--font', 'sans-serif')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (const n of nodes) {
        if (!on(n)) continue;
        const strong = lit?.has(n.id) || n.id === focus;
        const alpha = strong ? 1 : lit ? 0 : big.has(n.id) ? Math.max(fade, 0.75) : fade * 0.85;
        if (alpha < 0.05) continue;
        ctx.globalAlpha = alpha; ctx.fillStyle = strong ? theme.text : theme.muted;
        const t = n.label.length > 34 ? `${n.label.slice(0, 32)}…` : n.label;
        ctx.fillText(t, n.x, n.y + n.r + 3 / k);
      }
      ctx.restore(); ctx.globalAlpha = 1;
    };
    const loop = () => {
      s.raf = 0;
      if (s.alpha > 0.004 || s.target > 0) { tick(); if (!s.held && s.alpha < 0.25) fit(); s.raf = requestAnimationFrame(loop); }
      draw();
    };
    s.heat = (a = 0.6) => { s.alpha = Math.max(s.alpha, a); if (!s.raf) s.raf = requestAnimationFrame(loop); };
    s.redraw = () => { if (!s.raf) s.raf = requestAnimationFrame(loop); };
    // Arranque: unos pasos sin dibujar para que no salga una maraña.
    if (!old.size) for (let i = 0; i < Math.min(120, 30000 / Math.max(1, nodes.length)); i++) tick();

    const resize = () => {
      const r = box.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      s.w = r.width; s.h = r.height; el.width = Math.round(r.width * dpr); el.height = Math.round(r.height * dpr);
      if (!s.held && s.alpha < 0.3) fit();
      draw();
    };
    const ro = new ResizeObserver(resize); ro.observe(box);
    const pick = (e) => {
      const r = el.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      let best = null, bd = Infinity;
      for (const n of nodes) {
        if (!s.visible.has(n.id)) continue;
        const [sx, sy] = toScreen(n), d = Math.hypot(sx - px, sy - py);
        if (d < Math.max(8, n.r * s.view.k + 4) && d < bd) { best = n; bd = d; }
      }
      return { n: best, px, py };
    };
    const down = (e) => {
      el.setPointerCapture(e.pointerId);
      const { n, px, py } = pick(e);
      s.drag = { node: n, px, py, vx: s.view.x, vy: s.view.y, moved: false };
      if (n) { s.target = 0.25; s.heat(0.3); }
    };
    const move = (e) => {
      const { n, px, py } = pick(e);
      if (s.drag) {
        if (Math.hypot(px - s.drag.px, py - s.drag.py) > 3) s.drag.moved = s.held = true;
        if (s.drag.node) { const [wx, wy] = toWorld(px, py); s.drag.node.x = wx; s.drag.node.y = wy; }
        else { s.view.x = s.drag.vx + px - s.drag.px; s.view.y = s.drag.vy + py - s.drag.py; }
        s.redraw(); return;
      }
      if (n !== s.hover) { s.hover = n; el.style.cursor = n ? 'pointer' : 'grab'; s.redraw(); }
    };
    const up = () => {
      const d = s.drag; s.drag = null; s.target = 0;
      if (d?.node && !d.moved) onOpen?.(d.node);
    };
    const leave = () => { if (s.hover) { s.hover = null; s.redraw(); } };
    const wheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect(), px = e.clientX - r.left - s.w / 2, py = e.clientY - r.top - s.h / 2;
      const k = Math.max(0.15, Math.min(5, s.view.k * Math.exp(-e.deltaY * 0.0015)));
      s.held = true;
      s.view.x = px - ((px - s.view.x) * k) / s.view.k; s.view.y = py - ((py - s.view.y) * k) / s.view.k; s.view.k = k;
      s.redraw();
    };
    const scheme = matchMedia('(prefers-color-scheme: dark)'), onTheme = () => { theme = colors(); s.redraw(); };
    const mo = new MutationObserver(onTheme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    scheme.addEventListener('change', onTheme);
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointerleave', leave);
    el.addEventListener('wheel', wheel, { passive: false });
    s.heat(old.size ? 0.3 : 0.5);
    return () => {
      cancelAnimationFrame(s.raf); ro.disconnect(); mo.disconnect(); scheme.removeEventListener('change', onTheme);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointerleave', leave); el.removeEventListener('wheel', wheel);
    };
  }, [data]);

  useEffect(() => { const s = state.current; if (!s) return; s.visible = visible; s.held = false; s.heat(0.35); }, [visible]);
  useEffect(() => { const s = state.current; if (!s) return; s.q = q; s.redraw(); }, [q]);

  const shown = data.nodes.filter((n) => visible.has(n.id)).length, edges = data.links.filter((l) => visible.has(l.source) && visible.has(l.target)).length;
  const toggle = (g) => setOff((o) => { const x = new Set(o); if (x.has(g)) x.delete(g); else x.add(g); return x; });
  return html`<div class=${cx('graph', compact && 'compact')} style=${{ height: `${height}px` }} ref=${wrap}>
    <canvas ref=${canvas} role="img" aria-label=${`${label}: ${shown} nodos y ${edges} enlaces`} />
    ${!compact && html`<div class="graph-tools">
      <label class="graph-search"><${Icon} name="search" size=${14} /><input type="search" placeholder="Buscar en el grafo" value=${q} onInput=${(e) => setQ(e.target.value)} aria-label="Buscar en el grafo" /></label>
      <div class="graph-legend">${data.groups.filter((g) => g.name !== MISSING).map((g) => html`<button key=${g.name} type="button" class=${cx('chip', off.has(g.name) && 'off')} aria-pressed=${!off.has(g.name)} onClick=${() => toggle(g.name)} title=${off.has(g.name) ? 'Mostrar' : 'Ocultar'}><i style=${{ background: groupColor(data.groups, g.name) }} />${g.name} <span>${g.count}</span></button>`)}</div>
      <div class="graph-switches">
        <button type="button" class=${cx('chip', !orphans && 'off')} aria-pressed=${orphans} onClick=${() => setOrphans((x) => !x)}>Sueltas</button>
        ${hasMissing && html`<button type="button" class=${cx('chip', !missing && 'off')} aria-pressed=${missing} onClick=${() => setMissing((x) => !x)} title="Enlaces a páginas que no existen">Sin crear</button>`}
      </div>
    </div>`}
    <div class="graph-foot"><span>${shown} ${shown === 1 ? 'nodo' : 'nodos'} · ${edges} ${edges === 1 ? 'enlace' : 'enlaces'}</span><button type="button" class="icon-btn" title="Centrar" aria-label="Centrar el grafo" onClick=${() => state.current?.fit()}><${Icon} name="max" size=${15} /></button></div>
    ${!shown && html`<p class="graph-empty muted">${data.nodes.length ? 'Nada que mostrar con estos filtros.' : 'Todavía no hay páginas enlazadas.'}</p>`}
  </div>`;
}
