// Editor de imágenes: vectores (formas, trazados con nodos, texto, grupos) y mapas de bits (pincel, goma, relleno,
// ajustes) en el mismo lienzo. El documento es un SVG de verdad: cada capa es uno de sus elementos y las capas de
// píxeles son <image> con los datos dentro. Un SVG se guarda tal cual (y se vuelve a editar); lo demás, aplanado.
// El SVG vive en un shadow root: ni sus estilos ni sus id se mezclan con los del dashboard, y se limpia al abrirlo.
import { html, useEffect, useLayoutEffect, useRef, useState, cx } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Dialog, Menu, Seg, Spinner, confirm, form, toast } from './ui.js';
import { loadImage } from './annotate.js';
import { addNode, dropNode, moveNode, nodesOf, parsePath, smooth, toggleNode, transformPath, writePath } from './svgpath.js';

const NS = 'http://www.w3.org/2000/svg', XLINK = 'http://www.w3.org/1999/xlink';
const SHAPES = /^(g|rect|circle|ellipse|line|polyline|polygon|path|text|image|use|svg|a|switch)$/;
const TOOLS = [
  ['select', 'Seleccionar y mover', 'V', 'pointer'], ['nodes', 'Nodos de un trazado', 'N', 'nodes'], ['pan', 'Mover el lienzo', 'H', 'hand'], '-',
  ['rect', 'Rectángulo', 'R', 'square'], ['ellipse', 'Elipse', 'O', 'circle'], ['polygon', 'Polígono y estrella', 'Y', 'star'], ['line', 'Línea', 'L', 'minus'], ['arrow', 'Flecha', 'A', 'arrowUpRight'], ['pen', 'Pluma (curvas)', 'P', 'penTool'], ['pencil', 'Lápiz', 'S', 'edit'], ['text', 'Texto', 'T', 'type'], '-',
  ['brush', 'Pincel (píxeles)', 'B', 'brush'], ['eraser', 'Goma (píxeles)', 'E', 'eraser'], ['bucket', 'Rellenar', 'G', 'bucket'], ['dropper', 'Cuentagotas', 'I', 'dropper'], '-',
  ['crop', 'Recortar', 'C', 'crop'],
];
const NAMES = { rect: 'Rectángulo', circle: 'Círculo', ellipse: 'Elipse', line: 'Línea', polyline: 'Trazo', polygon: 'Polígono', path: 'Trazado', text: 'Texto', image: 'Imagen', g: 'Grupo', use: 'Copia', svg: 'SVG', a: 'Enlace', switch: 'Grupo' };
const FONTS = ['Inter, system-ui, sans-serif', 'Georgia, serif', 'ui-monospace, Consolas, monospace', 'Impact, sans-serif', 'Comic Sans MS, cursive', 'Arial, sans-serif', 'Times New Roman, serif', 'Verdana, sans-serif'];
const SWATCHES = ['#000000', '#ffffff', '#6b7280', '#ef4444', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#78350f'];
export const SIZES = [['Cuadrado', 1080, 1080], ['Pantalla', 1920, 1080], ['Portada de repositorio', 1280, 640], ['Historia', 1080, 1920], ['Icono', 512, 512], ['A4 (150 ppp)', 1240, 1754]];
const r2 = (n) => Math.round(n * 100) / 100;
const el = (name, attrs = {}) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v); return e; };
const mx = (m) => new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]);
const at = (m, x, y) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
const hex = (c) => { const m = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/.exec(c || ''); return m ? `#${m.slice(1, 4).map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('')}` : /^#[\da-f]{6}$/i.test(c || '') ? c : null; };
const canvasFor = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const dataUrlOf = async (url) => { const b = await fetch(url).then((r) => { if (!r.ok) throw new Error('No se ha podido abrir la imagen'); return r.blob(); }); return new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }); };

