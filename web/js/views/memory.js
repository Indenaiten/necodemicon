// Memoria del proyecto: lo que los asistentes recuerdan entre sesiones. Páginas, fuentes, decisiones e historial.
import { html, useEffect, useRef, useState, cx, fold, matches, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Dialog, Empty, Field, Fields, Loaded, Menu, Note, PageHead, Search, Tabs, Tag, attempt, confirm, form, initial, open, runDialog, toast, useLoad } from '../ui.js';
import { newTerminal } from '../terminal.js';
import { change, href, openFolder } from '../state.js';
import { navigate } from '../router.js';
import { MEMORY, newDecision, runPrompt } from '../dialogs.js';
import { Editor } from '../editor.js';
import { Markdown, splitFront } from '../md.js';
import { Diff } from '../diff.js';
import { GraphView } from '../graph.js';
import { Row, byName, useList } from '../list.js';

const NAMES = { 'index.md': ['Índice', 'layers'], 'log.md': ['Registro', 'history'], 'SCHEMA.md': ['Cómo se organiza', 'info'], 'wiki/overview.md': ['Visión general', 'star'], 'MEMORY.md': ['Índice', 'memory'], 'NOW.md': ['Ahora', 'play'], 'LESSONS.md': ['Lecciones', 'star'], 'GRAFO.md': ['Grafo', 'layers'] };
const GROUPS = [['wiki/concepts/', 'Conceptos'], ['wiki/entities/', 'Piezas del sistema'], ['wiki/sources/', 'Resúmenes de fuentes'], ['journal/', 'Diario'], ['', 'Más páginas']];
// El título de un día del diario (journal/2026-12-22.md) es su fecha.
const DAY_TITLE = (f) => (/^journal\/(\d{4}-\d{2}(-\d{2})?)\.md$/.exec(f) || [])[1];
const titleOf = (d, f) => (f === 'MEMORY.md' && d.system === 'notes' ? 'Notas' : NAMES[f]?.[0]) || DAY_TITLE(f) || d.titles[f] || f;

