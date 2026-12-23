// Editor de diagramas: draw.io incrustado con su protocolo JSON (https://www.drawio.com/doc/faq/embed-mode).
// draw.io pinta y edita en el navegador; aquí solo se le pasa el diagrama al abrir y se guarda lo que devuelve, como
// SVG con el diagrama dentro (.drawio.svg). Ctrl+S o «Guardar» en draw.io guardan; «Salir» cierra.
//
// Se abre integrado (un diálogo a pantalla completa sobre el dashboard) o en su propia pestaña (/p/<id>/diagram/<ruta>).
// Lo que está a medias se apunta en el navegador con cada cambio: así pasa de un sitio a otro, o se recupera si se cierra.
import { html, useEffect, useRef, useState } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Dialog, confirm, toast } from './ui.js';
import { projectHref } from './router.js';

export const DRAWIO_ONLINE = 'https://embed.diagrams.net';
export const nameOf = (path) => path.split('/').pop().replace(/\.drawio(\.svg)?$/i, '');
export const diagramHref = (p, path) => projectHref(p.id, 'diagram', path);

/* ---------- lo que está a medias ---------- */
const key = (p, path) => `neco-diagram:${p.id}:${path.replace(/\.svg$/i, '')}`;
const draft = {
  get: (p, path) => { try { return JSON.parse(localStorage.getItem(key(p, path)) || 'null'); } catch { return null; } },
  // Un diagrama con imágenes grandes puede no caber: entonces se avisa al cambiar de sitio.
  set: (p, path, d) => { try { localStorage.setItem(key(p, path), JSON.stringify(d)); return true; } catch { return false; } },
  drop: (p, path) => { try { localStorage.removeItem(key(p, path)); } catch { /* sin almacenamiento */ } },
};

/**
 * draw.io a todo lo que da su hueco. `ctl` (un ref) queda con { path, modified, leave(moving) }: `leave` dice si se puede
 * salir, preguntando si hay algo sin guardar; con `moving` lo que está a medias se queda para el otro sitio.
 */
