// Avatares en píxeles de la Oficina: personas, cultistas, robots, gatos, esqueletos y pulpos. El mismo dibujo sirve para el
// retrato y para el puesto de trabajo. Un aspecto son ocho números (PARTS, los mismos que en src/avatars.js); si nadie ha
// elegido uno, sale del nombre y siempre es el mismo.
import { html, cx } from './lib.js';

export const PARTS = {
  kind: ['Persona', 'Cultista', 'Robot', 'Gato', 'Esqueleto', 'Pulpo'],
  skin: ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21', '#9bd17a'],
  hair: ['Corto', 'Largo', 'Moño', 'Rizado', 'Cresta', 'Rapado', 'Flequillo', 'Coleta', 'Calvo', 'Tupé'],
  hairColor: ['#1c1c1c', '#2d2438', '#6b4423', '#a0622d', '#c9a36b', '#f0d58a', '#b5523b', '#9a9aa6', '#e86fb0'],
  top: ['Camiseta', 'Sudadera', 'Camisa y corbata', 'Rayas', 'Chaqueta', 'Túnica'],
  color: ['#8b5cf6', '#5ee87a', '#f97316', '#3b82f6', '#ec4899', '#14b8a6', '#eab308', '#ef4444', '#64748b', '#e5e7eb', '#374151', '#a3764a'],
  extra: ['Nada', 'Gafas', 'Gafas de sol', 'Auriculares', 'Gorra', 'Sombrero de mago', 'Corona'],
  face: ['Normal', 'Barba', 'Bigote', 'Sonrisa'],
};
export const PART_NAMES = { kind: 'Quién es', skin: 'Piel', hair: 'Pelo', hairColor: 'Color de pelo', top: 'Ropa', color: 'Color', extra: 'Complemento', face: 'Cara' };
/** Lo que tiene sentido cambiar en cada clase: un robot no tiene peinado. */
export const PARTS_OF = (kind) => ['kind', ...(kind === 0 ? ['skin', 'hair', 'hairColor', 'face'] : kind === 3 ? ['hairColor'] : []), 'top', 'color', 'extra'];

export const hash = (s = '') => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const randomLook = () => Object.fromEntries(Object.entries(PARTS).map(([k, l]) => [k, Math.floor(Math.random() * l.length)]));
/** El que le toca a un nombre: casi siempre una persona. */
export function lookOf(id, saved) {
  if (saved) return saved;
  const h = hash(id), at = (n, len) => Math.floor(h / 7 ** n) % len, odd = h % 9;
  return { kind: odd === 4 ? 1 : odd === 7 ? 2 : odd === 8 ? 3 : 0, skin: at(1, 6), hair: at(2, 10), hairColor: at(3, 8), top: at(4, 5), color: at(5, 12), extra: at(6, 9) < 5 ? 0 : at(6, 9) - 4, face: at(4, 8) < 5 ? 0 : at(4, 8) - 4 };
}

const R = (x, y, w, h, fill, cls) => html`<rect x=${x} y=${y} width=${w} height=${h} fill=${fill} class=${cls} />`;
const HAIR = [
  (c) => [R(32, 19, 20, 6, c), R(32, 19, 6, 14, c)],
  (c) => [R(32, 19, 20, 6, c), R(30, 19, 8, 27, c)],
  (c) => [R(32, 19, 20, 6, c), R(32, 19, 6, 13, c), R(26, 16, 8, 8, c)],
  (c) => [R(29, 15, 25, 10, c), R(27, 18, 11, 18, c), R(32, 12, 18, 4, c)],
  (c) => [R(36, 12, 13, 11, c), R(33, 16, 5, 9, c), R(33, 24, 3, 6, c)],
  (c) => [R(33, 20, 18, 3, c), R(32, 21, 4, 9, c)],
  (c) => [R(32, 18, 21, 8, c), R(32, 18, 7, 18, c), R(46, 25, 6, 2, c)],
  (c) => [R(32, 19, 20, 6, c), R(32, 19, 6, 12, c), R(26, 23, 7, 5, c), R(24, 27, 6, 15, c)],
  () => [],
  (c) => [R(33, 18, 20, 6, c), R(44, 13, 11, 7, c), R(32, 20, 5, 12, c)],
];

