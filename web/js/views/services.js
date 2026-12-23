// Servicios: todo lo que hace falta para trabajar, en un solo sitio. En un proyecto se ve lo suyo y lo global; en la
// pantalla de proyectos, lo global (lo comparten todos los proyectos de este ordenador).
//  · Servicios de Docker: bases de datos, Penpot, AFFiNE… del catálogo, propios (service/<nombre>) o de las apps.
//  · Programas del ordenador: Git, Node, FFmpeg… Un proyecto puede apuntar cuáles necesita.
//  · Herramientas del proyecto: los scripts de tools/<nombre>.
import { html, useEffect, useMemo, useState, cx, LOCAL, tenth } from '../lib.js';
import { Icon, ToolMark } from '../icons.js';
import { Btn, Copy, Dialog, Empty, Loaded, Log, Menu, Note, PageHead, Tabs, Tag, attempt, confirm, form, open, runDialog, toast, useLoad } from '../ui.js';
import { href, loadPending } from '../state.js';
import { navigate } from '../router.js';
import { CodeArea } from '../codearea.js';
import { Logo, textOf, titleOf } from '../pieces.js';
import { del, get, post, stream } from '../api.js';
import { Row, byName, useList } from '../list.js';
import { VIA, act as program, login, showCommands, stopWatching } from '../programs.js';
import { newTicket } from '../dialogs.js';
import { containerItems, enterContainer, enterService, pickContainer } from '../containers.js';

const STATE = { running: ['ok', 'en marcha'], partial: ['warn', 'a medias'], exited: ['', 'parado'], stopped: ['', 'parado'], created: ['', 'creado'], restarting: ['warn', 'reiniciando'], paused: ['warn', 'en pausa'], dead: ['danger', 'caído'], removing: ['warn', 'quitándose'] };
const CAT_ICON = { 'Bases de datos': 'layers', 'Búsqueda e IA': 'search', 'Colas y mensajería': 'sync', 'Correo': 'chat', 'Almacenamiento': 'folder', 'Identidad': 'shield', 'Observabilidad': 'chart', 'Diseño': 'diagram', 'Notas y conocimiento': 'notebook', 'Traducción': 'globe', 'Automatización': 'bolt', 'Escritorio remoto': 'users' };
const KIND = { catalog: ['Servicio', 'server'], own: ['Servicio propio', 'cube'], app: ['De la app', 'repo'] };
/** Lo mismo que la API de un proyecto, para los servicios globales. */
const HUB = { id: null, api: { get: (x) => get(`/api/hub${x}`), post: (x, b) => post(`/api/hub${x}`, b), del: (x) => del(`/api/hub${x}`), stream: (x, b, onLine) => stream('POST', `/api/hub${x}`, b, onLine) } };
const SCOPE = { project: ['Común', 'users', 'De todo el equipo: está en el manifiesto del proyecto'], private: ['Privado', 'lock', 'Solo en este ordenador: no se versiona y el equipo no lo ve'], global: ['Global', 'globe', 'Lo comparten todos los proyectos de este ordenador'] };
const ScopeTag = ({ scope }) => html`<${Tag} kind=${scope === 'global' ? 'accent' : ''} icon=${SCOPE[scope][1]} title=${SCOPE[scope][2]}>${SCOPE[scope][0]}<//>`;
const stateTag = (s) => { if (s.fresh) return html`<${Tag} kind=${s.pending ? 'warn' : ''} icon=${s.pending ? 'download' : undefined}>sin instalar<//>`; const [kind, label] = STATE[s.state] || ['', s.state]; const h = s.state === 'running' && s.health; return html`<${Tag} kind=${s.health === 'unhealthy' ? 'danger' : h === 'starting' ? 'warn' : kind}>${h ? `${label} · ${h === 'healthy' ? 'sano' : h === 'starting' ? 'arrancando' : 'con fallos'}` : label}<//>`; };
const runIt = (p, path, body, title, { autoClose = true } = {}) => runDialog({ title, icon: 'cube', autoClose, run: (onLine) => p.api.stream(path, body, onLine) });

/* ---------- registros ---------- */
function Logs({ p, title, path, close }) {
  const [tail, setTail] = useState(300);
  const [q, setQ] = useState('');
  const st = useLoad(() => p.api.get(`${path}&tail=${tail}`), [tail]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void st.reload(); }, 5000); return () => clearInterval(t); }, [tail]);
  return html`<${Dialog} title=${title} icon="scroll" width=${960} onClose=${() => close()} foot=${html`
    <label class="search sm"><${Icon} name="search" size=${14} /><input type="search" value=${q} placeholder="Filtrar" aria-label="Filtrar los logs" onInput=${(e) => setQ(e.target.value)} /></label>
    <select value=${tail} aria-label="Cuántas líneas" onChange=${(e) => setTail(Number(e.target.value))}>${[100, 300, 1000, 5000].map((n) => html`<option key=${n} value=${n}>Últimas ${n}</option>`)}</select>
    <span class="grow" /><small class="muted">Se actualiza cada 5 s</small><${Btn} icon="refresh" onClick=${st.reload}>Actualizar<//>`}>
    <${Loaded} from=${st} rows=${1} height=${300}>${(d) => { const lines = d.log.split('\n').filter((l) => !q || l.toLowerCase().includes(q.toLowerCase())); return lines.join('').trim() ? html`<${Log} class="tall" lines=${lines.map((line) => ({ line, stream: /\b(error|fatal|exception|panic)\b/i.test(line) ? 'error' : /\bwarn(ing)?\b/i.test(line) ? 'warn' : '' }))} />` : html`<${Empty} small icon="scroll" title=${q ? 'Nada coincide' : 'Sin registros'}>${q ? `Ninguna línea contiene «${q}».` : 'Todavía no ha escrito nada (o no ha arrancado nunca).'}<//>`; }}<//>
  <//>`;
}
const showLogs = (p, s) => open(Logs, { p, title: `Logs de ${s.name}`, path: `/services/logs?id=${encodeURIComponent(s.id)}` });

