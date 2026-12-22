// Terminal integrada, con pestañas: abajo, en una columna a la derecha, a pantalla completa o en su propia pestaña del
// navegador (/p/<proyecto>/<ws>/terminal). Las sesiones viven en el servidor, así que al recargar o cambiar siguen ahí.
import { html, store, useEffect, useLayoutEffect, useRef, cx, store$ } from './lib.js';
import { get, post, put, del } from './api.js';
import { projectHref } from './router.js';
import { Icon } from './icons.js';
import { Btn, Menu, Tag, attempt, confirm, form } from './ui.js';

const live = new Map(); // id → { xt, fit, pane, socket, tries, ended }
export const term = store({ scope: null, base: '', token: '', mode: 'pty', ptyError: null, open: false, page: false, dock: store$.get('neco-term-dock') || 'bottom', height: Number(store$.get('neco-term-h')) || 320, width: Number(store$.get('neco-term-w')) || 560, tabs: [], active: null });

const THEME = {
  background: '#0d0a14', foreground: '#e6dff2', cursor: '#5ee87a', cursorAccent: '#0d0a14', selectionBackground: 'rgba(139,92,246,.45)',
  black: '#1a1424', red: '#ff6b6b', green: '#5ee87a', yellow: '#f0b04a', blue: '#7aa2ff', magenta: '#c79bff', cyan: '#5fd6e0', white: '#d8cfe8',
  brightBlack: '#83779a', brightRed: '#ff8f8f', brightGreen: '#8df5a3', brightYellow: '#ffcb77', brightBlue: '#a3bfff', brightMagenta: '#dcbfff', brightCyan: '#8fe9f0', brightWhite: '#ffffff',
};

let mods = null;
const load = () => (mods ??= Promise.all([import('/vendor/xterm/lib/xterm.mjs'), import('/vendor/xterm-fit/lib/addon-fit.mjs')]).then(([x, f]) => ({ Terminal: x.Terminal, FitAddon: f.FitAddon })));

/** Tamaño con el que nace una terminal, para que el programa no se redibuje al abrirse. */
export function termSize() {
  const el = document.querySelector('.term-body') || document.querySelector('.shell-main');
  const w = el?.clientWidth || innerWidth - 240, hgt = term.get().open && el?.classList.contains('term-body') ? el.clientHeight : term.get().height - 42;
  return { cols: Math.max(40, Math.floor((w - 20) / 7.85)), rows: Math.max(8, Math.floor((hgt - 14) / 17)) };
}

/** Cambia de proyecto (o a la pantalla de proyectos) y recupera sus terminales. */
export async function setScope({ scope, base, token, mode, ptyError }) {
  if (term.get().scope === scope && term.get().token === token) return;
  term.set({ scope, base, token, mode, ptyError, tabs: [], active: null, open: term.get().page });
  const list = await get(`${base}/terminals`).catch(() => []);
  if (term.get().scope !== scope) return;
  term.set((s) => {
    const tabs = [...list, ...s.tabs.filter((t) => !list.some((x) => x.id === t.id))];
    return { tabs, active: s.active || tabs.at(-1)?.id || null, open: s.open || (tabs.length > 0 && store$.get('neco-term-open') === '1') };
  });
}

export function toggleTerminal(open = !term.get().open) {
  store$.set('neco-term-open', open ? '1' : null);
  term.set({ open });
}
const DOCKS = [['bottom', 'Abajo', 'dockBottom'], ['side', 'En una columna a la derecha', 'dockSide'], ['full', 'A pantalla completa', 'max']];
export function dockTerminal(dock) { store$.set('neco-term-dock', dock); term.set({ dock, open: true }); }
/** La terminal en una pestaña del navegador. Aquí se oculta: las sesiones son las mismas. */
export function terminalInTab(project) {
  const { active } = term.get();
  window.open(`${project ? projectHref(project.id, project.ws, 'terminal') : '/terminal'}${active ? `?t=${active}` : ''}`, '_blank', 'noopener');
  toggleTerminal(false);
}
/** Muestra una terminal recién creada. */
export function showTerminal(session) {
  store$.set('neco-term-open', '1');
  term.set((s) => ({ open: true, active: session.id, tabs: s.tabs.some((t) => t.id === session.id) ? s.tabs : [...s.tabs, session] }));
}
// Elegir un contenedor (containers.js, que depende de este fichero).
const pick = () => import('./containers.js').then((m) => m.pickContainer());
/** Abre una terminal nueva: `cwd` es 'root' o 'runtime' en un proyecto, o una carpeta en la pantalla de proyectos. */
export const newTerminal = (o = {}) => attempt(async () => { const s = await post(`${term.get().base}/terminals`, { ...termSize(), ...o }); showTerminal(s); return s; });

