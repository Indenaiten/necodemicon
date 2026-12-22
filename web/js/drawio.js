// Editor de diagramas: draw.io incrustado con su protocolo JSON (https://www.drawio.com/doc/faq/embed-mode).
// draw.io pinta y edita en el navegador; aquí solo se le pasa el diagrama al abrir y se guarda lo que devuelve, como
// SVG con el diagrama dentro (.drawio.svg). Ctrl+S o «Guardar» en draw.io guardan; «Salir» cierra.
import { html, useEffect, useRef, useState } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Dialog, confirm, toast } from './ui.js';

export const DRAWIO_ONLINE = 'https://embed.diagrams.net';

export function DrawioEditor({ close, p, item, server = DRAWIO_ONLINE, onSaved }) {
  const frame = useRef(), state = useRef({ path: item.path, modified: false, ready: false });
  const [status, setStatus] = useState('Abriendo draw.io…'), [failed, setFailed] = useState(false);
  const dark = document.documentElement.dataset.theme === 'dark';
  const origin = new URL(server).origin;
  const src = `${server.replace(/\/+$/, '')}/?embed=1&proto=json&spin=1&libraries=1&noSaveBtn=0&saveAndExit=0&noExitBtn=0&lang=es&ui=${dark ? 'dark' : 'kennedy'}&dark=${dark ? 1 : 0}`;

  useEffect(() => {
    const send = (msg) => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), origin);
    // Si draw.io no contesta (sin internet, servidor local apagado…), se dice en vez de dejar la pantalla en blanco.
    const timer = setTimeout(() => { if (!state.current.ready) { setFailed(true); setStatus('draw.io no responde'); } }, 20000);
    const onMessage = async (e) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return;
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.event === 'init') {
        state.current.ready = true; setFailed(false);
        try {
          const d = await p.api.get(`/diagrams/read?path=${encodeURIComponent(state.current.path)}`);
          send({ action: 'load', xml: d.content, title: d.name.replace(/\.drawio(\.svg)?$/i, ''), autosave: 0, saveAndExit: 0, modified: 'unsavedChanges' });
          setStatus('');
        } catch (err) { setStatus(err.message); }
      } else if (msg.event === 'save') {
        // Se pide el SVG con el diagrama dentro (con «xml» o un spinner propio, draw.io no contesta).
        send({ action: 'export', format: 'xmlsvg' });
      } else if (msg.event === 'export') {
        try {
          const saved = await p.api.put('/diagrams', { path: state.current.path, svg: msg.data });
          state.current.path = saved.path; state.current.modified = false;
          send({ action: 'status', message: 'Guardado en el proyecto', modified: false });
          onSaved?.(saved);
        } catch (err) { toast(err.message, 'error'); }
      } else if (msg.event === 'autosave') state.current.modified = true;
      else if (msg.event === 'exit') {
        if (msg.modified && !await confirm({ title: '¿Salir sin guardar?', text: 'Hay cambios en el diagrama que no se han guardado.', yes: 'Salir sin guardar', danger: true })) return;
        close(true);
      }
    };
    addEventListener('message', onMessage);
    return () => { clearTimeout(timer); removeEventListener('message', onMessage); };
  }, []);

  return html`<${Dialog} bare width=${4000} class="drawio" title=${`Diagrama ${item.name}`} onClose=${async () => { if (failed || await confirm({ title: '¿Cerrar el diagrama?', text: 'Lo que no hayas guardado se pierde. Para guardar, usa Ctrl+S o «Guardar» en draw.io.', yes: 'Cerrar' })) close(true); }}>
    ${status && html`<div class=${`drawio-status${failed ? ' failed' : ''}`} role="status">
      ${failed ? html`<${Icon} name="alert" size=${18} />` : html`<span class="spin" />`}<span>${status}</span>
      ${failed && html`<small>Mira si hay internet o si el servidor de draw.io (${origin}) está en marcha.</small><${Btn} size="sm" onClick=${() => close(false)}>Cerrar<//>`}
    </div>`}
    <iframe ref=${frame} src=${src} title="draw.io" allow="clipboard-read; clipboard-write" />
  <//>`;
}
