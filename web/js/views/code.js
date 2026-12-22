// Editor: VS Code dentro del dashboard o en una pestaña aparte (el servidor web oficial de VS Code), o el de escritorio.
import { html, store$, useEffect, useRef, useState } from '../lib.js';
import { post } from '../api.js';
import { Btn, Empty, Loaded, Log, Note, PageHead, Spinner, attempt, toast, useLoad } from '../ui.js';
import { useFrame, setFrame, dropFrame } from '../frames.js';
import { navigate } from '../router.js';
import { href } from '../state.js';

const BUSY = { starting: 'Arrancando VS Code…', installing: 'Descargando VS Code (solo la primera vez, unos 10 MB)…' };
const WHERE = 'neco-code-where'; // 'here' (dentro del dashboard) o 'tab' (pestaña aparte): se recuerda lo último elegido
export const desktop = (id) => attempt(() => post(`/api/hub/projects/${id}/editor`), 'Abriendo VS Code de escritorio');

/**
 * La dirección de VS Code web con un fichero abierto en su línea. VS Code lee el parámetro `payload`:
 * openFile con la URI del fichero en el servidor (vscode-remote://<host>/<ruta>) y gotoLineMode para ir a «:línea».
 */
export function withFile(url, root, rel, line) {
  if (!url || !rel) return url;
  const abs = `${String(root).replace(/\\/g, '/').replace(/\/$/, '')}/${rel}`.replace(/^\/+/, '');
  const uri = `vscode-remote://${location.host}/${encodeURI(abs)}${line ? `:${Number(line)}` : ''}`;
  const payload = [['openFile', uri], ...(line ? [['gotoLineMode', 'true']] : [])];
  return `${url}${url.includes('?') ? '&' : '?'}payload=${encodeURIComponent(JSON.stringify(payload))}`;
}

/** La pestaña de VS Code de cada proyecto: si sigue abierta se trae al frente en vez de abrir otra. */
const tabs = {};
function openTab(id, url) {
  const w = tabs[id];
  if (w && !w.closed) { w.focus(); return w; }
  tabs[id] = window.open(url ? new URL(url, location.href).href : '', `neco-code-${id}`);
  if (!tabs[id]) toast('El navegador no ha dejado abrir la pestaña: permite las ventanas emergentes de esta página', 'error');
  else if (!url) { tabs[id].document.title = 'VS Code'; tabs[id].document.body.style.cssText = 'margin:0;display:grid;place-items:center;height:100vh;background:#14111c;color:#cfc8dc;font:15px system-ui,sans-serif'; tabs[id].document.body.textContent = 'Arrancando VS Code…'; }
  return tabs[id];
}

/** La misma dirección de VS Code, pero con otra carpeta del proyecto abierta. */
function inFolder(url, root, dir) {
  if (!url || !dir) return url;
  const abs = `/${String(root).replace(/\\/g, '/').replace(/^\/|\/$/g, '')}/${dir}`;
  const [base, query = ''] = url.split('?'), q = new URLSearchParams(query);
  q.set('folder', abs);
  return `${base}?${q}`;
}

