// Oficina: los asistentes de IA trabajando ahora en el proyecto, cada sesión en su puesto. Sale de lo que apuntan
// sus hooks (ver src/activity.js) y de las IA de fuera que usan el MCP. Se actualiza cada pocos segundos.
import { html, useEffect, useState, ago, plural } from '../lib.js';
import { AssistantMark, ClientMark, Icon, markColor } from '../icons.js';
import { Btn, Empty, Menu, Note, PageHead, Tag, attempt, useLoad } from '../ui.js';
import { href } from '../state.js';

const NAMES = { claude: 'Claude Code', opencode: 'OpenCode', codex: 'Codex', gemini: 'Gemini CLI', qwen: 'Qwen Code', copilot: 'GitHub Copilot', grok: 'Grok Build', kilo: 'Kilo Code', kiro: 'Kiro', kimi: 'Kimi Code', vibe: 'Mistral Vibe', muse: 'Muse Code', openharness: 'OpenHarness' };
const DOING = { write: ['edit', 'Escribiendo'], read: ['eye', 'Leyendo'], run: ['terminal', 'Ejecutando'], web: ['external', 'Consultando la web'], delegate: ['agents', 'Delegando en un subagente'], mcp: ['plug', 'Usando un MCP'], plan: ['check', 'Planificando'], work: ['bolt', 'Trabajando'], think: ['chat', 'Pensando'] };
const ORDER = { waiting: 0, working: 1, idle: 2 };
const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];
const HAIR = ['#2d2438', '#6b4423', '#c9a36b', '#1c1c1c', '#9a9aa6', '#b5523b'];
const hash = (s = '') => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const nameOf = (id) => NAMES[id] || id;
export { NAMES as ASSISTANT_NAMES };

/** La escena de un puesto en píxeles: la persona, la mesa y la pantalla, animadas según lo que hace. */
function Scene({ s }) {
  const h = hash(s.key);
  const shirt = markColor(s.assistant);
  const skin = SKIN[h % SKIN.length];
  const hair = HAIR[(h >> 3) % HAIR.length];
  const deco = (h >> 6) % 3;
  return html`<svg class="scene" viewBox="0 0 160 104" role="img" aria-hidden="true" shape-rendering="crispEdges">
    <rect class="scene-floor" x="0" y="96" width="160" height="8" />
    <g class="chair"><rect x="20" y="46" width="7" height="30" /><rect x="20" y="70" width="34" height="5" /><rect x="35" y="75" width="4" height="18" /><rect x="25" y="92" width="24" height="3" /></g>
    <g class="person">
      <rect x="43" y="70" width="22" height="6" fill="#3b3550" /><rect x="60" y="70" width="6" height="22" fill="#3b3550" /><rect x="60" y="91" width="10" height="4" fill="#1d1a26" />
      <rect class="torso" x="32" y="45" width="19" height="27" fill=${shirt} />
      <rect x="35" y="24" width="18" height="18" fill=${skin} />
      <rect x="33" y="21" width="21" height="7" fill=${hair} /><rect x="33" y="21" width="6" height="15" fill=${hair} />
      <rect class="eye" x="48" y="31" width="3" height="3" fill="#1b1524" />
      <rect class="arm" x="46" y="55" width="31" height="5" fill=${shirt} /><rect class="arm" x="76" y="55" width="5" height="5" fill=${skin} />
    </g>
    <rect class="desk-top" x="58" y="64" width="96" height="6" /><rect class="desk-leg" x="64" y="70" width="5" height="26" /><rect class="desk-leg" x="144" y="70" width="5" height="26" />
    <rect class="keyboard" x="74" y="61" width="24" height="3" />
    <g class="monitor"><rect class="stand" x="118" y="52" width="6" height="12" /><rect class="stand" x="110" y="62" width="22" height="2" />
      <rect class="screen" x="96" y="18" width="50" height="36" rx="2" />
      <g class="screen-content">
        <rect class="line l1" x="101" y="24" width="26" height="3" /><rect class="line l2" x="101" y="30" width="36" height="3" /><rect class="line l3" x="105" y="36" width="22" height="3" /><rect class="line l4" x="101" y="42" width="30" height="3" />
        <rect class="cursor" x="101" y="47" width="5" height="3" />
      </g>
    </g>
    ${deco === 0 ? html`<g class="deco"><rect x="134" y="56" width="7" height="8" fill="#e8e4f0" /><rect x="141" y="58" width="2" height="4" fill="#e8e4f0" /></g>`
      : deco === 1 ? html`<g class="deco"><rect x="136" y="57" width="9" height="7" fill="#b5674d" /><rect x="135" y="49" width="4" height="8" fill="#4caf6e" /><rect x="140" y="46" width="4" height="11" fill="#5ec27e" /></g>`
      : html`<g class="deco"><rect x="134" y="58" width="12" height="2" fill="#8b9dff" /><rect x="134" y="60" width="12" height="2" fill="#d97757" /><rect x="134" y="62" width="12" height="2" fill="#5ee87a" /></g>`}
    ${s.state === 'waiting' && html`<g class="bubble bubble-wait"><rect x="50" y="2" width="16" height="14" rx="3" /><text x="58" y="13" text-anchor="middle">?</text></g>`}
    ${s.state === 'idle' && html`<g class="bubble bubble-idle"><text x="56" y="16">z</text><text x="62" y="10">z</text></g>`}
    ${s.state === 'working' && s.kind === 'think' && html`<g class="bubble bubble-think"><rect x="50" y="4" width="22" height="11" rx="3" /><rect class="d1" x="54" y="9" width="3" height="2" /><rect class="d2" x="59.5" y="9" width="3" height="2" /><rect class="d3" x="65" y="9" width="3" height="2" /></g>`}
  </svg>`;
}

