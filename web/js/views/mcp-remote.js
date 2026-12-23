// Acceso remoto al MCP desde ChatGPT, Claude o Gemini: encenderlo, compartir el proyecto, publicarlo con un túnel,
// aprobar las conexiones nuevas (con el código que enseña la app) y revocar conexiones y tokens.
import { html, useEffect, useState, ago } from '../lib.js';
import { Btn, Card, Command, Copy, Dialog, Note, Seg, Switch, Tag, attempt, confirm, form, open, useLoad } from '../ui.js';
import { showTerminal, termSize } from '../terminal.js';
import { loadMcpPending } from '../state.js';
import { ClientMark } from '../icons.js';

const MODES = [{ id: 'read', name: 'Solo leer' }, { id: 'write', name: 'Leer y cambiar' }];
const modeTag = (m) => (m === 'write' ? html`<${Tag} kind="warn">lee y cambia<//>` : html`<${Tag}>solo lee<//>`);

function NewToken({ token, close }) {
  return html`<${Dialog} icon="key" title=${`Token «${token.name}»`} onClose=${() => close()} foot=${html`<span class="grow" /><${Btn} kind="primary" onClick=${() => close()}>Ya lo he copiado<//>`}>
    <${Note} kind="warn" title="Cópialo ahora">No se vuelve a enseñar: Necodemicon solo guarda su huella. Si lo pierdes, revócalo y crea otro.<//>
    <${Command}>${token.token}<//>
    <p class="muted small">Se usa en la cabecera <code>Authorization: Bearer …</code>. Claude lo admite como «clave de API» al añadir el conector; Gemini CLI, en <code>headers</code>.</p>
  <//>`;
}

function Request({ p, r, max, done }) {
  const [mode, setMode] = useState(max === 'write' ? r.mode : 'read');
  const act = (what) => attempt(async () => { await p.api.post(`/mcp/remote/requests/${r.id}/${what}`, { mode }); done(); }, what === 'approve' ? `${r.client} ya puede entrar` : 'Solicitud rechazada');
  return html`<li class="request">
    <${ClientMark} name=${r.client} size=${34} />
    <div class="grow"><b>${r.client}</b><small>Vuelve a ${r.redirectHost} · pide ${r.mode === 'write' ? 'leer y cambiar' : 'leer'} · ${ago(new Date(r.created).toISOString())}</small></div>
    <span class="pair-code" title="Comprueba que es el mismo código que enseña la app">${r.code}</span>
    ${max === 'write' ? html`<${Seg} label="Permiso" value=${mode} onChange=${setMode} options=${MODES} />` : html`<${Tag}>solo lee<//>`}
    <${Btn} kind="primary" icon="check" onClick=${() => act('approve')}>Aprobar<//>
    <${Btn} onClick=${() => act('reject')}>Rechazar<//>
  </li>`;
}

function Publish({ p, d, reload }) {
  const [url, setUrl] = useState(d.publicUrl || '');
  useEffect(() => setUrl(d.publicUrl || ''), [d.publicUrl]);
  const quickOn = d.quick?.running;
  const startQuick = () => attempt(async () => { await p.api.post('/mcp/remote/tunnel', { kind: 'cloudflare' }); await reload(); }, 'Túnel en marcha: copia la URL del proyecto en la app');
  const stopQuick = () => attempt(async () => { await p.api.del('/mcp/remote/tunnel'); await reload(); }, 'Túnel parado');
  const term = (kind) => attempt(async () => showTerminal(await p.api.post('/mcp/remote/tunnel', { kind, ...termSize() })));
  const detect = (kind) => attempt(async () => { await p.api.post('/mcp/remote/tunnel/detect', { kind }); await reload(); }, 'URL detectada');
  const save = () => attempt(async () => { await p.api.put('/mcp/remote/config', { publicUrl: url }); await reload(); }, url ? 'URL pública guardada' : 'URL pública quitada');
  const missing = (bin, name) => !d.tunnels[bin] && html`<${Btn} size="sm" icon="download" href="/services/catalogo">Instalar ${name}<//>`;
  return html`<div class="tunnels">
    <div class="tunnel">
      <h4>Cloudflare Quick Tunnel</h4><p class="muted small">Sin cuenta. La URL cambia cada vez que se arranca, así que hay que volver a añadir el conector. Ideal para probar.</p>
      <div class="toolbar">${missing('cloudflared', 'cloudflared') || (quickOn ? html`<${Tag} kind="ok">en marcha<//><${Btn} size="sm" icon="stop" onClick=${stopQuick}>Parar<//>` : html`<${Btn} size="sm" kind="primary" icon="play" onClick=${startQuick}>Arrancar<//>`)}</div>
    </div>
    <div class="tunnel">
      <h4>Tailscale Funnel</h4><p class="muted small">URL fija en <code>*.ts.net</code>. Necesita una cuenta de Tailscale con Funnel activado.</p>
      <div class="toolbar">${missing('tailscale', 'Tailscale') || html`<${Btn} size="sm" icon="terminal" onClick=${() => term('tailscale')}>Abrir en la terminal<//><${Btn} size="sm" onClick=${() => detect('tailscale')}>Detectar la URL<//>`}</div>
    </div>
    <div class="tunnel">
      <h4>ngrok</h4><p class="muted small">Un dominio fijo y gratuito. Necesita una cuenta de ngrok y guardar su token una vez.</p>
      <div class="toolbar">${missing('ngrok', 'ngrok') || html`<${Btn} size="sm" icon="terminal" onClick=${() => term('ngrok')}>Abrir en la terminal<//><${Btn} size="sm" onClick=${() => detect('ngrok')}>Detectar la URL<//>`}</div>
    </div>
    <form class="tunnel" onSubmit=${(e) => { e.preventDefault(); void save(); }}>
      <h4>Mi propia URL</h4><p class="muted small">Un proxy o un túnel con nombre que ya apunte a <code>127.0.0.1:${d.port}</code>.</p>
      <div class="inline-field"><input type="url" class="mono" aria-label="URL pública" placeholder="https://mcp.midominio.com" value=${url} onInput=${(e) => setUrl(e.target.value)} /><${Btn} type="submit" size="sm">Guardar<//></div>
    </form>
  </div>`;
}

/** El estado del acceso remoto, recargado cada pocos segundos: las solicitudes llegan mientras la persona está en la otra app. */
function useRemote(p) {
  const st = useLoad(() => p.api.get('/mcp/remote'), [p.id]);
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible') void st.reload(); }, 4000); return () => clearInterval(t); }, [p.id]);
  return st;
}

/** Las solicitudes de conexión sin aprobar. Van arriba de la página MCP, en cualquier pestaña. */
export function Pending({ p }) {
  const st = useRemote(p);
  const d = st.data;
  if (!d?.pending?.length) return null;
  const done = async () => { await st.reload(); void loadMcpPending(); };
  return html`<${Card} icon="alert" title=${d.pending.length === 1 ? 'Una IA pide entrar en este proyecto' : `${d.pending.length} IA piden entrar en este proyecto`} desc="Aprueba solo si el código coincide con el que ves en la app que estás conectando. Si no lo has pedido tú, recházala." class="card-attention">
    <ul class="rows">${d.pending.map((r) => html`<${Request} key=${r.id} p=${p} r=${r} max=${d.shared?.mode} done=${done} />`)}</ul>
  <//>`;
}