export async function closeTerminal(id, { ask = true } = {}) {
  const tab = term.get().tabs.find((t) => t.id === id);
  if (ask && tab && !tab.exited && !(await confirm({ title: `¿Cerrar «${tab.title}»?`, text: 'Se terminará lo que esté ejecutando.', yes: 'Cerrar la terminal', danger: true }))) return;
  const t = live.get(id);
  live.delete(id);
  if (t) { t.ended = true; try { t.socket?.close(); } catch { /* ya cerrada */ } t.xt.dispose(); t.pane.remove(); }
  del(`${term.get().base}/terminals/${id}`).catch(() => {});
  term.set((s) => {
    const at = s.tabs.findIndex((x) => x.id === id), tabs = s.tabs.filter((x) => x.id !== id);
    return { tabs, active: s.active === id ? (tabs[Math.max(0, at - 1)]?.id ?? null) : s.active };
  });
}
const rename = (tab) => form({ title: 'Nombre de la terminal', submit: 'Cambiar', width: 420, fields: [{ name: 'title', label: 'Nombre', value: tab.title, required: true }],
  onSubmit: async ({ title }) => { await put(`${term.get().base}/terminals/${tab.id}`, { title }); term.set((s) => ({ tabs: s.tabs.map((t) => (t.id === tab.id ? { ...t, title } : t)) })); } });

