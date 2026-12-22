// Recursos del proyecto: agentes, skills, prompts, reglas, conexiones MCP, hooks, herramientas, componentes y plantillas.
import { html, store, useEffect, useState, cx, matches, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon, KINDS } from '../icons.js';
import { Btn, Card, Command, Copy, Dot, Empty, Field, Loaded, Menu, Note, PageHead, Search, Spinner, Tabs, Tag, attempt, confirm, runDialog, toast, useLoad } from '../ui.js';
import { change, changed, href, openFolder, project } from '../state.js';
import { navigate, projectHref } from '../router.js';
import { HOOK_EVENTS, hookForm, mcpForm, newResource, runAgent, runPrompt, secretForm } from '../dialogs.js';
import { Editor } from '../editor.js';
import { Markdown, splitFront } from '../md.js';

const ORDER = Object.keys(KINDS);
const pathOf = (kind, name) => `/resources/${kind}/${enc(name)}`;

/** De dónde sale un recurso. */
export function OriginTag({ r }) {
  if (r.missing) return html`<${Tag} kind="danger" icon="alert">no se encuentra<//>`;
  if (r.inherited) return html`<${Tag} icon="layers" title="Viene del workspace principal">heredado<//>`;
  if (r.fromTemplate) return html`<${Tag} kind="accent" title="Lo trae una plantilla">plantilla ${r.origin}<//>`;
  if (r.origin === 'local') return html`<${Tag} kind="ok" title="Está en este proyecto: puedes editarlo">propio<//>`;
  return html`<${Tag} title="Viene del marketplace">${r.origin === 'builtin' ? 'Necodemicon' : r.origin}<//>`;
}

/* ---------- quitar y personalizar ---------- */
const customize = (kind, name) => change((api) => api.w.post(`${pathOf(kind, name)}/customize`), 'Ya tienes tu propia copia en el proyecto');
async function remove(kind, r) {
  const own = r.origin === 'local', k = KINDS[kind];
  const yes = await confirm({ title: `¿Quitar ${r.name}?`, text: own ? 'Los asistentes dejarán de verlo. Sus ficheros van a la papelera del proyecto (.necodemicon/cache/papelera).' : `Los asistentes dejarán de verlo. Puedes volver a añadir ${k.one === 'regla' || k.one === 'skill' || k.one === 'herramienta' ? 'esta' : 'este'} ${k.one} desde el marketplace.`, yes: own ? 'Eliminar' : 'Quitar', danger: true });
  if (yes && await change((api) => api.w.del(`${pathOf(kind, r.name)}${own ? '?files=1' : ''}`), `${r.name} ${own ? 'eliminado' : 'quitado'}`)) void navigate(href('resources', kind));
}
/** Acciones comunes a todos los recursos. */
function ResourceMenu({ kind, r, path, extra = [] }) {
  return html`<${Menu} title=${`Más opciones de ${r.name}`} items=${[
    ...extra,
    path && { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(path) },
    r.origin !== 'local' && !r.missing && { label: 'Hacer una copia propia', hint: 'Para cambiarlo a tu gusto', icon: 'copy', run: () => customize(kind, r.name) },
    r.inherited ? { label: 'Ver en el workspace principal', icon: 'layers', href: projectHref(project.get().id, 'root', 'resources', [kind, r.name]) } : !r.fromTemplate && { label: r.origin === 'local' ? 'Eliminar' : 'Quitar del proyecto', icon: 'trash', danger: true, run: () => remove(kind, r) },
  ]} />`;
}
function Head({ kind, r, path, children, extra }) {
  return html`<header class="detail-head"><a class="icon-btn only-narrow" href=${href('resources', kind)} aria-label="Volver a la lista"><${Icon} name="left" /></a>
    <span class="page-icon"><${Icon} name=${KINDS[kind].icon} size=${20} /></span>
    <div class="grow"><h2>${r.name}</h2><div class="facts"><${OriginTag} r=${r} />${path && html`<span class="muted small mono">${path}</span>`}</div></div>
    <div class="actions">${children}<${ResourceMenu} kind=${kind} r=${r} path=${path} extra=${extra} /></div>
  </header>${r.description && html`<p class="lead">${r.description}</p>`}
  ${r.fromTemplate && html`<p class="muted small">Lo trae la plantilla <a href=${href('resources', 'templates')}>${r.origin}</a>. Para quitarlo, quita la plantilla; para cambiarlo, haz una copia propia.</p>`}`;
}

