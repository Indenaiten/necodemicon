// Medios del proyecto: galería de imágenes, vídeos y audio (media/), capturas de pantalla con anotaciones, conversión
// y compresión de imágenes y diagramas de draw.io (diagrams/). Todo se guarda en el proyecto, con su git.
import { html, useEffect, useMemo, useRef, useState, ago, bytes, copy as copyText } from '../lib.js';

const copy = async (text, msg = 'Copiado') => { await copyText(text); toast(msg); };
import { get } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Dialog, Empty, Loaded, Menu, PageHead, Search, Seg, Tabs, Tag, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { href, hub, saveSettings } from '../state.js';
import { navigate } from '../router.js';
import { Annotator, captureScreen, loadImage } from '../annotate.js';
import { DRAWIO_ONLINE, DrawioEditor } from '../drawio.js';

const KIND_LABEL = { image: 'Imagen', video: 'Vídeo', audio: 'Audio', diagram: 'Diagrama' };
const KIND_ICON = { image: 'image', video: 'film', audio: 'music', diagram: 'diagram' };
const fileUrl = (p, it) => p.api.url(`/media/file?path=${encodeURIComponent(it.path)}&v=${it.modified}`);
const stem = (name) => name.replace(/\.drawio(\.svg)?$/i, '').replace(/\.[^.]+$/, '');

/* ---------- acciones comunes ---------- */
function useMediaActions(p, st) {
  const saveImage = async (data, name, folder = 'capturas') => {
    const r = await p.api.post('/media/image', { folder, name, data });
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
  const upload = async (files, folder = '') => {
    const list = [...files];
    if (!list.length) return;
    let ok = 0;
    for (const f of list) {
      const r = await attempt(async () => {
        const res = await fetch(p.api.url(`/media/upload?folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(f.name)}`), { method: 'PUT', headers: { 'x-neco': '1' }, body: f });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || `No se ha podido subir ${f.name}`);
        return body;
      });
      if (r) ok++;
    }
    if (ok) { toast(ok === 1 ? 'Fichero subido a media/' : `${ok} ficheros subidos a media/`); await st.reload(); }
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
  return { saveImage, annotate, capture, upload, pasteImage };
}
const toDataUrl = (blob) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(blob); });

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
  const save = async () => { setBusy(true); const r = await attempt(async () => onSave(await toDataUrl(out.blob), name, it.folder)); setBusy(false); if (r) close(r); };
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

/* ---------- visor ---------- */
function Viewer({ close, p, it, actions }) {
  const url = fileUrl(p, it);
  return html`<${Dialog} icon=${KIND_ICON[it.kind]} title=${it.name} width=${1100} class="viewer" onClose=${() => close()}
      foot=${html`<span class="muted">${it.path} · ${bytes(it.size)} · ${ago(new Date(it.modified).toISOString())}</span><span class="grow" />${actions(it, close)}`}>
    <div class="vw-stage">${it.kind === 'video' ? html`<video src=${url} controls autoplay />` : it.kind === 'audio' ? html`<div class="vw-audio"><${Icon} name="music" size=${46} /><audio src=${url} controls autoplay /></div>` : html`<img src=${url} alt=${it.name} />`}</div>
  <//>`;
}

/* ---------- galería ---------- */
function Thumb({ p, it }) {
  if (it.kind === 'image' || /\.drawio\.svg$/i.test(it.name)) return html`<img src=${fileUrl(p, it)} alt="" loading="lazy" decoding="async" />`;
  if (it.kind === 'video') return html`<video src=${`${fileUrl(p, it)}#t=0.5`} preload="metadata" muted /><span class="md-play"><${Icon} name="play" size=${20} /></span>`;
  return html`<span class="md-icon"><${Icon} name=${KIND_ICON[it.kind]} size=${34} /></span>`;
}

