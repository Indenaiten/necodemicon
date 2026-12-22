// Oficina: los asistentes de IA trabajando ahora en el proyecto, cada sesión en su puesto. Sale de lo que apuntan
// sus hooks (ver src/activity.js) y de las IA de fuera que usan el MCP. Se actualiza cada pocos segundos.
import { html, useEffect, useState, ago, plural } from '../lib.js';
import { AssistantMark, ClientMark, Icon, markColor } from '../icons.js';
import { Btn, Empty, Menu, Note, PageHead, attempt, useLoad } from '../ui.js';
import { href } from '../state.js';

const NAMES = { claude: 'Claude Code', opencode: 'OpenCode', codex: 'Codex', gemini: 'Gemini CLI', qwen: 'Qwen Code', copilot: 'GitHub Copilot', grok: 'Grok Build', kilo: 'Kilo Code', kiro: 'Kiro', kimi: 'Kimi Code', vibe: 'Mistral Vibe', muse: 'Muse Code', openharness: 'OpenHarness' };
const DOING = { write: ['edit', 'Escribiendo'], read: ['eye', 'Leyendo'], run: ['terminal', 'Ejecutando'], web: ['external', 'Consultando la web'], delegate: ['bot', 'Delegando en un subagente'], mcp: ['plug', 'Usando un MCP'], plan: ['check', 'Planificando'], work: ['bolt', 'Trabajando'], think: ['chat', 'Pensando'] };
const ORDER = { waiting: 0, working: 1, idle: 2 };
const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];
const HAIR = ['#2d2438', '#6b4423', '#c9a36b', '#1c1c1c', '#9a9aa6', '#b5523b'];
const PANTS = ['#4a4466', '#3d5a80', '#6b5444', '#56607a'];
const MUG = ['#efeaf6', '#d96a5b', '#5b8dd9', '#f2c14e'];
const hash = (s = '') => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const nameOf = (id) => NAMES[id] || id;
export { NAMES as ASSISTANT_NAMES };

/** Cuánto lleva: «3 min», «1 h 20 min». */
function lasted(iso, now) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60e3));
  return m < 1 ? 'menos de 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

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

/** La persona: pelo, gafas y ropa salen de la sesión, así cada puesto es distinto. */
function Person({ s, c, h }) {
  const skin = SKIN[h % SKIN.length], hair = HAIR[(h >>> 3) % HAIR.length], pants = PANTS[(h >>> 5) % PANTS.length];
  const style = (h >>> 7) % 4, glasses = (h >>> 9) % 3 === 0;
  const hairs = style === 0 ? html`${R(32, 19, 20, 6, '', hair)}${R(32, 19, 6, 14, '', hair)}`
    : style === 1 ? html`${R(32, 19, 20, 6, '', hair)}${R(30, 19, 8, 27, '', hair)}`
    : style === 2 ? html`${R(32, 19, 20, 6, '', hair)}${R(32, 19, 6, 13, '', hair)}${R(27, 17, 7, 7, '', hair)}`
    : html`${R(32, 24, 5, 9, '', hair)}${R(32, 17, 20, 7, '', c)}${R(50, 22, 7, 2, '', c)}`;
  const arm = s.state === 'waiting'
    ? html`${R(44, 44, 14, 5, '', c)}<g class="arm-up">${R(54, 31, 5, 18, '', c)}${R(54, 25, 5, 6, '', skin)}</g>`
    : s.state === 'idle'
      ? html`${R(38, 50, 5, 14, '', c)}${R(38, 62, 14, 4, '', c)}${R(52, 62, 4, 4, '', skin)}`
      : html`<g class="arm">${R(42, 53, 30, 5, '', c)}${R(72, 56, 5, 4, '', skin)}</g>`;
  return html`<g class="person">
    ${R(40, 66, 26, 6, '', pants)}${R(60, 72, 6, 20, '', pants)}${R(59, 91, 11, 4, 'shoe')}
    ${R(28, 42, 20, 28, '', c)}${R(28, 42, 4, 28, 'shade')}${R(37, 38, 6, 5, '', skin)}
    ${R(33, 22, 18, 18, '', skin)}${R(38, 29, 3, 4, 'shade')}${hairs}
    ${R(46, 29, 2, s.state === 'idle' ? 1 : 3, 'eye')}${glasses && html`<g class="glasses">${R(43, 27, 7, 1)}${R(43, 32, 7, 1)}${R(43, 27, 1, 6)}${R(49, 27, 1, 6)}</g>`}
    ${R(46, 35, 3, 1, 'mouth')}${arm}
  </g>`;
}