/* ---------- editar compose y Dockerfile ---------- */
function FileEditor({ p, files, title, close }) {
  const [cur, setCur] = useState(files[0]);
  const [docs, setDocs] = useState({});
  const [check, setCheck] = useState(null), [busy, setBusy] = useState(false);
  const doc = docs[cur];
  useEffect(() => { if (!docs[cur]) void p.api.get(`/services/file?path=${encodeURIComponent(cur)}`).then((d) => setDocs((x) => ({ ...x, [cur]: { ...d, draft: d.text } })), (e) => toast(e.message, 'error')); }, [cur]);
  const dirty = Object.values(docs).some((d) => d.draft !== d.text);
  const save = async () => {
    if (!doc || busy) return;
    setBusy(true);
    try {
      const r = await p.api.put('/services/file', { path: cur, text: doc.draft, base: doc.modified });
      setDocs((x) => ({ ...x, [cur]: { ...r, draft: r.text } }));
      if (/compose/.test(cur)) { const v = await p.api.post('/services/validate', { path: cur }); setCheck(v); toast(v.ok ? 'Guardado y válido' : 'Guardado, pero Docker ve un problema', v.ok ? 'ok' : 'error'); } else toast('Guardado');
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const validate = async () => { setBusy(true); try { setCheck(await p.api.post('/services/validate', { path: cur })); } catch (e) { toast(e.message, 'error'); } setBusy(false); };
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); } };
  // Docker dice la línea («line 12») o la clave que sobra («'puertos' not allowed»): se marca en el editor.
  const line = (() => {
    if (!check || check.ok || !doc) return null;
    const n = Number(/line (\d+)/i.exec(check.message)?.[1]);
    if (n) return n;
    const key = /'([\w.-]+)'/.exec(check.message)?.[1];
    const i = key ? doc.draft.split('\n').findIndex((l) => l.trimStart().startsWith(`${key}:`)) : -1;
    return i >= 0 ? i + 1 : null;
  })();
  return html`<${Dialog} title=${title} icon="edit" width=${980} class="svc-editor" onClose=${async () => { if (!dirty || await confirm({ title: '¿Salir sin guardar?', text: 'Hay cambios sin guardar que se perderán.', yes: 'Salir', danger: true })) close(); }}
    foot=${html`${/compose/.test(cur) && html`<${Btn} icon="check" busy=${busy && !doc?.draft} onClick=${validate}>Comprobar<//>`}<span class="grow" />
      ${check && html`<span class=${cx('svc-check', check.ok ? 'ok' : 'bad')} role="status"><${Icon} name=${check.ok ? 'check' : 'alert'} size=${14} />${check.ok ? 'Docker lo da por bueno' : `Docker no lo acepta${line ? ` (línea ${line})` : ''}: ${check.message.split('\n')[0].slice(0, 140)}`}</span>`}
      <${Btn} kind="primary" icon="check" busy=${busy} disabled=${!doc || doc.draft === doc.text} onClick=${save}>Guardar<//>`}>
    <div class="svc-ed" onKeyDown=${onKey}>
      ${files.length > 1 && html`<div class="seg">${files.map((f) => html`<button key=${f} type="button" role="radio" aria-checked=${f === cur} onClick=${() => { setCur(f); setCheck(null); }}>${f.split('/').pop()}${docs[f] && docs[f].draft !== docs[f].text ? ' •' : ''}</button>`)}</div>`}
      <small class="muted mono">${cur}${doc && !doc.exists ? ' · nuevo' : ''}</small>
      ${doc ? html`<${CodeArea} value=${doc.draft} onChange=${(v) => setDocs((x) => ({ ...x, [cur]: { ...x[cur], draft: v } }))} errorLine=${line} label=${cur} />` : html`<div class="skeleton" style="height: 420px" />`}
      <p class="muted small"><${Icon} name="key" size=${13} /> Las contraseñas no van aquí: escribe <code>${'${NOMBRE}'}</code> y guárdalas en <a href=${href('secrets')}>Secretos</a>; se inyectan al arrancar. Ctrl+S guarda.</p>
    </div>
  <//>`;
}
const editFiles = (p, s) => { const dir = s.dir === '.' ? '' : `${s.dir}/`; return open(FileEditor, { p, title: `Editar ${s.name}`, files: [s.file, ...(s.kind === 'own' || s.dockerfile ? [`${dir}Dockerfile`] : []), `${dir}.env.example`].filter((f, i, a) => a.indexOf(f) === i) }); };

