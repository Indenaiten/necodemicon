import { parentPort, workerData } from 'node:worker_threads';
import { speak } from '../i18n.js';

const { mod, fn, args, lang } = workerData;
// En el idioma del programa: lo que se importe a partir de aquí ya sale traducido.
speak(lang);
const { NecoError } = await import('../util.js');
try {
  const value = await (await import(new URL(`../${mod}.js`, import.meta.url).href))[fn](...args);
  parentPort.postMessage({ ok: true, value: value === undefined ? null : JSON.parse(JSON.stringify(value)) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: e.message, known: e instanceof NecoError || e?.name === 'YAMLParseError', code: typeof e.code === 'string' ? e.code : undefined });
}