function Gallery({ p, st, act, openDiagram }) {
  const [q, setQ] = useState(''), [kind, setKind] = useState('all'), [sort, setSort] = useState('recent'), [folder, setFolder] = useState('');
  const [drag, setDrag] = useState(false);
  const d = st.data;
  const items = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = d.items.filter((it) => it.kind !== 'diagram' && (kind === 'all' || it.kind === kind) && (!folder || it.folder === folder || it.folder.startsWith(`${folder}/`)) && words.every((w) => it.path.toLowerCase().includes(w)));
    return sort === 'name' ? list.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })) : sort === 'size' ? list.sort((a, b) => b.size - a.size) : list;
  }, [d, q, kind, sort, folder]);
  const counts = useMemo(() => d.items.reduce((n, it) => ({ ...n, [it.kind]: (n[it.kind] || 0) + 1 }), {}), [d]);
  const total = d.items.filter((it) => it.kind !== 'diagram').length;
  const rename = (it) => form({ title: `Renombrar ${it.name}`, icon: 'edit', submit: 'Renombrar', fields: [{ name: 'name', label: 'Nombre', value: stem(it.name), required: true, hint: 'La extensión no cambia' }], onSubmit: async (v) => { await p.api.post('/media/rename', { path: it.path, name: v.name }); await st.reload(); } });
  const remove = async (it, done) => { if (await confirm({ title: `¿Borrar ${it.name}?`, text: 'Se borra el fichero del proyecto. Si ya estaba en git, se puede recuperar desde su historial.', yes: 'Borrar', danger: true }) && await attempt(() => p.api.del(`/media?path=${encodeURIComponent(it.path)}`), 'Borrado')) { done?.(); await st.reload(); } };
  const convert = (it) => open(Convert, { p, it, onSave: (data, name, f) => act.saveImage(data, name, f) });
  const menu = (it, done) => [
    it.kind === 'image' && it.size < 30e6 && { label: 'Editar y anotar', icon: 'edit', run: () => { done?.(); return act.annotate(fileUrl(p, it), `${stem(it.name)}-editada`, it.folder); } },
    it.kind === 'image' && !/\.svg$/i.test(it.name) && { label: 'Convertir y comprimir', icon: 'refresh', run: () => { done?.(); return convert(it); } },
    { label: 'Copiar la ruta', icon: 'copy', hint: it.path, run: () => copy(it.path, 'Ruta copiada') },
    it.kind === 'image' && { label: 'Copiar en Markdown', icon: 'docs', run: () => copy(`![${stem(it.name)}](${it.path})`, 'Markdown copiado') },
    { label: 'Descargar', icon: 'download', run: () => { const a = document.createElement('a'); a.href = fileUrl(p, it); a.download = it.name; a.click(); } },
    { label: 'Renombrar', icon: 'edit', run: () => rename(it) },
    '-', { label: 'Borrar', icon: 'trash', danger: true, run: () => remove(it, done) },
  ];
  const view = (it) => open(Viewer, { p, it, actions: (x, close) => html`<${Menu} label="Más" items=${() => menu(x, close)} />${x.kind === 'image' && html`<${Btn} kind="primary" icon="edit" onClick=${() => { close(); void act.annotate(fileUrl(p, x), `${stem(x.name)}-editada`, x.folder); }}>Editar<//>`}` });

  return html`<div class=${`md-drop${drag ? ' over' : ''}`} onDragOver=${(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDrag(true); } }} onDragLeave=${(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }} onDrop=${(e) => { e.preventDefault(); setDrag(false); void act.upload(e.dataTransfer.files, folder); }}>
    ${total === 0 ? html`<${Empty} icon="media" title="Todavía no hay medios" actions=${html`<${Btn} kind="primary" icon="camera" onClick=${() => act.capture(0)}>Capturar la pantalla<//><${Btn} icon="upload" onClick=${() => document.getElementById('md-file').click()}>Subir ficheros<//>`}>
        Capturas, imágenes, vídeos y audio del proyecto. Se guardan en <code>media/</code>, con el git del proyecto, para usarlos en la documentación, en las apps o pasárselos a la IA. También puedes soltarlos aquí o pegar una imagen con Ctrl+V.<//>`
    : html`
      <div class="md-tools">
        <${Search} value=${q} onChange=${setQ} placeholder="Buscar por nombre o carpeta" />
        ${Object.keys(counts).filter((k) => k !== 'diagram').length > 1 && html`<${Seg} label="Tipo" value=${kind} options=${[{ id: 'all', name: `Todo ${total}` }, counts.image && { id: 'image', name: `Imágenes ${counts.image}` }, counts.video && { id: 'video', name: `Vídeos ${counts.video}` }, counts.audio && { id: 'audio', name: `Audio ${counts.audio}` }].filter(Boolean)} onChange=${setKind} />`}
        ${d.folders.length > 0 && html`<${Menu} label=${folder ? `Carpeta: ${folder}` : 'Todas las carpetas'} icon="folder" align="start" items=${() => [{ label: 'Todas las carpetas', checked: !folder, run: () => setFolder('') }, '-', ...d.folders.map((f) => ({ label: f, checked: folder === f, run: () => setFolder(f) }))]} />`}
        <span class="grow" />
        <${Seg} label="Orden" value=${sort} options=${[{ id: 'recent', name: 'Recientes' }, { id: 'name', name: 'Nombre' }, { id: 'size', name: 'Tamaño' }]} onChange=${setSort} />
      </div>
      ${items.length === 0 ? html`<${Empty} small icon="search" title="Nada coincide">Prueba con otra búsqueda u otro tipo.<//>` : html`
      <ul class="md-grid">${items.map((it) => html`<li key=${it.path} class=${`md-item k-${it.kind}`}>
        <button type="button" class="md-thumb" title=${`Ver ${it.name}`} onClick=${() => view(it)}><${Thumb} p=${p} it=${it} /></button>
        <div class="md-meta"><b title=${it.path}>${it.name}</b><small>${it.folder ? `${it.folder} · ` : ''}${bytes(it.size)} · ${ago(new Date(it.modified).toISOString())}</small></div>
        <${Menu} size="sm" kind="ghost" class="md-menu" title=${`Más opciones de ${it.name}`} items=${() => menu(it)} />
      </li>`)}</ul>`}
      ${d.truncated && html`<p class="muted small">Se enseñan los ${d.items.length} más recientes.</p>`}`}
    ${drag && html`<div class="md-overlay"><${Icon} name="upload" size=${30} /><b>Suelta para guardarlos en media/${folder ? `${folder}/` : ''}</b></div>`}
  </div>`;
}

/* ---------- diagramas ---------- */
function Diagrams({ p, st, openDiagram, server, setServer }) {
  const list = st.data.items.filter((it) => it.kind === 'diagram');
  const create = () => form({ title: 'Nuevo diagrama', icon: 'diagram', submit: 'Crear y abrir', fields: [{ name: 'name', label: 'Nombre', required: true, placeholder: 'Arquitectura' }], onSubmit: async (v) => { const it = await p.api.post('/diagrams', v); await st.reload(); void openDiagram(it); } });
  const local = server !== DRAWIO_ONLINE;
  return html`
    <${Card} icon="diagram" title="Diagramas" desc=${html`Con draw.io, guardados en <code>diagrams/</code> como <code>.drawio.svg</code>: una imagen que se ve en un README y que se vuelve a abrir aquí para cambiarla.`}
        actions=${html`<${Menu} size="sm" label=${local ? 'draw.io local' : 'diagrams.net'} icon="settings" items=${() => [
          { title: 'Dónde se abre draw.io' },
          { label: 'diagrams.net', hint: 'Se carga de internet; los diagramas no salen de tu equipo', checked: !local, run: () => setServer(DRAWIO_ONLINE) },
          { label: 'En este ordenador…', hint: 'docker run -p 8080:8080 jgraph/drawio', checked: local, run: () => form({ title: 'draw.io en este ordenador', icon: 'server', intro: 'Para no depender de internet, arranca draw.io con Docker (docker run -d -p 8080:8080 jgraph/drawio) y pon aquí su dirección.', fields: [{ name: 'url', label: 'Dirección', value: local ? server : 'http://localhost:8080', mono: true, required: true }], onSubmit: (v) => setServer(v.url.trim().replace(/\/+$/, '')) }) },
        ]} /><${Btn} size="sm" kind="primary" icon="plus" onClick=${create}>Nuevo diagrama<//>`}>
      ${list.length === 0 ? html`<${Empty} small icon="diagram" title="Sin diagramas" actions=${html`<${Btn} size="sm" icon="plus" onClick=${create}>Crear el primero<//>`}>Arquitectura, flujos, modelos de datos… La IA también puede dibujarlos con el MCP de draw.io del Marketplace.<//>`
      : html`<ul class="md-grid diagrams">${list.map((it) => html`<li key=${it.path} class="md-item k-diagram">
          <button type="button" class="md-thumb" title=${`Abrir ${it.name} en draw.io`} onClick=${() => openDiagram(it)}><${Thumb} p=${p} it=${it} /></button>
          <div class="md-meta"><b>${stem(it.name)}</b><small>${it.name.endsWith('.svg') ? 'SVG con el diagrama' : 'Sin guardar todavía'} · ${ago(new Date(it.modified).toISOString())}</small></div>
          <${Menu} size="sm" kind="ghost" class="md-menu" title=${`Más opciones de ${it.name}`} items=${() => [
            { label: 'Abrir en draw.io', icon: 'edit', run: () => openDiagram(it) },
            { label: 'Copiar en Markdown', icon: 'docs', run: () => copy(`![${stem(it.name)}](${it.path})`, 'Markdown copiado') },
            { label: 'Copiar la ruta', icon: 'copy', run: () => copy(it.path, 'Ruta copiada') },
            '-', { label: 'Borrar', icon: 'trash', danger: true, run: async () => { if (await confirm({ title: `¿Borrar ${it.name}?`, yes: 'Borrar', danger: true })) { await p.api.del(`/media?path=${encodeURIComponent(it.path)}`); await st.reload(); } } },
          ]} />
        </li>`)}</ul>`}
    <//>`;
}

