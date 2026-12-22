// Pocket: la biblioteca de sitios web del proyecto, en pocket/ con su git. Carpetas, etiquetas, estado (por ver,
// explorando, visto, de referencia), valoración con medias estrellas, favoritos, papelera y estadísticas; vistas de
// tarjetas, lista, kanban (arrastrando entre estados) y compacta; importar y exportar marcadores del navegador.
import { html, useEffect, useMemo, useRef, useState, ago, cx, copy, plural, store$ } from '../lib.js';
import { Icon } from '../icons.js';
import { Btn, Dialog, Empty, Loaded, Menu, PageHead, Seg, Switch, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { href } from '../state.js';
import { navigate } from '../router.js';
import { RemoteButton } from '../remotes.js';
import { appSearch } from '../own-apps.js';
import { Photo } from '../people.js';

const STATUS = [['pending', 'Por ver', 'eye'], ['exploring', 'Explorando', 'search'], ['seen', 'Visto', 'check'], ['reference', 'De referencia', 'star']];
const STATUS_NAME = Object.fromEntries(STATUS.map(([id, name]) => [id, name]));
const SORTS = [['newest', 'Más recientes'], ['oldest', 'Más antiguos'], ['title', 'Nombre: A → Z'], ['rating', 'Mejor valorados'], ['visited', 'Última visita']];
const VIEWS = [['cards', 'Tarjetas', 'layers'], ['list', 'Lista', 'menu'], ['kanban', 'Kanban', 'board'], ['compact', 'Compacta', 'scroll']];
const imgUrl = (p, s, kind) => p.api.url(`/pocket/image?id=${encodeURIComponent(s.id)}&kind=${kind}`);
const dateOf = (iso) => (iso ? new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/* ---------- estrellas ---------- */
function Stars({ value = 0, onChange, size = 15 }) {
  const [hover, setHover] = useState(null);
  const show = hover ?? value;
  const pick = (e, i) => { const r = e.currentTarget.getBoundingClientRect(); return e.clientX - r.left < r.width / 2 ? i - 0.5 : i; };
  const ro = !onChange;
  return html`<span class=${cx('stars', ro && 'ro')} role=${ro ? 'img' : 'slider'} aria-label=${`Valoración: ${String(value).replace('.', ',')} de 5`} aria-valuemin=${ro ? undefined : 0} aria-valuemax=${ro ? undefined : 5} aria-valuenow=${ro ? undefined : value}
      tabindex=${ro ? undefined : 0} onMouseLeave=${() => setHover(null)}
      onKeyDown=${ro ? undefined : (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onChange(Math.min(5, value + 0.5)); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onChange(Math.max(0, value - 0.5)); } else if (e.key === '0' || e.key === 'Delete') onChange(0); }}>
    ${[1, 2, 3, 4, 5].map((i) => html`<span key=${i} class=${cx('star', show >= i ? 'full' : show >= i - 0.5 ? 'half' : '')} style=${`--sz:${size}px`}
        onMouseMove=${ro ? undefined : (e) => setHover(pick(e, i))} onClick=${ro ? undefined : (e) => onChange(pick(e, i) === value ? 0 : pick(e, i))}>★</span>`)}
  </span>`;
}

/* ---------- la ficha de un sitio ---------- */
function SiteForm({ close, p, site, folders, defaults = {}, onSaved }) {
  const [v, setV] = useState(() => ({ url: '', title: '', description: '', folder: '', status: 'pending', tags: '', rating: 0, favorite: false, image: null, icon: null, ...defaults, ...(site ? { ...site, tags: site.tags.join(', ') } : {}) }));
  const [busy, setBusy] = useState(false), [reading, setReading] = useState(false), [error, setError] = useState(null), [list, setList] = useState(folders);
  const set = (k, x) => { setError(null); setV((s) => ({ ...s, [k]: x })); };
  const read = async (force) => {
    if (!v.url.trim() || reading || (!force && v.title.trim())) return;
    setReading(true);
    try {
      const m = await p.api.post('/pocket/meta', { url: v.url });
      setV((s) => ({ ...s, url: m.url || s.url, title: force || !s.title ? m.title || s.title : s.title, description: force || !s.description ? m.description || s.description : s.description, image: m.image, icon: m.icon }));
    } catch (e) { if (force) setError(e.message); }
    setReading(false);
  };
  const newFolder = () => form({ title: 'Nueva carpeta', icon: 'folder', submit: 'Crear', fields: [{ name: 'name', label: 'Nombre', required: true, placeholder: 'Diseño', hint: 'Con «/» se crea dentro de otra: Diseño/Iconos' }], onSubmit: async (x) => { const r = await p.api.post('/pocket/folders', x); setList((l) => [...new Set([...l, r.folder])].sort()); set('folder', r.folder); } });
  const save = async (e) => {
    e?.preventDefault();
    if (busy) return;
    if (!v.url.trim()) { setError('Falta la dirección web'); return; }
    setBusy(true);
    try {
      const body = { ...v, private: canHide ? !!v.private : undefined };
      if (site?.private && !v.private && !(await confirm(SHARE))) { setBusy(false); return; }
      const r = site ? await p.api.put('/pocket/sites', { ...body, id: site.id }) : await p.api.post('/pocket/sites', body);
      toast(site ? 'Guardado' : `«${r.title}» guardado`);
      onSaved?.(r); close(r);
    } catch (err) { setError(err.message); setBusy(false); }
  };
  const canHide = !site || site.private;
  return html`<${Dialog} icon="pin" title=${site ? `Editar ${site.title}` : 'Guardar un sitio'} width=${600} onClose=${() => !busy && close()}
      foot=${html`${canHide && html`<label class="check private-check" title="Se guarda solo en este ordenador, con su historial: no va a git y no lo ven ni el equipo ni la IA"><input type="checkbox" checked=${!!v.private} onChange=${(e) => set('private', e.target.checked)} /><${Icon} name="lock" size=${14} />Privado</label>`}<span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" busy=${busy} onClick=${save}>${site ? 'Guardar' : 'Guardar sitio'}<//>`}>
    <form class="pk-form" onSubmit=${save} onKeyDown=${(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save(e); }}>
      <div class="field"><label class="label" for="pk-url">Dirección web</label>
        <div class="with-end"><input id="pk-url" class="mono" type="url" value=${v.url} placeholder="https://ese-sitio-genial.com" autofocus onInput=${(e) => set('url', e.target.value)} onBlur=${() => read(false)} />
          <${Btn} size="sm" kind="ghost" icon="refresh" busy=${reading} title="Leer el título y la descripción de la web" onClick=${() => read(true)}>Leer de la web<//></div></div>
      <div class="field"><label class="label" for="pk-title">Título</label><input id="pk-title" value=${v.title} placeholder="Ponle un nombre para recordarlo" onInput=${(e) => set('title', e.target.value)} /></div>
      <div class="field"><label class="label" for="pk-desc">Notas <em>opcional</em></label><textarea id="pk-desc" rows="3" value=${v.description} placeholder="¿Qué te gustó? ¿Por qué volverías?" onInput=${(e) => set('description', e.target.value)} /></div>
      <div class="pk-two">
        <div class="field"><label class="label" for="pk-folder">Carpeta</label><div class="with-end"><select id="pk-folder" value=${v.folder} onChange=${(e) => set('folder', e.target.value)}><option value="">Sin carpeta</option>${list.map((f) => html`<option key=${f} value=${f}>${f}</option>`)}</select><${Btn} size="sm" kind="ghost" icon="plus" onClick=${newFolder}>Nueva<//></div></div>
        <div class="field"><label class="label" for="pk-status">Estado</label><select id="pk-status" value=${v.status} onChange=${(e) => set('status', e.target.value)}>${STATUS.map(([id, name]) => html`<option key=${id} value=${id}>${name}</option>`)}</select></div>
      </div>
      <div class="field"><label class="label" for="pk-tags">Etiquetas <em>separadas por comas, hasta 30</em></label><input id="pk-tags" value=${v.tags} placeholder="diseño, inspiración, pendiente" onInput=${(e) => set('tags', e.target.value)} /></div>
      <div class="pk-two">
        <div class="field"><span class="label">Valoración</span><div class="pk-rate"><${Stars} value=${v.rating} onChange=${(x) => set('rating', x)} size=${24} /><small class="muted">${v.rating ? `${String(v.rating).replace('.', ',')} de 5` : 'Sin valorar'}</small></div><small>Pulsa la mitad izquierda de una estrella para media; con el teclado, ← →.</small></div>
        <div class="field check"><${Switch} checked=${v.favorite} onChange=${(x) => set('favorite', x)} label="Favorito" /><div><label onClick=${() => set('favorite', !v.favorite)}>Añadir a favoritos</label></div></div>
      </div>
      <input type="submit" hidden />
    </form>
    ${error && html`<p class="th-error" role="alert"><${Icon} name="alert" size=${14} />${error}</p>`}
  <//>`;
}

/* ---------- un sitio ---------- */
function Favicon({ p, s }) {
  const [bad, setBad] = useState(false);
  return bad ? html`<span class="pk-fav letter" aria-hidden="true">${(s.host || s.title || '?')[0].toUpperCase()}</span>`
    : html`<img class="pk-fav" src=${imgUrl(p, s, 'icon')} alt="" width="18" height="18" loading="lazy" onError=${() => setBad(true)} />`;
}
function Preview({ p, s }) {
  const [bad, setBad] = useState(false);
  if (!s.image || bad) return html`<div class="pk-shot none" aria-hidden="true"><span>${s.host}</span></div>`;
  return html`<div class="pk-shot"><img src=${imgUrl(p, s, 'image')} alt="" loading="lazy" decoding="async" onError=${() => setBad(true)} /></div>`;
}

const SHARE = { title: '¿Compartir este sitio con el equipo?', text: 'Pasa a pocket/, con sus notas: lo verán el equipo y la IA, y quedará en el historial de git. Sus versiones anteriores no se comparten: se borran.', yes: 'Compartir' };
/** El formulario de Pocket, para abrirlo desde el dashboard. */
export async function siteDialog(p, defaults = {}) {
  const d = await attempt(() => p.api.get('/pocket'));
  return d ? open(SiteForm, { p, folders: d.folders, defaults }) : undefined;
}

/* ---------- historial ---------- */
const FIELD = { title: 'Título', url: 'Dirección', folder: 'Carpeta', status: 'Estado', tags: 'Etiquetas', rating: 'Valoración', favorite: 'Favorito', description: 'Notas' };
const shown = (k, v) => (k === 'status' ? STATUS_NAME[v] : k === 'tags' ? v.map((t) => `#${t}`).join(' ') : k === 'rating' ? (v ? `${String(v).replace('.', ',')} de 5` : '') : k === 'favorite' ? (v ? 'Sí' : 'No') : v) || (k === 'folder' ? 'Sin carpeta' : k === 'rating' ? 'Sin valorar' : 'Nada');
function Change({ c }) {
  if (c.field === 'trashed') return html`<li><b>${c.to ? 'A la papelera' : 'Recuperado de la papelera'}</b></li>`;
  if (c.field === 'description') return html`<li class="wide"><b>Notas</b>${c.from && html`<del>${c.from}</del>`}${c.to ? html`<ins>${c.to}</ins>` : html`<small class="muted">Se quitaron</small>`}</li>`;
  return html`<li><b>${FIELD[c.field]}</b><del>${shown(c.field, c.from)}</del><${Icon} name="right" size=${12} /><ins>${shown(c.field, c.to)}</ins></li>`;
}
/** Las versiones de un sitio, con lo que cambió en cada una. */
function SiteHistory({ close, p, site, onRestored }) {
  const st = useLoad(() => p.api.get(`/pocket/history?id=${encodeURIComponent(site.id)}`), [site.id]), [busy, setBusy] = useState(null);
  const back = async (v) => { setBusy(v.hash); const r = await attempt(() => p.api.post('/pocket/restore', { id: site.id, hash: v.hash }), 'Sitio restaurado'); setBusy(null); if (r) { onRestored?.(r); close(r); } };
  return html`<${Dialog} side width=${560} icon="history" title=${`Historial de ${site.title}`} onClose=${() => close()}
      foot=${html`<small class="muted">${site.private ? 'Este historial está solo en este ordenador: no se sube ni lo lee la IA.' : 'Volver a una versión crea un cambio nuevo: lo de después sigue aquí.'}</small>`}>
    <${Loaded} from=${st} rows=${4}>${(list) => html`<ol class="pk-hist">${list.map((v, i) => html`<li key=${v.hash}>
      <header><b>${i === 0 ? 'Ahora' : ago(v.date)}</b><small class="muted">${new Date(v.date).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}</small>${v.author && html`<small class="nb-hist-who"><${Photo} name=${v.author} email=${v.email} size=${18} />${v.author}</small>`}<span class="grow" />
        ${i > 0 && !site.trashed && html`<${Btn} size="sm" icon="undo" busy=${busy === v.hash} disabled=${!!busy} title="Deja la ficha y las notas como estaban en esta versión" onClick=${() => back(v)}>Volver a esta<//>`}</header>
      ${v.changes ? html`<ul>${v.changes.map((c) => html`<${Change} key=${c.field} c=${c} />`)}</ul>` : html`<p class="muted">${v.subject === 'Como estaba' ? 'Como estaba cuando empezó su historial' : 'Guardado'}: ${STATUS_NAME[v.site.status]}${v.site.tags.length ? ` · ${v.site.tags.map((t) => `#${t}`).join(' ')}` : ''}</p>`}
    </li>`)}</ol>`}<//>
  <//>`;
}

function useSiteActions(p, st, folders) {
  const reload = () => st.reload();
  const patch = (s, x, ok) => attempt(async () => { const r = await p.api.put('/pocket/sites', { id: s.id, ...x }); st.set((d) => ({ ...d, sites: d.sites.map((y) => (y.id === s.id ? r : y)) })); return r; }, ok);
  const visit = (s) => { window.open(s.url, '_blank', 'noopener,noreferrer'); void p.api.post('/pocket/visit', { id: s.id }).then((r) => st.set((d) => ({ ...d, sites: d.sites.map((y) => (y.id === s.id ? r : y)) }))).catch(() => {}); };
  const edit = (s, defaults) => open(SiteForm, { p, site: s, folders: folders(), defaults, onSaved: reload });
  const trash = async (s, back) => { if (await attempt(() => p.api.post('/pocket/trash', { id: s.id, back }), back ? 'Recuperado' : 'En la papelera')) await reload(); };
  const destroy = async (s) => { if (await confirm({ title: `¿Borrar «${s.title}» para siempre?`, text: s.private ? 'Es privado: se borra también su historial y no se podrá recuperar.' : 'Desaparece de Pocket. Queda en el historial de git de pocket/, por si acaso.', yes: 'Borrar', danger: true }) && await attempt(() => p.api.post('/pocket/delete', { id: s.id }), 'Borrado')) await reload(); };
  const move = (s) => form({ title: `Mover «${s.title}»`, icon: 'folder', submit: 'Mover', fields: [{ name: 'folder', label: 'Carpeta', type: 'select', value: s.folder, options: [{ value: '', label: 'Sin carpeta' }, ...folders().map((f) => ({ value: f, label: f }))] }], onSubmit: async (v) => { await p.api.put('/pocket/sites', { id: s.id, folder: v.folder }); await reload(); } });
  const past = (s) => open(SiteHistory, { p, site: s, onRestored: reload });
  const menu = (s) => (s.trashed ? [
    { label: 'Recuperar', icon: 'undo', run: () => trash(s, true) },
    { label: 'Historial', icon: 'history', run: () => past(s) },
    { label: 'Borrar para siempre', icon: 'trash', danger: true, run: () => destroy(s) },
  ] : [
    { label: 'Abrir', icon: 'external', run: () => visit(s) },
    { label: 'Editar', icon: 'edit', run: () => edit(s) },
    { label: 'Mover a otra carpeta', icon: 'folder', run: () => move(s) },
    { label: 'Historial', icon: 'history', run: () => past(s) },
    ...(s.private ? [{ label: 'Compartir con el equipo', icon: 'users', hint: 'Ahora solo lo ves tú, en este ordenador', run: async () => { if (await confirm(SHARE) && await attempt(() => p.api.put('/pocket/sites', { id: s.id, private: false }), 'Compartido')) await reload(); } }] : []),
    { title: 'Estado' }, ...STATUS.map(([id, name]) => ({ label: name, checked: s.status === id, run: () => patch(s, { status: id }) })),
    '-', { label: 'Copiar el enlace', icon: 'link', run: async () => { await copy(s.url); toast('Enlace copiado'); } },
    { label: 'Copiar en Markdown', icon: 'docs', hint: 'Para la documentación o la IA', run: async () => { await copy(`[${s.title}](${s.url})${s.description ? ` — ${s.description.split('\n')[0]}` : ''}`); toast('Copiado'); } },
    '-', { label: 'Mandar a la papelera', icon: 'trash', danger: true, run: () => trash(s) },
  ]);
  return { patch, visit, edit, trash, destroy, menu };
}

function SiteCard({ p, s, act, previews, setTag }) {
  return html`<article class=${cx('pk-card', s.trashed && 'trashed')}>
    ${previews && html`<button type="button" class="pk-shot-btn" tabindex="-1" aria-hidden="true" onClick=${() => act.visit(s)}><${Preview} p=${p} s=${s} /></button>`}
    <div class="pk-body">
      <div class="pk-top"><${Favicon} p=${p} s=${s} /><span class="pk-host">${s.host}</span>${s.private && html`<span class="private-mark" title="Privado: solo lo ves tú, en este ordenador"><${Icon} name="lock" size=${12} /></span>`}${s.folder && html`<span class="pk-folder"><${Icon} name="folder" size=${11} />${s.folder}</span>`}<span class="grow" />
        ${!s.trashed && html`<button type="button" class=${cx('pk-favbtn', s.favorite && 'on')} title=${s.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'} aria-pressed=${s.favorite} onClick=${() => act.patch(s, { favorite: !s.favorite })}><${Icon} name="star" size=${15} /></button>`}</div>
      <a class="pk-title" href=${s.url} target="_blank" rel="noopener noreferrer" onClick=${(e) => { e.preventDefault(); act.visit(s); }}>${s.title}</a>
      ${s.description && html`<p class="pk-desc">${s.description}</p>`}
      ${s.tags.length > 0 && html`<div class="pk-tags">${s.tags.map((t) => html`<button key=${t} type="button" class="pk-tag" onClick=${() => setTag(t)}>#${t}</button>`)}</div>`}
      <footer class="pk-foot"><span class=${`pk-status s-${s.status}`}>${STATUS_NAME[s.status]}</span>${s.rating > 0 && html`<${Stars} value=${s.rating} size=${13} />`}<span class="grow" />
        <small class="muted" title=${s.visited ? `Última visita: ${dateOf(s.visited)}` : ''}>${s.trashed ? `En la papelera ${ago(s.trashed)}` : s.visits ? plural(s.visits, 'visita') : dateOf(s.added)}</small>
        <${Menu} size="sm" kind="ghost" title=${`Más opciones de ${s.title}`} items=${() => act.menu(s)} /></footer>
    </div>
  </article>`;
}

function SiteRow({ p, s, act, setTag, compact }) {
  return html`<li class=${cx('pk-row', compact && 'compact', s.trashed && 'trashed')}>
    <${Favicon} p=${p} s=${s} />
    <a class="pk-title grow" href=${s.url} target="_blank" rel="noopener noreferrer" onClick=${(e) => { e.preventDefault(); act.visit(s); }}><b>${s.title}${s.private && html`<span class="private-mark" title="Privado: solo lo ves tú, en este ordenador"><${Icon} name="lock" size=${12} /></span>`}</b><small>${s.host}${s.folder ? ` · ${s.folder}` : ''}</small></a>
    ${!compact && s.tags.length > 0 && html`<span class="pk-tags">${s.tags.slice(0, 3).map((t) => html`<button key=${t} type="button" class="pk-tag" onClick=${() => setTag(t)}>#${t}</button>`)}${s.tags.length > 3 && html`<small class="muted">+${s.tags.length - 3}</small>`}</span>`}
    ${!compact && html`<span class=${`pk-status s-${s.status}`}>${STATUS_NAME[s.status]}</span>`}
    ${!compact && html`<span class="pk-rating">${s.rating > 0 && html`<${Stars} value=${s.rating} size=${12} />`}</span>`}
    ${!compact && html`<small class="muted pk-date">${dateOf(s.added)}</small>`}
    ${!s.trashed && html`<button type="button" class=${cx('pk-favbtn', s.favorite && 'on')} title=${s.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'} aria-pressed=${s.favorite} onClick=${() => act.patch(s, { favorite: !s.favorite })}><${Icon} name="star" size=${14} /></button>`}
    <${Menu} size="sm" kind="ghost" title=${`Más opciones de ${s.title}`} items=${() => act.menu(s)} />
  </li>`;
}

function Kanban({ p, sites, act, setTag }) {
  const [over, setOver] = useState(null);
  const drop = async (e, status) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('text/x-pocket'); const s = sites.find((x) => x.id === id); if (s && s.status !== status) await act.patch(s, { status }, `Ahora está en «${STATUS_NAME[status]}»`); };
  return html`<div class="pk-kanban">${STATUS.map(([id, name, icon]) => {
    const list = sites.filter((s) => s.status === id);
    return html`<section key=${id} class=${cx('pk-col', `s-${id}`, over === id && 'over')} onDragOver=${(e) => { e.preventDefault(); setOver(id); }} onDragLeave=${(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }} onDrop=${(e) => drop(e, id)}>
      <header><${Icon} name=${icon} size=${14} /><b>${name}</b><span class="count">${list.length}</span></header>
      <ul>${list.map((s) => html`<li key=${s.id} draggable="true" onDragStart=${(e) => { e.dataTransfer.setData('text/x-pocket', s.id); e.dataTransfer.effectAllowed = 'move'; }}>
        <div class="pk-top"><${Favicon} p=${p} s=${s} /><span class="pk-host">${s.host}</span><span class="grow" />${s.favorite && html`<${Icon} name="star" size=${12} class="pk-star-on" />`}<${Menu} size="sm" kind="ghost" title=${`Más opciones de ${s.title}`} items=${() => act.menu(s)} /></div>
        <a class="pk-title" href=${s.url} target="_blank" rel="noopener noreferrer" onClick=${(e) => { e.preventDefault(); act.visit(s); }}>${s.title}</a>
        ${(s.rating > 0 || s.tags.length > 0) && html`<div class="pk-mini">${s.rating > 0 && html`<${Stars} value=${s.rating} size=${11} />`}${s.tags.slice(0, 2).map((t) => html`<button key=${t} type="button" class="pk-tag" onClick=${() => setTag(t)}>#${t}</button>`)}</div>`}
      </li>`)}${list.length === 0 && html`<li class="pk-col-empty">Arrastra aquí un sitio</li>`}</ul>
    </section>`;
  })}</div>`;
}

/* ---------- estadísticas ---------- */
function Stats({ d }) {
  const live = d.sites.filter((s) => !s.trashed);
  const rated = live.filter((s) => s.rating > 0);
  const avg = rated.length ? rated.reduce((n, s) => n + s.rating, 0) / rated.length : 0;
  const by = (f) => Object.entries(live.reduce((o, s) => { const k = f(s); o[k] = (o[k] || 0) + 1; return o; }, {}));
  const months = [...Array(12)].map((_, i) => { const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() - 11 + i); return dt.toISOString().slice(0, 7); });
  const perMonth = months.map((m) => [m, live.filter((s) => (s.added || '').startsWith(m)).length]);
  const maxMonth = Math.max(1, ...perMonth.map(([, n]) => n));
  const Bars = ({ rows, total, label }) => html`<ul class="pk-bars">${rows.map(([k, n]) => html`<li key=${k}><span class="grow">${label ? label(k) : k}</span><span class="pk-bar"><i style=${`width:${(n / Math.max(1, total)) * 100}%`} /></span><b>${n}</b></li>`)}</ul>`;
  const tile = (n, l, icon) => html`<div class="pk-tile"><${Icon} name=${icon} size=${18} /><b>${n}</b><small>${l}</small></div>`;
  return html`<div class="pk-stats">
    <div class="pk-tiles">${tile(live.length, 'sitios', 'pin')}${tile(live.filter((s) => s.favorite).length, 'favoritos', 'star')}${tile(avg ? avg.toFixed(1).replace('.', ',') : '—', 'valoración media', 'heart')}${tile(live.reduce((n, s) => n + s.visits, 0), 'visitas desde aquí', 'external')}</div>
    <div class="pk-stat-grid">
      <section class="card"><h3>Por estado</h3><${Bars} total=${live.length} rows=${STATUS.map(([id]) => [id, live.filter((s) => s.status === id).length])} label=${(k) => STATUS_NAME[k]} /></section>
      <section class="card"><h3>Por carpeta</h3><${Bars} total=${live.length} rows=${by((s) => s.folder || 'Sin carpeta').sort((a, b) => b[1] - a[1]).slice(0, 8)} /></section>
      <section class="card"><h3>Guardados en el último año</h3><div class="pk-months">${perMonth.map(([m, n]) => html`<span key=${m} title=${`${m}: ${n}`}><i style=${`height:${(n / maxMonth) * 100}%`} /><small>${new Date(`${m}-01`).toLocaleDateString('es', { month: 'narrow' })}</small></span>`)}</div></section>
      <section class="card"><h3>Etiquetas más usadas</h3>${Object.keys(d.tags).length ? html`<${Bars} total=${live.length} rows=${Object.entries(d.tags).sort((a, b) => b[1] - a[1]).slice(0, 8)} label=${(k) => `#${k}`} />` : html`<p class="muted">Sin etiquetas todavía.</p>`}</section>
      <section class="card"><h3>Los más visitados</h3><ol class="pk-top-list">${[...live].filter((s) => s.visits).sort((a, b) => b.visits - a.visits).slice(0, 6).map((s) => html`<li key=${s.id}><span class="grow">${s.title}</span><small class="muted">${plural(s.visits, 'visita')}</small></li>`)}</ol>${!live.some((s) => s.visits) && html`<p class="muted">Ábrelos desde aquí y se apuntan las visitas.</p>`}</section>
      <section class="card"><h3>Los mejor valorados</h3><ol class="pk-top-list">${[...rated].sort((a, b) => b.rating - a.rating).slice(0, 6).map((s) => html`<li key=${s.id}><span class="grow">${s.title}</span><${Stars} value=${s.rating} size=${12} /></li>`)}</ol>${!rated.length && html`<p class="muted">Todavía no has valorado ninguno.</p>`}</section>
    </div>
  </div>`;
}

/* ---------- la página ---------- */
export function pocket({ p, route }) {
  const st = useLoad(() => p.api.get('/pocket'), [p.id]);
  const [sec, ...rest] = route.sub;
  const section = ['favoritos', 'privados', 'sin-carpeta', 'papelera', 'estadisticas', 'carpeta', 'etiqueta'].includes(sec) ? sec : 'todos';
  const arg = rest.join('/');
  const [q, setQ] = useState(''), [status, setStatus] = useState(''), [minRating, setMinRating] = useState(0), [filters, setFilters] = useState(false);
  const [sort, setSort] = useState(() => store$.get('neco-pocket-sort') || 'newest'), [view, setView] = useState(() => store$.get('neco-pocket-view') || 'cards');
  const [previews, setPreviews] = useState(() => store$.get('neco-pocket-previews') !== '0'), [per, setPer] = useState(() => Number(store$.get('neco-pocket-per')) || 24), [page, setPage] = useState(1);
  const [allTags, setAllTags] = useState(false);
  const search = useRef(), file = useRef();
  useEffect(() => { store$.set('neco-pocket-sort', sort); store$.set('neco-pocket-view', view); store$.set('neco-pocket-previews', previews ? '1' : '0'); store$.set('neco-pocket-per', String(per)); }, [sort, view, previews, per]);
  useEffect(() => { setPage(1); }, [q, status, minRating, sort, section, arg, per]);
  useEffect(() => { const k = (e) => { if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !document.querySelector('dialog[open]')) { e.preventDefault(); search.current?.focus(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const folders = () => st.data?.folders || [];
  const act = useSiteActions(p, st, folders);
  const go = (...sub) => navigate(href('pocket', sub.filter(Boolean).join('/')));
  const setTag = (t) => go('etiqueta', t);
  useEffect(() => { appSearch.set({ open: () => search.current?.focus() }); return () => appSearch.set({ open: null }); }, []);
  const add = () => open(SiteForm, { p, folders: folders(), defaults: { folder: section === 'carpeta' ? arg : '', favorite: section === 'favoritos', private: section === 'privados' }, onSaved: () => st.reload() });

  const d = st.data;
  const counts = useMemo(() => {
    if (!d) return {};
    const live = d.sites.filter((s) => !s.trashed), f = {};
    for (const s of live) {
      const parts = s.folder ? s.folder.split('/') : [];
      for (let i = 1; i <= parts.length; i++) { const k = parts.slice(0, i).join('/'); f[k] = (f[k] || 0) + 1; }
    }
    return { all: live.length, fav: live.filter((s) => s.favorite).length, mine: live.filter((s) => s.private).length, none: live.filter((s) => !s.folder).length, trash: d.sites.length - live.length, folders: f };
  }, [d]);
  const list = useMemo(() => {
    if (!d) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    let l = d.sites.filter((s) => (section === 'papelera' ? s.trashed : !s.trashed));
    if (section === 'favoritos') l = l.filter((s) => s.favorite);
    else if (section === 'privados') l = l.filter((s) => s.private);
    else if (section === 'sin-carpeta') l = l.filter((s) => !s.folder);
    else if (section === 'carpeta') l = l.filter((s) => s.folder === arg || s.folder.startsWith(`${arg}/`));
    else if (section === 'etiqueta') l = l.filter((s) => s.tags.includes(arg));
    if (status) l = l.filter((s) => s.status === status);
    if (minRating) l = l.filter((s) => s.rating >= minRating);
    if (words.length) l = l.filter((s) => { const t = `${s.title} ${s.url} ${s.description} ${s.tags.join(' ')} ${s.folder}`.toLowerCase(); return words.every((w) => t.includes(w.replace(/^#/, ''))); });
    const cmp = { newest: (a, b) => (b.added || '').localeCompare(a.added || ''), oldest: (a, b) => (a.added || '').localeCompare(b.added || ''), title: (a, b) => a.title.localeCompare(b.title, 'es', { numeric: true }), rating: (a, b) => b.rating - a.rating || a.title.localeCompare(b.title, 'es'), visited: (a, b) => (b.visited || '').localeCompare(a.visited || '') }[sort];
    return [...l].sort(cmp);
  }, [d, q, status, minRating, sort, section, arg]);

  const pages = Math.max(1, Math.ceil(list.length / per)), shown = view === 'kanban' ? list : list.slice((page - 1) * per, page * per);
  const title = { todos: 'Todos los sitios', favoritos: 'Favoritos', privados: 'Privados', 'sin-carpeta': 'Sin carpeta', papelera: 'Papelera', estadisticas: 'Estadísticas', carpeta: arg, etiqueta: `#${arg}` }[section];
  const active = (status ? 1 : 0) + (minRating ? 1 : 0);

  const doImport = async (f) => {
    if (!f) return;
    const r = await attempt(async () => p.api.post('/pocket/import', { text: await f.text(), folder: section === 'carpeta' ? arg : '' }));
    if (r) { toast(`${plural(r.added, 'sitio importado', 'sitios importados')}${r.skipped ? ` · ${r.skipped} ya estaban` : ''}${r.failed ? ` · ${r.failed} no válidos` : ''}`); await st.reload(); }
  };
  const doExport = async (format) => {
    const r = await attempt(() => p.api.get(`/pocket/export?format=${format}`));
    if (!r) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([r.text], { type: format === 'json' ? 'application/json' : 'text/html' }));
    a.download = format === 'json' ? 'pocket.json' : 'pocket-marcadores.html'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const folderMenu = (f) => [
    { label: 'Guardar un sitio aquí', icon: 'plus', run: () => open(SiteForm, { p, folders: folders(), defaults: { folder: f }, onSaved: () => st.reload() }) },
    { label: 'Renombrar', icon: 'edit', run: () => form({ title: `Renombrar ${f}`, icon: 'folder', submit: 'Renombrar', fields: [{ name: 'to', label: 'Nombre', value: f, required: true }], onSubmit: async (v) => { const r = await p.api.put('/pocket/folders', { from: f, to: v.to }); await st.reload(); if (section === 'carpeta' && arg === f) void go('carpeta', ...r.folder.split('/')); } }) },
    '-', { label: 'Borrar la carpeta', icon: 'trash', danger: true, run: async () => { if (await confirm({ title: `¿Borrar la carpeta ${f}?`, text: 'Sus sitios no se borran: pasan a «Sin carpeta».', yes: 'Borrar', danger: true })) { const r = await attempt(() => p.api.del(`/pocket/folders?name=${encodeURIComponent(f)}`)); if (r) { toast(r.moved ? `${plural(r.moved, 'sitio pasa', 'sitios pasan')} a «Sin carpeta»` : 'Carpeta borrada'); await st.reload(); if (section === 'carpeta') void go(); } } } },
  ];
  const tagMenu = (t) => [
    { label: 'Renombrar', icon: 'edit', run: () => form({ title: `Renombrar #${t}`, icon: 'tag', submit: 'Renombrar', fields: [{ name: 'to', label: 'Nombre', value: t, required: true }], onSubmit: async (v) => { await p.api.put('/pocket/tags', { from: t, to: v.to }); await st.reload(); } }) },
    { label: 'Quitarla de todos', icon: 'trash', danger: true, run: async () => { if (await confirm({ title: `¿Quitar #${t}?`, text: 'Se quita de todos los sitios que la tienen.', yes: 'Quitar', danger: true })) { await p.api.put('/pocket/tags', { from: t, to: '' }); await st.reload(); if (section === 'etiqueta' && arg === t) void go(); } } },
  ];
  const Nav = ({ id, label, icon, n, onClick, menu, depth = 0, on }) => html`<li class=${cx('pk-nav', on && 'on')} style=${depth ? `--d:${depth}` : ''}>
    <button type="button" onClick=${onClick} aria-current=${on ? 'page' : undefined}><${Icon} name=${icon} size=${15} /><span class="grow">${label}</span>${n > 0 && html`<span class="count">${n}</span>`}</button>
    ${menu && html`<${Menu} size="sm" kind="ghost" class="pk-nav-menu" title=${`Opciones de ${label}`} items=${menu} />`}</li>`;

  return html`<div class="page wide pocket">
    <${PageHead} title="Pocket" icon="pin" desc="Los sitios web del proyecto: referencias, inspiración, documentación y herramientas. Se guardan en pocket/, con su propio git.">
      <${RemoteButton} p=${p} id="pocket" onSynced=${st.reload} />
      <input ref=${file} type="file" hidden accept=".html,.htm,.json,text/html,application/json" onChange=${(e) => { void doImport(e.target.files[0]); e.target.value = ''; }} />
      <${Menu} label="Importar o exportar" icon="download" items=${() => [{ label: 'Importar marcadores…', icon: 'upload', hint: 'El HTML que exporta el navegador, o un JSON', run: () => file.current.click() }, '-', { label: 'Exportar como marcadores (HTML)', icon: 'download', hint: 'Se importa en cualquier navegador', run: () => doExport('html') }, { label: 'Exportar en JSON', icon: 'download', run: () => doExport('json') }]} />
      <${Btn} kind="primary" icon="plus" onClick=${add}>Añadir sitio<//>
    <//>
    <${Loaded} from=${st} rows=${3} height=${120}>${() => html`<div class="pk">
      <aside class="pk-side" aria-label="Biblioteca">
        <h4>Biblioteca</h4>
        <ul>
          <${Nav} label="Todos los sitios" icon="layers" n=${counts.all} on=${section === 'todos'} onClick=${() => go()} />
          <${Nav} label="Favoritos" icon="star" n=${counts.fav} on=${section === 'favoritos'} onClick=${() => go('favoritos')} />
          <${Nav} label="Privados" icon="lock" n=${counts.mine} on=${section === 'privados'} onClick=${() => go('privados')} />
          <${Nav} label="Sin carpeta" icon="folderOpen" n=${counts.none} on=${section === 'sin-carpeta'} onClick=${() => go('sin-carpeta')} />
          <${Nav} label="Papelera" icon="trash" n=${counts.trash} on=${section === 'papelera'} onClick=${() => go('papelera')} />
          <${Nav} label="Estadísticas" icon="chart" on=${section === 'estadisticas'} onClick=${() => go('estadisticas')} />
        </ul>
        <h4>Carpetas <button type="button" class="icon-btn" title="Crear una carpeta" aria-label="Crear una carpeta" onClick=${() => form({ title: 'Nueva carpeta', icon: 'folder', submit: 'Crear', fields: [{ name: 'name', label: 'Nombre', required: true, placeholder: 'Diseño', hint: 'Con «/» se crea dentro de otra: Diseño/Iconos' }], onSubmit: async (v) => { await p.api.post('/pocket/folders', v); await st.reload(); } })}><${Icon} name="plus" size=${14} /></button></h4>
        ${d.folders.length ? html`<ul>${d.folders.map((f) => html`<${Nav} key=${f} label=${f.split('/').pop()} icon="folder" depth=${f.split('/').length - 1} n=${counts.folders[f] || 0} on=${section === 'carpeta' && arg === f} onClick=${() => go('carpeta', ...f.split('/'))} menu=${() => folderMenu(f)} />`)}</ul>` : html`<p class="muted pk-hint">Dale un lugar a tus ideas.</p>`}
        <h4>Etiquetas</h4>
        ${Object.keys(d.tags).length ? html`<div class="pk-cloud">${Object.entries(d.tags).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).slice(0, allTags ? 200 : 16).map(([t, n]) => html`<span key=${t} class=${cx('pk-cloud-tag', section === 'etiqueta' && arg === t && 'on')}><button type="button" onClick=${() => setTag(t)}>#${t}<small>${n}</small></button><${Menu} size="sm" kind="ghost" class="pk-tag-menu" title=${`Opciones de #${t}`} items=${() => tagMenu(t)} /></span>`)}${Object.keys(d.tags).length > 16 && html`<button type="button" class="pk-more" onClick=${() => setAllTags(!allTags)}>${allTags ? 'Ver menos' : `Ver todas (${Object.keys(d.tags).length})`}</button>`}</div>` : html`<p class="muted pk-hint">Tus etiquetas aparecerán aquí.</p>`}
        <p class="pk-git muted"><${Icon} name="git" size=${13} />${d.git ? 'Cada cambio queda en el git de pocket/' : 'Se crea pocket/ con su git al guardar el primero'}</p>
      </aside>
      <section class="pk-main">
        ${section === 'estadisticas' ? html`<h2 class="pk-h">Estadísticas</h2><${Stats} d=${d} />` : html`
        <div class="pk-toolbar">
          <label class="search pk-search"><${Icon} name="search" size=${15} /><input ref=${search} type="search" value=${q} placeholder="Buscar sitios, etiquetas, ideas…  ( / )" aria-label="Buscar sitios" onInput=${(e) => setQ(e.target.value)} /></label>
          <${Btn} icon="filter" class=${cx(active && 'has-filters')} aria-expanded=${filters} onClick=${() => setFilters(!filters)}>Filtros${active ? ` · ${active}` : ''}<//>
          <select class="pk-sort" value=${sort} aria-label="Orden" onChange=${(e) => setSort(e.target.value)}>${SORTS.map(([id, name]) => html`<option key=${id} value=${id}>${name}</option>`)}</select>
          <span class="grow" />
          ${view === 'cards' && html`<button type="button" class=${cx('icon-btn pk-toggle', previews && 'on')} title=${previews ? 'Ocultar las vistas previas' : 'Mostrar las vistas previas'} aria-pressed=${previews} onClick=${() => setPreviews(!previews)}><${Icon} name="image" size=${16} /></button>`}
          <div class="seg pk-views" role="radiogroup" aria-label="Vista">${VIEWS.map(([id, name, icon]) => html`<button key=${id} type="button" role="radio" aria-checked=${view === id} aria-label=${`Vista ${name.toLowerCase()}`} title=${`Vista ${name.toLowerCase()}`} onClick=${() => setView(id)}><${Icon} name=${icon} size=${16} /></button>`)}</div>
        </div>
        ${filters && html`<div class="pk-filters">
          <div class="field"><span class="label">Estado</span><${Seg} label="Estado" value=${status} options=${[{ id: '', name: 'Todos' }, ...STATUS.map(([id, name]) => ({ id, name }))]} onChange=${setStatus} /></div>
          <div class="field"><span class="label">Valoración mínima</span><div class="pk-rate"><${Stars} value=${minRating} onChange=${setMinRating} size=${20} /><small class="muted">${minRating ? `${String(minRating).replace('.', ',')} ★ o más` : 'Cualquiera'}</small></div></div>
          <span class="grow" /><${Btn} kind="ghost" size="sm" icon="undo" disabled=${!active} onClick=${() => { setStatus(''); setMinRating(0); }}>Restablecer<//>
        </div>`}
        <div class="pk-headline"><h2 class="pk-h">${section === 'carpeta' && html`<${Icon} name="folder" size=${18} />`}${title}<span class="count">${list.length}</span></h2>
          ${section === 'papelera' && list.length > 0 && html`<${Btn} size="sm" kind="danger" icon="trash" onClick=${async () => { if (await confirm({ title: `¿Vaciar la papelera?`, text: `Se borran ${plural(list.length, 'sitio')} para siempre${list.some((s) => s.private) ? '. Los privados no se podrán recuperar.' : ' (quedan en el historial de git de pocket/).'}`, yes: 'Vaciar', danger: true })) { const r = await attempt(() => p.api.post('/pocket/empty-trash')); if (r) { toast('Papelera vacía'); await st.reload(); } } }}>Vaciar la papelera<//>`}
          ${section === 'etiqueta' && html`<${Btn} size="sm" kind="ghost" icon="x" onClick=${() => go()}>Quitar el filtro<//>`}</div>
        ${list.length === 0 ? (counts.all === 0 && section === 'todos' && !q
          ? html`<${Empty} icon="pin" title="Tu biblioteca está vacía" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${add}>Guardar el primer sitio<//><${Btn} icon="upload" onClick=${() => file.current.click()}>Importar marcadores<//>`}>Guarda las webs que usa el proyecto: documentación, inspiración, herramientas… Con notas, etiquetas, estado y valoración. También puedes importar los marcadores de tu navegador.<//>`
          : html`<${Empty} small icon=${section === 'papelera' ? 'trash' : 'search'} title=${section === 'papelera' ? 'La papelera está vacía' : 'Aún no hay sitios en esta vista'}>${q || active ? 'Prueba con otra búsqueda o quita los filtros.' : section === 'papelera' ? 'Lo que mandes a la papelera espera aquí hasta que lo borres.' : 'Añade un enlace o importa una colección.'}<//>`)
        : view === 'kanban' ? html`<${Kanban} p=${p} sites=${list} act=${act} setTag=${setTag} />`
        : view === 'cards' ? html`<div class=${cx('pk-cards', !previews && 'no-shots')}>${shown.map((s) => html`<${SiteCard} key=${s.id} p=${p} s=${s} act=${act} previews=${previews} setTag=${setTag} />`)}</div>`
        : html`<ul class=${cx('pk-rows', view === 'compact' && 'compact')}>${shown.map((s) => html`<${SiteRow} key=${s.id} p=${p} s=${s} act=${act} setTag=${setTag} compact=${view === 'compact'} />`)}</ul>`}
        ${view !== 'kanban' && list.length > 0 && html`<footer class="pk-pager">
          <small class="muted">${(page - 1) * per + 1}–${Math.min(page * per, list.length)} de ${plural(list.length, 'sitio')}</small><span class="grow" />
          <select value=${per} aria-label="Sitios por página" onChange=${(e) => setPer(Number(e.target.value))}>${[12, 24, 48, 96].map((n) => html`<option key=${n} value=${n}>${n} por página</option>`)}</select>
          ${pages > 1 && html`<nav class="pk-pages" aria-label="Paginación"><button type="button" class="icon-btn" disabled=${page === 1} aria-label="Página anterior" onClick=${() => setPage(page - 1)}><${Icon} name="left" size=${15} /></button>
            ${[...Array(pages)].map((_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1).map((n, i, a) => html`${i > 0 && n - a[i - 1] > 1 && html`<span class="muted">…</span>`}<button key=${n} type="button" class=${cx('pk-page', n === page && 'on')} aria-current=${n === page ? 'page' : undefined} onClick=${() => setPage(n)}>${n}</button>`)}
            <button type="button" class="icon-btn" disabled=${page === pages} aria-label="Página siguiente" onClick=${() => setPage(page + 1)}><${Icon} name="right" size=${15} /></button></nav>`}
        </footer>`}`}
      </section>
    </div>`}<//>
  </div>`;
}
