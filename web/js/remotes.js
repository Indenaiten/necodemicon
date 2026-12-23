// Sincronizar las carpetas con su propio git (notebook, pocket, catálogo y memoria) con un repositorio: el botón de cada
// página y la tarjeta de Ajustes → Compartir.
import { html, ago, plural, cx } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Card, Loaded, Menu, Switch, Tag, attempt, confirm, form, toast, useLoad } from './ui.js';

const ICON = { notebook: 'notebook', pocket: 'pin', catalog: 'cube', memory: 'memory' };

/** Pide a qué repositorio conectarla (o crea uno en GitHub) y hace la primera sincronización. */
const connect = (p, f) => form({
  title: `Sincronizar ${f.name}`, icon: 'cloud', submit: (v) => (v.how === 'url' ? 'Conectar' : 'Crear y conectar'), width: 580,
  intro: `${f.name} se guarda en un repositorio para tenerlo en todos tus equipos o compartirlo con el tuyo. En el segundo equipo, conéctalo al mismo y se descarga.`,
  fields: (v) => [
    { name: 'how', label: 'Repositorio', type: 'choice', options: [{ value: 'url', label: 'Uno que ya existe', hint: 'De GitHub, GitLab o cualquier git', icon: 'link' }, { value: 'create', label: 'Uno nuevo en GitHub', hint: 'Privado, con tu cuenta de GitHub CLI', icon: 'plus' }] },
    v.how === 'create' ? { name: 'name', label: 'Nombre', required: true, mono: true, value: `${(p.data?.name || p.info?.name || 'proyecto').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${{ notebook: 'notebook', pocket: 'pocket', catalog: 'catalogo', memory: 'memoria' }[f.id]}`, hint: 'O organización/nombre' }
      : { name: 'url', label: 'Dirección', required: true, mono: true, placeholder: 'git@github.com:tu-usuario/notas.git', hint: 'Si es de GitHub basta con usuario/repositorio. Sin contraseñas: git usa las de este ordenador' },
    v.how === 'create' && { name: 'public', label: 'Que sea público', type: 'checkbox', hint: 'Lo podrá leer cualquiera' },
  ],
  onSubmit: (v) => p.api.post(`/remotes/${f.id}/connect`, v.how === 'create' ? { create: { name: v.name.trim(), public: !!v.public } } : { url: v.url }),
}).then((r) => { if (r) toast(r.cloned ? `${f.name} descargado de ${r.remote}` : `${f.name} sincronizado`); return r; });

async function sync(p, f, after) {
  const r = await attempt(() => p.api.post(`/remotes/${f.id}/sync`));
  if (r) {
    if (r.copies.length) toast(`Había cambios en los dos sitios: se han guardado las dos versiones de ${plural(r.copies.length, 'fichero')}`, 'info');
    else toast(r.pulled || r.pushed ? `Sync hecho: ${[r.pulled && `pull de ${plural(r.pulled, 'commit')}`, r.pushed && `push de ${r.pulled ? r.pushed : plural(r.pushed, 'commit')}`].filter(Boolean).join(' y ')}` : 'Ya estaba al día');
  }
  await after?.(r);
}
const actions = (p, f, reload) => [
  { label: 'Sincronizar ahora', icon: 'sync', run: () => sync(p, f, reload) },
  { label: f.auto ? 'Dejar de sincronizar sola' : 'Sincronizar sola', hint: f.auto ? 'Ahora lo hace al abrirla y al cambiar algo' : 'Al abrirla y al cambiar algo', icon: f.auto ? 'stop' : 'play', run: async () => { await attempt(() => p.api.put(`/remotes/${f.id}`, { auto: !f.auto })); await reload(); } },
  '-',
  { label: 'Desconectar', hint: 'No se borra nada', icon: 'x', run: async () => { if (await confirm({ title: `¿Desconectar ${f.name}?`, text: `Deja de sincronizarse con ${f.remote}. Lo de aquí y lo del repositorio se quedan como están.`, yes: 'Desconectar' })) { await attempt(() => p.api.del(`/remotes/${f.id}`), 'Desconectado'); await reload(); } } },
];
const stateOf = (f) => (!f.remote ? null : f.error ? ['danger', 'No se ha podido sincronizar', f.error] : f.pending || f.ahead || f.behind ? ['warn', 'Hay cambios por sincronizar', [f.pending && plural(f.pending, 'fichero sin guardar', 'ficheros sin guardar'), f.ahead && `${f.ahead} sin push`, f.behind && `${f.behind} para pull`].filter(Boolean).join(' · ')] : ['ok', 'Al día', f.synced ? `Sincronizado ${ago(f.synced)}` : '']);

/** Botón para la cabecera de una página. `onSynced` recarga lo que se ve si ha llegado algo. */
export function RemoteButton({ p, id, onSynced }) {
  const st = useLoad(() => p.api.get(`/remotes/${id}`), [p.id, id, p.version]);
  const f = st.data;
  if (!f) return null;
  const after = async (r) => { await st.reload(); if (!r || r.pulled || r.cloned) await onSynced?.(); };
  if (!f.remote) return html`<button type="button" class="icon-btn" title="Sincronizar con un repositorio" aria-label="Sincronizar con un repositorio" onClick=${async () => { const r = await connect(p, f); if (r) await after(r); }}><${Icon} name="cloud" size=${17} /></button>`;
  const [kind, name, detail] = stateOf(f);
  return html`<${Menu} class=${cx('remote-btn', `is-${kind}`)} title=${`${name}${detail ? `. ${detail}` : ''}`} icon="cloud" items=${[{ title: `${name}${detail ? ` · ${detail}` : ''}` }, ...actions(p, f, after)]} />`;
}

/** Todas las carpetas, para Ajustes → Compartir. */
export function RemotesCard({ p }) {
  const st = useLoad(() => p.api.get('/remotes'), [p.id]);
  return html`<${Card} icon="cloud" title="Notas, sitios, catálogo y memoria" desc="Cada una tiene su propio git. Conéctalas a un repositorio para tenerlas en varios equipos o compartirlas.">
    <${Loaded} from=${st} rows=${3} height=${46}>${(list) => html`<ul class="rows wrap">${list.map((f) => { const s = stateOf(f); return html`<li key=${f.id}><${Icon} name=${ICON[f.id]} /><div class="grow"><b>${f.name}</b><small>${f.remote ? html`<span class="mono">${f.remote}</span>${s[2] ? ` · ${s[2]}` : ''}` : f.exists ? 'Solo en este ordenador' : 'Todavía no tiene nada'}</small></div>
      ${s && html`<${Tag} kind=${s[0]} icon=${s[0] === 'ok' ? 'check' : 'alert'}>${s[0] === 'ok' ? 'al día' : s[0] === 'warn' ? 'por sincronizar' : 'error'}<//>`}
      ${f.remote ? html`<label class="remote-auto" title="Al abrirla y al cambiar algo"><${Switch} checked=${f.auto} label=${`Sincronizar ${f.name} sola`} onChange=${async (auto) => { await attempt(() => p.api.put(`/remotes/${f.id}`, { auto })); await st.reload(); }} /><small>Sola</small></label><${Btn} size="sm" icon="sync" onClick=${() => sync(p, f, st.reload)}>Sincronizar<//><${Menu} title=${`Opciones de ${f.name}`} items=${actions(p, f, st.reload).slice(2)} />`
        : html`<${Btn} size="sm" icon="cloud" onClick=${async () => { if (await connect(p, f)) await st.reload(); }}>Conectar<//>`}</li>`; })}</ul>`}<//>
  <//>`;
}