function Head({ l, c, skin, hair, asleep }) {
  const eye = (x, y, w, h, fill) => R(x, asleep ? y + h - 1 : y, w, asleep ? 1 : h, fill, 'eye');
  switch (l.kind) {
    case 1: return html`${R(36, 9, 9, 4, c)}${R(31, 12, 17, 4, c)}${R(28, 15, 25, 8, c)}${R(26, 19, 13, 25, c)}${R(36, 22, 16, 19, '#120a1c')}${R(26, 19, 3, 25, null, 'shade')}${R(50, 17, 3, 5, null, 'shade')}${eye(41, 29, 4, 3, '#5ee87a')}${eye(48, 29, 3, 3, '#5ee87a')}`;
    case 2: return html`${R(41, 13, 2, 8, '#77839a')}${R(39, 10, 6, 4, c, 'blinker')}${R(32, 20, 20, 20, '#b4bfce')}${R(32, 20, 4, 20, null, 'shade')}${R(29, 27, 4, 7, '#77839a')}${R(39, 25, 14, 8, '#10141c')}${eye(41, 27, 4, 4, c)}${eye(48, 27, 4, 4, c)}${R(42, 36, 8, 1, '#5d677a')}${R(42, 38, 8, 1, '#5d677a')}`;
    case 3: return html`${R(33, 14, 6, 9, hair)}${R(46, 14, 6, 9, hair)}${R(35, 17, 2, 5, '#f3a6b8')}${R(48, 17, 2, 5, '#f3a6b8')}${R(32, 20, 21, 19, hair)}${R(32, 20, 4, 19, null, 'shade')}${R(45, 31, 9, 7, '#f2ece2')}${eye(43, 25, 3, 5, '#3ddc84')}${R(51, 31, 3, 2, '#e07a92')}${R(53, 34, 6, 1, '#d8d0c4')}${R(53, 36, 5, 1, '#d8d0c4')}`;
    case 4: return html`${R(32, 18, 20, 17, '#ece7dc')}${R(38, 34, 13, 6, '#ece7dc')}${R(32, 18, 4, 17, null, 'shade')}${R(42, 24, 6, 7, '#120a1c')}${eye(44, 26, 2, 3, c)}${R(50, 31, 2, 2, '#120a1c')}${[40, 43, 46, 49].map((x) => R(x, 36, 1, 4, '#120a1c'))}`;
    case 5: return html`${R(34, 11, 16, 4, c)}${R(31, 14, 22, 20, c)}${R(31, 14, 4, 20, null, 'shade')}${R(36, 17, 4, 2, 'rgba(255,255,255,.4)')}${[[29, 33, 5, 9], [35, 34, 4, 7], [40, 34, 4, 9], [45, 34, 4, 7], [50, 33, 4, 6]].map(([x, y, w, h]) => R(x, y, w, h, c))}${R(42, 21, 8, 8, '#fff')}${eye(46, 23, 3, 4, '#1b1524')}`;
    default: return html`${R(37, 38, 6, 5, skin)}${R(33, 22, 18, 18, skin)}${R(38, 29, 3, 4, null, 'shade')}${HAIR[l.hair](hair)}
      ${l.face === 1 && html`${R(38, 34, 13, 7, hair)}${R(36, 30, 4, 8, hair)}`}${l.face === 2 && R(44, 33, 7, 2, hair)}
      ${eye(46, 28, 2, 4, '#1b1524')}${l.face === 3 ? html`${R(44, 35, 5, 1, 'rgba(60,20,20,.6)')}${R(48, 34, 1, 1, 'rgba(60,20,20,.6)')}` : R(46, 36, 3, 1, 'rgba(60,20,20,.5)')}`;
  }
}
const EXTRA = [
  () => null,
  () => html`${R(43, 26, 7, 1, '#1b1524')}${R(43, 32, 7, 1, '#1b1524')}${R(43, 26, 1, 7, '#1b1524')}${R(49, 26, 1, 7, '#1b1524')}${R(36, 28, 7, 1, '#1b1524')}`,
  () => html`${R(42, 26, 10, 5, '#15121c')}${R(34, 27, 8, 1, '#15121c')}${R(44, 27, 2, 1, '#6d667f')}`,
  (c) => html`${R(33, 15, 17, 2, '#3a3350')}${R(32, 17, 3, 9, '#3a3350')}${R(34, 25, 7, 10, c)}${R(34, 25, 2, 10, null, 'shade')}`,
  (c) => html`${R(32, 15, 19, 8, c)}${R(50, 21, 9, 2, c)}${R(32, 21, 19, 2, null, 'shade')}`,
  () => html`${R(27, 19, 30, 4, '#5b2a86')}${R(33, 12, 18, 8, '#6d35a0')}${R(37, 6, 11, 7, '#6d35a0')}${R(42, 1, 6, 6, '#6d35a0')}${R(33, 18, 18, 2, '#f2c14e')}${R(40, 11, 3, 3, '#f2c14e')}`,
  () => html`${R(33, 15, 18, 6, '#f2c14e')}${R(33, 11, 4, 5, '#f2c14e')}${R(40, 11, 4, 5, '#f2c14e')}${R(47, 11, 4, 5, '#f2c14e')}${R(41, 17, 2, 2, '#ef4444')}`,
];
/** El cuerpo, sentado de lado (sus piernas llegan al suelo en y=95) o de pie. */
function Torso({ l, c }) {
  const w = l.top === 2 ? '#e9e6f2' : c;
  return html`${R(28, 42, 20, 28, w)}
    ${l.top === 1 && html`${R(27, 38, 14, 6, c)}${R(27, 42, 14, 2, null, 'shade')}${R(44, 46, 1, 7, '#fff')}${R(36, 58, 12, 7, null, 'shade')}`}
    ${l.top === 2 && html`${R(44, 43, 4, 17, c)}${R(40, 42, 8, 2, '#fff')}`}
    ${l.top === 3 && [46, 53, 60, 67].map((y) => R(28, y, 20, 3, 'rgba(255,255,255,.42)'))}
    ${l.top === 4 && html`${R(42, 42, 6, 28, '#efeaf6')}${R(40, 42, 2, 28, null, 'shade')}`}
    ${l.top === 5 && html`${R(28, 60, 20, 3, '#f2c14e')}${R(43, 42, 2, 18, 'rgba(255,255,255,.3)')}`}
    ${R(28, 42, 4, 28, null, 'shade')}`;
}