export function Remote({ p }) {
  const st = useRemote(p);
  const d = st.data;
  if (!d) return null;
  const reload = st.reload;
  const enable = (on) => attempt(async () => { await p.api.put('/mcp/remote/config', { enabled: on }); await reload(); }, on ? 'Acceso remoto encendido' : 'Acceso remoto apagado');
  const turnOff = async () => { if (await confirm({ title: '¿Apagar el acceso remoto?', text: 'Ninguna IA de fuera podrá entrar mientras esté apagado. Las conexiones aprobadas se conservan y vuelven a funcionar al encenderlo.', yes: 'Apagar', danger: true })) await enable(false); };
  const share = (patch) => attempt(async () => { await p.api.put('/mcp/remote/share', patch); await reload(); });
  const revoke = async (kind, x) => {
    if (!(await confirm({ title: `¿Revocar ${kind === 'grants' ? `la conexión de ${x.client}` : `el token «${x.name}»`}?`, text: 'Deja de poder entrar al momento. Para volver habrá que conectar de nuevo.', yes: 'Revocar', danger: true }))) return;
    await attempt(async () => { await p.api.del(`/mcp/remote/${kind}/${x.id}`); await reload(); }, 'Revocado');
  };
  const newToken = async () => {
    const v = await form({ title: 'Nuevo token personal', icon: 'key', submit: 'Crear', intro: 'Para los clientes que se conectan con una cabecera Authorization en lugar de OAuth (Claude con «clave de API», Gemini CLI, MCP Inspector…).', fields: [{ name: 'name', label: 'Para qué es', required: true, placeholder: 'Gemini CLI del portátil' }, { name: 'mode', label: 'Permiso', type: 'choice', value: 'read', options: [{ value: 'read', label: 'Solo leer', icon: 'eye' }, { value: 'write', label: 'Leer y cambiar', hint: d.shared?.mode === 'write' ? 'Tickets, decisiones y ficheros' : 'El proyecto está compartido en solo lectura', icon: 'edit' }] }], onSubmit: (x) => p.api.post('/mcp/remote/tokens', x) });
    if (v) { await open(NewToken, { token: v }); await reload(); }
  };

  if (!d.enabled) return html`<${Card} icon="cloud" title="Acceso remoto · ChatGPT, Claude y Gemini">
    <p>Deja que una IA de la web use este proyecto a través del MCP. Necodemicon abre una puerta aparte, solo para el MCP, en el puerto <code>${d.port}</code> de este ordenador, y un túnel la publica en una URL https.</p>
    <ul class="checks">
      <li>Cada conexión nueva la apruebas tú aquí, comprobando el código que enseña la app.</li>
      <li>OAuth 2.1 con PKCE, tokens que caducan cada hora y se pueden revocar.</li>
      <li>Solo lectura por defecto. Nunca expone el dashboard, los secretos ni los ficheros <code>.env</code>.</li>
      <li>Cada llamada queda en el registro, marcada como remota.</li>
    </ul>
    <div class="toolbar"><${Btn} kind="primary" icon="power" onClick=${() => enable(true)}>Activar el acceso remoto<//></div>
  <//>`;

  const url = d.shared?.url;
  return html`
    <${Card} icon="cloud" title="Acceso remoto · ChatGPT, Claude y Gemini" actions=${html`${d.running ? html`<${Tag} kind="ok" icon="check">puerta abierta<//>` : html`<${Tag} kind="warn">puerta cerrada<//>`}<${Btn} size="sm" icon="power" onClick=${turnOff}>Apagar<//>`}>
      ${!d.running && html`<${Note} kind="warn" title="La puerta no está abierta en este dashboard" actions=${html`<${Btn} size="sm" onClick=${() => enable(true)}>Abrirla aquí<//>`}>Puede que otro dashboard la tenga abierta, o que el puerto ${d.port} esté ocupado.<//>`}
      <div class="share-row">
        <div class="grow"><b>Compartir este proyecto</b><small class="muted">Con su propia URL. Lo que no se comparte no se puede ver desde fuera.</small></div>
        ${d.shared && html`<${Seg} label="Permiso máximo" value=${d.shared.mode} onChange=${(mode) => share({ shared: true, mode })} options=${MODES} />`}
        <${Switch} label="Compartir este proyecto" checked=${!!d.shared} onChange=${(on) => share({ shared: on, mode: 'read' })} />
      </div>
      ${url && html`<div class="url-row"><span class="muted small">URL del MCP</span><code class="grow">${url}</code><${Copy} text=${url} label="Copiar la URL" /></div>
        ${!d.publicUrl && html`<p class="muted small">Esta URL solo funciona en este ordenador. Para ChatGPT, Claude o Gemini, publícala con uno de estos túneles:</p>`}`}
      <h4 class="section-title">Publicación${d.publicUrl ? html` · <span class="mono lower">${d.publicUrl}</span>` : ''}</h4>
      <${Publish} p=${p} d=${d} reload=${reload} />
    <//>
    ${d.shared && html`<div class="halves">
      <${Card} icon="link" title="Conexiones aprobadas">${d.grants.length ? html`<ul class="rows">${d.grants.map((g) => html`<li key=${g.id}><${ClientMark} name=${g.client} size=${28} /><div class="grow"><b>${g.client}</b><small>${g.redirectHost} · desde ${ago(g.created)} · ${g.lastUsed ? `último uso ${ago(g.lastUsed)}` : 'sin usar'}</small></div>${modeTag(g.mode)}<${Btn} size="sm" onClick=${() => revoke('grants', g)}>Revocar<//></li>`)}</ul>` : html`<p class="muted">Ninguna todavía. Aparecen al aprobar una solicitud.</p>`}<//>
      <${Card} icon="key" title="Tokens personales" actions=${html`<${Btn} size="sm" icon="plus" onClick=${newToken}>Crear token<//>`}>${d.tokens.length ? html`<ul class="rows">${d.tokens.map((t) => html`<li key=${t.id}><div class="grow"><b>${t.name}</b><small><span class="mono">${t.hint}</span> · ${t.lastUsed ? `último uso ${ago(t.lastUsed)}` : 'sin usar'}</small></div>${modeTag(t.mode)}<${Btn} size="sm" onClick=${() => revoke('tokens', t)}>Revocar<//></li>`)}</ul>` : html`<p class="muted">Para clientes que no hacen OAuth y mandan una cabecera Authorization.</p>`}<//>
    </div>`}
    ${url && html`<${Card} icon="info" title="Cómo añadirlo en cada app">
      <dl class="dl">
        <div><dt>ChatGPT</dt><dd>Ajustes → Apps y conectores → <b>Añadir servidor MCP personalizado</b>. Pega la URL del MCP, elige OAuth y aprueba aquí la solicitud.</dd></div>
        <div><dt>Claude</dt><dd>Ajustes → Conectores → <b>Añadir conector personalizado</b>. Pega la URL; Claude abre la página de autorización y la apruebas aquí. También admite un token personal como clave de API.</dd></div>
        <div><dt>Gemini CLI</dt><dd><code>gemini mcp add --transport http necodemicon ${url}</code> (hace OAuth) o un token personal en <code>headers</code>.</dd></div>
        <div><dt>Otros</dt><dd>Cualquier cliente MCP con «Streamable HTTP»: la URL y OAuth, o la cabecera <code>Authorization: Bearer</code> con un token personal.</dd></div>
      </dl>
    <//>`}`;
}
