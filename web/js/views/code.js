// Editor: VS Code dentro del dashboard (el servidor web oficial de VS Code) o el de escritorio.
import { html, useEffect } from '../lib.js';
import { post } from '../api.js';
import { Btn, Empty, Loaded, Log, Note, PageHead, Spinner, attempt, useLoad } from '../ui.js';
import { useFrame, setFrame, dropFrame } from '../frames.js';

const BUSY = { starting: 'Arrancando VS Code…', installing: 'Descargando VS Code (solo la primera vez, unos 10 MB)…' };
export const desktop = (id) => attempt(() => post(`/api/hub/projects/${id}/editor`), 'Abriendo VS Code de escritorio');

export function code({ p }) {
  const st = useLoad(() => p.api.get('/code'), [p.id]), key = `code:${p.id}`, s = st.data;
  const running = s?.state === 'running';
  const slot = useFrame(key, running);
  useEffect(() => { if (running) setFrame(key, { url: s.url, title: 'VS Code', project: p.id }); }, [running, s?.url]);
  // Mientras arranca o descarga, se consulta cada segundo para enseñar el progreso.
  useEffect(() => { if (!BUSY[s?.state]) return undefined; const t = setInterval(() => void st.reload(), 1000); return () => clearInterval(t); }, [s?.state]);
  const start = () => { void p.api.post('/code/start').catch(() => null).then(() => st.reload()); setTimeout(() => void st.reload(), 300); };
  const stop = async () => { dropFrame(key); await attempt(() => p.api.post('/code/stop')); await st.reload(); };
  if (running) return html`<div class="page full framed"><div class="frame-bar"><b>VS Code</b><span class="muted small grow">El de tu equipo, con tus extensiones, en el navegador</span><${Btn} size="sm" kind="ghost" icon="external" onClick=${() => desktop(p.id)}>Abrir el de escritorio<//><${Btn} size="sm" kind="ghost" icon="stop" onClick=${stop}>Cerrar<//></div><div class="frame-slot" ref=${slot} /></div>`;
  return html`<div class="page"><${PageHead} title="Editor" desc="Edita el código sin salir del dashboard, o ábrelo en tu VS Code." />
    <${Loaded} from=${st} rows=${2} height=${120}>${() => html`
      ${BUSY[s.state] ? html`<div class="card"><${Spinner} label=${BUSY[s.state]} />${s.log.length > 0 && html`<${Log} lines=${s.log.map((line) => ({ line }))} />`}</div>`
        : html`<${Empty} vortex title="VS Code en el navegador" actions=${html`<${Btn} kind="primary" icon="play" onClick=${start}>Abrir aquí<//><${Btn} icon="external" onClick=${() => desktop(p.id)}>Abrir VS Code de escritorio<//>`}>Usa el servidor oficial de VS Code (code serve-web)${s.cli ? '' : ', que se descarga la primera vez en la carpeta de Necodemicon de este equipo'}. Solo se puede abrir desde este equipo.<//>`}
      ${s.state === 'error' && html`<${Note} kind="error" title="VS Code no ha arrancado."><${Log} lines=${s.log.map((line) => ({ line }))} /><//>`}`}<//>
  </div>`;
}
