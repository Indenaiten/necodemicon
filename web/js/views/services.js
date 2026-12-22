// Servicios: lo que el proyecto necesita en marcha (bases de datos, Penpot, AFFiNE…) con Docker, en tres pestañas:
//  · Del proyecto: los añadidos del catálogo, los propios (service/<nombre>) y los compose de las apps.
//  · Catálogo: añadir uno con un clic (avisa si su puerto está ocupado).
//  · Docker: el motor, el espacio que ocupa y todos los contenedores de la máquina.
import { html, useEffect, useMemo, useRef, useState, cx } from '../lib.js';
import { Icon } from '../icons.js';
import { Btn, Copy, Dialog, Empty, Loaded, Log, Menu, Note, PageHead, Tabs, Tag, attempt, confirm, form, open, runDialog, toast, useLoad } from '../ui.js';
import { href } from '../state.js';
import { navigate } from '../router.js';
import { CodeArea } from '../codearea.js';
import { Logo, textOf, titleOf } from '../pieces.js';
import { newTicket } from '../dialogs.js';

const STATE = { running: ['ok', 'en marcha'], partial: ['warn', 'a medias'], exited: ['', 'parado'], stopped: ['', 'parado'], created: ['', 'creado'], restarting: ['warn', 'reiniciando'], paused: ['warn', 'en pausa'], dead: ['danger', 'caído'], removing: ['warn', 'quitándose'] };
const CAT_ICON = { 'Bases de datos': 'layers', 'Búsqueda e IA': 'search', 'Colas y mensajería': 'sync', Correo: 'chat', Almacenamiento: 'folder', Identidad: 'shield', Observabilidad: 'chart', Diseño: 'diagram', 'Notas y conocimiento': 'notebook', Traducción: 'globe', Automatización: 'bolt', 'Escritorio remoto': 'users' };
const KIND = { catalog: ['Catálogo', 'server'], own: ['Propio', 'cube'], app: ['De la app', 'repo'] };
const stateTag = (s) => { const [kind, label] = STATE[s.state] || ['', s.state]; const h = s.state === 'running' && s.health; return html`<${Tag} kind=${s.health === 'unhealthy' ? 'danger' : h === 'starting' ? 'warn' : kind}>${h ? `${label} · ${h === 'healthy' ? 'sano' : h === 'starting' ? 'arrancando' : 'con fallos'}` : label}<//>`; };
const runIt = (p, path, body, title, { autoClose = true } = {}) => runDialog({ title, icon: 'cube', autoClose, run: (onLine) => p.api.stream(path, body, onLine) });