/* ---------- un servicio del proyecto ---------- */
function useService({ p, s, again }) {
  const on = s.state === 'running', some = on || s.state === 'partial';
  const act = async (action, title) => { await runIt(p, '/services/run', { id: s.id, action }, title, { autoClose: action !== 'pull' && action !== 'build' }); await again(); };
  const remove = async () => {
    const own = s.kind === 'own';
    const ok = await confirm({ title: `¿Quitar ${s.name}?`, text: own ? 'Se paran y se quitan sus contenedores. La carpeta service/ y los datos de sus volúmenes se quedan.' : `Se paran y se quitan sus contenedores y deja de estar ${s.scope === 'project' ? 'en el proyecto, para todo el equipo' : 'en este ordenador'}. Los datos de sus volúmenes se conservan.`, yes: 'Quitar', danger: true });
    if (ok) { await attempt(() => p.api.post('/services/remove', { id: s.id }), 'Servicio quitado'); await again(); }
  };
  const share = async (scope) => { if (await attempt(async () => { await p.api.post('/services/share', { name: s.name, scope }); return true; }, scope === 'project' ? 'Ahora es común: haz push del manifiesto para que le salga al equipo' : 'Ahora es privado: solo está en este ordenador')) { void loadPending(); await again(); } };
  const menu = () => [
    !s.fresh && { label: 'Ver los logs', icon: 'scroll', run: () => showLogs(p, s) },
    some && { label: 'Entrar en su terminal', icon: 'terminal', hint: s.containers?.length > 1 ? 'Eliges en qué contenedor' : 'Dentro del contenedor', run: () => enterService(s) },
    some && { label: 'Reiniciar', icon: 'refresh', run: () => act('restart', `Reiniciar ${s.name}`) },
    { label: 'Descargar las imágenes nuevas', icon: 'download', hint: 'docker compose pull', run: () => act('pull', `Actualizar ${s.name}`) },
    s.dockerfile && { label: 'Construir la imagen', icon: 'cube', run: () => act('build', `Construir ${s.name}`) },
    s.kind !== 'catalog' && { label: 'Editar el compose', icon: 'edit', run: () => editFiles(p, s) },
    p.id && s.kind === 'catalog' && s.scope === 'private' && { label: 'Hacerlo común al proyecto', icon: 'users', hint: 'Va al manifiesto y el equipo podrá instalarlo', run: () => share('project') },
    p.id && s.kind === 'catalog' && s.scope === 'project' && { label: 'Hacerlo privado', icon: 'lock', hint: 'Sale del manifiesto: solo para ti', run: () => share('private') },
    s.fresh && s.scope === 'project' && { label: s.skipped ? 'Volver a avisar de que falta' : 'Yo no lo necesito', icon: s.skipped ? 'info' : 'eyeOff', hint: s.skipped ? '' : 'Deja de salir como pendiente en este ordenador', run: async () => { await attempt(() => p.api.post('/services/skip', { name: s.name, on: !s.skipped })); void loadPending(); await again(); } },
    s.kind === 'catalog' && s.scope !== 'global' && { label: 'Copiar a service/ para cambiarlo', icon: 'copy', hint: 'Un servicio propio con su compose', run: async () => { const r = await attempt(() => p.api.post('/services/own', { from: s.name, name: `${s.name}-propio` })); if (r) { toast(`Copiado en ${r.file}`); await again(); } } },
    p.id && s.kind !== 'app' && { label: 'Nuevo ticket sobre esto', icon: 'ticket', run: () => newTicket({ title: `${s.name}: `, refs: [`service:${s.id}`] }) },
    '-',
    s.kind !== 'app' && { label: s.scope === 'project' ? 'Quitar del proyecto' : 'Quitar de este ordenador', icon: 'trash', danger: true, run: remove },
    s.kind === 'own' && { label: 'Borrar la carpeta', icon: 'trash', danger: true, run: async () => { if (await confirm({ title: `¿Borrar ${s.dir}?`, text: 'Se quitan sus contenedores y se borra la carpeta con su compose y su Dockerfile. Los volúmenes con datos se quedan.', yes: 'Borrar', danger: true })) { await attempt(() => p.api.post('/services/remove', { id: s.id, files: true }), 'Carpeta borrada'); await again(); } } },
  ].filter(Boolean);
  return { on, some, act, menu };
}
const OpenService = ({ s }) => html`<a class="btn btn-sm btn-primary" href=${s.url} target="_blank" rel="noopener noreferrer"><${Icon} name="external" size=${14} /><span>Abrir</span></a>`;
const serviceMark = (s, size) => (s.kind === 'catalog' ? html`<${Logo} id=${s.name} name=${titleOf(s)} size=${size} />` : html`<span class="page-icon"><${Icon} name=${KIND[s.kind][1]} size=${18} /></span>`);
function ServiceRow({ p, s, docker, again }) {
  const { on, some, act, menu } = useService({ p, s, again });
  return html`<${Row} mark=${serviceMark(s, 30)} title=${s.kind === 'catalog' ? titleOf(s) : s.name} text=${s.description ? textOf(s) : s.file} meta=${html`${(s.ports || []).slice(0, 3).map((x) => html`<${Tag} key=${x} icon="link">${x}<//>`)}<${ScopeTag} scope=${s.scope} />${stateTag(s)}`}
    actions=${html`${some && s.url && html`<${OpenService} s=${s} />`}${on ? html`<${Btn} size="sm" icon="stop" title=${`Parar ${s.name}`} onClick=${() => act('stop', `Parar ${s.name}`)} />` : html`<${Btn} size="sm" icon="play" title=${`Arrancar ${s.name}`} disabled=${!docker || s.missing} onClick=${() => act('up', `Arrancar ${s.name}`)} />`}<${Menu} size="sm" title=${`Opciones de ${s.name}`} items=${menu} />`} />`;
}
function ServiceCard({ p, s, docker, again }) {
  const { on, some, act, menu } = useService({ p, s, again }), [kindName] = KIND[s.kind];
  return html`<article class=${cx('card svc', on && 'on')}>
    <header>
      ${serviceMark(s)}
      <div class="grow"><h2>${s.kind === 'catalog' ? titleOf(s) : s.name}</h2><small class="muted">${kindName}${s.members > 1 ? ` · ${s.members} contenedores` : ''}${s.kind !== 'catalog' ? html` · <span class="mono">${s.file}</span>` : ''}</small></div>
      ${stateTag(s)}
      <${Menu} title=${`Opciones de ${s.name}`} items=${menu} />
    </header>
    ${s.missing ? html`<p class="small warn"><${Icon} name="alert" size=${14} /> Ya no está en el catálogo. Quítalo o vuelve a añadir su marketplace.</p>` : s.description && html`<p class="muted small svc-desc">${textOf(s)}</p>`}
    ${html`<div class="facts"><${ScopeTag} scope=${s.scope} />${(s.ports || []).slice(0, 6).map((x) => html`<${Tag} key=${x} icon="link" title=${`http://localhost:${x}`}>${x}<//>`)}${s.ports?.length > 6 && html`<${Tag}>+${s.ports.length - 6}<//>`}${s.lan && html`<${Tag} kind="warn" icon="globe" title="Sus puertos se abren a la red local, no solo a este ordenador">red local<//>`}</div>`}
    ${s.connection && html`<div class="command"><code>${s.connection}</code><${Copy} text=${s.connection} label="Copiar la conexión" /></div>`}
    ${s.login && html`<p class="small muted svc-login"><${Icon} name="user" size=${13} />${s.login}</p>`}
    ${s.missingSecrets?.length > 0 && html`<p class="small muted"><${Icon} name="key" size=${13} /> Usa la contraseña de desarrollo de ${s.missingSecrets.join(', ')}. ${p.id && s.scope !== 'global' ? html`<a href=${href('secrets')}>Pon la tuya en Secretos</a>` : html`Pon la tuya con <code>neco secrets set ${s.missingSecrets[0]} --global</code>`}</p>`}
    ${s.containers?.length > 1 && html`<details class="svc-members"><summary>${s.running || 0} de ${s.total || s.containers.length} en marcha</summary><ul>${s.containers.map((c) => html`<li key=${c.id}><span class=${cx('dot', c.state === 'running' && 'dot-ok', c.state !== 'running' && !/\(0\)/.test(c.status) && 'dot-warn')} /><code>${c.service}</code><small class="muted">${c.status}</small>${c.state === 'running' && html`<button type="button" class="icon-btn sm" title=${`Terminal de ${c.service}`} aria-label=${`Terminal de ${c.service}`} onClick=${() => enterContainer(c)}><${Icon} name="terminal" size=${14} /></button>`}</li>`)}</ul></details>`}
    <footer>
      ${some && s.url && html`<${OpenService} s=${s} />`}
      ${on ? html`<${Btn} size="sm" icon="stop" onClick=${() => act('stop', `Parar ${s.name}`)}>Parar<//>` : html`<${Btn} size="sm" kind=${s.url && some ? '' : 'primary'} icon="play" disabled=${!docker || s.missing} onClick=${() => act('up', `${s.fresh ? 'Instalar' : 'Arrancar'} ${s.name}`)}>${s.fresh ? 'Instalar' : s.state === 'partial' ? 'Arrancar todo' : 'Arrancar'}<//>`}
      ${!s.fresh && html`<${Btn} size="sm" kind="ghost" icon="scroll" onClick=${() => showLogs(p, s)}>Logs<//>`}
      ${some && (containerItems(s).length > 1 ? html`<${Menu} size="sm" kind="ghost" icon="terminal" label="Terminal" title="En qué contenedor" items=${() => [{ title: 'En qué contenedor' }, ...containerItems(s)]} />` : html`<${Btn} size="sm" kind="ghost" icon="terminal" onClick=${() => enterService(s)}>Terminal<//>`)}
    </footer>
  </article>`;
}

function NewOwn({ p, catalog }) {
  return form({ title: 'Servicio propio', icon: 'cube', submit: 'Crear', intro: 'Se crea service/<nombre>/compose.yaml en el proyecto (con git), para un servicio que no está en el catálogo o para cambiar uno del catálogo.',
    fields: (v) => [
      { name: 'base', label: 'Empezar con', type: 'choice', options: [{ value: 'empty', label: 'Una imagen', hint: 'Un compose con una imagen de ejemplo' }, { value: 'dockerfile', label: 'Un Dockerfile', hint: 'Tu propia imagen, construida desde esta carpeta' }, { value: 'from', label: 'Uno del catálogo', hint: 'Su compose, para cambiarlo a mano' }] },
      v.base === 'from' && { name: 'from', label: 'Servicio del catálogo', type: 'select', options: catalog.map((c) => ({ value: c.name, label: `${c.name} — ${c.description.slice(0, 60)}` })) },
      { name: 'name', label: 'Nombre', required: v.base !== 'from', placeholder: v.base === 'from' ? `${v.from || 'servicio'} (si lo dejas vacío)` : 'api-pagos', mono: true, hint: 'Carpeta service/<nombre>; en minúsculas y con guiones.' },
    ],
    onSubmit: async (v) => { const r = await p.api.post('/services/own', { name: v.name || v.from, from: v.base === 'from' ? v.from : undefined, dockerfile: v.base === 'dockerfile' }); toast(`Creado ${r.file}`); return r; } });
}

/* ---------- programas y herramientas ---------- */
const PROGRAM_CAT = { base: 'Imprescindibles', lang: 'Lenguajes y gestores', ai: 'IA', media: 'Capturas e imágenes', secrets: 'Secretos', net: 'Túneles' };
/** Los botones de un programa: el principal (instalarlo, conectar la cuenta), si lo hay, y su menú. */
function programActions({ t, all, reload, required, setRequired }) {
  const dep = t.requires?.tool && all.find((x) => x.id === t.requires.tool);
  const main = t.installed ? t.login && t.account === false && html`<${Btn} size="sm" icon="user" onClick=${() => login(t)}>Conectar cuenta<//>`
    : dep ? html`<${Btn} size="sm" kind="primary" icon="download" onClick=${() => program(dep, 'install', reload)}>Instalar ${dep.name} primero<//>`
    : t.can.install && !t.requires ? html`<${Btn} size="sm" kind="primary" icon=${t.sudo.install ? 'terminal' : 'download'} onClick=${() => program(t, 'install', reload)}>Instalar<//>`
    : html`<${Btn} size="sm" kind="primary" icon="external" href=${t.requires?.docs || t.docs} target="_blank">Cómo instalarlo<//>`;
  const menu = html`<${Menu} size="sm" title=${`Más opciones de ${t.name}`} items=${() => [
    setRequired && { label: required ? 'El proyecto ya no lo necesita' : 'Lo necesita este proyecto', icon: 'pin', hint: required ? '' : 'Se apunta en el manifiesto y se avisa a quien no lo tenga', run: () => setRequired(t, !required) },
    t.installed && t.can.update && { label: 'Actualizar a la última versión', icon: 'download', run: () => program(t, 'update', reload) },
    t.installed && t.sideBySide && !t.requires && { label: `Instalar ${t.maker.split(' · ')[0]} al lado`, icon: 'download', run: () => program(t, 'install', reload) },
    t.installed && t.login && t.account && { label: 'Cambiar de cuenta', icon: 'user', run: () => login(t) },
    { label: 'Ver los comandos', icon: 'terminal', run: () => showCommands(t) },
    { label: 'Documentación', icon: 'docs', href: t.docs, target: '_blank' },
    t.installed && t.can.uninstall && '-', t.installed && t.can.uninstall && { label: 'Desinstalar del ordenador', icon: 'trash', danger: true, run: () => program(t, 'uninstall', reload) },
  ]} />`;
  return { main, menu, both: html`${main}${menu}` };
}
const programTag = (t) => (t.installed ? html`<${Tag} kind="ok" icon="check">${t.version ? `v${t.version}` : 'instalado'}<//>` : html`<${Tag} kind=${t.required ? 'warn' : ''} icon=${t.required ? 'alert' : undefined}>${t.required ? 'falta' : 'sin instalar'}<//>`);
function ProgramCard({ t, ctx }) {
  const { main, menu } = programActions({ t, ...ctx, required: t.required });
  return html`<article class=${cx('card svc', t.installed && 'on')}>
    <header><${ToolMark} id=${t.id} size=${36} /><div class="grow"><h2>${t.name}</h2><small class="muted">Programa · ${t.maker}</small></div>${programTag(t)}${menu}</header>
    <p class="muted small svc-desc">${t.about}</p>
    ${t.note && html`<p class="muted small">${t.note}</p>`}
    <div class="facts"><${ScopeTag} scope="global" />${t.required && html`<${Tag} icon="pin" title="Apuntado en el manifiesto del proyecto">lo necesita el proyecto<//>`}${t.installed && t.account && html`<${Tag} icon="user">cuenta conectada<//>`}${!t.installed && t.requires && html`<${Tag} kind="warn" icon="alert">${t.requires.text}<//>`}${!t.installed && t.via && !t.requires && html`<${Tag} title="Con qué se instala">con ${VIA[t.via] || t.via}<//>`}</div>
    ${main && html`<footer>${main}</footer>`}
  </article>`;
}
const TOOL_STATE = (s) => (s.status !== 'installed' ? ['warn', 'sin instalar'] : s.health === 'unhealthy' ? ['danger', 'no responde'] : ['ok', 'lista']);
const toolHref = (s) => href('resources', `tools/${s.name}`);
function ToolCard({ s }) {
  const [kind, label] = TOOL_STATE(s);
  return html`<article class=${cx('card svc', s.status === 'installed' && 'on')}><header><span class="page-icon"><${Icon} name="tool" size=${18} /></span><div class="grow"><h2>${s.name}</h2><small class="muted">Herramienta del proyecto</small></div><${Tag} kind=${kind}>${label}<//></header>
    <p class="muted small svc-desc">${s.description}</p><div class="facts"><${ScopeTag} scope=${s.scope === 'global' ? 'global' : 'project'} />${s.goals?.length > 0 && html`<${Tag} icon="play">${s.goals.length === 1 ? "1 acción" : `${s.goals.length} acciones`}<//>`}</div>
    <footer><${Btn} size="sm" icon="right" href=${toolHref(s)}>Abrir<//></footer></article>`;
}

/* ---------- lo que hay ---------- */
const STATUS = { on: 'En marcha o listo', off: 'Parado', missing: 'Sin instalar o con fallos' };
const statusOf = (x) => (x.type === 'program' ? (x.it.installed ? 'on' : 'missing') : x.type === 'tool' ? (x.it.status !== 'installed' || x.it.health === 'unhealthy' ? 'missing' : 'on') : x.it.missing || x.it.fresh || x.it.health === 'unhealthy' ? 'missing' : x.it.state === 'running' ? 'on' : 'off');
const TYPE = { service: 'Servicios', program: 'Programas', tool: 'Herramientas' };
const LIST = {
  noun: ['elemento', 'elementos'], views: true, placeholder: 'Buscar servicios y programas',
  filters: [
    { id: 'scope', name: 'Dónde', of: (x) => x.scope, label: (v) => SCOPE[v][0], order: ['project', 'private', 'global'], seg: true },
    { id: 'type', name: 'Tipo', of: (x) => x.type, label: (v) => TYPE[v] },
    { id: 'status', name: 'Estado', of: statusOf, label: (v) => STATUS[v], order: ['on', 'off', 'missing'] },
  ],
  sorts: [
    { id: 'kind', name: 'Tipo', cmp: (a, b) => Object.keys(TYPE).indexOf(a.type) - Object.keys(TYPE).indexOf(b.type) || byName((x) => x.title)(a, b) },
    { id: 'name', name: 'Nombre', cmp: byName((x) => x.title) },
    { id: 'status', name: 'Estado', cmp: (a, b) => ['on', 'missing', 'off'].indexOf(statusOf(a)) - ['on', 'missing', 'off'].indexOf(statusOf(b)) || byName((x) => x.title)(a, b) },
  ],
  text: (x) => [x.title, x.it.name, x.text, x.it.category, TYPE[x.type]],
};
function Mine({ p, d, items, ctx, again, newOwn }) {
  const l = useList(p.id ? 'services' : 'services-hub', items, LIST);
  if (!items.length) return html`<${Empty} icon="server" title=${p.id ? 'El proyecto aún no tiene servicios' : 'Todavía no hay nada instalado de forma global'} actions=${html`<${Btn} kind="primary" icon="plus" href=${ctx.link('catalogo')}>Ver el catálogo<//>${p.id && html`<${Btn} icon="cube" onClick=${newOwn}>Servicio propio<//>`}`}>PostgreSQL, Redis, un correo de pruebas, Penpot, AFFiNE, Node, FFmpeg… con un clic.${p.id && ' También aparecen aquí los compose.yaml que ya tengan tus apps.'}<//>`;
  const pend = d.services.filter((s) => s.pending), one = pend.length === 1;
  const install = async () => { await runIt(p, '/services/add', { names: pend.map((s) => s.name), scope: 'project' }, one ? `Instalar ${titleOf(pend[0])}` : 'Instalar los servicios que faltan', { autoClose: false }); void loadPending(); await again(); };
  const skip = async () => { await attempt(() => p.api.post('/services/skip', { names: pend.map((s) => s.name) }), 'Ya no se avisa. Siguen en la lista por si los quieres'); void loadPending(); await again(); };
  return html`${pend.length > 0 && html`<${Note} title=${one ? `El proyecto usa ${titleOf(pend[0])} y aquí no está instalado.` : `El proyecto usa ${pend.length} servicios que aquí no están instalados.`} actions=${html`<${Btn} size="sm" kind="primary" icon="download" onClick=${install}>${one ? 'Instalar' : 'Instalar todos'}<//><${Btn} size="sm" onClick=${skip}>${one ? 'No lo necesito' : 'No los necesito'}<//>`}>${one ? 'Es común a todo el equipo.' : `${pend.map(titleOf).join(', ')}. Son comunes a todo el equipo.`}<//>`}
  ${l.bar}${l.empty ? l.none : l.view === 'rows' ? html`<ul class="lrows">${l.list.map((x) => {
    const s = x.it;
    if (x.type === 'program') return html`<${Row} key=${x.key} mark=${html`<${ToolMark} id=${s.id} size=${30} />`} title=${s.name} text=${s.about} meta=${html`<${ScopeTag} scope="global" />${programTag(s)}`} actions=${programActions({ t: s, ...ctx, required: s.required }).both} />`;
    if (x.type === 'tool') { const [k, label] = TOOL_STATE(s); return html`<${Row} key=${x.key} icon="tool" title=${s.name} text=${s.description} href=${toolHref(s)} meta=${html`<${ScopeTag} scope=${x.scope} /><${Tag} kind=${k}>${label}<//>`} />`; }
    return html`<${ServiceRow} key=${x.key} p=${p} s=${s} docker=${d.docker} again=${again} />`;
  })}</ul>` : html`<div class="svc-grid">${l.list.map((x) => (x.type === 'program' ? html`<${ProgramCard} key=${x.key} t=${x.it} ctx=${ctx} />` : x.type === 'tool' ? html`<${ToolCard} key=${x.key} s=${x.it} />` : html`<${ServiceCard} key=${x.key} p=${p} s=${x.it} docker=${d.docker} again=${again} />`))}</div>`}`;
}

/* ---------- catálogo ---------- */
function CatalogTab({ p, d, programs, ctx, again, newOwn }) {
  const items = useMemo(() => [
    ...d.catalog.map((c) => ({ type: 'service', key: `s:${c.name}`, title: titleOf(c), text: textOf(c), category: c.category, have: c.added, it: c })),
    ...programs.map((t) => ({ type: 'program', key: `p:${t.id}`, title: t.name, text: t.about, category: PROGRAM_CAT[t.group] || 'Otros', have: t.installed, it: t })),
  ], [d, programs]);
  const l = useList(p.id ? 'services-catalog' : 'services-hub-catalog', items, {
    noun: ['disponible', 'disponibles'], views: true, placeholder: 'Buscar en el catálogo', text: (x) => [x.title, x.it.name, x.text, x.category],
    filters: [
      { id: 'type', name: 'Tipo', of: (x) => x.type, label: (v) => TYPE[v], order: ['service', 'program'], seg: true },
      { id: 'cat', name: 'Categoría', of: (x) => x.category, icon: (v) => CAT_ICON[v] },
      { id: 'have', name: 'Instalados', of: (x) => (x.have ? 'yes' : 'no'), label: (v) => (v === 'yes' ? 'Ya instalados' : 'Sin instalar') },
    ],
    sorts: [{ id: 'name', name: 'Nombre', cmp: byName((x) => x.title) }, { id: 'cat', name: 'Categoría', cmp: (a, b) => a.category.localeCompare(b.category, 'es') || byName((x) => x.title)(a, b) }, { id: 'have', name: 'Sin instalar primero', cmp: (a, b) => a.have - b.have || byName((x) => x.title)(a, b) }],
  });
  const add = async (c, scope) => {
    if (c.conflicts.length && !(await confirm({ title: `El puerto ${c.conflicts.map((x) => x.port).join(', ')} está ocupado`, text: `Lo usa ${[...new Set(c.conflicts.map((x) => x.by))].join(', ')}. Si lo añades, no arrancará mientras el otro siga en marcha${p.id ? ' (o cambia su puerto copiándolo a service/)' : ''}.`, yes: 'Añadir igualmente' }))) return;
    const r = await runIt(p, '/services/add', { name: c.name, scope }, `Instalar ${titleOf(c)}${scope === 'project' ? '' : ` (${SCOPE[scope][0].toLowerCase()})`}`, { autoClose: false });
    void loadPending();
    await again();
    if (r?.ok && !r.background) navigate(ctx.link(''));
  };
  const addBtn = (c) => {
    const why = d.docker ? '' : 'Hace falta Docker en marcha';
    const here = c.where.includes('project') || c.where.includes('private');
    if (c.added && (!p.id || c.where.length > 1 || (here && !c.global))) return html`<${Tag} kind="ok" icon="check">añadido<//>`;
    if (!p.id) return html`<${Btn} size="sm" kind="primary" icon="plus" disabled=${!d.docker} title=${why || 'Para todos tus proyectos'} onClick=${() => add(c, 'global')}>Instalar<//>`;
    return html`<${Menu} size="sm" kind=${c.added ? '' : 'primary'} icon="plus" label=${c.added ? 'Añadir también' : 'Añadir'} items=${() => [
      !here && { label: 'Común al proyecto', icon: 'users', hint: 'Va en el manifiesto y le saldrá al equipo para instalarlo', disabled: !d.docker, why, run: () => add(c, 'project') },
      !here && { label: 'Privado', icon: 'lock', hint: 'Solo para ti en este proyecto: nadie más lo ve', disabled: !d.docker, why, run: () => add(c, 'private') },
      c.global && !c.where.includes('global') && { label: 'Global', icon: 'globe', hint: 'Uno solo, compartido por todos los proyectos de este ordenador', disabled: !d.docker, why, run: () => add(c, 'global') },
      !d.docker && { title: why }]} />`;
  };
  const facts = (c) => html`${c.where.map((w) => html`<${ScopeTag} key=${w} scope=${w} />`)}${c.members > 1 && html`<${Tag} icon="layers">${c.members} contenedores<//>`}${c.download && html`<${Tag} icon="download" title="Lo que se descarga la primera vez">${c.download}<//>`}${c.ports.slice(0, 4).map((x) => html`<${Tag} key=${x} icon="link">${x}<//>`)}${c.lan && html`<${Tag} kind="warn" icon="globe">red local<//>`}`;
  return html`${l.bar}${l.empty ? l.none : l.view === 'rows' ? html`<ul class="lrows">${l.list.map((x) => (x.type === 'program' ? html`<${Row} key=${x.key} mark=${html`<${ToolMark} id=${x.it.id} size=${30} />`} title=${x.title} text=${x.text} meta=${programTag(x.it)} actions=${programActions({ t: x.it, ...ctx, required: x.it.required }).both} />`
      : html`<${Row} key=${x.key} mark=${html`<${Logo} id=${x.it.name} name=${x.title} size=${30} />`} title=${x.title} text=${x.text} meta=${facts(x.it)} actions=${addBtn(x.it)} />`))}</ul>`
    : html`<div class="svc-grid">${l.list.map((x) => { if (x.type === 'program') return html`<${ProgramCard} key=${x.key} t=${x.it} ctx=${ctx} />`; const c = x.it; return html`<article key=${x.key} class="card svc-item">
      <header><${Logo} id=${c.name} name=${x.title} /><div class="grow"><h3>${x.title}</h3><small class="muted">Servicio · ${c.category}</small></div></header>
      <p class="small svc-desc">${x.text}</p>
      <div class="facts">${facts(c)}</div>
      ${c.conflicts.length > 0 && html`<p class="small warn"><${Icon} name="alert" size=${14} /> El puerto ${c.conflicts.map((y) => `${y.port} (${y.by})`).join(', ')} ya está en uso</p>`}
      <footer>${addBtn(c)}</footer></article>`; })}</div>`}
    ${p.id && html`<p class="muted small svc-foot"><${Icon} name="info" size=${14} /> ¿No está el que buscas? <button type="button" class="link-btn" onClick=${newOwn}>Crea un servicio propio</button> con su compose, o añade una colección con más en <a href=${href('market')}>Marketplace</a>.</p>`}`;
}

/* ---------- Docker ---------- */
const fmtBytes = (n) => { if (!n) return '—'; const u = ['B', 'kB', 'MB', 'GB', 'TB']; let i = 0; let v = n; while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; } return `${v < 10 && i ? tenth(v) : Math.round(v)} ${u[i]}`; };
const USAGE = { Images: ['Imágenes', 'cube', 'images', 'Borra las imágenes sin etiqueta (las que quedan al actualizar). Las que usa algún contenedor se quedan.'], Containers: ['Contenedores', 'server', 'containers', 'Borra los contenedores parados. Los datos de sus volúmenes se quedan.'], 'Local Volumes': ['Volúmenes', 'layers', null], 'Build Cache': ['Caché de construcción', 'refresh', 'build', 'Borra la caché de docker build: la próxima construcción tardará más.'] };

