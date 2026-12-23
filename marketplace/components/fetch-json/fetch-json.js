export class HttpError extends Error {
  constructor(status, body, url) {
    super((body && typeof body === 'object' && (body.error || body.message)) || `HTTP ${status} en ${url}`);
    this.name = 'HttpError';
    this.status = status;
    this.body = body;
  }
}

/**
 * Llama a una API JSON. `body` se serializa si es un objeto.
 * Lanza HttpError si la respuesta no es 2xx y TimeoutError si tarda más de `timeout` ms.
 */
export async function fetchJson(url, { body, headers, timeout = 15000, ...init } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(Object.assign(new Error(`Sin respuesta de ${url} en ${timeout} ms`), { name: 'TimeoutError' })), timeout);
  try {
    const json = body !== undefined && !(body instanceof FormData) && typeof body !== 'string';
    const res = await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: { accept: 'application/json', ...(json ? { 'content-type': 'application/json' } : {}), ...headers },
      body: json ? JSON.stringify(body) : body,
    });
    const text = await res.text();
    let data = text;
    try { data = text ? JSON.parse(text) : null; } catch { /* no es JSON */ }
    if (!res.ok) throw new HttpError(res.status, data, url);
    return data;
  } catch (e) {
    if (ctrl.signal.aborted && ctrl.signal.reason) throw ctrl.signal.reason;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