/** El puesto en píxeles: la sala (ventana de día o de noche según el tema), la mesa, el monitor y la persona. */
function Scene({ s }) {
  const h = hash(s.key);
  const c = markColor(s.assistant);
  const mug = MUG[(h >>> 11) % MUG.length];
  return html`<svg class="scene" viewBox="0 0 160 104" role="img" aria-hidden="true" shape-rendering="crispEdges">
    ${R(0, 0, 160, 67, 'wall')}${R(0, 63, 160, 4, 'baseboard')}${R(0, 67, 160, 37, 'floor')}
    <g class="seams">${R(0, 75, 160, 1)}${R(0, 85, 160, 1)}${R(0, 96, 160, 1)}${R(30, 67, 1, 8)}${R(96, 67, 1, 8)}${R(62, 76, 1, 9)}${R(134, 76, 1, 9)}${R(20, 86, 1, 10)}${R(112, 86, 1, 10)}${R(74, 97, 1, 7)}${R(148, 97, 1, 7)}</g>
    <g class="window">${R(8, 8, 38, 34, 'frame')}${R(10, 10, 34, 30, 'sky')}${R(14, 14, 1, 1, 'star')}${R(22, 20, 1, 1, 'star')}${R(19, 31, 1, 1, 'star')}${R(39, 33, 1, 1, 'star')}${R(31, 16, 1, 1, 'star')}
      ${R(35, 13, 5, 5, 'moon')}${R(13, 30, 10, 3, 'cloud')}${R(15, 28, 5, 2, 'cloud')}${R(29, 33, 8, 2, 'cloud')}${R(26, 10, 2, 30, 'frame')}${R(10, 24, 34, 2, 'frame')}${R(6, 42, 42, 3, 'sill')}</g>
    <g class="poster">${R(64, 10, 20, 24, 'frame')}<rect x="66" y="12" width="16" height="20" fill=${c} opacity=".8" />${R(70, 17, 8, 8, 'poster-mark')}</g>
    <g class="clock"><rect x="145" y="26" width="11" height="11" rx="5.5" class="face" />${R(150, 28, 1, 4, 'hand')}${R(150, 31, 4, 1, 'hand')}</g>
    ${s.state === 'working' && html`<rect class="glow" x="82" y="14" width="68" height="50" rx="10" fill=${c} />`}
    <g class="plant">${R(3, 88, 11, 10, 'pot')}${R(2, 86, 13, 3, 'pot-rim')}${R(7, 72, 3, 14, 'leaf')}${R(3, 76, 4, 3, 'leaf-2')}${R(2, 79, 3, 7, 'leaf')}${R(10, 75, 4, 3, 'leaf-2')}${R(12, 78, 3, 8, 'leaf')}${R(5, 70, 3, 3, 'leaf-2')}</g>
    ${R(56, 95, 100, 3, 'shadow')}
    <g class="chair">${R(16, 44, 9, 28, 'chair-back')}${R(18, 70, 34, 5, 'chair-seat')}${R(33, 75, 4, 14, 'metal')}${R(22, 89, 26, 2, 'metal')}${R(22, 91, 3, 3, 'wheel')}${R(33, 91, 3, 3, 'wheel')}${R(45, 91, 3, 3, 'wheel')}</g>
    <${Person} s=${s} c=${c} h=${h} />
    <g class="desk-art">${R(58, 62, 98, 4, 'top')}${R(58, 66, 98, 2, 'edge')}${R(62, 68, 4, 27, 'leg')}${R(128, 68, 24, 27, 'body')}${R(130, 77, 20, 1, 'line')}${R(130, 86, 20, 1, 'line')}${R(138, 71, 4, 1, 'knob')}${R(138, 80, 4, 1, 'knob')}${R(138, 89, 4, 1, 'knob')}</g>
    ${R(74, 60, 24, 2, 'keyboard')}${R(101, 60, 3, 2, 'keyboard')}
    <g class="monitor">${R(113, 56, 6, 5, 'stand')}${R(107, 60, 18, 2, 'stand')}${R(90, 22, 52, 34, 'bezel')}${R(93, 25, 46, 28, 'screen')}<${Screen} s=${s} c=${c} /></g>
    <g class="mug">${R(144, 55, 6, 7, '', mug)}${R(150, 57, 2, 3, '', mug)}${s.state === 'working' && html`${R(145, 50, 1, 3, 'steam s1')}${R(148, 48, 1, 3, 'steam s2')}`}</g>
    ${s.state === 'waiting' && html`<g class="bubble bubble-wait"><rect x="54" y="3" width="15" height="13" rx="3" /><text x="61.5" y="13" text-anchor="middle">?</text></g>`}
    ${s.state === 'idle' && html`<g class="bubble bubble-idle"><text x="54" y="17">z</text><text x="60" y="11">z</text></g>`}
    ${s.state === 'working' && s.kind === 'think' && html`<g class="bubble bubble-think"><rect x="52" y="5" width="22" height="11" rx="3" /><rect class="d1" x="56" y="10" width="3" height="2" /><rect class="d2" x="61.5" y="10" width="3" height="2" /><rect class="d3" x="67" y="10" width="3" height="2" /></g>`}
  </svg>`;
}

