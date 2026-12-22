// Catálogo: las piezas probadas del proyecto (interfaz, snippets, apps base y plantillas de documentos), con sus
// variantes, versiones y los sitios donde se usan. Lo mismo que ve la IA con catalog_search y catalog_use.
import { html, cx, copy, matches, plural, store, useEffect, useState } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Copy, Dialog, Empty, Field, Loaded, Menu, Note, PageHead, Search, Tabs, Tag, attempt, confirm, form, open, runDialog, toast, useLoad } from '../ui.js';
import { changed, href, openFolder } from '../state.js';
import { navigate } from '../router.js';
import { newAppDialog } from '../dialogs.js';
import { CodeArea } from '../codearea.js';
import { Diff } from '../diff.js';
import { Frame } from '../pieces.js';
import { Markdown } from '../md.js';
import { Tickets } from '../tickets.js';
import { RemoteButton } from '../remotes.js';
import { ChangelogView } from '../app-changelog.js';
import { Row, byName, useList } from '../list.js';

const KIND = {
  component: { name: 'Interfaz', one: 'elemento de interfaz', icon: 'cube', what: 'Elementos de interfaz con vista previa, para no rehacer botones, tablas o diálogos en cada app.' },
  snippet: { name: 'Snippets', one: 'snippet', icon: 'code', what: 'Funciones pequeñas y probadas.' },
  app: { name: 'Apps base', one: 'app base', icon: 'repo', what: 'Puntos de partida completos, con tests y listos para arrancar.' },
  document: { name: 'Documentos', one: 'plantilla de documento', icon: 'scroll', what: 'Plantillas para decisiones, propuestas, actas, incidentes… en la documentación o en el notebook.' },
};
const pieceHref = (x) => href('catalog', [x.kind, x.name]);
const Origin = ({ x }) => (x.origin === 'catalog' ? html`<${Tag} kind="ok" title="Está en el catálogo del proyecto: puedes cambiarla y publicar versiones">del proyecto<//>` : html`<${Tag} title="De un marketplace: para cambiarla, haz una copia propia">${x.origin === 'builtin' ? 'Necodemicon' : x.origin === 'local' ? 'propia, sin versiones' : x.origin}<//>`);

/* ---------- vista previa ---------- */
const previewUrl = (p, x, file) => p.api.w.url(`/components/${enc(x.name)}/preview/${String(file).split('/').map(enc).join('/')}`);
const Preview = ({ p, x, story = 0, tick = 0, ...rest }) => html`<${Frame} key=${`${x.name}/${story}/${tick}`} live=${x.stories.length > 0} src=${previewUrl(p, x, x.stories.length ? `__${story}.html` : x.preview)} ...${rest} />`;
const SIZES = [['', 'Ancho', 'Todo el ancho'], ['768px', 'Tableta', '768 píxeles'], ['375px', 'Móvil', '375 píxeles']];
function Stage({ p, x }) {
  const [story, setStory] = useState(0), [size, setSize] = useState(''), [tick, setTick] = useState(0), [attrs, setAttrs] = useState({});
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme !== 'light');
  const s = x.stories[story], set = (k, v) => setAttrs((a) => ({ ...a, [k]: v }));
  const value = (c) => (c.name in attrs ? attrs[c.name] : c.default ?? (c.type === 'boolean' ? false : ''));
  return html`<section class="cat-stage" aria-label="Vista previa">
    <div class="cat-bar">
      ${x.stories.length > 1 && html`<div class="chips" role="radiogroup" aria-label="Variantes">${x.stories.map((v, i) => html`<button key=${v.name} type="button" role="radio" aria-checked=${i === story} onClick=${() => { setStory(i); setAttrs({}); }}>${v.name}</button>`)}</div>`}
      <span class="grow" />
      <div class="seg" role="radiogroup" aria-label="Ancho">${SIZES.map(([w, name, hint]) => html`<button key=${w} type="button" role="radio" aria-checked=${size === w} title=${hint} onClick=${() => setSize(w)}>${name}</button>`)}</div>
      ${x.stories.length > 0 && html`<${Btn} size="sm" icon=${dark ? 'moon' : 'sun'} title=${dark ? 'Verlo en claro' : 'Verlo en oscuro'} aria-label="Cambiar el fondo" onClick=${() => setDark(!dark)} />`}
      <${Btn} size="sm" icon="refresh" title="Volver a cargar" aria-label="Volver a cargar" onClick=${() => { setAttrs({}); setTick(tick + 1); }} />
    </div>
    <div class=${cx('cat-frame', dark && x.stories.length > 0 && 'dark')}><div style=${size ? `width:${size};max-width:100%` : 'width:100%'}><${Preview} p=${p} x=${x} story=${story} dark=${dark} attrs=${attrs} tick=${tick} title=${`Vista previa de ${x.name}`} /></div></div>
    ${s?.description && html`<p class="muted small cat-note">${s.description}</p>`}
    ${x.controls?.length > 0 && html`<div class="cat-controls"><h3 class="sub">Pruébalo</h3><div class="cat-fields">${x.controls.map((c) => html`<${Field} key=${c.name} f=${{ name: c.name, label: c.label, optional: false, type: c.type === 'boolean' ? 'checkbox' : c.type, options: c.options }} value=${value(c)} set=${(v) => set(c.name, v)} values=${attrs} />`)}</div></div>`}
  </section>`;
}