/** Un SVG de fuera sin nada que ejecute o cargue cosas: solo formas, estilos y lo que lleva dentro. */
export function cleanSvg(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement;
  if (doc.querySelector('parsererror') || svg.nodeName.toLowerCase() !== 'svg') throw new Error('Ese fichero no es un SVG que se pueda leer');
  for (const n of [...svg.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video, handler, listener')]) n.remove();
  for (const n of [svg, ...svg.querySelectorAll('*')]) for (const a of [...n.attributes]) {
    if (/^on/i.test(a.localName)) n.removeAttributeNode(a);
    else if (a.localName === 'href' && !/^(#|data:image\/)/i.test(a.value.trim())) n.removeAttributeNode(a);
    else if (/url\(\s*["']?(?!#|data:)/i.test(a.value)) n.removeAttributeNode(a);
  }
  for (const s of svg.querySelectorAll('style')) s.textContent = s.textContent.replace(/@import[^;]+;?/gi, '').replace(/url\(\s*["']?(?!#|data:)[^)]*\)/gi, 'none');
  return document.importNode(svg, true);
}

/** El documento y todo lo que se le puede hacer, sin interfaz. */
class Doc {
  constructor(svg) {
    this.svg = svg; this.undo = []; this.redo = []; this.sel = []; this.scope = svg; this.images = new Map(); this.last = null; this.dirty = false;
    const vb = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number), w = parseFloat(svg.getAttribute('width')), h = parseFloat(svg.getAttribute('height'));
    this.box = vb?.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0 ? { x: vb[0], y: vb[1], w: vb[2], h: vb[3] } : { x: 0, y: 0, w: w || 512, h: h || 512 };
    this.out = !/%/.test(svg.getAttribute('width') || '') && w > 0 && h > 0 ? { w, h } : { w: this.box.w, h: this.box.h };
    svg.setAttribute('xmlns', NS);
    this.fit(); this.last = this.snap();
  }
  fit() { const b = this.box; this.svg.setAttribute('viewBox', [b.x, b.y, b.w, b.h].map(r2).join(' ')); }
  /** Una foto del documento. Los datos de las imágenes se guardan aparte: así cien pasos no son cien copias. */
  snap() {
    const body = this.svg.innerHTML.replace(/"(data:[^"]{200,})"/g, (_, d) => { let k = this.images.get(d); if (!k) { k = `neco-img-${this.images.size}`; this.images.set(d, k); this.images.set(k, d); } return `"${k}"`; });
    return { body, box: { ...this.box }, out: { ...this.out } };
  }
  commit() {
    const now = this.snap();
    if (this.last && now.body === this.last.body && JSON.stringify([now.box, now.out]) === JSON.stringify([this.last.box, this.last.out])) return;
    this.undo.push(this.last); if (this.undo.length > 100) this.undo.shift();
    this.redo = []; this.last = now; this.dirty = true;
  }
  go(from, to) {
    if (!from.length) return;
    const path = (e) => { const p = []; for (let n = e; n && n !== this.svg; n = n.parentNode) p.unshift([...n.parentNode.childNodes].indexOf(n)); return p; }, sel = this.sel.map(path), scope = path(this.scope);
    to.push(this.last); this.last = from.pop();
    const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}" xmlns:xlink="${XLINK}">${this.last.body.replace(/"(neco-img-\d+)"/g, (_, k) => `"${this.images.get(k)}"`)}</svg>`, 'image/svg+xml');
    this.svg.replaceChildren(...[...doc.documentElement.childNodes].map((n) => document.importNode(n, true)));
    this.box = { ...this.last.box }; this.out = { ...this.last.out }; this.fit(); this.dirty = true;
    const find = (p) => p.reduce((n, i) => n?.childNodes[i], this.svg);
    this.scope = find(scope) || this.svg; if (!this.layers().length) this.scope = this.svg;
    this.sel = sel.map(find).filter((e) => e?.nodeType === 1 && SHAPES.test(e.localName) && e !== this.svg);
  }
  layers(of = this.scope) { return [...of.children].filter((e) => SHAPES.test(e.localName)); }
  /** Matriz de un elemento respecto al documento. */
  world(e) { if (e === this.svg) return new DOMMatrix(); const a = this.svg.getScreenCTM(), b = e.getScreenCTM(); return a && b ? mx(a).inverse().multiply(mx(b)) : new DOMMatrix(); }
  local(e) { const t = e.transform?.baseVal.consolidate(); return t ? mx(t.matrix) : new DOMMatrix(); }
  setLocal(e, m) { if (m.isIdentity) e.removeAttribute('transform'); else e.setAttribute('transform', `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map((n) => Math.round(n * 1e4) / 1e4).join(' ')})`); }
  /** Aplica una transformación dada en coordenadas del documento, partiendo de cómo estaba al empezar el gesto. */
  transform(e, X, from) { const P = this.world(e.parentNode); this.setLocal(e, P.inverse().multiply(X).multiply(P).multiply(from || this.local(e))); }
  bbox(e) { try { return e.getBBox(); } catch { return { x: 0, y: 0, width: 0, height: 0 }; } }
  /** El marco de la selección: { F: matriz, x, y, w, h }. Con un elemento va girado con él. */
  frame(list = this.sel) {
    if (!list.length) return null;
    if (list.length === 1) { const b = this.bbox(list[0]); return { F: this.world(list[0]), x: b.x, y: b.y, w: b.width, h: b.height }; }
    const b = this.bounds(list); return { F: new DOMMatrix(), ...b };
  }
  bounds(list) {
    const xs = [], ys = [];
    for (const e of list) { const b = this.bbox(e), m = this.world(e); for (const [x, y] of [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]) { const p = at(m, x, y); xs.push(p.x); ys.push(p.y); } }
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  /** Pasa el tamaño de la transformación a los atributos: así un borde de 2 sigue siendo de 2 al agrandar la forma. */
  bake(e) {
    const m = this.local(e), n = e.localName, num = (k) => parseFloat(e.getAttribute(k)) || 0;
    if (m.isIdentity) return;
    const straight = Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6 && m.a > 0 && m.d > 0;
    if ((n === 'rect' || n === 'image') && straight) {
      if (/%/.test(`${e.getAttribute('width')}${e.getAttribute('height')}`)) return;
      e.setAttribute('x', r2(num('x') * m.a + m.e)); e.setAttribute('y', r2(num('y') * m.d + m.f));
      e.setAttribute('width', r2(num('width') * m.a)); e.setAttribute('height', r2(num('height') * m.d)); e.removeAttribute('transform');
      if (n === 'image' && Math.abs(m.a - m.d) > 1e-3) e.setAttribute('preserveAspectRatio', 'none');
    } else if (n === 'ellipse' && straight) {
      e.setAttribute('cx', r2(num('cx') * m.a + m.e)); e.setAttribute('cy', r2(num('cy') * m.d + m.f)); e.setAttribute('rx', r2(num('rx') * m.a)); e.setAttribute('ry', r2(num('ry') * m.d)); e.removeAttribute('transform');
    } else if (n === 'line') {
      const a = at(m, num('x1'), num('y1')), b = at(m, num('x2'), num('y2'));
      for (const [k, v] of [['x1', a.x], ['y1', a.y], ['x2', b.x], ['y2', b.y]]) e.setAttribute(k, r2(v)); e.removeAttribute('transform');
    } else if (n === 'path') { const d = transformPath(parsePath(e.getAttribute('d') || ''), m); if (d) { e.setAttribute('d', writePath(d)); e.removeAttribute('transform'); } }
    else if (n === 'polygon' || n === 'polyline') { const p = (e.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number); e.setAttribute('points', p.flatMap((_, i) => { if (i % 2) return []; const q = at(m, p[i], p[i + 1]); return [`${r2(q.x)},${r2(q.y)}`]; }).join(' ')); e.removeAttribute('transform'); }
  }
  add(e, select = true) { this.scope.append(e); if (select) this.sel = [e]; return e; }
  leaves(e) { return e.localName === 'g' || e.localName === 'a' || e.localName === 'svg' ? this.layers(e).flatMap((x) => this.leaves(x)) : [e]; }
  style(e, k) { return getComputedStyle(this.leaves(e)[0] || e)[k]; }
  /** Pone un color, un grosor… en la selección. Si una hoja de estilos del propio SVG manda más, va en su style. */
  setStyle(k, v, list = this.sel) {
    const css = k.replace(/-(\w)/g, (_, c) => c.toUpperCase());
    for (const e of list.flatMap((x) => (k === 'opacity' ? [x] : this.leaves(x)))) {
      if (e.localName === 'image' && /^(fill|stroke)/.test(k)) continue;
      e.style.removeProperty(k); if (!e.getAttribute('style')) e.removeAttribute('style');
      e.setAttribute(k, v);
      if (e.ownerSVGElement?.querySelector('style')) { const want = document.createElementNS(NS, 'rect'); want.style[css] = v; if (getComputedStyle(e)[css] !== getComputedStyle(this.svg.appendChild(want))[css]) e.style.setProperty(k, v); want.remove(); }
    }
  }
  /** El SVG para guardar: sin marcas del editor. */
  text({ w = this.out.w, h = this.out.h } = {}) {
    const c = this.svg.cloneNode(true);
    c.removeAttribute('data-root');
    c.setAttribute('width', r2(w)); c.setAttribute('height', r2(h));
    c.querySelectorAll('[data-live]').forEach((n) => n.remove());
    const t = new XMLSerializer().serializeToString(c);
    return /\sxlink:/.test(t) && !/xmlns:xlink/.test(t) ? t.replace('<svg', `<svg xmlns:xlink="${XLINK}"`) : t;
  }
  async raster(type = 'image/png', { scale = 1, quality = 0.92, background } = {}) {
    const w = Math.round(this.out.w * scale), h = Math.round(this.out.h * scale);
    if (w * h > 2.6e8) throw new Error('Es demasiado grande para exportarla: baja el tamaño');
    const bytes = new TextEncoder().encode(this.text({ w, h }));
    const url = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(new Blob([bytes], { type: 'image/svg+xml' })); });
    const img = await loadImage(url); await img.decode?.().catch(() => {});
    const c = canvasFor(w, h), ctx = c.getContext('2d');
    if (background || type === 'image/jpeg') { ctx.fillStyle = background || '#ffffff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(img, 0, 0, w, h);
    return new Promise((ok, no) => { c.toBlob((b) => (b ? ok(b) : no(new Error('No se ha podido exportar'))), type, quality); });
  }
}

const labelOf = (e) => e.getAttribute('data-name') || (e.localName === 'text' && e.textContent.trim().slice(0, 28)) || (e.id && !/^(path|rect|g|svg|layer|Capa)[-_]?\d+/i.test(e.id) ? e.id : '') || NAMES[e.localName] || e.localName;
const isTyping = (t) => /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName) && !['range', 'checkbox', 'color', 'button'].includes(t.type);

/** Color con muestras, «sin color» y el valor escrito. */
function Color({ label, value, onChange, onDone, none = true }) {
  const h = value && value !== 'none' ? hex(value) : null;
  return html`<div class="ie-color"><span class="ie-lab">${label}</span>
    <label class=${cx('ie-chip', !h && 'none')} style=${h ? `--c:${h}` : ''} title=${h || (value?.startsWith('url') ? 'Degradado o patrón' : 'Sin color')}><input type="color" value=${h || '#000000'} aria-label=${label} onInput=${(e) => onChange(e.target.value)} onChange=${onDone} /></label>
    <input class="mono" value=${h || (value === 'none' || !value ? 'ninguno' : 'degradado')} aria-label=${`${label} en hexadecimal`} onChange=${(e) => { const v = e.target.value.trim(); const n = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(v)?.[1]; if (n) { onChange(`#${n.length === 3 ? [...n].map((x) => x + x).join('') : n}`); onDone?.(); } else e.target.value = h || 'ninguno'; }} />
    ${none && html`<button type="button" class="icon-btn sm" title="Sin color" aria-label=${`${label}: sin color`} onClick=${() => { onChange('none'); onDone?.(); }}><${Icon} name="x" size=${13} /></button>`}
    <div class="ie-swatches">${SWATCHES.map((c) => html`<button key=${c} type="button" style=${`--c:${c}`} aria-label=${c} title=${c} onClick=${() => { onChange(c); onDone?.(); }} />`)}</div></div>`;
}
const Num = ({ label, value, onChange, min, max, step = 1, unit }) => html`<label class="ie-num"><span>${label}</span><input type="number" value=${value ?? ''} min=${min} max=${max} step=${step} onChange=${(e) => { const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))); }} />${unit && html`<em>${unit}</em>`}</label>`;
const Slide = ({ label, value, onChange, onDone, min = 0, max = 100, step = 1, unit = '' }) => html`<label class="ie-slide"><span>${label}<em>${value}${unit}</em></span><input type="range" min=${min} max=${max} step=${step} value=${value} onInput=${(e) => onChange(Number(e.target.value))} onChange=${onDone} /></label>`;

const FILTERS = [['brightness', 'Brillo', 100, 0, 200, '%'], ['contrast', 'Contraste', 100, 0, 200, '%'], ['saturate', 'Saturación', 100, 0, 200, '%'], ['hue-rotate', 'Tono', 0, -180, 180, 'deg'], ['grayscale', 'Blanco y negro', 0, 0, 100, '%'], ['sepia', 'Sepia', 0, 0, 100, '%'], ['invert', 'Invertir', 0, 0, 100, '%'], ['blur', 'Desenfocar', 0, 0, 40, 'px']];
const filterOf = (e) => Object.fromEntries([...(e.style.filter || '').matchAll(/([\w-]+)\((-?[\d.]+)/g)].map((m) => [m[1], Number(m[2]) * (/%/.test(e.style.filter.slice(m.index + m[0].length, m.index + m[0].length + 1)) || /blur|hue/.test(m[1]) ? 1 : 100)]));
const filterCss = (f) => FILTERS.filter(([k, , d]) => (f[k] ?? d) !== d).map(([k, , , , , u]) => `${k}(${f[k]}${u})`).join(' ');

/**
 * El editor en un diálogo a pantalla completa. `item` es el medio que se abre (o `blank` = { name, w, h, background, vector }
 * para uno nuevo) y `save(blob, { name, path, ext })` lo guarda: con `path`, encima; si no, uno nuevo. Devuelve el medio.
 */
export function ImageEditor({ close, url, item: item0, blank, save }) {
  const host = useRef(), stage = useRef(), over = useRef(), ref = useRef(null), ui = useRef({ zoom: 1 }), gesture = useRef(null), clip = useRef([]);
  const [, tick] = useState(0), [tool, setTool0] = useState('select'), [error, setError] = useState(null), [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const [item, setItem] = useState(item0), [zoom, setZoom0] = useState(1), [crop, setCrop] = useState(null), [pen, setPen] = useState(null), [node, setNode] = useState(null), [band, setBand] = useState(null), [side, setSide] = useState('props');
  const [text, setText] = useState(null);
  const [st, setSt] = useState({ fill: '#8b5cf6', stroke: '#1f1530', width: 4, size: 24, soft: 20, alpha: 100, sides: 5, star: false, font: FONTS[0], px: 64 });
  const vector = item ? /\.svg$/i.test(item.name) : blank.vector;
  const draw = () => tick((n) => n + 1);
  const D = () => ref.current;
  const commit = () => { D().commit(); draw(); };
  const setZoom = (z) => { const v = Math.min(32, Math.max(0.02, z)); ui.current.zoom = v; setZoom0(v); };
  const fitZoom = () => { const s = stage.current, b = D()?.box; if (s && b) setZoom(Math.min((s.clientWidth - 60) / b.w, (s.clientHeight - 60) / b.h, 4)); };
  const setTool = (t) => { if (tool === 'pen' && t !== 'pen') endPen(); setCrop(t === 'crop' && D() ? { ...D().box } : null); setNode(null); setTool0(t); };

  /* ---------- abrir ---------- */
  useLayoutEffect(() => { if (!host.current.shadowRoot) host.current.attachShadow({ mode: 'open' }); }, []);
  useEffect(() => {
    let live = true;
    (async () => {
      let svg;
      if (blank) {
        svg = el('svg', { width: blank.w, height: blank.h, viewBox: `0 0 ${blank.w} ${blank.h}` });
        if (blank.background) svg.append(el('rect', { width: blank.w, height: blank.h, fill: blank.background, 'data-name': 'Fondo' }));
      } else if (vector) svg = cleanSvg(await fetch(url).then((r) => r.text()));
      else { const data = await dataUrlOf(url), img = await loadImage(data), w = img.naturalWidth, h = img.naturalHeight; svg = el('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}` }); svg.append(el('image', { href: data, width: w, height: h, 'data-name': 'Imagen original' })); }
      if (!live) return;
      host.current.shadowRoot.replaceChildren(Object.assign(document.createElement('style'), { textContent: ':host{display:block;width:100%;height:100%} svg[data-root]{width:100%!important;height:100%!important;display:block;overflow:hidden} *{cursor:inherit}' }), svg);
      svg.setAttribute('data-root', '');
      ref.current = new Doc(svg);
      setReady(true); requestAnimationFrame(fitZoom);
    })().catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, []);

  /* ---------- puntero ---------- */
  const point = (e) => { const r = host.current.getBoundingClientRect(), b = D().box; return { x: b.x + ((e.clientX - r.left) / r.width) * b.w, y: b.y + ((e.clientY - r.top) / r.height) * b.h }; };
  /** Lo que hay debajo del puntero, dentro del grupo en el que se está. Con margen, para acertar en líneas finas. */
  const hit = (e) => {
    const d = D(), root = host.current.shadowRoot;
    for (const [dx, dy] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [5, 5], [-5, -5], [5, -5], [-5, 5]]) for (const leaf of root.elementsFromPoint(e.clientX + dx, e.clientY + dy)) {
      let n = leaf;
      if (n === d.svg || !d.svg.contains(n) || clear(n, e)) continue;
      while (n && n.parentNode !== d.scope && n !== d.svg) n = n.parentNode;
      if (n && n !== d.svg && !n.hasAttribute('data-lock') && SHAPES.test(n.localName)) return { top: n, leaf };
    }
    return null;
  };
  /** ¿Es transparente la imagen en ese punto? Entonces se toca lo que tiene debajo. Las opacidades se leen una vez, en pequeño. */
  const clear = (n, e) => {
    if (n.localName !== 'image') return false;
    const src = n.getAttribute('href') || n.getAttributeNS(XLINK, 'href'), m = alphas.current.get(src);
    if (!m?.data) return false;
    const b = D().bbox(n), p = point(e), q = at(D().world(n).inverse(), p.x, p.y), x = Math.floor(((q.x - b.x) / b.width) * m.w), y = Math.floor(((q.y - b.y) / b.height) * m.h);
    return x >= 0 && y >= 0 && x < m.w && y < m.h && m.data[(y * m.w + x) * 4 + 3] < 10;
  };
  const alphas = useRef(new Map());
  useEffect(() => {
    if (!ready) return;
    const seen = new Set();
    for (const n of D().svg.querySelectorAll('image')) {
      const src = n.getAttribute('href') || n.getAttributeNS(XLINK, 'href'); if (!src) continue;
      seen.add(src);
      if (alphas.current.has(src)) continue;
      const m = {}; alphas.current.set(src, m);
      loadImage(src).then((img) => { const k = Math.min(1, 700 / Math.max(img.naturalWidth, img.naturalHeight)); m.w = Math.max(1, Math.round(img.naturalWidth * k)); m.h = Math.max(1, Math.round(img.naturalHeight * k)); const x = canvasFor(m.w, m.h).getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, m.w, m.h); m.data = x.getImageData(0, 0, m.w, m.h).data; }).catch(() => {});
    }
    for (const k of alphas.current.keys()) if (!seen.has(k)) alphas.current.delete(k);
  });
  const rasterLayer = async () => {
    const d = D(), cur = d.sel.length === 1 && d.sel[0].localName === 'image' ? d.sel[0] : null;
    if (cur) return cur;
    const only = d.layers().filter((x) => x.localName === 'image' && x.getAttribute('data-lock') === null);
    if (!d.sel.length && only.length && only.at(-1) === d.layers().at(-1)) { d.sel = [only.at(-1)]; return only.at(-1); }
    const c = canvasFor(d.out.w, d.out.h), b = d.box;
    return d.add(el('image', { href: c.toDataURL(), x: r2(b.x), y: r2(b.y), width: r2(b.w), height: r2(b.h), preserveAspectRatio: 'none', 'data-name': 'Capa de píxeles' }));
  };
  /** Los píxeles de una capa en un canvas, y cómo pasar del documento a ellos. */
  const pixels = async (image) => {
    const src = image.getAttribute('href') || image.getAttributeNS(XLINK, 'href'), img = await loadImage(src), c = canvasFor(img.naturalWidth || 1, img.naturalHeight || 1), ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const b = D().bbox(image), inv = D().world(image).inverse();
    return { c, ctx, scale: c.width / b.width, to: (p) => { const q = at(inv, p.x, p.y); return [((q.x - b.x) / b.width) * c.width, ((q.y - b.y) / b.height) * c.height]; } };
  };
  const putPixels = (image, c) => { image.removeAttributeNS(XLINK, 'href'); image.setAttribute('href', c.toDataURL('image/png')); };

  const paintStart = async (e) => {
    const erase = tool === 'eraser', g = { kind: 'paint', pts: [point(e)], done: false };
    gesture.current = g;
    const image = await rasterLayer(); if (erase && !image) return;
    const px = await pixels(image).catch(() => null);
    if (!px || gesture.current !== g) return;
    // Mientras se pinta, la capa se ve en un canvas vivo; al soltar, los píxeles vuelven a la imagen.
    const b = D().bbox(image), fo = el('foreignObject', { x: b.x, y: b.y, width: b.width, height: b.height, 'data-live': '' });
    if (image.getAttribute('transform')) fo.setAttribute('transform', image.getAttribute('transform'));
    px.c.style.cssText = 'width:100%;height:100%;display:block'; fo.append(px.c); image.before(fo); image.style.visibility = 'hidden';
    const { ctx, scale } = px, size = Math.max(0.5, st.size * scale), soft = st.soft / 100;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const base = document.createElement('canvas'); base.width = px.c.width; base.height = px.c.height; base.getContext('2d').drawImage(px.c, 0, 0);
    // El trazo entero se pinta en su propia capa y se compone una vez: con opacidad baja no se marca donde se cruza.
    const layer = canvasFor(px.c.width, px.c.height), lx = layer.getContext('2d');
    lx.lineCap = 'round'; lx.lineJoin = 'round'; lx.strokeStyle = lx.fillStyle = erase ? '#000' : st.fill === 'none' ? '#000000' : st.fill; lx.lineWidth = size * (1 - soft * 0.5);
    if (soft > 0) lx.filter = `blur(${(size * soft * 0.25).toFixed(1)}px)`;
    let drawn = 0;
    g.paint = () => {
      const pts = g.pts.map(px.to);
      lx.clearRect(0, 0, layer.width, layer.height); lx.beginPath();
      if (pts.length === 1) { lx.arc(pts[0][0], pts[0][1], lx.lineWidth / 2, 0, 7); lx.fill(); }
      else { lx.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) lx.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); lx.lineTo(...pts.at(-1)); lx.stroke(); }
      ctx.globalCompositeOperation = 'copy'; ctx.globalAlpha = 1; ctx.drawImage(base, 0, 0);
      ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; ctx.globalAlpha = st.alpha / 100; ctx.drawImage(layer, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; drawn = g.pts.length;
    };
    g.finish = () => { if (drawn !== g.pts.length) g.paint(); putPixels(image, px.c); image.style.visibility = ''; if (!image.getAttribute('style')) image.removeAttribute('style'); fo.remove(); commit(); };
    g.paint(); if (g.done) g.finish();
  };
  const bucket = async (e) => {
    const p = point(e), h = hit(e), d = D();
    if (h && h.top.localName !== 'image') { d.sel = [h.top]; d.setStyle('fill', st.fill, [h.leaf.localName === 'tspan' ? h.top : h.leaf]); commit(); return; }
    if (h) d.sel = [h.top];
    const image = await rasterLayer(), px = await pixels(image), [x, y] = px.to(p).map(Math.floor), { c, ctx } = px;
    if (x < 0 || y < 0 || x >= c.width || y >= c.height) return;
    const img = ctx.getImageData(0, 0, c.width, c.height), a = img.data, w = c.width, i0 = (y * w + x) * 4, from = a.slice(i0, i0 + 4), tol = 48;
    const fill = (st.fill === 'none' ? '#000000' : st.fill).match(/\w\w/g).map((v) => parseInt(v, 16)).concat(Math.round(st.alpha * 2.55)), seen = new Uint8Array(w * c.height), stack = [y * w + x];
    const same = (i) => Math.abs(a[i] - from[0]) + Math.abs(a[i + 1] - from[1]) + Math.abs(a[i + 2] - from[2]) + Math.abs(a[i + 3] - from[3]) <= tol;
    while (stack.length) {
      const k = stack.pop(); if (seen[k] || !same(k * 4)) continue;
      let l = k, r = k; const row = k - (k % w);
      while (l > row && !seen[l - 1] && same((l - 1) * 4)) l--;
      while (r < row + w - 1 && !seen[r + 1] && same((r + 1) * 4)) r++;
      for (let q = l; q <= r; q++) { seen[q] = 1; if (q >= w && !seen[q - w]) stack.push(q - w); if (q + w < seen.length && !seen[q + w]) stack.push(q + w); }
    }
    for (let k = 0; k < seen.length; k++) if (seen[k]) a.set(fill, k * 4);
    ctx.putImageData(img, 0, 0); putPixels(image, c); commit();
  };
  const dropper = async (e) => {
    let c = null;
    if (window.EyeDropper) c = await new window.EyeDropper().open().then((r) => hex(r.sRGBHex) || r.sRGBHex, () => null);
    else { const p = point(e), d = D(), img = await d.raster('image/png').then(createImageBitmap), cv = canvasFor(1, 1), x = cv.getContext('2d'); x.drawImage(img, -Math.floor(((p.x - d.box.x) / d.box.w) * img.width), -Math.floor(((p.y - d.box.y) / d.box.h) * img.height)); c = `#${[...x.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join('')}`; }
    if (c) { setSt((s) => ({ ...s, fill: c })); if (D().sel.length) { D().setStyle('fill', c); commit(); } }
  };

  /* ---------- pluma ---------- */
  const penPath = (p, live) => { const pts = live ? [...p.pts, live] : p.pts, segs = pts.map((q, i) => { if (!i) return { c: 'M', p: [q.x, q.y] }; const a = pts[i - 1]; return a.out || q.in ? { c: 'C', p: [...(a.out || [a.x, a.y]), ...(q.in || [q.x, q.y]), q.x, q.y] } : { c: 'L', p: [q.x, q.y] }; }); if (p.closed) { const a = pts.at(-1), q = pts[0]; if (a.out || q.in) segs.push({ c: 'C', p: [...(a.out || [a.x, a.y]), ...(q.in || [q.x, q.y]), q.x, q.y] }); segs.push({ c: 'Z', p: [] }); } return writePath(segs); };
  const endPen = (closed = false) => setPen((p) => { if (p?.pts.length > 1) { const d = D(); d.add(el('path', { d: penPath({ ...p, closed }), fill: closed ? st.fill : 'none', stroke: st.stroke === 'none' ? '#000000' : st.stroke, 'stroke-width': st.width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); d.commit(); setTimeout(draw); } return null; });

  const down = (e) => {
    const d = D();
    if (!d || !ready || e.target.closest?.('.ie-textbox')) return;
    if (text) endText();
    if (e.button === 1 || tool === 'pan' || ui.current.space) { e.preventDefault(); const s = stage.current; gesture.current = { kind: 'pan', x: e.clientX, y: e.clientY, l: s.scrollLeft, t: s.scrollTop }; track(e); return; }
    if (e.button !== 0) return;
    const p = point(e), h0 = e.target.dataset?.h;
    if (tool === 'crop') { const whole = crop && ['x', 'y', 'w', 'h'].every((k) => Math.abs(crop[k] - d.box[k]) < 0.01), kind = h0 === 'body' && whole ? null : h0; gesture.current = { kind: 'crop', h: kind || 'new', p, from: kind && crop ? { ...crop } : { x: p.x, y: p.y, w: 0, h: 0 } }; track(e); return; }
    if (h0 === 'node') { const n = nodes()[Number(e.target.dataset.i)]; setNode(n); gesture.current = { kind: 'node', n, segs: segsOf(d.sel[0]), inv: d.world(d.sel[0]).inverse() }; track(e); return; }
    if (h0) { const f = d.frame(); gesture.current = { kind: h0 === 'rot' ? 'rotate' : 'scale', h: h0, f, p, from: d.sel.map((x) => d.local(x)) }; track(e); return; }
    if (tool === 'select' || tool === 'nodes') {
      const h = hit(e);
      if (tool === 'nodes') { setNode(null); d.sel = h ? [h.leaf.localName === 'tspan' ? h.top : h.leaf] : []; draw(); return; }
      if (h) { const inSel = d.sel.includes(h.top); if (e.shiftKey) d.sel = inSel ? d.sel.filter((x) => x !== h.top) : [...d.sel, h.top]; else if (!inSel) d.sel = [h.top]; gesture.current = { kind: 'move', p, from: d.sel.map((x) => d.local(x)), alt: e.altKey, one: inSel && !e.shiftKey ? h.top : null }; }
      else { if (!e.shiftKey) d.sel = []; gesture.current = { kind: 'band', p, keep: d.sel }; }
      track(e); draw(); return;
    }
    if (tool === 'brush' || tool === 'eraser') { void paintStart(e).catch((x) => toast(x.message, 'error')); track(e); return; }
    if (tool === 'bucket') { void bucket(e).catch((x) => toast(x.message, 'error')); return; }
    if (tool === 'dropper') { void dropper(e); return; }
    if (tool === 'text') {
      const h = hit(e);
      if (h?.top.localName === 'text') { d.sel = [h.top]; startText(h.top); return; }
      const t = d.add(el('text', { x: r2(p.x), y: r2(p.y), fill: st.fill === 'none' ? '#000000' : st.fill, 'font-family': st.font, 'font-size': st.px, 'font-weight': 600 }));
      startText(t, true); e.preventDefault(); return;
    }
    if (tool === 'pen') {
      const first = pen?.pts[0], near = first && pen.pts.length > 1 && Math.hypot(first.x - p.x, first.y - p.y) * ui.current.zoom < 9;
      if (near) { endPen(true); return; }
      const q = { x: r2(p.x), y: r2(p.y) }, next = { pts: [...(pen?.pts || []), q] };
      setPen(next); gesture.current = { kind: 'pen', q, next }; track(e); return;
    }
    const line = ['line', 'arrow', 'pencil'].includes(tool), stroke = line && st.stroke === 'none' ? '#000000' : st.stroke;
    const look = { fill: line ? 'none' : st.fill, stroke, 'stroke-width': stroke === 'none' ? undefined : st.width, ...(line ? { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } : {}) };
    const e2 = el({ rect: 'rect', ellipse: 'ellipse', polygon: 'polygon', line: 'line' }[tool] || 'path', look);
    if (tool === 'arrow') e2.setAttribute('data-name', 'Flecha'); if (tool === 'polygon' && st.star) e2.setAttribute('data-name', 'Estrella');
    d.add(e2); gesture.current = { kind: 'draw', tool, e: e2, p, pts: [[p.x, p.y]] }; track(e); draw();
  };
  const shape = (g, q, e) => {
    let { x, y } = q; const p = g.p, dx = x - p.x, dy = y - p.y;
    if (g.tool === 'line' || g.tool === 'arrow') {
      if (e.shiftKey) { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12), l = Math.hypot(dx, dy); x = p.x + Math.cos(a) * l; y = p.y + Math.sin(a) * l; }
      if (g.tool === 'line') for (const [k, v] of [['x1', p.x], ['y1', p.y], ['x2', x], ['y2', y]]) g.e.setAttribute(k, r2(v));
      else { const a = Math.atan2(y - p.y, x - p.x), s = Math.max(12, st.width * 4), w = (t) => `${r2(x - Math.cos(a + t) * s)} ${r2(y - Math.sin(a + t) * s)}`; g.e.setAttribute('d', `M${r2(p.x)} ${r2(p.y)}L${r2(x)} ${r2(y)}M${w(0.5)}L${r2(x)} ${r2(y)}L${w(-0.5)}`); }
      return;
    }
    if (g.tool === 'pencil') { g.pts.push([x, y]); g.e.setAttribute('d', `M${g.pts.map((v) => v.map(r2).join(' ')).join('L')}`); return; }
    let w = Math.abs(dx), h = Math.abs(dy);
    if (e.shiftKey) w = h = Math.max(w, h);
    const x0 = e.altKey ? p.x - w : dx < 0 ? p.x - w : p.x, y0 = e.altKey ? p.y - h : dy < 0 ? p.y - h : p.y;
    if (e.altKey) { w *= 2; h *= 2; }
    const set = (o) => { for (const [k, v] of Object.entries(o)) g.e.setAttribute(k, r2(v)); };
    if (g.tool === 'rect') set({ x: x0, y: y0, width: w, height: h });
    else if (g.tool === 'ellipse') set({ cx: x0 + w / 2, cy: y0 + h / 2, rx: w / 2, ry: h / 2 });
    else { const n = st.star ? st.sides * 2 : st.sides; g.e.setAttribute('points', Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2, k = st.star && i % 2 ? 0.45 : 1; return `${r2(x0 + w / 2 + (Math.cos(a) * w * k) / 2)},${r2(y0 + h / 2 + (Math.sin(a) * h * k) / 2)}`; }).join(' ')); }
  };
  const move = (e) => {
    const g = gesture.current, d = D();
    if (!g) return;
    if (g.kind === 'pan') { stage.current.scrollLeft = g.l - (e.clientX - g.x); stage.current.scrollTop = g.t - (e.clientY - g.y); return; }
    const q = point(e);
    g.moved ||= !g.p || Math.hypot(q.x - g.p.x, q.y - g.p.y) * ui.current.zoom > 3;
    if (g.kind === 'paint') { g.pts.push(q); g.paint?.(); return; }
    if (g.kind === 'move' && g.moved) {
      if (g.alt && !g.copied) { g.copied = true; const copies = d.sel.map((x) => { const c = x.cloneNode(true); x.after(c); return c; }); d.sel = copies; }
      let dx = q.x - g.p.x, dy = q.y - g.p.y; if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      d.sel.forEach((x, i) => d.transform(x, new DOMMatrix().translate(dx, dy), g.from[i]));
    } else if (g.kind === 'scale') {
      const { f } = g, inv = f.F.inverse(), a = at(inv, g.p.x, g.p.y), b = at(inv, q.x, q.y), W = f.h !== undefined && f.w ? f.w : 1, H = f.h || 1, e1 = g.h.includes('e') ? 1 : g.h.includes('w') ? -1 : 0, s1 = g.h.includes('s') ? 1 : g.h.includes('n') ? -1 : 0;
      let sx = e1 ? 1 + ((b.x - a.x) * e1) / W : 1, sy = s1 ? 1 + ((b.y - a.y) * s1) / H : 1;
      const keep = e1 && s1 && (e.shiftKey !== d.sel.some((x) => x.localName === 'image' || x.localName === 'text'));
      if (keep) sx = sy = Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy;
      if (Math.abs(sx) < 0.001) sx = 0.001; if (Math.abs(sy) < 0.001) sy = 0.001;
      const ax = e.altKey ? f.x + f.w / 2 : e1 > 0 ? f.x : f.x + f.w, ay = e.altKey ? f.y + f.h / 2 : s1 > 0 ? f.y : f.y + f.h, X = f.F.multiply(new DOMMatrix().translate(ax, ay).scale(sx, sy).translate(-ax, -ay)).multiply(inv);
      d.sel.forEach((x, i) => d.transform(x, X, g.from[i]));
    } else if (g.kind === 'rotate') {
      const c = at(g.f.F, g.f.x + g.f.w / 2, g.f.y + g.f.h / 2); let t = ((Math.atan2(q.y - c.y, q.x - c.x) - Math.atan2(g.p.y - c.y, g.p.x - c.x)) * 180) / Math.PI;
      if (e.shiftKey) t = Math.round(t / 15) * 15;
      d.sel.forEach((x, i) => d.transform(x, new DOMMatrix().translate(c.x, c.y).rotate(t).translate(-c.x, -c.y), g.from[i]));
    } else if (g.kind === 'node') { const v = at(g.inv, q.x, q.y); writeSegs(d.sel[0], moveNode(g.segs, g.n, r2(v.x), r2(v.y))); }
    else if (g.kind === 'draw') shape(g, q, e);
    else if (g.kind === 'pen') { if (g.moved || Math.hypot(q.x - g.q.x, q.y - g.q.y) * ui.current.zoom > 4) { g.q.out = [r2(q.x), r2(q.y)]; g.q.in = [r2(2 * g.q.x - q.x), r2(2 * g.q.y - q.y)]; setPen({ ...g.next }); } }
    else if (g.kind === 'band') { const b = { x: Math.min(g.p.x, q.x), y: Math.min(g.p.y, q.y), w: Math.abs(q.x - g.p.x), h: Math.abs(q.y - g.p.y) }; setBand(b); d.sel = [...new Set([...g.keep, ...d.layers().filter((x) => { if (x.hasAttribute('data-lock') || x.style.display === 'none') return false; const o = d.bounds([x]); return o.x >= b.x && o.y >= b.y && o.x + o.w <= b.x + b.w && o.y + o.h <= b.y + b.h; })])]; }
    else if (g.kind === 'crop') {
      const f = g.from; let b;
      if (g.h === 'new') b = { x: Math.min(g.p.x, q.x), y: Math.min(g.p.y, q.y), w: Math.abs(q.x - g.p.x), h: Math.abs(q.y - g.p.y) };
      else if (g.h === 'body') b = { ...f, x: f.x + q.x - g.p.x, y: f.y + q.y - g.p.y };
      else { let [x1, y1, x2, y2] = [f.x, f.y, f.x + f.w, f.y + f.h]; if (g.h.includes('w')) x1 = q.x; if (g.h.includes('e')) x2 = q.x; if (g.h.includes('n')) y1 = q.y; if (g.h.includes('s')) y2 = q.y; b = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }; }
      setCrop({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }); return;
    }
    draw();
  };
  const up = () => {
    const g = gesture.current, d = D();
    gesture.current = null; setBand(null);
    if (!g || g.kind === 'pan' || g.kind === 'crop' || g.kind === 'pen') return;
    if (g.kind === 'paint') { g.done = true; g.finish?.(); return; }
    if (g.kind === 'move' && !g.moved) { if (g.one && d.sel.length > 1) d.sel = [g.one]; draw(); return; }
    if (g.kind === 'draw') {
      if (!g.moved) { if (['rect', 'ellipse', 'polygon'].includes(g.tool)) shape(g, { x: g.p.x + d.box.w / 6, y: g.p.y + d.box.w / 6 }, {}); else { g.e.remove(); d.sel = []; draw(); return; } }
      if (g.tool === 'pencil') g.e.setAttribute('d', smooth(g.pts, 1.5 / ui.current.zoom));
      if (g.tool !== 'pencil') setTool('select');
    }
    if (g.kind === 'scale' || g.kind === 'move') d.sel.forEach((x) => d.bake(x));
    if (g.kind !== 'band') commit(); else draw();
  };
  const track = (e) => {
    const m = (x) => { if (x.pointerId === e.pointerId) move(x); }, u = (x) => { if (x.pointerId !== e.pointerId) return; removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); up(); };
    addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u);
  };
  const dbl = (e) => {
    const d = D();
    if (tool === 'pen') { setPen((p) => (p && p.pts.length > 2 ? { ...p, pts: p.pts.slice(0, -1) } : p)); endPen(); return; }
    if (tool === 'nodes' && d.sel[0] && segsOf(d.sel[0])) { const p = point(e), v = at(d.world(d.sel[0]).inverse(), p.x, p.y); writeSegs(d.sel[0], addNode(segsOf(d.sel[0]), v.x, v.y)); commit(); return; }
    if (tool !== 'select') return;
    const h = hit(e); if (!h) return;
    if (h.top.localName === 'g') { d.scope = h.top; const in2 = hit(e); d.sel = in2 ? [in2.top] : []; draw(); } else if (h.top.localName === 'text') startText(h.top); else if (segsOf(h.top)) { d.sel = [h.top]; setTool('nodes'); }
  };

  /* ---------- nodos: también de polígonos, líneas y rectángulos, que pasan a ser trazados ---------- */
  function segsOf(e) {
    const n = (k) => parseFloat(e.getAttribute(k)) || 0;
    if (e?.localName === 'path') return parsePath(e.getAttribute('d') || '');
    if (e?.localName === 'polygon' || e?.localName === 'polyline') { const p = (e.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number), s = []; for (let i = 0; i + 1 < p.length; i += 2) s.push({ c: i ? 'L' : 'M', p: [p[i], p[i + 1]] }); return e.localName === 'polygon' ? [...s, { c: 'Z', p: [] }] : s; }
    if (e?.localName === 'line') return [{ c: 'M', p: [n('x1'), n('y1')] }, { c: 'L', p: [n('x2'), n('y2')] }];
    return null;
  }
  /** Un rectángulo o una elipse, como trazado: así se editan sus nodos. */
  const toPath = () => {
    const d = D(), e = d.sel[0], n = (k) => parseFloat(e.getAttribute(k)) || 0; let p;
    if (e.localName === 'rect') { const x = n('x'), y = n('y'), w = n('width'), h = n('height'), r = Math.min(n('rx') || n('ry'), w / 2, h / 2), k = r * 0.5523; p = r ? `M${x + r} ${y}L${x + w - r} ${y}C${x + w - r + k} ${y} ${x + w} ${y + r - k} ${x + w} ${y + r}L${x + w} ${y + h - r}C${x + w} ${y + h - r + k} ${x + w - r + k} ${y + h} ${x + w - r} ${y + h}L${x + r} ${y + h}C${x + r - k} ${y + h} ${x} ${y + h - r + k} ${x} ${y + h - r}L${x} ${y + r}C${x} ${y + r - k} ${x + r - k} ${y} ${x + r} ${y}Z` : `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`; }
    else { const x = n('cx'), y = n('cy'), rx = n('rx') || n('r'), ry = n('ry') || n('r'), a = rx * 0.5523, b = ry * 0.5523; p = `M${x + rx} ${y}C${x + rx} ${y + b} ${x + a} ${y + ry} ${x} ${y + ry}C${x - a} ${y + ry} ${x - rx} ${y + b} ${x - rx} ${y}C${x - rx} ${y - b} ${x - a} ${y - ry} ${x} ${y - ry}C${x + a} ${y - ry} ${x + rx} ${y - b} ${x + rx} ${y}Z`; }
    const out = el('path', {}); for (const a of e.attributes) if (!/^(x|y|width|height|rx|ry|cx|cy|r)$/.test(a.name)) out.setAttribute(a.name, a.value);
    if (!out.hasAttribute('data-name')) out.setAttribute('data-name', labelOf(e));
    out.setAttribute('d', writePath(parsePath(p))); e.replaceWith(out); d.sel = [out]; commit();
  };
  function writeSegs(e, segs) {
    if (!segs) { e.remove(); D().sel = []; return; }
    let t = e;
    if (e.localName !== 'path') { t = el('path'); for (const a of [...e.attributes]) if (!/^(points|x1|y1|x2|y2)$/.test(a.name)) t.setAttribute(a.name, a.value); e.replaceWith(t); D().sel = [t]; }
    t.setAttribute('d', writePath(segs));
  }
  const nodes = () => { const e = D()?.sel[0], s = tool === 'nodes' && e && segsOf(e); return s ? nodesOf(s) : []; };

  /* ---------- texto ---------- */
  const linesOf = (t) => { const s = [...t.querySelectorAll('tspan')]; return s.length ? s.map((x) => x.textContent).join('\n') : t.textContent; };
  const writeLines = (t, v) => { const x = t.getAttribute('x') || 0, l = v.split('\n'); if (l.length === 1) t.textContent = v; else t.replaceChildren(...l.map((s, i) => { const n = el('tspan', { x, dy: i ? '1.2em' : undefined }); n.textContent = s || ' '; return n; })); };
  const startText = (e, fresh) => setText({ e, v: linesOf(e), fresh });
  const endText = () => { setText((t) => { if (t) { const d = D(); if (!t.v.trim()) { t.e.remove(); d.sel = []; } else writeLines(t.e, t.v); d.commit(); setTimeout(draw); } return null; }); setTool0('select'); };

  /* ---------- acciones ---------- */
  const history = (back) => { const d = D(); if (back && pen) { setPen((p) => (p.pts.length > 1 ? { ...p, pts: p.pts.slice(0, -1) } : null)); return; } if (back) d.go(d.undo, d.redo); else d.go(d.redo, d.undo); setNode(null); draw(); };
  const remove = () => { const d = D(); if (tool === 'nodes' && node) { writeSegs(d.sel[0], dropNode(segsOf(d.sel[0]), node.i)); setNode(null); } else { d.sel.forEach((e) => e.remove()); d.sel = []; } commit(); };
  const duplicate = () => { const d = D(), off = Math.max(8, d.box.w / 60); d.sel = d.sel.map((e) => { const c = e.cloneNode(true); e.after(c); d.transform(c, new DOMMatrix().translate(off, off)); d.bake(c); return c; }); commit(); };
  const paste = (list) => { const d = D(); if (!list.length) return; d.sel = list.map((t) => { const e = cleanSvg(`<svg xmlns="${NS}" xmlns:xlink="${XLINK}">${t}</svg>`).firstElementChild; d.scope.append(e); d.transform(e, new DOMMatrix().translate(12, 12)); return e; }); commit(); };
  const order = (how) => { const d = D(), l = d.layers(), s = l.filter((e) => d.sel.includes(e)); if (!s.length) return; const p = s[0].parentNode;
    if (how === 'front') s.forEach((e) => p.append(e)); else if (how === 'back') { const first = l.find((e) => !s.includes(e)); if (first) s.forEach((e) => first.before(e)); }
    else if (how === 'up') { for (const e of [...s].reverse()) { const n = l[l.indexOf(e) + 1]; if (n && !s.includes(n)) n.after(e); } } else for (const e of s) { const n = l[l.indexOf(e) - 1]; if (n && !s.includes(n)) n.before(e); }
    commit(); };
  const group = () => { const d = D(), s = d.layers().filter((e) => d.sel.includes(e)); if (s.length < 2) return; const g = el('g'); s.at(-1).after(g); g.append(...s); d.sel = [g]; commit(); };
  const ungroup = () => { const d = D(), out = []; for (const g of d.sel.filter((e) => e.localName === 'g')) { const m = d.local(g), kids = d.layers(g); for (const a of ['fill', 'stroke', 'stroke-width', 'opacity']) if (g.hasAttribute(a)) for (const k of kids) if (!k.hasAttribute(a)) k.setAttribute(a, g.getAttribute(a)); for (const k of kids) { d.setLocal(k, m.multiply(d.local(k))); g.before(k); d.bake(k); out.push(k); } g.remove(); } if (out.length) { d.sel = out; commit(); } };
  const flip = (h) => { const d = D(), b = d.bounds(d.sel), cx0 = b.x + b.w / 2, cy = b.y + b.h / 2; d.sel.forEach((e) => { d.transform(e, new DOMMatrix().translate(cx0, cy).scale(h ? -1 : 1, h ? 1 : -1).translate(-cx0, -cy)); d.bake(e); }); commit(); };
  const align = (how) => { const d = D(), all = d.bounds(d.sel), to = d.sel.length > 1 ? all : d.box; for (const e of d.sel) { const b = d.bounds([e]), dx = { left: to.x - b.x, center: to.x + to.w / 2 - b.x - b.w / 2, right: to.x + to.w - b.x - b.w }[how] || 0, dy = { top: to.y - b.y, middle: to.y + to.h / 2 - b.y - b.h / 2, bottom: to.y + to.h - b.y - b.h }[how] || 0; d.transform(e, new DOMMatrix().translate(dx, dy)); d.bake(e); } commit(); };
  const setBounds = (k, v) => { const d = D(), b = d.bounds(d.sel), X = k === 'x' ? new DOMMatrix().translate(v - b.x, 0) : k === 'y' ? new DOMMatrix().translate(0, v - b.y) : (() => { const sx = k === 'w' && b.w ? v / b.w : 1, sy = k === 'h' && b.h ? v / b.h : 1; return new DOMMatrix().translate(b.x, b.y).scale(sx, sy).translate(-b.x, -b.y); })(); d.sel.forEach((e) => { d.transform(e, X); d.bake(e); }); commit(); };
  const setAngle = (v) => { const d = D(), f = d.frame(), c = at(f.F, f.x + f.w / 2, f.y + f.h / 2); d.sel.forEach((e) => d.transform(e, new DOMMatrix().translate(c.x, c.y).rotate(v - angle()).translate(-c.x, -c.y))); commit(); };
  const angle = () => { const d = D(); if (d.sel.length !== 1) return 0; const m = d.world(d.sel[0]); return Math.round((Math.atan2(m.b, m.a) * 1800) / Math.PI) / 10; };
  const addImage = async (file) => { const d = D(), data = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(file); }); if (/svg/.test(file.type)) { const s = cleanSvg(await file.text()), g = el('g', { 'data-name': file.name.replace(/\.\w+$/, '') }); g.append(...s.childNodes); d.add(g); } else { const i = await loadImage(data), k = Math.min(1, d.box.w / i.naturalWidth, d.box.h / i.naturalHeight), w = i.naturalWidth * k, h = i.naturalHeight * k; d.add(el('image', { href: data, x: r2(d.box.x + (d.box.w - w) / 2), y: r2(d.box.y + (d.box.h - h) / 2), width: r2(w), height: r2(h), 'data-name': file.name.replace(/\.\w+$/, '') })); } setTool('select'); commit(); };
  const applyCrop = () => { const d = D(), k = d.out.w / d.box.w; if (crop.w < 1 || crop.h < 1) return; d.box = { ...crop }; d.out = { w: Math.round(crop.w * k), h: Math.round(crop.h * k) }; d.fit(); d.commit(); setTool('select'); requestAnimationFrame(fitZoom); };
  const resize = () => form({ title: 'Tamaño de la imagen', icon: 'max', submit: 'Cambiar', fields: (v) => [
    { name: 'how', label: 'Qué se cambia', type: 'choice', value: 'scale', options: [{ value: 'scale', label: 'La imagen entera', hint: 'Se agranda o se reduce todo', icon: 'max' }, { value: 'canvas', label: 'Solo el lienzo', hint: 'Lo que hay se queda como está, centrado', icon: 'crop' }] },
    { name: 'w', label: 'Ancho (px)', type: 'number', value: String(Math.round(D().out.w)), required: true, hint: v.how === 'canvas' ? '' : 'El alto se ajusta solo para no deformarla' }, v.how === 'canvas' && { name: 'h', label: 'Alto (px)', type: 'number', value: String(Math.round(D().out.h)), required: true }],
  onSubmit: (v) => { const d = D(), w = Math.round(Number(v.w)), h = Math.round(Number(v.h)); if (!(w > 0 && w <= 16000) || (v.how === 'canvas' && !(h > 0 && h <= 16000))) throw new Error('Pon un tamaño entre 1 y 16000');
    if (v.how === 'scale') d.out = { w, h: Math.max(1, Math.round((d.out.h * w) / d.out.w)) }; else { const k = d.box.w / d.out.w, nw = w * k, nh = h * k; d.box = { x: d.box.x - (nw - d.box.w) / 2, y: d.box.y - (nh - d.box.h) / 2, w: nw, h: nh }; d.out = { w, h }; d.fit(); } commit(); requestAnimationFrame(fitZoom); } });
  const applyAdjust = async () => { const d = D(), e = d.sel[0], css = e?.style.filter; if (!css || e?.localName !== 'image') return; const { c } = await pixels(e), out = canvasFor(c.width, c.height), x = out.getContext('2d'); x.filter = css; x.drawImage(c, 0, 0); e.style.filter = ''; if (!e.getAttribute('style')) e.removeAttribute('style'); putPixels(e, out); commit(); };
  const rasterize = async () => { const d = D(), sel = d.sel[0], b = d.bounds([sel]), k = d.out.w / d.box.w, one = d.svg.cloneNode(false); const defs = [...d.svg.querySelectorAll('defs, style, linearGradient, radialGradient, clipPath, mask, filter, pattern')].map((n) => n.cloneNode(true)); const g = el('g'); d.setLocal(g, d.world(sel.parentNode)); g.append(sel.cloneNode(true)); one.append(...defs, g); const pad = 2 + st.width, tmp = Object.create(d, { svg: { value: one }, out: { value: { w: (b.w + pad * 2) * k, h: (b.h + pad * 2) * k } } }); one.setAttribute('viewBox', [b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2].join(' ')); const blob = await tmp.raster('image/png'), data = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(blob); }); const i = el('image', { href: data, x: r2(b.x - pad), y: r2(b.y - pad), width: r2(b.w + pad * 2), height: r2(b.h + pad * 2), 'data-name': labelOf(sel) }); sel.replaceWith(i); d.transform(i, d.world(i.parentNode).inverse().multiply(new DOMMatrix())); d.sel = [i]; commit(); };

  /* ---------- guardar ---------- */
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
  const typeOf = (name) => ({ svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', png: 'image/png' })[name.split('.').pop().toLowerCase()];
  const blobAs = (type, o) => (type === 'image/svg+xml' ? new Blob([D().text()], { type }) : D().raster(type, o));
  const done = (r) => { if (r) { D().dirty = false; setItem(r); toast(`Guardada en ${r.path}`); } return r; };
  const saveNow = async () => {
    if (busy) return;
    const type = item && typeOf(item.name);
    if (!type || item.locked) { await saveAs(); return; }
    setBusy(true);
    try { done(await save(await blobAs(type), { path: item.path })); } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const saveAs = (download) => form({ title: download ? 'Exportar' : 'Guardar la imagen', icon: download ? 'download' : 'image', submit: download ? 'Descargar' : 'Siguiente', fields: (v) => [
    { name: 'name', label: 'Nombre', value: (item?.name || blank?.name || 'imagen').replace(/\.\w+$/, '') + (item && !download ? '-copia' : ''), required: true },
    { name: 'type', label: 'Formato', type: 'select', value: vector ? 'image/svg+xml' : 'image/png', options: [{ value: 'image/svg+xml', label: 'SVG · conserva las capas y se vuelve a editar' }, { value: 'image/png', label: 'PNG · sin pérdida, con transparencia' }, { value: 'image/webp', label: 'WebP · pesa menos' }, { value: 'image/jpeg', label: 'JPG · para fotos, sin transparencia' }] },
    v.type !== 'image/svg+xml' && { name: 'scale', label: 'Tamaño', type: 'select', value: '1', options: [0.5, 1, 2, 3, 4].map((k) => ({ value: String(k), label: `${k}× · ${Math.round(D().out.w * k)} × ${Math.round(D().out.h * k)} px` })) },
    ['image/webp', 'image/jpeg'].includes(v.type) && { name: 'quality', label: 'Calidad', type: 'select', value: '0.9', options: [{ value: '1', label: 'Máxima' }, { value: '0.9', label: 'Alta' }, { value: '0.8', label: 'Media' }, { value: '0.6', label: 'Baja' }] }],
  onSubmit: async (v) => { const blob = await blobAs(v.type, { scale: Number(v.scale || 1), quality: Number(v.quality || 0.92) }), name = `${v.name}.${EXT[v.type]}`; if (download) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); return true; } return { blob, name }; } }).then(async (r) => { if (r?.blob) { try { done(await save(r.blob, { name: r.name })); } catch (e) { toast(e.message, 'error'); } } });
  const leave = async () => { if (!D()?.dirty || await confirm({ title: '¿Salir sin guardar?', text: 'Hay cambios en la imagen que no se han guardado.', yes: 'Salir sin guardar', danger: true })) close(item); };

  /* ---------- teclado, rueda, pegar ---------- */
  const keys = useRef();
  keys.current = (e) => {
    const d = D(), top = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (!d || !top?.classList.contains('ie') || isTyping(e.target)) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (k === ' ') { stop(); ui.current.space = true; stage.current.classList.add('panning'); return; }
    if (mod) {
      const run = { z: () => history(!e.shiftKey), y: () => history(false), s: () => (e.shiftKey ? saveAs() : saveNow()), d: duplicate, g: () => (e.shiftKey ? ungroup() : group()), a: () => { d.sel = d.layers().filter((x) => !x.hasAttribute('data-lock')); draw(); }, c: () => { clip.current = d.sel.map((x) => new XMLSerializer().serializeToString(x)); }, x: () => { clip.current = d.sel.map((x) => new XMLSerializer().serializeToString(x)); remove(); }, 0: fitZoom, 1: () => setZoom(d.out.w / d.box.w), '+': () => setZoom(ui.current.zoom * 1.25), '-': () => setZoom(ui.current.zoom / 1.25) }[k];
      if (run) { stop(); void run(); } return;
    }
    if (k === 'escape') { stop(); if (pen) endPen(); else if (crop) setTool('select'); else if (d.sel.length) { d.sel = []; draw(); } else if (d.scope !== d.svg) { d.sel = [d.scope]; d.scope = d.scope.parentNode; draw(); } else if (tool !== 'select') setTool('select'); else void leave(); return; }
    if (k === 'enter') { if (pen) { stop(); endPen(); } else if (crop) { stop(); applyCrop(); } return; }
    if (k === 'delete' || k === 'backspace') { stop(); if (d.sel.length) remove(); return; }
    if (k.startsWith('arrow') && d.sel.length) { stop(); const s = e.shiftKey ? 10 : 1; d.sel.forEach((x) => { d.transform(x, new DOMMatrix().translate(k === 'arrowleft' ? -s : k === 'arrowright' ? s : 0, k === 'arrowup' ? -s : k === 'arrowdown' ? s : 0)); d.bake(x); }); commit(); return; }
    if (k === '[' || k === ']') { stop(); if (['brush', 'eraser'].includes(tool)) setSt((s) => ({ ...s, size: Math.max(1, Math.round(s.size * (k === ']' ? 1.25 : 0.8))) })); else order(k === ']' ? 'up' : 'down'); return; }
    const t = TOOLS.find((x) => x[2] === e.key.toUpperCase()); if (t && !e.altKey) { stop(); setTool(t[0]); }
  };
  useEffect(() => {
    const kd = (e) => keys.current(e), ku = (e) => { if (e.key === ' ') { ui.current.space = false; stage.current?.classList.remove('panning'); } };
    const pasteEv = (e) => { const top = [...document.querySelectorAll('dialog[open]')].at(-1); if (!top?.classList.contains('ie') || isTyping(e.target)) return; e.stopImmediatePropagation(); const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); e.preventDefault(); if (f) void addImage(f).catch((x) => toast(x.message, 'error')); else paste(clip.current); };
    const wheel = (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const s = stage.current, r = s.getBoundingClientRect(), z0 = ui.current.zoom, x = e.clientX - r.left + s.scrollLeft, y = e.clientY - r.top + s.scrollTop; setZoom(z0 * Math.exp(-e.deltaY * 0.0015)); const k = ui.current.zoom / z0; requestAnimationFrame(() => { s.scrollLeft = x * k - (e.clientX - r.left); s.scrollTop = y * k - (e.clientY - r.top); }); };
    addEventListener('keydown', kd, true); addEventListener('keyup', ku, true); addEventListener('paste', pasteEv, true); stage.current.addEventListener('wheel', wheel, { passive: false });
    return () => { removeEventListener('keydown', kd, true); removeEventListener('keyup', ku, true); removeEventListener('paste', pasteEv, true); };
  }, []);

  /* ---------- pintar la interfaz ---------- */
  const d = D(), b = d?.box || { x: 0, y: 0, w: 1, h: 1 }, sel = d?.sel || [], one = sel.length === 1 ? sel[0] : null;
  const S = (x, y) => [(x - b.x) * zoom, (y - b.y) * zoom];
  const quad = (f) => [[f.x, f.y], [f.x + f.w, f.y], [f.x + f.w, f.y + f.h], [f.x, f.y + f.h]].map(([x, y]) => { const p = at(f.F, x, y); return S(p.x, p.y); });
  const frame = ready && sel.length && !text ? d.frame() : null, q = frame && quad(frame), midp = (a, c) => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const handles = q && tool === 'select' ? [['nw', q[0]], ['ne', q[1]], ['se', q[2]], ['sw', q[3]], ['n', midp(q[0], q[1])], ['e', midp(q[1], q[2])], ['s', midp(q[2], q[3])], ['w', midp(q[3], q[0])]] : [];
  const rot = q && tool === 'select' && (() => { const t = midp(q[0], q[1]), c = midp(q[0], q[2]), l = Math.hypot(t[0] - c[0], t[1] - c[1]) || 1; return [t, [t[0] + ((t[0] - c[0]) / l) * 26, t[1] + ((t[1] - c[1]) / l) * 26]]; })();
  const nds = ready ? nodes() : [], nm = nds.length && d.world(sel[0]), np = (x, y) => { const p = at(nm, x, y); return S(p.x, p.y); };
  const cur = (k, def) => (one || sel.length ? (d.style(sel[0], k) || def) : st[k]);
  const setLook = (k, v, live) => { const key = { fill: 'fill', stroke: 'stroke', 'stroke-width': 'width' }[k]; if (key) setSt((s) => ({ ...s, [key]: v })); if (sel.length) { d.setStyle(k, v); if (k === 'stroke' && v !== 'none' && !parseFloat(d.style(sel[0], 'strokeWidth'))) d.setStyle('stroke-width', st.width); if (!live) d.commit(); draw(); } };
  const bounds = ready && sel.length ? d.bounds(sel) : null, isText = one?.localName === 'text', isImg = one?.localName === 'image', paint = ['brush', 'eraser'].includes(tool);
  const setText1 = (k, v) => { one.setAttribute(k, v); one.style.removeProperty(k); commit(); };

  return html`<${Dialog} bare width=${4000} class="drawio ie" title=${`Editor de imágenes: ${item?.name || blank?.name}`} onClose=${leave}>
    <div class="ie-top">
      <button type="button" class="icon-btn" title="Cerrar el editor" aria-label="Cerrar el editor" onClick=${leave}><${Icon} name="x" size=${17} /></button>
      <div class="ie-title"><b>${item?.name || `${blank?.name || 'Imagen'} (nueva)`}</b><small>${ready ? `${Math.round(d.out.w)} × ${Math.round(d.out.h)} px${d.dirty ? ' · sin guardar' : ''}` : ''}</small></div>
      <button type="button" class="icon-btn" title="Deshacer (Ctrl+Z)" aria-label="Deshacer" disabled=${!d?.undo.length && !pen} onClick=${() => history(true)}><${Icon} name="undo" size=${17} /></button>
      <button type="button" class="icon-btn ie-redo" title="Rehacer (Ctrl+Y)" aria-label="Rehacer" disabled=${!d?.redo.length} onClick=${() => history(false)}><${Icon} name="undo" size=${17} /></button>
      <span class="grow" />
      <div class="ie-zoom"><button type="button" class="icon-btn sm" title="Alejar" aria-label="Alejar" onClick=${() => setZoom(zoom / 1.25)}><${Icon} name="minus" size=${15} /></button><button type="button" class="ie-pct" title="Ajustar a la ventana (Ctrl+0)" onClick=${fitZoom}>${Math.round((zoom * b.w * 100) / (d?.out.w || 1))} %</button><button type="button" class="icon-btn sm" title="Acercar" aria-label="Acercar" onClick=${() => setZoom(zoom * 1.25)}><${Icon} name="plus" size=${15} /></button></div>
      <${Btn} icon="image" title="Añadir una imagen como capa" onClick=${() => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => i.files[0] && void addImage(i.files[0]).catch((e) => toast(e.message, 'error')); i.click(); }}>Añadir<//>
      <${Menu} label="Más" icon="more" items=${() => [{ label: 'Tamaño de la imagen…', icon: 'max', run: resize }, '-', { label: 'Guardar como…', icon: 'copy', kbd: 'Ctrl ⇧ S', run: () => saveAs() }, { label: 'Exportar y descargar…', icon: 'download', run: () => saveAs(true) }]} />
      <${Btn} kind="primary" icon="check" busy=${busy} disabled=${!ready} onClick=${saveNow}>Guardar<//>
    </div>
    <div class="ie-main">
      <div class="ie-tools" role="toolbar" aria-label="Herramientas" aria-orientation="vertical">${TOOLS.map((t, i) => (t === '-' ? html`<hr key=${i} />` : html`<button key=${t[0]} type="button" class=${cx(tool === t[0] && 'on')} aria-pressed=${tool === t[0]} title=${`${t[1]} (${t[2]})`} aria-label=${t[1]} onClick=${() => setTool(t[0])}><${Icon} name=${t[3]} size=${18} /></button>`))}</div>
      <div ref=${stage} class=${`ie-stage t-${tool}`} onPointerDown=${down} onDblClick=${dbl} onDragOver=${(e) => e.preventDefault()} onDrop=${(e) => { e.preventDefault(); e.stopPropagation(); const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (f) void addImage(f).catch((x) => toast(x.message, 'error')); }}>
        <div class="ie-paper" style=${`width:${b.w * zoom}px;height:${b.h * zoom}px`}>
          <div ref=${host} class="ie-host" />
          ${ready && html`<svg ref=${over} class="ie-over" width=${b.w * zoom} height=${b.h * zoom}>
            ${q && html`<polygon class="ie-frame" points=${q.map((p) => p.join(',')).join(' ')} />`}
            ${sel.length > 1 && sel.map((e, i) => html`<polygon key=${i} class="ie-frame soft" points=${quad(d.frame([e])).map((p) => p.join(',')).join(' ')} />`)}
            ${rot && html`<line class="ie-frame" x1=${rot[0][0]} y1=${rot[0][1]} x2=${rot[1][0]} y2=${rot[1][1]} /><circle class="ie-h rot" data-h="rot" cx=${rot[1][0]} cy=${rot[1][1]} r="6" />`}
            ${handles.map(([id, p]) => html`<rect key=${id} class=${`ie-h h-${id}`} data-h=${id} x=${p[0] - 5} y=${p[1] - 5} width="10" height="10" rx="2" />`)}
            ${nds.map((n, i) => { const p = np(n.x, n.y), f = n.from && np(...n.from); return html`<g key=${i}>${n.kind === 'ctrl' && f && html`<line class="ie-frame soft" x1=${f[0]} y1=${f[1]} x2=${p[0]} y2=${p[1]} />`}</g>`; })}
            ${nds.map((n, i) => { const p = np(n.x, n.y), on = node && node.i === n.i && node.k === n.k; return n.kind === 'node' ? html`<rect key=${i} class=${cx('ie-h node', on && 'on')} data-h="node" data-i=${i} x=${p[0] - 5} y=${p[1] - 5} width="10" height="10" />` : html`<circle key=${i} class="ie-h ctrl" data-h="node" data-i=${i} cx=${p[0]} cy=${p[1]} r="5" />`; })}
            ${pen && html`<path class="ie-pen" d=${penPath(pen)} transform=${`scale(${zoom}) translate(${-b.x} ${-b.y})`} />${pen.pts.map((p, i) => { const s = S(p.x, p.y); return html`<rect key=${i} class=${cx('ie-h node', !i && 'on')} style="pointer-events:none" x=${s[0] - 4} y=${s[1] - 4} width="8" height="8" />`; })}`}
            ${band && html`<rect class="ie-band" x=${S(band.x, 0)[0]} y=${S(0, band.y)[1]} width=${band.w * zoom} height=${band.h * zoom} />`}
            ${crop && (() => { const [x, y] = S(crop.x, crop.y), w = crop.w * zoom, h = crop.h * zoom; return html`<path class="ie-shade" fill-rule="evenodd" d=${`M-9999 -9999H29999V29999H-9999ZM${x} ${y}h${w}v${h}h${-w}Z`} /><rect class="ie-crop" data-h="body" x=${x} y=${y} width=${w} height=${h} />${[['nw', x, y], ['ne', x + w, y], ['se', x + w, y + h], ['sw', x, y + h], ['n', x + w / 2, y], ['e', x + w, y + h / 2], ['s', x + w / 2, y + h], ['w', x, y + h / 2]].map(([id, X, Y]) => html`<rect key=${id} class=${`ie-h h-${id}`} data-h=${id} x=${X - 6} y=${Y - 6} width="12" height="12" rx="2" />`)}`; })()}
          </svg>`}
          ${text && (() => { const f = d.world(text.e), fs = parseFloat(getComputedStyle(text.e).fontSize) * zoom * Math.hypot(f.a, f.b), p = at(f, parseFloat(text.e.getAttribute('x')) || 0, parseFloat(text.e.getAttribute('y')) || 0), [x, y] = S(p.x, p.y); return html`<textarea class="ie-textbox" ref=${(n) => n && !n.dataset.on && (n.dataset.on = 1, n.focus(), text.fresh || n.select())} style=${`left:${x}px;top:${y - fs * 0.95}px;font:${getComputedStyle(text.e).fontWeight} ${fs}px/1.2 ${text.e.getAttribute('font-family') || 'sans-serif'};min-width:${fs * 4}px`} rows=${text.v.split('\n').length} cols=${Math.max(4, ...text.v.split('\n').map((l) => l.length + 1))} value=${text.v} placeholder="Escribe…" onInput=${(e) => { setText({ ...text, v: e.target.value }); writeLines(text.e, e.target.value); }} onKeyDown=${(e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); endText(); } }} />`; })()}
        </div>
        ${error ? html`<div class="drawio-status failed"><${Icon} name="alert" size=${18} /><span>${error}</span><${Btn} size="sm" onClick=${() => close()}>Cerrar<//></div>` : !ready && html`<div class="drawio-status"><${Spinner} label="Abriendo la imagen…" /></div>`}
      </div>
      <aside class="ie-side">
        <${Seg} label="Panel" value=${side} options=${[{ id: 'props', name: 'Propiedades' }, { id: 'layers', name: 'Capas' }]} onChange=${setSide} />
        ${ready && side === 'layers' && html`<div class="ie-layers">
          ${d.scope !== d.svg && html`<button type="button" class="ie-up" onClick=${() => { d.sel = [d.scope]; d.scope = d.scope.parentNode; draw(); }}><${Icon} name="left" size=${14} />Salir de «${labelOf(d.scope)}»</button>`}
          ${d.layers().length === 0 && html`<p class="muted small">Sin capas. Dibuja algo o añade una imagen.</p>`}
          <ul>${[...d.layers()].reverse().map((e, i) => { const off = e.style.display === 'none' || e.getAttribute('display') === 'none', lock = e.hasAttribute('data-lock'); return html`<li key=${i} class=${cx(sel.includes(e) && 'on', off && 'off')}>
            <button type="button" class="ie-layer" onClick=${(ev) => { d.sel = ev.shiftKey || ev.ctrlKey ? (sel.includes(e) ? sel.filter((x) => x !== e) : [...sel, e]) : [e]; setTool('select'); draw(); }} onDblClick=${() => (e.localName === 'g' ? (d.scope = e, d.sel = [], draw()) : form({ title: 'Nombre de la capa', submit: 'Cambiar', width: 400, fields: [{ name: 'n', label: 'Nombre', value: labelOf(e), required: true }], onSubmit: (v) => { e.setAttribute('data-name', v.n); commit(); } }))}><${Icon} name=${{ image: 'image', text: 'type', g: 'layers', line: 'minus', ellipse: 'circle', circle: 'circle', rect: 'square' }[e.localName] || 'penTool'} size=${15} /><span>${labelOf(e)}</span></button>
            <button type="button" class="icon-btn sm" title=${lock ? 'Desbloquear' : 'Bloquear'} aria-label=${lock ? 'Desbloquear' : 'Bloquear'} aria-pressed=${lock} onClick=${() => { if (lock) e.removeAttribute('data-lock'); else { e.setAttribute('data-lock', ''); d.sel = sel.filter((x) => x !== e); } commit(); }}><${Icon} name=${lock ? 'lock' : 'unlock'} size=${13} /></button>
            <button type="button" class="icon-btn sm" title=${off ? 'Enseñar' : 'Ocultar'} aria-label=${off ? 'Enseñar' : 'Ocultar'} onClick=${() => { e.removeAttribute('display'); e.style.display = off ? '' : 'none'; if (!e.getAttribute('style')) e.removeAttribute('style'); commit(); }}><${Icon} name=${off ? 'eyeOff' : 'eye'} size=${14} /></button></li>`; })}</ul></div>`}
        ${sel.length > 0 && html`<div class="ie-acts">
          ${[['Al frente', 'front', () => order('front')], ['Subir', 'up', () => order('up')], ['Bajar', 'down', () => order('down')], ['Al fondo', 'back', () => order('back')], ['Duplicar (Ctrl+D)', 'copy', duplicate], ['Voltear en horizontal', 'flipH', () => flip(true)], ['Voltear en vertical', 'flipV', () => flip(false)], ['Borrar (Supr)', 'trash', remove]].map(([t, i, f]) => html`<button key=${t} type="button" class="icon-btn sm" title=${t} aria-label=${t} onClick=${f}><${Icon} name=${i} size=${15} /></button>`)}</div>`}
        ${ready && side === 'props' && html`<div class="ie-props">
          ${tool === 'crop' && crop && html`<section><h4>Recortar</h4><div class="ie-grid"><${Num} label="Ancho" value=${crop.w} min=${1} onChange=${(w) => setCrop({ ...crop, w })} /><${Num} label="Alto" value=${crop.h} min=${1} onChange=${(h) => setCrop({ ...crop, h })} /></div>
            <div class="ie-chips">${[['Libre', 0], ['1:1', 1], ['16:9', 16 / 9], ['4:3', 4 / 3], ['9:16', 9 / 16]].map(([n, k]) => html`<button key=${n} type="button" class="pf-chip ghost" onClick=${() => { if (!k) return setCrop({ ...b }); const w = Math.min(b.w, b.h * k), h = w / k; return setCrop({ x: Math.round(b.x + (b.w - w) / 2), y: Math.round(b.y + (b.h - h) / 2), w: Math.round(w), h: Math.round(h) }); }}>${n}</button>`)}</div>
            <div class="actions"><${Btn} size="sm" kind="primary" icon="check" onClick=${applyCrop}>Recortar<//><${Btn} size="sm" kind="ghost" onClick=${() => setTool('select')}>Cancelar<//></div></section>`}
          ${paint && html`<section><h4>${tool === 'brush' ? 'Pincel' : 'Goma'}</h4><${Slide} label="Tamaño" value=${st.size} min=${1} max=${300} unit=" px" onChange=${(size) => setSt({ ...st, size })} /><${Slide} label="Suavidad" value=${st.soft} unit=" %" onChange=${(soft) => setSt({ ...st, soft })} /><${Slide} label="Opacidad" value=${st.alpha} min=${1} unit=" %" onChange=${(alpha) => setSt({ ...st, alpha })} />
            <p class="muted small">Pinta en la capa de píxeles elegida; si no hay ninguna, crea una encima.</p></section>`}
          ${tool === 'polygon' && html`<section><h4>Polígono</h4><${Slide} label="Lados o puntas" value=${st.sides} min=${3} max=${16} onChange=${(sides) => setSt({ ...st, sides })} /><label class="ie-check"><input type="checkbox" checked=${st.star} onChange=${(e) => setSt({ ...st, star: e.target.checked })} />Estrella</label></section>`}
          ${tool === 'pen' && html`<p class="muted small">Clic: esquina. Clic y arrastrar: curva. Clic en el primer punto cierra la forma; Intro la deja abierta.</p>`}
          ${tool === 'nodes' && html`<section><h4>Nodos</h4>${nds.length ? html`<p class="muted small">Arrastra los puntos. Doble clic en el trazado añade uno; Supr quita el elegido.</p>${node?.kind === 'node' && node.i > 0 && html`<${Btn} size="sm" onClick=${() => { writeSegs(sel[0], toggleNode(segsOf(sel[0]), node.i)); commit(); }}>Esquina o curva<//>`}` : ['rect', 'ellipse', 'circle'].includes(one?.localName) ? html`<p class="muted small">Para mover sus puntos, conviértelo antes en trazado.</p><${Btn} size="sm" icon="nodes" onClick=${toPath}>Convertir en trazado<//>` : html`<p class="muted small">Elige un trazado, un polígono o una línea.</p>`}</section>`}
          ${bounds && html`<section><div class="ie-grid"><${Num} label="X" value=${r2(bounds.x)} onChange=${(v) => setBounds('x', v)} /><${Num} label="Y" value=${r2(bounds.y)} onChange=${(v) => setBounds('y', v)} /><${Num} label="Ancho" value=${r2(bounds.w)} min=${0.1} onChange=${(v) => setBounds('w', v)} /><${Num} label="Alto" value=${r2(bounds.h)} min=${0.1} onChange=${(v) => setBounds('h', v)} />${one && html`<${Num} label="Giro" value=${angle()} unit="°" onChange=${setAngle} />`}${one?.localName === 'rect' && html`<${Num} label="Esquinas" value=${r2(parseFloat(one.getAttribute('rx')) || 0)} min=${0} onChange=${(v) => { one.setAttribute('rx', v); one.removeAttribute('ry'); commit(); }} />`}</div>
            <div class="ie-acts in">${[['A la izquierda', 'alignL', 'left'], ['Centrar en horizontal', 'alignC', 'center'], ['A la derecha', 'alignR', 'right'], ['Arriba', 'alignT', 'top'], ['Centrar en vertical', 'alignM', 'middle'], ['Abajo', 'alignB', 'bottom']].map(([t, i, k]) => html`<button key=${k} type="button" class="icon-btn sm" title=${t} aria-label=${t} onClick=${() => align(k)}><${Icon} name=${i} size=${15} /></button>`)}
              <span class="grow" />${sel.length > 1 && html`<${Btn} size="sm" icon="layers" onClick=${group}>Agrupar<//>`}${one?.localName === 'g' && html`<${Btn} size="sm" onClick=${ungroup}>Desagrupar<//>`}</div></section>`}
          ${isText && html`<section><h4>Texto</h4><textarea rows="2" value=${linesOf(one)} aria-label="Texto" onInput=${(e) => { writeLines(one, e.target.value); draw(); }} onChange=${commit} />
            <select value=${one.getAttribute('font-family') || ''} aria-label="Letra" onChange=${(e) => { setSt({ ...st, font: e.target.value }); setText1('font-family', e.target.value); }}>${[...new Set([one.getAttribute('font-family') || '', ...FONTS])].map((f) => html`<option key=${f} value=${f}>${f.split(',')[0] || 'La del documento'}</option>`)}</select>
            <div class="ie-grid"><${Num} label="Tamaño" value=${r2(parseFloat(d.style(one, 'fontSize')))} min=${1} onChange=${(v) => { setSt({ ...st, px: v }); setText1('font-size', v); }} /><label class="ie-num"><span>Grosor</span><select value=${d.style(one, 'fontWeight')} onChange=${(e) => setText1('font-weight', e.target.value)}>${[['300', 'Fina'], ['400', 'Normal'], ['600', 'Media'], ['700', 'Negrita'], ['900', 'Muy gruesa']].map(([v, n]) => html`<option key=${v} value=${v}>${n}</option>`)}</select></label></div>
            <${Seg} label="Alineación" value=${d.style(one, 'textAnchor') || 'start'} options=${[{ id: 'start', name: 'Izquierda' }, { id: 'middle', name: 'Centro' }, { id: 'end', name: 'Derecha' }]} onChange=${(v) => setText1('text-anchor', v)} /></section>`}
          ${tool !== 'eraser' && tool !== 'crop' && !isImg && html`<section><h4>${sel.length ? 'Aspecto' : 'Colores para lo nuevo'}</h4>
            <${Color} label=${tool === 'brush' ? 'Color' : 'Relleno'} none=${tool !== 'brush'} value=${sel.length && !paint ? d.style(sel[0], 'fill') : st.fill} onChange=${(v) => (paint ? setSt({ ...st, fill: v }) : setLook('fill', v, true))} onDone=${() => sel.length && commit()} />
            ${!paint && tool !== 'bucket' && html`<${Color} label="Borde" value=${sel.length ? d.style(sel[0], 'stroke') : st.stroke} onChange=${(v) => setLook('stroke', v, true)} onDone=${() => sel.length && commit()} />
            <div class="ie-grid"><${Num} label="Grosor" value=${sel.length ? r2(parseFloat(d.style(sel[0], 'strokeWidth')) || 0) : st.width} min=${0} step=${0.5} onChange=${(v) => setLook('stroke-width', v)} />${sel.length > 0 && html`<label class="ie-num"><span>Línea</span><select value=${/\d/.test(d.style(sel[0], 'strokeDasharray')) ? 'dash' : 'solid'} onChange=${(e) => { const w = parseFloat(d.style(sel[0], 'strokeWidth')) || 2; d.setStyle('stroke-dasharray', e.target.value === 'dash' ? `${w * 3} ${w * 2}` : 'none'); commit(); }}><option value="solid">Continua</option><option value="dash">A rayas</option></select></label>`}</div>`}</section>`}
          ${sel.length > 0 && !paint && html`<section><${Slide} label="Opacidad" value=${Math.round((parseFloat(one ? getComputedStyle(one).opacity : 1) || 0) * 100)} unit=" %" onChange=${(v) => { d.setStyle('opacity', v / 100); draw(); }} onDone=${commit} /></section>`}
          ${isImg && !paint && html`<section><h4>Ajustes de la imagen</h4>${FILTERS.map(([k, n, def, min, max, u]) => html`<${Slide} key=${k} label=${n} value=${filterOf(one)[k] ?? def} min=${min} max=${max} unit=${u === 'deg' ? '°' : u} onChange=${(v) => { one.style.filter = filterCss({ ...filterOf(one), [k]: v }); draw(); }} onDone=${commit} />`)}
            ${one.style.filter && html`<div class="actions"><${Btn} size="sm" icon="check" title="Los ajustes pasan a los píxeles" onClick=${applyAdjust}>Fijar<//><${Btn} size="sm" kind="ghost" onClick=${() => { one.style.filter = ''; if (!one.getAttribute('style')) one.removeAttribute('style'); commit(); }}>Quitar los ajustes<//></div>`}</section>`}
          ${one && !isImg && !paint && html`<button type="button" class="link-btn small" title="Para pintar encima o ajustarla como una foto" onClick=${() => void rasterize().catch((e) => toast(e.message, 'error'))}>Convertir en píxeles</button>`}
          ${!sel.length && tool === 'select' && html`<section><h4>Documento</h4><p class="muted small">${Math.round(d.out.w)} × ${Math.round(d.out.h)} px. ${vector ? 'Se guarda como SVG, con sus capas.' : `Se guarda como ${(item?.name.split('.').pop() || 'png').toUpperCase()}, en una sola capa. Para conservar las capas, «Guardar como…» SVG.`}</p><${Btn} size="sm" icon="max" onClick=${resize}>Cambiar el tamaño<//></section>`}
        </div>`}
      </aside>
    </div>
  <//>`;
}
