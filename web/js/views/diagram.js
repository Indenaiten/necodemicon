// Un diagrama en su propia pestaña: draw.io a pantalla completa, con el paso de vuelta al dashboard.
import { html, useEffect, useRef, useState } from '../lib.js';
import { Icon } from '../icons.js';
import { Btn, Empty, Tag } from '../ui.js';
import { hub, href } from '../state.js';
import { DRAWIO_ONLINE, Drawio, nameOf } from '../drawio.js';

export function diagram({ p, route }) {
  const path = route.sub.join('/'), ctl = useRef(), [state, setState] = useState({ path, modified: false }), { data } = hub.use();
  useEffect(() => { document.title = `${state.modified ? '• ' : ''}${nameOf(state.path)} · ${p.info?.name || 'Necodemicon'}`; }, [state, p.info]);
  // Al guardarlo por primera vez pasa de .drawio a .drawio.svg: la dirección va detrás, para poder recargar.
  useEffect(() => { if (state.path !== path) history.replaceState(null, '', href('diagram', state.path)); }, [state.path]);
  if (!path) return html`<div class="page"><${Empty} icon="diagram" title="Elige un diagrama" actions=${html`<${Btn} kind="primary" href=${href('media', 'diagramas')}>Ver los diagramas<//>`}>Están en Medios, en la pestaña Diagramas.<//></div>`;
  const back = async () => { if (await ctl.current.leave(true)) location.assign(href('media', 'diagramas', `ver=${encodeURIComponent(state.path)}`)); };
  return html`<div class="drawio-page">
    <div class="drawio-bar"><${Icon} name="diagram" size=${17} /><b>${nameOf(state.path)}</b><small class="muted mono">${state.path}</small>${state.modified && html`<${Tag} kind="warn">sin guardar<//>`}<span class="grow" />
      <${Btn} size="sm" icon="media" title="Lo que tengas a medias se viene contigo" onClick=${back}>Abrir en Necodemicon<//></div>
    ${data && html`<${Drawio} p=${p} path=${path} server=${data.settings?.drawioUrl || DRAWIO_ONLINE} ctl=${ctl} onState=${setState} />`}
  </div>`;
}