function DockerTab({ p, project }) {
  const st = useLoad(() => p.api.get('/docker'), []);
  const [filter, setFilter] = useState(p.id ? 'project' : 'running'), [q, setQ] = useState('');
  useEffect(() => { if (!st.data?.pending) return undefined; const t = setTimeout(st.reload, 1200); return () => clearTimeout(t); }, [st.data]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void st.reload(); }, 10000); return () => clearInterval(t); }, []);
  const mine = (c) => c.project && (c.project === 'neco-global' || (project && (c.project === project || c.project.startsWith(`${project}-`))));
  const act = async (c, action) => {
    const names = { start: 'Arrancar', stop: 'Parar', restart: 'Reiniciar', remove: 'Borrar' };
    if ((action === 'remove' || !mine(c)) && !(await confirm({ title: `¿${names[action]} ${c.name}?`, text: `${mine(c) ? '' : `No es de este proyecto${c.project ? ` (es de «${c.project}»)` : ''}. `}${action === 'remove' ? 'Se borra el contenedor; los datos de sus volúmenes se quedan.' : ''}`.trim() || undefined, yes: names[action], danger: action === 'remove' || action === 'stop' }))) return;
    await runIt(p, '/docker/container', { id: c.id, action }, `${names[action]} ${c.name}`);
    await st.reload();
  };
  const clean = async (what, text, label) => { if (await confirm({ title: `¿Limpiar ${label.toLowerCase()}?`, text, yes: 'Limpiar' })) { await runIt(p, '/docker/prune', { what }, `Limpiar ${label.toLowerCase()}`, { autoClose: false }); await st.reload(); } };
  return html`<${Loaded} from=${st} rows=${3} height=${70}>${(d) => {
    if (!d.docker) return html`<${Empty} icon="cube" title="Docker no está en marcha" actions=${html`<${Btn} icon="refresh" onClick=${st.reload}>Comprobar<//>`}>Arranca Docker Desktop (o el servicio de Docker) para ver sus contenedores.<//>`;
    const list = d.containers.filter((c) => (filter === 'all' || (filter === 'project' ? mine(c) : c.state === 'running')) && (!q || `${c.name} ${c.image} ${c.project}`.toLowerCase().includes(q.toLowerCase())));
    return html`<div class="dk">
      ${d.pending ? html`<p class="muted small dk-engine"><span class="spin" />Calculando el espacio que ocupa Docker…</p>` : html`<p class="muted small dk-engine"><${Icon} name="cube" size=${14} />Docker ${d.engine.version}${d.engine.os ? ` · ${d.engine.os}` : ''}${d.engine.cpus ? ` · ${d.engine.cpus} CPU` : ''}${d.engine.memory ? ` · ${fmtBytes(d.engine.memory)} de memoria` : ''} · ${d.engine.running} en marcha</p>`}
      <div class="dk-usage">${d.usage.map((u) => { const [label, icon, what, text] = USAGE[u.type] || [u.type, 'server']; const rec = String(u.reclaimable || '').replace(/\s*\(.*\)/, ''); return html`<div key=${u.type} class="card dk-use"><div class="dk-use-head"><${Icon} name=${icon} size=${16} /><b>${label}</b><span class="grow" />${what && !/^0\s*B$/.test(rec) && html`<${Btn} size="sm" kind="ghost" onClick=${() => clean(what, text, label)}>Limpiar<//>`}</div><div class="dk-big">${u.size}</div><small class="muted">${u.total} · ${u.active} en uso${rec && !/^0\s*B$/.test(rec) ? ` · ${rec} recuperables` : ''}</small></div>`; })}</div>
      <div class="svc-bar">
        <div class="seg" role="radiogroup" aria-label="Qué contenedores">${[p.id && ['project', 'Del proyecto'], ['running', 'En marcha'], ['all', 'Todos']].filter(Boolean).map(([id, n]) => html`<button key=${id} type="button" role="radio" aria-checked=${filter === id} onClick=${() => setFilter(id)}>${n}</button>`)}</div>
        <label class="search"><${Icon} name="search" size=${14} /><input type="search" value=${q} placeholder="Buscar contenedores" aria-label="Buscar contenedores" onInput=${(e) => setQ(e.target.value)} /></label>
        <span class="grow" /><small class="muted">${list.length} de ${d.containers.length}</small>
      </div>
      ${list.length === 0 ? html`<${Empty} small icon="server" title=${filter === 'project' ? 'Ningún contenedor del proyecto' : 'Ningún contenedor'}>${filter === 'project' ? 'Arranca un servicio o mira «Todos».' : 'Nada coincide.'}<//>`
      : html`<div class="table-scroll"><table class="data-table dk-table" aria-label="Contenedores"><thead><tr><th><span>Contenedor</span></th><th><span>Imagen</span></th><th><span>Estado</span></th><th><span>Puertos</span></th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>${list.map((c) => html`<tr key=${c.id}>
        <td><div class="dk-name"><span class=${cx('dot', c.state === 'running' && (c.health === 'unhealthy' ? 'dot-danger' : 'dot-ok'))} /><div><b>${c.name}</b>${c.project && html`<small class="muted">${c.project}${c.service ? ` · ${c.service}` : ''}</small>`}</div></div></td>
        <td><code class="dk-img">${c.image}</code></td>
        <td><small>${c.status}</small></td>
        <td><small class="mono dk-ports">${[...new Set([...c.ports.matchAll(/:(\d+)->(\d+\/\w+)/g)].map((m) => `${m[1]}→${m[2]}`))].join('  ') || '—'}</small></td>
        <td class="dk-act">${c.state === 'running' ? html`<button type="button" class="icon-btn sm" title=${`Parar ${c.name}`} onClick=${() => act(c, 'stop')}><${Icon} name="stop" size=${15} /></button>` : html`<button type="button" class="icon-btn sm" title=${`Arrancar ${c.name}`} onClick=${() => act(c, 'start')}><${Icon} name="play" size=${15} /></button>`}
          <${Menu} title=${`Opciones de ${c.name}`} items=${() => [{ label: 'Ver los logs', icon: 'scroll', run: () => open(Logs, { p, title: `Logs de ${c.name}`, path: `/docker/logs?id=${c.id}` }) }, c.state === 'running' && { label: 'Entrar en su terminal', icon: 'terminal', run: () => enterContainer(c) }, c.state === 'running' && { label: 'Entrar como root', icon: 'terminal', run: () => enterContainer(c, { root: true }) }, c.state === 'running' && { label: 'Reiniciar', icon: 'refresh', run: () => act(c, 'restart') }, { label: 'Copiar el id', icon: 'copy', run: () => { navigator.clipboard?.writeText(c.id); toast('Copiado'); } }, '-', { label: 'Borrar el contenedor', icon: 'trash', danger: true, run: () => act(c, 'remove') }].filter(Boolean)} /></td>
      </tr>`)}</tbody></table></div>`}
    </div>`;
  }}<//>`;
}

