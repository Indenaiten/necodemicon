import { parentPort, workerData } from 'node:worker_threads';
import { NecoError } from '../util.js';

const { mod, fn, args } = workerData;
try {
  const value = await (await import(new URL(`../${mod}.js`, import.meta.url).href))[fn](...args);
  parentPort.postMessage({ ok: true, value: value === undefined ? null : JSON.parse(JSON.stringify(value)) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: e.message, known: e instanceof NecoError || e?.name === 'YAMLParseError', code: typeof e.code === 'string' ? e.code : undefined });
}
