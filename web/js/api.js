// Cliente de la API del dashboard.
export class ApiError extends Error {
  constructor(message, { status, code, data } = {}) { super(message); this.status = status; this.code = code; this.data = data; }
}

async function send(method, url, body, extra) {
  let res;
  try {
    res = await fetch(url, { method, headers: { 'content-type': 'application/json', 'x-neco': '1', ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new ApiError('Necodemicon no responde. ¿Se ha cerrado la terminal en la que estaba abierto?', { code: 'offline' }); }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error || `Error ${res.status}`, { status: res.status, code: data.code, data });
  }
  return res;
}

/** Una llamada con cabeceras propias (el testigo de las contraseñas). */
export const request = async (method, url, body, headers) => (await send(method, url, body, headers)).json();
const json = (method) => async (url, body) => (await send(method, url, body)).json();
export const get = json('GET'), post = json('POST'), put = json('PUT'), del = json('DELETE');

/**
 * Llama a una ruta que va contando lo que hace (NDJSON). `onLine({ stream, line })` recibe cada línea y se
 * devuelve el resultado final. Si terminó mal, `ok` es false y `error` explica por qué. En el servidor es una tarea que
 * sigue aunque se cierre la página: `onLine.meta` ({ title, icon }) le pone nombre y `onLine.task(id)` recibe cuál es.
 */
export async function stream(method, url, body, onLine = () => {}) {
  const project = /^\/p\/([^/]+)\//.exec(url)?.[1] || (/^\/p\/([^/]+)/.exec(location.pathname)?.[1] ?? null);
  const res = await send(method, url, method === 'GET' ? undefined : body ?? {}, onLine.meta ? { 'x-neco-task': encodeURIComponent(JSON.stringify({ ...onLine.meta, project })) } : undefined);
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let rest = '', last = { ok: false, error: 'La operación se cortó antes de terminar' };
  const take = (text) => {
    if (!text.trim()) return;
    const m = JSON.parse(text);
    if (m.task) onLine.task?.(m.task);
    else if (m.done) last = m;
    else onLine({ stream: m.stream || m.level || 'stdout', line: m.line ?? m.msg ?? '' });
  };
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? '' : decoder.decode(value, { stream: true });
    const lines = rest.split('\n');
    rest = lines.pop();
    lines.forEach(take);
    if (done) break;
  }
  take(rest);
  return last;
}

/** Acceso a la API de un proyecto y, con `.w`, a la de su workspace (en la API se llama root). */
export function projectApi(id) {
  const base = `/p/${id}/api`;
  const make = (prefix) => ({
    get: (p) => get(prefix + p), post: (p, b) => post(prefix + p, b ?? {}), put: (p, b) => put(prefix + p, b ?? {}), del: (p) => del(prefix + p),
    stream: (p, b, onLine) => stream('POST', prefix + p, b, onLine), url: (p) => prefix + p,
  });
  return { ...make(base), w: make(`${base}/workspaces/root`) };
}
export const enc = encodeURIComponent;