export function Drawio({ p, path, server = DRAWIO_ONLINE, ctl, onSaved, onState, onExit, fail }) {
  const frame = useRef(), self = useRef({ path, modified: false, ready: false, xml: null });
  const [status, setStatus] = useState('Abriendo draw.io…'), [failed, setFailed] = useState(false);
  const dark = document.documentElement.dataset.theme !== 'light', url = server.replace(/\/+$/, ''), origin = new URL(server).origin;
  const src = `${url}/?embed=1&proto=json&spin=1&libraries=1&noSaveBtn=0&saveAndExit=0&noExitBtn=${onExit ? 0 : 1}&lang=${(document.documentElement.lang || 'es').slice(0, 2)}&ui=${dark ? 'dark' : 'kennedy'}&dark=${dark ? 1 : 0}`;
  const send = (msg) => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), origin);
  const mark = (modified) => { self.current.modified = modified; onState?.({ path: self.current.path, modified }); };
  const load = async () => {
    try {
      const d = await p.api.get(`/diagrams/read?path=${encodeURIComponent(self.current.path)}`), left = draft.get(p, self.current.path), use = left?.xml && left.xml !== d.content ? left : null;
      if (left && !use) draft.drop(p, self.current.path);
      send({ action: 'load', xml: use ? use.xml : d.content, title: nameOf(d.name), autosave: 1, saveAndExit: 0, modified: 'unsavedChanges' });
      setStatus('');
      if (!use) { mark(false); return; }
      self.current.xml = use.xml; mark(true);
      if (use.moving) draft.set(p, self.current.path, { ...use, moving: false });
      else toast('Recuperado lo que no se llegó a guardar', 'info', { label: 'Descartarlo', run: () => { draft.drop(p, self.current.path); self.current.xml = null; void load(); } });
    } catch (err) { setStatus(err.message); }
  };
  const leave = async (moving) => {
    const s = self.current;
    if (!s.modified || failed) return true;
    if (moving) {
      if (draft.set(p, s.path, { xml: s.xml, at: Date.now(), moving: true })) { send({ action: 'status', message: '', modified: false }); return true; }
      toast('Es demasiado grande para llevarlo a medias: guárdalo antes (Ctrl+S)', 'error');
      return false;
    }
    if (!(await confirm({ title: '¿Salir sin guardar?', text: 'Hay cambios en el diagrama que no se han guardado. Para guardarlos, Ctrl+S o «Guardar» en draw.io.', yes: 'Salir sin guardar', danger: true }))) return false;
    draft.drop(p, s.path);
    return true;
  };
  if (ctl) ctl.current = { ...self.current, leave };

  useEffect(() => {
    // Si draw.io no contesta (sin internet, servidor local apagado…), se dice en vez de dejar la pantalla en blanco.
    const timer = setTimeout(() => { if (!self.current.ready) { setFailed(true); setStatus('draw.io no responde'); } }, 20000);
    const onMessage = async (e) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return;
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.event === 'init') { self.current.ready = true; setFailed(false); await load(); }
      else if (msg.event === 'autosave') { self.current.xml = msg.xml; draft.set(p, self.current.path, { xml: msg.xml, at: Date.now() }); mark(true); }
      // Se pide el SVG con el diagrama dentro (con «xml» o un spinner propio, draw.io no contesta).
      else if (msg.event === 'save') { if (msg.xml) self.current.xml = msg.xml; send({ action: 'export', format: 'xmlsvg' }); }
      else if (msg.event === 'export') {
        try {
          const saved = await p.api.put('/diagrams', { path: self.current.path, svg: msg.data });
          draft.drop(p, self.current.path);
          self.current.path = saved.path; mark(false);
          send({ action: 'status', message: 'Guardado en el proyecto', modified: false });
          onSaved?.(saved);
        } catch (err) { toast(err.message, 'error'); }
      } else if (msg.event === 'exit') { if (await ctl.current.leave()) onExit?.(); }
    };
    addEventListener('message', onMessage);
    return () => { clearTimeout(timer); removeEventListener('message', onMessage); };
  }, []);

  return html`<div class="drawio-pane">
    ${status && html`<div class=${`drawio-status${failed ? ' failed' : ''}`} role="status">
      ${failed ? html`<${Icon} name="alert" size=${18} />` : html`<span class="spin" />`}<span>${status}</span>
      ${failed && html`<small>Mira si hay internet o si el servidor de draw.io (${origin}) está en marcha.</small>${fail}`}
    </div>`}
    <iframe ref=${frame} src=${src} title="draw.io" allow="clipboard-read; clipboard-write" />
  </div>`;
}

/** Integrado: a pantalla completa sobre el dashboard, con el paso a su propia pestaña. */
export function DrawioEditor({ close, p, item, server, onSaved }) {
  const ctl = useRef(), [state, setState] = useState({ path: item.path, modified: false });
  const out = async () => { if (await ctl.current.leave()) close(true); };
  // La pestaña se abre dentro del clic: si se esperase, el navegador la bloquearía.
  const toTab = () => { const url = diagramHref(p, state.path), w = state.modified ? window.open('about:blank', '_blank') : null; void ctl.current.leave(true).then((ok) => { if (!ok) { w?.close(); return; } if (w) { w.opener = null; w.location.replace(url); } else window.open(url, '_blank', 'noopener'); close(true); }); };
  return html`<${Dialog} bare width=${4000} class="drawio" title=${`Diagrama ${item.name}`} onClose=${out}>
    <div class="drawio-bar"><${Icon} name="diagram" size=${17} /><b>${nameOf(state.path)}</b><small class="muted">${state.modified ? 'Con cambios sin guardar' : state.path}</small><span class="grow" />
      <${Btn} size="sm" icon="external" title="Lo que tengas a medias se pasa a la pestaña" onClick=${toTab}>Abrir en una pestaña<//><button type="button" class="icon-btn" title="Cerrar" aria-label="Cerrar" onClick=${out}><${Icon} name="x" /></button></div>
    <${Drawio} p=${p} path=${item.path} server=${server} ctl=${ctl} onSaved=${onSaved} onState=${setState} onExit=${() => close(true)} fail=${html`<${Btn} size="sm" onClick=${() => close(false)}>Cerrar<//>`} />
  <//>`;
}