function connect(id, t) {
  // Con https (un túnel o un subdominio propio) el navegador solo deja conectar cifrado.
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/terminal/${id}?token=${encodeURIComponent(term.get().token)}`);
  t.socket = socket;
  let first = true;
  socket.onopen = () => { t.tries = 0; t.lost = false; resize(t); };
  socket.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === 'output') { if (first) t.xt.reset(); first = false; t.xt.write(m.data); } else if (m.type === 'exit') {
      t.ended = true;
      term.set((s) => ({ tabs: s.tabs.map((x) => (x.id === id ? { ...x, exited: true, exitCode: m.code } : x)) }));
      t.xt.write(`\r\n\x1b[2m[terminado${m.code ? ` con código ${m.code}` : ''}]\x1b[0m\r\n`);
    }
  };
  socket.onclose = () => {
    if (t.ended || !live.has(id)) return;
    if (++t.tries > 6) {
      t.lost = true;
      t.xt.write(`\r\n\x1b[33mSin conexión con la terminal.\x1b[0m Sigue abierta en el ordenador: pulsa una tecla para volver a intentarlo.${location.protocol === 'https:' ? '\r\n\x1b[2mSi entras por un túnel o un proxy, tiene que dejar pasar WebSocket.\x1b[0m' : ''}\r\n`);
      return;
    }
    setTimeout(() => live.has(id) && !t.ended && t.socket === socket && connect(id, t), 500 * t.tries);
  };
}
/** Vuelve a conectar lo que se haya cortado: al volver a la pestaña (el móvil corta las que no se ven) o recuperar la red. */
function reconnect() {
  if (document.hidden) return;
  for (const [id, t] of live) if (!t.ended && t.socket?.readyState > 1) { t.tries = 0; connect(id, t); }
}
document.addEventListener('visibilitychange', reconnect);
addEventListener('online', reconnect);
const resize = (t) => { if (t.socket?.readyState === 1) t.socket.send(JSON.stringify({ type: 'resize', cols: t.xt.cols, rows: t.xt.rows })); };
const fit = (t) => { if (!t || !t.pane.offsetWidth) return; try { t.fit.fit(); resize(t); } catch { /* aún sin tamaño */ } };

async function mount(id, body) {
  if (live.has(id)) return live.get(id);
  const { Terminal, FitAddon } = await load();
  if (live.has(id) || !body.isConnected) return live.get(id);
  const pane = document.createElement('div');
  pane.className = 'term-pane';
  body.append(pane);
  const xt = new Terminal({ cursorBlink: true, fontFamily: "'Cascadia Mono', 'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: 13, lineHeight: 1.12, scrollback: 8000, theme: THEME, allowProposedApi: false });
  const addon = new FitAddon();
  xt.loadAddon(addon);
  xt.open(pane);
  const t = { xt, fit: addon, pane, socket: null, tries: 0, ended: false };
  live.set(id, t);
  xt.onData((data) => { if (t.lost) { t.lost = false; t.tries = 0; connect(id, t); return; } if (t.socket?.readyState === 1) t.socket.send(JSON.stringify({ type: 'input', data })); });
  // Copiar y pegar como en el resto del equipo: Ctrl+C copia si hay algo seleccionado; Ctrl+V pega.
  xt.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown' || !(e.ctrlKey || e.metaKey) || e.altKey) return true;
    const k = e.key.toLowerCase();
    if (k === 'c' && (e.shiftKey || xt.hasSelection())) { if (xt.hasSelection()) { void navigator.clipboard.writeText(xt.getSelection()); xt.clearSelection(); } e.preventDefault(); return false; }
    return k !== 'v';
  });
  connect(id, t);
  return t;
}

export function TerminalDrawer({ project, page }) {
  const s = term.use(), body = useRef(), side = !page && s.dock === 'side';
  // En su pestaña siempre está abierta, y empieza por la terminal que se estaba viendo.
  useEffect(() => { if (page) { term.set({ page: true, open: true }); const want = new URLSearchParams(location.search).get('t'); if (want) term.set((x) => ({ active: x.tabs.some((t) => t.id === want) ? want : x.active })); } }, [page, s.scope, s.tabs.length > 0]);
  useLayoutEffect(() => {
    if (!s.open || !body.current) return undefined;
    let off = false;
    for (const [id, t] of live) t.pane.hidden = id !== s.active;
    if (s.active) void mount(s.active, body.current).then((t) => { if (off || !t) return; for (const [id, o] of live) o.pane.hidden = id !== s.active; requestAnimationFrame(() => { fit(t); t.xt.focus(); }); });
    return () => { off = true; };
  }, [s.active, s.open, s.scope, s.dock]);
  useEffect(() => {
    if (!body.current) return undefined;
    const ro = new ResizeObserver(() => fit(live.get(term.get().active)));
    ro.observe(body.current);
    return () => ro.disconnect();
  }, []);
  const size = (hgt) => { const height = Math.round(Math.min(innerHeight - 160, Math.max(150, hgt))); store$.set('neco-term-h', String(height)); term.set({ height }); };
  const wide = (w) => { const width = Math.round(Math.min(innerWidth - 520, Math.max(320, w))); store$.set('neco-term-w', String(width)); term.set({ width }); };
  const drag = (e) => {
    e.preventDefault();
    const x = e.clientX, y = e.clientY, { offsetHeight: h0, offsetWidth: w0 } = e.currentTarget.parentElement;
    document.body.classList.add(side ? 'resizing-x' : 'resizing');
    const move = (ev) => (side ? wide(w0 + x - ev.clientX) : size(h0 + y - ev.clientY));
    const up = () => { document.body.classList.remove('resizing', 'resizing-x'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const service = { label: 'Dentro de un servicio…', hint: 'En el contenedor que elijas', icon: 'server', run: () => pick() };
  const create = project
    ? [{ label: 'En el proyecto', hint: 'La carpeta del código', icon: 'folder', run: () => newTerminal({ cwd: 'root', workspace: project.ws }) }, { label: 'En la carpeta de los asistentes', hint: 'Donde se abren OpenCode, Claude…', icon: 'bot', run: () => newTerminal({ cwd: 'runtime', workspace: project.ws }) }, service]
    : [{ label: 'En tu carpeta', hint: 'La de tu usuario', icon: 'folder', run: () => newTerminal() }, service];
  return html`<section class=${cx('term', page ? 'in-tab' : s.dock)} hidden=${!s.open} style=${`--term-h:${s.height}px`} aria-label="Terminal integrada">
    ${!page && s.dock !== 'full' && html`<div class="term-resize" role="separator" aria-orientation=${side ? 'vertical' : 'horizontal'} aria-label="Tamaño de la terminal" tabindex="0" onPointerDown=${drag} onKeyDown=${(e) => { if (side && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); wide(s.width + (e.key === 'ArrowLeft' ? 24 : -24)); } if (!side && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); size(s.height + (e.key === 'ArrowUp' ? 24 : -24)); } }} />`}
    <div class="term-bar">
      <div class="term-tabs" role="tablist" aria-label="Terminales">${s.tabs.map((t) => html`
        <div key=${t.id} class=${cx('term-tab', t.id === s.active && 'on', t.exited && 'ended')}>
          <button type="button" role="tab" aria-selected=${t.id === s.active} title="Doble clic para cambiar el nombre" onClick=${() => term.set({ active: t.id })} onDblClick=${() => rename(t)} onAuxClick=${(e) => { if (e.button === 1) void closeTerminal(t.id); }}><${Icon} name="terminal" size=${14} /><span>${t.title}</span></button>
          <button type="button" class="x" aria-label=${`Cerrar ${t.title}`} onClick=${() => closeTerminal(t.id)}><${Icon} name="x" size=${13} /></button>
        </div>`)}
      </div>
      <${Menu} icon="plus" size="sm" title="Nueva terminal" align="start" items=${create} />
      <span class="grow" />
      ${s.mode !== 'pty' && html`<${Tag} kind="warn" title=${s.ptyError}>modo básico<//>`}
      ${!page && html`<span class="term-docks" role="radiogroup" aria-label="Dónde se ve la terminal">${DOCKS.map(([id, name, icon]) => html`<button key=${id} type="button" role="radio" class=${cx('icon-btn', s.dock === id && 'on')} aria-checked=${s.dock === id} aria-label=${name} title=${name} onClick=${() => dockTerminal(id)}><${Icon} name=${icon} size=${16} /></button>`)}
        <button type="button" class="icon-btn" aria-label="En una pestaña nueva" title="En una pestaña nueva" onClick=${() => terminalInTab(project)}><${Icon} name="external" size=${15} /></button></span>
      <${Btn} icon="down" size="sm" title="Ocultar (las terminales siguen abiertas)" aria-label="Ocultar la terminal" onClick=${() => toggleTerminal(false)} />`}
    </div>
    <div class="term-body" ref=${body} />
    ${!s.tabs.length && html`<div class="term-empty"><p>No hay ninguna terminal abierta.</p><div class="actions">${create.map((c) => html`<${Btn} key=${c.label} icon=${c.icon} onClick=${c.run}>${c.label}<//>`)}</div></div>`}
  </section>`;
}