/* ---------- la página ---------- */
/** Servicios de un proyecto (`p`) o, sin él, los globales de este ordenador. */
export function services({ p: project, route }) {
  const p = project || HUB, at = route.sub[0], tab = ['catalogo', 'docker'].includes(at) ? at : 'mios';
  const link = (t) => (project ? href('services', t) : `/services${t ? `/${t}` : ''}`);
  const st = useLoad(() => p.api.get('/services'), [p.id]);
  const pr = useLoad(() => get('/api/hub/tools'), []);
  const need = useLoad(() => (project ? p.api.get('/programs') : Promise.resolve({ programs: [] })), [p.id]);
  const tl = useLoad(() => (project ? p.api.w.get('/tools').catch(() => []) : Promise.resolve([])), [p.id]);
  const again = () => st.reload();
  const reload = async (refresh = false) => pr.set(await get(`/api/hub/tools${refresh === true ? '?refresh=1' : ''}`));
  useEffect(() => stopWatching, []);
  useEffect(() => { if (tab !== 'mios') return undefined; const t = setInterval(() => { if (!document.hidden) void again(); }, 8000); return () => clearInterval(t); }, [tab, p.id]);
  const required = need.data?.programs || [];
  const programs = useMemo(() => (pr.data?.tools || []).map((t) => ({ ...t, required: required.includes(t.id) })), [pr.data, need.data]);
  const setRequired = project && (async (t, on) => { need.set(await p.api.put('/programs', { id: t.id, on })); toast(on ? `${t.name} queda apuntado en el proyecto` : `El proyecto ya no necesita ${t.name}`); });
  const ctx = { all: programs, reload, setRequired, link };
  const items = useMemo(() => [
    ...(st.data?.services || []).map((s) => ({ type: 'service', key: s.id, scope: s.scope, title: s.kind === 'catalog' ? titleOf(s) : s.name, text: s.description ? textOf(s) : s.file, it: s })),
    // En un proyecto, los programas que necesita; los demás del ordenador están en el catálogo y en la página global.
    ...programs.filter((t) => (project ? t.required : t.installed)).map((t) => ({ type: 'program', key: `p:${t.id}`, scope: 'global', title: t.name, text: t.about, it: t })),
    ...(tl.data || []).map((s) => ({ type: 'tool', key: `t:${s.name}`, scope: s.scope === 'global' ? 'global' : 'project', title: s.name, text: s.description, it: s })),
  ], [st.data, programs, tl.data]);
  const newOwn = async () => { const r = await NewOwn({ p, catalog: st.data?.catalog || [] }); if (r) { await again(); navigate(link('')); } };
  return html`<div class="page wide services">
    <${PageHead} title="Servicios" icon="server" desc=${project ? 'Lo que hace falta para trabajar en el proyecto: bases de datos, Penpot, programas y herramientas. Comunes a todo el equipo, privados o globales, y la IA sabe cómo conectarse.' : 'Lo que comparten todos tus proyectos en este ordenador: servicios de Docker y programas como Git, Node o FFmpeg.'}>
      ${project ? html`<${Btn} icon="cube" onClick=${newOwn}>Servicio propio<//>` : html`<${Btn} icon="refresh" onClick=${() => attempt(async () => { await Promise.all([reload(true), again()]); }, 'Comprobado')}>Comprobar de nuevo<//>`}
      ${st.data?.docker && html`<${Btn} icon="terminal" title="Entrar en el contenedor de un servicio" onClick=${() => pickContainer()}>Terminal<//>`}
      <${Btn} kind="primary" icon="plus" href=${link('catalogo')}>Añadir<//>
    <//>
    <${Tabs} value=${tab} href=${(id) => link(id === 'mios' ? '' : id)} tabs=${[{ id: 'mios', name: project ? 'En uso' : 'En este ordenador', icon: 'server', count: st.data && pr.data ? items.length : undefined }, { id: 'catalogo', name: 'Catálogo', icon: 'store', count: st.data && pr.data ? st.data.catalog.length + programs.length : undefined }, { id: 'docker', name: 'Docker', icon: 'cube' }]} />
    ${!LOCAL && html`<${Note} title="Estás entrando desde otro dispositivo">Puedes instalar, arrancar y parar servicios, pero sus botones «Abrir» llevan a <code>localhost</code>, que solo funciona en el ordenador donde está Necodemicon.<//>`}
    ${tab === 'docker' ? html`<${DockerTab} p=${p} project=${st.data?.project || ''} />` : html`<${Loaded} from=${st} rows=${3} height=${120}>${(d) => html`
      ${!d.docker && html`<${Note} kind="warn" title="Docker no está en marcha." actions=${html`<a class="btn btn-sm" href="https://docs.docker.com/get-docker/" target="_blank" rel="noopener noreferrer"><span>Instalar Docker</span></a><${Btn} size="sm" icon="refresh" onClick=${again}>Comprobar<//>`}>Arranca Docker Desktop, o instálalo, para levantar los servicios. Los programas no lo necesitan.<//>`}
      ${tab === 'catalogo' ? html`<${CatalogTab} p=${p} d=${d} programs=${programs} ctx=${ctx} again=${again} newOwn=${newOwn} />` : html`<${Mine} p=${p} d=${d} items=${items} ctx=${ctx} again=${again} newOwn=${newOwn} />`}`}<//>`}
  </div>`;
}