/* ---------- registros ---------- */
function Logs({ p, title, path, close }) {
  const [tail, setTail] = useState(300);
  const [q, setQ] = useState('');
  const st = useLoad(() => p.api.get(`${path}&tail=${tail}`), [tail]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void st.reload(); }, 5000); return () => clearInterval(t); }, [tail]);
  return html`<${Dialog} title=${title} icon="scroll" width=${960} onClose=${() => close()} foot=${html`
    <label class="search sm"><${Icon} name="search" size=${14} /><input type="search" value=${q} placeholder="Filtrar" aria-label="Filtrar los registros" onInput=${(e) => setQ(e.target.value)} /></label>
    <select value=${tail} aria-label="Cuántas líneas" onChange=${(e) => setTail(Number(e.target.value))}>${[100, 300, 1000, 5000].map((n) => html`<option key=${n} value=${n}>Últimas ${n}</option>`)}</select>
    <span class="grow" /><small class="muted">Se actualiza cada 5 s</small><${Btn} icon="refresh" onClick=${st.reload}>Actualizar<//>`}>
    <${Loaded} from=${st} rows=${1} height=${300}>${(d) => { const lines = d.log.split('\n').filter((l) => !q || l.toLowerCase().includes(q.toLowerCase())); return lines.join('').trim() ? html`<${Log} class="tall" lines=${lines.map((line) => ({ line, stream: /\b(error|fatal|exception|panic)\b/i.test(line) ? 'error' : /\bwarn(ing)?\b/i.test(line) ? 'warn' : '' }))} />` : html`<${Empty} small icon="scroll" title=${q ? 'Nada coincide' : 'Sin registros'}>${q ? `Ninguna línea contiene «${q}».` : 'Todavía no ha escrito nada (o no ha arrancado nunca).'}<//>`; }}<//>
  <//>`;
}
const showLogs = (p, s) => open(Logs, { p, title: `Registros de ${s.name}`, path: `/services/logs?id=${encodeURIComponent(s.id)}` });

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
function ServiceCard({ p, s, docker, again }) {
  const on = s.state === 'running', some = on || s.state === 'partial';
  const [kindName, kindIcon] = KIND[s.kind];
  const act = async (action, title) => { await runIt(p, '/services/run', { id: s.id, action }, title, { autoClose: action !== 'pull' && action !== 'build' }); await again(); };
  const remove = async () => {
    const own = s.kind === 'own';
    const ok = await confirm({ title: `¿Quitar ${s.name}?`, text: own ? 'Se paran y se quitan sus contenedores. La carpeta service/ y los datos de sus volúmenes se quedan.' : 'Se paran y se quitan sus contenedores y deja de estar en el proyecto. Los datos de sus volúmenes se conservan.', yes: 'Quitar', danger: true });
    if (ok) { await attempt(() => p.api.post('/services/remove', { id: s.id }), 'Servicio quitado'); await again(); }
  };
  const menu = () => [
    { label: 'Ver los registros', icon: 'scroll', run: () => showLogs(p, s) },
    some && { label: 'Reiniciar', icon: 'refresh', run: () => act('restart', `Reiniciar ${s.name}`) },
    { label: 'Descargar las imágenes nuevas', icon: 'download', hint: 'docker compose pull', run: () => act('pull', `Actualizar ${s.name}`) },
    s.dockerfile && { label: 'Construir la imagen', icon: 'cube', run: () => act('build', `Construir ${s.name}`) },
    s.kind !== 'catalog' && { label: 'Editar el compose', icon: 'edit', run: () => editFiles(p, s) },
    s.kind === 'catalog' && { label: 'Copiar a service/ para cambiarlo', icon: 'copy', hint: 'Un servicio propio con su compose', run: async () => { const r = await attempt(() => p.api.post('/services/own', { from: s.name, name: `${s.name}-propio` })); if (r) { toast(`Copiado en ${r.file}`); await again(); } } },
    s.kind !== 'app' && { label: 'Nuevo ticket sobre esto', icon: 'ticket', run: () => newTicket({ title: `${s.name}: `, refs: [`service:${s.id}`] }) },
    '-',
    s.kind !== 'app' && { label: 'Quitar del proyecto', icon: 'trash', danger: true, run: remove },
    s.kind === 'own' && { label: 'Borrar la carpeta', icon: 'trash', danger: true, run: async () => { if (await confirm({ title: `¿Borrar ${s.dir}?`, text: 'Se quitan sus contenedores y se borra la carpeta con su compose y su Dockerfile. Los volúmenes con datos se quedan.', yes: 'Borrar', danger: true })) { await attempt(() => p.api.post('/services/remove', { id: s.id, files: true }), 'Carpeta borrada'); await again(); } } },
  ].filter(Boolean);
  return html`<article class=${cx('card svc', on && 'on')}>
    <header>
      ${s.kind === 'catalog' ? html`<${Logo} id=${s.name} name=${titleOf(s)} />` : html`<span class="page-icon"><${Icon} name=${kindIcon} size=${18} /></span>`}
      <div class="grow"><h2>${s.kind === 'catalog' ? titleOf(s) : s.name}</h2><small class="muted">${kindName}${s.members > 1 ? ` · ${s.members} contenedores` : ''}${s.kind !== 'catalog' ? html` · <span class="mono">${s.file}</span>` : ''}</small></div>
      ${stateTag(s)}
      <${Menu} title=${`Opciones de ${s.name}`} items=${menu} />
    </header>
    ${s.missing ? html`<p class="small warn"><${Icon} name="alert" size=${14} /> Ya no está en el catálogo. Quítalo o vuelve a añadir su marketplace.</p>` : s.description && html`<p class="muted small svc-desc">${textOf(s)}</p>`}
    ${(s.ports?.length > 0 || s.lan) && html`<div class="facts">${s.ports.slice(0, 6).map((x) => html`<${Tag} key=${x} icon="link" title=${`http://localhost:${x}`}>${x}<//>`)}${s.ports.length > 6 && html`<${Tag}>+${s.ports.length - 6}<//>`}${s.lan && html`<${Tag} kind="warn" icon="globe" title="Sus puertos se abren a la red local, no solo a este equipo">red local<//>`}</div>`}
    ${s.connection && html`<div class="command"><code>${s.connection}</code><${Copy} text=${s.connection} label="Copiar la conexión" /></div>`}
    ${s.login && html`<p class="small muted svc-login"><${Icon} name="user" size=${13} />${s.login}</p>`}
    ${s.missingSecrets?.length > 0 && html`<p class="small muted"><${Icon} name="key" size=${13} /> Usa la contraseña de desarrollo de ${s.missingSecrets.join(', ')}. <a href=${href('secrets')}>Pon la tuya en Secretos</a></p>`}
    ${s.containers?.length > 1 && html`<details class="svc-members"><summary>${s.running || 0} de ${s.total || s.containers.length} en marcha</summary><ul>${s.containers.map((c) => html`<li key=${c.id}><span class=${cx('dot', c.state === 'running' && 'dot-ok', c.state !== 'running' && !/\(0\)/.test(c.status) && 'dot-warn')} /><code>${c.service}</code><small class="muted">${c.status}</small></li>`)}</ul></details>`}
    <footer>
      ${some && s.url && html`<a class="btn btn-sm btn-primary" href=${s.url} target="_blank" rel="noopener noreferrer"><${Icon} name="external" size=${14} /><span>Abrir</span></a>`}
      ${on ? html`<${Btn} size="sm" icon="stop" onClick=${() => act('stop', `Parar ${s.name}`)}>Parar<//>` : html`<${Btn} size="sm" kind=${s.url && some ? '' : 'primary'} icon="play" disabled=${!docker || s.missing} onClick=${() => act('up', `Arrancar ${s.name}`)}>${s.state === 'partial' ? 'Arrancar todo' : 'Arrancar'}<//>`}
      <${Btn} size="sm" kind="ghost" icon="scroll" onClick=${() => showLogs(p, s)}>Registros<//>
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

/* ---------- catálogo ---------- */
function CatalogTab({ p, d, again }) {
  const [q, setQ] = useState(''), [cat, setCat] = useState('');
  const cats = [...new Set(d.catalog.map((c) => c.category))].sort((a, b) => a.localeCompare(b));
  const list = d.catalog.filter((c) => (!cat || c.category === cat) && (!q || `${c.name} ${textOf(c)} ${c.category}`.toLowerCase().includes(q.toLowerCase())));
  const add = async (c) => {
    if (c.conflicts.length && !(await confirm({ title: `El puerto ${c.conflicts.map((x) => x.port).join(', ')} está ocupado`, text: `Lo usa ${[...new Set(c.conflicts.map((x) => x.by))].join(', ')}. Si lo añades, no arrancará mientras el otro siga en marcha (o cambia su puerto copiándolo a service/).`, yes: 'Añadir igualmente' }))) return;
    const r = await runIt(p, '/services/add', { name: c.name }, `Añadir ${c.name}`, { autoClose: false });
    await again();
    if (r?.ok && !r.background) navigate(href('services'));
  };
  return html`<div class="svc-cat">
    <div class="svc-bar">
      <label class="search"><${Icon} name="search" size=${14} /><input type="search" value=${q} placeholder="Buscar en el catálogo" aria-label="Buscar en el catálogo" onInput=${(e) => setQ(e.target.value)} /></label>
      <div class="chips" role="radiogroup" aria-label="Categoría">${['', ...cats].map((c) => html`<button key=${c} type="button" class="chip" role="radio" aria-checked=${cat === c} onClick=${() => setCat(c)}>${c ? html`<${Icon} name=${CAT_ICON[c] || 'server'} size=${13} />${c}` : 'Todas'}</button>`)}</div>
    </div>
    ${list.length === 0 ? html`<${Empty} small icon="search" title="Nada coincide">Prueba con otra palabra o crea un servicio propio.<//>` : html`<div class="svc-grid">${list.map((c) => html`<article key=${c.name} class="card svc-item">
      <header><${Logo} id=${c.name} name=${titleOf(c)} /><div class="grow"><h3>${titleOf(c)}</h3><small class="muted">${c.category}</small></div>
        ${c.added ? html`<${Tag} kind="ok" icon="check">añadido<//>` : html`<${Btn} size="sm" kind="primary" icon="plus" disabled=${!d.docker} title=${d.docker ? 'Lo añade al proyecto y lo arranca' : 'Hace falta Docker'} onClick=${() => add(c)}>Añadir<//>`}</header>
      <p class="small svc-desc">${textOf(c)}</p>
      <div class="facts">
        ${c.members > 1 && html`<${Tag} icon="layers">${c.members} contenedores<//>`}
        ${c.download && html`<${Tag} icon="download" title="Lo que se descarga la primera vez">${c.download}<//>`}
        ${c.ports.slice(0, 4).map((x) => html`<${Tag} key=${x} icon="link">${x}<//>`)}
        ${c.lan && html`<${Tag} kind="warn" icon="globe">red local<//>`}
      </div>
      ${c.conflicts.length > 0 && html`<p class="small warn"><${Icon} name="alert" size=${14} /> El puerto ${c.conflicts.map((x) => `${x.port} (${x.by})`).join(', ')} ya está en uso</p>`}
    </article>`)}</div>`}
    <p class="muted small svc-foot"><${Icon} name="info" size=${14} /> ¿No está el que buscas? <button type="button" class="link-btn" onClick=${async () => { const r = await NewOwn({ p, catalog: d.catalog }); if (r) { await again(); navigate(href('services')); } }}>Crea un servicio propio</button> con su compose, o añade un marketplace con más en Marketplace.</p>
  </div>`;
}

/* ---------- Docker ---------- */
const fmtBytes = (n) => { if (!n) return '—'; const u = ['B', 'kB', 'MB', 'GB', 'TB']; let i = 0; let v = n; while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; } return `${v.toFixed(v < 10 && i ? 1 : 0)} ${u[i]}`; };
const USAGE = { Images: ['Imágenes', 'cube', 'images', 'Borra las imágenes sin etiqueta (las que quedan al actualizar). Las que usa algún contenedor se quedan.'], Containers: ['Contenedores', 'server', 'containers', 'Borra los contenedores parados. Los datos de sus volúmenes se quedan.'], 'Local Volumes': ['Volúmenes', 'layers', null], 'Build Cache': ['Caché de construcción', 'refresh', 'build', 'Borra la caché de docker build: la próxima construcción tardará más.'] };

function DockerTab({ p, project }) {
  const st = useLoad(() => p.api.get('/docker'), []);
  const [filter, setFilter] = useState('project'), [q, setQ] = useState('');
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void st.reload(); }, 10000); return () => clearInterval(t); }, []);
  const mine = (c) => c.project && (c.project === project || c.project.startsWith(`${project}-`));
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
      <p class="muted small dk-engine"><${Icon} name="cube" size=${14} />Docker ${d.engine.version}${d.engine.os ? ` · ${d.engine.os}` : ''}${d.engine.cpus ? ` · ${d.engine.cpus} CPU` : ''}${d.engine.memory ? ` · ${fmtBytes(d.engine.memory)} de memoria` : ''} · ${d.engine.running} en marcha</p>
      <div class="dk-usage">${d.usage.map((u) => { const [label, icon, what, text] = USAGE[u.type] || [u.type, 'server']; const rec = String(u.reclaimable || '').replace(/\s*\(.*\)/, ''); return html`<div key=${u.type} class="card dk-use"><div class="dk-use-head"><${Icon} name=${icon} size=${16} /><b>${label}</b><span class="grow" />${what && !/^0\s*B$/.test(rec) && html`<${Btn} size="sm" kind="ghost" onClick=${() => clean(what, text, label)}>Limpiar<//>`}</div><div class="dk-big">${u.size}</div><small class="muted">${u.total} · ${u.active} en uso${rec && !/^0\s*B$/.test(rec) ? ` · ${rec} recuperables` : ''}</small></div>`; })}</div>
      <div class="svc-bar">
        <div class="seg" role="radiogroup" aria-label="Qué contenedores">${[['project', 'Del proyecto'], ['running', 'En marcha'], ['all', 'Todos']].map(([id, n]) => html`<button key=${id} type="button" role="radio" aria-checked=${filter === id} onClick=${() => setFilter(id)}>${n}</button>`)}</div>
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
          <${Menu} title=${`Opciones de ${c.name}`} items=${() => [{ label: 'Ver los registros', icon: 'scroll', run: () => open(Logs, { p, title: `Registros de ${c.name}`, path: `/docker/logs?id=${c.id}` }) }, c.state === 'running' && { label: 'Reiniciar', icon: 'refresh', run: () => act(c, 'restart') }, { label: 'Copiar el id', icon: 'copy', run: () => { navigator.clipboard?.writeText(c.id); toast('Copiado'); } }, '-', { label: 'Borrar el contenedor', icon: 'trash', danger: true, run: () => act(c, 'remove') }].filter(Boolean)} /></td>
      </tr>`)}</tbody></table></div>`}
    </div>`;
  }}<//>`;
}

