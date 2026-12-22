// El aspecto de cada asistente y de cada agente en la Oficina. Lo elegido va en avatars.yaml del manifiesto, así que todo
// el equipo ve los mismos; el resto sale de su nombre, siempre igual. Los dibuja web/js/avatar.js.
import { NecoError, readYaml, writeYaml } from './util.js';
import { configDir } from './manifest.js';

/** Cuántas variantes hay de cada cosa. Las mismas que en web/js/avatar.js. */
export const PARTS = { kind: 6, skin: 7, hair: 10, hairColor: 9, top: 6, color: 12, extra: 7, face: 4 };
const file = (root) => configDir(root, 'avatars.yaml');
const clean = (look) => Object.fromEntries(Object.entries(PARTS).map(([k, n]) => [k, Math.min(n - 1, Math.max(0, Math.trunc(Number(look?.[k])) || 0))]));

export function avatars(root) {
  const d = readYaml(file(root), {}) || {};
  return Object.fromEntries(Object.entries(d).filter(([, v]) => v && typeof v === 'object').map(([k, v]) => [k, clean(v)]));
}
/** Guarda el de uno (`claude` o `agent:revisor`); sin `look`, vuelve al que le toca por su nombre. */
export function saveAvatar(root, id, look) {
  if (!/^(agent:)?[\w.-]{1,60}$/.test(String(id || '')) || id === '__proto__') throw new NecoError('Avatar inválido');
  const all = avatars(root);
  if (look) all[id] = clean(look); else delete all[id];
  writeYaml(file(root), all);
  return all;
}