/* ---------- agentes, skills, prompts y reglas ---------- */
// Cómo se usa un prompt en cada asistente: al aplicar la configuración se convierte en uno de sus comandos.
const PROMPT_USE = {
  claude: (n) => [`/${n}`, 'en Claude Code'],
  opencode: (n) => [`/${n}`, 'en OpenCode'],
  gemini: (n) => [`/${n}`, 'en Gemini CLI'],
  qwen: (n) => [`/${n}`, 'en Qwen Code'],
  copilot: (n) => [`/${n}`, 'en el chat de Copilot de VS Code'],
  codex: (n) => [`$prompt-${n}`, 'en Codex, que lo tiene como skill'],
  grok: (n) => [`/prompt-${n}`, 'en Grok Build, que lo tiene como skill'],
  kilo: (n) => [`/${n}`, 'en Kilo Code'],
  kiro: (n) => [`/${n}`, 'en Kiro CLI'],
  kimi: (n) => [`/skill:prompt-${n}`, 'en Kimi Code, que lo tiene como skill'],
  vibe: (n) => [`/prompt-${n}`, 'en Mistral Vibe, que lo tiene como skill'],
  muse: (n) => [`/prompt-${n}`, 'en Muse Code, que lo tiene como skill'],
  openharness: (n) => [`prompt-${n}`, 'en OpenHarness: pídele que use esa skill'],
};
function PromptUse({ p, name }) {
  const active = p.data.assistants.filter((a) => a.active && PROMPT_USE[a.id]);
  return html`<div class="card use"><h3 class="sub">Cómo se usa</h3>
    <dl class="dl">
      <div><dt>Desde aquí</dt><dd>Con <b>Lanzar</b>: eliges el asistente, escribes los datos (sustituyen a <code>$ARGUMENTS</code>) y se pone a trabajar en una terminal.</dd></div>
      ${active.map((a) => { const [cmd, where] = PROMPT_USE[a.id](name); return html`<div key=${a.id}><dt>${a.name}</dt><dd><code>${cmd}</code> ${where}, seguido de los datos <${Copy} text=${cmd} /></dd></div>`; })}
    </dl>
    ${!active.length && html`<p class="muted small">Activa un asistente para usarlo también como comando.</p>`}
  </div>`;
}
const FRONT = { tools: 'Herramientas', model: 'Modelo', 'argument-hint': 'Datos que pide', globs: 'Ficheros', paths: 'Ficheros', mode: 'Modo', temperature: 'Temperatura' };
function TextDetail({ p, kind, r }) {
  const st = useLoad(() => p.api.w.get(pathOf(kind, r.name)), [kind, r.name, p.ws, r.origin]);
  const [edit, setEdit] = useState(false);
  useEffect(() => setEdit(false), [kind, r.name]);
  const own = st.data?.editable;
  const begin = async () => { if (!own && !(await customize(kind, r.name))) return; setEdit(true); };
  const save = async (text) => { await p.api.w.put(pathOf(kind, r.name), { text }); await st.reload(); await changed('Guardado'); };
  return html`<${Head} kind=${kind} r=${r} path=${st.data?.path}>
      ${!edit && html`<${Btn} icon=${own ? 'edit' : 'copy'} disabled=${!st.data} title=${own ? '' : 'Se copia al proyecto y se abre para editarlo'} onClick=${begin}>${own ? 'Editar' : 'Personalizar'}<//>`}
      ${kind === 'agents' && html`<${Btn} kind="primary" icon="play" onClick=${() => runAgent(r.name)}>Lanzar<//>`}
      ${kind === 'prompts' && html`<${Btn} kind="primary" icon="play" onClick=${() => runPrompt(r.name)}>Lanzar<//>`}
    <//>
    <${Loaded} from=${st} rows=${1} height=${240}>${(f) => {
      if (edit && f.editable) return html`<${Editor} value=${f.text} onSave=${save} onClose=${() => setEdit(false)} preview=${{}} label=${`Contenido de ${r.name}`} />`;
      const { front, body } = splitFront(f.text);
      const facts = (front || '').split(/\r?\n/).map((l) => /^([\w-]+):\s*(.+)$/.exec(l)).filter((m) => m && FRONT[m[1]]);
      return html`${facts.length > 0 && html`<dl class="dl">${facts.map(([, k, v]) => html`<div key=${k}><dt>${FRONT[k]}</dt><dd>${v.replace(/^["'[]|["'\]]$/g, '')}</dd></div>`)}</dl>`}${kind === 'prompts' && html`<${PromptUse} p=${p} name=${r.name} />`}<div class="paper"><${Markdown} text=${body} /></div>`;
    }}<//>`;
}