/** Página a la que lleva un enlace: [[nombre]] o una ruta relativa a la página en la que está. */
function resolveRef(files, from, to) {
  let t = to.replace(/#.*$/, '');
  try { t = decodeURI(t); } catch { /* se queda como está */ }
  if (/\.\w+$/.test(t)) {
    const at = from.split('/').slice(0, -1);
    for (const s of t.split('/')) if (s === '..') at.pop(); else if (s !== '.') at.push(s);
    return files.find((f) => f === at.join('/')) || files.find((f) => f === t) || files.find((f) => f.endsWith(`/${t.split('/').pop()}`));
  }
  const name = fold(t).replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
  return files.find((f) => fold(f.split('/').pop().replace(/\.md$/, '')) === name);
}

/* ---------- sin memoria ---------- */
function Choose({ p }) {
  const st = useLoad(() => p.api.get('/memory/systems'), []);
  const [id, setId] = useState('facts'), [v, setV] = useState({});
  return html`<${Card} class="choose" icon="memory" title="Este proyecto no tiene memoria" desc="Sin ella, la IA empieza de cero en cada sesión. Elige cómo quieres que recuerde.">
    <${Loaded} from=${st} rows=${1} height=${120}>${(list) => { const sys = list.find((s) => s.id === id), fields = sys?.fields || []; const values = { ...initial(fields), ...v }; return html`
      <${Field} f=${{ type: 'choice', label: 'Tipo de memoria', options: list.map((s) => ({ value: s.id, label: MEMORY[s.id]?.[0] || s.name, hint: MEMORY[s.id]?.[1] || s.description, icon: MEMORY[s.id]?.[2] || 'memory' })) }} value=${id} set=${(x) => { setId(x); setV({}); }} />
      ${sys && html`<p class="muted small">${sys.description}</p>`}
      <${Fields} fields=${fields} values=${values} set=${(k, x) => setV((s) => ({ ...s, [k]: x }))} />
      <div class="actions"><${Btn} kind="primary" icon="plus" onClick=${() => change((api) => api.w.post('/memory', { system: id, options: values }), 'Memoria creada: los asistentes ya saben usarla')}>Crear la memoria<//><span class="muted small">Se guarda en <code>.necodemicon/memory/</code>, con su propio historial de versiones.</span></div>`; }}<//>
  <//>`;
}

/* ---------- motor (Hindsight, Engram, Beads) ---------- */
const ENGINES = ['hindsight', 'engram', 'beads'];
const ENGINE_STATE = {
  'en-marcha': ['ok', 'En marcha'], parado: ['warn', 'Parado'], 'sin-crear': ['warn', 'Sin arrancar todavía'], 'sin-docker': ['error', 'Docker no está en marcha'],
  instalado: ['ok', 'Instalado'], 'sin-instalar': ['warn', 'Sin instalar'],
};
const engineRun = (p, m, action, title, reload) => runDialog({ title, icon: { install: 'download', setup: 'settings', stop: 'stop' }[action] || 'play', okText: 'Hecho',
  run: (onLine) => p.api.w.stream(`${base(m)}/engine/${action}`, {}, onLine) }).then(reload);
const tui = (p, m, cmd) => newTerminal({ cwd: 'root', workspace: p.ws, command: cmd });
/** Servicio o herramienta de la que depende la memoria: estado, arrancar o instalar, y cómo la usan los asistentes. */
function Engine({ p, m, d, reload }) {
  const e = d.engine, [kind, label] = ENGINE_STATE[e.state] || ['warn', e.state];
  const docker = e.kind === 'docker', setupMissing = e.setup === false;
  const actions = docker ? [
    e.state === 'en-marcha' && e.ui && html`<${Btn} kind="primary" icon="external" href=${e.ui} target="_blank">Abrir su panel<//>`,
    (e.state === 'parado' || e.state === 'sin-crear') && html`<${Btn} kind="primary" icon="play" onClick=${() => engineRun(p, m, 'start', `Arrancar ${e.name}`, reload)}>${e.state === 'sin-crear' ? 'Descargar y arrancar' : 'Arrancar'}<//>`,
    e.state === 'en-marcha' && html`<${Btn} icon="stop" onClick=${() => engineRun(p, m, 'stop', `Parar ${e.name}`, reload)}>Parar<//>`,
    e.state !== 'sin-docker' && e.state !== 'sin-crear' && html`<${Btn} icon="history" title="Vuelve a crear el contenedor con la configuración de ahora; los datos se conservan" onClick=${() => engineRun(p, m, 'recreate', `Recrear ${e.name}`, reload)}>Recrear<//>`,
  ] : [
    e.state === 'sin-instalar' && html`<${Btn} kind="primary" icon="download" onClick=${() => engineRun(p, m, 'install', `Instalar ${e.name}`, reload)}>Instalar<//>`,
    e.state === 'instalado' && setupMissing && html`<${Btn} kind="primary" icon="settings" onClick=${() => engineRun(p, m, 'setup', e.setup?.label || 'Preparar el proyecto', reload)}>${'Preparar el proyecto'}<//>`,
    e.state === 'instalado' && e.tui && html`<${Btn} icon="terminal" onClick=${() => tui(p, m, e.tui)}>Ver la memoria<//>`,
    e.state === 'instalado' && m.system === 'beads' && !setupMissing && html`<${Btn} icon="terminal" onClick=${() => tui(p, m, 'bd prime')}>Ver la memoria (bd prime)<//>`,
  ];
  return html`<${Card} class="engine" icon=${docker ? 'server' : 'terminal'} title=${html`${e.name} <${Tag} kind=${kind}>${label}<//>`}
      desc=${docker ? 'Corre en tu ordenador con Docker. Un solo servicio para todos tus proyectos; cada uno tiene su banco.' : 'Una herramienta instalada en tu ordenador. Los datos no salen de él.'}>
    ${e.state === 'sin-docker' && html`<${Note} kind="warn" title="Hace falta Docker.">Abre Docker Desktop (o instálalo desde docker.com) y vuelve aquí.<//>`}
    ${e.state === 'sin-crear' && html`<p class="muted small">La primera vez se descarga la imagen de ${e.name} (varios cientos de MB). ${m.options?.provider && !['ollama', 'lmstudio'].includes(m.options.provider) ? 'Antes guarda la clave del proveedor en Secretos (HINDSIGHT_LLM_API_KEY).' : 'Con Ollama o LM Studio, tenlos abiertos con un modelo descargado.'}</p>`}
    ${e.state === 'sin-instalar' && html`<p class="muted small">${e.install?.npm ? `Se instala con npm (${e.install.npm}).` : e.install?.go ? 'Se instala con Go (go install); sin Go, descarga su binario de las releases y ponlo en el PATH.' : ''}</p>`}
    ${e.state === 'instalado' && setupMissing && html`<p class="muted small">Falta preparar el proyecto: crea la carpeta .beads/ en su raíz.</p>`}
    ${d.mcp?.length ? html`<div class="kv">${d.mcp.map((x) => html`<div key=${x.name}><span class="muted small">MCP ${x.name}</span> <code>${x.url || x.command}</code></div>`)}</div>` : ''}
    ${e.notes && html`<p class="muted small">${e.notes}</p>`}
    <div class="actions">${actions.filter(Boolean)}${e.docs && html`<${Btn} kind="ghost" icon="external" href=${e.docs} target="_blank">Documentación<//>`}</div>
  <//>`;
}

/* ---------- añadir ---------- */
const base = (m) => `/memory/${enc(m.name)}`;
/** Texto para la memoria: una nota (se apunta tal cual) o una fuente (la IA la resume después). */
async function addSource(p, m, preset = {}) {
  // Cada tipo de memoria describe su formulario (entry): una nota, un hecho, una lección, una fuente…
  const e = (await p.api.w.get(base(m)).catch(() => null))?.entry || { title: 'Añadir a la memoria', icon: 'plus', fields: [{ name: 'title', label: 'Título' }, { name: 'text', label: 'Texto', type: 'textarea', rows: 6, required: true }] };
  const r = await form({
    title: e.title, icon: e.icon, submit: e.submit || 'Añadir', width: 660, intro: e.intro,
    fields: e.fields.map((f) => ({ ...f, value: preset[f.name] ?? f.value })),
    onSubmit: (v) => p.api.w.post(`${base(m)}/source`, v),
  });
  if (!r) return;
  await change(() => null, e.saved || 'Guardado en la memoria');
  if (m.system === 'karpathy') toast('Fuente añadida. Falta que la IA la incorpore a la wiki', 'info', { label: 'Incorporar', run: () => ingest(m) });
}
async function sourceFile(p, m, file) {
  if (!file) return;
  const text = file.size < 3e6 ? await file.text() : null;
  if (text == null || text.includes('\0')) { toast(`${file.name} no es un texto. Copia el fichero en la carpeta raw/ de la memoria`, 'info', { label: 'Abrir la carpeta', run: () => openFolder(`${m.path}/raw`) }); return; }
  await addSource(p, m, { title: file.name.replace(/\.\w+$/, ''), text });
}
const ingest = (m, files = []) => runPrompt(`${m.name}-ingest`, { title: 'Incorporar a la wiki', intro: 'El asistente lee las fuentes nuevas, escribe su resumen y actualiza las páginas relacionadas.', label: 'Qué fuentes', args: files.join('\n'), placeholder: 'Vacío: todas las que falten' });

/* ---------- páginas ---------- */
function Page({ p, m, d, file, graph }) {
  const st = useLoad(() => p.api.w.get(`${base(m)}/file?path=${enc(file)}`), [m.name, file, d.history[0]?.hash]), [edit, setEdit] = useState(false);
  useEffect(() => setEdit(false), [file]);
  const go = (to) => { const f = resolveRef([...d.files, ...d.raw], file, to); if (f) void navigate(href('memory', [f.startsWith('raw/') ? 'sources' : 'pages', f])); else toast(`No existe la página «${to}»`, 'info'); };
  const drop = async () => { if (await confirm({ title: `¿Eliminar «${titleOf(d, file)}»?`, text: 'Los asistentes dejarán de leerla. Se puede recuperar desde el historial.', yes: 'Eliminar', danger: true }) && await change((api) => api.w.del(`${base(m)}/file?path=${enc(file)}`), 'Página eliminada')) void navigate(href('memory', 'pages')); };
  const { front, body } = splitFront(st.data?.content);
  const meta = Object.fromEntries((front || '').split(/\r?\n/).map((l) => /^(\w+):\s*(.+)$/.exec(l)).filter(Boolean).map(([, k, v]) => [k, v.replace(/^["']|["']$/g, '')]));
  return html`<header class="detail-head"><a class="icon-btn only-narrow" href=${href('memory', 'pages')} aria-label="Volver a la lista"><${Icon} name="left" /></a>
      <div class="grow"><h2>${titleOf(d, file)}</h2><div class="facts"><span class="muted small mono">${file}</span>${meta.updated && html`<span class="muted small">actualizada el ${meta.updated}</span>`}${meta.confidence === 'low' && html`<${Tag} kind="warn">por confirmar<//>`}</div></div>
      <div class="actions">${!edit && html`<${Btn} icon="edit" onClick=${() => setEdit(true)}>Editar<//>`}<${Menu} title="Más opciones" items=${[{ label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(`${m.path}/${file}`) }, !d.fixed.includes(file) && { label: 'Eliminar', icon: 'trash', danger: true, run: drop }]} /></div></header>
    <${Loaded} from=${st} rows=${1} height=${260}>${(f) => (edit ? html`<${Editor} value=${f.content} preview=${{}} label=${titleOf(d, file)} onClose=${() => setEdit(false)} onSave=${async (content) => { await p.api.w.put(`${base(m)}/file?path=${enc(file)}`, { content }); await st.reload(); await change(() => null, 'Guardado'); }} />`
      : html`<div class="paper"><${Markdown} text=${body.replace(/^\s*#\s+.*\r?\n/, '')} onRef=${go} /></div>`)}<//>
    ${!edit && graph && html`<${Related} d=${d} graph=${graph} file=${file} />`}`;
}
/** Qué páginas enlazan con esta y su grafo local (la página y sus vecinas a dos saltos). */
function Related({ d, graph, file }) {
  const back = graph.links.filter((l) => !l.source.startsWith('?') && (l.target === file || (l.both && l.source === file))).map((l) => (l.target === file ? l.source : l.target));
  const near = graph.links.some((l) => l.source === file || l.target === file);
  if (!near) return null;
  return html`<section class="related">
    ${back.length > 0 && html`<div><h3>Enlazan aquí <span class="muted">${back.length}</span></h3><ul class="links">${[...new Set(back)].map((f) => html`<li key=${f}><a href=${href('memory', ['pages', f])}><${Icon} name="link" size=${14} />${titleOf(d, f)}</a></li>`)}</ul></div>`}
    <div><h3>Grafo local</h3><${GraphView} data=${graph} focus=${file} depth=${2} compact height=${240} label="Grafo local" onOpen=${(n) => { if (!n.missing && n.id !== file) void navigate(href('memory', ['pages', n.id])); }} /></div>
  </section>`;
}

/* ---------- grafo ---------- */
function EntityDialog({ n, graph, close }) {
  const rel = graph.links.filter((l) => l.source === n.id || l.target === n.id);
  return html`<${Dialog} title=${n.label} icon="graph" onClose=${close} width=${560}>
    <p class="muted small">${n.missing ? 'Aparece en una relación, pero no hay ninguna entidad con este nombre.' : n.group}</p>
    ${n.detail?.length > 0 && html`<h3>Observaciones</h3><ul>${n.detail.map((o, i) => html`<li key=${i}>${o}</li>`)}</ul>`}
    ${rel.length > 0 && html`<h3>Relaciones</h3><ul>${rel.map((l, i) => html`<li key=${i}>${l.source} <span class="muted">${l.label || '→'}</span> ${l.target}</li>`)}</ul>`}
  <//>`;
}
function MemoryGraph({ p, m, d }) {
  const st = useLoad(() => p.api.w.get(`${base(m)}/graph`), [m.name, d.history[0]?.hash, d.status?.entities]);
  const openNode = (n, graph) => {
    if (m.system === 'graph') { void open(EntityDialog, { n, graph }); return; }
    if (n.missing) { toast(`«${n.label}» está enlazada pero todavía no existe`, 'info', m.system === 'facts' ? { label: 'Crearla', run: () => addSource(p, m, { title: n.label }) } : undefined); return; }
    void navigate(href('memory', ['pages', n.id]));
  };
  return html`<${Loaded} from=${st} rows=${1} height=${520}>${(graph) => html`
    <${GraphView} data=${graph} height=${Math.max(460, Math.min(760, window.innerHeight - 260))} label=${`Grafo de la memoria ${m.name}`} onOpen=${(n) => openNode(n, graph)} />
    <p class="muted small graph-help">Arrastra para moverte, la rueda acerca y aleja, y un clic abre ${m.system === 'graph' ? 'la entidad' : 'la página'}. Los nodos más grandes son los más enlazados${graph.nodes.some((n) => n.missing) ? '; los punteados, enlaces a páginas que no existen' : ''}.</p>`}<//>`;
}
/** La memoria de grafo, en lista: cada entidad con lo que se sabe de ella y con quién se relaciona. */
const ENTITIES = {
  noun: ['entidad', 'entidades'], placeholder: 'Buscar en las entidades y lo que se sabe de ellas', views: true, text: (n) => [n.label, n.group, ...(n.detail || [])],
  filters: [{ id: 'group', name: 'Tipo', of: (n) => n.group, label: (v) => v[0].toUpperCase() + v.slice(1), all: 'Todos los tipos' }],
  sorts: [{ id: 'links', name: 'Más relacionadas', cmp: (a, b) => b.degree - a.degree || byName((n) => n.label)(a, b) }, { id: 'name', name: 'Nombre', cmp: byName((n) => n.label) }, { id: 'known', name: 'Con más datos', cmp: (a, b) => (b.detail?.length || 0) - (a.detail?.length || 0) }],
};
function Entities({ graph, m, add }) {
  const l = useList(`entities-${m.name}`, graph.nodes, ENTITIES), show = (n) => { void open(EntityDialog, { n, graph }); };
  if (!graph.nodes.length) return html`<${Empty} icon="graph" title="La memoria está vacía" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${add}>Nueva observación<//>`}>La IA irá apuntando aquí personas, apps, servicios y conceptos, y cómo se relacionan.<//>`;
  const near = (n) => [...new Set(graph.links.filter((x) => x.source === n.id || x.target === n.id).map((x) => (x.source === n.id ? x.target : x.source)))];
  return html`${l.bar}${l.empty ? l.none : l.view === 'rows'
    ? html`<ul class="lrows">${l.list.map((n) => html`<${Row} key=${n.id} icon="graph" title=${n.label} text=${n.detail?.join(' · ') || (n.missing ? 'Se nombra en una relación, pero no está creada' : 'Sin observaciones')} onClick=${() => show(n)} meta=${html`<${Tag}>${n.group}<//>${n.degree > 0 && html`<small>${plural(n.degree, 'relación', 'relaciones')}</small>`}`} />`)}</ul>`
    : html`<ul class="ents">${l.list.map((n) => { const to = near(n); return html`<li key=${n.id} class=${cx('card ent', n.missing && 'faded')}><header><h3><button type="button" onClick=${() => show(n)}>${n.label}</button></h3><${Tag}>${n.group}<//></header>
      ${n.detail?.length ? html`<ul>${n.detail.slice(0, 3).map((o, i) => html`<li key=${i}>${o}</li>`)}${n.detail.length > 3 && html`<li class="muted">y ${n.detail.length - 3} más</li>`}</ul>` : html`<p class="muted small">${n.missing ? 'Se nombra en una relación, pero no está creada.' : 'Sin observaciones.'}</p>`}
      ${to.length > 0 && html`<footer><${Icon} name="link" size=${13} />${to.slice(0, 4).join(', ')}${to.length > 4 && ` y ${to.length - 4} más`}</footer>`}</li>`; })}</ul>`}`;
}
function Pages({ p, m, d, sub }) {
  const [q, setQ] = useState(''), [hits, setHits] = useState(null);
  const graph = useLoad(() => (d.graph && m.system !== 'graph' ? p.api.w.get(`${base(m)}/graph`) : Promise.resolve(null)), [m.name, d.history[0]?.hash]).data;
  const wanted = sub.join('/'), file = d.files.includes(wanted) ? wanted : d.files.includes('wiki/overview.md') ? 'wiki/overview.md' : d.files[0];
  useEffect(() => {
    if (q.trim().length < 2) { setHits(null); return undefined; }
    const t = setTimeout(() => p.api.w.get(`${base(m)}/search?q=${enc(q.trim())}`).then(setHits, () => setHits([])), 200);
    return () => clearTimeout(t);
  }, [q]);
  const ents = useLoad(() => (m.system === 'graph' ? p.api.w.get(`${base(m)}/graph`) : Promise.resolve(null)), [m.name, d.history[0]?.hash, p.version]);
  if (m.system === 'graph') return html`<${Loaded} from=${ents} rows=${2} height=${120}>${(g) => g && html`<${Entities} graph=${g} m=${m} add=${() => addSource(p, m)} />`}<//>`;
  if (d.files.length === 1) return html`<section class="detail"><${Page} p=${p} m=${m} d=${d} file=${file} graph=${graph} /></section>`;
  const item = (f, hint) => html`<a key=${f + hint} class="item" href=${href('memory', ['pages', f])} aria-current=${f === file ? 'true' : undefined}><${Icon} name=${NAMES[f]?.[1] || 'file'} size=${17} /><div class="grow"><b>${titleOf(d, f)}</b>${hint && html`<small>${hint}</small>`}</div></a>`;
  const named = d.files.filter((f) => NAMES[f]), rest = d.files.filter((f) => !NAMES[f]), seen = new Set();
  const found = hits && hits.filter((h) => !seen.has(h.file) && seen.add(h.file)), byName = q ? rest.filter((f) => !seen.has(f) && matches(q, titleOf(d, f), f)) : [];
  return html`<div class=${cx('master', wanted && 'open')}>
    <nav class="master-list" aria-label="Páginas">
      <${Search} value=${q} onChange=${setQ} placeholder="Buscar en la memoria" />
      ${q ? html`${(found || []).map((h) => item(h.file, h.text.replace(/^[#>\-*\s]+/, '')))}${byName.map((f) => item(f))}${hits && !found.length && !byName.length && html`<p class="muted small pad">Nada sobre «${q}».</p>`}`
        : html`${named.map((f) => item(f))}${GROUPS.map(([dir, name], i) => { const list = rest.filter((f) => GROUPS.findIndex(([x]) => f.startsWith(x)) === i); return list.length > 0 && html`<div class="item-group" key=${name}>${name}</div>${list.map((f) => item(f))}`; })}`}
    </nav>
    <section class="detail"><${Page} key=${file} p=${p} m=${m} d=${d} file=${file} graph=${graph} /></section>
  </div>`;
}

/* ---------- fuentes ---------- */
function SourceDialog({ p, m, file, close }) {
  const st = useLoad(() => p.api.w.get(`${base(m)}/file?path=${enc(file)}`), []);
  return html`<${Dialog} side width=${640} icon="file" title=${file.replace(/^raw\//, '')} onClose=${() => close()}><${Loaded} from=${st} rows=${1} height=${240}>${(f) => (/\.mdx?$/.test(file) ? html`<div class="paper"><${Markdown} text=${f.content} /></div>` : /\0/.test(f.content) ? html`<${Note}>Este fichero no es texto: ábrelo desde la carpeta.<//>` : html`<pre class="code"><code>${f.content}</code></pre>`)}<//><//>`;
}
function Sources({ p, m, d, sub }) {
  const pending = new Set(d.status.pending), pick = useRef(), [over, setOver] = useState(false);
  const show = (file) => open(SourceDialog, { p, m, file });
  useEffect(() => { const f = sub.join('/'); if (d.raw.includes(f)) { void navigate(href('memory', 'sources'), { replace: true }); void show(f); } }, [sub.join('/')]);
  return html`<div class=${cx('drop', over && 'over')} onDragOver=${(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave=${() => setOver(false)} onDrop=${(e) => { e.preventDefault(); setOver(false); void sourceFile(p, m, e.dataTransfer.files[0]); }}>
    <div class="toolbar"><p class="muted grow">Lo que le das a la IA para que lo estudie. Se queda tal cual y ella escribe las páginas de la wiki a partir de aquí.</p>
      <input ref=${pick} type="file" hidden accept=".md,.mdx,.txt,.csv,.json,.yaml,.yml,.html,.log,.srt,.vtt,text/*" onChange=${(e) => { const f = e.target.files[0]; e.target.value = ''; void attempt(() => sourceFile(p, m, f)); }} />
      <${Btn} icon="upload" onClick=${() => pick.current.click()}>Desde un fichero<//>${pending.size > 0 && html`<${Btn} kind="primary" icon="bot" onClick=${() => ingest(m)}>Incorporar ${pending.size === 1 ? 'la que falta' : `las ${pending.size} que faltan`}<//>`}</div>
    ${d.raw.length ? html`<ul class="rows boxed">${d.raw.map((f) => html`<li key=${f}><${Icon} name="file" /><button type="button" class="grow linkish" onClick=${() => show(f)}><b>${f.replace(/^raw\//, '')}</b></button>${pending.has(f) ? html`<${Tag} kind="warn">por incorporar<//><${Btn} size="sm" kind="ghost" icon="bot" onClick=${() => ingest(m, [f])}>Incorporar<//>` : html`<${Tag} kind="ok" icon="check">en la wiki<//>`}</li>`)}</ul>`
      : html`<${Empty} title="Sin fuentes" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => addSource(p, m)}>Añadir una fuente<//>`}>Pega un texto o arrastra aquí un fichero: actas, artículos, correos, especificaciones…<//>`}
  </div>`;
}

/* ---------- decisiones ---------- */
const STATE = { vigente: 'ok', propuesta: 'warn' };
function Decision({ p, x, all }) {
  const st = useLoad(() => p.api.w.get(`/decisions/file?path=${enc(x.file)}`), [x.id, x.status]), [edit, setEdit] = useState(false);
  const link = (id) => html`<a href=${href('memory', ['decisions', String(id).padStart(4, '0')])}>${all.find((d) => d.id === String(id).padStart(4, '0'))?.title || id}</a>`;
  return html`<header class="detail-head"><a class="icon-btn only-narrow" href=${href('memory', 'decisions')} aria-label="Volver a la lista"><${Icon} name="left" /></a>
      <div class="grow"><h2>${x.title}</h2><div class="facts"><${Tag} kind=${STATE[x.status] || ''}>${x.status}<//><span class="muted small">Decisión ${x.id}${x.date ? ` · ${x.date}` : ''}</span></div></div>
      <div class="actions">${!edit && html`<${Btn} icon="edit" onClick=${() => setEdit(true)}>Editar<//>`}${x.status === 'vigente' && html`<${Btn} icon="refresh" title="Escribe una nueva que la sustituye. Esta queda en el histórico" onClick=${() => newDecision({ supersedes: x.id })}>Sustituir<//>`}</div></header>
    ${x.superseded_by && html`<${Note} kind="warn">Ya no se aplica: la sustituye ${link(x.superseded_by)}.<//>`}${x.supersedes && html`<p class="muted small">Sustituye a ${link(x.supersedes)}.</p>`}
    <${Loaded} from=${st} rows=${1} height=${220}>${(f) => (edit ? html`<${Editor} value=${f.content} preview=${{}} label=${x.title} onClose=${() => setEdit(false)} onSave=${async (content) => { await p.api.w.put(`/decisions/file?path=${enc(x.file)}`, { content }); await st.reload(); await change(() => null, 'Decisión guardada'); }} />` : html`<div class="paper"><${Markdown} text=${f.content} /></div>`)}<//>`;
}
const DECISIONS = {
  noun: ['decisión', 'decisiones'], placeholder: 'Buscar una decisión', text: (x) => [x.id, x.title],
  filters: [{ id: 'status', name: 'Estado', of: (x) => x.status, label: (v) => v[0].toUpperCase() + v.slice(1) }],
  sorts: [{ id: 'new', name: 'Más recientes', cmp: (a, b) => String(b.date || b.id).localeCompare(String(a.date || a.id)) || String(b.id).localeCompare(String(a.id)) }, { id: 'old', name: 'Más antiguas', cmp: (a, b) => String(a.date || a.id).localeCompare(String(b.date || b.id)) || String(a.id).localeCompare(String(b.id)) }, { id: 'name', name: 'Título', cmp: byName((x) => x.title) }],
};
function Decisions({ p, d, id }) {
  const l = useList('decisions', d.items, DECISIONS);
  if (!d.items.length) return html`<${Empty} title="Ninguna decisión apuntada" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => newDecision()}>Nueva decisión<//>`}>Deja escrito qué se decidió y por qué. La IA lo consulta y no propone lo que ya descartaste.<//>`;
  const list = l.list, now = list.filter((x) => x.status === 'vigente' || x.status === 'propuesta'), old = list.filter((x) => !now.includes(x));
  const cur = d.items.find((x) => x.id === id) || now[0] || d.items[0];
  const item = (x) => html`<a key=${x.id} class=${cx('item', x.status !== 'vigente' && 'faded')} href=${href('memory', ['decisions', x.id])} aria-current=${x.id === cur.id ? 'true' : undefined}><${Icon} name="scroll" size=${17} /><div class="grow"><b>${x.title}</b><small>${x.id}${x.date ? ` · ${x.date}` : ''}</small></div></a>`;
  return html`${l.bar}${l.empty && l.none}<div class=${cx('master', id && 'open')}>
    <nav class="master-list" aria-label="Decisiones">${now.map(item)}${old.length > 0 && html`<div class="item-group">Ya no se aplican</div>${old.map(item)}`}</nav>
    <section class="detail"><${Decision} key=${cur.id} p=${p} x=${cur} all=${d.items} /></section>
  </div><p class="muted small">Se guardan en <code>${d.path}</code>${d.own ? ', con el resto del proyecto.' : '.'}</p>`;
}

/* ---------- historial ---------- */
function Changes({ p, m, commit, title, close }) {
  const st = useLoad(() => p.api.w.get(`${base(m)}/changes${commit ? `?commit=${commit}` : ''}`), []);
  return html`<${Dialog} side width=${820} icon="history" title=${title} onClose=${() => close()}><${Loaded} from=${st} rows=${2} height=${120}>${(d) => html`<${Diff} text=${d.diff} empty="Esta versión no cambia ningún texto." />`}<//><//>`;
}
function History({ p, m, d }) {
  const save = async () => { const v = await form({ title: 'Guardar versión', icon: 'history', fields: [{ name: 'message', label: 'Qué ha cambiado', value: 'Actualiza la memoria', required: true }], onSubmit: (x) => p.api.w.post(`${base(m)}/commit`, x) }); if (v) await change(() => null, 'Versión guardada'); };
  const back = async (h) => { if (await confirm({ title: '¿Volver a esta versión?', text: `La memoria queda como el ${h.date}: «${h.subject}». Lo escrito después no se pierde: sigue en el historial.`, yes: 'Volver' })) await change((api) => api.w.post(`${base(m)}/restore`, { commit: h.hash }), 'Memoria restaurada'); };
  if (!d.versioned) return html`<${Empty} icon="history" small title="Sin historial propio" actions=${html`<${Btn} href=${href('workspace', 'project/git')}>Ver el git del proyecto<//>`}>Los cambios de esta memoria se guardan con los del proyecto.<//>`;
  return html`${d.pendingCommit > 0 && html`<${Note} title=${`${plural(d.pendingCommit, 'fichero cambiado', 'ficheros cambiados')} desde la última versión.`} actions=${html`<${Btn} size="sm" onClick=${() => open(Changes, { p, m, title: 'Cambios sin guardar' })}>Ver<//><${Btn} size="sm" kind="primary" onClick=${save}>Guardar versión<//>`}>Se guardan solos al terminar una sesión de trabajo.<//>`}
    <ul class="rows boxed">${d.history.map((h, i) => html`<li key=${h.hash}><${Icon} name="commit" /><button type="button" class="grow linkish" onClick=${() => open(Changes, { p, m, commit: h.hash, title: h.subject })}><b>${h.subject}</b><small>${h.date} · ${h.hash}</small></button>${i === 0 ? html`<${Tag} kind="accent">actual<//>` : html`<${Menu} title=${`Opciones de ${h.subject}`} items=${[{ label: 'Ver los cambios', icon: 'eye', run: () => { void open(Changes, { p, m, commit: h.hash, title: h.subject }); } }, { label: 'Volver a esta versión', icon: 'undo', run: () => back(h) }]} />`}</li>`)}</ul>`;
}

/* ---------- revisión ---------- */
function Issues({ m, list, close }) {
  return html`<${Dialog} title="Revisión de la memoria" icon="heart" width=${620} onClose=${() => close()} foot=${html`<span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cerrar<//>${m.system === 'karpathy' && html`<${Btn} kind="primary" icon="bot" onClick=${() => { close(); void runPrompt(`${m.name}-lint`, { title: 'Ordenar la memoria con IA', label: 'Indicaciones', placeholder: 'Opcional' }); }}>Arreglar con IA<//>`}`}>
    <ul class="problems">${list.map((x, i) => html`<li key=${i}><${Icon} name=${x.level === 'info' ? 'info' : 'alert'} size=${16} class=${{ error: 'err', warn: 'warn', info: 'muted' }[x.level]} /><div class="grow"><span>${x.message}</span><small><a href=${href('memory', [x.page.startsWith('raw/') ? 'sources' : 'pages', x.page])} onClick=${() => close()}>${x.page}</a></small></div></li>`)}</ul>
  <//>`;
}
const review = async (p, m) => { const list = await p.api.w.get(`${base(m)}/lint`); if (list.length) void open(Issues, { m, list }); else toast('La memoria está en orden'); };

/* ---------- vista ---------- */
export function memory({ route, p }) {
  const m = p.data.memory[0], broken = m?.error;
  const st = useLoad(() => (m && !broken ? p.api.w.get(base(m)) : Promise.resolve(null)), [p.id, p.ws, m?.name, broken]);
  const dec = useLoad(() => p.api.w.get('/decisions'), [p.id, p.ws]);
  const again = () => { void st.reload(); void dec.reload(); };
  useEffect(() => { if (dec.data) again(); }, [p.version]);
  // La IA escribe en la memoria mientras trabaja: al volver a la ventana se ve lo último.
  useEffect(() => { const f = () => { if (!document.hidden) again(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [p.id, p.ws, m?.name]);
  const only = m?.system === 'decisions', d = st.data, asked = route.sub[0];
  const tabs = [
    !only && { id: 'pages', name: { notes: 'Notas', facts: 'Hechos', journal: 'Diario', lessons: 'Lecciones', graph: 'Entidades', hindsight: 'Servicio', engram: 'Herramienta', beads: 'Herramienta' }[m?.system] || 'Páginas', icon: 'memory', count: !d ? null : m.system === 'graph' ? d.status.entities : m.system === 'journal' ? d.status.days : ['notes', 'lessons', 'facts'].includes(m.system) ? d.status.facts : d.status.pages },
    d?.graph && { id: 'graph', name: 'Grafo', icon: 'graph' },
    m?.system === 'karpathy' && { id: 'sources', name: 'Fuentes', icon: 'file', count: d ? d.raw.length : null },
    { id: 'decisions', name: 'Decisiones', icon: 'scroll', count: dec.data ? dec.data.items.length : null },
    m && { id: 'history', name: 'Historial', icon: 'history' },
  ].filter(Boolean);
  const tab = tabs.some((t) => t.id === asked) ? asked : tabs[0].id;
  const drop = async () => { if (await confirm({ title: '¿Quitar la memoria del proyecto?', text: `Los asistentes dejarán de usarla. Sus ficheros se quedan en ${m.path}, por si la quieres de vuelta.`, yes: 'Quitar', danger: true })) await change((api) => api.w.del(base(m)), 'Memoria quitada'); };
  return html`<div class="page wide">
    <${PageHead} title="Memoria" icon="memory" desc="Lo que la IA recuerda entre sesiones: lo lee antes de empezar y lo actualiza cuando aprende algo.">
      ${tab === 'decisions' || !m ? html`<${Btn} kind="primary" icon="plus" onClick=${() => newDecision()}>Nueva decisión<//>` : !broken && !ENGINES.includes(m.system) && html`<${Btn} kind="primary" icon="plus" onClick=${() => (only ? newDecision() : addSource(p, m))}>${{ notes: 'Nueva nota', decisions: 'Nueva decisión', facts: 'Nuevo hecho', journal: 'Apuntar en el diario', lessons: 'Nueva lección', graph: 'Nueva observación' }[m.system] || 'Añadir fuente'}<//>`}
      ${m && html`<${Menu} title="Más opciones de la memoria" items=${[
        !broken && { label: 'Revisar', hint: 'Enlaces rotos, páginas sueltas y duplicados', icon: 'heart', run: () => review(p, m) },
        m.system === 'karpathy' && { label: 'Preguntar a la memoria', icon: 'chat', run: () => { void runPrompt(`${m.name}-query`, { title: 'Preguntar a la memoria', label: 'Pregunta', placeholder: '¿Por qué elegimos PostgreSQL?' }); } },
        m.system === 'journal' && { label: 'Cerrar la sesión en el diario', hint: 'La IA apunta qué se hizo y dónde se queda', icon: 'history', run: () => { void runPrompt(`${m.name}-handoff`, { title: 'Cerrar la sesión en el diario', label: 'Algo más que apuntar', placeholder: 'Opcional' }); } },
        m.system === 'lessons' && { label: 'Sacar lecciones de la sesión', hint: 'La IA repasa sus errores y tus correcciones', icon: 'star', run: () => { void runPrompt(`${m.name}-learn`, { title: 'Sacar lecciones', label: 'En qué fijarse', placeholder: 'Opcional' }); } },
        { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(m.path || '.necodemicon/memory') }, '-',
        { label: 'Quitar la memoria', icon: 'trash', danger: true, disabled: m.fromTemplate, why: m.fromTemplate ? 'La trae una plantilla: quita la plantilla' : undefined, run: drop },
      ]} />`}
    <//>
    ${tab === 'pages' && d?.engine && html`<${Engine} p=${p} m=${m} d=${d} reload=${again} />`}
    <${Tabs} value=${tab} tabs=${tabs} href=${(id) => href('memory', id)} />
    ${broken ? html`<${Note} kind="error" title="No se puede leer la memoria.">${broken}<//>` : ''}
    ${tab === 'decisions' ? html`<${Loaded} from=${dec} rows=${2} height=${90}>${(x) => html`<${Decisions} p=${p} d=${x} id=${route.sub[1]} />`}<//>`
      : !m ? html`<${Choose} p=${p} />`
      : !broken && html`<${Loaded} from=${st} rows=${2} height=${140}>${(x) => x && (tab === 'pages' ? html`<${Pages} p=${p} m=${m} d=${x} sub=${route.sub.slice(1)} />` : tab === 'graph' ? html`<${MemoryGraph} p=${p} m=${m} d=${x} />` : tab === 'sources' ? html`<${Sources} p=${p} m=${m} d=${x} sub=${route.sub.slice(1)} />` : html`<${History} p=${p} m=${m} d=${x} />`)}<//>`}
  </div>`;
}