const STATE = { working: ['ok', 'Trabajando'], waiting: ['warn', 'Te espera'], idle: ['', 'En pausa'] };

function Desk({ s, now }) {
  const [icon, verb] = s.state === 'waiting' ? ['alert', 'Te espera'] : s.state === 'idle' ? ['clock', 'En pausa'] : DOING[s.kind] || DOING.work;
  const label = `${nameOf(s.assistant)}: ${s.state === 'waiting' ? `te espera${s.text ? ` (${s.text})` : ''}` : s.state === 'idle' ? 'en pausa' : `${verb.toLowerCase()}${s.target ? ` ${s.target}` : ''}`}`;
  const [tone, stateName] = STATE[s.state] || STATE.idle;
  return html`<article class="desk" data-state=${s.state} data-kind=${s.kind || ''} aria-label=${label}>
    <div class="desk-scene"><${Scene} s=${s} /><span class=${`desk-state ${tone}`}><i />${stateName}</span></div>
    <div class="desk-info">
      <header><${AssistantMark} id=${s.assistant} size=${30} /><div class="grow"><b>${nameOf(s.assistant)}</b><small>${s.issue ? html`<a href=${href('planner', `issue/${s.issue}`)}>${s.issue}</a> · ` : ''}${s.session ? `sesión ${String(s.session).slice(0, 8)}` : 'sesión sin nombre'}</small></div></header>
      <p class="desk-now"><${Icon} name=${icon} size=${15} /><span><b>${s.state === 'waiting' ? s.text || 'Espera tu aprobación o tu respuesta' : s.state === 'idle' ? 'Terminó su turno' : verb}</b>${s.state === 'working' && s.target ? html` <code title=${s.target}>${s.target}</code>` : s.state === 'idle' ? html` <span class="muted">· espera otro mensaje</span>` : ''}</span></p>
      ${s.prompt && html`<blockquote class="desk-prompt" title=${s.prompt}>${s.prompt}</blockquote>`}
      <footer class="desk-meta">
        <span title=${s.fromTicket ? 'Lanzado desde el planner' : `Empezó ${ago(s.started, now)}`}><${Icon} name=${s.fromTicket ? 'board' : 'clock'} size=${13} />${lasted(s.started, now)}</span>
        <span title="Herramientas usadas"><${Icon} name="tool" size=${13} />${s.tools}</span>
        ${s.prompts > 0 && html`<span title="Mensajes tuyos"><${Icon} name="chat" size=${13} />${s.prompts}</span>`}
        <span class="grow" /><span title="Último cambio">${ago(s.since, now)}</span>
      </footer>
    </div>
  </article>`;
}

