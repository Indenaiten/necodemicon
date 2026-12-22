// Aplicaciones incrustadas (planner, VS Code, OpenCode, web de la documentación). El iframe sigue vivo al cambiar de
// vista, para no perder lo que se estaba haciendo.
import { html, store, useEffect, useLayoutEffect, useRef, useState } from './lib.js';
import { currentRoute, navigate } from './router.js';
import { project, href } from './state.js';
import { showTerminal, term } from './terminal.js';
import { get } from './api.js';

const frames = store({ list: {}, active: null, slot: null });
const theme = () => document.documentElement.dataset.theme;

/** Carga (o cambia) una aplicación incrustada. `key` es única por proyecto y workspace. */
export const setFrame = (key, frame) => frames.set((s) => ({ list: { ...s.list, [key]: { ...s.list[key], ...frame } } }));
export const dropFrame = (key) => frames.set((s) => { const list = { ...s.list }; delete list[key]; return { list }; });
export const frameOf = (key) => frames.get().list[key];
/** Muestra la aplicación `key` mientras la vista esté en pantalla, en el hueco del elemento que lleve la ref que devuelve. */
export function useFrame(key, on = true) {
  const ref = useRef();
  useLayoutEffect(() => { if (!on || !ref.current) return undefined; frames.set({ active: key, slot: ref.current }); return () => frames.set((s) => (s.active === key ? { active: null, slot: null } : {})); }, [key, on]);
  return ref;
}
/** Manda un mensaje al planner incrustado. */
export function postToFrame(key, message) {
  const el = document.querySelector(`iframe[data-frame="${CSS.escape(key)}"]`), f = frameOf(key);
  if (el && f) el.contentWindow.postMessage({ source: 'necodemicon', ...message }, new URL(f.url, location.href).origin);
}
export const plannerKey = (id) => `planner:${id}`;

function Frame({ id, f, active }) {
  const ref = useRef();
  return html`<iframe ref=${ref} data-frame=${id} hidden=${!active} src=${f.url} title=${f.title} allow="clipboard-read; clipboard-write; fullscreen" />`;
}
export function Frames() {
  const s = frames.use(), layer = useRef(), [box, setBox] = useState(null);
  // La capa sigue al hueco de la vista: el iframe no se mueve de sitio en el documento y por eso no se recarga.
  useLayoutEffect(() => {
    if (!s.slot) { setBox(null); return undefined; }
    const place = () => { const r = s.slot.getBoundingClientRect(), o = layer.current.parentElement.getBoundingClientRect(); setBox({ left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height }); };
    const ro = new ResizeObserver(place);
    ro.observe(s.slot); ro.observe(layer.current.parentElement);
    place();
    return () => ro.disconnect();
  }, [s.slot]);
  useEffect(() => {
    const onTheme = () => { for (const [key, f] of Object.entries(frames.get().list)) if (f.planner) postToFrame(key, { theme: theme() }); };
    const onMessage = (e) => {
      if (e.data?.source !== 'necodemicon-planner') return;
      const hit = Object.entries(frames.get().list).find(([k, f]) => f.planner && e.origin === location.origin && document.querySelector(`iframe[data-frame="${CSS.escape(k)}"]`)?.contentWindow === e.source);
      if (!hit) return;
      if (e.data.type === 'route') { setFrame(hit[0], { path: e.data.path }); if (currentRoute().view === 'planner') void navigate(href('planner', e.data.path.replace(/^\//, '')), { replace: true }); }
      if (e.data.type === 'theme') window.necoTheme.set(e.data.theme);
      if (e.data.type === 'terminal') void get(`${term.get().base}/terminals`).then((list) => { const t = list.find((x) => x.id === e.data.id); if (t) showTerminal(t); });
    };
    addEventListener('neco-theme', onTheme);
    addEventListener('message', onMessage);
    return () => { removeEventListener('neco-theme', onTheme); removeEventListener('message', onMessage); };
  }, []);
  const px = box && Object.entries(box).map(([k, v]) => `${k}:${v}px`).join(';');
  return html`<div class="frames" ref=${layer} hidden=${!box || !s.active || !s.list[s.active]} style=${px}>${Object.entries(s.list).map(([key, f]) => html`<${Frame} key=${key} id=${key} f=${f} active=${key === s.active} />`)}</div>`;
}
/** Al cambiar de proyecto se descargan las aplicaciones del anterior. */
export function dropOtherFrames(id) {
  frames.set((s) => ({ list: Object.fromEntries(Object.entries(s.list).filter(([, f]) => f.project === id)) }));
}
