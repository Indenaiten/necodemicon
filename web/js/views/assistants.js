// Asistentes: instalarlos en el equipo, conectar la cuenta y, en un proyecto, elegir cuáles se usan, sus permisos y el
// chat de OpenCode en el navegador.
import { html, useEffect, useState, cx, plural, LOCAL } from '../lib.js';
import { AssistantMark, Icon, Mage } from '../icons.js';
import { Btn, Card, Copy, Empty, Field, Menu, Note, PageHead, Skeleton, Spinner, Tabs, Tag, attempt, fail, useLoad } from '../ui.js';
import { change, connectAccount, href, hub, launch, loadAssistants, manageAssistant, project, uninstallAssistant, withAssistant } from '../state.js';
import { dropFrame, frameOf, setFrame, useFrame } from '../frames.js';

const ABOUT = {
  opencode: 'Código abierto. Funciona con cualquier modelo: Claude, GPT, Gemini, GLM de Z.ai («Z.AI Coding Plan» al conectar la cuenta), modelos locales… Es el que propone Necodemicon.',
  claude: 'El asistente de Anthropic. Necesita una cuenta de Claude o una clave de su API.',
  codex: 'El asistente de OpenAI. Entra con tu cuenta de ChatGPT o con una clave de API.',
  gemini: 'El asistente de Google. Necesita una clave de la API de Gemini o Vertex AI.',
  copilot: 'El asistente de GitHub para la terminal. Necesita una suscripción de Copilot.',
  grok: 'El agente de xAI para la terminal, que ahora incluye el antiguo Cursor CLI. Entra con tu cuenta de xAI o con una clave de su API.',
};

// Lo que conviene saber antes de conectar la cuenta.
const NOTICE = {
  gemini: html`Google ya no deja entrar con una cuenta personal: al conectar la cuenta elige «Use Gemini API Key» (la clave se saca en <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">AI Studio</a>) o «Vertex AI». Para las cuentas personales, Google propone <a href="https://antigravity.google" target="_blank" rel="noreferrer">Antigravity</a>.`,
};

// Lo que hay que aceptar una vez en cada proyecto para que cargue todo lo que Necodemicon le prepara.
const FIRST = {
  codex: html`La primera vez que lo abras escribe <code>/hooks</code> y acepta los del proyecto: sin eso, lo que hace no sale en la Oficina ni en Actividad.`,
  copilot: html`La primera vez pregunta si confías en la carpeta: di que sí para que cargue los agentes, las conexiones y la actividad.`,
  grok: html`La primera vez pide confiar en la carpeta y en sus hooks (<code>/hooks-trust</code>): hazlo para que lo que hace salga en la Oficina y en Actividad.`,
};

