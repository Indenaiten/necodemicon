// Componentes comunes: botones, avisos, menús, diálogos, formularios y estados vacíos.
import { html, store, useState, useEffect, useLayoutEffect, useRef, useCallback, useAlive, cx, plain, copy } from './lib.js';
import { Icon, Mage } from './icons.js';
import { currentRoute } from './router.js';
import { showPanel, cancelTask, loadTasks, showing } from './tasks.js';

/* ---------- avisos ---------- */
const toasts = store({ list: [] });
let seq = 0;
export function toast(text, kind = 'ok', action) {
  const id = ++seq;
  toasts.set((s) => ({ list: [...s.list.filter((t) => t.text !== text).slice(-3), { id, text, kind, action }] }));
  setTimeout(() => dismiss(id), action || kind === 'error' ? 9000 : 4200);
  return id;
}
const dismiss = (id) => toasts.set((s) => ({ list: s.list.filter((t) => t.id !== id) }));
export const fail = (e) => { console.error(e); toast(e?.message || String(e), 'error'); };
/** Ejecuta algo y avisa del resultado. Devuelve undefined si falla. */
export async function attempt(fn, ok) {
  try { const r = await fn(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); return r === undefined ? true : r; } catch (e) { fail(e); return undefined; }
}
export function Toasts() {
  const { list } = toasts.use(), box = useRef(), n = useRef(0);
  // En la capa de arriba del navegador: que un aviso no se quede detrás de la ventana abierta.
  useLayoutEffect(() => { const el = box.current; if (!el?.showPopover) return; if (list.length > n.current || !list.length) { if (el.matches(':popover-open')) el.hidePopover(); if (list.length) el.showPopover(); } n.current = list.length; }, [list]);
  return html`<div ref=${box} class="toasts" popover="manual" aria-live="polite">${list.map((t) => html`
    <div key=${t.id} class=${cx('toast', `toast-${t.kind}`)} role=${t.kind === 'error' ? 'alert' : 'status'}>
      <${Icon} name=${t.kind === 'error' ? 'alert' : t.kind === 'info' ? 'info' : 'check'} size=${17} />
      <span>${t.text}</span>
      ${t.action && html`<button class="btn btn-sm btn-ghost" onClick=${() => { dismiss(t.id); t.action.run(); }}>${t.action.label}</button>`}
      <button class="icon-btn sm" aria-label="Cerrar aviso" onClick=${() => dismiss(t.id)}><${Icon} name="x" size=${14} /></button>
    </div>`)}</div>`;
}

/* ---------- botones ---------- */
/** Botón. Si `onClick` devuelve una promesa, se bloquea hasta que termina y avisa si falla. */
export function Btn({ kind = '', size = '', icon, iconEnd, onClick, disabled, busy: outer, class: cls, children, href, type = 'button', ...rest }) {
  const [inner, setBusy] = useState(false);
  const alive = useAlive();
  const busy = inner || outer;
  const click = (e) => {
    if (busy || !onClick) return;
    let r;
    try { r = onClick(e); } catch (err) { fail(err); return; }
    if (r?.then) { setBusy(true); r.catch(fail).finally(() => alive.current && setBusy(false)); }
  };
  const classes = cx(children == null || children === false ? 'icon-btn' : 'btn', kind && `btn-${kind}`, size && (children == null ? size : `btn-${size}`), busy && 'busy', cls);
  const body = html`${busy ? html`<span class="spin" />` : icon && html`<${Icon} name=${icon} size=${size === 'sm' ? 15 : 17} />`}${children != null && children !== false && html`<span>${children}</span>`}${iconEnd && html`<${Icon} name=${iconEnd} size=${14} />`}`;
  if (href && !disabled) return html`<a class=${classes} href=${href} onClick=${onClick && click} ...${rest}>${body}</a>`;
  return html`<button type=${type} class=${classes} disabled=${disabled || busy} aria-busy=${busy || undefined} onClick=${click} ...${rest}>${body}</button>`;
}
export const Switch = ({ checked, onChange, label, disabled, title }) => html`
  <label class="switch" title=${title}><input type="checkbox" role="switch" checked=${checked} disabled=${disabled} aria-label=${label} onChange=${(e) => onChange(e.target.checked)} /><i /></label>`;