/* ---------- hooks ---------- */
const TOOL = { edit: 'editar', shell: 'ejecutar comandos', read: 'leer' };
function HookDetail({ kind, r }) {
  const d = r.data || {};
  return html`<${Head} kind=${kind} r=${r}><${Btn} icon="edit" onClick=${() => hookForm(r)}>Editar<//><//>
    <dl class="dl"><div><dt>Cuándo</dt><dd>${HOOK_EVENTS.find((e) => e.value === d.event)?.label || d.event}</dd></div>
      ${/tool/.test(d.event) && html`<div><dt>Con qué</dt><dd>${d.matcher ? d.matcher.split('|').map((x) => TOOL[x] || x).join(', ') : 'cualquier herramienta'}</dd></div>`}
      <div><dt>Tiempo máximo</dt><dd>${d.timeout || 30} segundos</dd></div></dl>
    <div><h3 class="sub">Comando</h3><${Command}>${d.command}<//></div>
    ${Object.entries(d.commands || {}).map(([k, v]) => html`<div key=${k}><h3 class="sub">En ${k}</h3><${Command}>${String(v)}<//></div>`)}
    <p class="muted small">Si el comando falla antes de usar una herramienta, el asistente no la usa.</p>`;
}

/* ---------- conexiones MCP ---------- */
const checks = store({ busy: false, map: {} });
const STATE = { connected: ['ok', 'conectado', 'check'], auth: ['warn', 'pide iniciar sesión', 'key'], error: ['danger', 'no responde', 'alert'] };
const key = (p, name) => `${p.id}/${p.ws}/${name}`;
async function verify(p, name) {
  checks.set({ busy: name || true });
  await attempt(async () => { const list = await p.api.w.post('/mcps/verify', name ? { name } : {}); checks.set((s) => ({ map: { ...s.map, ...Object.fromEntries(list.map((x) => [key(p, x.name), x])) } })); });
  checks.set({ busy: false });
}
const secretsOf = (d) => [...new Set([...(d.secrets || []), ...[...JSON.stringify([d.url, d.args, d.env, d.headers]).matchAll(/\{\{\s*secret:([\w-]+)\s*\}\}/g)].map((m) => m[1])])];
function McpDetail({ p, kind, r }) {
  const { busy, map } = checks.use(), d = r.data || {}, now = map[key(p, r.name)], need = secretsOf(d);
  const secrets = useLoad(() => (need.length ? p.api.get('/secrets') : Promise.resolve(null)), [r.name, need.join()]);
  const have = new Set((secrets.data?.items || []).map((s) => s.name));
  return html`<${Head} kind=${kind} r=${r}><${Btn} icon="edit" onClick=${() => mcpForm(r)}>Editar<//><${Btn} kind="primary" icon="plug" busy=${busy === r.name} onClick=${() => verify(p, r.name)}>Probar conexión<//><//>
    ${now && html`<${Note} kind=${{ connected: 'ok', auth: 'warn', error: 'error' }[now.status]} title=${`${STATE[now.status][1][0].toUpperCase()}${STATE[now.status][1].slice(1)}.`}>${now.detail}<//>`}
    <dl class="dl">${d.url ? html`<div><dt>Dirección</dt><dd class="mono">${d.url}</dd></div>` : html`<div><dt>Programa</dt><dd class="mono">${[d.command, ...(d.args || [])].join(' ')}</dd></div>`}
      ${Object.entries(d.env || {}).map(([k, v]) => html`<div key=${k}><dt class="mono">${k}</dt><dd class="mono">${String(v)}</dd></div>`)}
      ${Object.entries(d.headers || {}).map(([k, v]) => html`<div key=${k}><dt class="mono">${k}</dt><dd class="mono">${String(v)}</dd></div>`)}
      ${d.requires && html`<div><dt>Necesita</dt><dd>${d.requires}</dd></div>`}${d.license && html`<div><dt>Licencia</dt><dd>${d.license}</dd></div>`}</dl>
    ${need.length > 0 && html`<div><h3 class="sub">Contraseñas y claves</h3><ul class="rows">${need.map((n) => html`<li key=${n}><${Icon} name="key" /><div class="grow"><b class="mono">${n}</b><small>${!secrets.data ? '…' : have.has(n) ? 'Guardada y cifrada' : 'Falta: sin ella no se podrá conectar'}</small></div>${secrets.data && html`<${Btn} size="sm" kind=${have.has(n) ? '' : 'primary'} onClick=${async () => { if (await secretForm({ name: n })) await secrets.reload(); }}>${have.has(n) ? 'Cambiar' : 'Guardar'}<//>`}</li>`)}</ul></div>`}
    ${d.info && html`<p><a href=${d.info} target="_blank" rel="noopener noreferrer">Más información sobre esta conexión</a></p>`}`;
}

/* ---------- herramientas ---------- */
const ACTION = { install: ['Instalar', 'download'], update: ['Actualizar', 'refresh'], uninstall: ['Desinstalar', 'trash'] };
function Goal({ p, tool, g }) {
  const [v, setV] = useState(() => Object.fromEntries(g.inputs.map((i) => [i.name, i.default ?? ''])));
  const missing = g.inputs.find((i) => i.required && !String(v[i.name]).trim());
  const run = () => runDialog({ title: `${tool} · ${g.name}`, run: (onLine) => p.api.w.stream(`/tools/${enc(tool)}/goals/${enc(g.name)}`, { inputs: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '')) }, onLine) });
  return html`<div class="goal"><div class="grow"><b>${g.name}</b><small>${g.description}</small>
    ${g.inputs.length > 0 && html`<div class="field-row">${g.inputs.map((i) => html`<${Field} key=${i.name} f=${{ name: i.name, label: i.name, hint: i.description, required: i.required }} value=${v[i.name]} set=${(x) => setV((s) => ({ ...s, [i.name]: x }))} />`)}</div>`}</div>
    <${Btn} icon="play" disabled=${!!missing} title=${missing ? `Falta ${missing.name}` : ''} onClick=${run}>Ejecutar<//></div>`;
}
function ToolDetail({ p, kind, r, tools }) {
  const info = useLoad(() => p.api.w.get(`/tools/${enc(r.name)}`), [r.name, p.ws, r.origin]);
  const file = useLoad(() => p.api.w.get(pathOf(kind, r.name)), [r.name, p.ws, r.origin]);
  const [edit, setEdit] = useState(false);
  const s = tools.data?.find((t) => t.name === r.name);
  const act = async (action) => {
    if (action === 'uninstall' && !(await confirm({ title: `¿Desinstalar ${r.name}?`, text: info.data?.commands.uninstall, yes: 'Desinstalar', danger: true }))) return;
    await runDialog({ title: `${ACTION[action][0]} ${r.name}`, run: (onLine) => p.api.w.stream(`/tools/${enc(r.name)}/action`, { action }, onLine) });
    await tools.reload();
  };
  const saveConfig = async (text) => { let config; try { config = JSON.parse(text || '{}'); } catch { throw new Error('No es un JSON válido'); } await p.api.w.put(`/tools/${enc(r.name)}/config`, { config }); await changed('Configuración guardada'); await info.reload(); };
  const saveFile = async (text) => { await p.api.w.put(pathOf(kind, r.name), { text }); await Promise.all([file.reload(), info.reload(), tools.reload()]); await changed('Guardado'); };
  return html`<${Head} kind=${kind} r=${r} path=${file.data?.path} extra=${s ? [
      s.actions.includes('health') && { label: 'Comprobar', icon: 'heart', run: async () => { const x = await p.api.w.post(`/tools/${enc(r.name)}/health`); toast(`${r.name}: ${x.detail || x.health}`, x.health === 'unhealthy' ? 'error' : 'ok'); await tools.reload(); } },
      s.status === 'installed' && s.actions.includes('install') && { label: 'Volver a instalar', icon: 'download', run: () => act('install') },
      s.status === 'installed' && s.actions.includes('uninstall') && { label: 'Desinstalar', icon: 'trash', danger: true, run: () => act('uninstall') }, '-'] : []}>
      ${file.data?.editable && !edit && html`<${Btn} icon="edit" onClick=${() => setEdit(true)}>Editar<//>`}
      ${s?.status === 'missing' && s.actions.includes('install') && html`<${Btn} kind="primary" icon="download" onClick=${() => act('install')}>Instalar<//>`}
      ${s?.status === 'installed' && s.actions.includes('update') && html`<${Btn} icon="refresh" onClick=${() => act('update')}>Actualizar<//>`}
    <//>
    ${edit && file.data ? html`<${Editor} value=${file.data.text} label="Ficha de la herramienta" hint="tool.yaml" onSave=${saveFile} onClose=${() => setEdit(false)} />` : html`<${Loaded} from=${info} rows=${2} height=${120}>${(x) => html`
      <dl class="dl"><div><dt>Estado</dt><dd>${s ? html`<${Dot} kind=${s.status !== 'installed' ? 'warn' : s.health === 'unhealthy' ? 'danger' : 'ok'} /> ${s.status !== 'installed' ? 'Sin instalar' : s.health === 'unhealthy' ? 'Instalada, pero no responde' : 'Lista'}${s.statusDetail ? ` · ${s.statusDetail}` : ''}` : html`<${Spinner} label="Comprobando…" />`}</dd></div>
        <div><dt>Alcance</dt><dd>${x.scope === 'global' ? 'Todo el equipo' : 'Este proyecto'}</dd></div>${x.version && html`<div><dt>Versión</dt><dd>${x.version}</dd></div>`}</dl>
      ${x.goals.length > 0 && html`<div><h3 class="sub">Qué puede hacer</h3>${x.goals.map((g) => html`<${Goal} key=${r.name + g.name} p=${p} tool=${r.name} g=${g} />`)}</div>`}
      ${Object.keys(x.commands).length > 0 && html`<details class="fold"><summary>Comandos que usa</summary><dl class="dl">${Object.entries(x.commands).map(([a, c]) => html`<div key=${a}><dt>${ACTION[a]?.[0] || { check: 'Comprobar si está', health: 'Comprobar que responde' }[a] || a}</dt><dd class="mono">${c || 'no disponible en este sistema'}</dd></div>`)}</dl></details>`}
      ${!r.fromTemplate && !r.inherited && html`<details class="fold"><summary>Configuración</summary><p class="muted small">Cada clave llega a los comandos como <code>{{config.clave}}</code> y en el entorno como <code>NECO_CONFIG_CLAVE</code>.</p><${Editor} value=${JSON.stringify(x.config || {}, null, 2)} label="Configuración en JSON" onSave=${saveConfig} /></details>`}
    `}<//>`}`;
}

/* ---------- componentes ---------- */
const tests = store({ map: {} });
const previewUrl = (p, c) => p.api.w.url(`/components/${enc(c.name)}/preview/${String(c.preview).split('/').map(enc).join('/')}`);
async function testAll(p, names) {
  await runDialog({ title: names.length > 1 ? 'Probar todos los componentes' : `Probar ${names[0]}`, icon: 'flask', okText: 'Todo pasa', failText: 'Hay tests que fallan', run: async (onLine) => {
    let ok = true;
    for (const n of names) {
      if (names.length > 1) onLine({ stream: 'info', line: `▸ ${n}` });
      const r = await p.api.w.stream(`/components/${enc(n)}/test`, {}, onLine).catch((e) => ({ ok: false, error: e.message }));
      tests.set((s) => ({ map: { ...s.map, [key(p, n)]: !!r.ok } }));
      if (r.error) onLine({ stream: 'error', line: r.error });
      ok &&= !!r.ok;
    }
    return { ok };
  } });
}
const TestTag = ({ p, c }) => { const t = tests.use().map[key(p, c.name)]; return !c.test ? html`<${Tag}>sin test<//>` : t === undefined ? html`<${Tag} icon="flask">con test<//>` : t ? html`<${Tag} kind="ok" icon="check">test en verde<//>` : html`<${Tag} kind="danger" icon="x">test en rojo<//>`; };
function Gallery({ p, list, comps }) {
  const by = Object.fromEntries((comps.data || []).map((c) => [c.name, c]));
  return html`<div class="gallery">${list.map((r) => { const c = by[r.name] || { name: r.name, ...r.data }; return html`<article key=${r.name} class="comp">
    <div class="comp-view">${c.preview && !r.missing ? html`<iframe loading="lazy" tabindex="-1" sandbox="allow-scripts" title=${`Vista previa de ${r.name}`} src=${previewUrl(p, c)} />` : html`<span class="comp-none"><${Icon} name=${c.type === 'snippet' ? 'code' : 'cube'} size=${26} />${c.type === 'snippet' ? 'Función' : 'Sin vista previa'}</span>`}</div>
    <div class="comp-body"><h3><a href=${href('resources', ['components', r.name])}>${r.name}</a></h3><p>${r.description}</p><div class="facts"><${OriginTag} r=${r} />${!r.missing && html`<${TestTag} p=${p} c=${c} />`}</div></div>
  </article>`; })}</div>`;
}
const designEmbed = (url) => { try { const u = new URL(url); if (/(^|\.)figma\.com$/.test(u.hostname)) return `https://www.figma.com/embed?embed_host=necodemicon&url=${encodeURIComponent(url)}`; if (/(^|\.)penpot\.app$/.test(u.hostname)) return url; } catch { /* no es una dirección */ } return null; };
function ComponentDetail({ p, kind, r, comps }) {
  const c = comps.data?.find((x) => x.name === r.name);
  const res = useLoad(() => p.api.w.get(pathOf(kind, r.name)), [r.name, p.ws, r.origin]);
  const [tab, setTab] = useState(null), [tick, setTick] = useState(0);
  const files = c ? [...new Set([...(c.files || []), ...(c.all || []).filter((f) => f !== c.preview)])] : [];
  const now = tab || (c?.preview ? 'preview' : files[0]) || 'card';
  const code = useLoad(() => (files.includes(now) ? p.api.w.get(`/components/${enc(r.name)}/file?path=${enc(now)}`) : Promise.resolve(null)), [r.name, now, !!c]);
  useEffect(() => setTab(null), [r.name]);
  const embed = c?.design && designEmbed(c.design);
  if (!c) return html`<${Head} kind=${kind} r=${r} /><${Loaded} from=${comps} rows=${1} height=${260}>${() => html`<${Note} kind="warn">No se ha podido leer este componente.<//>`}<//>`;
  return html`<${Head} kind=${kind} r=${r} path=${res.data?.path}>${c.test && html`<${Btn} kind="primary" icon="flask" onClick=${() => testAll(p, [r.name])}>Probar<//>`}<//>
    <div class="facts">${[].concat(c.stack || []).map((s) => html`<${Tag} key=${s}>${s}<//>`)}<${TestTag} p=${p} c=${c} /></div>
    <${Tabs} value=${now} onChange=${setTab} tabs=${[c.preview && { id: 'preview', name: 'Vista previa', icon: 'eye' }, embed && { id: 'design', name: 'Diseño', icon: 'layers' }, ...files.map((f) => ({ id: f, name: f, icon: 'file' })), res.data?.editable && { id: 'card', name: 'Ficha', icon: 'edit' }]} />
    ${now === 'preview' ? html`<div class="comp-stage"><iframe key=${r.name + tick} sandbox="allow-scripts" title=${`Vista previa de ${r.name}`} src=${previewUrl(p, c)} /><${Btn} icon="refresh" size="sm" title="Recargar la vista previa" aria-label="Recargar la vista previa" onClick=${() => setTick(tick + 1)} /></div>`
      : now === 'design' ? html`<div class="comp-stage tall"><iframe title="Diseño" src=${embed} allow="fullscreen" /></div>`
      : now === 'card' ? res.data && html`<${Editor} value=${res.data.text} label="Ficha del componente" hint="component.yaml" onSave=${async (text) => { await p.api.w.put(pathOf(kind, r.name), { text }); await changed('Guardado'); await Promise.all([res.reload(), comps.reload()]); }} />`
      : html`<${Loaded} from=${code} rows=${1} height=${240}>${(f) => f && html`<div class="code-box"><${Copy} text=${f.content} label="Copiar el código" /><pre class="code"><code>${f.content}</code></pre></div>`}<//>`}
    ${c.usage && html`<div><h3 class="sub">Cómo se usa</h3><div class="code-box"><${Copy} text=${c.usage} /><pre class="code"><code>${c.usage}</code></pre></div></div>`}
    ${c.design && !embed && html`<p><a href=${c.design} target="_blank" rel="noopener noreferrer">Ver el diseño</a></p>`}`;
}

/* ---------- plantillas ---------- */
function Templates({ p }) {
  const list = p.data.templates;
  const drop = async (t) => (await confirm({ title: `¿Quitar la plantilla ${t.name}?`, text: 'Se va con todo lo que trae, salvo lo que hayas copiado como propio.', yes: 'Quitar', danger: true })) && change((api) => api.w.del(`/templates?ref=${enc(t.ref)}`), 'Plantilla quitada');
  if (!list.length) return html`<${Empty} title="Sin plantillas" actions=${html`<${Btn} kind="primary" icon="store" href=${href('market', '', 'kind=templates')}>Ver plantillas<//>`}>Una plantilla trae de golpe los agentes, las reglas y las herramientas para un tipo de proyecto. Si se actualiza, tu proyecto también.<//>`;
  return html`<${Card} icon="layers" title="Plantillas de este proyecto" desc="Traen varios recursos a la vez y se actualizan solas." actions=${html`<${Btn} icon="plus" href=${href('market', '', 'kind=templates')}>Añadir<//>`}>
    <ul class="rows">${list.map((t) => html`<li key=${t.ref}><${Icon} name="layers" class="accent" /><div class="grow"><b>${t.name}</b><small>${t.description}</small></div><${Tag}>${plural(t.resources, 'recurso')}<//>${t.own ? html`<${Btn} size="sm" icon="trash" title="Quitar" aria-label=${`Quitar ${t.name}`} onClick=${() => drop(t)} />` : html`<${Tag} icon="layers">heredada<//>`}</li>`)}</ul><//>`;
}

/* ---------- vista ---------- */
function Item({ kind, r, on, badge }) {
  return html`<a class="item" href=${href('resources', [kind, r.name])} aria-current=${on ? 'true' : undefined}><${Icon} name=${KINDS[kind].icon} size=${18} /><div class="grow"><b>${r.name}</b><small>${r.missing ? 'No se encuentra' : r.description}</small></div>${badge}${r.origin === 'local' && !r.missing && html`<${Dot} kind="ok" />`}</a>`;
}
export function resources({ route, p }) {
  const kind = route.sub[0] === 'templates' || KINDS[route.sub[0]] ? route.sub[0] : 'agents', k = KINDS[kind];
  const all = kind === 'templates' ? [] : p.data.resources[kind], [q, setQ] = useState('');
  useEffect(() => setQ(''), [kind]);
  const { busy, map } = checks.use();
  const tools = useLoad(() => (kind === 'tools' && all.length ? p.api.w.get('/tools') : Promise.resolve([])), [kind, p.ws, all.length]);
  const comps = useLoad(() => (kind === 'components' && all.length ? p.api.w.get('/components') : Promise.resolve([])), [kind, p.ws, p.version]);
  const list = all.filter((r) => matches(q, r.name, r.description));
  const gallery = kind === 'components' && !route.sub[1];
  const cur = all.find((r) => r.name === route.sub[1]) || (gallery ? null : list[0] || all[0]);
  const D = { hooks: HookDetail, mcps: McpDetail, tools: ToolDetail, components: ComponentDetail }[kind] || TextDetail;
  const badge = (r) => {
    if (kind === 'mcps') { const s = map[key(p, r.name)]; return s && html`<${Tag} kind=${STATE[s.status][0]}>${STATE[s.status][1]}<//>`; }
    if (kind === 'tools') { const s = tools.data?.find((t) => t.name === r.name); return s && (s.status !== 'installed' ? html`<${Tag} kind="warn">sin instalar<//>` : s.health === 'unhealthy' ? html`<${Tag} kind="danger">no responde<//>` : null); }
    return null;
  };
  const testable = kind === 'components' ? (comps.data || []).filter((c) => c.test).map((c) => c.name) : [];
  return html`<div class="page wide">
    <${PageHead} title="Recursos" desc="Lo que hace mejores a tus asistentes: qué saben, qué pueden usar y qué normas siguen.">
      ${(kind === 'templates' || all.length > 0) && html`<${Btn} icon="store" href=${href('market', '', kind === 'agents' ? '' : `kind=${kind}`)}>Marketplace<//>`}
      ${k && all.length > 0 && html`<${Btn} kind="primary" icon="plus" onClick=${async () => { const r = await newResource(kind); if (r?.name) void navigate(href('resources', [kind, r.name])); }}>Crear ${k.one}<//>`}
    <//>
    <${Tabs} value=${kind} href=${(id) => href('resources', id)} tabs=${[...ORDER.map((id) => ({ id, name: KINDS[id].name, icon: KINDS[id].icon, count: p.data.resources[id].length })), { id: 'templates', name: 'Plantillas', icon: 'layers', count: p.data.templates.length }]} />
    ${kind === 'templates' ? html`<${Templates} p=${p} />` : !all.length ? html`<${Empty} title=${`Sin ${k.name.toLowerCase()}`} actions=${html`<${Btn} kind="primary" icon="store" href=${href('market', '', `kind=${kind}`)}>Buscar en el marketplace<//><${Btn} icon="plus" onClick=${() => newResource(kind)}>Crear ${k.one}<//>`}>${k.what}.<//>` : html`
      ${(all.length > 6 || kind === 'mcps' || gallery) && html`<div class="toolbar">${all.length > 6 && html`<${Search} value=${q} onChange=${setQ} placeholder=${`Buscar en ${k.name.toLowerCase()}`} />`}<span class="muted small grow">${k.what}.</span>
        ${kind === 'mcps' && html`<${Btn} icon="plug" busy=${busy === true} onClick=${() => verify(p)}>Probar todas<//>`}${gallery && testable.length > 1 && html`<${Btn} icon="flask" onClick=${() => testAll(p, testable)}>Probar todos<//>`}</div>`}
      ${!list.length ? html`<p class="muted pad">Nada coincide con «${q}».</p>` : gallery ? html`<${Gallery} p=${p} list=${list} comps=${comps} />` : html`<div class=${cx('master', route.sub[1] && 'open')}>
        <nav class="master-list" aria-label=${k.name}>${kind === 'components' && html`<a class="item back" href=${href('resources', 'components')}><${Icon} name="left" size=${16} />Galería</a>`}${list.map((r) => html`<${Item} key=${r.name} kind=${kind} r=${r} on=${cur?.name === r.name} badge=${badge(r)} />`)}</nav>
        <section class="detail">${cur && (cur.missing ? html`<${Head} kind=${kind} r=${cur} /><${Note} kind="error" title="No se encuentra.">Está en la lista del proyecto, pero ya no existe ni en el proyecto ni en sus marketplaces.<//>` : html`<${D} key=${kind + cur.name} p=${p} kind=${kind} r=${cur} tools=${tools} comps=${comps} />`)}</section>
      </div>`}`}
  </div>`;
}
