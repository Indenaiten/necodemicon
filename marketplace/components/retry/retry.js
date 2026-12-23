// Reintentos con espera exponencial y jitter.
const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason ?? new Error('Abortado'));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason ?? new Error('Abortado')); }, { once: true });
});

/** Espera antes del intento n (empezando en 1): min·factor^(n-1), con tope y jitter. */
export function backoff(attempt, { minDelay = 100, maxDelay = 10_000, factor = 2, jitter = true, random = Math.random } = {}) {
  const base = Math.min(maxDelay, minDelay * factor ** (attempt - 1));
  return jitter ? Math.round(base / 2 + random() * (base / 2)) : base;
}

/**
 * Ejecuta fn(intento) y la reintenta si lanza. Opciones: retries (reintentos, 3), minDelay, maxDelay, factor,
 * jitter, shouldRetry(error, intento) y onRetry(error, intento, espera), signal (AbortSignal).
 */
export async function retry(fn, { retries = 3, shouldRetry = () => true, onRetry = () => {}, signal, ...opts } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (signal?.aborted || attempt > retries || !(await shouldRetry(err, attempt))) throw err;
      const wait = backoff(attempt, opts);
      onRetry(err, attempt, wait);
      await sleep(wait, signal);
    }
  }
}
