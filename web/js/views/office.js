// Oficina: los asistentes de IA trabajando en el proyecto. La sala enseña a cada uno en su puesto; al entrar en una sesión
// se ve lo que hace paso a paso. Sale de lo que apuntan sus hooks (src/activity.js), de lo que guarda cada asistente
// (src/transcript.js) y de las IA de fuera que usan el MCP. Se actualiza cada pocos segundos.
import { html, useEffect, useMemo, useRef, useState, ago, copy as copyText, cx, dateTime, matches, plural } from '../lib.js';
import { enc } from '../api.js';
import { AssistantMark, ClientMark, Icon, markColor } from '../icons.js';
import { Btn, Dialog, Empty, Loaded, Menu, Note, PageHead, Search, Seg, Tabs, Tag, attempt, confirm, open, toast, useLoad } from '../ui.js';
import { byDate, Row, useList } from '../list.js';
import { Avatar, Figure, PARTS, PARTS_OF, PART_NAMES, hash, lookOf, randomLook } from '../avatar.js';
import { Markdown } from '../md.js';
import { defaultAssistant, href, launch, withAssistant } from '../state.js';
import { navigate } from '../router.js';
import { showTerminal, termSize } from '../terminal.js';

const NAMES = { claude: 'Claude Code', opencode: 'OpenCode', codex: 'Codex', gemini: 'Gemini CLI', copilot: 'GitHub Copilot', grok: 'Grok Build' };
const DOING = { write: ['edit', 'Escribiendo'], read: ['eye', 'Leyendo'], run: ['terminal', 'Ejecutando'], web: ['external', 'Consultando la web'], delegate: ['bot', 'Delegando en un subagente'], mcp: ['plug', 'Usando un MCP'], plan: ['check', 'Planificando'], work: ['bolt', 'Trabajando'], think: ['chat', 'Pensando'] };
const ORDER = { waiting: 0, working: 1, idle: 2 };
const STATE = { working: ['ok', 'Trabajando'], waiting: ['warn', 'Te espera'], idle: ['', 'En pausa'] };
const POSE = { waiting: 'wait', idle: 'rest', working: 'work' };
const MUG = ['#efeaf6', '#d96a5b', '#5b8dd9', '#f2c14e'];
const nameOf = (id) => NAMES[id] || id;
export { NAMES as ASSISTANT_NAMES };

/** Cuánto lleva: «3 min», «1 h 20 min». */
function lasted(iso, now) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60e3));
  return m < 1 ? 'menos de 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
/** El avatar de una sesión: el elegido para su asistente o, si no hay, uno por sesión con el color de la marca. */
const sessionLook = (s, saved) => (saved?.[s.assistant] ? { look: saved[s.assistant] } : { look: lookOf(s.key || s.assistant), color: markColor(s.assistant) });
const agentLook = (name, saved) => lookOf(`agent:${name}`, saved?.[`agent:${name}`]);
const sessionHref = (s) => href('office', ['sesion', s.assistant, s.session]);

const R = (x, y, w, h, cls, fill) => html`<rect x=${x} y=${y} width=${w} height=${h} class=${cls} fill=${fill} />`;

/** La pantalla del monitor (hueco útil: x 93-139, y 25-53), distinta según lo que hace. */
function Screen({ s, c }) {
  if (s.state === 'waiting') return html`<g class="scr scr-wait">${R(99, 30, 34, 18, 'dlg')}${R(102, 33, 18, 2, 'dlg-t')}${R(102, 37, 26, 1, 'dlg-l')}${R(104, 42, 11, 4, 'dlg-ok')}${R(118, 42, 11, 4, 'dlg-no')}</g>`;
  if (s.state === 'idle') return html`<g class="scr scr-idle"><rect class="saver" x="105" y="33" width="10" height="7" fill=${c} /></g>`;
  switch (s.kind) {
    case 'run': return html`<g class="scr scr-run">${R(93, 25, 46, 28, 'term')}${R(95, 28, 2, 3, 'ok')}${R(99, 28, 20, 3, 'cmd')}${R(95, 33, 32, 2, 'out')}${R(95, 37, 26, 2, 'out')}${R(95, 41, 12, 2, 'ok')}${R(95, 47, 2, 3, 'ok')}${R(99, 47, 3, 3, 'cursor ok')}</g>`;
    case 'web': return html`<g class="scr scr-web">${R(93, 25, 46, 6, 'bar')}${R(95, 27, 2, 2, 'd1')}${R(98, 27, 2, 2, 'd2')}${R(101, 27, 2, 2, 'd3')}${R(105, 26, 31, 4, 'url')}${R(93, 31, 46, 1, 'loading')}${R(96, 34, 40, 8, 'hero')}${R(96, 45, 30, 2, 'p')}${R(96, 49, 22, 2, 'p')}</g>`;
    case 'read': return html`<g class="scr scr-read">${R(96, 28, 22, 3, 'h')}${R(96, 34, 38, 2, 'p')}${R(96, 38, 34, 2, 'p')}${R(96, 42, 38, 2, 'p')}${R(96, 46, 26, 2, 'p')}${R(94, 33, 44, 4, 'hl')}</g>`;
    case 'mcp': case 'delegate': return html`<g class="scr scr-net">
      <line x1="101" y1="31" x2="116" y2="39" /><line x1="131" y1="31" x2="116" y2="39" /><line x1="101" y1="47" x2="116" y2="39" /><line x1="131" y1="47" x2="116" y2="39" />
      ${R(98, 28, 6, 6, 'node n1')}${R(128, 28, 6, 6, 'node n2')}${R(98, 44, 6, 6, 'node n3')}${R(128, 44, 6, 6, 'node n4')}<rect x="112" y="35" width="8" height="8" fill=${c} /></g>`;
    case 'think': case 'plan': return html`<g class="scr scr-plan">${[28, 34, 40, 46].map((y, i) => html`${R(96, y, 4, 4, `box${i < 2 ? ' done' : i === 2 ? ' doing' : ''}`)}${R(103, y + 1, [26, 32, 22, 28][i], 2, 'p')}`)}</g>`;
    default: return html`<g class="scr scr-code">${R(93, 25, 3, 28, 'gutter')}
      ${R(98, 28, 8, 2, 'k')}${R(108, 28, 12, 2, 'f')}${R(122, 28, 5, 2, 'p')}
      ${R(102, 32, 6, 2, 'k')}${R(110, 32, 14, 2, 'i')}${R(126, 32, 9, 2, 's')}
      ${R(102, 36, 10, 2, 'i')}${R(114, 36, 18, 2, 's')}
      ${R(106, 40, 8, 2, 'k')}${R(116, 40, 10, 2, 'i')}
      ${R(102, 44, 16, 2, 'f typing')}${R(98, 48, 4, 2, 'p')}${R(120, 43, 2, 4, 'cursor')}</g>`;
  }
}