export const Tag = ({ kind = '', icon, children, title }) => html`<span class=${cx('tag', kind && `tag-${kind}`)} title=${title}>${icon && html`<${Icon} name=${icon} size=${12} />`}${children}</span>`;
export const Dot = ({ kind = '' }) => html`<i class=${cx('dot', kind && `dot-${kind}`)} />`;
export const Kbd = ({ children }) => html`<kbd>${children}</kbd>`;
export const Spinner = ({ label }) => html`<span class="loading" role="status"><span class="spin" />${label && html`<span>${label}</span>`}</span>`;

/** Elección entre pocas opciones: [{ id, name, icon?, title? }]. */
export const Seg = ({ value, options, onChange, label }) => html`
  <div class="seg" role="radiogroup" aria-label=${label}>${options.map((o) => html`
    <button key=${o.id} type="button" role="radio" aria-checked=${value === o.id} title=${o.title} onClick=${() => value !== o.id && onChange(o.id)}>${o.icon && html`<${Icon} name=${o.icon} size=${15} />`}${o.name}</button>`)}</div>`;
export function Tabs({ value, tabs, href, onChange }) {
  const nav = useRef();
  // En pantallas estrechas no caben todas: la que se está viendo queda siempre a la vista.
  useEffect(() => { const n = nav.current, on = n.querySelector('[aria-current]'); if (on) n.scrollLeft = on.offsetLeft - (n.clientWidth - on.offsetWidth) / 2; }, [value, tabs.map((t) => t && `${t.id}${t.count ?? ''}`).join()]);
  return html`<nav class="tabs" ref=${nav}>${tabs.filter(Boolean).map((t) => {
    const inner = html`${t.icon && html`<${Icon} name=${t.icon} size=${16} />`}<span>${t.name}</span>${t.count != null && html`<b>${t.count}</b>`}`;
    return href ? html`<a key=${t.id} href=${href(t.id)} aria-current=${value === t.id ? 'page' : undefined}>${inner}</a>`
      : html`<button key=${t.id} type="button" aria-current=${value === t.id ? 'page' : undefined} onClick=${() => onChange(t.id)}>${inner}</button>`;
  })}</nav>`;
}

/* ---------- estructura ---------- */
// La guía de cada página (website/docs), a un clic de su título: se abre al lado, sin salir de la página.
const GUIDE = {
  hub: { projects: 'consola-web', new: 'invocar', assistants: 'asistentes', services: 'servicios', runtimes: 'tecnologias', marketplaces: 'plantillas-marketplace', me: 'perfil', memory: 'memoria#tu-memoria-personal', health: 'salud', settings: 'consola-web' },
  project: { planner: 'planner', assistants: 'asistentes', office: 'actividad', resources: 'recursos', market: 'plantillas-marketplace', memory: 'memoria', mcp: 'mcp-necodemicon', workspace: 'workspace', git: 'git', profile: 'perfil', me: 'perfil', catalog: 'catalogo', todos: 'workspace#todos', editor: 'terminal#vs-code', openapi: 'api', docs: 'documentacion', pocket: 'pocket', media: 'medios', services: 'servicios', runtimes: 'tecnologias', scripts: 'scripts', secrets: 'secretos', activity: 'actividad', settings: 'config-sync' },
};
function Guide() {
  const r = currentRoute(), id = GUIDE[r.scope]?.[r.view];
  return id && html`<button type="button" class="icon-btn sm page-guide" title="Cómo funciona esta página" aria-label="Cómo funciona esta página" onClick=${() => { void import('./views/guide.js').then((m) => m.openGuide(id.includes('/') ? id : `guias/${id}`)).catch(fail); }}><${Icon} name="help" size=${15} /></button>`;
}
export const PageHead = ({ title, desc, icon, children, back }) => html`
  <header class="page-head">
    ${back && html`<a class="icon-btn" href=${back} aria-label="Volver"><${Icon} name="left" /></a>`}
    ${icon && html`<span class="page-icon"><${Icon} name=${icon} size=${20} /></span>`}
    <div class="grow"><h1>${title}<${Guide} /></h1>${desc && html`<p>${desc}</p>`}</div>
    ${children && html`<div class="actions">${children}</div>`}
  </header>`;
