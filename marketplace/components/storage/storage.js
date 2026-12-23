// Almacenamiento web con JSON, caducidad y suscripción. Funciona sin navegador (memoria) para tests y SSR.
function memoryBackend() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}

export function createStore(namespace = 'app', { backend, now = () => Date.now() } = {}) {
  const store = backend || (typeof localStorage !== 'undefined' ? localStorage : memoryBackend());
  const prefix = `${namespace}:`;
  const listeners = new Map();
  const emit = (key, value) => (listeners.get(key) || []).forEach((fn) => fn(value));

  const api = {
    get(key, fallback = null) {
      const raw = store.getItem(prefix + key);
      if (raw === null) return fallback;
      try {
        const { v, e } = JSON.parse(raw);
        if (e && e <= now()) { store.removeItem(prefix + key); return fallback; }
        return v;
      } catch { return fallback; }
    },
    set(key, value, { ttl } = {}) {
      store.setItem(prefix + key, JSON.stringify({ v: value, ...(ttl ? { e: now() + ttl } : {}) }));
      emit(key, value);
      return value;
    },
    remove(key) { store.removeItem(prefix + key); emit(key, null); },
    keys() {
      const out = [];
      for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k?.startsWith(prefix)) out.push(k.slice(prefix.length)); }
      return out;
    },
    clear() { for (const k of api.keys()) api.remove(k); },
    subscribe(key, fn) {
      listeners.set(key, [...(listeners.get(key) || []), fn]);
      return () => listeners.set(key, (listeners.get(key) || []).filter((f) => f !== fn));
    },
  };
  // Cambios hechos en otras pestañas.
  if (typeof window !== 'undefined' && !backend) {
    window.addEventListener('storage', (e) => { if (e.key?.startsWith(prefix)) emit(e.key.slice(prefix.length), api.get(e.key.slice(prefix.length))); });
  }
  return api;
}
