// Terminal integrada, con pestañas: abajo, arriba, en una columna a la derecha, a pantalla completa o en su propia pestaña
// del navegador (/p/<proyecto>/<ws>/terminal). Las sesiones viven en el servidor: al recargar o cambiar siguen ahí.
import { html, store, useEffect, useLayoutEffect, useMedia, useRef, useState, cx, store$ } from './lib.js';
import { get, post, put, del } from './api.js';
import { projectHref } from './router.js';
import { Icon } from './icons.js';
import { Btn, Menu, Tag, attempt, confirm, form, toast } from './ui.js';

const live = new Map(); // id → { xt, fit, pane, socket, tries, ended, size (el de la terminal), want (el que cabe aquí) }
const SMALL = matchMedia('(max-width: 760px), (max-height: 480px)'), TIGHT = matchMedia('(max-width: 559px)');
const TOUCH = matchMedia('(pointer: coarse)');
export const term = store({
  scope: null, base: '', token: '', mode: 'pty', ptyError: null, open: false, page: false, tabs: [], active: null, away: null, ctrl: false,
  // En una pantalla pequeña, de entrada, entera: un panel deja sitio para poco más que el teclado.
  dock: store$.get('neco-term-dock') || (SMALL.matches ? 'full' : 'bottom'), font: Number(store$.get('neco-term-font')) || (SMALL.matches ? 11 : 13),
  height: Number(store$.get('neco-term-h')) || 0, width: Number(store$.get('neco-term-w')) || 560,
});

const THEME = {
  background: '#0d0a14', foreground: '#e6dff2', cursor: '#5ee87a', cursorAccent: '#0d0a14', selectionBackground: 'rgba(139,92,246,.45)',
  black: '#1a1424', red: '#ff6b6b', green: '#5ee87a', yellow: '#f0b04a', blue: '#7aa2ff', magenta: '#c79bff', cyan: '#5fd6e0', white: '#d8cfe8',
  scrollbarSliderBackground: 'rgba(148,136,171,.35)', scrollbarSliderHoverBackground: 'rgba(148,136,171,.55)', scrollbarSliderActiveBackground: 'rgba(148,136,171,.7)', overviewRulerBorder: '#0d0a14',
  brightBlack: '#83779a', brightRed: '#ff8f8f', brightGreen: '#8df5a3', brightYellow: '#ffcb77', brightBlue: '#a3bfff', brightMagenta: '#dcbfff', brightCyan: '#8fe9f0', brightWhite: '#ffffff',
};

/** El alto del panel: el que se le dio o, si no, algo menos de media pantalla en un móvil. */
const tall = () => term.get().height || (SMALL.matches ? Math.round(innerHeight * 0.48) : 320);

let mods = null;
const load = () => (mods ??= Promise.all([import('/vendor/xterm/lib/xterm.mjs'), import('/vendor/xterm-fit/lib/addon-fit.mjs')]).then(([x, f]) => ({ Terminal: x.Terminal, FitAddon: f.FitAddon })));