/** Un puesto: silla, persona, mesa y monitor. Ocupa de x=16 a x=156 y apoya en y=95. */
function Station({ s, look, color, helpers = [], saved }) {
  const c = color || PARTS.color[look.color], mug = MUG[(hash(s.key) >>> 11) % MUG.length];
  return html`<g class="station" data-state=${s.state} data-kind=${s.kind || ''}>
    ${R(20, 95, 136, 3, 'shadow')}
    ${s.state === 'working' && html`<rect class="glow" x="82" y="14" width="68" height="50" rx="10" fill=${c} />`}
    <g class="chair">${R(16, 44, 9, 28, 'chair-back')}${R(18, 70, 34, 5, 'chair-seat')}${R(33, 75, 4, 14, 'metal')}${R(22, 89, 26, 2, 'metal')}${R(22, 91, 3, 3, 'wheel')}${R(33, 91, 3, 3, 'wheel')}${R(45, 91, 3, 3, 'wheel')}</g>
    ${helpers.map((h, i) => html`<g key=${h + i} class="helper" transform=${`translate(${-24 - i * 17} 0)`}><title>${h}</title><${Figure} look=${agentLook(h, saved)} pose="stand" /></g>`)}
    <${Figure} look=${look} color=${color} pose=${POSE[s.state] || 'work'} />
    <g class="desk-art">${R(58, 62, 98, 4, 'top')}${R(58, 66, 98, 2, 'edge')}${R(62, 68, 4, 27, 'leg')}${R(128, 68, 24, 27, 'body')}${R(130, 77, 20, 1, 'line')}${R(130, 86, 20, 1, 'line')}${R(138, 71, 4, 1, 'knob')}${R(138, 80, 4, 1, 'knob')}${R(138, 89, 4, 1, 'knob')}</g>
    ${R(74, 60, 24, 2, 'keyboard')}${R(101, 60, 3, 2, 'keyboard')}
    <g class="monitor">${R(113, 56, 6, 5, 'stand')}${R(107, 60, 18, 2, 'stand')}${R(90, 22, 52, 34, 'bezel')}${R(93, 25, 46, 28, 'screen')}<${Screen} s=${s} c=${c} /></g>
    <g class="mug">${R(144, 55, 6, 7, '', mug)}${R(150, 57, 2, 3, '', mug)}${s.state === 'working' && html`${R(145, 50, 1, 3, 'steam s1')}${R(148, 48, 1, 3, 'steam s2')}`}</g>
    ${s.state === 'waiting' && html`<g class="bubble bubble-wait"><rect x="62" y="6" width="15" height="13" rx="3" /><text x="69.5" y="16" text-anchor="middle">?</text></g>`}
    ${s.state === 'idle' && html`<g class="bubble bubble-idle"><text x="56" y="17">z</text><text x="62" y="11">z</text></g>`}
    ${s.state === 'working' && s.kind === 'think' && html`<g class="bubble bubble-think"><rect x="58" y="6" width="22" height="11" rx="3" /><rect class="d1" x="62" y="11" width="3" height="2" /><rect class="d2" x="67.500" y="11" width="3" height="2" /><rect class="d3" x="73" y="11" width="3" height="2" /></g>`}
  </g>`;
}