export const Card = ({ title, icon, desc, actions, children, class: cls, foot }) => html`
  <section class=${cx('card', cls)}>
    ${(title || actions) && html`<header>${icon && html`<${Icon} name=${icon} size=${17} />`}<div class="grow"><h2>${title}</h2>${desc && html`<p>${desc}</p>`}</div>${actions}</header>`}
    ${children}
    ${foot && html`<footer>${foot}</footer>`}
  </section>`;
export const Empty = ({ title, children, actions, vortex, small, icon }) => html`
  <div class=${cx('empty', small && 'small')}>
    ${icon ? html`<span class="empty-icon"><${Icon} name=${icon} size=${24} /></span>` : html`<${Mage} vortex=${vortex} size=${small ? 84 : 136} />`}
    ${title && html`<h3>${title}</h3>`}
    ${children && html`<div class="empty-text">${children}</div>`}
    ${actions && html`<div class="actions">${actions}</div>`}
  </div>`;
export const Note = ({ kind = 'info', children, actions, title }) => html`
  <div class=${cx('note', `note-${kind}`)} role=${kind === 'error' ? 'alert' : undefined}><${Icon} name=${kind === 'ok' ? 'check' : kind === 'info' ? 'info' : 'alert'} size=${18} /><div class="grow">${title && html`<strong>${title}</strong>`}${children}</div>${actions && html`<div class="actions">${actions}</div>`}</div>`;
export const Skeleton = ({ rows = 3, height = 64 }) => html`<div class="skeletons" aria-hidden="true">${Array.from({ length: rows }, (_, i) => html`<div key=${i} class="skeleton" style=${`height:${height}px`} />`)}</div>`;
export const Copy = ({ text, label = 'Copiar' }) => {
  const [done, setDone] = useState(false);
  return html`<button type="button" class="icon-btn sm" title=${label} aria-label=${label} onClick=${() => copy(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }, fail)}><${Icon} name=${done ? 'check' : 'copy'} size=${15} /></button>`;
};
export const Command = ({ children }) => html`<div class="command"><code>${children}</code><${Copy} text=${children} label="Copiar el comando" /></div>`;
export const Search = ({ value, onChange, placeholder = 'Filtrar…', autofocus }) => {
  const ref = useRef();
  useEffect(() => { if (autofocus) ref.current?.focus(); }, []);
  return html`<label class="search"><${Icon} name="search" size=${16} /><input ref=${ref} type="search" value=${value} placeholder=${placeholder} aria-label=${placeholder} data-filter onInput=${(e) => onChange(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Escape' && value) { e.preventDefault(); e.stopPropagation(); onChange(''); } }} /></label>`;
};