const PANTS = ['#4a4466', '#3d5a80', '#6b5444', '#56607a'];
/** Una figura entera. `pose`: 'work' tecleando, 'wait' con la mano levantada, 'rest' descansando, 'stand' de pie. */
export function Figure({ look: l, color, pose = 'work' }) {
  const c = color || PARTS.color[l.color], skin = l.kind === 0 ? PARTS.skin[l.skin] : l.kind === 1 ? '#5ee87a' : l.kind === 2 ? '#8e9aad' : l.kind === 3 ? PARTS.hairColor[l.hairColor] : l.kind === 4 ? '#ece7dc' : c;
  const hair = PARTS.hairColor[l.hairColor], sleeve = l.top === 2 ? '#e9e6f2' : c, pants = l.top === 5 || l.kind === 1 ? c : PANTS[(l.color + l.hair) % 4], bone = l.kind === 4;
  const arm = pose === 'wait' ? html`${R(44, 44, 14, 5, sleeve)}<g class="arm-up">${R(54, 31, 5, 18, sleeve)}${R(54, 25, 5, 6, skin)}</g>`
    : pose === 'work' ? html`<g class="arm">${R(42, 53, 30, 5, sleeve)}${R(72, 56, 5, 4, skin)}</g>`
    : pose === 'stand' ? html`${R(36, 45, 6, 20, sleeve)}${R(36, 45, 1, 20, null, 'shade')}${R(36, 65, 6, 4, skin)}`
    : html`${R(38, 50, 5, 14, sleeve)}${R(38, 62, 14, 4, sleeve)}${R(52, 62, 4, 4, skin)}`;
  return html`<g class="person">
    ${l.kind === 3 && html`<g class="tail">${R(18, 48, 4, 16, hair)}${R(18, 62, 12, 4, hair)}</g>`}
    ${pose === 'stand' ? html`${R(30, 68, 7, 25, pants)}${R(39, 68, 7, 25, pants)}${R(30, 92, 9, 3, null, 'shoe')}${R(39, 92, 9, 3, null, 'shoe')}`
      : html`${R(40, 66, 26, 6, bone ? '#ece7dc' : pants)}${R(60, 72, 6, 20, bone ? '#ece7dc' : pants)}${R(59, 91, 11, 4, null, 'shoe')}`}
    <${Torso} l=${l} c=${c} /><${Head} l=${l} c=${c} skin=${skin} hair=${hair} asleep=${pose === 'rest'} />${EXTRA[l.extra](c)}${arm}
  </g>`;
}

/** El retrato: cabeza y hombros. */
export const Avatar = ({ look, color, size = 44, pose = 'rest', body, class: cls, title }) => html`<svg class=${cx('avatar-px', cls)} width=${size} height=${size} viewBox=${body ? '10 12 60 60' : '20 3 44 44'} shape-rendering="crispEdges" role="img" aria-label=${title} aria-hidden=${title ? undefined : 'true'}>
  <rect x="0" y="0" width="90" height="90" fill=${color || PARTS.color[look.color]} opacity=".2" />
  <${Figure} look=${look} color=${color} pose=${pose === 'rest' ? 'stand' : pose} />
</svg>`;