/* ---------- la sala ---------- */
const OCTO = ['..######..', '.########.', '##.####.##', '##########', '.########.', '.#.####.#.', '#.#.##.#.#', '#.#.##.#.#'];
/** El cielo de la hora que es: amanecer, día, atardecer o noche. */
const skyOf = (h) => (h < 6 || h >= 21 ? 'night' : h < 9 ? 'dawn' : h < 18 ? 'day' : 'dusk');
function Window({ x, sky, seed }) {
  const tall = [9, 15, 7, 18, 12, 6, 14].map((v, i) => ((v * (seed + i + 3)) % 13) + 6);
  return html`<g class=${`win sky-${sky}`} transform=${`translate(${x} 9)`}>${R(0, 0, 74, 41, 'frame')}${R(3, 3, 68, 35, 'sky')}
    ${sky === 'night' && [[8, 7], [21, 12], [33, 6], [47, 10], [61, 15], [14, 17]].map(([a, b], i) => R(a, b, 1, 1, i % 2 ? 'star tw' : 'star'))}
    ${R(sky === 'night' ? 54 : 50, sky === 'day' ? 7 : 11, 7, 7, 'sun')}${sky !== 'night' && html`<g class="clouds">${R(12, 10, 12, 3, 'cloud')}${R(15, 8, 6, 2, 'cloud')}${R(32, 16, 9, 2, 'cloud')}</g>`}
    ${tall.map((t, i) => html`<g key=${i}>${R(3 + i * 10, 38 - t, 8 + (i < 6 ? 2 : 0), t, i % 2 ? 'tower' : 'tower b')}${[0, 1, 2].map((k) => (t > 5 + k * 4 && (seed + i + k) % 3 ? R(5 + i * 10 + (k % 2) * 3, 38 - t + 2 + k * 4, 2, 2, 'lit') : null))}</g>`)}
    ${R(36, 3, 2, 35, 'frame')}${R(3, 20, 68, 1, 'frame')}${R(-2, 41, 78, 3, 'sill')}</g>`;
}
const Lamp = ({ x, on }) => html`<g class=${cx('lamp', on && 'on')}><polygon points=${`${x - 6},19 ${x + 7},19 ${x + 34},84 ${x - 33},84`} class="cone" />${R(x, 0, 1, 14, 'metal')}${R(x - 6, 14, 13, 5, 'shade-l')}${R(x - 4, 19, 9, 1, 'bulb')}</g>`;
const Plant = ({ x, y }) => html`<g class="plant" transform=${`translate(${x} ${y - 98})`}>${R(3, 88, 11, 10, 'pot')}${R(2, 86, 13, 3, 'pot-rim')}${R(7, 66, 3, 20, 'leaf')}${R(3, 72, 4, 4, 'leaf-2')}${R(1, 76, 4, 9, 'leaf')}${R(10, 70, 4, 4, 'leaf-2')}${R(13, 74, 3, 10, 'leaf')}${R(5, 63, 4, 4, 'leaf-2')}${R(9, 61, 4, 5, 'leaf')}</g>`;
function Lounge({ x, visitors }) {
  return html`<g transform=${`translate(${x} 0)`}>
    ${R(4, 112, 118, 9, 'rug')}${R(8, 114, 110, 5, 'rug b')}
    <g class="rack">${R(98, 40, 26, 64, 'bezel')}${[0, 1, 2, 3, 4, 5].map((i) => html`${R(101, 44 + i * 9, 20, 6, 'unit')}${R(103, 46 + i * 9, 2, 2, `led l${i % 3}`)}${R(107, 46 + i * 9, 2, 2, `led l${(i + 1) % 3}`)}`)}</g>
    <g class="sofa">${R(8, 74, 78, 20, 'couch')}${R(4, 80, 9, 26, 'couch d')}${R(81, 80, 9, 26, 'couch d')}${R(13, 90, 68, 13, 'couch l')}${R(46, 90, 1, 13, 'couch d')}${R(9, 104, 4, 4, 'metal')}${R(81, 104, 4, 4, 'metal')}</g>
    <g class="cat">${R(56, 82, 17, 8, 'fur')}${R(52, 80, 8, 7, 'fur')}${R(52, 77, 3, 4, 'fur')}${R(57, 77, 3, 4, 'fur')}${R(53, 83, 2, 1, 'cat-eye')}${R(57, 83, 2, 1, 'cat-eye')}<g class="cat-tail">${R(72, 84, 9, 3, 'fur')}</g></g>
    ${visitors.slice(0, 3).map((v, i) => html`<g key=${v.client} class="visitor" transform=${`translate(${i * 24 - 22} 22)`}><title>${`${v.client}, de visita por el MCP`}</title><${Figure} look=${{ ...lookOf(v.client), kind: 2 }} pose="stand" /></g>`)}
  </g>`;
}
/** La oficina entera, con un puesto por sesión. Con pocas sesiones quedan mesas libres. */
function Room({ sessions, visitors, saved, now }) {
  const seats = Math.max(3, sessions.length), W = 30 + seats * 162 + 140, sky = skyOf(new Date(now).getHours()), d = new Date(now), working = sessions.filter((s) => s.state === 'working').length;
  const hand = (a, len) => html`<line x1="0" y1="0" x2=${Math.sin(a) * len} y2=${-Math.cos(a) * len} />`;
  return html`<div class="room-wrap"><svg class=${`room scene sky-${sky}`} viewBox=${`0 0 ${W} 128`} style=${`min-width:${Math.round(W * 1.25)}px`} shape-rendering="crispEdges" role="group" aria-label=${`La oficina: ${plural(sessions.length, 'sesión', 'sesiones')}, ${working} trabajando`}>
    ${R(0, 0, W, 82, 'wall')}${R(0, 58, W, 24, 'wainscot')}${R(0, 57, W, 1, 'baseboard')}${Array.from({ length: Math.ceil(W / 18) }, (_, i) => R(i * 18, 60, 1, 20, 'panel'))}${R(0, 80, W, 3, 'baseboard')}${R(0, 83, W, 45, 'floor')}
    <g class="seams">${[90, 99, 110, 121].map((y) => R(0, y, W, 1))}${Array.from({ length: Math.ceil(W / 34) }, (_, i) => html`${R(i * 34 + 8, 83, 1, 7)}${R(i * 34 + 24, 91, 1, 8)}${R(i * 34 + 2, 100, 1, 10)}${R(i * 34 + 18, 111, 1, 10)}${R(i * 34 + 30, 122, 1, 6)}`)}</g>
    ${Array.from({ length: seats }, (_, i) => html`<${Window} key=${i} x=${34 + i * 162} sky=${sky} seed=${i * 5 + 2} />`)}
    ${Array.from({ length: seats }, (_, i) => (i % 2 ? html`<g key=${i} class="shelf">${R(120 + i * 162, 30, 48, 3, 'sill')}${[['#c0563f', 11], ['#4b7bbd', 14], ['#d9a93a', 9], ['#6a9c5a', 13], ['#8b5cf6', 12], ['#c9c2d6', 10]].map(([c, h], j) => R(123 + i * 162 + j * 5, 30 - h, 4, h, '', c))}${R(157 + i * 162, 22, 7, 8, 'pot')}${R(159 + i * 162, 16, 3, 6, 'leaf')}</g>` : i === 0 ? html`<g key=${i} class="neon" transform=${`translate(${128 + i * 162} 12)`}>${OCTO.map((row, y) => [...row].map((ch, x) => (ch === '#' ? R(x * 3, y * 3, 3, 3) : null)))}</g>` : html`<g key=${i} class="clock" transform=${`translate(${144 + i * 162} 24)`} shape-rendering="auto"><circle r="10" class="face" /><g class="hands">${hand((d.getHours() % 12 + d.getMinutes() / 60) * Math.PI / 6, 5)}${hand(d.getMinutes() * Math.PI / 30, 8)}</g></g>`))}
    ${Array.from({ length: seats }, (_, i) => html`<${Lamp} key=${i} x=${100 + i * 162} on=${sessions[i] && sessions[i].state !== 'idle'} />`)}
    ${Array.from({ length: seats }, (_, i) => { const s = sessions[i]; if (!s) return html`<g key=${i} class="free" transform=${`translate(${8 + i * 162} 22)`}><${EmptyDesk} /></g>`;
      const enter = () => s.session && !s.fromTicket && navigate(sessionHref(s)); return html`<g key=${s.key} class=${cx('seat', !s.fromTicket && s.session && 'can')} transform=${`translate(${8 + i * 162} 22)`} onClick=${enter}><title>${`${nameOf(s.assistant)}: ${STATE[s.state][1].toLowerCase()}`}</title><rect x="10" y="-4" width="148" height="106" fill="transparent" /><${Station} s=${s} ...${sessionLook(s, saved)} helpers=${s.helpers || []} saved=${saved} /></g>`; })}
    <${Plant} x=${4} y=${118} /><${Lounge} x=${30 + seats * 162} visitors=${visitors} />
  </svg></div>`;
}
const EmptyDesk = () => html`${R(20, 95, 136, 3, 'shadow')}<g class="chair">${R(16, 44, 9, 28, 'chair-back')}${R(18, 70, 34, 5, 'chair-seat')}${R(33, 75, 4, 14, 'metal')}${R(22, 89, 26, 2, 'metal')}${R(22, 91, 3, 3, 'wheel')}${R(45, 91, 3, 3, 'wheel')}</g><g class="desk-art">${R(58, 62, 98, 4, 'top')}${R(58, 66, 98, 2, 'edge')}${R(62, 68, 4, 27, 'leg')}${R(128, 68, 24, 27, 'body')}${R(130, 77, 20, 1, 'line')}${R(130, 86, 20, 1, 'line')}</g><g class="monitor">${R(113, 56, 6, 5, 'stand')}${R(107, 60, 18, 2, 'stand')}${R(90, 22, 52, 34, 'bezel')}${R(93, 25, 46, 28, 'screen')}</g>`;