/** Carga datos y los conserva mientras se recargan. → { data, error, loading, reload, set } */
export function useLoad(fn, deps = []) {
  const [s, setS] = useState({ data: undefined, error: null, loading: true });
  const alive = useAlive(), turn = useRef(0);
  const reload = useCallback(async (quiet) => {
    const mine = ++turn.current;
    if (!quiet) setS((x) => ({ ...x, loading: true, error: null }));
    try { const data = await fn(); if (alive.current && mine === turn.current) setS({ data, error: null, loading: false }); return data; } catch (error) { if (alive.current && mine === turn.current) setS((x) => ({ ...x, error, loading: false })); return undefined; }
  }, deps);
  useEffect(() => { setS({ data: undefined, error: null, loading: true }); void reload(true); }, deps);
  return { ...s, reload: () => reload(true), set: (data) => setS((x) => ({ ...x, data: typeof data === 'function' ? data(x.data) : data })) };
}
/** Muestra el resultado de useLoad: esqueleto, error o contenido. */
export function Loaded({ from, rows, height, children }) {
  if (from.data === undefined) return from.error ? html`<${Empty} title="No se ha podido cargar" actions=${html`<${Btn} icon="refresh" onClick=${from.reload}>Reintentar<//>`}>${from.error.message}<//>` : html`<${Skeleton} rows=${rows} height=${height} />`;
  return typeof children === 'function' ? children(from.data) : children;
}

/* ---------- menús ---------- */
/** Menú desplegable. `items`: { label, icon, hint, run, href, danger, disabled, checked } | '-' | { title }. */
/** Pantalla de móvil: los menús y las ventanas salen desde abajo, al alcance del pulgar. */
export const NARROW = matchMedia('(max-width: 760px)');
// Tocar fuera de una hoja solo la cierra: no pulsa además lo que hubiera debajo.
const swallow = () => { const stop = (e) => { e.preventDefault(); e.stopPropagation(); }; document.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', stop, true), 400); };

export function Menu({ label, icon = 'more', items, children, kind = '', size = '', title, align = 'end', class: cls, badge }) {
  const [at, setAt] = useState(null), sheet = !!at?.sheet;
  const btn = useRef(), pop = useRef();
  const close = (focus) => { setAt(null); if (focus) btn.current?.focus(); };
  useEffect(() => {
    if (!at) return undefined;
    const out = (e) => { if (pop.current?.contains(e.target) || btn.current?.contains(e.target)) return; close(); if (sheet) swallow(); };
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(true); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const all = [...pop.current.querySelectorAll('[role^=menuitem]:not([disabled])')];
      all[(all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
    };
    // En un móvil, al abrirlo se cierra el teclado y cambia el alto: se recoloca. Si cambia el ancho, se cierra.
    const wide = innerWidth, gone = () => (innerWidth === wide ? setAt((a) => a && { ...a }) : close());
    document.addEventListener('pointerdown', out, true);
    document.addEventListener('keydown', key, true);
    addEventListener('resize', gone);
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true); removeEventListener('resize', gone); };
  }, [at]);
  useLayoutEffect(() => {
    if (!at || !pop.current) return;
    const p = pop.current;
    // En la capa de arriba del navegador: ni lo recorta un contenedor ni lo tapa nada.
    if (p.showPopover && !p.matches(':popover-open')) p.showPopover();
    if (sheet) { p.style.visibility = 'visible'; if (!p.contains(document.activeElement)) (p.querySelector('input') || p).focus({ preventScroll: true }); return; }
    // Que no se salga de la ventana, ni por abajo ni por los lados.
    const r = btn.current.getBoundingClientRect(), w = p.offsetWidth, hgt = p.offsetHeight;
    const below = r.bottom + 6 + hgt <= innerHeight || r.top < hgt;
    const top = Math.max(8, below ? Math.min(r.bottom + 6, innerHeight - hgt - 8) : r.top - hgt - 6);
    const left = Math.min(Math.max(8, align === 'end' ? r.right - w : r.left), innerWidth - w - 8);
    p.style.top = `${top}px`;
    p.style.left = `${left}px`;
    // Dentro de un contenedor con transform o backdrop-filter (la barra superior), «fixed» se cuenta desde él y
    // no desde la ventana: se mide dónde ha quedado y se corrige la diferencia.
    // (Sin la animación de entrada, que desplaza la caja mientras dura.)
    p.style.animation = 'none';
    const got = p.getBoundingClientRect();
    p.style.animation = '';
    if (Math.abs(got.left - left) > 0.5 || Math.abs(got.top - top) > 0.5) { p.style.left = `${2 * left - got.left}px`; p.style.top = `${2 * top - got.top}px`; }
    p.style.visibility = 'visible';
    p.querySelector('input, [role^=menuitem]:not([disabled])')?.focus({ preventScroll: true });
  }, [at]);
  const list = at && (typeof items === 'function' ? items() : items).filter(Boolean);
  return html`
    <button ref=${btn} type="button" class=${cx(label == null && !children ? 'icon-btn' : 'btn', kind && `btn-${kind}`, size && (label == null && !children ? size : `btn-${size}`), cls)} title=${title} aria-label=${typeof label === 'string' ? label : title} aria-haspopup="menu" aria-expanded=${!!at}
      onClick=${(e) => { e.preventDefault(); e.stopPropagation(); setAt(at ? null : { sheet: NARROW.matches }); }}>
      ${children || html`${icon && html`<${Icon} name=${icon} size=${size === 'sm' ? 15 : 17} />`}${label != null && html`<span>${label}</span><${Icon} name="down" size=${14} />`}`}${badge > 0 && html`<b class="count">${badge}</b>`}
    </button>
    ${at && html`<div ref=${pop} class=${cx('menu', sheet && 'sheet')} popover="manual" role="menu" tabindex="-1" style="visibility:hidden" onClick=${(e) => e.stopPropagation()}>
      ${sheet && title && !list[0]?.title && html`<div class="menu-title">${title}</div>`}
      ${list.map((it, i) => {
        if (it === '-') return html`<hr key=${i} />`;
        if (it.title) return html`<div key=${i} class="menu-title">${it.title}</div>`;
        if (it.render) return html`<div key=${i}>${it.render(close)}</div>`;
        const inner = html`${it.mark || (it.icon && html`<${Icon} name=${it.icon} size=${16} />`)}<span class="grow">${it.label}${it.hint && html`<small>${it.hint}</small>`}</span>${it.checked && html`<${Icon} name="check" size=${15} />`}${it.kbd && html`<${Kbd}>${it.kbd}<//>`}`;
        return it.href && !it.disabled ? html`<a key=${i} role="menuitem" href=${it.href} target=${it.target} rel=${it.target ? 'noopener' : undefined} onClick=${() => { close(); it.run?.(); }}>${inner}</a>`
          : html`<button key=${i} type="button" role="menuitem" class=${cx(it.danger && 'danger')} disabled=${it.disabled} title=${it.why} onClick=${() => { close(); void attempt(async () => { await it.run(); }); }}>${inner}</button>`;
      })}
    </div>`}`;
}

