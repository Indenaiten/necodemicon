// Planner: se abre en su propia pestaña. Aquí, un resumen del tablero con el botón para abrirlo y, si se prefiere,
// el tablero incrustado (?aqui=1), con la dirección y el tema sincronizados.
import { html, useEffect } from '../lib.js';
import { Btn, Card, Empty, Loaded, PageHead, Spinner, attempt, useLoad } from '../ui.js';
import { change, href } from '../state.js';
import { frameOf, plannerKey, postToFrame, setFrame, useFrame } from '../frames.js';
import { currentRoute, plannerUrl } from '../router.js';
import { newTicket, pickFolder } from '../dialogs.js';
import { Icon } from '../icons.js';

/** Resumen del tablero: cuántos tickets hay en cada estado y los últimos, con el botón para abrir el planner. */
function Summary({ p, d, sub }) {
  const path = `/${sub.join('/')}`, open = plannerUrl(p.id, p.ws, path);
  const max = Math.max(1, ...d.statuses.map((s) => s.count));
  return html`<div class="page">
    <${PageHead} title="Planner" icon="board" desc="Tickets, sprints, épicas y roadmap. Se abre en su propia pestaña para tener todo el espacio.">
      <${Btn} icon="plus" onClick=${() => newTicket()}>Nuevo ticket<//>
      <${Btn} kind="primary" icon="external" href=${open} target="_blank" rel="noopener">Abrir el planner<//>
    <//>
    <div class="planner-summary">
      <${Card} icon="board" title=${`${d.total} ${d.total === 1 ? 'ticket' : 'tickets'}`} desc=${`${d.todo} por hacer · ${d.doing} en curso · ${d.done} hechos`}>
        <ul class="status-bars">${d.statuses.map((s) => html`<li key=${s.id}><span class="dot" style=${{ background: s.color }} /><span class="name">${s.name}</span><span class="bar"><i style=${{ width: `${(s.count / max) * 100}%`, background: s.color }} /></span><b>${s.count}</b></li>`)}</ul>
      <//>
      <${Card} icon="ticket" title="Últimos tickets" desc=${d.tickets.length ? 'Un clic abre el ticket en el planner' : 'Todavía no hay ninguno'}>
        ${d.tickets.length ? html`<ul class="ticket-list">${d.tickets.slice(0, 8).map((t) => html`<li key=${t.id}><a href=${plannerUrl(p.id, p.ws, `/issue/${t.id}`)} target="_blank" rel="noopener"><span class="dot" style=${{ background: t.color }} /><code>${t.id}</code><span class="grow">${t.title}</span><span class="muted small">${t.status}</span></a></li>`)}</ul>`
          : html`<div class="actions"><${Btn} kind="primary" icon="plus" onClick=${() => newTicket()}>Crear el primero<//></div>`}
      <//>
    </div>
    <p class="muted small planner-here"><${Icon} name="info" size=${14} /> ¿Prefieres verlo dentro del dashboard? <a href=${`${href('planner', sub)}?aqui=1`}>Ábrelo aquí</a>.</p>
  </div>`;
}

function Board({ p, sub }) {
  const key = plannerKey(p.id), path = `/${sub.join('/')}`;
  const st = useLoad(async () => frameOf(key) || p.api.post('/planner/open'), [p.id]);
  const slot = useFrame(key);
  useEffect(() => {
    if (!st.data) return;
    const f = frameOf(key);
    if (!f) setFrame(key, { url: `${st.data.url.replace(/\/$/, '')}${path}?theme=${document.documentElement.dataset.theme}`, title: 'Planner', planner: true, project: p.id, path });
    // Se ha llegado aquí desde un enlace del dashboard: el tablero va a esa página.
    else if (path !== '/' && f.path !== path) { setFrame(key, { path }); postToFrame(key, { go: path }); } else if (path === '/' && f.path && f.path !== '/') history.replaceState(null, '', href('planner', f.path.slice(1)));
  }, [st.data, path]);
  return html`<div class="page full"><div class="frame-slot center" ref=${slot}>${st.error ? html`<${Empty} title="El planner no arranca" actions=${html`<${Btn} icon="refresh" onClick=${st.reload}>Reintentar<//>`}>${st.error.message}<//>` : html`<${Spinner} label="Abriendo el planner…" />`}</div></div>`;
}

export function planner({ route, p }) {
  const st = useLoad(() => p.api.get('/planner'), [p.id]);
  const init = (from) => change((api) => api.post('/planner/init', from ? { from } : {}), from ? 'Tablero importado' : 'Planner creado').then((r) => r && st.reload());
  const imported = async () => { const from = await pickFolder({ title: 'Tablero de Necodemicon 1.x', hint: 'Elige la carpeta que contiene necodemicon.yaml. Se copian sus tickets y sprints; el original no se toca.', action: 'Importar' }); if (from) await attempt(() => init(from)); };
  // Incrustado si se pidió (?aqui=1) o si ya estaba abierto aquí: al navegar dentro del tablero se pierde el ?aqui=1.
  const here = route.query?.get('aqui') === '1' || !!frameOf(plannerKey(p.id)), sub = currentRoute().view === 'planner' ? route.sub : [];
  if (st.data?.initialized) return here ? html`<${Board} key=${p.id} p=${p} sub=${sub} />` : html`<${Summary} p=${p} d=${st.data} sub=${sub} />`;
  return html`<div class="page"><${Loaded} from=${st} rows=${2} height=${180}>${(d) => (d.available
    ? html`<${Empty} title="Este proyecto no tiene planner" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => init()}>Crear el planner<//><${Btn} icon="folder" onClick=${imported}>Importar un tablero 1.x<//>`}>Un tablero con tickets, sprints y épicas guardado como Markdown en <code>.necodemicon/planner</code>. Tú lo ves como un tablero; la IA lo lee y lo actualiza.<//>`
    : html`<${Empty} title="El planner no está compilado">Esta copia de Necodemicon se ejecuta desde el código fuente. En su carpeta, ejecuta <code>npm run setup</code> y vuelve a entrar.<//>`)}<//></div>`;
}
