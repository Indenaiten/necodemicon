// Asistentes: instalarlos en el equipo, conectar la cuenta y, en un proyecto, elegir cuáles se usan, sus permisos y el
// chat de OpenCode en el navegador.
import { html, useEffect, useState, cx, LOCAL } from '../lib.js';
import { AssistantMark, Icon, Mage } from '../icons.js';
import { Btn, Card, Copy, Empty, Field, Menu, Note, PageHead, Skeleton, Spinner, Switch, Tabs, Tag, attempt, fail, useLoad } from '../ui.js';
import { change, connectAccount, href, hub, launch, loadAssistants, manageAssistant, project, uninstallAssistant, withAssistant } from '../state.js';
import { dropFrame, frameOf, setFrame, useFrame } from '../frames.js';
import { byName, useList } from '../list.js';

const ABOUT = {
  opencode: 'Código abierto. Funciona con cualquier modelo: Claude, GPT, Gemini, GLM de Z.ai («Z.AI Coding Plan» al conectar la cuenta), modelos locales… Es el que propone Necodemicon.',
  claude: 'El asistente de Anthropic. Necesita una cuenta de Claude o una clave de su API.',
  codex: 'El asistente de OpenAI. Entra con tu cuenta de ChatGPT o con una clave de API.',
  gemini: 'El asistente de Google. Necesita una clave de la API de Gemini o Vertex AI.',
  qwen: 'El asistente de Qwen (Alibaba), derivado de Gemini CLI. Entra con tu cuenta de Qwen o con la clave de un proveedor compatible con OpenAI.',
  copilot: 'El asistente de GitHub para la terminal. Necesita una suscripción de Copilot.',
  grok: 'El agente de xAI para la terminal, que ahora incluye el antiguo Cursor CLI. Entra con tu cuenta de xAI o con una clave de su API.',
  kilo: 'Código abierto, derivado de OpenCode. Funciona con cualquier modelo y con la cuenta de Kilo.',
  kiro: 'El asistente de Kiro (AWS) para la terminal. Entra con tu cuenta de Kiro, de Google o de GitHub.',
  kimi: 'El asistente de Moonshot AI. Entra con tu cuenta de Kimi. No acepta un primer mensaje al abrirse: Necodemicon se lo escribe.',
  vibe: 'El asistente de Mistral AI. Entra con tu cuenta de Mistral o con una clave de su API.',
  muse: 'El asistente de Meta. Es de pago (suscripción o clave de su API) y solo lee los MCP de su configuración personal.',
  openharness: 'Código abierto (HKUDS). Funciona con APIs compatibles con Anthropic u OpenAI y con las suscripciones de Claude, Codex o Copilot.',
};

// Lo que conviene saber antes de instalar o de conectar la cuenta.
const NOTICE = {
  gemini: html`Google ya no deja entrar con una cuenta personal: al conectar la cuenta elige «Use Gemini API Key» (la clave se saca en <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">AI Studio</a>) o «Vertex AI». Para las cuentas personales, Google propone <a href="https://antigravity.google" target="_blank" rel="noreferrer">Antigravity</a>.`,
};

