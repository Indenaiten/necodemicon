// Editor de capturas: rectángulos, flechas, lápiz, texto, difuminado y recorte sobre una imagen, como Flameshot pero
// en el navegador. Las marcas son objetos que se vuelven a pintar (así se deshacen); al guardar se recorta y se
// exporta en PNG. Atajos: R, A, P, T, B (difuminar), C (recortar), Ctrl+Z / Ctrl+Y, Ctrl+C copia y Ctrl+S guarda.
import { html, useEffect, useRef, useState } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Dialog, toast } from './ui.js';

const TOOLS = [['rect', 'Rectángulo', 'R', 'square'], ['arrow', 'Flecha', 'A', 'arrowUpRight'], ['pen', 'Lápiz', 'P', 'edit'], ['text', 'Texto', 'T', 'type'], ['blur', 'Difuminar', 'B', 'eyeOff'], ['crop', 'Recortar', 'C', 'crop']];
const COLORS = ['#ff3b5c', '#ff9f1c', '#ffd60a', '#2ec27e', '#3a86ff', '#9b5de5', '#ffffff', '#111111'];
const SIZES = [['S', 3], ['M', 6], ['L', 11]];

/** Lee una imagen (URL del mismo origen o data URL) y la devuelve cargada. */
export const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('No se ha podido abrir la imagen'));
  img.src = src;
});

function draw(ctx, img, shapes, live, crop, showCrop) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.drawImage(img, 0, 0);
  for (const s of live ? [...shapes, live] : shapes) paint(ctx, img, s);
  const c = live?.type === 'crop' ? live : crop;
  if (showCrop && c && c.w && c.h) {
    const r = norm(c);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.rect(r.x, r.y, r.w, r.h); ctx.fill('evenodd');
    ctx.setLineDash([10, 6]); ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, ctx.canvas.width / 600); ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  }
}
const norm = (s) => ({ x: Math.min(s.x, s.x + s.w), y: Math.min(s.y, s.y + s.h), w: Math.abs(s.w), h: Math.abs(s.h) });