/* ---------- diálogos ---------- */
const dialogs = store({ list: [] });
/** Abre un componente como diálogo. Recibe `close(valor)`; la promesa se resuelve con ese valor. */
export const open = (Comp, props = {}) => new Promise((resolve) => {
  const id = ++seq;
  const close = (value) => { dialogs.set((s) => ({ list: s.list.filter((d) => d.id !== id) })); resolve(value); };
  dialogs.set((s) => ({ list: [...s.list, { id, Comp, props, close }] }));
});
export const closeDialogs = () => { for (const d of dialogs.get().list) d.close(); };
export const Dialogs = () => dialogs.use().list.map((d) => html`<${d.Comp} key=${d.id} ...${d.props} close=${d.close} />`);

export function Dialog({ title, icon, width = 560, onClose, onBack, foot, children, class: cls, side, bare }) {
  const ref = useRef(), down = useRef(false);
  useLayoutEffect(() => { ref.current.showModal(); }, []);
  return html`<dialog ref=${ref} class=${cx('dialog', side && 'side', cls)} style=${`--w:${width}px`} aria-label=${title}
    onCancel=${(e) => { e.preventDefault(); if (e.target === ref.current) onClose(); }}
    onMouseDown=${(e) => { down.current = e.target === ref.current; }} onClick=${(e) => { if (down.current && e.target === ref.current) onClose(); }}>
    <div class="dialog-box">
      ${!bare && html`<header>${onBack && html`<button type="button" class="icon-btn" aria-label="Volver" title="Volver" onClick=${onBack}><${Icon} name="left" /></button>`}${icon && html`<span class="page-icon"><${Icon} name=${icon} size=${18} /></span>`}<h2 class="grow">${title}</h2><button type="button" class="icon-btn" aria-label="Cerrar" onClick=${() => onClose()}><${Icon} name="x" /></button></header>`}
      <div class="dialog-body">${children}</div>
      ${foot && html`<footer>${foot}</footer>`}
    </div>
  </dialog>`;
}