function AssistantCard({ a, update, inProject }) {
  const outdated = a.installed && update?.outdated;
  const toggle = (on) => change((api) => { const list = project.get().data.assistants.filter((x) => x.active).map((x) => x.id); return api.w.post('/assistants', { assistants: on ? [...list, a.id] : list.filter((x) => x !== a.id) }); }, on ? `${a.name} activado en este proyecto` : `${a.name} desactivado`);
  return html`<article class=${cx('assistant', inProject && !a.active && 'off', a.default && 'main')}>
    <header><${AssistantMark} id=${a.id} size=${46} /><div class="grow"><h3>${a.name}${a.default && html` <${Tag} kind="accent">por defecto<//>`}</h3><p>${a.maker}</p></div>
      ${inProject && html`<${Switch} checked=${a.active} label=${`Usar ${a.name} en este proyecto`} title=${a.active ? 'Se usa en este proyecto' : 'No se usa en este proyecto'} onChange=${toggle} />`}
    </header>
    <p class="desc">${ABOUT[a.id]}</p>
    ${NOTICE[a.id] && html`<p class="notice small"><${Icon} name="info" size=${14} /><span>${NOTICE[a.id]}</span></p>`}
    <div class="facts">
      ${a.installed ? html`<${Tag} kind="ok" icon="check">v${a.version}<//>` : a.broken ? html`<${Tag} kind="warn" icon="alert">no responde<//>` : html`<${Tag}>sin instalar<//>`}
      ${outdated && html`<${Tag} kind="warn">hay ${update.latest}<//>`}
      ${a.installed && a.account && html`<${Tag} icon="user">cuenta conectada<//>`}
      ${!a.installed && a.requires && html`<${Tag} kind="warn" icon="alert" title=${a.requires}>${a.requiresTag || 'Falta un requisito'}<//>`}
    </div>
    <footer>
      ${!a.installed ? (a.installable && !a.requires ? html`<${Btn} kind="primary" icon="download" onClick=${() => manageAssistant(a, 'install')}>${a.broken ? 'Reinstalar' : 'Instalar'}<//>`
          : html`<${Btn} kind="primary" icon="external" href=${a.download || a.docs} target="_blank">${a.download ? 'Descargar' : 'Cómo instalarlo'}<//>`)
        : html`${inProject && a.active && html`<${Btn} kind=${a.default ? 'primary' : ''} icon="play" onClick=${() => launch(a.id)}>Abrir<//>`}${outdated && html`<${Btn} icon="download" onClick=${() => manageAssistant(a, 'update')}>Actualizar<//>`}${a.account === false && html`<${Btn} icon="user" onClick=${() => connectAccount(a)}>Conectar cuenta<//>`}`}
      <span class="grow" />
      <${Menu} title=${`Más opciones de ${a.name}`} items=${[
        inProject && a.active && !a.default && { label: 'Usar por defecto', icon: 'star', run: () => change((api) => api.w.post(`/assistants/${a.id}/default`), `${a.name} es el asistente por defecto`) },
        inProject && a.active && a.installed && { label: 'Abrir en otra ventana', icon: 'external', run: () => launch(a.id, 'external') },
        a.installed && { label: a.account ? 'Cambiar de cuenta' : 'Conectar cuenta', icon: 'user', run: () => connectAccount(a) },
        { label: 'Documentación', icon: 'docs', href: a.docs, target: '_blank' },
        a.installed && a.installable && !outdated && { label: 'Reinstalar la última versión', icon: 'refresh', run: () => manageAssistant(a, 'update') },
        a.installed && a.uninstallable && '-', a.installed && a.uninstallable && { label: 'Desinstalar', icon: 'trash', danger: true, run: () => uninstallAssistant(a) },
      ]} />
    </footer>
  </article>`;
}

function Cards({ list, inProject }) {
  const { updates } = hub.use();
  const l = useList(inProject ? 'assistants' : 'hub-assistants', list, {
    noun: ['asistente', 'asistentes'], placeholder: 'Buscar un asistente', text: (a) => [a.name, a.id, ABOUT[a.id]],
    filters: [{ id: 'state', name: 'Estado', seg: true, order: ['active', 'installed', 'outdated', 'off'], of: (a) => [inProject && a.active && 'active', a.installed ? 'installed' : 'off', updates[a.id]?.outdated && a.installed && 'outdated'].filter(Boolean), label: (v) => ({ active: 'En el proyecto', installed: 'Instalados', outdated: 'Por actualizar', off: 'Sin instalar' })[v] }],
    sorts: [{ id: 'own', name: 'Recomendados primero' }, { id: 'name', name: 'Nombre', cmp: byName() }],
  });
  return html`${l.bar}${l.empty && l.none}<div class="assistants">${l.list.map((a) => html`<${AssistantCard} key=${a.id} a=${a} update=${updates[a.id]} inProject=${inProject} />`)}</div>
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
  const key = `opencode:${p.id}:${p.ws}`;
  const st = useLoad(() => p.api.w.get('/opencode'), [p.id, p.ws]);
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
    ${h.assistants ? html`<${Cards} list=${h.assistants} />` : html`<${Skeleton} rows=${3} height=${150} />`}</div>`;
  const active = p.data.assistants.filter((a) => a.active), chat = active.some((a) => a.id === 'opencode');
  return html`<div class=${cx('page wide', tab === 'chat' && 'framed')}>
    <${PageHead} title="Asistentes" icon="bot" desc="Quién trabaja en este proyecto. Todos comparten los mismos recursos, reglas y memoria."><${Btn} icon="refresh" onClick=${recheck}>Comprobar de nuevo<//><//>
    <${Tabs} value=${tab} href=${(id) => href('assistants', id === 'list' ? '' : id)} tabs=${[{ id: 'list', name: 'Asistentes', icon: 'bot', count: active.length }, { id: 'permissions', name: 'Permisos', icon: 'shield' }, chat && { id: 'chat', name: 'Chat', icon: 'chat' }]} />
    ${tab === 'permissions' ? html`<${Permissions} data=${p.data} />` : tab === 'chat' ? html`<${Chat} p=${p} />`
      : html`${!active.length && html`<section class="callout"><${Mage} size=${84} /><div class="grow"><h2>Este proyecto no tiene asistente</h2><p>Activa al menos uno: Necodemicon le prepara los agentes, las reglas y las conexiones.</p></div></section>`}<${Cards} list=${p.data.assistants} inProject />`}
  </div>`;
}