function paint(ctx, img, s) {
  ctx.save();
  ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineWidth = s.size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (s.type === 'rect') { const r = norm(s); ctx.strokeRect(r.x, r.y, r.w, r.h); }
  else if (s.type === 'arrow') {
    const ang = Math.atan2(s.h, s.w), head = Math.max(14, s.size * 3.6), x2 = s.x + s.w, y2 = s.y + s.h;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(x2 - Math.cos(ang) * head * 0.6, y2 - Math.sin(ang) * head * 0.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(ang - 0.42), y2 - head * Math.sin(ang - 0.42));
    ctx.lineTo(x2 - head * Math.cos(ang + 0.42), y2 - head * Math.sin(ang + 0.42));
    ctx.closePath(); ctx.fill();
  } else if (s.type === 'pen') {
    ctx.beginPath(); s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  } else if (s.type === 'text') {
    const px = s.size * 5 + 8;
    ctx.font = `700 ${px}px Inter, system-ui, sans-serif`; ctx.textBaseline = 'top';
    const w = ctx.measureText(s.text).width, pad = px * 0.3;
    ctx.fillStyle = s.color === '#111111' ? 'rgba(255,255,255,.88)' : 'rgba(0,0,0,.62)';
    ctx.beginPath(); ctx.roundRect(s.x - pad, s.y - pad * 0.7, w + pad * 2, px + pad * 1.4, pad); ctx.fill();
    ctx.fillStyle = s.color; ctx.fillText(s.text, s.x, s.y);
  } else if (s.type === 'blur') {
    // Pixelado: la zona se reduce y se vuelve a ampliar sin suavizar (no se puede deshacer mirando la imagen).
    const r = norm(s);
    if (r.w > 2 && r.h > 2) {
      const cell = Math.max(8, Math.round(Math.min(r.w, r.h) / 10)), sw = Math.max(1, Math.round(r.w / cell)), sh = Math.max(1, Math.round(r.h / cell));
      const tmp = document.createElement('canvas'); tmp.width = sw; tmp.height = sh;
      tmp.getContext('2d').drawImage(ctx.canvas, r.x, r.y, r.w, r.h, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(tmp, 0, 0, sw, sh, r.x, r.y, r.w, r.h);
    }
  }
  ctx.restore();
}

/** Exporta la imagen con las marcas y el recorte, en PNG. */
function exportPng(img, shapes, crop) {
  const full = document.createElement('canvas'); full.width = img.naturalWidth; full.height = img.naturalHeight;
  draw(full.getContext('2d'), img, shapes, null, null, false);
  if (!crop || !crop.w || !crop.h) return full;
  const r = norm(crop), out = document.createElement('canvas');
  out.width = Math.round(r.w); out.height = Math.round(r.h);
  out.getContext('2d').drawImage(full, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  return out;
}

/**
 * El editor en un diálogo. `src` es la imagen; `onSave(dataUrl, nombre)` la guarda (en media/capturas, por ejemplo)
 * y devuelve true si ha ido bien. Se cierra con lo que devuelva onSave.
 */
export function Annotator({ close, src, name = 'captura', saveLabel = 'Guardar en el proyecto', onSave }) {
  // El trazo en curso va también en una ref: pointerup puede llegar antes de que se pinte el último pointermove.
  const canvas = useRef(), wrap = useRef(), textInput = useRef(), drawing = useRef(null);
  const [img, setImg] = useState(null), [error, setError] = useState(null);
  const [tool, setTool] = useState('rect'), [color, setColor] = useState(COLORS[0]), [size, setSize] = useState(6);
  const [shapes, setShapes] = useState([]), [redo, setRedo] = useState([]), [crop, setCrop] = useState(null);
  const [live, setLive] = useState(null), [typing, setTyping] = useState(null), [file, setFile] = useState(name), [busy, setBusy] = useState(false);
  const scaleOf = () => { const c = canvas.current, r = c.getBoundingClientRect(); return { k: c.width / r.width, r }; };

  useEffect(() => { loadImage(src).then(setImg, (e) => setError(e.message)); }, [src]);
  useEffect(() => {
    if (!img) return;
    const c = canvas.current; c.width = img.naturalWidth; c.height = img.naturalHeight;
  }, [img]);
  useEffect(() => { if (img) draw(canvas.current.getContext('2d'), img, shapes, live, crop, true); }, [img, shapes, live, crop]);
  useEffect(() => { if (typing) setTimeout(() => textInput.current?.focus(), 0); }, [typing]);

  const push = (s) => { setShapes((x) => [...x, s]); setRedo([]); };
  const undo = () => { if (crop && !shapes.length) { setCrop(null); return; } setShapes((x) => { if (!x.length) return x; setRedo((r) => [...r, x[x.length - 1]]); return x.slice(0, -1); }); };
  const again = () => setRedo((r) => { if (!r.length) return r; setShapes((x) => [...x, r[r.length - 1]]); return r.slice(0, -1); });
  const at = (e) => { const { k, r } = scaleOf(); return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; };

  const down = (e) => {
    if (!img || e.button !== 0) return;
    if (typing) { commitText(); return; }
    const [x, y] = at(e);
    if (tool === 'text') { const { k, r } = scaleOf(); setTyping({ x, y, left: e.clientX - r.left, top: e.clientY - r.top, k, value: '' }); return; }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sin captura: basta con los eventos del lienzo */ }
    drawing.current = tool === 'pen' ? { type: 'pen', color, size, points: [[x, y]] } : { type: tool, color, size, x, y, w: 0, h: 0 };
    setLive(drawing.current);
  };
  const move = (e) => {
    const s = drawing.current;
    if (!s) return;
    const [x, y] = at(e);
    drawing.current = s.type === 'pen' ? { ...s, points: [...s.points, [x, y]] } : { ...s, w: x - s.x, h: y - s.y };
    setLive(drawing.current);
  };
  const up = () => {
    const s = drawing.current;
    if (!s) return;
    drawing.current = null; setLive(null);
    if (s.type === 'crop') { setCrop(Math.abs(s.w) > 8 && Math.abs(s.h) > 8 ? norm(s) : null); return; }
    if (s.type === 'pen' ? s.points.length > 1 : Math.hypot(s.w, s.h) > 4) push(s);
  };
  const commitText = () => { if (typing?.value.trim()) push({ type: 'text', color, size, x: typing.x, y: typing.y, text: typing.value.trim() }); setTyping(null); };

  const result = () => exportPng(img, shapes, crop);
  const copy = async () => {
    try {
      const blob = await new Promise((r) => result().toBlob(r, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('Imagen copiada');
    } catch { toast('El navegador no deja copiar imágenes aquí: descárgala', 'error'); }
  };
  const download = () => { const a = document.createElement('a'); a.href = result().toDataURL('image/png'); a.download = `${file || 'captura'}.png`; a.click(); };
  const save = async () => {
    if (!onSave || busy) return;
    setBusy(true);
    try { const r = await onSave(result().toDataURL('image/png'), file || 'captura'); if (r) close(r); else setBusy(false); } catch (e) { toast(e.message, 'error'); setBusy(false); }
  };

  useEffect(() => {
    const key = (e) => {
      if (typing || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); again(); }
      else if (mod && k === 'c') { e.preventDefault(); void copy(); }
      else if (mod && k === 's') { e.preventDefault(); void save(); }
      else if (!mod && !e.altKey) { const t = TOOLS.find((x) => x[2].toLowerCase() === k); if (t) setTool(t[0]); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const dims = img && (crop ? `${Math.round(crop.w)} × ${Math.round(crop.h)} px (recortada)` : `${img.naturalWidth} × ${img.naturalHeight} px`);
  return html`<${Dialog} width=${1240} class="annotate" icon="image" title="Editar la imagen" onClose=${() => !busy && close()}
      foot=${html`<span class="muted an-dims">${dims}</span><span class="grow" />
        <label class="an-name"><span class="sr-only">Nombre</span><input class="mono" value=${file} onInput=${(e) => setFile(e.target.value)} aria-label="Nombre del fichero" /><span class="muted">.png</span></label>
        <${Btn} kind="ghost" icon="copy" onClick=${copy} title="Copiar (Ctrl+C)">Copiar<//><${Btn} kind="ghost" icon="download" onClick=${download}>Descargar<//>
        ${onSave && html`<${Btn} kind="primary" icon="check" busy=${busy} onClick=${save} title="Guardar (Ctrl+S)">${saveLabel}<//>`}`}>
    <div class="an-bar" role="toolbar" aria-label="Herramientas">
      <div class="an-group">${TOOLS.map(([id, label, k, icon]) => html`<button key=${id} type="button" class=${`an-tool${tool === id ? ' on' : ''}`} aria-pressed=${tool === id} title=${`${label} (${k})`} onClick=${() => setTool(id)}><${Icon} name=${icon} size=${17} /><span>${label}</span></button>`)}</div>
      <div class="an-group">${COLORS.map((c) => html`<button key=${c} type="button" class=${`an-color${color === c ? ' on' : ''}`} style=${`--c:${c}`} aria-pressed=${color === c} title=${c} aria-label=${`Color ${c}`} onClick=${() => setColor(c)} />`)}</div>
      <div class="an-group">${SIZES.map(([l, v]) => html`<button key=${l} type="button" class=${`an-size${size === v ? ' on' : ''}`} aria-pressed=${size === v} title=${`Grosor ${l}`} onClick=${() => setSize(v)}><i style=${`--s:${v / 1.6 + 2}px`} /></button>`)}</div>
      <span class="grow" />
      <div class="an-group">
        <button type="button" class="an-tool" title="Deshacer (Ctrl+Z)" aria-label="Deshacer" disabled=${!shapes.length && !crop} onClick=${undo}><${Icon} name="undo" size=${17} /></button>
        <button type="button" class="an-tool flip" title="Rehacer (Ctrl+Y)" aria-label="Rehacer" disabled=${!redo.length} onClick=${again}><${Icon} name="undo" size=${17} /></button>
        ${crop && html`<button type="button" class="an-tool" title="Quitar el recorte" onClick=${() => setCrop(null)}><${Icon} name="crop" size=${17} /><span>Sin recorte</span></button>`}
      </div>
    </div>
    <div class="an-stage" ref=${wrap}>
      ${error ? html`<p class="muted">${error}</p>` : !img ? html`<div class="skeleton" style="height:420px" />` : null}
      <div class="an-canvas" hidden=${!img}>
        <canvas ref=${canvas} class=${`tool-${tool}`} onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} />
        ${typing && html`<input ref=${textInput} class="an-text" style=${`left:${typing.left}px;top:${typing.top}px;color:${color};font-size:${(size * 5 + 8) / typing.k}px`} value=${typing.value}
          placeholder="Escribe y pulsa Intro" onInput=${(e) => setTyping({ ...typing, value: e.target.value })}
          onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); commitText(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setTyping(null); } }} onBlur=${commitText} />`}
      </div>
    </div>
  <//>`;
}

/** Pide a la persona una pantalla, ventana o pestaña, espera `delay` segundos y devuelve un fotograma en PNG. */
export async function captureScreen(delay = 0, onTick) {
  if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Este navegador no deja capturar la pantalla');
  let stream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false, selfBrowserSurface: 'include', surfaceSwitching: 'exclude' }); }
  catch (e) { if (e.name === 'NotAllowedError' || e.name === 'AbortError') return null; throw e; }
  try {
    for (let s = delay; s > 0; s--) { onTick?.(s); await new Promise((r) => setTimeout(r, 1000)); }
    onTick?.(0);
    const video = document.createElement('video');
    video.muted = true; video.srcObject = stream;
    await video.play();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    return c.toDataURL('image/png');
  } finally { for (const t of stream.getTracks()) t.stop(); }
}
