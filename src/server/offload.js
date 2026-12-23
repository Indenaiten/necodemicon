// Ejecuta en otro hilo una función de src/ que bloquea (git con red, gh, docker…): el dashboard atiende varios
// proyectos y sus terminales, y no puede quedarse parado mientras una de ellas espera.
import { Worker } from 'node:worker_threads';
import { NecoError } from '../util.js';
import { spokenLang } from '../i18n.js';

/** offload('gitops', 'act', dir, 'pull') → lo que devuelva la función (tiene que poder ser JSON). */
export function offload(mod, fn, ...args) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./offload-worker.js', import.meta.url), { workerData: { mod, fn, args, lang: spokenLang() } });
    w.once('message', (m) => {
      if (m.ok) resolve(m.value);
      else reject(Object.assign(m.known ? new NecoError(m.error) : new Error(m.error), m.code ? { code: m.code } : {}));
    });
    w.once('error', reject);
    w.once('exit', () => reject(new Error(`${mod}.${fn} terminó sin respuesta`)));
  });
}