/* ---------- probar ---------- */
const tests = store({ map: {} });
const testKey = (p, n) => `${p.id}/${p.ws}/${n}`;
const runTests = (p, names) => runDialog({ title: names.length > 1 ? 'Probar todo el catálogo' : `Probar ${names[0]}`, icon: 'flask', okText: 'Todo pasa', failText: 'Hay tests que fallan', run: async (onLine) => {
  let ok = true;
  for (const n of names) {
    if (names.length > 1) onLine({ stream: 'info', line: `▸ ${n}` });
    const r = await p.api.w.stream(`/components/${enc(n)}/test`, {}, onLine).catch((e) => ({ ok: false, error: e.message }));
    tests.set((s) => ({ map: { ...s.map, [testKey(p, n)]: !!r.ok } }));
    if (r.error) onLine({ stream: 'error', line: r.error });
    ok &&= !!r.ok;
  }
  return { ok };
} });
const TestTag = ({ p, x }) => { const t = tests.use().map[testKey(p, x.name)]; return !x.test ? html`<${Tag}>sin test<//>` : t === undefined ? html`<${Tag} icon="flask">con test<//>` : t ? html`<${Tag} kind="ok" icon="check">test en verde<//>` : html`<${Tag} kind="danger" icon="x">test en rojo<//>`; };

/* ---------- diálogos ---------- */
const newPiece = (p, kind) => form({
  title: 'Nueva pieza', icon: 'plus', width: 620, submit: 'Crear', intro: 'Se crea en catalog/, con un ejemplo que funciona para que lo cambies, y se publica como 1.0.0.',
  fields: (v) => [
    { name: 'kind', label: 'Qué es', type: 'choice', value: kind, options: Object.entries(KIND).map(([value, k]) => ({ value, label: k.name, hint: { component: 'Con vista previa', snippet: 'Una función con su test', app: 'Un proyecto de partida', document: 'Un Markdown con huecos' }[value], icon: k.icon })) },
    { name: 'name', label: 'Nombre', required: true, mono: true, placeholder: { component: 'selector-fecha', snippet: 'formato-moneda', app: 'api-interna', document: 'informe-mensual' }[v.kind || kind], hint: 'Minúsculas, números y guiones' },
    { name: 'description', label: 'Qué hace y cuándo usarla', required: true, hint: 'La IA lee esta frase para decidir si le sirve' },
  ],
  onSubmit: async (v) => { const r = await p.api.w.post('/catalog/piece', v); await changed(`${v.name} creada`); return { ...r, kind: v.kind, name: v.name }; },
}).then((r) => r?.name && navigate(pieceHref(r)));