function Desk({ s, now }) {
  const [icon, verb] = s.state === 'waiting' ? ['alert', 'Te espera'] : s.state === 'idle' ? ['clock', 'En pausa'] : DOING[s.kind] || DOING.work;
  const label = `${nameOf(s.assistant)}: ${s.state === 'waiting' ? `te espera${s.text ? ` (${s.text})` : ''}` : s.state === 'idle' ? 'en pausa' : `${verb.toLowerCase()}${s.target ? ` ${s.target}` : ''}`}`;
  return html`<article class="desk" data-state=${s.state} data-kind=${s.kind || ''} aria-label=${label}>
    <${Scene} s=${s} />
    <div class="desk-info">
      <header><${AssistantMark} id=${s.assistant} size=${26} /><div class="grow"><b>${nameOf(s.assistant)}</b><small>${s.issue ? html`<a href=${href('planner', `issue/${s.issue}`)}>${s.issue}</a> · ` : ''}${s.session ? `sesión ${String(s.session).slice(0, 8)}` : 'sesión sin nombre'}</small></div>
        <${Tag} kind=${s.state === 'waiting' ? 'warn' : s.state === 'working' ? 'ok' : ''}>${s.state === 'waiting' ? 'te espera' : s.state === 'working' ? 'trabajando' : 'en pausa'}<//></header>
      <p class="desk-action"><${Icon} name=${icon} size=${15} /><span>${s.state === 'waiting' ? s.text || 'Espera tu aprobación o tu respuesta' : s.state === 'idle' ? 'Terminó su turno: espera otro mensaje' : verb}${s.state === 'working' && s.target ? html` <code title=${s.target}>${s.target}</code>` : ''}</span></p>
      ${s.prompt && html`<p class="desk-prompt" title=${s.prompt}>«${s.prompt}»</p>`}
      <footer>${s.fromTicket ? 'Lanzado desde el planner' : `Desde ${ago(s.started, now)}`} · ${plural(s.tools, 'herramienta')}${s.prompts ? ` · ${plural(s.prompts, 'mensaje')}` : ''} · último cambio ${ago(s.since, now)}</footer>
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
    <${PageHead} title="Oficina" desc="Los asistentes de IA trabajando ahora en este proyecto, cada sesión en su puesto.">${live}<${Btn} icon="history" href=${href('activity')}>Ver el registro<//>
      <${Menu} label="Más opciones" icon="more" items=${[d?.enabled === false ? { label: 'Activar el registro de actividad', icon: 'check', run: () => toggle(true) } : { label: 'Desactivar el registro de actividad', icon: 'stop', run: () => toggle(false) }]} /><//>
    ${d?.enabled === false && html`<${Note} kind="warn" title="El registro de actividad está desactivado" actions=${html`<${Btn} size="sm" onClick=${() => toggle(true)}>Activarlo<//>`}>Los asistentes no avisan de lo que hacen, así que aquí solo aparecen las sesiones lanzadas desde el planner.<//>`}
    ${!d ? html`<div class="office-floor"><div class="desks">${[0, 1, 2].map((i) => html`<div key=${i} class="desk skeleton-desk" />`)}</div></div>` : html`
      ${sessions.length > 0 && html`<div class="office-stats" role="status">
        <span><b>${count('working')}</b> trabajando</span><span class=${count('waiting') ? 'warn' : ''}><b>${count('waiting')}</b> ${count('waiting') === 1 ? 'te espera' : 'te esperan'}</span><span><b>${count('idle')}</b> en pausa</span>${d.visitors.length > 0 && html`<span><b>${d.visitors.length}</b> de visita por el MCP</span>`}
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
