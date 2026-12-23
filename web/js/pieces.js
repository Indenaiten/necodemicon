// Piezas de interfaz que comparten el Catálogo, el Marketplace y Servicios: la vista previa aislada de un componente y el
// logo de un producto.
import { html, useEffect, useRef } from './lib.js';
import { brandOf } from './brands.js';

/** Una variante de un componente en un iframe sin permisos. Escucha «listo» y le manda el tema y los atributos que se prueban. */
export function Frame({ src, dark = false, attrs, live = true, ...rest }) {
  const ref = useRef();
  const send = () => { const w = ref.current?.contentWindow; if (!w || !live) return; w.postMessage({ neco: 'theme', dark }, '*'); if (attrs && Object.keys(attrs).length) w.postMessage({ neco: 'attrs', attrs }, '*'); };
  const last = useRef(send); last.current = send;
  useEffect(() => { const on = (e) => { if (e.source === ref.current?.contentWindow && e.data?.neco === 'ready') last.current(); }; addEventListener('message', on); return () => removeEventListener('message', on); }, []);
  useEffect(send, [dark, attrs]);
  return html`<iframe ref=${ref} sandbox="allow-scripts" src=${src} ...${rest} />`;
}

/** El color de fondo de las iniciales, siempre el mismo para cada nombre. */
const hue = (s) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
const initials = (s) => { const w = s.replace(/[^\p{L}\p{N} -]/gu, '').split(/[ -]+/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase(); };
/** El logo de un producto o, si no lo hay, sus iniciales. */
export function Logo({ id, name = id, size = 36 }) {
  const b = brandOf(id);
  if (!b) return html`<span class="product mono" style=${`--h:${hue(id)};width:${size}px;height:${size}px;font-size:${size * 0.36}px`} aria-hidden="true">${initials(name)}</span>`;
  return html`<span class=${`product ${b.tone}`} style=${`--c:${b.color};width:${size}px;height:${size}px`} aria-hidden="true"><svg viewBox="0 0 24 24" width=${size * 0.56} height=${size * 0.56}><path d=${b.path} /></svg></span>`;
}
const PREFIX = /^([^:.,()—]{2,26})(?::| —)\s+/;
/** Cómo se llama de cara a la gente: el de la marca, o lo que haya antes de «:» o «—» en la descripción. */
export const titleOf = (it) => brandOf(it.name)?.title || PREFIX.exec(it.description || '')?.[1] || (it.source === 'builtin' ? it.name.replace(/^./, (c) => c.toUpperCase()) : it.name);
/** La descripción sin ese nombre delante, que ya está en el título. */
export const textOf = (it) => { const m = PREFIX.exec(it.description || ''); return m && [titleOf(it), it.name].some((t) => t.toLowerCase() === m[1].toLowerCase()) ? it.description.slice(m[0].length).replace(/^./, (c) => c.toUpperCase()) : it.description; };