/** Lo que se sabe de él en este ordenador: versión, si hay otra más nueva, y la cuenta. */
function Facts({ a, update }) {
  return html`${a.installed ? html`<${Tag} kind="ok" icon="check">v${a.version}<//>` : a.broken ? html`<${Tag} kind="warn" icon="alert">no responde<//>` : html`<${Tag}>sin instalar<//>`}
    ${a.installed && update?.outdated && html`<${Tag} kind="warn">hay ${update.latest}<//>`}${a.installed && a.account && html`<${Tag} icon="user">cuenta conectada<//>`}`;
}
const setActive = (a, on) => change((api) => { const list = project.get().data.assistants.filter((x) => x.active).map((x) => x.id); return api.w.post('/assistants', { assistants: on ? [...list, a.id] : list.filter((x) => x !== a.id) }); }, on ? `${a.name} activado en este proyecto` : `${a.name} ya no se usa en este proyecto`);
const installButton = (a, label, kind = 'primary') => (a.installable ? html`<${Btn} kind=${kind} icon="download" onClick=${() => manageAssistant(a, 'install')}>${a.broken ? 'Reinstalar' : label}<//>` : html`<${Btn} kind=${kind} icon="external" href=${a.docs} target="_blank">Cómo instalarlo<//>`);
const menuOf = (a, update, inProject) => [
  inProject && a.active && !a.default && { label: 'Usar por defecto', icon: 'star', run: () => change((api) => api.w.post(`/assistants/${a.id}/default`), `${a.name} es el asistente por defecto`) },
  inProject && a.active && a.installed && { label: 'Abrir en otra ventana', icon: 'external', run: () => launch(a.id, 'external') },
  a.installed && { label: a.account ? 'Cambiar de cuenta' : 'Conectar cuenta', icon: 'user', run: () => connectAccount(a) },
  { label: 'Documentación', icon: 'docs', href: a.docs, target: '_blank' },
  a.installed && a.installable && !update?.outdated && { label: 'Reinstalar la última versión', icon: 'refresh', run: () => manageAssistant(a, 'update') },
  inProject && a.active && '-', inProject && a.active && { label: 'Dejar de usarlo aquí', hint: 'Sigue instalado en el ordenador', icon: 'x', run: () => setActive(a, false) },
  a.installed && a.uninstallable && { label: 'Desinstalar', hint: 'Del ordenador, para todos los proyectos', icon: 'trash', danger: true, run: () => uninstallAssistant(a) },
];

/** Uno que se usa en el proyecto (o que está instalado, en la página general). */
function AssistantCard({ a, update, inProject, projects }) {
  return html`<article class=${cx('assistant', a.default && 'main')}>
    <header><${AssistantMark} id=${a.id} size=${46} /><div class="grow"><h3>${a.name}${a.default && html` <${Tag} kind="accent">por defecto<//>`}</h3><p>${a.maker}</p></div><${Menu} title=${`Más opciones de ${a.name}`} items=${menuOf(a, update, inProject)} /></header>
    <p class="desc">${ABOUT[a.id]}</p>
    ${[!a.account && NOTICE[a.id], inProject && FIRST[a.id]].filter(Boolean).map((t, i) => html`<p key=${i} class="notice small"><${Icon} name="info" size=${14} /><span>${t}</span></p>`)}
    <div class="facts"><${Facts} a=${a} update=${update} />${projects > 0 && html`<${Tag} icon="layers">${plural(projects, 'proyecto')}<//>`}</div>
    ${(inProject || !a.installed || update?.outdated || a.account === false) && html`<footer>
      ${!a.installed ? installButton(a, 'Instalar') : html`${inProject && html`<${Btn} kind=${a.default ? 'primary' : ''} icon="play" onClick=${() => launch(a.id)}>Abrir<//>`}${update?.outdated && html`<${Btn} icon="download" onClick=${() => manageAssistant(a, 'update')}>Actualizar<//>`}${a.account === false && html`<${Btn} icon="user" onClick=${() => connectAccount(a)}>Conectar cuenta<//>`}`}
    </footer>`}
  </article>`;
}

/** Los que se pueden añadir, en una fila cada uno. */
function AssistantRow({ a, update, inProject }) {
  // Activarlo sin tenerlo no sirve de nada: primero se instala y, si sale bien, se activa.
  const use = async () => { if (!a.installed && !(await manageAssistant(a, 'install'))) return; await setActive(a, true); };
  return html`<li class="assistant-row"><${AssistantMark} id=${a.id} size=${36} /><div class="grow"><b>${a.name}</b><small>${ABOUT[a.id]}</small></div><span class="tags"><${Facts} a=${a} update=${update} /></span>
    ${inProject && (a.installed || a.installable) ? html`<${Btn} icon=${a.installed ? 'plus' : 'download'} onClick=${use}>${a.installed ? 'Usar en el proyecto' : 'Instalar y usar'}<//>` : installButton(a, 'Instalar', '')}
    <${Menu} class="row-menu" title=${`Más opciones de ${a.name}`} items=${menuOf(a, update, inProject)} /></li>`;
}

function List({ list, inProject }) {
  const { updates, data } = hub.use();
  const on = list.filter((a) => (inProject ? a.active : a.installed || a.broken)).sort((a, b) => !!b.default - !!a.default), off = list.filter((a) => !on.includes(a));
  const uses = (id) => (inProject ? 0 : (data?.projects || []).filter((p) => p.assistants?.includes(id)).length), lost = inProject ? on.filter((a) => !a.installed) : [];
  return html`${lost.length > 0 && html`<${Note} kind="warn" title=${`${lost.map((a) => a.name).join(', ')} ${lost.length === 1 ? 'se usa en este proyecto, pero no está instalado' : 'se usan en este proyecto, pero no están instalados'} en este ordenador.`}>Instálalo desde su tarjeta o quítalo del proyecto en su menú.<//>`}
    ${on.length > 0 && html`<section class="block"><h2 class="section-title">${inProject ? 'En este proyecto' : 'En este ordenador'}</h2><div class="assistants">${on.map((a) => html`<${AssistantCard} key=${a.id} a=${a} update=${updates[a.id]} inProject=${inProject} projects=${uses(a.id)} />`)}</div></section>`}
    ${off.length > 0 && html`<section class="block"><h2 class="section-title">${inProject ? 'También puedes usar' : 'Puedes instalar'}</h2><ul class="assistant-rows">${off.map((a) => html`<${AssistantRow} key=${a.id} a=${a} update=${updates[a.id]} inProject=${inProject} />`)}</ul></section>`}
    <p class="muted small foot-note">Se instalan para todo el ordenador con su paquete o su instalador oficial. Tus cuentas y claves las guarda cada asistente: Necodemicon no las ve.</p>`;
}
const recheck = () => attempt(async () => { await loadAssistants(true); if (project.get().id) await (await import('../state.js')).refresh(); }, 'Comprobado');

/* ---------- permisos ---------- */
const PROFILES = [
  { value: 'strict', label: 'Prudente', hint: 'Pregunta antes de editar, ejecutar comandos o salir a internet', icon: 'shield' },
  { value: 'standard', label: 'Normal', hint: 'Lo que cada asistente trae de fábrica', icon: 'bot' },
  { value: 'open', label: 'Sin preguntas', hint: 'Edita y ejecuta sin pedir permiso. Úsalo en entornos aislados', icon: 'bolt' },
];
function Permissions({ data }) {
  const now = data.permissions, text = (l) => [].concat(l || []).join('\n');
  const [v, setV] = useState({ profile: now.profile || 'standard', allow: text(now.allow), deny: text(now.deny) }), [error, setError] = useState(null);
  const dirty = v.profile !== (now.profile || 'standard') || v.allow !== text(now.allow) || v.deny !== text(now.deny);
  const set = (k) => (x) => { setError(null); setV((s) => ({ ...s, [k]: x })); };
  const save = async () => { try { await project.get().api.w.put('/permissions', v); await change(() => null, 'Permisos guardados'); } catch (e) { setError(e.message); } };
  return html`<${Card} icon="shield" title="Qué pueden hacer solos" desc="Se traduce a la configuración de cada asistente. Los secretos y los ficheros .env están siempre protegidos." foot=${html`<span class="grow">${dirty && html`<span class="muted small">Hay cambios sin guardar</span>`}</span><${Btn} kind="primary" disabled=${!dirty} onClick=${save}>Guardar permisos<//>`}>
    <${Field} f=${{ name: 'profile', label: 'Perfil', type: 'choice', options: PROFILES }} value=${v.profile} set=${set('profile')} />
    <div class="field-row">
      <${Field} f=${{ name: 'allow', label: 'Permitir siempre', type: 'textarea', rows: 5, mono: true, placeholder: 'shell:npm test\nweb', hint: 'Una regla por línea' }} value=${v.allow} set=${set('allow')} />
      <${Field} f=${{ name: 'deny', label: 'No permitir nunca', type: 'textarea', rows: 5, mono: true, placeholder: 'shell:git push\nedit:.github/**', hint: 'Manda sobre lo permitido' }} value=${v.deny} set=${set('deny')} />
    </div>
    ${error && html`<${Note} kind="error">${error}<//>`}
    <p class="muted small">Cada regla es <code>herramienta:patrón</code>. Herramientas: <code>shell</code> (comandos), <code>edit</code> (editar), <code>read</code> (leer), <code>web</code> y <code>mcp</code>. Sin patrón vale para todo.</p>
  <//>`;
}

/* ---------- chat de OpenCode ---------- */
function Chat({ p }) {
  const key = `opencode:${p.id}`;
  const st = useLoad(() => p.api.w.get('/opencode'), [p.id]);
  const [busy, setBusy] = useState(false), [seen, setSeen] = useState(false);
  const running = st.data?.state === 'running';
  // El enlace de emparejamiento vale una vez: deja una sesión y entra sin pedir la contraseña.
  const enter = async (info) => { if (frameOf(key)) return; const pair = await p.api.w.post('/opencode/pair').catch(() => ({ url: info.url })); setFrame(key, { url: pair.url, title: 'Chat de OpenCode', project: p.id }); };
  useEffect(() => { if (running) void enter(st.data); }, [running]);
  const slot = useFrame(key, running);
  const start = async () => { setBusy(true); const info = await withAssistant('opencode', () => p.api.w.post('/opencode/start')); setBusy(false); if (info?.state) st.set(info); };
  const stop = async () => { dropFrame(key); await p.api.w.post('/opencode/stop'); await st.reload(); };
  if (!LOCAL) return html`<${Empty} title="El chat web de OpenCode solo se abre en su ordenador" actions=${html`<${Btn} kind="primary" icon="play" onClick=${() => launch('opencode', 'integrated')}>Abrir OpenCode en la terminal<//>`}>OpenCode lo sirve en una dirección que solo existe en el ordenador donde está Necodemicon. Desde aquí, abre una sesión con tu asistente: se ve en la terminal del dashboard.<//>`;
  if (!st.data) return html`<${Skeleton} rows=${1} height=${220} />`;
  if (!running) return html`<${Empty} title="Habla con OpenCode sin salir de aquí" actions=${busy ? html`<${Spinner} label="Arrancando OpenCode…" />` : html`<${Btn} kind="primary" icon="chat" onClick=${start}>Abrir el chat<//>`}>Es la interfaz web del propio OpenCode, con los agentes, las skills y las conexiones de este proyecto. Solo se puede entrar desde este ordenador.<//>`;
  return html`<div class="frame-bar"><${Tag} kind="ok" icon="check">En marcha<//><span class="muted small">Si pide contraseña, el usuario es <code>opencode</code> y la clave</span><code>${seen ? st.data.password : '••••••••'}</code><${Btn} icon="eye" size="sm" title="Ver la contraseña" aria-label="Ver la contraseña" onClick=${() => setSeen(!seen)} /><${Copy} text=${st.data.password} label="Copiar la contraseña" /><span class="grow" />
    <${Btn} size="sm" icon="external" onClick=${async () => { const x = await p.api.w.post('/opencode/pair').catch(() => ({ url: st.data.url })); window.open(x.url, '_blank', 'noopener'); }}>En otra pestaña<//><${Btn} size="sm" icon="stop" onClick=${() => stop().catch(fail)}>Parar<//></div><div class="frame-slot" ref=${slot} />`;
}

export function assistants({ route, p }) {
  const h = hub.use();
  const tab = p ? route.sub[0] || 'list' : 'list';
  if (!p) return html`<div class="page wide"><${PageHead} title="Asistentes" icon="bot" desc="Los programas de IA que escriben el código. Instálalos aquí y úsalos en cualquier proyecto."><${Btn} icon="refresh" onClick=${recheck}>Comprobar de nuevo<//><//>
    ${h.assistants ? html`<${List} list=${h.assistants} />` : html`<${Skeleton} rows=${3} height=${150} />`}</div>`;
  const active = p.data.assistants.filter((a) => a.active), chat = active.some((a) => a.id === 'opencode');
  return html`<div class=${cx('page wide', tab === 'chat' && 'framed')}>
    <${PageHead} title="Asistentes" icon="bot" desc="Quién trabaja en este proyecto. Todos comparten los mismos recursos, reglas y memoria."><${Btn} icon="refresh" onClick=${recheck}>Comprobar de nuevo<//><//>
    <${Tabs} value=${tab} href=${(id) => href('assistants', id === 'list' ? '' : id)} tabs=${[{ id: 'list', name: 'Asistentes', icon: 'bot', count: active.length }, { id: 'permissions', name: 'Permisos', icon: 'shield' }, chat && { id: 'chat', name: 'Chat', icon: 'chat' }]} />
    ${tab === 'permissions' ? html`<${Permissions} data=${p.data} />` : tab === 'chat' ? html`<${Chat} p=${p} />`
      : html`${!active.length && html`<section class="callout"><${Mage} size=${84} /><div class="grow"><h2>Este proyecto no tiene asistente</h2><p>Activa al menos uno: Necodemicon le prepara los agentes, las reglas y las conexiones.</p></div></section>`}${p.data.gone?.length > 0 && html`<${Note} title=${`${p.data.gone.join(', ')} ya no ${p.data.gone.length === 1 ? 'está' : 'están'} en Necodemicon.`} actions=${html`<${Btn} size="sm" onClick=${() => change((api) => api.w.post('/assistants', { assistants: active.map((a) => a.id) }), 'Lista de asistentes guardada')}>Entendido<//>`}>El proyecto sigue con ${active.map((a) => a.name).join(', ')}. En tu ordenador ${p.data.gone.length === 1 ? 'sigue instalado' : 'siguen instalados'}.<//>`}<${List} list=${p.data.assistants} inProject />`}
  </div>`;
}