export function office({ p }) {
  const st = useLoad(() => p.api.get('/activity/live'), [p.id]);
  const [now, setNow] = useState(Date.now());
  // En directo: cada 2,5 s mientras la pestaña está a la vista (el servidor solo lee lo nuevo de los registros).
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') { setNow(Date.now()); void st.reload(); } }, 2500);
    return () => clearInterval(t);
  }, [p.id]);
  const d = st.data;
  const toggle = (on) => attempt(async () => { await p.api.put('/activity/settings', { enabled: on }); await st.reload(); }, on ? 'Registro de actividad activado' : 'Registro de actividad desactivado');
  const sessions = (d?.sessions || []).slice().sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.started.localeCompare(b.started));
  const count = (k) => sessions.filter((s) => s.state === k).length;
  const live = html`<span class="live-chip" title="Se actualiza cada pocos segundos"><i class="live-dot" />En directo</span>`;
  return html`<div class="page wide office-page">
    <${PageHead} title="Oficina" icon="office" desc="Los asistentes de IA trabajando ahora en este proyecto, cada sesión en su puesto.">${live}<${Btn} icon="history" href=${href('activity')}>Ver el registro<//>
      <${Menu} label="Más opciones" icon="more" items=${[d?.enabled === false ? { label: 'Activar el registro de actividad', icon: 'check', run: () => toggle(true) } : { label: 'Desactivar el registro de actividad', icon: 'stop', run: () => toggle(false) }]} /><//>
    ${d?.enabled === false && html`<${Note} kind="warn" title="El registro de actividad está desactivado" actions=${html`<${Btn} size="sm" onClick=${() => toggle(true)}>Activarlo<//>`}>Los asistentes no avisan de lo que hacen, así que aquí solo aparecen las sesiones lanzadas desde el planner.<//>`}
    ${!d ? html`<div class="office-floor"><div class="desks">${[0, 1, 2].map((i) => html`<div key=${i} class="desk skeleton-desk" />`)}</div></div>` : html`
      ${sessions.length > 0 && html`<div class="office-stats" role="status">
        <span class="st-working"><i /><b>${count('working')}</b> trabajando</span><span class=${`st-waiting${count('waiting') ? ' on' : ''}`}><i /><b>${count('waiting')}</b> ${count('waiting') === 1 ? 'te espera' : 'te esperan'}</span><span class="st-idle"><i /><b>${count('idle')}</b> en pausa</span>${d.visitors.length > 0 && html`<span class="st-visit"><i /><b>${d.visitors.length}</b> de visita por el MCP</span>`}
      </div>`}
      <section class="office-floor" aria-label="Puestos">
        ${sessions.length ? html`<div class="desks">${sessions.map((s) => html`<${Desk} key=${s.key} s=${s} now=${now} />`)}</div>`
          : html`<${Empty} icon="bot" title="La oficina está vacía" actions=${html`<${Btn} kind="primary" icon="board" href=${href('planner')}>Trabajar en un ticket<//>`}>Cuando un asistente trabaje en el proyecto, aparecerá aquí en su puesto: qué hace, sobre qué fichero y si te espera. Claude Code, Gemini CLI, Grok Build y OpenCode avisan solos; el resto aparece al lanzarlos desde el planner.<//>`}
      </section>
      ${d.visitors.length > 0 && html`<section class="reception" aria-label="Recepción">
        <h3><${Icon} name="cloud" size=${16} /> Recepción · IA de fuera usando el MCP</h3>
        <ul>${d.visitors.map((v) => html`<li key=${v.client}><${ClientMark} name=${v.client} size=${30} /><div><b>${v.client}</b><small>${plural(v.calls, 'llamada')} en 10 min · última ${ago(v.last, now)} · <code>${v.tool}</code></small></div></li>`)}</ul>
        <a class="small" href=${href('mcp')}>Ver sus llamadas en el registro del MCP</a>
      </section>`}`}
  </div>`;
}
