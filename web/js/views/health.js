// Salud: en qué estado están Necodemicon (en este ordenador) y el proyecto abierto, con el botón que arregla cada cosa.
import { html, useEffect, useState, ago, copy, cx, plural } from '../lib.js';
import { get, post } from '../api.js';
import { Icon, Mage } from '../icons.js';
import { Btn, Card, Loaded, PageHead, Tabs, attempt, toast, useLoad } from '../ui.js';
import { href, project, runFix } from '../state.js';
import { useList } from '../list.js';
import { Missing } from '../blueprint.js';

const LEVEL = { error: ['alert', 'err', 'Errores'], warn: ['alert', 'warn', 'Avisos'], info: ['info', 'muted', 'Para saber'], ok: ['check', 'ok', 'Bien'] };
const ORDER = Object.keys(LEVEL);
const AREA = {
  neco: ['Necodemicon', 'star'], programs: ['Lo que necesita', 'tool'], data: ['Tus datos', 'lock'], projects: ['Proyectos', 'layers'], assistants: ['Asistentes', 'bot'],
  ordenador: ['Este ordenador', 'server'], proyecto: ['Proyecto', 'home'], asistentes: ['Asistentes', 'bot'], runtime: ['Configuración generada', 'refresh'], recursos: ['Recursos', 'puzzle'], mcp: ['Conexiones MCP', 'plug'], componentes: ['Componentes', 'cube'], memoria: ['Memoria', 'memory'],
  planner: ['Planner', 'board'], repos: ['Repositorios', 'repo'], git: ['Git', 'git'], secretos: ['Secretos', 'key'], programas: ['Programas', 'tool'], servicios: ['Servicios', 'server'], evals: ['Evaluaciones', 'flask'], docs: ['Documentación', 'docs'],
};
const nameOf = (a) => AREA[a]?.[0] || a.replace(/^./, (c) => c.toUpperCase());

/** Una comprobación, con su botón o la explicación de cómo arreglarla. */
const Check = ({ c, done }) => html`<li class=${cx('hc', `is-${c.level}`)}><${Icon} name=${LEVEL[c.level][0]} size=${16} class=${LEVEL[c.level][1]} /><div class="grow"><span>${c.message}</span>${c.level !== 'ok' && c.fix && html`<small>${c.fix}</small>`}</div>
  ${c.action && html`<${Btn} size="sm" onClick=${async () => { await runFix(c.action); await done(); }}>${c.action.label}<//>`}</li>`;

/** El resumen grande: cómo está todo, de un vistazo. */
function Summary({ checks, facts, good }) {
  const n = (l) => checks.filter((c) => c.level === l).length, errors = n('error'), warns = n('warn'), state = errors ? 'error' : warns ? 'warn' : 'ok';
  return html`<section class=${cx('hsum', `is-${state}`)} aria-live="polite">
    <${Mage} vortex=${state !== 'ok'} size=${104} />
    <div class="grow"><h2>${state === 'ok' ? good : errors ? `${plural(errors, 'cosa')} no ${errors === 1 ? 'funciona' : 'funcionan'}` : `${plural(warns, 'cosa')} por mirar`}</h2>
      <p>${state === 'ok' ? 'No hay nada que arreglar.' : [errors && warns ? `Y ${plural(warns, 'aviso')}.` : '', errors + warns === 1 ? 'Abajo dice cómo arreglarla.' : 'Cada una dice cómo arreglarla.'].filter(Boolean).join(' ')}</p>
      ${facts && html`<ul class="hfacts">${facts.map(([k, v]) => html`<li key=${k}><small>${k}</small><b>${v}</b></li>`)}</ul>`}</div>
  </section>`;
}

/** Las comprobaciones por apartados, con buscador y filtros. Lo que falla va siempre primero. */
function Checks({ id, checks, done }) {
  const l = useList(`health-${id}`, checks, {
    noun: ['comprobación', 'comprobaciones'], placeholder: 'Buscar', text: (c) => [c.message, c.fix, nameOf(c.area)],
    filters: [{ id: 'level', name: 'Estado', of: (c) => c.level, label: (v) => LEVEL[v][2], order: ORDER, seg: true }, { id: 'area', name: 'Apartado', of: (c) => c.area, label: nameOf, icon: (v) => AREA[v]?.[1] }],
    sorts: [{ id: 'worst', name: 'Lo peor primero' }, { id: 'area', name: 'Apartado' }],
  });
  const rank = (a) => Math.min(...l.list.filter((c) => c.area === a).map((c) => ORDER.indexOf(c.level))), areas = [...new Set(l.list.map((c) => c.area))];
  if (l.sort === 'area') areas.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es')); else areas.sort((a, b) => rank(a) - rank(b));
  return html`${l.bar}${l.empty ? l.none : html`<div class="hgrid">${areas.map((a) => html`<${Card} key=${a} icon=${AREA[a]?.[1] || 'info'} title=${nameOf(a)}><ul class="hchecks">${l.list.filter((c) => c.area === a).sort((x, y) => ORDER.indexOf(x.level) - ORDER.indexOf(y.level)).map((c, i) => html`<${Check} key=${`${i}${c.message}`} c=${c} done=${done} />`)}</ul><//>`)}</div>`}`;
}