/* ---------- herramientas ---------- */
function Tools({ act, go }) {
  const st = useLoad(() => get('/api/hub/tools'), []);
  const mine = st.data?.tools.filter((t) => t.group === 'media') || [];
  return html`<div class="md-tools-grid">
    <${Card} icon="camera" title="En el navegador" desc="Sin instalar nada, desde esta página.">
      <ul class="rows">
        <li><${Icon} name="camera" /><div class="grow"><b>Capturar la pantalla</b><small>Una pantalla, una ventana o una pestaña, con espera para preparar lo que quieres enseñar. Luego, flechas, texto, difuminar y recortar.</small></div><${Btn} size="sm" onClick=${() => act.capture(0)}>Capturar<//></li>
        <li><${Icon} name="copy" /><div class="grow"><b>Pegar una imagen</b><small>Ctrl+V en esta página, o desde el portapapeles.</small></div><${Btn} size="sm" onClick=${act.pasteImage}>Pegar<//></li>
        <li><${Icon} name="refresh" /><div class="grow"><b>Convertir y comprimir</b><small>A WebP, JPG o PNG, con otro tamaño y calidad, y sin metadatos. En el menú de cada imagen.</small></div><${Btn} size="sm" onClick=${() => go('')}>Ir a la galería<//></li>
        <li><${Icon} name="diagram" /><div class="grow"><b>Diagramas</b><small>draw.io, guardados en el proyecto.</small></div><${Btn} size="sm" onClick=${() => go('diagramas')}>Abrir<//></li>
      </ul>
    <//>
    <${Card} icon="tool" title="Programas para este ordenador" desc="Se instalan y actualizan desde Herramientas." actions=${html`<${Btn} size="sm" href="/services/catalogo" iconEnd="right">Herramientas<//>`}>
      <${Loaded} from=${st} rows=${2} height=${48}>${() => html`<ul class="rows">${mine.map((t) => html`<li key=${t.id}><${Icon} name=${t.id === 'upscayl' ? 'image' : 'camera'} /><div class="grow"><b>${t.name}</b><small>${t.about}</small></div>${t.installed ? html`<${Tag} kind="ok" icon="check">instalado<//>` : html`<${Btn} size="sm" href="/services/catalogo">Instalar<//>`}</li>`)}</ul>`}<//>
    <//>
  </div>`;
}

export function media({ p, route }) {
  const tab = ['diagramas', 'herramientas'].includes(route.sub[0]) ? route.sub[0] : 'galeria';
  const st = useLoad(() => p.api.get('/media'), [p.id]);
  const act = useMediaActions(p, st);
  const { data: h } = hub.use();
  const server = h?.settings?.drawioUrl || DRAWIO_ONLINE;
  const setServer = (drawioUrl) => attempt(() => saveSettings({ drawioUrl }), 'Guardado');
  const openDiagram = (it) => open(DrawioEditor, { p, item: it, server, onSaved: () => void st.reload() }).then(() => st.reload());
  const file = useRef();
  // Pegar una imagen con Ctrl+V en cualquier parte de la página la abre en el editor.
  useEffect(() => {
    const onPaste = (e) => {
      if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
      const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); void toDataUrl(f).then((d) => act.annotate(d, 'pegada')); }
    };
    addEventListener('paste', onPaste);
    return () => removeEventListener('paste', onPaste);
  }, [p.id]);
  const counts = st.data ? { all: st.data.items.filter((x) => x.kind !== 'diagram').length, diagrams: st.data.items.filter((x) => x.kind === 'diagram').length } : {};
  return html`<div class="page wide">
    <${PageHead} title="Medios" icon="media" desc="Capturas, imágenes, vídeos y diagramas del proyecto, en media/ y diagrams/ con su git.">
      <input id="md-file" ref=${file} type="file" multiple hidden accept="image/*,video/*,audio/*" onChange=${(e) => { void act.upload(e.target.files); e.target.value = ''; }} />
      <${Btn} icon="upload" onClick=${() => file.current.click()}>Subir<//>
      <${Menu} label="Capturar" icon="camera" kind="primary" items=${() => [
        { label: 'Ahora', icon: 'camera', hint: 'Eliges pantalla, ventana o pestaña', run: () => act.capture(0) },
        { label: 'En 3 segundos', icon: 'clock', run: () => act.capture(3) },
        { label: 'En 5 segundos', icon: 'clock', run: () => act.capture(5) },
        '-', { label: 'Pegar del portapapeles', icon: 'copy', hint: 'o Ctrl+V en la página', run: act.pasteImage },
      ]} />
    <//>
    <${Tabs} value=${tab} href=${(id) => href('media', id === 'galeria' ? '' : id)} tabs=${[{ id: 'galeria', name: 'Galería', icon: 'image', count: counts.all }, { id: 'diagramas', name: 'Diagramas', icon: 'diagram', count: counts.diagrams }, { id: 'herramientas', name: 'Herramientas', icon: 'tool' }]} />
    <${Loaded} from=${st} rows=${2} height=${180}>${() => tab === 'diagramas' ? html`<${Diagrams} p=${p} st=${st} openDiagram=${openDiagram} server=${server} setServer=${setServer} />`
      : tab === 'herramientas' ? html`<${Tools} act=${act} go=${(t) => navigate(href('media', t))} />`
      : html`<${Gallery} p=${p} st=${st} act=${act} openDiagram=${openDiagram} />`}<//>
  </div>`;
}