/* ---------- la página ---------- */
export function services({ p, route }) {
  const tab = ['catalogo', 'docker'].includes(route.sub[0]) ? route.sub[0] : 'proyecto';
  const st = useLoad(() => p.api.get('/services'), [p.id]);
  const again = () => st.reload();
  useEffect(() => { if (tab !== 'proyecto') return undefined; const t = setInterval(() => { if (!document.hidden) void again(); }, 8000); return () => clearInterval(t); }, [tab]);
  const groups = useMemo(() => { const l = st.data?.services || []; return [['catalog', 'Del catálogo'], ['own', 'Propios · service/'], ['app', 'De las apps']].map(([k, n]) => [k, n, l.filter((s) => s.kind === k)]).filter(([, , x]) => x.length); }, [st.data]);
  const running = (st.data?.services || []).filter((s) => s.state === 'running').length;
  const newOwn = async () => { const r = await NewOwn({ p, catalog: st.data?.catalog || [] }); if (r) await again(); };
  return html`<div class="page wide services">
    <${PageHead} title="Servicios" icon="server" desc="Lo que el proyecto necesita en marcha en tu equipo: bases de datos, correo de pruebas, Penpot, AFFiNE, traducciones… Con Docker, y la IA sabe cómo conectarse.">
      <${Btn} icon="cube" onClick=${newOwn}>Servicio propio<//>
      <${Btn} kind="primary" icon="plus" href=${href('services', 'catalogo')}>Añadir<//>
    <//>
    <${Tabs} value=${tab} href=${(id) => href('services', id === 'proyecto' ? '' : id)} tabs=${[{ id: 'proyecto', name: 'Del proyecto', icon: 'server', count: st.data?.services.length || undefined }, { id: 'catalogo', name: 'Catálogo', icon: 'store', count: st.data?.catalog.length }, { id: 'docker', name: 'Docker', icon: 'cube' }]} />
    ${tab === 'docker' ? html`<${DockerTab} p=${p} project=${st.data?.project || ''} />` : html`<${Loaded} from=${st} rows=${3} height=${120}>${(d) => html`
      ${!d.docker && html`<${Note} kind="warn" title="Docker no está en marcha." actions=${html`<a class="btn btn-sm" href="https://docs.docker.com/get-docker/" target="_blank" rel="noopener noreferrer"><span>Instalar Docker</span></a><${Btn} size="sm" icon="refresh" onClick=${again}>Comprobar<//>`}>Instala Docker Desktop, o arráncalo si ya lo tienes, para levantar los servicios.<//>`}
      ${tab === 'catalogo' ? html`<${CatalogTab} p=${p} d=${d} again=${again} />`
      : !d.services.length ? html`<${Empty} icon="server" title="El proyecto aún no tiene servicios" actions=${html`<${Btn} kind="primary" icon="plus" href=${href('services', 'catalogo')}>Ver el catálogo<//><${Btn} icon="cube" onClick=${newOwn}>Servicio propio<//>`}>PostgreSQL, Redis, un correo de pruebas, Penpot, AFFiNE, Tolgee… con un clic. También aparecen aquí los compose.yaml que ya tengan tus apps.<//>`
      : html`<p class="muted small svc-sum">${running} de ${d.services.length} en marcha</p>${groups.map(([k, n, l]) => html`<section key=${k} class="svc-group"><h3>${n}</h3><div class="svc-grid">${l.map((s) => html`<${ServiceCard} key=${s.id} p=${p} s=${s} docker=${d.docker} again=${again} />`)}</div></section>`)}`}`}<//>`}
  </div>`;
}
