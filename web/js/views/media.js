// Medios: reúne las imágenes, los vídeos, el audio, los documentos y los diagramas que hay en cualquier carpeta del
// proyecto. No es una carpeta: al subir, capturar o crear algo se elige dónde se guarda.
import { html, useEffect, useLayoutEffect, useMemo, useRef, useState, ago, bytes, copy as copyText, cx, plural, store$ } from '../lib.js';
import { Icon } from '../icons.js';
import { Btn, Dialog, Empty, Loaded, Menu, PageHead, Seg, Spinner, Tabs, Tag, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { byDate, byName, Row, useList } from '../list.js';
import { Markdown } from '../md.js';
import { href, hub, saveSettings } from '../state.js';
import { Annotator, captureScreen, loadImage } from '../annotate.js';
import { DRAWIO_ONLINE, DrawioEditor, diagramHref } from '../drawio.js';
import { ImageEditor, SIZES } from '../image-editor.js';

const copy = async (text, msg = 'Copiado') => { await copyText(text); toast(msg); };
const KIND = { image: ['Imagen', 'Imágenes', 'image'], video: ['Vídeo', 'Vídeos', 'film'], audio: ['Audio', 'Audio', 'music'], diagram: ['Diagrama', 'Diagramas', 'diagram'] };
const DOC = { pdf: ['PDF', 'file', '#e5484d'], word: ['Documento', 'docs', '#3b82f6'], sheet: ['Hoja de cálculo', 'grid', '#22a06b'], slides: ['Presentación', 'play', '#f97316'], markdown: ['Markdown', 'docs', '#8b5cf6'], text: ['Texto', 'file', '#6b7280'], book: ['Libro', 'notebook', '#c2820a'] };
const iconOf = (it) => (it.kind === 'doc' ? DOC[it.type][1] : KIND[it.kind][2]);
const fileUrl = (p, it) => p.api.url(`/media/file?path=${encodeURIComponent(it.path)}&v=${it.modified}`);
const stem = (name) => name.replace(/\.drawio(\.svg)?$/i, '').replace(/\.[^.]+$/, '');
const extOf = (name) => name.split('.').pop().toLowerCase();
const isSvg = (it) => it.kind === 'image' && extOf(it.name) === 'svg';
const when = (it) => ago(new Date(it.modified).toISOString());
const toDataUrl = (blob) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(blob); });
const canDraw = (it) => it.kind === 'image' && it.size < 40e6;

