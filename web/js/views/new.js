// Alta de un proyecto: de cero, desde una carpeta con código, clonando un repositorio o importando un tablero 1.x.
import { html, useEffect, useRef, useState, cx, plural, baseName } from '../lib.js';
import { get, stream } from '../api.js';
import { AssistantMark, Icon, Mage } from '../icons.js';
import { Btn, Empty, Field, Log, Note, PageHead, Skeleton, Switch, Tag, useLoad } from '../ui.js';
import { navigate, projectHref } from '../router.js';
import { hub, loadGit, loadHub, manageAssistant } from '../state.js';
import { MEMORY, pickFolder } from '../dialogs.js';
import { Missing } from '../blueprint.js';

const ORIGINS = [
  { id: 'new', icon: 'star', name: 'Desde cero', hint: 'Una carpeta nueva y vacía' }, { id: 'folder', icon: 'folder', name: 'Con código que ya tengo', hint: 'Añade Necodemicon a una carpeta' },
  { id: 'clone', icon: 'cloud', name: 'Clonando un repositorio', hint: 'GitHub, GitLab o cualquier git' }, { id: 'board', icon: 'board', name: 'De un tablero 1.x', hint: 'Importa sus tickets' },
  { id: 'app', icon: 'cube', name: 'De una plantilla de aplicación', hint: 'Código de partida incluido' },
  { id: 'summon', icon: 'wand', name: 'Invocar uno que ya existe', hint: 'Lo monta entero desde su manifiesto' },
];
/** Nombre de carpeta válido en cualquier sistema a partir del nombre del proyecto. */
const folderName = (s) => s.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, '-').replace(/[. ]+$/, '');
const repoName = (url) => baseName(url.trim().replace(/[#?].*$/, '').replace(/\.git\/?$/, '').replace(/:(?!\/)/g, '/'));

/** Qué hay ya en la carpeta elegida: { exists, empty, kind } */
function useFolder(dir) {
  const [st, setSt] = useState(null);
  useEffect(() => {
    if (!dir) { setSt(null); return undefined; }
    let off = false;
    const t = setTimeout(() => get(`/api/hub/browse?dir=${encodeURIComponent(dir)}`).then((r) => !off && setSt({ exists: true, dir, ...r, names: r.dirs.map((d) => d.name.toLowerCase()) }), () => !off && setSt({ exists: false, dir })), 250);
    return () => { off = true; clearTimeout(t); };
  }, [dir]);
  return st?.dir === dir ? st : null;
}

/** Qué proyectos hay en esa carpeta, para que cada uno sea una app del workspace. */
function useFound(dir, on) {
  const [st, setSt] = useState(null);
  useEffect(() => {
    if (!dir || !on) { setSt(null); return undefined; }
    let off = false;
    get(`/api/hub/adopt?path=${encodeURIComponent(dir)}`).then((r) => !off && setSt({ dir, ...r }), () => !off && setSt(null));
    return () => { off = true; };
  }, [dir, on]);
  return st?.dir === dir && st.apps.length ? st : null;
}

/** El código que ya hay: como apps del workspace (cada una con su git) o tal cual, con Necodemicon al lado. */
function Adopt({ found, v, set }) {
  const one = found.kind === 'one', picked = v.only || found.apps.map((a) => a.name);
  return html`<div class="field adopt"><span class="label">${one ? 'La carpeta es un proyecto' : `Hay ${plural(found.apps.length, 'proyecto')} en la carpeta`}</span>
    <div class="choices" role="radiogroup" aria-label="Qué se hace con el código">
      <button type="button" role="radio" aria-checked=${v.adopt} class="choice" onClick=${() => set({ adopt: true })}><${Icon} name="repo" size=${20} /><span><strong>${one ? 'Que sea una app del workspace' : 'Una app del workspace por cada uno'}</strong><small>Se mueve a <code>workspace/</code> con su git y su historial</small></span></button>
      <button type="button" role="radio" aria-checked=${!v.adopt} class="choice" onClick=${() => set({ adopt: false })}><${Icon} name="folder" size=${20} /><span><strong>Dejarlo donde está</strong><small>Necodemicon se añade al lado del código</small></span></button>
    </div>
    ${v.adopt && html`<ul class="found">${found.apps.map((a) => { const on = one || picked.includes(a.name); return html`<li key=${a.name}><label><input type="checkbox" checked=${on} disabled=${one} onChange=${() => set({ only: on ? picked.filter((n) => n !== a.name) : [...picked, a.name] })} /><span class="grow"><b>${a.name}</b><small class="mono">${a.path === '.' ? 'toda la carpeta' : a.path} → workspace/${a.name}</small></span>${a.stack.slice(0, 3).map((s) => html`<${Tag} key=${s}>${s}<//>`)}${!a.git && html`<${Tag} kind="warn" title="Se le crea un repositorio, sin ningún commit">sin git<//>`}</label></li>`; })}</ul>`}
    ${v.adopt && found.skipped.map((s) => html`<small key=${s}>${s}.</small>`)}
  </div>`;
}

/** Lo que quedará en el disco, para que se vea antes de crearlo. */
function Tree({ dir, v, st, apps }) {
  const rows = v.origin === 'summon' ? [
    ['manifest/', 'el repositorio que has indicado', true], ['workspace/', 'las apps, cada una de su repositorio', true], ['planner/, notebook/, pocket/', 'lo que el equipo tenga publicado', true], ['.necodemicon/', 'lo tuyo: sesiones, caché y contenido privado', true],
  ] : [
    ['manifest/', 'la configuración del equipo, con su git', true],
    v.planner && ['planner/', 'tickets y sprints, con su git', true],
    ['.necodemicon/', `lo tuyo: sesiones, caché${v.memory ? ' y la memoria' : ''}; no se sube a git`, true],
    v.docs && ['docs/', st?.names?.includes('docs') ? 'la que ya tienes' : 'documentación', !st?.names?.includes('docs')],
    ['workspace/', apps ? `${plural(apps, 'app')} con su git, y donde arrancan los asistentes` : 'las apps y donde arrancan los asistentes', true],
    v.git && ['.git/', st?.git && !(apps && v.found === 'one') ? 'el repositorio que ya tienes' : v.origin === 'clone' ? 'el del repositorio clonado' : 'repositorio nuevo', (!st?.git || (apps && v.found === 'one')) && v.origin !== 'clone'],
  ].filter(Boolean);
  return html`<div class="tree"><p class="mono"><${Icon} name="folderOpen" size=${16} />${dir || 'Elige un nombre'}</p>
    <ul>${v.origin !== 'new' && v.origin !== 'summon' && html`<li class="old"><code>…</code><span>${v.origin === 'app' ? 'la aplicación' : apps ? (v.found === 'one' ? 'nada más: todo pasa a ser la app' : 'lo demás, sin tocar') : 'tu código, sin tocar'}</span></li>`}${rows.map(([name, what, fresh]) => html`<li key=${name} class=${fresh ? '' : 'old'}><code>${name}</code><span>${what}</span></li>`)}</ul></div>`;
}

function Working({ lines, end, retry }) {
  const btn = useRef();
  useEffect(() => { if (end?.ok) btn.current?.querySelector('a')?.focus(); }, [end]);
  return html`<div class="page"><section class=${cx('invoking', end && (end.ok ? 'done' : 'failed'))}>
    <${Mage} vortex=${!end?.ok} size=${220} />
    <h1>${!end ? 'Invocando el proyecto…' : end.ok ? `${end.name} ha despertado` : 'La invocación ha fallado'}</h1>
    ${end?.ok && html`<p class="lead">Todo listo en <code>${end.root}</code></p>`}
    ${end?.recreated && html`<${Missing} id=${end.id} />`}
    ${end?.ok && end.warnings.length > 0 && html`<${Note} kind="warn" title="Con algún aviso:"><ul>${end.warnings.map((w, i) => html`<li key=${i}>${w}</li>`)}</ul><//>`}
    ${end && !end.ok && html`<${Note} kind="error">${end.error || 'Mira el detalle de abajo.'}<//>`}
    <div class="actions" ref=${btn}>${end?.ok && html`<${Btn} kind="primary" size="lg" iconEnd="right" href=${projectHref(end.id)}>Entrar en ${end.name}<//>`}${end && !end.ok && html`<${Btn} kind="primary" icon="left" onClick=${retry}>Volver y corregirlo<//>`}</div>
    <${Log} lines=${lines} />
  </section></div>`;
}

export default function New({ route }) {
  const { data, assistants } = hub.use();
  const catalog = useLoad(() => get('/api/hub/templates'), []);
  const given = route.query.get('path') || '', from = route.query.get('from') || 'new';
  const [v, setV] = useState({ origin: from, name: from === 'new' ? '' : baseName(given), description: '', parent: data.projectsDir, folder: from === 'new' ? '' : baseName(given), dir: given, url: '', board: from === 'board' ? given : '', app: '', vars: {}, assistants: null, templates: [], planner: true, memory: 'facts', docs: true, git: true, adopt: true, only: null });
  const [touched, setTouched] = useState({ name: from !== 'new' && !!given, folder: false }), [run, setRun] = useState(null), [error, setError] = useState(null), [more, setMore] = useState(false);
  const set = (patch) => { setError(null); setV((x) => ({ ...x, ...patch })); };
  // OpenCode por defecto; si no está y hay otro instalado, ese.
  useEffect(() => { if (assistants && !v.assistants) { const have = assistants.filter((a) => a.installed).map((a) => a.id); set({ assistants: have.length && !have.includes('opencode') ? [have[0]] : ['opencode'] }); } }, [assistants]);

  const own = v.origin === 'folder' || v.origin === 'board', summon = v.origin === 'summon';
  const dir = own ? v.dir : v.folder && v.parent ? v.parent.replace(/[\\/]+$/, '') + data.sep + v.folder : '';
  const st = useFolder(dir), found = useFound(dir, v.origin === 'folder' && !!st?.exists && !st.empty && st.kind !== 'project');
  const apps = found && v.adopt ? (found.kind === 'one' ? 1 : v.only ? v.only.length : found.apps.length) : 0;
  const setName = (name) => { setTouched((t) => ({ ...t, name: true })); set({ name, ...(touched.folder ? {} : { folder: folderName(name) }) }); };
  const setOrigin = (origin) => { setTouched({ name: false, folder: false }); set({ origin, name: '', folder: '', dir: '', board: '', only: null }); };
  const choose = async (key, title, start) => {
    const path = await pickFolder({ title, start: start || data.projectsDir });
    if (!path) return;
    if (key === 'parent') { set({ parent: path }); return; }
    set({ [key]: path, only: null, ...(key === 'board' && !v.dir ? { dir: path } : {}), ...(touched.name ? {} : { name: baseName(path) }) });
  };
  const setUrl = (url) => { const n = summon ? repoName(url).replace(/[-_.]?(manifest|manifiesto)$/i, '') || repoName(url) : repoName(url); set({ url, ...(touched.name ? {} : { name: n, folder: folderName(n) }) }); };

  let problem = null;
  if ((v.origin === 'clone' || v.origin === 'summon') && !v.url.trim()) problem = 'Escribe la dirección del repositorio';
  else if (v.origin === 'board' && !v.board) problem = 'Elige la carpeta del tablero';
  else if (v.origin === 'app' && !v.app) problem = 'Elige una plantilla de aplicación';
  else if (own && !v.dir) problem = 'Elige la carpeta';
  else if (!v.name.trim() && !summon) problem = 'Ponle un nombre';
  else if (!dir) problem = 'Elige dónde se crea';
  else if (st?.kind === 'project') problem = 'Esa carpeta ya es un proyecto';
  else if (found && v.adopt && !apps) problem = 'Elige al menos un proyecto, o deja el código donde está';
  else if (['clone', 'summon', 'app'].includes(v.origin) && st?.exists && !st.empty) problem = 'Esa carpeta no está vacía: elige otra';

  const app = catalog.data?.apps.find((a) => a.name === v.app);
  const create = async () => {
    if (problem) { setError(problem); return; }
    const lines = [];
    setRun({ lines, end: null });
    let timer = null;
    const paint = () => { timer = null; setRun((r) => r && { ...r, lines: [...lines] }); };
    const body = { dir, name: v.name.trim(), description: v.description.trim(), assistants: v.assistants || [], templates: v.templates, planner: v.planner, memory: v.memory || undefined, docs: v.docs, git: v.git, adopt: apps ? { only: found.kind === 'one' ? undefined : v.only || undefined } : undefined, clone: v.origin === 'clone' ? v.url.trim() : undefined, summon: summon ? v.url.trim() : undefined, board: v.origin === 'board' ? v.board : undefined, app: v.origin === 'app' ? v.app : undefined, vars: v.vars };
    const end = await stream('POST', '/api/hub/projects', body, (l) => { lines.push(l); timer ??= setTimeout(paint, 50); }).catch((e) => ({ ok: false, error: e.message }));
    setRun({ lines: [...lines], end });
    if (end.ok) { await loadHub(); void loadGit(); }
  };
  if (run) return html`<${Working} ...${run} retry=${() => setRun(null)} />`;

  const origins = ORIGINS.filter((o) => (o.id !== 'app' || catalog.data?.apps.length) && (o.id !== 'board' || v.origin === 'board' || more));
  const fromTemplates = (catalog.data?.templates || []).filter((t) => v.templates.includes(t.id)).flatMap((t) => t.resources);
  const memoryFromTemplate = fromTemplates.some((r) => r.kind === 'memory');
  return html`<div class="page wide new-project">
    <${PageHead} title=${summon ? 'Invocar un proyecto' : 'Nuevo proyecto'} icon=${summon ? 'wand' : 'plus'} back="/" desc=${summon ? 'Un proyecto que ya existe, montado entero en este ordenador.' : 'Elige de dónde sale y qué lleva. Todo se puede cambiar después.'} />
    <div class="two-cols">
      <div class="stack">
        <section class="card">
          <div class="choices origins" role="radiogroup" aria-label="Origen del proyecto">${origins.map((o) => html`<button key=${o.id} type="button" role="radio" aria-checked=${v.origin === o.id} class="choice" onClick=${() => setOrigin(o.id)}><${Icon} name=${o.icon} size=${20} /><span><strong>${o.name}</strong><small>${o.hint}</small></span></button>`)}</div>
          ${!more && v.origin !== 'board' && html`<button type="button" class="linkish" onClick=${() => setMore(true)}>¿Vienes de Necodemicon 1.x? Importa tu tablero</button>`}
          ${(v.origin === 'clone' || summon) && html`<${Field} f=${{ name: 'url', label: summon ? 'Repositorio del manifiesto' : 'Dirección del repositorio', required: true, mono: true, placeholder: summon ? 'https://github.com/org/tienda-manifiesto' : 'https://github.com/org/repo', hint: summon ? 'Es el que se publica en Ajustes → Compartir. También vale org/repo de GitHub o git@…' : 'También vale org/repo de GitHub o git@…' }} value=${v.url} set=${setUrl} />`}
          ${v.origin === 'app' && html`<${Field} f=${{ name: 'app', label: 'Plantilla', type: 'choice', options: catalog.data.apps.map((a) => ({ value: a.name, label: a.name, hint: a.description, icon: 'cube' })) }} value=${v.app} set=${(x) => set({ app: x, vars: {} })} />
            ${app?.variables.map((x) => html`<${Field} key=${x.name} f=${{ name: x.name, label: x.description || x.name, placeholder: String(x.default ?? '') }} value=${v.vars[x.name]} set=${(val) => set({ vars: { ...v.vars, [x.name]: val } })} />`)}`}
          ${v.origin === 'board' && html`<div class="field"><span class="label">Carpeta del tablero</span><div class="with-end"><input class="mono" readonly value=${v.board} placeholder="La que tiene necodemicon.yaml" /><${Btn} icon="folder" onClick=${() => choose('board', 'Carpeta del tablero')}>Elegir…<//></div><small>Se copian sus tickets y sprints. El original no se toca.</small></div>`}
          ${own && html`<div class="field"><span class="label">${v.origin === 'board' ? 'Carpeta del proyecto' : 'Carpeta de tu código'}</span><div class="with-end"><input class="mono" value=${v.dir} placeholder="Elige la carpeta" aria-label="Carpeta del proyecto" onInput=${(e) => set({ dir: e.target.value, only: null, ...(touched.name ? {} : { name: baseName(e.target.value) }) })} /><${Btn} icon="folder" onClick=${() => choose('dir', 'Carpeta del proyecto', v.dir)}>Elegir…<//></div></div>`}
          ${found && html`<${Adopt} found=${found} v=${v} set=${set} />`}
          ${!summon && html`<${Field} f=${{ name: 'name', label: 'Nombre', required: true, placeholder: 'tienda' }} value=${v.name} set=${setName} />`}
          ${!own && html`<div class="field-row">
            <div class="field"><label class="label" for="np-parent">Se crea dentro de</label><div class="with-end"><input id="np-parent" class="mono" value=${v.parent} onInput=${(e) => set({ parent: e.target.value })} /><${Btn} icon="folder" title="Elegir otra carpeta" aria-label="Elegir otra carpeta" onClick=${() => choose('parent', 'Dónde se crea', v.parent)} /></div></div>
            <div class="field"><label class="label" for="np-folder">Carpeta</label><input id="np-folder" class="mono" value=${v.folder} placeholder="la del nombre" onInput=${(e) => { setTouched((t) => ({ ...t, folder: true })); set({ folder: e.target.value }); }} /></div>
          </div>`}
          ${st?.kind === 'project' ? html`<${Note} kind="warn" actions=${html`<${Btn} size="sm" onClick=${async () => { const r = await (await import('../api.js')).post('/api/hub/open', { path: dir }); await loadHub(); void navigate(projectHref(r.id)); }}>Abrirlo<//>`}>Esa carpeta ya es un proyecto de Necodemicon.<//>`
            : !own && st?.exists && !st.empty && html`<${Note} kind=${v.origin === 'new' ? 'info' : 'warn'}>${v.origin === 'new' ? 'Esa carpeta ya tiene ficheros: se quedan como están y Necodemicon se añade al lado.' : 'Esa carpeta no está vacía. Elige otra para no mezclar.'}<//>`}
          ${own && v.dir && st && !st.exists && html`<${Note} kind="info">La carpeta no existe todavía: se creará.<//>`}
          ${!summon && html`<${Field} f=${{ name: 'description', label: 'Descripción', placeholder: 'De qué va, en una frase', hint: 'Los asistentes la leen para entender el proyecto' }} value=${v.description} set=${(description) => set({ description })} />`}
        </section>

        ${summon ? html`<section class="card">
          <header><${Icon} name="wand" size=${18} /><div class="grow"><h2>Qué va a pasar</h2><p>Necodemicon lee el manifiesto y monta el proyecto tal como lo tiene el equipo.</p></div></header>
          <ol class="how-steps"><li><b>Clona</b> el manifiesto, el código, cada app, el planner, el notebook, Pocket, el catálogo y la memoria, de donde los haya publicado el equipo.</li><li><b>Genera</b> la configuración de los asistentes: agentes, reglas, skills y MCP.</li><li><b>Te enseña lo que falta</b> en este ordenador (programas, asistentes, servicios y secretos) para instalarlo con un clic.</li></ol>
          <p class="muted small">Con la terminal es lo mismo: clona el manifiesto en una carpeta vacía y lanza <code>neco summon .</code> dentro. Hazlo solo con repositorios en los que confíes: su configuración puede lanzar comandos cuando abras un asistente.</p>
        </section>` : html`
        <section class="card">
          <header><${Icon} name="bot" size=${18} /><div class="grow"><h2>Asistentes</h2><p>Quién va a programar. Puedes usar varios con la misma configuración.</p></div></header>
          ${!assistants ? html`<${Skeleton} rows=${2} height=${52} />` : html`<div class="picks">${assistants.map((a) => {
            const on = (v.assistants || []).includes(a.id);
            return html`<div key=${a.id} class=${cx('pick', on && 'on')}><button type="button" role="checkbox" aria-checked=${on} onClick=${() => set({ assistants: on ? v.assistants.filter((x) => x !== a.id) : [...(v.assistants || []), a.id] })}><${AssistantMark} id=${a.id} size=${32} /><span><strong>${a.name}</strong><small>${a.installed ? `Instalado · v${a.version}` : a.maker}</small></span></button>${!a.installed && html`<${Btn} size="sm" kind="ghost" onClick=${() => manageAssistant(a, 'install')}>Instalar<//>`}</div>`;
          })}</div>`}
        </section>

        <section class="card">
          <header><${Icon} name="layers" size=${18} /><div class="grow"><h2>Qué lleva</h2></div></header>
          <div class="options">
            ${[['planner', 'board', 'Planner', 'Tickets, tablero y sprints en Markdown. La IA los lee y los actualiza'], ['docs', 'docs', 'Documentación', 'Páginas en docs/, con web propia si la quieres'], ['git', 'git', 'Repositorio git', st?.git ? 'La carpeta ya lo tiene' : 'Con revisión de secretos en cada commit']].map(([key, icon, name, hint]) => html`<label key=${key} class="option"><${Icon} name=${icon} size=${20} /><span class="grow"><strong>${name}</strong><small>${hint}</small></span><${Switch} checked=${(key === 'git' && (st?.git || v.origin === 'clone')) || v[key]} disabled=${key === 'git' && (st?.git || v.origin === 'clone')} label=${name} onChange=${(on) => set({ [key]: on })} /></label>`)}
            <div class="option"><${Icon} name="memory" size=${20} /><span class="grow"><strong>Memoria</strong><small>${memoryFromTemplate ? 'La trae la plantilla que has elegido' : v.memory ? MEMORY[v.memory]?.[1] : 'La IA empezará de cero en cada sesión'}</small></span>
              <select aria-label="Tipo de memoria" value=${memoryFromTemplate ? fromTemplates.find((r) => r.kind === 'memory').name : v.memory} disabled=${memoryFromTemplate} onChange=${(e) => set({ memory: e.target.value })}>${Object.entries(MEMORY).map(([id, [name]]) => html`<option key=${id} value=${id}>${name}</option>`)}<option value="">Sin memoria</option></select></div>
          </div>
        </section>

        <section class="card">
          <header><${Icon} name="wand" size=${18} /><div class="grow"><h2>Punto de partida</h2><p>Agentes, reglas y herramientas ya preparados. Elige los que encajen, o ninguno.</p></div></header>
          ${!catalog.data ? html`<${Skeleton} rows=${2} height=${70} />` : catalog.data.templates.length ? html`<div class="templates">${catalog.data.templates.map((t) => {
            const on = v.templates.includes(t.id);
            return html`<button key=${t.id} type="button" role="checkbox" aria-checked=${on} class=${cx('template', on && 'on')} onClick=${() => set({ templates: on ? v.templates.filter((x) => x !== t.id) : [...v.templates, t.id] })}><strong>${t.name}</strong><small>${t.description}</small><span class="tags">${t.resources.slice(0, 5).map((r) => html`<${Tag} key=${r.kind + r.name}>${r.name}<//>`)}${t.resources.length > 5 && html`<${Tag}>+${t.resources.length - 5}<//>`}</span></button>`;
          })}</div>` : html`<${Empty} small icon="wand" title="No hay plantillas" />`}
        </section>`}
      </div>

      <aside class="summary"><div class="card">
        <${Mage} size=${132} />
        <h2>${(summon ? v.folder : v.name.trim()) || 'Tu proyecto'}</h2>
        <${Tree} dir=${dir} v=${{ ...v, found: found?.kind }} st=${st} apps=${apps} />
        ${fromTemplates.length > 0 && html`<p class="muted small">Con ${plural(fromTemplates.length, 'recurso')} de partida.</p>`}
        ${error && html`<${Note} kind="error">${error}<//>`}
        <${Btn} kind="primary" size="lg" icon="wand" class="block" onClick=${create}>${summon ? 'Invocar el proyecto' : 'Crear proyecto'}<//>
      </div></aside>
    </div>
  </div>`;
}
