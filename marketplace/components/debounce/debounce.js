/**
 * Devuelve una versión de `fn` que solo se ejecuta cuando han pasado `wait` ms sin llamarla.
 * Se ejecuta con los últimos argumentos recibidos.
 */
export function debounce(fn, wait = 200) {
  let timer = null;
  let last = null;
  const run = () => {
    timer = null;
    const args = last;
    last = null;
    return fn(...args);
  };
  const debounced = (...args) => {
    last = args;
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, wait);
  };
  debounced.cancel = () => { if (timer) clearTimeout(timer); timer = null; last = null; };
  debounced.flush = () => { if (!timer) return undefined; clearTimeout(timer); return run(); };
  debounced.pending = () => timer !== null;
  return debounced;
}
