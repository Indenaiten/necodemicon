// Secretos: contraseñas y claves que usan los MCP, los servicios y los scripts sin que nadie (tampoco la IA) vea su valor.
// El proyecto elige dónde se guardan: en este ordenador (Necodemicon), cifrados en el repositorio (SOPS + age) para
// compartirlos con el equipo, en pass/gopass, en Infisical o en OpenBao. Los globales siempre van en este ordenador.
import { html, ago, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Copy, Dialog, Empty, Loaded, Menu, Note, PageHead, Tag, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { change } from '../state.js';
import { secretForm } from '../dialogs.js';
import { byDate, byName, useList } from '../list.js';

const ICON = { necodemicon: 'lock', sops: 'git', pass: 'key', infisical: 'shield', openbao: 'shield' };

function Found({ list, close }) {
  return html`<${Dialog} title="Posibles secretos en los cambios" icon="alert" width=${620} onClose=${() => close()}>
    <p class="intro">Revisa estas líneas antes de hacer commit. Si son claves de verdad, guárdalas aquí y cítalas como <code>{{secret:NOMBRE}}</code>.</p>
    <ul class="rows">${list.map((x, i) => html`<li key=${i}><${Icon} name="alert" class="warn" /><div class="grow"><b class="mono">${x.file}:${x.line}</b><small>${x.kind}</small></div></li>`)}</ul>
  <//>`;
}

/** Elegir dónde se guardan los del proyecto (y llevarse los que ya hay). */
const chooseBackend = (p, d, count) => form({
  title: 'Dónde se guardan los secretos', icon: 'key', submit: 'Usar este', width: 640,
  intro: 'Lo elige el proyecto (se apunta en su configuración), así que vale para todo el equipo. Los secretos «de todos tus proyectos» se quedan siempre en este ordenador.',
  fields: (v) => {
    const b = d.backends.find((x) => x.id === (v.backend || d.status.backend)) || d.backends[0];
    return [
      { name: 'backend', label: 'Almacén', type: 'choice', value: d.status.backend, options: d.backends.map((x) => ({ value: x.id, label: x.name, hint: x.about, icon: ICON[x.id] })) },
      ...b.fields.map((f) => ({ ...f, value: d.status.backend === b.id ? d.status[f.name] ?? f.value : f.value })),
      b.id !== d.status.backend && count > 0 && { name: 'migrate', label: count === 1 ? 'Llevarme el secreto que ya hay' : `Llevarme los ${count} secretos que ya hay`, type: 'checkbox', value: true, hint: `Se copian de un almacén al otro sin pasar por esta página.${d.status.backend === 'necodemicon' ? ' Después se borran de este ordenador.' : ` En ${d.status.name} se quedan como están.`}` },
    ];
  },
  extra: (v) => { const b = d.backends.find((x) => x.id === (v.backend || d.status.backend)); return b?.tools.length ? html`<small class="muted">Necesita ${b.tools.join(' y ')}: <a href="/services/catalogo">Herramientas</a></small>` : null; },
  onSubmit: async (v) => {
    const r = await p.api.put('/secret-store', v);
    toast(r.moved ? `Listo: ${plural(r.moved, 'secreto copiado', 'secretos copiados')}` : 'Listo');
    return r;
  },
});

function People({ p, status, reload }) {
  const add = () => form({ title: 'Dar acceso a una persona', icon: 'users', submit: 'Dar acceso', intro: 'Pídele su clave pública age (la ve en esta misma página, en su equipo). El fichero se vuelve a cifrar para que pueda abrirlo; súbelo a git para que le llegue.',
    fields: [{ name: 'key', label: 'Su clave pública', required: true, mono: true, placeholder: 'age1…' }],
    onSubmit: async (v) => { await p.api.post('/secret-store/people', { add: v.key }); await reload(); toast('Ya puede abrirlos (cuando le llegue el commit)'); } });
  const drop = async (k) => { if (await confirm({ title: '¿Quitarle el acceso?', text: 'El fichero se vuelve a cifrar sin su clave. Ojo: lo que ya pudo ver sigue sabiéndolo; cambia esas contraseñas si hace falta.', yes: 'Quitar', danger: true })) { await attempt(() => p.api.post('/secret-store/people', { remove: k }), 'Acceso quitado'); await reload(); } };
  const makeKey = () => attempt(async () => { await p.api.post('/secret-store/key'); await reload(); }, 'Clave creada: pásale la pública a quien ya tenga acceso');
  return html`<div class="sec-people">
    <div class="sec-me"><small class="muted">Tu clave pública (compártela para que te den acceso)</small>${status.publicKey ? html`<div class="command"><code>${status.publicKey}</code><${Copy} text=${status.publicKey} label="Copiar tu clave pública" /></div>` : html`<div class="sec-nokey"><small>Todavía no tienes. Se crea en tu equipo y la privada no sale de él.</small><${Btn} size="sm" kind="primary" icon="key" onClick=${makeKey}>Crear mi clave<//></div>`}</div>
    <div class="sec-people-head"><b>Pueden abrirlos</b><span class="count">${status.recipients.length}</span><span class="grow" /><${Btn} size="sm" icon="plus" onClick=${add}>Dar acceso<//></div>
    <ul class="rows">${status.recipients.map((k) => html`<li key=${k}><${Icon} name="user" /><div class="grow"><code class="sec-key">${k}</code>${k === status.publicKey && html`<small>Tú</small>`}</div>${status.recipients.length > 1 && html`<button type="button" class="icon-btn sm" title="Quitarle el acceso" onClick=${() => drop(k)}><${Icon} name="trash" size=${14} /></button>`}</li>`)}</ul>
  </div>`;
}

function Where({ p, count, onChanged }) {
  const st = useLoad(() => p.api.get('/secret-store'), [p.id]);
  const change$ = async (d) => { if (await chooseBackend(p, d, count)) { await st.reload(); await onChanged(); } };
  return html`<${Loaded} from=${st} rows=${1} height=${84}>${(d) => { const s = d.status; return html`<${Card} icon=${ICON[s.backend] || 'lock'} title=${`Se guardan en ${s.name}`} desc=${d.backends.find((b) => b.id === s.backend)?.about}
    actions=${html`<${Btn} size="sm" onClick=${() => change$(d)}>Cambiar<//>`}>
    <p class=${`sec-status ${s.ok ? 'ok' : 'warn'}`} role="status"><${Icon} name=${s.ok ? 'check' : 'alert'} size=${14} />${s.message}${!s.ok && s.tool && html` · <a href="/services/catalogo">Instalar</a>`}${!s.ok && html` <button type="button" class="link-btn" onClick=${st.reload}>Volver a comprobar</button>`}</p>
    ${s.backend === 'sops' && html`<${People} p=${p} status=${s} reload=${st.reload} />`}
  <//>`; }}<//>`;
}

const LIST = {
  noun: ['secreto', 'secretos'], placeholder: 'Buscar por nombre o descripción', text: (s) => [s.name, s.description],
  filters: [{ id: 'scope', name: 'Para quién', seg: true, of: (s) => s.scope, order: ['project', 'global'], label: (v) => (v === 'global' ? 'Todos los proyectos' : 'Este proyecto') }],
  sorts: [{ id: 'name', name: 'Nombre', cmp: byName() }, { id: 'date', name: 'Últimos cambiados', cmp: byDate((s) => s.updated) }],
};
export function secrets({ p }) {
  const st = useLoad(() => p.api.get('/secrets'), [p.id, p.version]), l = useList('secrets', st.data?.items, LIST);
  const where = useLoad(() => p.api.get('/secret-store'), [p.id]);
  const backendName = where.data?.status.backend !== 'necodemicon' ? where.data?.status.name : null;
  const save = async (preset) => { if (await secretForm({ ...preset, where: backendName })) await st.reload(); };
  const drop = async (s) => { if (await confirm({ title: `¿Eliminar ${s.name}?`, text: s.scope === 'global' ? 'Se elimina de todos tus proyectos de este ordenador.' : `Lo que lo use dejará de funcionar hasta que lo vuelvas a guardar.${s.backend ? ` Se borra de ${backendName}.` : ''}`, yes: 'Eliminar', danger: true }) && await change((api) => api.del(`/secrets/${enc(s.name)}${s.scope === 'global' ? '?global=1' : ''}`), 'Secreto eliminado')) await st.reload(); };
  const scan = () => attempt(async () => { const list = await p.api.post('/secrets/scan'); if (list.length) void open(Found, { list }); else toast('No se ve ningún secreto en lo preparado para el commit'); });
  const projectCount = (st.data?.items || []).filter((s) => s.scope === 'project').length;
  return html`<div class="page wide">
    <${PageHead} title="Secretos" icon="key" desc="Contraseñas y claves que usan las conexiones MCP, los servicios y los scripts. Ni la IA ni el dashboard ven su valor, y nunca acaban en git sin cifrar.">
      <${Btn} icon="search" title="Busca claves en lo preparado para el próximo commit" onClick=${scan}>Revisar el commit<//>${st.data?.items.length > 0 && html`<${Btn} kind="primary" icon="plus" onClick=${() => save()}>Nuevo secreto<//>`}
    <//>
    <div class=${st.data?.missing.length ? 'halves' : 'stack'}><${Where} p=${p} count=${projectCount} onChanged=${async () => { await where.reload(); await st.reload(); }} />
      ${st.data?.missing.length > 0 && html`<${Card} icon="alert" title="Faltan" desc="Los piden las conexiones o los servicios del proyecto."><ul class="rows">${st.data.missing.map((m) => html`<li key=${m.name + m.usedBy}><${Icon} name="key" class="warn" /><div class="grow"><b class="mono">${m.name}</b><small>Lo usa ${m.usedBy}</small></div><${Btn} size="sm" kind="primary" onClick=${() => save({ name: m.name })}>Guardar<//></li>`)}</ul><//>`}</div>
    <${Loaded} from=${st} rows=${3} height=${60}>${(d) => html`
      ${d.unprotected.length > 0 && html`<${Note} kind="warn" title="Los commits no se revisan." actions=${html`<${Btn} size="sm" kind="primary" onClick=${async () => { if (await change((api) => api.post('/secrets/protect'), 'Cada commit se revisa antes de guardarse')) await st.reload(); }}>Protegerlos<//>`}>Instala un hook de git que frena el commit si lleva una clave por error, en ${d.unprotected.join(', ')}.<//>`}
      ${!d.items.length ? html`<${Empty} icon="key" title="Ningún secreto guardado" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => save()}>Nuevo secreto<//>`}>Guarda aquí los tokens y contraseñas que usen las conexiones MCP, los servicios o los scripts, y cítalos como <code>{{secret:NOMBRE}}</code> (o <code>${'${NOMBRE}'}</code> en un compose).<//>`
        : html`${l.bar}${l.empty && l.none}<ul class="rows boxed" hidden=${l.empty}>${l.list.map((s) => html`<li key=${s.scope + s.name}><${Icon} name="lock" /><div class="grow"><b class="mono">${s.name}</b><small>${s.description || (s.backend ? `En ${backendName}` : 'Sin descripción')}${s.updated ? ` · ${ago(s.updated)}` : ''}</small></div><${Tag} kind=${s.scope === 'global' ? 'accent' : ''}>${s.scope === 'global' ? 'todos los proyectos' : 'este proyecto'}<//>
          <${Btn} size="sm" onClick=${() => save({ name: s.name, description: s.description, scope: s.scope })}>Cambiar<//><${Menu} title=${`Opciones de ${s.name}`} items=${[{ label: 'Copiar la cita', hint: `{{secret:${s.name}}}`, icon: 'copy', run: () => navigator.clipboard.writeText(`{{secret:${s.name}}}`).then(() => toast('Copiado')) }, '-', { label: 'Eliminar', icon: 'trash', danger: true, run: () => drop(s) }]} /></li>`)}</ul>`}
      <p class="muted small sec-foot"><${Icon} name="info" size=${14} /> Para usarlos en un comando sin que se vean: <code>neco secrets exec -- npm run dev</code> (o «con secretos» en Scripts). La IA los ve solo por su nombre.</p>`}<//>
  </div>`;
}