/** Elegir ficheros del código del proyecto (buscando) y guardarlos como una pieza. */
function Harvest({ p, close }) {
  const st = useLoad(() => p.api.w.get('/catalog/places'), [p.id, p.ws]);
  const [q, setQ] = useState(''), [files, setFiles] = useState([]), [v, setV] = useState({ type: 'component' }), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const set = (k) => (x) => { setError(null); setV((s) => ({ ...s, [k]: x })); };
  const toggle = (f) => { setError(null); setFiles((l) => (l.includes(f) ? l.filter((x) => x !== f) : [...l, f])); if (!v.name && !files.length) set('name')(f.split('/').pop().replace(/\.(test|spec)?\.?[^.]+$/, '').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')); };
  const save = async () => {
    if (!files.length) { setError('Elige al menos un fichero'); return; }
    if (!v.name) { setError('Ponle un nombre'); return; }
    setBusy(true);
    try { const r = await p.api.w.post('/catalog/harvest', { ...v, files }); await changed(`${v.name} guardada en el catálogo`); close({ ...r, name: v.name, kind: v.type }); } catch (e) { setError(e.message); setBusy(false); }
  };
  const field = (f) => html`<${Field} key=${f.name} f=${f} value=${v[f.name]} set=${set(f.name)} values=${v} />`;
  return html`<${Dialog} title="Guardar código en el catálogo" icon="cube" width=${720} onClose=${() => !busy && close()} foot=${html`<span class="muted small">${files.length ? plural(files.length, 'fichero') : ''}</span><span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" busy=${busy} onClick=${save}>Guardar<//>`}>
    <p class="intro">Elige los ficheros de algo que ya funciona (con su test, si lo tiene). Se copian al catálogo, y el original queda enlazado para recibir las mejoras.</p>
    <${Loaded} from=${st} rows=${4} height=${34}>${(d) => {
      const found = d.files.filter((f) => matches(q, f)), list = [...files, ...found.filter((f) => !files.includes(f))].slice(0, 80);
      return html`<div class="cat-pick"><${Search} value=${q} onChange=${setQ} placeholder="Buscar un fichero…" autofocus />
        ${!d.files.length ? html`<p class="muted pad">Este proyecto todavía no tiene código en sus apps.</p>` : html`<ul>${list.map((f) => html`<li key=${f}><label><input type="checkbox" checked=${files.includes(f)} onChange=${() => toggle(f)} /><span class="mono">${f.split('/').slice(0, -1).join('/')}/<b>${f.split('/').pop()}</b></span></label></li>`)}${found.length > 80 && html`<li class="muted small pad">y ${found.length - 80} más: escribe algo para acotar</li>`}${!list.length && html`<li class="muted small pad">Ningún fichero coincide</li>`}</ul>`}</div>`;
    }}<//>
    <div class="cat-two">${field({ name: 'name', label: 'Nombre', required: true, mono: true, placeholder: 'selector-fecha' })}${field({ name: 'type', label: 'Tipo', type: 'select', options: [{ value: 'component', label: 'Interfaz' }, { value: 'snippet', label: 'Snippet' }] })}</div>
    ${field({ name: 'description', label: 'Qué hace y cuándo usarla', hint: 'La IA lee esta frase para decidir si le sirve' })}
    ${error && html`<${Note} kind="error">${error}<//>`}
  <//>`;
}

export async function usePiece(p, x, reload) {
  if (x.kind === 'app') { const r = await newAppDialog({ how: 'template', template: x.name }); if (r) void navigate(href('workspace', r.name)); return; }
  if (x.kind === 'document') { await newDocument(p, x); return; }
  const places = await p.api.w.get('/catalog/places').catch(() => ({ dirs: [] }));
  const r = await form({
    title: `Usar ${x.name}`, icon: 'download', submit: 'Copiar aquí', intro: `Copia ${x.files.join(', ')}. El código pasa a ser tuyo; queda apuntado para poder actualizarlo cuando mejore.`,
    fields: [{ name: 'dest', label: 'Carpeta', required: true, mono: true, list: places.dirs, value: places.dirs.find((d) => /\/(components|ui|lib|utils)$/.test(d)) || places.dirs[0] || '', hint: 'Dentro del proyecto. Si no existe, se crea' }, { name: 'force', label: 'Sobrescribir si ya está', type: 'checkbox' }],
    onSubmit: (v) => p.api.w.post('/catalog/use', { name: x.name, dest: v.dest, force: v.force }),
  });
  if (!r) return;
  await reload();
  toast(`${x.name} copiada en ${r.dest}`, 'ok', r.usage && { label: 'Copiar el ejemplo de uso', run: () => copy(r.usage) });
}
const newDocument = (p, x) => form({
  title: x.title, icon: 'scroll', width: 600, submit: 'Crear', intro: x.description,
  fields: [{ name: 'title', label: 'Título', required: true, placeholder: { reunion: 'Seguimiento semanal', incidente: 'Caída del pago con tarjeta', rfc: 'Pagos con Bizum' }[x.name] || '' },
    ...x.variables.map((f) => ({ name: `var:${f.name}`, label: f.description || f.name, value: f.default ?? '', required: !!f.required })),
    { name: 'to', label: 'Dónde', type: 'choice', options: [{ value: 'docs', label: 'En la documentación', hint: x.dest.replace(/\{\{[^}]*titulo[^}]*\}\}/g, '…').replace(/\{\{[^}]*fecha[^}]*\}\}/g, 'fecha'), icon: 'docs' }, { value: 'notebook', label: 'En el notebook', hint: 'Una página nueva', icon: 'notebook' }] }],
  onSubmit: (v) => p.api.w.post('/catalog/document', { name: x.name, title: v.title, to: v.to, vars: Object.fromEntries(Object.entries(v).filter(([k]) => k.startsWith('var:')).map(([k, y]) => [k.slice(4), y])) }),
}).then((r) => { if (!r) return; toast(`Creado ${r.page || r.path}`); if (r.page) void navigate(href('notebook', r.page.split('/'))); else if (/^docs\//.test(r.path)) void navigate(href('docs', r.path.slice(5).split('/'))); });

const publish = (p, x, reload) => form({
  title: `Publicar ${x.name}`, icon: 'tag', submit: 'Publicar versión', intro: `Ahora está en la ${x.version}.${x.unreleased?.length ? ` Ha cambiado: ${x.unreleased.join(', ')}.` : ''}`,
  fields: [{ name: 'level', label: 'Qué clase de cambio es', type: 'choice', options: [['patch', 'Un arreglo', 'Se usa igual'], ['minor', 'Algo nuevo', 'Lo de antes sigue funcionando'], ['major', 'Rompe algo', 'Hay que cambiar el código que la usa']].map(([value, label, hint]) => ({ value, label, hint: `${next(x.version, value)} · ${hint}` })) },
    { name: 'notes', label: 'Qué ha cambiado', type: 'textarea', rows: 4, required: true, placeholder: 'Una línea por cambio', hint: 'Va a su CHANGELOG: es lo que leerá quien la use' }],
  onSubmit: async (v) => { const r = await p.api.w.post('/catalog/release', { id: x.id, ...v }); await reload(); await changed(`${x.name} ${r.version} publicada`); return r; },
});
const next = (v, level) => { const [a, b, c] = v.split('.').map((n) => Number(n) || 0); return level === 'major' ? `${a + 1}.0.0` : level === 'minor' ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`; };

/** Ver qué cambia en una copia antes de actualizarla. */
function UpdateDialog({ p, u, close }) {
  const [replace, setReplace] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(null);
  const st = useLoad(() => p.api.w.get(`/catalog/uses/${enc(u.id)}/update${replace ? '?replace=1' : ''}`), [u.id, replace]);
  const d = st.data;
  const apply = async () => { setBusy(true); try { const r = await p.api.w.post(`/catalog/uses/${enc(u.id)}/update`, { replace, conflicts: true }); close(r); } catch (e) { setError(e.message); setBusy(false); } };
  return html`<${Dialog} title=${`Actualizar ${u.name}`} icon="refresh" width=${860} onClose=${() => !busy && close()} foot=${html`<span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" busy=${busy} disabled=${!d} onClick=${apply}>${d?.conflicts ? 'Hacer merge y dejar los conflictos marcados' : `Actualizar a la ${d?.to || u.latest}`}<//>`}>
    <p class="intro"><code>${u.dest}</code> · de la ${u.version} a la ${u.latest}</p>
    ${u.modified.length > 0 && html`<div class="choices" role="radiogroup" aria-label="Qué hacer con tus cambios">${[[false, 'Conservar mis cambios', 'Merge con los de la versión nueva'], [true, 'Descartar mis cambios', 'Queda igual que en el catálogo']].map(([val, l, h]) => html`<button key=${l} type="button" role="radio" class="choice" aria-checked=${replace === val} onClick=${() => setReplace(val)}><span><strong>${l}</strong><small>${h}</small></span></button>`)}</div>`}
    <${Loaded} from=${st} rows=${2} height=${120}>${(x) => html`
      ${x.conflicts > 0 && html`<${Note} kind="warn" title=${x.conflicts === 1 ? 'Un cambio tuyo choca con la versión nueva.' : `${x.conflicts} cambios tuyos chocan con la versión nueva.`}>Se dejan los dos marcados en el fichero, como en un conflicto de git, para que elijas.<//>`}
      ${x.leftovers.length > 0 && html`<${Note} kind="info">Ya no son de la pieza y se quedan donde están: ${x.leftovers.join(', ')}.<//>`}
      ${x.diff ? html`<${Diff} text=${x.diff} />` : html`<p class="muted">Tu copia ya es igual: solo se apunta la versión nueva.</p>`}`}<//>
    ${error && html`<${Note} kind="error">${error}<//>`}
  <//>`;
}

/* ---------- en uso ---------- */
function UseRow({ p, u, reload, withName }) {
  const update = async () => { const r = await open(UpdateDialog, { p, u }); if (!r) return; await reload(); toast(r.conflicts ? `Actualizada, con ${plural(r.conflicts, 'choque')} por resolver en ${r.dest}` : `${r.name} ya está en la ${r.version}`, r.conflicts ? 'info' : 'ok'); };
  const forget = async () => { if (await confirm({ title: `¿Dejar de seguir ${u.name} en ${u.dest}?`, text: 'El código se queda como está. Ya no se avisará de sus versiones nuevas.', yes: 'Dejar de seguir' })) { await attempt(() => p.api.w.del(`/catalog/uses/${enc(u.id)}`)); await reload(); } };
  return html`<li><${Icon} name=${withName ? 'cube' : 'folder'} class=${u.outdated ? 'warn' : ''} /><div class="grow"><b class=${withName ? '' : 'mono'}>${withName ? html`<a href=${href('catalog', ['component', u.name])}>${u.name}</a>` : u.dest}</b><small>${withName && html`<span class="mono">${u.dest}</span> · `}versión ${u.version}${u.date ? ` · desde el ${u.date}` : ''}</small></div>
    <span class="cat-tags">${u.modified.length > 0 && html`<${Tag} title=${u.modified.join(', ')}>con cambios tuyos<//>`}${u.missing.length > 0 && html`<${Tag} kind="warn" title=${u.missing.join(', ')}>${u.missing.length === u.files.length ? 'ya no está' : plural(u.missing.length, 'fichero menos', 'ficheros menos')}<//>`}${u.gone ? html`<${Tag} kind="warn">fuera del catálogo<//>` : !u.outdated && html`<${Tag} kind="ok" icon="check">al día<//>`}</span>
    ${u.outdated && html`<${Btn} size="sm" kind="primary" onClick=${update}>Actualizar<//>`}
    <${Menu} title=${`Opciones de ${u.name} en ${u.dest}`} items=${[{ label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(u.dest) }, '-', { label: 'Dejar de seguir', hint: 'El código se queda', icon: 'eyeOff', run: forget }]} /></li>`;
}

/* ---------- ficha ---------- */
function CodeTab({ p, x, file, reload }) {
  const st = useLoad(() => p.api.w.get(`/components/${enc(x.name)}/file?path=${enc(file)}`), [x.name, file]);
  const [text, setText] = useState(null), dirty = text !== null && text !== st.data?.content;
  useEffect(() => setText(null), [file]);
  const save = () => attempt(async () => { await p.api.w.put('/catalog/file', { id: x.id, path: file, text }); await st.reload(); setText(null); await reload(); }, 'Guardado');
  return html`<${Loaded} from=${st} rows=${1} height=${240}>${(f) => (x.editable ? html`<div class="cat-edit" onKeyDown=${(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (dirty) void save(); } }}>
      <${CodeArea} value=${text ?? f.content} onChange=${setText} label=${`Código de ${file}`} />
      <div class="cat-save"><span class="muted small grow">${dirty ? 'Sin guardar' : 'Los cambios se ven en la vista previa al guardar y volver a cargarla.'}</span>${dirty && html`<${Btn} size="sm" kind="ghost" onClick=${() => setText(null)}>Deshacer<//>`}<${Btn} size="sm" kind="primary" disabled=${!dirty} onClick=${save}>Guardar<//></div></div>`
    : html`<div class="code-box"><${Copy} text=${f.content} label="Copiar el código" /><pre class="code"><code>${f.content}</code></pre></div>`)}<//>`;
}
function CardTab({ p, x, reload }) {
  const st = useLoad(() => p.api.w.get(`/catalog/card?id=${enc(x.id)}`), [x.id]);
  const [text, setText] = useState(null), dirty = text !== null && text !== st.data?.text;
  const save = () => attempt(async () => { await p.api.w.put('/catalog/card', { id: x.id, text }); await st.reload(); setText(null); await reload(); await changed(); }, 'Guardado');
  return html`<${Loaded} from=${st} rows=${1} height=${240}>${(f) => html`<div class="cat-edit"><p class="muted small mono">${f.path}</p><${CodeArea} value=${text ?? f.text} onChange=${setText} label="Ficha de la pieza" /><div class="cat-save"><span class="grow" />${dirty && html`<${Btn} size="sm" kind="ghost" onClick=${() => setText(null)}>Deshacer<//>`}<${Btn} size="sm" kind="primary" disabled=${!dirty} onClick=${save}>Guardar<//></div></div>`}<//>`;
}
const designEmbed = (url) => { try { const u = new URL(url); if (/(^|\.)figma\.com$/.test(u.hostname)) return `https://www.figma.com/embed?embed_host=necodemicon&url=${encodeURIComponent(url)}`; if (/(^|\.)penpot\.app$/.test(u.hostname)) return url; } catch { /* no es una dirección */ } return null; };

function Detail({ p, kind, name, reloadAll }) {
  const id = `${kind === 'snippet' ? 'component' : kind}:${name}`, st = useLoad(() => p.api.w.get(`/catalog/piece?id=${enc(id)}`), [id, p.id, p.ws, p.version]);
  const [tab, setTab] = useState(null);
  useEffect(() => setTab(null), [id]);
  const reload = async () => { await st.reload(); await reloadAll(); };
  return html`<${Loaded} from=${st} rows=${2} height=${220}>${(x) => {
    const own = async () => { await attempt(() => p.api.w.post('/catalog/adopt', { id: x.id }), 'Ya está en tu catálogo: puedes cambiarla'); await changed(); await reload(); };
    const drop = async () => { if (await confirm({ title: `¿Eliminar ${x.name} del catálogo?`, text: `${x.usages.length ? `Se usa en ${plural(x.usages.length, 'sitio')}: ese código no se toca, pero no recibirá más mejoras. ` : ''}Se puede recuperar desde el git de catalog/.`, yes: 'Eliminar', danger: true })) { await attempt(() => p.api.w.del(`/catalog/piece?id=${enc(x.id)}`), 'Eliminada'); await changed(); await reloadAll(); void navigate(href('catalog', x.kind)); } };
    const comp = id.startsWith('component:'), code = comp ? [...new Set([...x.files, ...x.all.filter((f) => f !== x.preview)])] : [], embed = x.design && designEmbed(x.design);
    const tabs = [x.usage && { id: 'use', name: 'Cómo se usa', icon: 'play' }, x.kind === 'document' && { id: 'doc', name: 'Plantilla', icon: 'eye' }, comp && { id: 'code', name: 'Código', icon: 'code' }, embed && { id: 'design', name: 'Diseño', icon: 'layers' }, comp && { id: 'uses', name: 'En uso', icon: 'folder', count: x.usages.length }, x.history?.versions.length > 0 && { id: 'log', name: 'Changelog', icon: 'history', count: x.history.versions.filter((v) => !v.unreleased).length }, x.editable && { id: 'card', name: x.kind === 'document' ? 'Editar' : 'Ficha', icon: 'edit' }].filter(Boolean);
    const now = tabs.some((t) => t.id === tab) ? tab : tabs[0]?.id, dirty = x.unreleased?.length > 0;
    return html`<article class="cat-detail">
      <header class="detail-head"><a class="icon-btn" href=${href('catalog', x.kind)} aria-label="Volver al catálogo"><${Icon} name="left" /></a><span class="page-icon"><${Icon} name=${KIND[x.kind].icon} size=${20} /></span>
        <div class="grow"><h2>${x.title || x.name} <small class="cat-version">${x.version}</small></h2><div class="facts"><${Origin} x=${x} />${x.stack.map((s) => html`<${Tag} key=${s}>${s}<//>`)}${comp && html`<${TestTag} p=${p} x=${x} />`}</div></div>
        <div class="actions">${comp && x.test && html`<${Btn} icon="flask" onClick=${() => runTests(p, [x.name])}>Probar<//>`}<${Tickets} p=${p} refId=${`piece:${x.id}`} about=${x.title || x.name} />
          <${Btn} kind="primary" icon=${x.kind === 'app' || x.kind === 'document' ? 'plus' : 'download'} onClick=${() => usePiece(p, x, reload)}>${{ app: 'Crear una app', document: 'Crear documento' }[x.kind] || 'Usar'}<//>
          <${Menu} title="Más opciones" items=${[!x.editable && { label: x.origin === 'local' ? 'Pasar al catálogo' : 'Hacer una copia propia', hint: 'Para cambiarla y darle versiones', icon: 'copy', run: own }, x.editable && { label: 'Publicar versión', icon: 'tag', run: () => publish(p, x, reload) }, x.editable && { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(x.kind === 'document' ? 'catalog/documents' : `catalog/${x.kind === 'app' ? 'apps' : 'components'}/${x.name}`) }, { label: 'Copiar para la IA', hint: x.id, icon: 'copy', run: () => copy(`Usa la pieza «${x.name}» del catálogo (${x.id})`) }, x.editable && '-', x.editable && { label: 'Eliminar', icon: 'trash', danger: true, run: drop }]} /></div>
      </header>
      <p class="lead">${x.description}</p>
      ${dirty && html`<${Note} kind="info" title="Hay cambios sin publicar." actions=${html`<${Btn} size="sm" kind="primary" icon="tag" onClick=${() => publish(p, x, reload)}>Publicar versión<//>`}>${x.unreleased.join(', ')}.<//>`}
      ${comp && (x.stories.length > 0 || x.preview) && html`<${Stage} key=${x.name} p=${p} x=${x} />`}
      ${tabs.length > 0 && html`<${Tabs} value=${now} onChange=${setTab} tabs=${tabs} />`}
      ${now === 'use' && html`<div class="code-box"><${Copy} text=${x.usage} label="Copiar el ejemplo" /><pre class="code"><code>${x.usage}</code></pre></div>`}
      ${now === 'code' && html`<${Files} p=${p} x=${x} files=${code} reload=${reload} />`}
      ${now === 'design' && html`<div class="cat-frame tall"><iframe title="Diseño" src=${embed} allow="fullscreen" /></div>`}
      ${now === 'uses' && (x.usages.length ? html`<ul class="rows wrap">${x.usages.map((u) => html`<${UseRow} key=${u.id} p=${p} u=${u} reload=${reload} />`)}</ul>` : html`<p class="muted">Todavía no se usa en ningún sitio del proyecto.</p>`)}
      ${now === 'log' && html`<${ChangelogView} data=${x.history} compact />`}
      ${now === 'doc' && html`<div class="card"><${Markdown} text=${x.body.replace(/\{\{\s*neco\.(\w+)[^}]*\}\}/g, '‹$1›')} /></div>`}
      ${now === 'card' && html`<${CardTab} key=${x.id} p=${p} x=${x} reload=${reload} />`}
      ${x.kind === 'app' && html`<dl class="dl">${x.variables.length > 0 && html`<div><dt>Pregunta</dt><dd>${x.variables.map((v) => v.description || v.name).join(' · ')}</dd></div>`}${x.after.length > 0 && html`<div><dt>Después</dt><dd><code>${x.after.join(' && ')}</code></dd></div>`}${x.notes && html`<div><dt>Para empezar</dt><dd>${x.notes}</dd></div>`}</dl>`}
      ${x.design && !embed && html`<p><a href=${x.design} target="_blank" rel="noopener noreferrer">Ver el diseño</a></p>`}
    </article>`;
  }}<//>`;
}
function Files({ p, x, files, reload }) {
  const [f, setF] = useState(files[0]);
  const now = files.includes(f) ? f : files[0];
  return html`<div class="cat-files">${files.length > 1 && html`<div class="chips" role="radiogroup" aria-label="Fichero">${files.map((n) => html`<button key=${n} type="button" role="radio" class="mono" aria-checked=${n === now} onClick=${() => setF(n)}>${n}</button>`)}</div>`}<${CodeTab} key=${now} p=${p} x=${x} file=${now} reload=${reload} /></div>`;
}

/* ---------- galería ---------- */
function PieceCard({ p, x, reload }) {
  const visual = x.kind === 'component', light = document.documentElement.dataset.theme === 'light';
  return html`<article class=${cx('comp', !visual && 'plain')}>
    ${visual && html`<div class=${cx('comp-view', !light && x.stories.length > 0 && 'dark')}>${x.stories.length || x.preview ? html`<${Preview} p=${p} x=${x} story=${0} dark=${!light} loading="lazy" scrolling="no" tabindex="-1" title=${`Vista previa de ${x.name}`} />` : html`<span class="comp-none"><${Icon} name="cube" size=${26} />Sin vista previa</span>`}</div>`}
    <div class="comp-body"><h3>${!visual && html`<${Icon} name=${KIND[x.kind].icon} size=${17} />`}<a href=${pieceHref(x)}>${x.title || x.name}</a><small class="cat-version">${x.version}</small></h3><p>${x.description}</p>
      <div class="facts"><${Origin} x=${x} />${x.outdated > 0 ? html`<${Tag} kind="warn">${plural(x.outdated, 'copia por actualizar', 'copias por actualizar')}<//>` : x.uses > 0 && html`<${Tag} icon="check">en uso<//>`}${!visual && x.stack.slice(0, 3).map((s) => html`<${Tag} key=${s}>${s}<//>`)}</div></div>
    ${!visual && html`<footer><${Btn} size="sm" icon=${x.kind === 'snippet' ? 'download' : 'plus'} onClick=${() => usePiece(p, x, reload)}>${{ snippet: 'Usar', app: 'Crear una app', document: 'Crear documento' }[x.kind]}<//></footer>`}
  </article>`;
}

function PieceRow({ p, x, reload }) {
  return html`<${Row} icon=${KIND[x.kind].icon} title=${x.title || x.name} text=${x.description} href=${pieceHref(x)}
    meta=${html`<small class="cat-version">${x.version}</small>${x.stack.slice(0, 2).map((s) => html`<${Tag} key=${s}>${s}<//>`)}<${Origin} x=${x} />${x.outdated > 0 ? html`<${Tag} kind="warn">por actualizar<//>` : x.uses > 0 && html`<${Tag} icon="check">en uso<//>`}`}
    actions=${html`<${Btn} size="sm" icon=${['app', 'document'].includes(x.kind) ? 'plus' : 'download'} onClick=${() => usePiece(p, x, reload)}>${{ app: 'Crear', document: 'Crear' }[x.kind] || 'Usar'}<//>`} />`;
}
const usedState = (x) => (x.outdated > 0 ? ['used', 'outdated'] : x.uses > 0 ? 'used' : 'unused');
const PIECES = {
  noun: ['pieza', 'piezas'], views: true, text: (x) => [x.name, x.title, x.description, ...x.tags, ...x.stack],
  filters: [
    { id: 'stack', name: 'Tecnología', of: (x) => x.stack }, { id: 'tag', name: 'Etiqueta', of: (x) => x.tags },
    { id: 'origin', name: 'Origen', of: (x) => x.origin, label: (v) => ({ catalog: 'Del proyecto', builtin: 'Necodemicon', local: 'Propia, sin versiones' })[v] || v },
    { id: 'use', name: 'Uso', of: usedState, order: ['used', 'outdated', 'unused'], label: (v) => ({ used: 'En uso', outdated: 'Con copias por actualizar', unused: 'Sin usar' })[v] },
  ],
  sorts: [{ id: 'name', name: 'Nombre', cmp: byName((x) => x.title || x.name) }, { id: 'uses', name: 'Más usadas', cmp: (a, b) => (b.uses || 0) - (a.uses || 0) || byName((x) => x.title || x.name)(a, b) }, { id: 'own', name: 'Las del proyecto primero', cmp: (a, b) => (b.origin === 'catalog') - (a.origin === 'catalog') || byName((x) => x.title || x.name)(a, b) }],
};
const USES = {
  noun: ['copia', 'copias'], placeholder: 'Buscar por pieza o carpeta', text: (u) => [u.name, u.dest],
  filters: [{ id: 'state', name: 'Estado', of: (u) => [u.outdated ? 'outdated' : 'ok', u.modified.length > 0 && 'changed', u.missing.length > 0 && 'missing'].filter(Boolean), order: ['outdated', 'changed', 'missing', 'ok'], label: (v) => ({ outdated: 'Por actualizar', changed: 'Con cambios tuyos', missing: 'Faltan ficheros', ok: 'Al día' })[v] }, { id: 'piece', name: 'Pieza', of: (u) => u.name }],
  sorts: [{ id: 'out', name: 'Por actualizar primero', cmp: (a, b) => !!b.outdated - !!a.outdated || byName()(a, b) }, { id: 'name', name: 'Pieza', cmp: byName() }, { id: 'dest', name: 'Carpeta', cmp: byName((u) => u.dest) }],
};
function PiecesTab({ p, kind, items, outdated, testable, reload }) {
  const k = KIND[kind], comp = ['component', 'snippet'].includes(kind);
  const l = useList(`catalog-${kind}`, items, { ...PIECES, placeholder: `Buscar en ${k.name.toLowerCase()}`, extra: comp && html`${testable.length > 1 && html`<${Btn} icon="flask" onClick=${() => runTests(p, testable)}>Probar todas<//>`}<${Btn} kind="ghost" icon="store" href=${href('market', '', 'kind=components')}>Marketplace<//>` });
  return html`${l.bar}
    ${outdated > 0 && comp && html`<${Note} kind="info" title=${`${plural(outdated, 'copia tiene', 'copias tienen')} una versión nueva.`} actions=${html`<${Btn} size="sm" href=${href('catalog', 'uses')}>Ver cuáles<//>`} />`}
    ${l.empty ? l.none : l.view === 'rows' ? html`<ul class="lrows">${l.list.map((x) => html`<${PieceRow} key=${x.id} p=${p} x=${x} reload=${reload} />`)}</ul>` : html`<div class="gallery">${l.list.map((x) => html`<${PieceCard} key=${x.id} p=${p} x=${x} reload=${reload} />`)}</div>`}`;
}
function UsesTab({ p, uses, reload }) {
  const l = useList('catalog-uses', uses, USES);
  return html`${l.bar}${l.empty ? l.none : html`<ul class="rows wrap boxed">${l.list.map((u) => html`<${UseRow} key=${u.id} p=${p} u=${u} reload=${reload} withName />`)}</ul>`}`;
}

export function catalog({ route, p }) {
  const st = useLoad(() => p.api.w.get('/catalog'), [p.id, p.ws, p.version]);
  const kind = KIND[route.sub[0]] || route.sub[0] === 'uses' ? route.sub[0] : 'component', name = kind !== 'uses' && route.sub[1];
  const d = st.data, pieces = d?.pieces || [], uses = d?.uses || [], outdated = uses.filter((u) => u.outdated).length;
  const total = (k) => pieces.filter((x) => x.kind === k).length, testable = pieces.filter((x) => x.test).map((x) => x.name);
  const harvest = async () => { const r = await open(Harvest, { p }); if (r) { await st.reload(); void navigate(pieceHref(r)); } };
  if (name) return html`<div class="page wide"><${Detail} p=${p} kind=${kind} name=${name} reloadAll=${st.reload} /></div>`;
  return html`<div class="page wide">
    <${PageHead} title="Catálogo" icon="cube" desc="Lo que ya está hecho y probado, para no volver a escribirlo. La IA busca aquí antes de empezar de cero.">
      ${d?.exists && html`<${RemoteButton} p=${p} id="catalog" onSynced=${st.reload} />`}<${Btn} icon="download" title="Convierte código de una app en una pieza reutilizable" onClick=${harvest}>Guardar código<//><${Btn} kind="primary" icon="plus" onClick=${() => newPiece(p, KIND[kind] ? kind : 'component')}>Nueva pieza<//>
    <//>
    <${Tabs} value=${kind} href=${(k) => href('catalog', k)} tabs=${[...Object.entries(KIND).map(([id, k]) => ({ id, name: k.name, icon: k.icon, count: d ? total(id) : undefined })), { id: 'uses', name: 'En uso', icon: 'folder', count: d ? uses.length : undefined }]} />
    <${Loaded} from=${st} rows=${2} height=${220}>${() => {
      if (kind === 'uses') return !uses.length ? html`<${Empty} icon="folder" title="Todavía no se ha usado ninguna pieza" actions=${html`<${Btn} kind="primary" href=${href('catalog', 'component')}>Ver el catálogo<//>`}>Al usar una, aquí se ve dónde está, si le has hecho cambios y si hay una versión mejor.<//>`
        : html`<${UsesTab} p=${p} uses=${uses} reload=${st.reload} />`;
      const k = KIND[kind];
      if (!total(kind)) return html`<${Empty} icon=${k.icon} title=${`Sin ${k.name.toLowerCase()}`} actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => newPiece(p, kind)}>Nueva pieza<//>${['component', 'snippet'].includes(kind) && html`<${Btn} icon="store" href=${href('market', '', 'kind=components')}>Buscar en el marketplace<//>`}`}>${k.what}<//>`;
      return html`<${PiecesTab} key=${kind} p=${p} kind=${kind} items=${pieces.filter((x) => x.kind === kind)} outdated=${outdated} testable=${testable} reload=${st.reload} />`;
    }}<//>
  </div>`;
}
