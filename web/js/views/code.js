// Editor: VS Code dentro del dashboard (la página lo abre directamente), en una pestaña aparte o el de escritorio. Es el
// servidor web oficial de VS Code. Un solo servidor por proyecto y tantos VS Code como carpetas se abran: cada una es una pestaña, aquí o en el navegador.
import { html, store$, useEffect, useRef, useState, baseName, cx } from '../lib.js';
import { post } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Empty, Loaded, Log, Menu, Note, PageHead, Spinner, attempt, toast, useLoad } from '../ui.js';
import { useFrame, setFrame, dropFrame, frameOf } from '../frames.js';
import { navigate } from '../router.js';
import { apps, href, loadApps } from '../state.js';
import { pickFolder } from '../dialogs.js';
import { Row } from '../list.js';

const BUSY = { starting: 'Arrancando VS Code…', installing: 'Descargando VS Code (solo la primera vez, unos 10 MB)…' };
const WHERE = 'neco-code-where'; // 'here' (dentro del dashboard) o 'tab' (pestaña del navegador): se recuerda lo último elegido
const ALL = '.'; // todo el proyecto
export const desktop = (id, dir = '') => attempt(() => post(`/api/hub/projects/${id}/editor`, { dir }), 'Abriendo VS Code de escritorio');

/* ---------- direcciones ---------- */
const slash = (p) => String(p || '').replace(/\\/g, '/').replace(/(.)\/+$/, '$1');
const outside = (f) => /^([a-z]:)?\//i.test(f);
const absolute = (root, f) => (outside(f) ? f : f === ALL ? slash(root) : `${slash(root)}/${f}`);
/** Una carpeta elegida en el disco: relativa al proyecto si está dentro. */
function toFolder(root, path) {
  const r = slash(root), p = slash(path), same = (a, b) => a.toLowerCase() === b.toLowerCase();
  return same(p, r) ? ALL : same(p.slice(0, r.length + 1), `${r}/`) ? p.slice(r.length + 1) : p;
}
/**
 * La dirección de VS Code web con una carpeta abierta y, si se pide, un fichero en su línea. VS Code lee el parámetro
 * `payload`: openFile con la URI del fichero en el servidor (vscode-remote://<host>/<ruta>) y gotoLineMode para ir a «:línea».
 */
function address(url, root, folder, file, line) {
  const u = new URL(url, location.href), rooted = (p) => `/${p.replace(/^\/+/, '')}`;
  u.searchParams.set('folder', rooted(absolute(root, folder)));
  if (file) u.searchParams.set('payload', JSON.stringify([['openFile', `vscode-remote://${location.host}${encodeURI(rooted(`${slash(root)}/${file}`))}${line ? `:${Number(line)}` : ''}`], ...(line ? [['gotoLineMode', 'true']] : [])]));
  return u.href;
}

/* ---------- lo que está abierto: [{ f: carpeta, tab: en el navegador }] ---------- */
const OPEN = (id) => `neco-code-open:${id}`;
const readOpen = (id) => { try { const l = JSON.parse(store$.get(OPEN(id), '[]')); return Array.isArray(l) ? l.filter((x) => typeof x?.f === 'string') : []; } catch { return []; } };
const writeOpen = (id, list) => { store$.set(OPEN(id), list.length ? JSON.stringify(list) : null); dispatchEvent(new Event('neco-code')); };
const mark = (id, f, tab) => { const l = readOpen(id), i = l.findIndex((x) => x.f === f); writeOpen(id, i < 0 ? [...l, { f, tab }] : l.map((x, k) => (k === i ? { f, tab } : x))); };
const keyOf = (id, f) => `code:${id}:${f}`;
/** La que ya tiene ese fichero a mano: la carpeta abierta más cercana o, si no hay ninguna, el proyecto. */
const holder = (list, file) => list.map((x) => x.f).filter((f) => f !== ALL && file.startsWith(`${f}/`)).sort((a, b) => b.length - a.length)[0] || ALL;