/** Tamaño con el que nace una terminal, para que el programa no se redibuje al abrirse. */
export function termSize() {
  const { dock, width, font } = term.get(), el = document.querySelector('.term-body'), main = document.querySelector('.shell-main');
  const w = el?.clientWidth || (dock === 'side' && !TIGHT.matches ? width : main?.clientWidth || innerWidth), hgt = el?.clientHeight || (dock === 'full' ? innerHeight - 100 : tall() - 42);
  return { cols: Math.max(20, Math.floor((w - 24) / (font * 0.604))), rows: Math.max(8, Math.floor((hgt - 14) / (font * 1.3))) };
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
const DOCKS = [['bottom', 'Abajo', 'dockBottom'], ['top', 'Arriba', 'dockTop'], ['side', 'En una columna a la derecha', 'dockSide'], ['full', 'A pantalla completa', 'max']];
export function dockTerminal(dock) { store$.set('neco-term-dock', dock); term.set({ dock }); toggleTerminal(true); }
/** Dónde se ve de verdad: en un móvil en vertical no cabe una columna al lado, y va abajo hasta que se gire. */
export const usePlace = () => { const { dock } = term.use(), tight = useMedia(TIGHT); return dock === 'side' && tight ? 'bottom' : dock; };
const tabHref = (project) => { const { active } = term.get(); return `${project ? projectHref(project.id, project.ws, 'terminal') : '/terminal'}${active ? `?t=${active}` : ''}`; };
/** La terminal en una pestaña del navegador. Aquí se oculta: las sesiones son las mismas. */
export function terminalInTab(project) {
  window.open(tabHref(project), '_blank', 'noopener');
  toggleTerminal(false);
}
export function setFont(px) {
  const font = Math.min(24, Math.max(8, Math.round(px)));
  if (font === term.get().font) return;
  store$.set('neco-term-font', String(font));
  term.set({ font });
  for (const t of live.values()) { t.xt.options.fontSize = font; fit(t); }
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
  socket.onopen = () => { t.tries = 0; t.lost = false; };
  socket.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === 'output') t.xt.write(m.data);
    else if (m.type === 'hello') {
      Object.assign(t, { sized: m.cols > 0, replay: m.cols > 0, size: null, want: null });
      t.xt.write('\x1bc');
      fit(t);
    } else if (m.type === 'size') {
      // En orden con la salida: cada tramo se pinta con el ancho con el que se escribió.
      t.size = { cols: m.cols, rows: m.rows };
      t.xt.write('', () => t.xt.resize(m.cols, m.rows));
      showAway(id, t);
    } else if (m.type === 'ready') t.xt.write('', () => { t.replay = false; });
    else if (m.type === 'exit') {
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
  claim();
  for (const [id, t] of live) if (!t.ended && t.socket?.readyState > 1) { t.tries = 0; connect(id, t); }
}
document.addEventListener('visibilitychange', reconnect);
addEventListener('online', reconnect);
/** Ajusta la terminal a lo que cabe aquí. El tamaño lo cambia el servidor, que avisa a todas las pantallas que la ven. */
function fit(t) {
  const want = t?.pane.offsetWidth ? t.fit.proposeDimensions() : null;
  if (!want?.cols || !want.rows) return;
  const known = t.want;
  t.want = want;
  if (!t.sized || t.ended || t.socket?.readyState !== 1) t.xt.resize(want.cols, want.rows);
  if (t.socket?.readyState === 1 && (!known || !fits(t))) t.socket.send(JSON.stringify({ type: 'resize', ...want }));
}
const fits = (t) => !t.want || (t.size?.cols === t.want.cols && t.size.rows === t.want.rows);
/** El aviso de «tamaño de otra pantalla»: se quita al momento, pero espera a salir por si es el nuestro, que aún viaja. */
function showAway(id, t) {
  clearTimeout(t.check);
  if (id !== term.get().active) return;
  if (term.get().away && fits(t)) term.set({ away: null });
  t.check = setTimeout(() => { if (id === term.get().active && live.has(id)) term.set({ away: !t.ended && t.pane.offsetWidth && !fits(t) ? t.size : null }); }, 500);
}
/** Abierta en dos pantallas, manda la que se está usando: al tocarla, escribir o volver a ella recupera su tamaño. */
function claim() { const t = live.get(term.get().active); if (t && !fits(t)) fit(t); }
addEventListener('focus', claim);
const REPLY = /^\x1b(\[[?>]?[\d;]*[cnRty]|\[[IO]$|\]|P)/;

async function mount(id, body) {
  if (live.has(id)) return live.get(id);
  const { Terminal, FitAddon } = await load();
  if (live.has(id) || !body.isConnected) return live.get(id);
  const pane = document.createElement('div');
  pane.className = 'term-pane';
  body.append(pane);
  const xt = new Terminal({ cursorBlink: true, fontFamily: "'Cascadia Mono', 'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: term.get().font, lineHeight: 1.12, scrollback: 8000, overviewRuler: { width: TOUCH.matches ? 6 : 10 }, theme: THEME, allowProposedApi: false });
  const addon = new FitAddon();
  xt.loadAddon(addon);
  xt.open(pane);
  const t = { xt, fit: addon, pane, socket: null, tries: 0, ended: false };
  live.set(id, t);
  fingers(t);
  for (const ev of ['pointerdown', 'keydown', 'input']) pane.addEventListener(ev, claim, true);
  xt.onData((data) => {
    if (t.lost) { t.lost = false; t.tries = 0; connect(id, t); return; }
    // xterm contesta solo a lo que le preguntan los programas. Lo que se repite al conectar ya se contestó en su día, y
    // con la terminal en dos pantallas responde la que tiene su tamaño.
    if (t.replay || (!fits(t) && REPLY.test(data))) return;
    // «Ctrl» de la fila de teclas: vale para la siguiente que se escriba.
    if (term.get().ctrl && data.length === 1) { term.set({ ctrl: false }); if (/^[a-z@[\\\]^_]$/i.test(data)) data = String.fromCharCode(data.toUpperCase().charCodeAt(0) & 31); }
    if (t.socket?.readyState === 1) t.socket.send(JSON.stringify({ type: 'input', data }));
  });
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

/** El dedo: arrastrar recorre lo anterior (o mueve el programa a pantalla completa) y pellizcar cambia la letra. xterm no lo trae. */
function fingers({ xt, pane }) {
  let y = 0, at = 0, rest = 0, speed = 0, glide = 0, pinch = null;
  const gap = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const move = (px, touch) => {
    const screen = pane.querySelector('.xterm-screen'), cell = screen.clientHeight / xt.rows || 14, n = Math.trunc((rest += px) / cell);
    rest -= n * cell;
    if (!n) return;
    if (xt.buffer.active.type === 'normal' && xt.modes.mouseTrackingMode === 'none') { xt.scrollLines(n); return; }
    for (let i = Math.min(Math.abs(n), 12); i > 0; i--) screen.dispatchEvent(new WheelEvent('wheel', { deltaY: Math.sign(n), deltaMode: 1, clientX: touch.clientX, clientY: touch.clientY, bubbles: true, cancelable: true }));
  };
  pane.addEventListener('touchstart', (e) => {
    cancelAnimationFrame(glide);
    rest = 0; speed = 0; y = e.touches[0].clientY; at = e.timeStamp;
    pinch = e.touches.length === 2 ? { gap: gap(e.touches), font: term.get().font } : null;
  }, { passive: true });
  pane.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (e.touches.length === 2 && pinch) { setFont(pinch.font * (gap(e.touches) / pinch.gap)); return; }
    if (e.touches.length !== 1 || pinch) return;
    const px = y - e.touches[0].clientY, ms = Math.max(1, e.timeStamp - at);
    y = e.touches[0].clientY; at = e.timeStamp; speed = 0.7 * (px / ms) + 0.3 * speed;
    move(px, e.touches[0]);
  }, { passive: false });
  pane.addEventListener('touchend', (e) => {
    if (pinch || e.touches.length || e.timeStamp - at > 60 || Math.abs(speed) < 0.25) return;
    const touch = e.changedTouches[0];
    let last = performance.now();
    const step = (now) => { const ms = now - last; last = now; move(speed * ms, touch); speed *= 0.996 ** ms; if (Math.abs(speed) > 0.03) glide = requestAnimationFrame(step); };
    glide = requestAnimationFrame(step);
  });
}

// En un iPhone el teclado tapa la página en vez de encogerla: se le quita ese alto para que se vea lo que se escribe.
// (En Android lo hace el navegador: interactive-widget, en index.html.)
const vv = window.visualViewport;
const keyboard = () => {
  const px = vv.scale < 1.05 && document.activeElement?.closest('.term') ? Math.round(innerHeight - vv.height) : 0;
  document.documentElement.style.setProperty('--kb', `${px > 90 ? px : 0}px`);
  if (px > 90) scrollTo(0, 0);
};
vv?.addEventListener('resize', keyboard);
vv?.addEventListener('scroll', keyboard);

/** Lo seleccionado o, si no hay nada (con el dedo no se puede seleccionar), lo que se ve. */
async function copyScreen() {
  const xt = live.get(term.get().active)?.xt, b = xt?.buffer.active;
  if (!xt) return;
  let text = '';
  for (let i = 0; i < xt.rows; i++) { const line = b.getLine(b.viewportY + i); if (line) text += `${line.isWrapped || !text ? '' : '\n'}${line.translateToString(!b.getLine(b.viewportY + i + 1)?.isWrapped)}`; }
  await navigator.clipboard.writeText(xt.getSelection() || text.trimEnd());
  toast('Copiado');
}
async function paste() {
  const xt = live.get(term.get().active)?.xt;
  const text = await navigator.clipboard?.readText?.().catch(() => null);
  if (text == null) throw new Error('El navegador no deja leer lo copiado. Mantén el dedo sobre el teclado para pegarlo, o entra por https.');
  xt?.paste(text);
}

// Lo que no tiene el teclado de un móvil. Las flechas se repiten al mantenerlas.
const KEYS = [['Esc', '\x1b'], ['Tab', '\t'], ['Ctrl'], ['←', 'D', 'Izquierda'], ['↑', 'A', 'Arriba'], ['↓', 'B', 'Abajo'], ['→', 'C', 'Derecha'], ['^C', '\x03', 'Interrumpir (Ctrl C)'], ['Pegar'], ['⇧Tab', '\x1b[Z', 'Mayúsculas y Tab'], ['/', '/'], ['|', '|'], ['~', '~'], ['-', '-']];
function Keys() {
  const { ctrl } = term.use(), hold = useRef();
  const stop = () => { clearTimeout(hold.current); clearInterval(hold.current); };
  useEffect(() => stop, []);
  const press = (key, seq) => {
    const xt = live.get(term.get().active)?.xt;
    claim();
    if (key === 'Ctrl') term.set({ ctrl: !ctrl });
    else if (key === 'Pegar') void attempt(paste);
    else xt?.input(/^[A-D]$/.test(seq) ? `\x1b${xt.modes.applicationCursorKeysMode ? 'O' : '['}${seq}` : seq);
  };
  // Sin mousedown el botón no se lleva el foco, y el teclado del móvil no se cierra.
  return html`<div class="term-keys" role="toolbar" aria-label="Teclas" onMouseDown=${(e) => e.preventDefault()}>${KEYS.map(([key, seq, name]) => html`
    <button key=${key} type="button" class=${cx(key === 'Ctrl' && ctrl && 'on')} aria-label=${name || key} aria-pressed=${key === 'Ctrl' ? ctrl : undefined} onClick=${() => press(key, seq)}
      onPointerDown=${() => { stop(); if (/^[A-D]$/.test(seq)) hold.current = setTimeout(() => { hold.current = setInterval(() => press(key, seq), 70); }, 420); }} onPointerUp=${stop} onPointerLeave=${stop} onPointerCancel=${stop}>${key}</button>`)}</div>`;
}

export function TerminalDrawer({ project, page }) {
  const s = term.use(), body = useRef(), place = usePlace(), [slim, setSlim] = useState(false), small = useMedia(SMALL) || slim, touch = useMedia(TOUCH), tight = useMedia(TIGHT), side = !page && place === 'side';
  // En su pestaña siempre está abierta, y empieza por la terminal que se estaba viendo.
  useEffect(() => { if (page) { term.set({ page: true, open: true }); const want = new URLSearchParams(location.search).get('t'); if (want) term.set((x) => ({ active: x.tabs.some((t) => t.id === want) ? want : x.active })); } }, [page, s.scope, s.tabs.length > 0]);
  useLayoutEffect(() => {
    if (!s.open || !body.current) return undefined;
    let off = false;
    for (const [id, t] of live) t.pane.hidden = id !== s.active;
    if (s.active) void mount(s.active, body.current).then((t) => { if (off || !t) return; for (const [id, o] of live) o.pane.hidden = id !== s.active; requestAnimationFrame(() => { fit(t); term.set({ away: null }); showAway(s.active, t); if (!TOUCH.matches) t.xt.focus(); }); });
    return () => { off = true; };
  }, [s.active, s.open, s.scope, place]);
  useEffect(() => {
    if (!body.current) return undefined;
    // Como mucho cada 60 ms: cada cambio obliga al programa a redibujarse.
    let later = 0;
    const ro = new ResizeObserver(([e]) => { if (e.contentRect.width) setSlim(e.contentRect.width < 520); later ||= setTimeout(() => { later = 0; fit(live.get(term.get().active)); }, 60); });
    ro.observe(body.current);
    return () => { clearTimeout(later); ro.disconnect(); };
  }, []);
  const size = (hgt) => { const height = Math.round(Math.max(150, Math.min(innerHeight - 160, hgt))); store$.set('neco-term-h', String(height)); term.set({ height }); };
  const wide = (w) => { const width = Math.round(Math.max(260, Math.min(innerWidth - (innerWidth > 760 ? 520 : 240), w))); store$.set('neco-term-w', String(width)); term.set({ width }); };
  const drag = (e) => {
    e.preventDefault();
    const x = e.clientX, y = e.clientY, { offsetHeight: h0, offsetWidth: w0 } = e.currentTarget.parentElement;
    document.body.classList.add(side ? 'resizing-x' : 'resizing');
    const move = (ev) => (side ? wide(w0 + x - ev.clientX) : size(h0 + (place === 'top' ? ev.clientY - y : y - ev.clientY)));
    const up = () => { document.body.classList.remove('resizing', 'resizing-x'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const service = { label: 'Dentro de un servicio…', hint: 'En el contenedor que elijas', icon: 'server', run: () => pick() };
  const create = project
    ? [{ label: 'En el proyecto', hint: 'La carpeta del código', icon: 'folder', run: () => newTerminal({ cwd: 'root', workspace: project.ws }) }, { label: 'En la carpeta de los asistentes', hint: 'Donde se abren OpenCode, Claude…', icon: 'bot', run: () => newTerminal({ cwd: 'runtime', workspace: project.ws }) }, service]
    : [{ label: 'En tu carpeta', hint: 'La de tu usuario', icon: 'folder', run: () => newTerminal() }, service];
  const font = { render: () => html`<div class="term-font"><span class="grow">Letra</span><button type="button" class="icon-btn" aria-label="Letra más pequeña" onClick=${() => setFont(term.get().font - 1)}>A−</button><output>${s.font}</output><button type="button" class="icon-btn" aria-label="Letra más grande" onClick=${() => setFont(term.get().font + 1)}>A+</button></div>` };
  const more = [
    ...(small && !page ? [{ title: 'Dónde se ve' }, ...DOCKS.map(([id, label, icon]) => ({ label, icon, checked: place === id, disabled: id === 'side' && tight, hint: id === 'side' && tight ? 'Aquí no cabe: gira el móvil' : null, run: () => dockTerminal(id) })),
      { label: 'En una pestaña nueva', icon: 'external', href: tabHref(project), target: '_blank', run: () => toggleTerminal(false) }, '-'] : []),
    font, s.active && { label: 'Copiar lo que se ve', icon: 'copy', run: copyScreen },
  ];
  return html`<section class=${cx('term', page ? 'in-tab' : place)} hidden=${!s.open} style=${`--term-h:${tall()}px`} aria-label="Terminal integrada">
    ${!page && place !== 'full' && html`<div class="term-resize" role="separator" aria-orientation=${side ? 'vertical' : 'horizontal'} aria-label="Tamaño de la terminal" tabindex="0" onPointerDown=${drag} onKeyDown=${(e) => { if (side && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); wide(s.width + (e.key === 'ArrowLeft' ? 24 : -24)); } if (!side && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); size(tall() + ((e.key === 'ArrowUp') === (place !== 'top') ? 24 : -24)); } }} />`}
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
      ${!page && !small && html`<span class="term-docks" role="radiogroup" aria-label="Dónde se ve la terminal">${DOCKS.map(([id, name, icon]) => html`<button key=${id} type="button" role="radio" class=${cx('icon-btn', place === id && 'on')} aria-checked=${place === id} aria-label=${name} title=${name} onClick=${() => dockTerminal(id)}><${Icon} name=${icon} size=${16} /></button>`)}
        <button type="button" class="icon-btn" aria-label="En una pestaña nueva" title="En una pestaña nueva" onClick=${() => terminalInTab(project)}><${Icon} name="external" size=${15} /></button></span>`}
      <${Menu} icon=${small && !page ? DOCKS.find(([id]) => id === place)[2] : 'type'} size="sm" title=${small && !page ? 'Dónde se ve, y la letra' : 'Letra y copiar'} items=${more} />
      ${!page && html`<${Btn} icon="down" size="sm" title="Ocultar (las terminales siguen abiertas)" aria-label="Ocultar la terminal" onClick=${() => toggleTerminal(false)} />`}
    </div>
    <div class="term-body" ref=${body} />
    ${s.away && html`<button type="button" class="term-away" onClick=${claim}>Con el tamaño de otra pantalla (${s.away.cols}×${s.away.rows}). <b>Ajustar aquí</b></button>`}
    ${touch && s.tabs.length > 0 && html`<${Keys} />`}
    ${!s.tabs.length && html`<div class="term-empty"><p>No hay ninguna terminal abierta.</p><div class="actions">${create.map((c) => html`<${Btn} key=${c.label} icon=${c.icon} onClick=${c.run}>${c.label}<//>`)}</div></div>`}
  </section>`;
}
