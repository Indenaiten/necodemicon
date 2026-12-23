// Preact + htm en un solo módulo: componentes sin paso de compilación. Lo sirve el dashboard desde node_modules.
export { html, h, render, createContext, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useContext, useReducer, useErrorBoundary } from '/vendor/htm/preact/standalone.module.js';
import { useEffect, useReducer, useRef, useState } from '/vendor/htm/preact/standalone.module.js';

/** ¿Se está viendo en el propio ordenador? Desde otro (móvil, subdominio) no se llega a las direcciones de localhost. */
export const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

/** Estado compartido fuera de los componentes: `get`, `set(cambios | fn)` y `use()` dentro de uno. */
export function store(initial) {
  let state = initial;
  const subs = new Set();
  const api = {
    get: () => state,
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      state = state && typeof state === 'object' && !Array.isArray(state) ? { ...state, ...next } : next;
      for (const f of [...subs]) f();
    },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    use() {
      const [, force] = useReducer((n) => n + 1, 0), seen = state;
      // Lo que cambie entre pintar y suscribirse también cuenta.
      useEffect(() => { const off = api.subscribe(force); if (state !== seen) force(); return off; }, []);
      return state;
    },
  };
  return api;
}

/** ¿Sigue el componente en pantalla? Para no tocar el estado cuando responde una petición tardía. */
export function useAlive() {
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  return alive;
}

/** Una media query dentro de un componente: vuelve a pintar cuando cambia. */
export function useMedia(mq) { const [on, set] = useState(mq.matches); useEffect(() => { const f = () => set(mq.matches); f(); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, []); return on; }

export const cx = (...names) => names.filter(Boolean).join(' ');
/** «3 apps». Sin el plural se le añade una s, con las reglas del inglés para lo que ya viene traducido (copy → copies). */
export const plural = (n, one, many = one.replace(/([^aeiou])y$/, '$1ie').replace(/(x|ch|sh)$/, '$1e') + 's') => `${n} ${n === 1 ? one : many}`;
export const store$ = {
  get(key, fallback = null) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* navegación privada */ } },
};

const DAY = 864e5;
/** «hace 5 min», «ayer», «12 mar». */
export function ago(iso) {
  if (!iso) return '';
  const d = new Date(iso), ms = Date.now() - d.getTime();
  if (Number.isNaN(ms)) return '';
  if (ms < 60e3) return 'ahora mismo';
  if (ms < 3600e3) return `hace ${Math.round(ms / 60e3)} min`;
  if (ms < DAY) return `hace ${Math.round(ms / 3600e3)} h`;
  if (ms < 2 * DAY) return 'ayer';
  if (ms < 7 * DAY) return `hace ${Math.round(ms / DAY)} días`;
  return d.toLocaleDateString('es', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' }) : '');
/** Compara textos sin mayúsculas ni tildes. */
export const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const matches = (q, ...texts) => { const words = fold(q).split(/\s+/).filter(Boolean); const all = fold(texts.join(' ')); return words.every((w) => all.includes(w)); };
/** Quita los colores ANSI de la salida de un programa. */
// eslint-disable-next-line no-control-regex
export const plain = (s) => String(s).replace(/\u001b\[[0-9;?]*[A-Za-z]|\u001b\][^\u0007]*\u0007/g, '');
export const copy = async (text) => {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  // Por http desde otro dispositivo el navegador no deja usar el portapapeles: a la manera antigua.
  const t = Object.assign(document.createElement('textarea'), { value: text, style: 'position:fixed;opacity:0' });
  document.body.append(t); t.select();
  const ok = document.execCommand('copy');
  t.remove();
  if (!ok) throw new Error('El navegador no ha dejado copiar');
  return undefined;
};
export const baseName = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';

/** «820 B», «14 kB», «3,2 MB». */
/** Un número con decimales fijos: «1,5». */
export const tenth = (n, digits = 1) => n.toLocaleString('es', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const bytes = (b) => (b >= 1073741824 ? `${tenth(b / 1073741824)} GB` : b >= 1048576 ? `${tenth(b / 1048576)} MB` : b >= 1024 ? `${Math.round(b / 1024)} kB` : `${b} B`);

/** Lee una imagen elegida o soltada y la devuelve como data URL. */
export const readImage = (file) => new Promise((resolve, reject) => {
  if (!file) { resolve(null); return; }
  if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) { reject(new Error('Elige una imagen PNG, JPG, WebP, GIF o SVG')); return; }
  if (file.size > 2 * 1024 * 1024) { reject(new Error('La imagen pesa más de 2 MB: usa una más pequeña')); return; }
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('No se ha podido leer la imagen'));
  r.readAsDataURL(file);
});
