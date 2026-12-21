// Servicios del proyecto con Docker (base de datos, caché, correo de pruebas…): arrancar, parar y ver sus registros.
import { html, useEffect } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Copy, Dialog, Empty, Loaded, Log, Menu, Note, PageHead, Tag, attempt, confirm, open, runDialog, useLoad } from '../ui.js';
import { href } from '../state.js';

const STATE = { running: ['ok', 'en marcha'], exited: ['', 'parado'], stopped: ['', 'parado'], created: ['', 'creado'], restarting: ['warn', 'reiniciando'], paused: ['warn', 'en pausa'], dead: ['danger', 'caído'] };
const run = (p, name, action, title) => runDialog({ title, icon: 'server', autoClose: action !== 'add', run: (onLine) => p.api.stream(`/services/${enc(name)}/${action}`, {}, onLine) });

function Logs({ p, name, close }) {
  const st = useLoad(() => p.api.get(`/services/${enc(name)}/logs`), []);
  return html`<${Dialog} title=${`Registros de ${name}`} icon="scroll" width=${860} onClose=${() => close()} foot=${html`<span class="grow" /><${Btn} icon="refresh" onClick=${st.reload}>Actualizar<//>`}><${Loaded} from=${st} rows=${1} height=${300}>${(d) => html`<${Log} class="tall" lines=${d.log.split('\n').map((line) => ({ line }))} />`}<//><//>`;
}
function Catalog({ p, have, close }) {
  const st = useLoad(() => p.api.get('/services'), []);
  return html`<${Dialog} title="Añadir un servicio" icon="server" width=${640} onClose=${() => close()}>
    <p class="intro">Se añade al docker-compose del proyecto y se arranca. Las contraseñas van a Secretos, nunca al repositorio.</p>
    <${Loaded} from=${st} rows=${4} height=${50}>${(d) => html`<ul class="rows">${d.catalog.map((s) => html`<li key=${s.name}><${Icon} name="server" /><div class="grow"><b>${s.name}</b><small>${s.description}</small><code>${s.image}</code></div>${have.includes(s.name) ? html`<${Tag} kind="ok" icon="check">añadido<//>` : html`<${Btn} size="sm" kind="primary" onClick=${async () => { close(true); await run(p, s.name, 'add', `Añadir ${s.name}`); }}>Añadir<//>`}</li>`)}</ul>`}<//>
  <//>`;
}

export function services({ p }) {
  const st = useLoad(() => p.api.get('/services'), [p.id]);
  const again = () => st.reload();
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void again(); }, 8000); return () => clearInterval(t); }, []);
  const add = async () => { await open(Catalog, { p, have: st.data.services.map((s) => s.name) }); await again(); };
  return html`<div class="page wide">
    <${PageHead} title="Servicios" desc="Lo que el proyecto necesita para funcionar en tu equipo: bases de datos, colas, correo de pruebas… Con Docker.">
      ${st.data?.docker && st.data.services.length > 0 && html`<${Btn} kind="primary" icon="plus" onClick=${add}>Añadir servicio<//>`}
    <//>
    <${Loaded} from=${st} rows=${3} height=${90}>${(d) => html`
      ${!d.docker && html`<${Note} kind="warn" title="Docker no está disponible." actions=${html`<a class="btn btn-sm" href="https://docs.docker.com/get-docker/" target="_blank" rel="noopener"><span>Instalar Docker</span></a><${Btn} size="sm" icon="refresh" onClick=${again}>Comprobar<//>`}>Instala Docker Desktop (o arráncalo si ya lo tienes) para levantar los servicios.<//>`}
      ${!d.services.length ? html`<${Empty} title="Sin servicios" actions=${d.docker && html`<${Btn} kind="primary" icon="plus" onClick=${add}>Añadir servicio<//>`}>PostgreSQL, Redis, MySQL, MongoDB, un servidor de correo de pruebas… Con un clic, y la IA sabe cómo conectarse.<//>` : html`<div class="repo-grid">${d.services.map((s) => { const [kind, label] = STATE[s.state] || ['', s.state]; const on = s.state === 'running'; return html`<article key=${s.name} class="card repo">
        <header><span class="page-icon"><${Icon} name="server" size=${18} /></span><div class="grow"><h2>${s.name}</h2><small class="mono">${s.image}</small></div><${Tag} kind=${s.health === 'unhealthy' ? 'danger' : kind}>${s.health && on ? `${label} · ${s.health === 'healthy' ? 'sano' : s.health}` : label}<//>
          <${Menu} title=${`Opciones de ${s.name}`} items=${[{ label: 'Ver los registros', icon: 'scroll', run: () => { void open(Logs, { p, name: s.name }); } }, '-', { label: 'Quitar del proyecto', icon: 'trash', danger: true, run: async () => { if (await confirm({ title: `¿Quitar ${s.name}?`, text: 'Se para y se elimina el contenedor. Los datos guardados en volúmenes se conservan.', yes: 'Quitar', danger: true })) { await attempt(() => p.api.del(`/services/${enc(s.name)}`), 'Servicio quitado'); await again(); } } }]} /></header>
        ${s.description && html`<p class="muted small">${s.description}</p>`}
        ${s.ports.length > 0 && html`<div class="facts">${s.ports.map((x) => html`<${Tag} key=${x} icon="link">${x}<//>`)}</div>`}
        ${s.connection && html`<div class="command"><code>${s.connection}</code><${Copy} text=${s.connection} label="Copiar la conexión" /></div>`}
        ${s.missing?.length > 0 && html`<p class="small warn"><${Icon} name="key" size=${14} /> Falta ${s.missing.join(', ')}: <a href=${href('secrets')}>guárdalo en Secretos</a></p>`}
        <footer>${on ? html`<${Btn} size="sm" icon="stop" onClick=${async () => { await run(p, s.name, 'stop', `Parar ${s.name}`); await again(); }}>Parar<//>` : html`<${Btn} size="sm" kind="primary" icon="play" disabled=${!d.docker} onClick=${async () => { await run(p, s.name, 'up', `Arrancar ${s.name}`); await again(); }}>Arrancar<//>`}<${Btn} size="sm" kind="ghost" icon="scroll" onClick=${() => open(Logs, { p, name: s.name })}>Registros<//></footer>
      </article>`; })}</div>`}`}<//>
  </div>`;
}
