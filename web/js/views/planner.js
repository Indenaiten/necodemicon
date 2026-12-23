// Planner: el tablero, dentro del dashboard, con la dirección y el tema sincronizados. La barra superior lo abre en su pestaña.
import { html, useEffect } from '../lib.js';
import { Btn, Empty, Loaded, Spinner, attempt, useLoad } from '../ui.js';
import { change, href } from '../state.js';
import { frameOf, plannerKey, postToFrame, setFrame, useFrame } from '../frames.js';
import { currentRoute, navigate } from '../router.js';
import { pickFolder } from '../dialogs.js';

function Board({ p, sub }) {
  const key = plannerKey(p.id), path = `/${sub.join('/')}`;
  const st = useLoad(async () => frameOf(key) || p.api.post('/planner/open'), [p.id]);
  const slot = useFrame(key);
  useEffect(() => {
    if (!st.data) return;
    const f = frameOf(key);
    if (!f) setFrame(key, { url: `${st.data.url.replace(/\/$/, '')}${path}?theme=${document.documentElement.dataset.theme}`, title: 'Planner', planner: true, project: p.id, path });
    // Se ha llegado aquí desde un enlace del dashboard: el tablero va a esa página.
    else if (path !== '/' && f.path !== path) { setFrame(key, { path }); postToFrame(key, { go: path }); } else if (path === '/' && f.path && f.path !== '/') void navigate(href('planner', f.path.slice(1)), { replace: true });
  }, [st.data, path]);
  return html`<div class="page full"><div class="frame-slot center" ref=${slot}>${st.error ? html`<${Empty} title="El planner no arranca" actions=${html`<${Btn} icon="refresh" onClick=${st.reload}>Reintentar<//>`}>${st.error.message}<//>` : html`<${Spinner} label="Abriendo el planner…" />`}</div></div>`;
}

export function planner({ route, p }) {
  const st = useLoad(() => p.api.get('/planner'), [p.id]);
  const init = (from) => change((api) => api.post('/planner/init', from ? { from } : {}), from ? 'Tablero importado' : 'Planner creado').then((r) => r && st.reload());
  const imported = async () => { const from = await pickFolder({ title: 'Tablero de Necodemicon 1.x', hint: 'Elige la carpeta que contiene necodemicon.yaml. Se copian sus tickets y sprints; el original no se toca.', action: 'Importar' }); if (from) await attempt(() => init(from)); };
  if (st.data?.initialized || frameOf(plannerKey(p.id))) return html`<${Board} key=${p.id} p=${p} sub=${currentRoute().view === 'planner' ? route.sub : []} />`;
  return html`<div class="page"><${Loaded} from=${st} rows=${2} height=${180}>${(d) => (d.available
    ? html`<${Empty} title="Este proyecto no tiene planner" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => init()}>Crear el planner<//><${Btn} icon="folder" onClick=${imported}>Importar un tablero 1.x<//>`}>Un tablero con tickets, sprints y épicas guardado como Markdown en <code>planner/</code>. Tú lo ves como un tablero; la IA lo lee y lo actualiza.<//>`
    : html`<${Empty} title="El planner no está compilado">Esta copia de Necodemicon se ejecuta desde el código fuente. En su carpeta, ejecuta <code>npm run setup</code> y vuelve a entrar.<//>`)}<//></div>`;
}