/* ---------- dónde se guarda ---------- */
/** Pregunta la carpeta, con las que ya se usan a mano. Recuerda la última de este proyecto. */
async function pickFolder(p, st, { title = '¿Dónde se guarda?', submit = 'Guardar', what = 'media', intro, extra = [] } = {}) {
  const { folders, save } = st.data, key = `neco-media-${what}-${p.id}`, last = store$.get(key), base = save[what === 'diagrams' ? 'diagrams' : 'media'];
  const list = [...new Set([last, base, ...folders.map((f) => f.path)].filter(Boolean))], of = (f) => folders.find((x) => x.path === f);
  const r = await form({ title, icon: 'folder', submit, intro, fields: (v) => [
    ...extra,
    { name: 'folder', label: 'Carpeta', type: 'select', value: list[0], options: [...list.map((f) => ({ value: f, label: `${f}/${f === base ? ' · por defecto' : ''}${of(f)?.count ? ` · ${plural(of(f).count, 'fichero')}` : ''}` })), { value: '*', label: 'Otra carpeta…' }], hint: v.folder === '*' ? '' : /^manifest\//.test(v.folder) ? 'Va en el repositorio del manifiesto, con la configuración del proyecto.' : 'Va en el git de donde está esa carpeta.' },
    v.folder === '*' && { name: 'other', label: 'Ruta desde la raíz del proyecto', mono: true, required: true, placeholder: 'apps/web/public/img', hint: 'Si no existe, se crea' },
  ], onSubmit: (v) => { const folder = (v.folder === '*' ? v.other : v.folder).trim().replace(/^[/\\]+|[/\\]+$/g, ''); store$.set(key, folder); return { ...v, folder }; } });
  return r || null;
}
/** Manda un fichero tal cual. Con `path`, encima del que hay. */
async function put(p, body, { folder = '', name = '', path = '' }) {
  const res = await fetch(p.api.url(`/media/upload?${new URLSearchParams(path ? { path } : { folder, name })}`), { method: 'PUT', headers: { 'x-neco': '1' }, body });
  const r = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(r.error || `No se ha podido guardar ${name || path}`);
  return r;
}

/* ---------- acciones comunes ---------- */
function useMediaActions(p, st) {
  const saveImage = async (data, name, folder) => {
    const to = folder ?? (await pickFolder(p, st, { title: 'Guardar la imagen' }))?.folder;
    if (to === undefined) return null;
    const r = await p.api.post('/media/image', { folder: to, name, data });
    await st.reload();
    toast(`Guardada en ${r.path}`, 'ok', { label: 'Copiar la ruta', run: () => copy(r.path, 'Ruta copiada') });
    return r;
  };
  const annotate = (src, name, folder) => open(Annotator, { src, name, onSave: (data, n) => saveImage(data, n, folder) });
  const capture = async (delay = 0) => {
    const tick = (s) => { if (s === delay && s > 0) toast(`Captura en ${s} segundos: ve a lo que quieres capturar`); };
    const data = await captureScreen(delay, tick).catch((e) => { toast(e.message, 'error'); return null; });
    if (data) await annotate(data, `captura-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}`);
  };
  const upload = async (files) => {
    const list = [...files];
    if (!list.length) return;
    const to = await pickFolder(p, st, { title: list.length === 1 ? `Subir ${list[0].name}` : `Subir ${list.length} ficheros`, submit: 'Subir' });
    if (!to) return;
    let ok = 0;
    for (const f of list) if (await attempt(() => put(p, f, { folder: to.folder, name: f.name }))) ok++;
    if (ok) { toast(`${ok === 1 ? 'Fichero subido' : `${ok} ficheros subidos`} a ${to.folder}/`); await st.reload(); }
  };
  const pasteImage = async () => {
    try {
      for (const it of await navigator.clipboard.read()) {
        const type = it.types.find((t) => t.startsWith('image/'));
        if (type) { const blob = await it.getType(type); await annotate(await toDataUrl(blob), 'pegada'); return; }
      }
      toast('En el portapapeles no hay ninguna imagen', 'error');
    } catch { toast('Pulsa Ctrl+V en la página para pegar la imagen', 'error'); }
  };
  /** El editor de imágenes: de una que ya está o de una nueva. */
  const edit = async (it, blank) => {
    const save = async (blob, { path, name }) => {
      if (path) return put(p, blob, { path });
      const to = await pickFolder(p, st, { title: `Guardar ${name}` });
      return to ? put(p, blob, { folder: to.folder, name }) : null;
    };
    await open(ImageEditor, { item: it, blank, url: it && fileUrl(p, it), save });
    await st.reload();
  };
  const create = async () => {
    const v = await form({ title: 'Nueva imagen', icon: 'image', submit: 'Abrir el editor', fields: (x) => [
      { name: 'name', label: 'Nombre', value: 'imagen', required: true },
      { name: 'kind', label: 'Tipo', type: 'choice', value: 'vector', options: [{ value: 'vector', label: 'Vectorial', hint: 'SVG: iconos, logos, ilustraciones. Se ve bien a cualquier tamaño', icon: 'penTool' }, { value: 'bitmap', label: 'Mapa de bits', hint: 'PNG: pintar con pincel, montar fotos', icon: 'brush' }] },
      { name: 'size', label: 'Tamaño', type: 'select', value: '1080x1080', options: [...SIZES.map(([n, w, h]) => ({ value: `${w}x${h}`, label: `${n} · ${w} × ${h}` })), { value: '*', label: 'Otro…' }] },
      x.size === '*' && { name: 'w', label: 'Ancho (px)', type: 'number', value: '800', required: true }, x.size === '*' && { name: 'h', label: 'Alto (px)', type: 'number', value: '600', required: true },
      { name: 'background', label: 'Fondo', type: 'select', value: 'none', options: [{ value: 'none', label: 'Transparente' }, { value: '#ffffff', label: 'Blanco' }, { value: '#000000', label: 'Negro' }] },
    ], onSubmit: (x) => { const [w, h] = x.size === '*' ? [Number(x.w), Number(x.h)] : x.size.split('x').map(Number); if (!(w >= 1 && h >= 1 && w <= 16000 && h <= 16000)) throw new Error('El tamaño tiene que estar entre 1 y 16000 px'); return { name: x.name, w: Math.round(w), h: Math.round(h), vector: x.kind === 'vector', background: x.background === 'none' ? null : x.background }; } });
    if (v) await edit(null, v);
  };
  return { saveImage, annotate, capture, upload, pasteImage, edit, create };
}

/* ---------- convertir y comprimir ---------- */
const FORMATS = [{ id: 'image/webp', name: 'WebP', ext: 'webp' }, { id: 'image/jpeg', name: 'JPG', ext: 'jpg' }, { id: 'image/png', name: 'PNG', ext: 'png' }];
function Convert({ close, p, it, onSave }) {
  const [img, setImg] = useState(null), [fmt, setFmt] = useState('image/webp'), [width, setWidth] = useState(0), [quality, setQuality] = useState(82);
  const [out, setOut] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => { loadImage(fileUrl(p, it)).then((i) => { setImg(i); setWidth(i.naturalWidth); }, (e) => toast(e.message, 'error')); }, []);
  // Se recalcula el resultado (y su peso) cada vez que cambia una opción, con una pausa para no hacerlo a cada tecla.
  useEffect(() => {
    if (!img || !width) return undefined;
    const t = setTimeout(() => {
      const w = Math.max(1, Math.min(Math.round(width), img.naturalWidth * 4)), h = Math.round(img.naturalHeight * (w / img.naturalWidth));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      if (fmt === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
      ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, w, h);
      c.toBlob((blob) => setOut({ blob, w, h }), fmt, quality / 100);
    }, 180);
    return () => clearTimeout(t);
  }, [img, fmt, width, quality]);
  const ext = FORMATS.find((f) => f.id === fmt).ext, name = `${stem(it.name)}-${out?.w || width}`;
  const saving = (out && it.size) ? Math.round((1 - out.blob.size / it.size) * 100) : 0;
  const save = async () => { setBusy(true); const r = await attempt(async () => onSave(await toDataUrl(out.blob), name, it.locked ? undefined : it.folder)); setBusy(false); if (r) close(r); };
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(out.blob); a.download = `${name}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  return html`<${Dialog} icon="image" title=${`Convertir ${it.name}`} width=${620} onClose=${() => !busy && close()}
      foot=${html`<${Btn} kind="ghost" icon="download" disabled=${!out} onClick=${download}>Descargar<//><span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" busy=${busy} disabled=${!out} onClick=${save}>Guardar una copia<//>`}>
    <p class="intro">Cambia el formato, el tamaño o la calidad. Se guarda una copia al lado (sin metadatos, como la ubicación de las fotos) y el original no se toca.</p>
    ${!img ? html`<div class="skeleton" style="height:180px" />` : html`
      <div class="cv-preview"><img src=${fileUrl(p, it)} alt="" /></div>
      <div class="field"><span class="label">Formato</span><${Seg} label="Formato" value=${fmt} options=${FORMATS} onChange=${setFmt} /></div>
      <div class="cv-row">
        <div class="field"><label class="label" for="cv-w">Ancho (px)</label><input id="cv-w" type="number" min="1" max=${img.naturalWidth * 4} value=${width} onInput=${(e) => setWidth(Number(e.target.value) || 0)} /><small>Original: ${img.naturalWidth} × ${img.naturalHeight}. El alto se ajusta solo.</small></div>
        <div class="field"><span class="label">Tamaños rápidos</span><div class="cv-presets">${[1920, 1280, 800, 400].filter((w) => w < img.naturalWidth).map((w) => html`<button key=${w} type="button" class=${`pf-chip ghost${width === w ? ' on' : ''}`} onClick=${() => setWidth(w)}>${w}</button>`)}<button type="button" class="pf-chip ghost" onClick=${() => setWidth(img.naturalWidth)}>Original</button></div></div>
      </div>
      ${fmt !== 'image/png' && html`<div class="field"><label class="label" for="cv-q">Calidad: ${quality} %</label><input id="cv-q" type="range" min="40" max="100" value=${quality} onInput=${(e) => setQuality(Number(e.target.value))} /></div>`}
      <div class="cv-result">
        <span><small>Antes</small><b>${bytes(it.size)}</b></span><${Icon} name="right" size=${16} />
        <span><small>Después</small><b>${out ? bytes(out.blob.size) : '…'}</b></span>
        ${out && html`<${Tag} kind=${saving > 0 ? 'ok' : 'warn'}>${saving > 0 ? `${saving} % menos` : `${-saving} % más`}<//>`}
        <span class="grow" /><code>${name}.${ext}</code>
      </div>`}
  <//>`;
}

/* ---------- visor: con flechas para pasar de uno a otro ---------- */
function DocBody({ p, it }) {
  const text = ['markdown', 'text'].includes(it.type) || ['csv', 'tsv'].includes(extOf(it.name));
  const st = useLoad(() => (text ? p.api.get(`/media/text?path=${encodeURIComponent(it.path)}`) : null), [it.path]);
  if (it.type === 'pdf') return html`<iframe class="vw-pdf" src=${fileUrl(p, it)} title=${it.name} />`;
  if (!text) return html`<div class="vw-other"><span class="doc-ico" style=${`--c:${DOC[it.type][2]}`}><${Icon} name=${iconOf(it)} size=${34} /></span><b>${it.name}</b><p class="muted">Este formato no se puede ver aquí. Ábrelo con su programa.</p><${Btn} kind="primary" icon="external" onClick=${() => attempt(() => p.api.post('/media/open', { path: it.path }), 'Abriendo…')}>Abrir con su programa<//></div>`;
  return html`<div class="vw-doc"><${Loaded} from=${st} rows=${3} height=${60}>${(d) => (it.type === 'markdown' ? html`<${Markdown} text=${d.text.replace(/^---\n[\s\S]*?\n---\n/, '')} image=${(src) => (/^(https?:|data:)/.test(src) ? src : p.api.url(`/media/file?path=${encodeURIComponent(join(it.folder, src))}`))} />`
    : it.type === 'sheet' ? html`<${Table} text=${d.text} sep=${extOf(it.name) === 'tsv' ? '\t' : null} />` : html`<pre>${d.text}</pre>`)}<//></div>`;
}
const join = (dir, rel) => { const out = dir ? dir.split('/') : []; for (const s of decodeURIComponent(rel.split(/[?#]/)[0]).split('/')) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); return out.join('/'); };
/** Un CSV, con comillas y con comas o puntos y comas. */
function Table({ text, sep }) {
  const rows = useMemo(() => {
    const s = sep || ((text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ','), out = [[]]; let cell = '', q = false;
    for (let i = 0; i < text.length && out.length < 1002; i++) { const c = text[i]; if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; } else if (c === '"') q = true; else if (c === s) { out.at(-1).push(cell); cell = ''; } else if (c === '\n') { out.at(-1).push(cell.replace(/\r$/, '')); cell = ''; out.push([]); } else cell += c; }
    if (cell || out.at(-1).length) out.at(-1).push(cell); return out.filter((r) => r.length > 1 || r[0]);
  }, [text]);
  return html`<table class="vw-table"><thead><tr>${rows[0]?.map((c, i) => html`<th key=${i}>${c}</th>`)}</tr></thead><tbody>${rows.slice(1, 1001).map((r, i) => html`<tr key=${i}>${r.map((c, j) => html`<td key=${j}>${c}</td>`)}</tr>`)}</tbody></table>${rows.length > 1001 && html`<p class="muted small">Se enseñan las 1000 primeras filas.</p>`}`;
}
function Viewer({ close, p, list, start, actions, main }) {
  const [i, setI] = useState(start), it = list[i], url = fileUrl(p, it), go = (n) => setI((x) => Math.min(list.length - 1, Math.max(0, x + n)));
  useEffect(() => { const k = (e) => { if (/^(INPUT|TEXTAREA|VIDEO|AUDIO)$/.test(e.target.tagName)) return; if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return html`<${Dialog} icon=${iconOf(it)} title=${it.name} width=${1200} class="viewer" onClose=${() => close()}
      foot=${html`<span class="muted vw-info"><b>${it.path}</b><small>${[it.w && `${it.w} × ${it.h}`, bytes(it.size), when(it), it.origin].filter(Boolean).join(' · ')}</small></span><span class="grow" />${list.length > 1 && html`<small class="muted">${i + 1} de ${list.length}</small>`}<${Menu} label="Más" items=${() => actions(it, close)} />${main?.(it, close)}`}>
    <div class=${cx('vw-stage', it.kind === 'doc' && 'doc')}>${it.kind === 'doc' ? html`<${DocBody} key=${it.path} p=${p} it=${it} />` : it.kind === 'video' ? html`<video key=${it.path} src=${url} controls autoplay />` : it.kind === 'audio' ? html`<div class="vw-audio"><${Icon} name="music" size=${46} /><audio key=${it.path} src=${url} controls autoplay /></div>` : html`<img src=${url} alt=${it.name} />`}
      ${i > 0 && html`<button type="button" class="vw-nav prev" aria-label="Anterior" onClick=${() => go(-1)}><${Icon} name="left" size=${22} /></button>`}
      ${i < list.length - 1 && html`<button type="button" class="vw-nav next" aria-label="Siguiente" onClick=${() => go(1)}><${Icon} name="right" size=${22} /></button>`}</div>
  <//>`;
}

/* ---------- mosaico ---------- */
/** Enseña los primeros y va añadiendo más al acercarse al final. Devuelve [los que se ven, el centinela]. */
function useMore(list, step = 60) {
  const [n, setN] = useState(step), end = useRef();
  useEffect(() => { setN(step); }, [list]);
  useEffect(() => {
    if (!end.current || n >= list.length) return undefined;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setN((x) => x + step); }, { root: document.querySelector('.view'), rootMargin: '1200px 0px' });
    io.observe(end.current);
    return () => io.disconnect();
  }, [n, list]);
  return [list.slice(0, n), n < list.length ? html`<div ref=${end} class="md-more"><${Spinner} label="Cargando más…" /></div>` : null];
}
/** Cada pieza a su altura, en la columna más corta. Se sabe el tamaño antes de cargar la imagen: nada se mueve después. */
function Masonry({ items, tile, col = 230, gap = 12 }) {
  const box = useRef(), [width, setWidth] = useState(0), [shown, more] = useMore(items);
  useLayoutEffect(() => { const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width)); setWidth(box.current.clientWidth); ro.observe(box.current); return () => ro.disconnect(); }, []);
  const n = Math.max(width < 420 ? 1 : 2, Math.floor((width + gap) / (col + gap))), w = (width - gap * (n - 1)) / n, tops = Array(n).fill(0);
  const placed = width ? shown.map((it) => {
    const ratio = it.w && it.h ? Math.min(3, Math.max(0.42, it.w / it.h)) : it.kind === 'audio' ? 2.6 : it.kind === 'video' ? 16 / 9 : 1.3;
    const c = tops.indexOf(Math.min(...tops)), h = Math.round(w / ratio), y = tops[c]; tops[c] += h + gap;
    return { it, style: `width:${w}px;height:${h}px;transform:translate(${Math.round(c * (w + gap))}px,${y}px)` };
  }) : [];
  return html`<ul ref=${box} class="md-masonry" style=${`height:${Math.max(0, ...tops)}px`}>${placed.map(({ it, style }) => html`<li key=${it.path} style=${style}>${tile(it)}</li>`)}</ul>${more}`;
}
function Thumb({ p, it }) {
  if (it.kind === 'image' || /\.drawio\.svg$/i.test(it.name)) return html`<img src=${fileUrl(p, it)} alt="" loading="lazy" decoding="async" />`;
  if (it.kind === 'video') return html`<video src=${`${fileUrl(p, it)}#t=0.5`} preload="metadata" muted /><span class="md-play"><${Icon} name="play" size=${20} /></span>`;
  return html`<span class="md-icon"><${Icon} name=${iconOf(it)} size=${34} /></span>`;
}

/** Lo que se puede hacer con cualquier medio. */
function useItemActions(p, st, act) {
  const reload = () => st.reload();
  const rename = (it) => form({ title: `Cambiar el nombre de ${it.name}`, icon: 'edit', submit: 'Cambiar', fields: [{ name: 'name', label: 'Nombre', value: stem(it.name), required: true, hint: 'La extensión no cambia. Lo que lo enlace (documentos, código) hay que cambiarlo a mano.' }], onSubmit: async (v) => { await p.api.post('/media/rename', { path: it.path, name: v.name }); await reload(); } });
  const move = async (it) => { const to = await pickFolder(p, st, { title: `Mover ${it.name}`, submit: 'Mover' }); if (to && await attempt(() => p.api.post('/media/move', { path: it.path, folder: to.folder }), `Movido a ${to.folder}/`)) await reload(); };
  const remove = async (it, done) => { if (await confirm({ title: `¿Borrar ${it.name}?`, text: `Se borra ${it.path} del proyecto. Si ya estaba en git, se puede recuperar desde su historial.`, yes: 'Borrar', danger: true }) && await attempt(() => p.api.del(`/media?path=${encodeURIComponent(it.path)}`), 'Borrado')) { done?.(); await reload(); } };
  const convert = (it) => open(Convert, { p, it, onSave: (data, name, f) => act.saveImage(data, name, f) });
  return (it, done) => [
    canDraw(it) && { label: 'Abrir en el editor', icon: 'edit', run: () => { done?.(); return act.edit(it); } },
    canDraw(it) && { label: 'Anotar', icon: 'arrowUpRight', hint: 'Flechas, texto y difuminar, en una copia', run: () => { done?.(); return act.annotate(fileUrl(p, it), `${stem(it.name)}-anotada`, it.locked ? undefined : it.folder); } },
    it.kind === 'image' && !isSvg(it) && { label: 'Convertir y comprimir', icon: 'refresh', run: () => { done?.(); return convert(it); } },
    { label: 'Copiar la ruta', icon: 'copy', hint: it.path, run: () => copy(it.path, 'Ruta copiada') },
    ['image', 'diagram'].includes(it.kind) && { label: 'Copiar en Markdown', icon: 'docs', run: () => copy(`![${stem(it.name)}](${it.path})`, 'Markdown copiado') },
    { label: 'Descargar', icon: 'download', run: () => { const a = document.createElement('a'); a.href = fileUrl(p, it); a.download = it.name; a.click(); } },
    { label: 'Abrir su carpeta', icon: 'folderOpen', run: () => p.api.post('/media/open', { path: it.path, folder: true }) },
    ...(it.locked ? [] : ['-', { label: 'Cambiar el nombre', icon: 'edit', run: () => { done?.(); return rename(it); } }, { label: 'Mover a otra carpeta', icon: 'folder', run: () => { done?.(); return move(it); } }, { label: 'Borrar', icon: 'trash', danger: true, run: () => remove(it, done) }]),
  ];
}
const SORTS = [{ id: 'recent', name: 'Más recientes', cmp: byDate((x) => x.modified) }, { id: 'old', name: 'Más antiguos', cmp: (a, b) => a.modified - b.modified }, { id: 'name', name: 'Nombre', cmp: byName() }, { id: 'size', name: 'Tamaño', cmp: (a, b) => b.size - a.size }];
const PLACES = [{ id: 'origin', name: 'De dónde', of: (x) => x.origin, all: 'De todo el proyecto' }, { id: 'folder', name: 'Carpeta', of: (x) => x.folder || '.', label: (v) => (v === '.' ? 'Raíz del proyecto' : v), all: 'Todas las carpetas' }];

function Gallery({ p, st, act, items, menu, see }) {
  const l = useList(`media-${p.id}`, items, { text: (x) => [x.name, x.folder, x.origin], placeholder: 'Buscar por nombre o carpeta', noun: ['medio', 'medios'], views: true, sorts: SORTS,
    filters: [{ id: 'kind', name: 'Tipo', of: (x) => x.kind, label: (v) => KIND[v][1], seg: true, order: ['image', 'video', 'audio'] }, ...PLACES] });
  const [shown, more] = useMore(l.list, 80);
  const view = (it) => open(Viewer, { p, list: l.list, start: l.list.indexOf(it), actions: menu, main: (x, close) => canDraw(x) && html`<${Btn} kind="primary" icon="edit" onClick=${() => { close(); void act.edit(x); }}>Editar<//>` });
  useEffect(() => { const it = see && items.find((x) => x.path === see); if (it) void view(it); }, [see]);
  if (!items.length) return html`<${Empty} icon="media" title="Todavía no hay imágenes ni vídeos" actions=${html`<${Btn} kind="primary" icon="camera" onClick=${() => act.capture(0)}>Capturar la pantalla<//><${Btn} icon="plus" onClick=${act.create}>Crear una imagen<//><${Btn} icon="upload" onClick=${() => document.getElementById('md-file').click()}>Subir ficheros<//>`}>Aquí salen las de todo el proyecto: las de sus apps, las de la documentación, las de las notas… También puedes soltarlas en la página o pegar una con Ctrl+V.<//>`;
  return html`${l.bar}${l.empty ? l.none : l.view === 'rows' ? html`<ul class="lrows">${shown.map((it) => html`<${Row} key=${it.path} mark=${html`<span class="md-mini"><${Thumb} p=${p} it=${it} /></span>`} title=${it.name} text=${it.path} onClick=${() => view(it)} meta=${html`<${Tag}>${it.origin}<//><small>${it.w ? `${it.w} × ${it.h} · ` : ''}${bytes(it.size)}</small><small>${when(it)}</small>`} actions=${html`<${Menu} size="sm" title=${`Más opciones de ${it.name}`} items=${() => menu(it)} />`} />`)}</ul>${more}`
    : html`<${Masonry} items=${l.list} tile=${(it) => html`<div class=${`md-tile k-${it.kind}`}>
        <button type="button" class="md-open" aria-label=${`Ver ${it.name}`} onClick=${() => view(it)}><${Thumb} p=${p} it=${it} /></button>
        <div class="md-cap"><b title=${it.path}>${it.name}</b><small>${it.origin} · ${bytes(it.size)}</small></div>
        <${Menu} size="sm" class="md-menu" title=${`Más opciones de ${it.name}`} items=${() => menu(it)} /></div>`} />`}`;
}

/* ---------- documentos ---------- */
const DocMark = ({ it }) => html`<span class="doc-ico" style=${`--c:${DOC[it.type][2]}`}><${Icon} name=${iconOf(it)} size=${17} /></span>`;
function Documents({ p, items, menu, see }) {
  const l = useList(`docs-${p.id}`, items, { text: (x) => [x.name, x.folder, x.origin, DOC[x.type][0]], placeholder: 'Buscar documentos', noun: ['documento', 'documentos'], views: true, view0: 'rows', sorts: SORTS,
    filters: [{ id: 'type', name: 'Tipo', of: (x) => x.type, label: (v) => DOC[v][0], icon: (v) => DOC[v][1], all: 'Todos los tipos' }, ...PLACES] });
  const [shown, more] = useMore(l.list, 100);
  const view = (it) => open(Viewer, { p, list: l.list, start: l.list.indexOf(it), actions: menu, main: (x) => html`<${Btn} icon="external" onClick=${() => attempt(() => p.api.post('/media/open', { path: x.path }), 'Abriendo…')}>Abrir con su programa<//>` });
  useEffect(() => { const it = see && items.find((x) => x.path === see); if (it) void view(it); }, [see]);
  if (!items.length) return html`<${Empty} icon="docs" title="Todavía no hay documentos" actions=${html`<${Btn} icon="upload" onClick=${() => document.getElementById('md-file').click()}>Subir ficheros<//>`}>PDF, Word, Excel, presentaciones, CSV, Markdown… Aquí salen los de cualquier carpeta del proyecto.<//>`;
  return html`${l.bar}${l.empty ? l.none : l.view === 'rows' ? html`<ul class="lrows">${shown.map((it) => html`<${Row} key=${it.path} mark=${html`<${DocMark} it=${it} />`} title=${it.name} text=${it.folder || 'Raíz del proyecto'} onClick=${() => view(it)} meta=${html`<${Tag}>${it.origin}<//><small>${DOC[it.type][0]} · ${bytes(it.size)}</small><small>${when(it)}</small>`} actions=${html`<${Menu} size="sm" title=${`Más opciones de ${it.name}`} items=${() => menu(it)} />`} />`)}</ul>`
    : html`<ul class="md-docs">${shown.map((it) => html`<li key=${it.path} style=${`--c:${DOC[it.type][2]}`}><button type="button" onClick=${() => view(it)}><${DocMark} it=${it} /><b>${it.name}</b><small>${it.folder || 'Raíz del proyecto'}</small><small>${it.origin} · ${bytes(it.size)} · ${when(it)}</small></button><${Menu} size="sm" class="md-menu" title=${`Más opciones de ${it.name}`} items=${() => menu(it)} /></li>`)}</ul>`}${more}`;
}

/* ---------- diagramas ---------- */
function Diagrams({ p, st, items, menu, openDiagram, server, setServer, see }) {
  const create = async () => { const v = await pickFolder(p, st, { title: 'Nuevo diagrama', submit: 'Crear y abrir', what: 'diagrams', extra: [{ name: 'name', label: 'Nombre', required: true, placeholder: 'Arquitectura' }] }); if (!v) return; const it = await attempt(() => p.api.post('/diagrams', v)); if (it) { await st.reload(); void openDiagram(it); } };
  const local = server !== DRAWIO_ONLINE;
  useEffect(() => { const it = see && items.find((x) => x.path === see); if (it) void openDiagram(it); }, [see]);
  const where = html`<${Menu} label=${local ? 'draw.io local' : 'diagrams.net'} icon="settings" items=${() => [
    { title: 'Dónde se abre draw.io' },
    { label: 'diagrams.net', hint: 'Se carga de internet; los diagramas no salen de tu ordenador', checked: !local, run: () => setServer(DRAWIO_ONLINE) },
    { label: 'En este ordenador…', hint: 'docker run -p 8080:8080 jgraph/drawio', checked: local, run: () => form({ title: 'draw.io en este ordenador', icon: 'server', intro: 'Para no depender de internet, arranca draw.io con Docker (docker run -d -p 8080:8080 jgraph/drawio) y pon aquí su dirección.', fields: [{ name: 'url', label: 'Dirección', value: local ? server : 'http://localhost:8080', mono: true, required: true }], onSubmit: (v) => setServer(v.url.trim().replace(/\/+$/, '')) }) },
  ]} /><${Btn} icon="plus" onClick=${create}>Nuevo diagrama<//>`;
  const l = useList(`diagrams-${p.id}`, items, { text: (x) => [x.name, x.folder, x.origin], placeholder: 'Buscar diagramas', noun: ['diagrama', 'diagramas'], views: true, sorts: SORTS, filters: PLACES, extra: where });
  const acts = (it) => [{ label: 'Abrir aquí', icon: 'edit', run: () => openDiagram(it) }, { label: 'Abrir en una pestaña nueva', icon: 'external', href: diagramHref(p, it.path), target: '_blank' }, ...menu(it)];
  if (!items.length) return html`<${Empty} icon="diagram" title="Sin diagramas" actions=${where}>Arquitectura, flujos, modelos de datos… con draw.io. Se guardan como <code>.drawio.svg</code>: una imagen que se ve en un README y que se vuelve a abrir aquí. La IA también puede dibujarlos con el MCP de draw.io del Marketplace.<//>`;
  return html`${l.bar}${l.empty ? l.none : l.view === 'rows' ? html`<ul class="lrows">${l.list.map((it) => html`<${Row} key=${it.path} mark=${html`<span class="md-mini"><${Thumb} p=${p} it=${it} /></span>`} title=${stem(it.name)} text=${it.path} onClick=${() => openDiagram(it)} meta=${html`<${Tag}>${it.origin}<//><small>${when(it)}</small>`} actions=${html`<${Menu} size="sm" title=${`Más opciones de ${it.name}`} items=${() => acts(it)} />`} />`)}</ul>`
    : html`<ul class="md-grid diagrams">${l.list.map((it) => html`<li key=${it.path} class="md-item k-diagram">
        <button type="button" class="md-thumb" title=${`Abrir ${it.name} en draw.io`} onClick=${() => { void openDiagram(it); }}><${Thumb} p=${p} it=${it} /></button>
        <a class="icon-btn sm md-tab" href=${diagramHref(p, it.path)} target="_blank" rel="noopener" title="Abrir en una pestaña nueva" aria-label=${`Abrir ${stem(it.name)} en una pestaña nueva`}><${Icon} name="external" size=${15} /></a>
        <div class="md-meta"><b>${stem(it.name)}</b><small>${it.name.endsWith('.svg') ? it.origin : 'Sin guardar todavía'} · ${when(it)}</small></div>
        <${Menu} size="sm" kind="ghost" class="md-menu" title=${`Más opciones de ${it.name}`} items=${() => acts(it)} /></li>`)}</ul>`}`;
}

export function media({ p, route }) {
  const tab = ['diagramas', 'documentos'].includes(route.sub[0]) ? route.sub[0] : 'galeria', see = route.query.get('ver');
  const st = useLoad(() => p.api.get('/media'), [p.id]);
  const act = useMediaActions(p, st), menu = useItemActions(p, st, act);
  const { data: h } = hub.use();
  const server = h?.settings?.drawioUrl || DRAWIO_ONLINE;
  const setServer = (drawioUrl) => attempt(() => saveSettings({ drawioUrl }), 'Guardado');
  const openDiagram = (it) => open(DrawioEditor, { p, item: it, server, onSaved: () => void st.reload() }).then(() => st.reload());
  const file = useRef(), [drag, setDrag] = useState(false);
  // Pegar una imagen con Ctrl+V en cualquier parte de la página la abre para anotarla y guardarla.
  useEffect(() => {
    const onPaste = (e) => {
      if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
      const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); void toDataUrl(f).then((d) => act.annotate(d, 'pegada')); }
    };
    addEventListener('paste', onPaste);
    return () => removeEventListener('paste', onPaste);
  }, [p.id, st.data]);
  const by = useMemo(() => { const o = { galeria: [], documentos: [], diagramas: [] }; for (const it of st.data?.items || []) o[it.kind === 'doc' ? 'documentos' : it.kind === 'diagram' ? 'diagramas' : 'galeria'].push(it); return o; }, [st.data]);
  return html`<div class=${cx('page wide md-page', drag && 'over')} onDragOver=${(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDrag(true); } }} onDragLeave=${(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }} onDrop=${(e) => { e.preventDefault(); setDrag(false); void act.upload(e.dataTransfer.files); }}>
    <${PageHead} title="Medios" icon="media" desc="Las imágenes, los vídeos, los documentos y los diagramas de todo el proyecto, estén en la carpeta que estén.">
      <input id="md-file" ref=${file} type="file" multiple hidden onChange=${(e) => { void act.upload(e.target.files); e.target.value = ''; }} />
      <${Btn} icon="upload" disabled=${!st.data} onClick=${() => file.current.click()}>Subir<//>
      <${Menu} label="Capturar" icon="camera" items=${() => [
        { label: 'Ahora', icon: 'camera', hint: 'Eliges pantalla, ventana o pestaña', run: () => act.capture(0) },
        { label: 'En 3 segundos', icon: 'clock', run: () => act.capture(3) },
        { label: 'En 5 segundos', icon: 'clock', run: () => act.capture(5) },
        '-', { label: 'Pegar del portapapeles', icon: 'copy', hint: 'o Ctrl+V en la página', run: act.pasteImage },
      ]} />
      <${Btn} kind="primary" icon="plus" disabled=${!st.data} onClick=${act.create}>Crear imagen<//>
    <//>
    <${Tabs} value=${tab} href=${(id) => href('media', id === 'galeria' ? '' : id)} tabs=${[{ id: 'galeria', name: 'Galería', icon: 'image', count: st.data && by.galeria.length }, { id: 'documentos', name: 'Documentos', icon: 'docs', count: st.data && by.documentos.length }, { id: 'diagramas', name: 'Diagramas', icon: 'diagram', count: st.data && by.diagramas.length }]} />
    <${Loaded} from=${st} rows=${2} height=${180}>${(d) => html`<div class="md-body" key=${tab}>${tab === 'diagramas' ? html`<${Diagrams} p=${p} st=${st} items=${by.diagramas} menu=${menu} openDiagram=${openDiagram} server=${server} setServer=${setServer} see=${see} />`
      : tab === 'documentos' ? html`<${Documents} p=${p} items=${by.documentos} menu=${menu} see=${see} />`
      : html`<${Gallery} p=${p} st=${st} act=${act} items=${by.galeria} menu=${menu} see=${see} />`}
      ${d.truncated && html`<p class="muted small">Hay demasiados ficheros: se enseñan los ${d.items.length} primeros que se han encontrado.</p>`}</div>`}<//>
    ${drag && html`<div class="md-overlay"><${Icon} name="upload" size=${30} /><b>Suelta para subirlos: después eliges la carpeta</b></div>`}
  </div>`;
}