export const confirm = ({ title, text, yes = 'Aceptar', no = 'Cancelar', danger, children }) => open(({ close }) => html`
  <${Dialog} title=${title} width=${440} onClose=${() => close(false)} foot=${html`<${Btn} kind="ghost" onClick=${() => close(false)}>${no}<//><${Btn} kind=${danger ? 'danger' : 'primary'} autofocus onClick=${() => close(true)}>${yes}<//>`}>
    ${text && html`<p>${text}</p>`}${children}
  <//>`);

let fid = 0;
/** Un campo: { name, label, type, value, options, placeholder, hint, required, rows, when(valores), mono }. */
export function Field({ f, value, set, values }) {
  const [id] = useState(() => `f${++fid}`);
  const common = { id, name: f.name, placeholder: f.placeholder, required: f.required, disabled: f.disabled, 'aria-describedby': f.hint ? `${id}h` : undefined, class: cx(f.mono && 'mono') };
  const on = (e) => set(e.target.value);
  const hint = f.hint && html`<small id=${`${id}h`}>${typeof f.hint === 'function' ? f.hint(values) : f.hint}</small>`;
  if (f.type === 'note') return html`<div class="field"><p class="muted">${f.label}</p></div>`;
  if (f.type === 'checkbox') return html`<div class="field check"><${Switch} checked=${!!value} onChange=${set} label=${f.label} disabled=${f.disabled} /><div><label onClick=${() => !f.disabled && set(!value)}>${f.label}</label>${hint}</div></div>`;
  if (f.type === 'choice') return html`<div class="field"><span class="label">${f.label}</span><div class="choices" role="radiogroup" aria-label=${f.label}>${f.options.map((o) => html`
    <button key=${o.value} type="button" role="radio" aria-checked=${value === o.value} disabled=${o.disabled} class="choice" onClick=${() => set(o.value)}>${o.icon && html`<${Icon} name=${o.icon} size=${18} />`}<span><strong>${o.label}</strong>${o.hint && html`<small>${o.hint}</small>`}</span></button>`)}</div>${hint}</div>`;
  let control;
  if (f.type === 'select') control = html`<select ...${common} value=${value ?? ''} onChange=${on}>${f.options.map((o) => html`<option key=${o.value ?? o} value=${o.value ?? o} disabled=${o.disabled}>${o.label ?? o}</option>`)}</select>`;
  else if (f.type === 'textarea') control = html`<textarea ...${common} rows=${f.rows || 4} spellcheck=${!f.mono} value=${value ?? ''} onInput=${on} />`;
  else control = html`<div class="with-end"><input ...${common} type=${f.type || 'text'} value=${value ?? ''} list=${f.list && `${id}l`} autocomplete=${f.autocomplete || 'off'} spellcheck=${false} onInput=${on} />${f.end?.(value, set)}</div>${f.list && html`<datalist id=${`${id}l`}>${f.list.map((o) => html`<option key=${o} value=${o} />`)}</datalist>`}`;
  return html`<div class="field"><label class="label" for=${id}>${f.label}${!f.required && f.optional !== false && f.type !== 'select' && html` <em>opcional</em>`}</label>${control}${hint}</div>`;
}
export const Fields = ({ fields, values, set }) => fields.filter((f) => f && (!f.when || f.when(values))).map((f) => html`<${Field} key=${f.name || f.label} f=${f} value=${values[f.name]} values=${values} set=${(v) => set(f.name, v)} />`);
export const initial = (fields) => Object.fromEntries(fields.filter((f) => f?.name).map((f) => [f.name, f.value ?? (f.type === 'checkbox' ? false : f.type === 'select' || f.type === 'choice' ? (f.options[0]?.value ?? f.options[0]) : '')]));

/**
 * Formulario en un diálogo. `fields` y `submit` (el texto del botón) pueden ser funciones de los valores. `onSubmit(valores)` puede ser asíncrona:
 * si falla, el error se ve en el propio formulario. Se resuelve con lo que devuelva (o true) y con undefined si se cancela.
 */
export const form = ({ title, icon, intro, fields, submit = 'Guardar', danger, width, onSubmit = (v) => v, extra }) => open(({ close }) => {
  const list = (v) => (typeof fields === 'function' ? fields(v) : fields).filter(Boolean);
  const [touched, setValues] = useState({});
  // Con `fields` como función pueden aparecer campos nuevos: hasta que se tocan, valen lo que digan ellos.
  const values = { ...initial(list({ ...initial(list({})), ...touched })), ...touched };
  const [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const ref = useRef(), alive = useAlive();
  useEffect(() => { ref.current.querySelector('.choice[aria-checked=true], input:not([type=checkbox]), textarea, select')?.focus(); }, []);
  const send = async (e) => {
    e?.preventDefault();
    if (busy) return;
    const shown = list(values).filter((f) => f.name && (!f.when || f.when(values)));
    const missing = shown.find((f) => f.required && !String(values[f.name] ?? '').trim());
    if (missing) { setError(`Falta «${missing.label}»`); ref.current.querySelector(`[name="${missing.name}"]`)?.focus(); return; }
    setBusy(true); setError(null);
    try { const r = await onSubmit(values); close(r === undefined ? true : r); } catch (err) { if (alive.current) { setError(err.message); setBusy(false); } }
  };
  return html`<${Dialog} title=${title} icon=${icon} width=${width} onClose=${() => !busy && close()} foot=${html`${extra?.(values, close)}<span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind=${danger ? 'danger' : 'primary'} busy=${busy} onClick=${() => { void send(); }}>${typeof submit === 'function' ? submit(values) : submit}<//>`}>
    ${intro && html`<p class="intro">${intro}</p>`}
    <form ref=${ref} onSubmit=${send} onKeyDown=${(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(e); }}>
      <${Fields} fields=${list(values)} values=${values} set=${(k, v) => { setError(null); setValues((x) => ({ ...x, [k]: v })); }} />
      <input type="submit" hidden />
    </form>
    ${error && html`<${Note} kind="error">${error}<//>`}
  <//>`;
});

/* ---------- salida de programas ---------- */
export function Log({ lines, class: cls }) {
  const ref = useRef(), stick = useRef(true);
  useLayoutEffect(() => { const el = ref.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [lines.length]);
  return html`<pre ref=${ref} class=${cx('log', cls)} tabindex="0" onScroll=${(e) => { const t = e.currentTarget; stick.current = t.scrollHeight - t.scrollTop - t.clientHeight < 24; }}>${lines.map((l, i) => html`<div key=${i} class=${cx(l.stream === 'info' && 'l-info', l.stream === 'success' && 'l-ok', (l.stream === 'warn') && 'l-warn', l.stream === 'error' && 'l-err')}>${plain(l.line)}</div>`)}</pre>`;
}
function RunView({ s, title, icon, okText = 'Terminado', failText = 'No ha terminado bien', actions, width = 680, quiet = 'Algunas instalaciones (npm, por ejemplo) no enseñan el progreso mientras descargan y tardan un par de minutos.', close }) {
  const { lines, end, id } = s.use(), [now, setNow] = useState(Date.now());
  // El reloj solo corre mientras trabaja: así se ve que sigue vivo aunque no escriba nada.
  useEffect(() => { if (end) return undefined; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [end]);
  useEffect(() => { if (!id) return undefined; showing(id, true); return () => showing(id, false); }, [id]);
  const secs = Math.max(0, Math.floor((now - s.started) / 1000)), clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  // En un panel lateral: pulsar fuera lo cierra y la tarea sigue; se vuelve a ella desde el botón de la barra superior.
  return html`<${Dialog} title=${title} icon=${icon} width=${width} side class="run" onBack=${id && (() => { close(end); showPanel(); })} onClose=${() => close(end)} foot=${html`
      <span class="run-state">${!end ? html`<${Spinner} label=${secs >= 3 ? `En marcha… ${clock}` : 'En marcha…'} />` : end.ok ? html`<${Tag} kind="ok" icon="check">${okText}<//>` : html`<${Tag} kind="danger" icon="alert">${end.error || failText}<//>`}</span><span class="grow" />
      ${end ? html`${actions?.(end, close)}<${Btn} kind=${end.ok && !actions ? 'primary' : ''} onClick=${() => close(end)}>Cerrar<//>` : html`${id && html`<${Btn} kind="ghost" icon="stop" onClick=${() => cancelTask(id)}>Cancelar<//>`}<${Btn} icon="down" title="Se vuelve a ver desde «En marcha», en la barra superior" onClick=${() => close()}>Seguir en segundo plano<//>`}`}>
    <${Log} lines=${lines.length ? lines : [{ line: end ? 'Sin salida.' : 'Esperando la salida del programa…', stream: 'info' }]} class="tall" />
    ${!end && now - s.last > 8000 && quiet && html`<p class="run-quiet muted small" role="status"><${Icon} name="info" size=${14} />Sigue trabajando aunque no escriba nada. ${quiet}</p>`}
  <//>`;
}
/**
 * Enseña una tarea del servidor en un diálogo que se puede cerrar: la tarea sigue, y se ve en el panel «Tareas».
 * Se resuelve al terminar la tarea y cerrarse el diálogo, con { ok, error?, background }: `background` dice que terminó
 * con el diálogo ya cerrado, y entonces no conviene cambiar de página a quien esté haciendo otra cosa.
 */
export function runView({ run, autoClose, id = null, started = Date.now(), title, icon = 'terminal', ...rest }) {
  const s = store({ lines: [], end: null, id });
  s.started = started; s.last = Date.now();
  const buf = [];
  let timer = null, shut = null, hidden = false;
  const flush = () => { clearTimeout(timer); timer = null; s.set({ lines: [...buf] }); };
  const push = (l) => { buf.push(l); s.last = Date.now(); if (buf.length > 4000) buf.splice(0, 1000); timer ??= setTimeout(flush, 60); };
  // Con esto el servidor sabe cómo llamar a la tarea, y esta página cuál es.
  push.meta = { title, icon };
  push.task = (tid) => { s.set({ id: tid }); void loadTasks(); };
  const done = run(push).catch((e) => ({ ok: false, error: e.message })).then((r) => { flush(); s.set({ end: r }); void loadTasks(); if (r.ok && autoClose && !hidden) shut?.(r); return r; });
  return new Promise((resolve) => {
    void open((p) => { shut = p.close; return html`<${RunView} s=${s} title=${title} icon=${icon} ...${rest} ...${p} />`; }).then(() => { hidden = !s.get().end; void done.then((r) => resolve({ ...r, background: hidden })); });
  });
}
/** Ejecuta algo que va contando lo que hace y lo muestra. `run(onLine)` devuelve { ok, error? }. */
export const runDialog = runView;