/* ---------- pestañas del navegador ---------- */
const windows = {};
const windowName = (id, f) => `neco-code-${id}-${f}`;
const alive = (id, f) => { const w = windows[keyOf(id, f)]; return w && !w.closed ? w : null; };
/** Abre una carpeta en su pestaña del navegador, arrancando VS Code si hace falta. Si ya la tiene, se trae al frente. */
export async function openFolderTab(p, folder = ALL, { file, line } = {}) {
  const known = alive(p.id, folder), w = known || window.open('', windowName(p.id, folder));
  if (!w) { toast('El navegador no ha dejado abrir la pestaña: permite las ventanas emergentes de esta página', 'error'); return; }
  windows[keyOf(p.id, folder)] = w;
  w.focus();
  let blank = true;
  try { blank = w.location.href === 'about:blank'; } catch { /* ha ido a otra web: se vuelve a cargar */ }
  if (blank) { w.document.title = 'VS Code'; w.document.body.style.cssText = 'margin:0;display:grid;place-items:center;height:100vh;background:#14111c;color:#cfc8dc;font:15px system-ui,sans-serif'; w.document.body.textContent = 'Arrancando VS Code…'; }
  store$.set(WHERE, 'tab');
  dropFrame(keyOf(p.id, folder));
  mark(p.id, folder, true);
  try {
    const was = await p.api.get('/code'), s = was.state === 'running' ? was : await p.api.post('/code/start');
    if (blank || file || was.state !== 'running') w.location.replace(address(s.url, p.info.root, folder, file, line));
  } catch (e) { w.close(); toast(e.message, 'error'); }
}
function closeWindow(id, f, tab) {
  // Tras recargar el dashboard se ha perdido la referencia: por su nombre se recupera.
  (alive(id, f) || (tab ? window.open('', windowName(id, f)) : null))?.close();
  delete windows[keyOf(id, f)];
}

/* ---------- página ---------- */
const lastSeen = {}; // la última que se vio de cada proyecto: a la que se vuelve desde el menú
const nameOf = (p, f) => (f === ALL ? p.info?.name || 'Todo el proyecto' : baseName(f));
const at = (f) => href('editor', '', `folder=${encodeURIComponent(f)}`);

function useOpen(id) {
  const [list, setList] = useState(() => readOpen(id));
  useEffect(() => {
    const read = () => setList(readOpen(id));
    read();
    addEventListener('neco-code', read); addEventListener('storage', read);
    return () => { removeEventListener('neco-code', read); removeEventListener('storage', read); };
  }, [id]);
  return list;
}
/** Las carpetas que se pueden abrir: el proyecto, cada app del workspace o la que se elija. */
function useFolders(p) {
  const s = apps.use();
  useEffect(() => { void loadApps(); }, [p.id, p.version]);
  const list = s.key === `${p.id}` ? s.list || [] : [];
  return [{ f: ALL, name: 'Todo el proyecto', icon: 'home', hint: p.info?.root }, ...list.filter((a) => a.exists && !a.project && a.path !== ALL).map((a) => ({ f: slash(a.path), name: a.name, icon: a.mode === 'local' ? 'folder' : 'repo', hint: a.path }))];
}
/** Abre una carpeta en VS Code dentro del dashboard. */
export const openFolderHere = (f = ALL) => { store$.set(WHERE, 'here'); return navigate(at(f)); };
const pick = async (p) => { const path = await pickFolder({ title: 'Abrir una carpeta en VS Code', start: p.info?.root, hint: 'Vale cualquier carpeta de tu ordenador.', action: 'Abrir' }); return path ? toFolder(p.info?.root, path) : null; };

function Tab({ p, x, on, close }) {
  const label = nameOf(p, x.f);
  return html`<div class=${cx('code-tab', on && 'on')} title=${x.f === ALL ? 'Todo el proyecto' : x.f}><a href=${at(x.f)} aria-current=${on ? 'page' : undefined}><${Icon} name=${x.tab ? 'external' : x.f === ALL ? 'home' : 'folder'} size=${15} /><span>${label}</span></a><button type="button" aria-label=${`Cerrar ${label}`} title="Cerrar" onClick=${() => close(x)}><${Icon} name="x" size=${13} /></button></div>`;
}