/* ---------- ahora ---------- */
const nowText = (s) => (s.state === 'waiting' ? s.text || 'Espera tu aprobación o tu respuesta' : s.state === 'idle' ? 'Terminó su turno' : (DOING[s.kind] || DOING.work)[1]);
const openTerm = (s) => showTerminal({ id: s.terminal, title: nameOf(s.assistant) });
function DeskCard({ s, now, saved }) {
  const [icon] = s.state === 'waiting' ? ['alert'] : s.state === 'idle' ? ['clock'] : DOING[s.kind] || DOING.work, can = s.session && !s.fromTicket;
  return html`<li class="of-card" data-state=${s.state}>
    <header><span class="of-ava"><${Avatar} ...${sessionLook(s, saved)} size=${52} pose=${s.state === 'waiting' ? 'wait' : 'rest'} /><i /></span>
      <div class="grow"><h3>${can ? html`<a href=${sessionHref(s)}>${nameOf(s.assistant)}</a>` : nameOf(s.assistant)}</h3><small>${STATE[s.state][1]} · ${lasted(s.started, now)}${s.issue ? html` · <a href=${href('planner', `issue/${s.issue}`)}>${s.issue}</a>` : ''}</small></div><${AssistantMark} id=${s.assistant} size=${26} /></header>
    <p class="desk-now"><${Icon} name=${icon} size=${15} /><span><b>${nowText(s)}</b>${s.state === 'working' && s.target ? html` <code title=${s.target}>${s.target}</code>` : s.state === 'idle' ? html` <span class="muted">· espera otro mensaje</span>` : ''}</span></p>
    ${s.prompt && html`<blockquote class="desk-prompt" title=${s.prompt}>${s.prompt}</blockquote>`}
    ${s.helpers?.length > 0 && html`<p class="of-help">${s.helpers.map((h) => html`<span key=${h}><${Avatar} look=${agentLook(h, saved)} size=${22} />${h}</span>`)}</p>`}
    <footer class="desk-meta"><span title="Herramientas usadas"><${Icon} name="tool" size=${13} />${s.tools}</span>${s.prompts > 0 && html`<span title="Mensajes tuyos"><${Icon} name="chat" size=${13} />${s.prompts}</span>`}<span title="Último cambio">${ago(s.since, now)}</span><span class="grow" />
      ${s.terminal && html`<${Btn} size="sm" icon="terminal" kind=${s.state === 'waiting' ? 'primary' : ''} onClick=${() => openTerm(s)}>${s.state === 'waiting' ? 'Responder' : 'Terminal'}<//>`}${can && html`<${Btn} size="sm" icon="eye" href=${sessionHref(s)}>Ver lo que hace<//>`}</footer>
  </li>`;
}
function Live({ p, d, now, toggle }) {
  const sessions = useMemo(() => d.sessions.slice().sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.started.localeCompare(b.started)), [d]);
  const l = useList('office-live', sessions, { text: (s) => [nameOf(s.assistant), s.prompt, s.issue, s.target], placeholder: 'Buscar una sesión', noun: ['sesión', 'sesiones'], filters: [{ id: 'state', name: 'Estado', of: (s) => s.state, label: (v) => STATE[v][1], seg: true, order: ['waiting', 'working', 'idle'] }, { id: 'who', name: 'Asistente', of: (s) => s.assistant, label: nameOf }], sorts: [{ id: 'state', name: 'Primero las que te esperan' }, { id: 'new', name: 'Las más nuevas', cmp: byDate((s) => s.started) }, { id: 'busy', name: 'Las que más han hecho', cmp: (a, b) => b.tools - a.tools }] });
  return html`
    ${!d.enabled && html`<${Note} kind="warn" title="El registro de actividad está desactivado" actions=${html`<${Btn} size="sm" onClick=${() => toggle(true)}>Activarlo<//>`}>Los asistentes no avisan de lo que hacen, así que aquí solo aparecen las sesiones lanzadas desde el planner.<//>`}
    <${Room} sessions=${sessions} visitors=${d.visitors} saved=${d.avatars} now=${now} />
    ${!sessions.length ? html`<${Empty} icon="bot" small title="Ahora mismo no trabaja nadie" actions=${html`<${Btn} kind="primary" icon="play" onClick=${() => { const a = defaultAssistant(); if (a) void launch(a.id); else void navigate(href('assistants')); }}>Abrir un asistente<//><${Btn} icon="board" href=${href('planner')}>Trabajar en un ticket<//>`}>Cuando un asistente trabaje en el proyecto, se sentará en su mesa: verás qué hace, sobre qué fichero y si te espera. Avisan solos, los abras desde aquí o desde cualquier terminal.<//><${Recent} p=${p} saved=${d.avatars} />`
      : html`${sessions.length > 3 && l.bar}${l.empty ? l.none : html`<ul class="of-cards">${l.list.map((s) => html`<${DeskCard} key=${s.key} s=${s} now=${now} saved=${d.avatars} />`)}</ul>`}`}
    ${d.visitors.length > 0 && html`<section class="reception" aria-label="Recepción">
      <h3><${Icon} name="cloud" size=${16} /> De visita · IA de fuera usando el MCP</h3>
      <ul>${d.visitors.map((v) => html`<li key=${v.client}><${ClientMark} name=${v.client} size=${30} /><div><b>${v.client}</b><small>${plural(v.calls, 'llamada')} en 10 min · última ${ago(v.last, now)} · <code>${v.tool}</code></small></div></li>`)}</ul>
      <a class="small" href=${href('mcp')}>Ver sus llamadas en el registro del MCP</a></section>`}`;
}

/* ---------- historial ---------- */
const PastRow = ({ s, saved }) => html`<${Row} href=${sessionHref(s)} mark=${html`<${Avatar} ...${sessionLook(s, saved)} size=${36} />`} title=${s.prompt || 'Sesión sin mensajes'} text=${`${nameOf(s.assistant)} · ${plural(s.prompts, 'mensaje')} · ${plural(s.tools, 'herramienta')}${s.files ? ` · ${plural(s.files, 'fichero cambiado', 'ficheros cambiados')}` : ''}`} meta=${html`${s.issue && html`<${Tag} kind="accent">${s.issue}<//>`}${s.failed > 0 && html`<${Tag} kind="warn">${plural(s.failed, 'fallo')}<//>`}<small title=${dateTime(s.last)}>${ago(s.last)}</small>`} />`;
/** Con las mesas vacías, lo último que se hizo: para verlo o seguir. */
function Recent({ p, saved }) {
  const st = useLoad(() => p.api.get('/activity/sessions?days=30'), [p.id]), list = [...(st.data || [])].sort(byDate((s) => s.last)).slice(0, 5);
  return list.length > 0 && html`<section class="of-recent"><h3>Las últimas sesiones<a class="small" href=${href('office', 'historial')}>Ver el historial</a></h3><ul class="lrows">${list.map((s) => html`<${PastRow} key=${s.key} s=${s} saved=${saved} />`)}</ul></section>`;
}
function History({ p, saved }) {
  const st = useLoad(() => p.api.get('/activity/sessions?days=30'), [p.id]);
  const l = useList(`office-past-${p.id}`, st.data, { text: (s) => [nameOf(s.assistant), s.prompt, s.issue, s.session], placeholder: 'Buscar por lo que pediste', noun: ['sesión', 'sesiones'], filters: [{ id: 'who', name: 'Asistente', of: (s) => s.assistant, label: nameOf }, { id: 'did', name: 'Qué hizo', of: (s) => (s.files ? 'files' : 'talk'), label: (v) => (v === 'files' ? 'Cambió ficheros' : 'Sin cambios') }], sorts: [{ id: 'new', name: 'Más recientes', cmp: byDate((s) => s.last) }, { id: 'tools', name: 'Más trabajo', cmp: (a, b) => b.tools - a.tools }, { id: 'files', name: 'Más ficheros', cmp: (a, b) => b.files - a.files }] });
  return html`<${Loaded} from=${st} rows=${4} height=${56}>${(list) => (!list.length ? html`<${Empty} icon="history" title="Sin sesiones todavía">Aquí quedan las sesiones de los últimos 30 días, para volver a ver qué hicieron o seguir por donde ibas.<//>` : html`${l.bar}${l.empty ? l.none : html`<ul class="lrows">${l.list.map((s) => html`<${PastRow} key=${s.key} s=${s} saved=${saved} />`)}</ul>`}`)}<//>`;
}

/* ---------- avatares ---------- */
function AvatarEditor({ close, title, start, color, save, own }) {
  const [l, setL] = useState(start), [busy, setBusy] = useState(false), [poseN, setPose] = useState(0), poses = ['work', 'wait', 'rest'];
  const set = (k, v) => setL((x) => ({ ...x, [k]: v })), done = async (look) => { setBusy(true); if (await attempt(() => save(look), 'Avatar guardado')) close(true); else setBusy(false); };
  useEffect(() => { const t = setInterval(() => setPose((n) => (n + 1) % 3), 2600); return () => clearInterval(t); }, []);
  const s = { key: title, state: ['working', 'waiting', 'idle'][poseN], kind: 'write' };
  return html`<${Dialog} title=${`Avatar de ${title}`} icon="users" width=${760} onClose=${() => close()} foot=${html`${own && html`<${Btn} kind="ghost" onClick=${() => done(null)}>Volver al de siempre<//>`}<span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" icon="check" busy=${busy} onClick=${() => done(l)}>Guardar<//>`}>
    <div class="ava-edit">
      <div class="ava-view"><svg class="scene ava-scene" viewBox="8 -2 152 104" shape-rendering="crispEdges" aria-hidden="true">${R(8, -2, 152, 70, 'wall')}${R(8, 65, 152, 3, 'baseboard')}${R(8, 68, 152, 36, 'floor')}<${Station} s=${s} look=${l} /></svg>
        <${Btn} icon="refresh" kind="primary" onClick=${() => setL(randomLook())}>Al azar<//></div>
      <div class="ava-parts">${PARTS_OF(l.kind).map((k) => html`<div key=${k} role="radiogroup" aria-label=${PART_NAMES[k]}><b>${PART_NAMES[k]}</b><div>${PARTS[k].map((v, i) => (String(v).startsWith('#')
        ? html`<button key=${i} type="button" role="radio" aria-checked=${l[k] === i} aria-label=${`${PART_NAMES[k]} ${i + 1}`} class="ava-color" style=${`--c:${v}`} onClick=${() => set(k, i)} />`
        : html`<button key=${i} type="button" role="radio" aria-checked=${l[k] === i} title=${v} class="ava-opt" onClick=${() => set(k, i)}><${Avatar} look=${{ ...l, [k]: i }} size=${44} body=${k === 'top'} /><small>${v}</small></button>`))}</div></div>`)}</div>
    </div><//>`;
}
function Avatars({ p, saved, reload }) {
  const items = useMemo(() => [
    ...p.data.assistants.filter((a) => a.active).map((a) => ({ id: a.id, name: a.name, type: 'assistant', about: 'Asistente' })),
    ...p.data.resources.agents.filter((r) => !r.missing).map((r) => ({ id: `agent:${r.name}`, name: r.name, type: 'agent', about: r.description || 'Agente' })),
  ], [p.data]);
  const look = (it) => (saved[it.id] ? { look: saved[it.id] } : { look: lookOf(it.id), color: it.type === 'assistant' ? markColor(it.id) : undefined });
  const save = (id, l) => p.api.put('/avatars', { id, look: l }).then(reload);
  const edit = (it) => open(AvatarEditor, { title: it.name, start: look(it).look, own: !!saved[it.id], save: (l) => save(it.id, l) });
  const all = async () => { if (await confirm({ title: '¿Repartir avatares al azar?', text: 'Cambia el de todos los asistentes y agentes. Los que hayas hecho a mano se pierden.', yes: 'Repartir' })) await attempt(async () => { for (const it of items) await p.api.put('/avatars', { id: it.id, look: randomLook() }); await reload(); }, 'Avatares nuevos para todos'); };
  const l = useList(`avatars-${p.id}`, items, { text: (x) => [x.name, x.about], placeholder: 'Buscar un asistente o un agente', noun: ['avatar', 'avatares'], filters: [{ id: 'type', name: 'Tipo', of: (x) => x.type, label: (v) => (v === 'agent' ? 'Agentes' : 'Asistentes'), seg: true, order: ['assistant', 'agent'] }], extra: html`<${Btn} icon="refresh" onClick=${all}>Todos al azar<//>` });
  return html`${l.bar}${l.empty ? l.none : html`<ul class="ava-grid">${l.list.map((it) => html`<li key=${it.id}><button type="button" class="ava-pic" aria-label=${`Cambiar el avatar de ${it.name}`} onClick=${() => edit(it)}><${Avatar} ...${look(it)} size=${104} /></button><b>${it.name}</b><small title=${it.about}>${it.about}</small><div class="actions"><${Btn} size="sm" icon="refresh" title="Otro al azar" aria-label=${`Otro al azar para ${it.name}`} onClick=${() => attempt(() => save(it.id, randomLook()))} /><${Btn} size="sm" icon="edit" onClick=${() => edit(it)}>Cambiar<//></div></li>`)}</ul>`}<p class="muted small">Se guardan en el manifiesto del proyecto: todo el equipo ve los mismos. Un agente aparece junto al asistente que lo ha llamado mientras trabaja.</p>`;
}

/* ---------- una sesión por dentro ---------- */
const VERB = { write: ['edit', 'Cambió'], read: ['eye', 'Leyó'], run: ['terminal', 'Ejecutó'], web: ['external', 'Consultó'], delegate: ['bot', 'Encargó'], mcp: ['plug', 'Usó'], plan: ['check', 'Planificó'], work: ['bolt', 'Usó'] };
const nfmt = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n));
const toolName = (t = '') => t.replace(/^mcp__([^_]+(?:_[^_]+)*)__/, '$1 · ');
function Step({ it, saved, live }) {
  const [icon, verb] = VERB[it.kind] || VERB.work, more = it.input || it.output, wait = live && !it.done;
  const line = html`<${Icon} name=${it.failed ? 'alert' : icon} size=${15} /><span class="grow"><b>${wait ? (DOING[it.kind] || DOING.work)[1] : verb}</b> ${it.agent ? html`<span class="tl-agent"><${Avatar} look=${agentLook(it.agent, saved)} size=${20} />${it.agent}</span> ` : ''}${it.target ? html`<code>${it.target}</code>` : html`<span class="muted">${toolName(it.tool)}</span>`}</span>${it.kind === 'mcp' && it.target && html`<small>${toolName(it.tool)}</small>`}${it.failed && html`<${Tag} kind="danger">falló<//>`}`;
  return html`<li class=${cx('tl-tool', `k-${it.kind}`, it.failed && 'bad', wait && 'now', it.side && 'side')}>${more ? html`<details><summary>${line}</summary>${it.input && html`<pre class=${it.kind === 'write' ? 'diff' : ''}>${it.kind === 'write' ? it.input.split('\n').map((x, i) => html`<span key=${i} class=${x[0] === '+' ? 'add' : x[0] === '-' ? 'del' : ''}>${x}\n</span>`) : it.input}</pre>`}${it.output && html`<pre class="out">${it.output}</pre>`}</details>` : html`<div>${line}</div>`}</li>`;
}
function Session({ p, assistant, id, saved: saved0 }) {
  const [d, setD] = useState(null), [error, setError] = useState(null), [now, setNow] = useState(Date.now()), [show, setShow] = useState('all'), [q, setQ] = useState(''), [follow, setFollow] = useState(true), [say, setSay] = useState(''), [sending, setSending] = useState(false);
  const rev = useRef(''), end = useRef(), av = useLoad(() => p.api.get('/avatars'), [p.id]), saved = av.data || saved0 || {};
  const load = async () => { try { const r = await p.api.get(`/activity/session?assistant=${enc(assistant)}&session=${enc(id)}&rev=${enc(rev.current)}`); if (!r.same) rev.current = r.rev; setD((x) => (r.same ? { ...x, live: r.live } : r)); setNow(Date.now()); setError(null); } catch (e) { setError(e.message); } };
  useEffect(() => { rev.current = ''; setD(null); void load(); const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 2500); return () => clearInterval(t); }, [assistant, id]);
  const items = useMemo(() => (d?.items || []).filter((it) => (show === 'all' ? true : show === 'talk' ? it.type === 'text' : show === 'files' ? it.kind === 'write' : it.kind === 'run') && (!q || matches(q, it.text || '', it.target || '', it.tool || '', it.output || ''))), [d?.items, show, q]);
  useEffect(() => { if (follow) end.current?.scrollIntoView({ block: 'nearest' }); }, [items.length, follow, !d]);
  if (error && !d) return html`<div class="page"><${Empty} icon="history" title="No se puede abrir esta sesión" actions=${html`<${Btn} href=${href('office')}>Volver a la oficina<//>`}>${error}<//></div>`;
  if (!d) return html`<div class="page wide"><div class="skeleton" style="height:320px" /></div>`;
  const live = d.live, s = live || { key: `${assistant}|${id}`, assistant, state: 'idle', helpers: [] }, first = d.items[0]?.at, pic = sessionLook({ ...s, key: `${assistant}|${id}` }, saved), last = d.items.findLast?.((x) => x.type === 'tool');
  const resume = async () => { if (live && !live.terminal && !await confirm({ title: '¿Seguir esta sesión aquí?', text: 'Parece que está abierta en otra ventana. Si la sigues desde dos sitios, se mezclan los mensajes.', yes: 'Seguir aquí' })) return; await withAssistant(assistant, () => p.api.post('/activity/session/resume', { assistant, session: id, ...termSize() })); };
  const send = async (e) => { e?.preventDefault(); if (!say.trim()) return; setSending(true); if (await attempt(() => p.api.post(`/terminals/${live.terminal}/say`, { text: say }), 'Enviado')) setSay(''); setSending(false); };
  const title = d.title || d.items.find((x) => x.who === 'you' && x.type === 'text')?.text?.split('\n')[0] || 'Sesión';
  return html`<div class="page wide of-session">
    <${PageHead} title=${title.length > 90 ? `${title.slice(0, 90)}…` : title} back=${href('office')} desc=${html`${nameOf(assistant)}${d.model ? ` · ${d.model}` : ''}${first ? ` · empezó ${ago(first)}` : ''}`}>
      ${live?.issue && html`<${Btn} icon="board" href=${href('planner', `issue/${live.issue}`)}>${live.issue}<//>`}
      ${live?.terminal ? html`<${Btn} kind="primary" icon="terminal" onClick=${() => openTerm(live)}>Abrir su terminal<//>` : d.resume && html`<${Btn} kind="primary" icon="play" onClick=${resume}>Seguir la sesión<//>`}
      <${Menu} title="Más opciones" items=${() => [d.resume && { label: 'Copiar el comando para seguirla', icon: 'copy', hint: d.resume, run: async () => { await copyText(d.resume); toast('Copiado'); } }, { label: 'Ver el registro de actividad', icon: 'history', run: () => navigate(href('activity')) }]} />
    <//>
    <div class="of-in">
      <aside>
        <div class="of-scene"><svg class="scene" viewBox="-20 -6 180 108" shape-rendering="crispEdges" aria-hidden="true">${R(-20, -6, 180, 74, 'wall')}${R(-20, 65, 180, 3, 'baseboard')}${R(-20, 68, 180, 36, 'floor')}<${Station} s=${s} ...${pic} helpers=${s.helpers || []} saved=${saved} /></svg><span class=${`desk-state ${live ? STATE[s.state][0] : ''}`}><i />${live ? STATE[s.state][1] : 'Cerrada'}</span></div>
        ${live && html`<div class="of-now" data-state=${s.state}><${Icon} name=${s.state === 'waiting' ? 'alert' : s.state === 'idle' ? 'clock' : (DOING[s.kind] || DOING.work)[0]} size=${16} /><span><b>${nowText(s)}</b>${s.target && s.state === 'working' && html` <code>${s.target}</code>`}</span>${s.state === 'waiting' && s.terminal && html`<${Btn} size="sm" kind="primary" onClick=${() => openTerm(s)}>Responder<//>`}</div>`}
        <dl class="of-facts">${[['Mensajes', d.items.filter((x) => x.who === 'you').length], ['Herramientas', d.items.filter((x) => x.type === 'tool').length], first && ['Duración', lasted(first, Date.parse(d.items.at(-1)?.at) || now)], d.context && ['Contexto', `${nfmt(d.context)} tokens`], d.tokens && ['Escrito por la IA', `${nfmt(d.tokens.output)} tokens`], d.cost && ['Coste', `$${d.cost.toFixed(2)}`]].filter(Boolean).map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
        <section class="of-files"><h3>Ficheros cambiados${d.files.length > 0 && html` <small>${d.files.length}</small>`}</h3>${!d.files.length ? html`<p class="muted small">Todavía ninguno.</p>` : html`<ul>${d.files.slice(0, 40).map((f) => html`<li key=${f.path}>${f.inside ? html`<a href=${href('editor', '', `open=${enc(f.path)}`)} title=${`Abrir ${f.path}`}><b>${f.path.split('/').pop()}</b><small>${f.path.split('/').slice(0, -1).join('/')}</small></a>` : html`<span title="Fuera del proyecto"><b>${f.path.split(/[\\/]/).pop()}</b><small>${f.path}</small></span>`}${f.times > 1 && html`<em title="Veces que lo ha cambiado">×${f.times}</em>`}</li>`)}</ul>`}</section>
      </aside>
      <section class="of-talk" aria-label="Lo que ha pasado">
        <div class="of-bar"><${Seg} label="Qué se ve" value=${show} options=${[{ id: 'all', name: 'Todo' }, { id: 'talk', name: 'Mensajes' }, { id: 'files', name: 'Cambios' }, { id: 'run', name: 'Comandos' }]} onChange=${setShow} /><${Search} value=${q} onChange=${setQ} placeholder="Buscar en la sesión" /><span class="grow" />${live && html`<${Btn} size="sm" kind=${follow ? 'primary' : ''} icon="down" title="Baja solo cuando hay algo nuevo" onClick=${() => setFollow(!follow)}>${follow ? 'Siguiendo' : 'Seguir'}<//>`}</div>
        ${d.source === 'hooks' && html`<p class="muted small of-src"><${Icon} name="info" size=${14} /> De ${nameOf(assistant)} solo se sabe qué herramientas usa. El texto de la conversación está en su propia ventana.</p>`}
        <ol class="tl" onWheel=${(e) => { if (e.deltaY < 0) setFollow(false); }}>
          ${d.dropped > 0 && html`<li class="tl-gap">${plural(d.dropped, 'paso anterior', 'pasos anteriores')} sin enseñar</li>`}
          ${!items.length && html`<li class="tl-gap">${q || show !== 'all' ? 'Nada con ese filtro' : 'Todavía no ha pasado nada'}</li>`}
          ${items.map((it, i) => (it.type === 'tool' ? html`<${Step} key=${`${it.at}-${i}`} it=${it} saved=${saved} live=${live?.state === 'working' && it === last} />`
            : it.type === 'think' ? html`<li key=${`${it.at}-${i}`} class="tl-think"><details><summary><${Icon} name="chat" size=${14} /> Pensando</summary><p>${it.text}</p></details></li>`
            : html`<li key=${`${it.at}-${i}`} class=${cx('tl-msg', it.who, it.side && 'side')}>${it.who === 'ai' && html`<${Avatar} ...${pic} size=${32} />`}<div><${Markdown} text=${it.text} /><time title=${dateTime(it.at)}>${it.at ? ago(it.at, now) : ''}</time></div></li>`))}
          <li ref=${end} class="tl-end" />
        </ol>
        ${live?.terminal ? html`<form class="of-say" onSubmit=${send}><input value=${say} placeholder=${`Escribe a ${nameOf(assistant)}…`} aria-label=${`Escribe a ${nameOf(assistant)}`} onInput=${(e) => setSay(e.target.value)} /><${Btn} kind="primary" icon="send" type="submit" busy=${sending} disabled=${!say.trim()} onClick=${send}>Enviar<//></form>` : live && html`<p class="muted small of-src"><${Icon} name="info" size=${14} /> Está abierta fuera del dashboard: para escribirle, hazlo en su ventana. Si abres el asistente desde aquí, podrás hacerlo en esta página.</p>`}
      </section>
    </div>
  </div>`;
}

/* ---------- la página ---------- */
export function office({ p, route }) {
  const st = useLoad(() => p.api.get('/activity/live'), [p.id]), [now, setNow] = useState(Date.now());
  const [tab, who, id] = route.sub, inside = tab === 'sesion' && who && id;
  // En directo: cada 2,5 s mientras la pestaña está a la vista (el servidor solo lee lo nuevo de los registros).
  useEffect(() => {
    if (inside) return undefined;
    const t = setInterval(() => { if (document.visibilityState === 'visible') { setNow(Date.now()); void st.reload(); } }, 2500);
    return () => clearInterval(t);
  }, [p.id, inside]);
  if (inside) return html`<${Session} key=${id} p=${p} assistant=${who} id=${id} saved=${st.data?.avatars} />`;
  const d = st.data, at = ['historial', 'avatares'].includes(tab) ? tab : 'ahora';
  const toggle = (on) => attempt(async () => { await p.api.put('/activity/settings', { enabled: on }); await st.reload(); }, on ? 'Registro de actividad activado' : 'Registro de actividad desactivado');
  return html`<div class="page wide office-page">
    <${PageHead} title="Oficina" icon="office" desc="Los asistentes de IA de este proyecto: qué hace cada uno ahora, qué hizo antes y qué aspecto tiene."><span class="live-chip" title="Se actualiza cada pocos segundos"><i class="live-dot" />En directo</span>
      <${Menu} title="Más opciones" items=${() => [{ label: 'Registro de actividad', icon: 'history', run: () => navigate(href('activity')) }, d?.enabled === false ? { label: 'Activar el registro', icon: 'check', run: () => toggle(true) } : { label: 'Desactivar el registro', icon: 'stop', run: () => toggle(false) }]} /><//>
    <${Tabs} value=${at} href=${(x) => href('office', x === 'ahora' ? '' : x)} tabs=${[{ id: 'ahora', name: 'Ahora', icon: 'office', count: d?.sessions.length }, { id: 'historial', name: 'Historial', icon: 'history' }, { id: 'avatares', name: 'Avatares', icon: 'users' }]} />
    <${Loaded} from=${st} rows=${2} height=${220}>${() => (at === 'historial' ? html`<${History} p=${p} saved=${d.avatars} />` : at === 'avatares' ? html`<${Avatars} p=${p} saved=${d.avatars} reload=${st.reload} />` : html`<${Live} p=${p} d=${d} now=${now} toggle=${toggle} />`)}<//>
  </div>`;
}
