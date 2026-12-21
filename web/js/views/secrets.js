// Secretos: contraseñas y claves cifradas en este equipo. Nunca se enseñan ni se suben a git.
import { html, ago } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Dialog, Empty, Loaded, Menu, Note, PageHead, Tag, attempt, confirm, open, toast, useLoad } from '../ui.js';
import { change } from '../state.js';
import { secretForm } from '../dialogs.js';

function Found({ list, close }) {
  return html`<${Dialog} title="Posibles secretos en los cambios" icon="alert" width=${620} onClose=${() => close()}>
    <p class="intro">Revisa estas líneas antes de hacer commit. Si son claves de verdad, guárdalas aquí y cítalas como <code>{{secret:NOMBRE}}</code>.</p>
    <ul class="rows">${list.map((x, i) => html`<li key=${i}><${Icon} name="alert" class="warn" /><div class="grow"><b class="mono">${x.file}:${x.line}</b><small>${x.kind}</small></div></li>`)}</ul>
  <//>`;
}

export function secrets({ p }) {
  const st = useLoad(() => p.api.get('/secrets'), [p.id, p.version]);
  const save = async (preset) => { if (await secretForm(preset)) await st.reload(); };
  const drop = async (s) => { if (await confirm({ title: `¿Eliminar ${s.name}?`, text: s.scope === 'global' ? 'Se elimina de todos tus proyectos de este equipo.' : 'Lo que lo use dejará de funcionar hasta que lo vuelvas a guardar.', yes: 'Eliminar', danger: true }) && await change((api) => api.del(`/secrets/${enc(s.name)}${s.scope === 'global' ? '?global=1' : ''}`), 'Secreto eliminado')) await st.reload(); };
  const scan = () => attempt(async () => { const list = await p.api.post('/secrets/scan'); if (list.length) void open(Found, { list }); else toast('No se ve ningún secreto en lo preparado para el commit'); });
  return html`<div class="page">
    <${PageHead} title="Secretos" desc="Contraseñas y claves, cifradas en este equipo. Los asistentes y los servicios las usan sin verlas, y nunca acaban en git.">
      <${Btn} icon="search" title="Busca claves en lo preparado para el próximo commit" onClick=${scan}>Revisar el commit<//>${st.data?.items.length > 0 && html`<${Btn} kind="primary" icon="plus" onClick=${() => save()}>Nuevo secreto<//>`}
    <//>
    <${Loaded} from=${st} rows=${3} height=${60}>${(d) => html`
      ${d.missing.length > 0 && html`<${Card} icon="alert" title="Faltan" desc="Los piden las conexiones o los servicios del proyecto."><ul class="rows">${d.missing.map((m) => html`<li key=${m.name + m.usedBy}><${Icon} name="key" class="warn" /><div class="grow"><b class="mono">${m.name}</b><small>Lo usa ${m.usedBy}</small></div><${Btn} size="sm" kind="primary" onClick=${() => save({ name: m.name })}>Guardar<//></li>`)}</ul><//>`}
      ${d.unprotected.length > 0 && html`<${Note} kind="warn" title="Los commits no se revisan." actions=${html`<${Btn} size="sm" kind="primary" onClick=${async () => { if (await change((api) => api.post('/secrets/protect'), 'Cada commit se revisa antes de guardarse')) await st.reload(); }}>Protegerlos<//>`}>Instala un hook de git que frena el commit si lleva una clave por error, en ${d.unprotected.join(', ')}.<//>`}
      ${!d.items.length ? html`<${Empty} icon="key" title="Ningún secreto guardado" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => save()}>Nuevo secreto<//>`}>Guarda aquí los tokens y contraseñas que usen las conexiones MCP o los servicios, y cítalos como <code>{{secret:NOMBRE}}</code>.<//>`
        : html`<${Card} icon="key" title="Guardados"><ul class="rows">${d.items.map((s) => html`<li key=${s.scope + s.name}><${Icon} name="lock" /><div class="grow"><b class="mono">${s.name}</b><small>${s.description || 'Sin descripción'}${s.updated ? ` · ${ago(s.updated)}` : ''}</small></div><${Tag} kind=${s.scope === 'global' ? 'accent' : ''}>${s.scope === 'global' ? 'todos los proyectos' : 'este proyecto'}<//>
          <${Btn} size="sm" onClick=${() => save({ name: s.name, description: s.description, scope: s.scope })}>Cambiar<//><${Menu} title=${`Opciones de ${s.name}`} items=${[{ label: 'Copiar la cita', hint: `{{secret:${s.name}}}`, icon: 'copy', run: () => navigator.clipboard.writeText(`{{secret:${s.name}}}`).then(() => toast('Copiado')) }, '-', { label: 'Eliminar', icon: 'trash', danger: true, run: () => drop(s) }]} /></li>`)}</ul><//>`}`}<//>
  </div>`;
}