/** Antes de la primera descarga, tras cerrarlo o si no arranca: qué carpeta abrir. */
function Start({ p, folders, here, inTab, s }) {
  const other = async (fn) => { const f = await pick(p); if (f) fn(f); };
  const actions = (f) => html`<${Btn} size="sm" kind="primary" icon="play" onClick=${() => here(f)}>Abrir aquí<//><${Btn} size="sm" icon="external" title="En una pestaña nueva" aria-label="En una pestaña nueva" onClick=${() => inTab(f)} />${!outside(f) && html`<${Btn} size="sm" kind="ghost" icon="code" title="En el VS Code de escritorio" aria-label="En el VS Code de escritorio" onClick=${() => desktop(p.id, f === ALL ? '' : f)} />`}`;
  return html`<div class="page"><${PageHead} title="Editor" icon="code" desc="VS Code en el navegador, con tus extensiones. Abre las carpetas que quieras a la vez: cada una en su pestaña, aquí dentro o en el navegador."
      actions=${html`<${Btn} icon="folderOpen" onClick=${() => other(here)}>Otra carpeta…<//>`} />
    ${s.state === 'error' && html`<${Note} kind="error" title="VS Code no ha arrancado."><${Log} lines=${s.log.map((line) => ({ line }))} /><//>`}
    <ul class="lrows">${folders.map((d) => html`<${Row} key=${d.f} icon=${d.icon} title=${d.name} text=${d.hint} actions=${actions(d.f)} />`)}</ul>
    ${!s.cli && html`<p class="muted small">La primera vez se descarga el servidor oficial de VS Code (unos 10 MB). Solo se entra a través de Necodemicon.</p>`}
  </div>`;
}

export function editor({ p, route }) {
  const st = useLoad(() => p.api.get('/code'), [p.id]), s = st.data, running = s?.state === 'running';
  const list = useOpen(p.id), folders = useFolders(p);
  // ?folder=<ruta>: esa carpeta (una app del workspace, u otra del disco). ?open=<ruta>&line=<n>: ese fichero (desde los
  // TODO, la actividad…), en la carpeta abierta que lo tenga.
  const file = route?.query.get('open'), line = route?.query.get('line'), asked = route?.query.get('folder') || (file ? holder(list, file) : null);
  const now = asked || (list.find((x) => x.f === lastSeen[p.id]) || list[0])?.f || null, x = list.find((i) => i.f === now);
  const key = keyOf(p.id, now), here = running && !!x && !x.tab, slot = useFrame(key, here);
  // Se abre al entrar, salvo si se acaba de cerrar (?closed=1) o si aún hay que descargarlo: eso se pide una vez.
  const closed = route?.query.get('closed') === '1', auto = !!s && !asked && !closed && !!s.cli && (s.state === 'stopped' || (running && !list.length)), opening = useRef(false);
  const soon = auto || (asked && s?.cli && s.state === 'stopped' && x && !x.tab);
  useEffect(() => { if (now) lastSeen[p.id] = now; }, [now]);
  // Con la misma sesión de VS Code, la dirección solo cambia para abrir otro fichero: si no, se recargaría al volver.
  useEffect(() => { if (here && (file || frameOf(key)?.session !== s.url)) setFrame(key, { url: address(s.url, p.info.root, now, file, line), session: s.url, title: `VS Code: ${nameOf(p, now)}`, project: p.id }); }, [here, key, file, line, s?.url]);
  // Mientras arranca o descarga, se consulta cada segundo para enseñar el progreso.
  useEffect(() => { if (!BUSY[s?.state]) return undefined; const t = setInterval(() => void st.reload(), 1000); return () => clearInterval(t); }, [s?.state]);
  useEffect(() => {
    if (!auto) { opening.current = false; return; }
    if (opening.current) return;
    opening.current = true;
    // Al pararse el servidor, las que estaban en otra pestaña dejaron de funcionar: vuelven aquí.
    if (list.length) writeOpen(p.id, list.map((i) => ({ ...i, tab: false }))); else mark(p.id, ALL, false);
    if (!running) start();
  }, [auto]);
  // La pestaña del navegador se ha cerrado: se ve aquí.
  useEffect(() => { if (running && !asked && x?.tab && windows[key]?.closed) { delete windows[key]; mark(p.id, now, false); } }, [running, asked, key, x?.tab]);
  const start = () => { void p.api.post('/code/start').catch(() => null).then(() => st.reload()); setTimeout(() => void st.reload(), 300); };
  const inTab = (f) => { void openFolderTab(p, f).then(() => st.reload()); setTimeout(() => void st.reload(), 300); void navigate(at(f), { replace: true }); };
  const inside = (f) => {
    store$.set(WHERE, 'here');
    if (f) { if (list.find((i) => i.f === f)?.tab) closeWindow(p.id, f); mark(p.id, f, false); void navigate(at(f), { replace: f === now }); }
    if (!running) start();
  };
  // Lo que pide la dirección se abre solo, donde se eligió la última vez.
  useEffect(() => {
    if (!asked || !s || BUSY[s.state] || (x && running && !(file && x.tab))) return;
    if (x ? x.tab : store$.get(WHERE) === 'tab') {
      // Ya se está abriendo, o la página se ha recargado y el navegador no dejaría abrir otra pestaña sin un clic.
      if ((alive(p.id, asked) && !file) || navigator.userActivation?.isActive === false) return;
      void openFolderTab(p, asked, { file, line }).then(() => st.reload());
    } else { mark(p.id, asked, false); if (!running && s.state !== 'error') start(); }
  }, [asked, file, line, !!s]);

  // Se quita antes de la dirección: si se quedara (?folder=…), se volvería a abrir.
  const closeAll = async () => {
    await navigate(href('editor', '', 'closed=1'), { replace: true });
    for (const i of list) { dropFrame(keyOf(p.id, i.f)); closeWindow(p.id, i.f, i.tab); }
    writeOpen(p.id, []);
    await attempt(() => p.api.post('/code/stop')); await st.reload();
  };
  const close = async (i) => {
    if (list.length < 2) { await closeAll(); return; }
    if (i.f === now) { const k = list.indexOf(i), next = list[k + 1] || list[k - 1]; await navigate(at(next.f), { replace: true }); }
    dropFrame(keyOf(p.id, i.f)); closeWindow(p.id, i.f, i.tab);
    writeOpen(p.id, list.filter((o) => o.f !== i.f));
  };
  const add = async () => { const f = await pick(p); if (f) inside(f); };

  if (!s) return html`<div class="page"><${Loaded} from=${st} rows=${2} height=${120}>${() => null}<//></div>`;
  if (BUSY[s.state] || soon) return html`<div class="page"><${PageHead} title="Editor" icon="code" /><div class="card"><${Spinner} label=${BUSY[s.state] || BUSY.starting} />${s.log.length > 0 && html`<${Log} lines=${s.log.map((l) => ({ line: l }))} />`}</div></div>`;
  if (!running || !x) return html`<${Start} p=${p} folders=${folders} here=${inside} inTab=${inTab} s=${s} />`;
  const rest = folders.filter((d) => !list.some((i) => i.f === d.f));
  return html`<div class="page full framed">
    <div class="frame-bar code-bar">
      <nav class="code-tabs" aria-label="Carpetas abiertas en VS Code">${list.map((i) => html`<${Tab} key=${i.f} p=${p} x=${i} on=${i.f === now} close=${close} />`)}</nav>
      <${Menu} size="sm" kind="ghost" icon="plus" title="Abrir otra carpeta" align="start" items=${[{ title: 'Abrir otra carpeta' }, ...rest.map((d) => ({ label: d.name, hint: d.f === ALL ? undefined : d.hint, icon: d.icon, run: () => inside(d.f) })), { label: 'Elegir una carpeta…', icon: 'folderOpen', run: add }]} />
      <span class="grow" />
      ${!x.tab && html`<${Btn} size="sm" kind="ghost" icon="external" onClick=${() => inTab(now)}><span class="wide-only">En una pestaña nueva</span><//>`}
      <${Menu} size="sm" kind="ghost" title="Más opciones" items=${[!outside(now) && { label: 'Abrir en el VS Code de escritorio', icon: 'code', run: () => desktop(p.id, now === ALL ? '' : now) }, '-', { label: list.length > 1 ? `Cerrar los ${list.length} y parar VS Code` : 'Cerrar VS Code', icon: 'stop', run: closeAll }]} />
    </div>
    ${here ? html`<div class="frame-slot" ref=${slot} />` : html`<div class="page"><${Empty} vortex title=${`${nameOf(p, now)} está en otra pestaña del navegador`} actions=${html`<${Btn} kind="primary" icon="external" onClick=${() => openFolderTab(p, now)}>Ir a la pestaña<//><${Btn} icon="code" onClick=${() => inside(now)}>Traerlo aquí<//>`}>Si la cerraste, se vuelve a abrir. VS Code sigue arrancado hasta que cierres la última carpeta.<//></div>`}
  </div>`;
}