/* ---------- Necodemicon ---------- */
const size = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const span = (s) => (s < 90 ? 'hace un momento' : s < 5400 ? `${Math.round(s / 60)} min` : s < 129600 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} días`);
function Disk() {
  const st = useLoad(() => get('/api/hub/health/disk'), []);
  return html`<${Card} icon="folder" title="Lo que ocupa" desc="Los datos de Necodemicon en tu carpeta personal. Tus proyectos van aparte."><${Loaded} from=${st} rows=${3} height=${28}>${(d) => {
    const max = d.items[0]?.size || 1;
    return d.items.length ? html`<ul class="hdisk">${d.items.map((x) => html`<li key=${x.id} title=${x.path}><span>${x.name}</span><i><b style=${`width:${Math.max(1, (x.size / max) * 100)}%`} /></i><small>${size(x.size)}</small></li>`)}</ul>${d.partial && html`<p class="muted small">Hay mucho: es una estimación por lo bajo.</p>`}` : html`<p class="muted">Casi nada todavía.</p>`; }}<//><//>`;
}
function Failures({ list, reload }) {
  if (!list.length) return html`<${Card} icon="activity" title="Fallos recientes" desc="Errores inesperados desde que se abrió."><p class="all-good"><${Icon} name="check" size=${18} />Ninguno</p><//>`;
  return html`<${Card} icon="activity" title="Fallos recientes" desc="Errores inesperados desde que se abrió. No salen de este ordenador." actions=${html`<${Btn} size="sm" kind="ghost" onClick=${async () => { await attempt(() => post('/api/hub/health/clear', {})); await reload(); }}>Olvidarlos<//>`}>
    <ul class="hfail">${list.map((f, i) => html`<li key=${i}><details><summary><b>${f.message}</b><small>${[ago(f.at), f.where, f.times > 1 && `${f.times} veces`].filter(Boolean).join(' · ')}</small></summary><pre class="code"><code>${f.stack}</code></pre></details></li>`)}</ul><//>`;
}
/** Para pegar en un aviso de error: versiones y comprobaciones, sin rutas ni nombres de proyectos. */
const report = (d) => [`Necodemicon ${d.version}${d.source ? ' (código fuente)' : ''} · Node ${d.node} · ${d.platform}`, ...d.checks.filter((c) => c.area !== 'projects' && c.area !== 'data' && c.level !== 'ok').map((c) => `[${c.level}] ${c.message}`), ...d.failures.map((f) => `[fallo] ${f.where}: ${f.message}${f.times > 1 ? ` (×${f.times})` : ''}`)].join('\n');

function Neco() {
  const st = useLoad(() => get('/api/hub/health'), []);
  return html`<${Loaded} from=${st} rows=${3} height=${120}>${(d) => html`
    <${Summary} checks=${d.checks} good="Necodemicon está en forma" facts=${[['Versión', d.version], ['En marcha', span(d.uptime)], ['Memoria', size(d.memory)], ['Node', d.node], ['Puerto', d.port]]} />
    <${Checks} id="neco" checks=${d.checks} done=${st.reload} />
    <div class="hgrid"><${Failures} list=${d.failures} reload=${st.reload} /><${Disk} /></div>
    <div class="toolbar hfoot"><p class="muted small grow">${d.platform} · programa en <span class="mono">${d.program}</span></p><${Btn} size="sm" icon="refresh" onClick=${st.reload}>Comprobar otra vez<//><${Btn} size="sm" icon="copy" title="Versiones y problemas, sin rutas ni nombres de tus proyectos" onClick=${() => copy(report(d)).then(() => toast('Informe copiado'))}>Copiar el informe<//></div>`}<//>`;
}

/* ---------- el proyecto ---------- */
function Project({ p }) {
  const [deep, setDeep] = useState(false);
  const st = useLoad(() => p.api.w.get(`/doctor${deep ? '?deep=1' : ''}`), [p.id, p.ws, deep]);
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  return html`<${Loaded} from=${st} rows=${3} height=${120}>${(list) => html`
    <${Summary} checks=${list} good=${`${p.info?.name || 'El proyecto'} está listo para trabajar`} />
    <${Missing} id=${p.id} after=${st.reload} />
    <${Checks} id=${`p-${p.id}`} checks=${list} done=${st.reload} />
    <div class="toolbar hfoot"><p class="muted small grow">${deep ? 'También se han probado los MCP y los tests de los componentes.' : 'La comprobación a fondo conecta con cada MCP y ejecuta los tests de los componentes.'}</p><${Btn} size="sm" icon="refresh" onClick=${st.reload}>Comprobar otra vez<//>${!deep && html`<${Btn} size="sm" icon="flask" onClick=${() => setDeep(true)}>Comprobar a fondo<//>`}</div>`}<//>`;
}

export function health({ p, route }) {
  const inProject = !!p?.id && route.scope === 'project', tab = inProject && route.sub[0] !== 'necodemicon' ? 'project' : 'neco';
  return html`<div class="page wide"><${PageHead} title="Salud" icon="heart" desc=${tab === 'neco' ? 'En qué estado está Necodemicon en este ordenador.' : 'Lo que este proyecto necesita para funcionar aquí.'} />
    ${inProject && html`<${Tabs} value=${tab} href=${(id) => href('health', id === 'neco' ? 'necodemicon' : '')} tabs=${[{ id: 'project', name: 'Este proyecto', icon: 'home' }, { id: 'neco', name: 'Necodemicon', icon: 'star' }]} />`}
    <div class="stack">${tab === 'neco' ? html`<${Neco} />` : html`<${Project} p=${p} />`}</div></div>`;
}