export function code({ p, route }) {
  const st = useLoad(() => p.api.get('/code'), [p.id]), key = `code:${p.id}`, s = st.data;
  // ?open=<ruta>&line=<n>: abre ese fichero (desde los TODO, la actividad…).
  // ?folder=<ruta>: abre solo esa carpeta (una app del workspace).
  const file = route?.query.get('open'), folder = route?.query.get('folder'), line = route?.query.get('line'), open = file || folder;
  const url = s?.state === 'running' ? withFile(inFolder(s.url, p.info?.root, folder), p.info?.root, file, line) : null;
  const [where, setWhere] = useState(() => store$.get(WHERE, 'here'));
  const pending = useRef(null); // la pestaña abierta mientras arranca: va a VS Code cuando esté listo
  const choose = (w) => { store$.set(WHERE, w); setWhere(w); };
  const running = s?.state === 'running', here = running && where === 'here';
  const slot = useFrame(key, here);
  useEffect(() => { if (here) setFrame(key, { url, title: 'VS Code', project: p.id }); else if (s) dropFrame(key); }, [here, url]);
  // Con un fichero que abrir y VS Code parado, se arranca donde se eligió la última vez.
  useEffect(() => { if (open && s && s.state === 'stopped') { if (where === 'tab') pending.current = openTab(p.id); start(); } }, [open, s?.state === 'stopped']);
  useEffect(() => { if (open && running && where === 'tab' && !pending.current) openTab(p.id, url)?.location.replace(new URL(url, location.href).href); }, [open, line, running]);
  useEffect(() => {
    if (!pending.current) return;
    if (running) { if (!pending.current.closed) pending.current.location.replace(new URL(url, location.href).href); pending.current = null; }
    else if (s?.state === 'error' || s?.state === 'stopped') { pending.current.close(); pending.current = null; }
  }, [s?.state]);
  // Mientras arranca o descarga, se consulta cada segundo para enseñar el progreso.
  useEffect(() => { if (!BUSY[s?.state]) return undefined; const t = setInterval(() => void st.reload(), 1000); return () => clearInterval(t); }, [s?.state]);
  const start = () => { void p.api.post('/code/start').catch(() => null).then(() => st.reload()); setTimeout(() => void st.reload(), 300); };
  // Sin el fichero de la dirección (?open=…): si se quedara, VS Code se volvería a arrancar para abrirlo.
  const stop = async () => { if (open) await navigate(href('code'), { replace: true }); dropFrame(key); tabs[p.id]?.close(); await attempt(() => p.api.post('/code/stop')); await st.reload(); };
  const inTab = () => { choose('tab'); if (running) openTab(p.id, url); else { pending.current = openTab(p.id); start(); } };
  const inside = () => { choose('here'); tabs[p.id]?.close(); if (!running) start(); };
  const ToDesktop = html`<${Btn} size="sm" kind="ghost" icon="code" onClick=${() => desktop(p.id)}>Abrir el de escritorio<//>`;

  if (here) return html`<div class="page full framed"><div class="frame-bar"><b>VS Code</b><span class="muted small grow">${folder ? html`<code>${folder}</code>` : 'El de tu ordenador, con tus extensiones, en el navegador'}</span>${folder && html`<${Btn} size="sm" kind="ghost" icon="home" href=${href('code')}>Todo el proyecto<//>`}<${Btn} size="sm" kind="ghost" icon="external" onClick=${inTab}>En una pestaña nueva<//>${ToDesktop}<${Btn} size="sm" kind="ghost" icon="stop" onClick=${stop}>Cerrar<//></div><div class="frame-slot" ref=${slot} /></div>`;
  return html`<div class="page"><${PageHead} title="Editor" icon="code" desc="Edita el código sin salir del dashboard, en una pestaña aparte o en tu VS Code." />
    <${Loaded} from=${st} rows=${2} height=${120}>${() => html`
      ${BUSY[s.state] ? html`<div class="card"><${Spinner} label=${BUSY[s.state]} />${s.log.length > 0 && html`<${Log} lines=${s.log.map((line) => ({ line }))} />`}</div>`
        : running ? html`<${Empty} vortex title="VS Code está abierto en otra pestaña" actions=${html`<${Btn} kind="primary" icon="external" onClick=${() => openTab(p.id, url)}>Ir a la pestaña<//><${Btn} icon="code" onClick=${inside}>Abrirlo aquí<//><${Btn} kind="ghost" icon="stop" onClick=${stop}>Cerrar VS Code<//>`}>Sigue arrancado hasta que lo cierres. Si cerraste la pestaña, vuelve a abrirla desde aquí.<//>`
        : html`<${Empty} vortex title="VS Code en el navegador" actions=${html`<${Btn} kind=${where === 'here' ? 'primary' : undefined} icon="play" onClick=${inside}>Abrir aquí<//><${Btn} kind=${where === 'tab' ? 'primary' : undefined} icon="external" onClick=${inTab}>En una pestaña nueva<//><${Btn} kind="ghost" icon="code" onClick=${() => desktop(p.id)}>VS Code de escritorio<//>`}>El servidor oficial de VS Code (code serve-web)${s.cli ? '' : ', que se descarga la primera vez en la carpeta de Necodemicon de este ordenador'}: dentro del dashboard o en una pestaña aparte, y se recuerda lo que elijas. Solo se puede abrir desde este ordenador.<//>`}
      ${s.state === 'error' && html`<${Note} kind="error" title="VS Code no ha arrancado."><${Log} lines=${s.log.map((line) => ({ line }))} /><//>`}`}<//>
  </div>`;
}
