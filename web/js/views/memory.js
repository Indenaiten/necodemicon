// Lo que los asistentes recuerdan entre sesiones: la memoria del proyecto (páginas, fuentes, decisiones e historial) y la
// personal, la de quien usa este ordenador. Fuera de los proyectos solo hay la personal.
import { html, useEffect, useRef, useState, ago, cx, fold, matches, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Dialog, Empty, Field, Fields, Loaded, Menu, Note, PageHead, Search, Tabs, Tag, attempt, confirm, form, initial, open, toast, useLoad } from '../ui.js';
import { change, href, openFolder } from '../state.js';
import { navigate } from '../router.js';
import { MEMORY, newDecision, runPrompt } from '../dialogs.js';
import { Editor } from '../editor.js';
import { Markdown, splitFront } from '../md.js';
import { Diff } from '../diff.js';
import { GraphView } from '../graph.js';
import { Row, byName, useList } from '../list.js';
import { MyMemory } from '../my-memory.js';

const NAMES = { 'index.md': ['Índice', 'layers'], 'log.md': ['Registro', 'history'], 'SCHEMA.md': ['Cómo se organiza', 'info'], 'wiki/overview.md': ['Visión general', 'star'], 'MEMORY.md': ['Índice', 'memory'], 'GRAFO.md': ['Grafo', 'layers'] };
const GROUPS = [['wiki/concepts/', 'Conceptos'], ['wiki/entities/', 'Piezas del sistema'], ['wiki/sources/', 'Resúmenes de fuentes'], ['', 'Más páginas']];
const titleOf = (d, f) => NAMES[f]?.[0] || d.titles[f] || f;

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

/* ---------- sin memoria, o de otro tipo ---------- */
const typeOptions = (list) => list.map((s) => ({ value: s.id, label: MEMORY[s.id]?.[0] || s.name, hint: MEMORY[s.id]?.[1] || s.description, icon: MEMORY[s.id]?.[2] || 'memory' }));
function Choose({ p }) {
  const st = useLoad(() => p.api.get('/memory/systems'), []);
  const [id, setId] = useState('facts'), [v, setV] = useState({});
  return html`<${Card} class="choose" icon="memory" title="Este proyecto no tiene memoria" desc="Sin ella, la IA empieza de cero en cada sesión. Elige cómo quieres que recuerde.">
    <${Loaded} from=${st} rows=${1} height=${120}>${(list) => { const fields = list.find((s) => s.id === id)?.fields || [], values = { ...initial(fields), ...v }; return html`
      <${Field} f=${{ type: 'choice', label: 'Tipo de memoria', options: typeOptions(list) }} value=${id} set=${(x) => { setId(x); setV({}); }} />
      <${Fields} fields=${fields} values=${values} set=${(k, x) => setV((s) => ({ ...s, [k]: x }))} />
      <div class="actions"><${Btn} kind="primary" icon="plus" onClick=${() => change((api) => api.w.post('/memory', { system: id, options: values }), 'Memoria creada: los asistentes ya saben usarla')}>Crear la memoria<//><span class="muted small">Se guarda en <code>.necodemicon/memory/</code>, con su propio historial de versiones.</span></div>`; }}<//>
  <//>`;
}
/** Cambiar de tipo: la nueva empieza vacía (menos «Dónde lo dejamos») y la de antes se queda en su carpeta. */
async function switchType(p, m) {
  const list = (await p.api.get('/memory/systems')).filter((s) => s.id !== m.system);
  const v = await form({ title: 'Cambiar de tipo de memoria', icon: 'memory', submit: 'Cambiar', width: 620,
    intro: `Se crea una memoria nueva y se lleva «Dónde lo dejamos». Lo demás se queda en ${m.path}: puedes pedirle a la IA que lo pase.`,
    fields: [{ name: 'system', type: 'choice', label: 'Nuevo tipo', options: typeOptions(list), value: list[0].id }, { name: 'move', type: 'checkbox', label: 'Pedir a la IA que pase lo que hay', value: true }],
    onSubmit: (x) => p.api.w.post('/memory', { system: x.system, replace: true }).then((r) => ({ ...x, ...r })) });
  if (!v) return;
  await change(() => null, 'Memoria cambiada');
  if (v.move) void runPrompt(`${v.name}-${v.system === 'karpathy' ? 'save' : 'remember'}`, { title: 'Pasar lo que había', intro: 'El asistente lee la memoria anterior y guarda en la nueva lo que siga valiendo.', label: 'Qué hacer', args: `Pasa a esta memoria lo que siga valiendo de la anterior, que está en ${m.path}. No borres nada de allí.` });
}
/** Una memoria de un tipo que ya no se usa: se lee y se pasa a la Memoria con un botón. */
function Old({ p, m, d }) {
  const convert = async () => {
    const r = await change((api) => api.w.post('/memory/convert'));
    if (r) toast([r.facts && plural(r.facts, 'hecho pasado', 'hechos pasados'), r.decisions && plural(r.decisions, 'decisión en docs/decisions', 'decisiones en docs/decisions'), r.left].filter(Boolean).join('. ') || 'La memoria ya es del tipo nuevo');
  };
  return html`<${Note} kind="warn" title=${`Esta memoria es de tipo «${d.systemName}», que ya no se usa.`} actions=${html`<${Btn} kind="primary" size="sm" icon="refresh" onClick=${convert}>Pasarla a la Memoria<//>`}>La IA la sigue leyendo, pero no guarda nada nuevo. Al pasarla, sus ficheros se quedan en <code>${m.path}</code>.<//>`;
}

/* ---------- dónde lo dejamos ---------- */
const NOW_FIELDS = [['doing', 'En qué estamos', /estamos/i], ['next', 'Siguiente paso', /siguiente/i], ['blockers', 'Bloqueos y dudas', /bloqueo|duda/i]];
export const handoff = (m) => runPrompt(`${m.name}-handoff`, { title: 'Cerrar la sesión', intro: 'El asistente guarda lo aprendido y apunta dónde queda el trabajo, para que la próxima sesión siga sin preguntar.', label: 'Algo más que apuntar', placeholder: 'Opcional' });
async function editNow(p, m, now) {
  const of = (re) => (now?.sections || []).filter((s) => re.test(s.title)).map((s) => s.text).join('\n\n'), rest = (now?.sections || []).filter((s) => !NOW_FIELDS.some(([, , re]) => re.test(s.title))).map((s) => `**${s.title}**\n\n${s.text}`).join('\n\n');
  const v = await form({ title: 'Dónde lo dejamos', icon: 'play', width: 640, intro: 'Lo primero que lee la IA al empezar. Corto y al grano.',
    fields: NOW_FIELDS.map(([name, label, re], i) => ({ name, label, type: 'textarea', rows: 4, value: [of(re), i === 0 && rest].filter(Boolean).join('\n\n') })),
    onSubmit: (x) => p.api.w.put(`${base(m)}/now`, x) });
  if (v) await change(() => null, 'Guardado');
}
function Now({ p, m, now }) {
  const buttons = html`<${Btn} size="sm" icon="bot" onClick=${() => handoff(m)}>Cerrar la sesión con IA<//><${Btn} size="sm" kind="ghost" icon="edit" title="Editar" aria-label="Editar dónde lo dejamos" onClick=${() => editNow(p, m, now)} />`;
  if (!now) return html`<section class="now empty-now"><${Icon} name="play" size=${18} /><div class="grow"><b>Dónde lo dejamos</b><small>Al cerrar una sesión, la IA apunta aquí por dónde seguir y la siguiente continúa sin preguntar.</small></div><div class="actions">${buttons}</div></section>`;
  return html`<section class="now"><header><${Icon} name="play" size=${18} /><h2>Dónde lo dejamos</h2><small class="muted">${ago(now.updated)}</small><span class="grow" /><div class="actions">${buttons}</div></header>
    <div class="now-cols">${now.sections.map((s) => html`<div key=${s.title}><h3>${s.title}</h3><${Markdown} text=${s.text} /></div>`)}</div></section>`;
}

/* ---------- hechos ---------- */
export const FACT_TYPES = { proyecto: ['Proyecto', 'folder', 'Objetivos, plazos y restricciones'], feedback: ['Lecciones', 'star', 'Correcciones y errores que no repetir'], usuario: ['Usuario', 'user', 'Con quién trabaja y cómo'], referencia: ['Referencias', 'link', 'Dónde está algo fuera del código'] };
const typeOf = (t) => FACT_TYPES[t] || FACT_TYPES.proyecto;
const FACTS = {
  noun: ['hecho', 'hechos'], placeholder: 'Buscar en la memoria', views: true, text: (x) => [x.title, x.description, x.file],
  filters: [{ id: 'type', name: 'Tipo', of: (x) => x.type, label: (v) => typeOf(v)[0], seg: true, order: Object.keys(FACT_TYPES) }],
  sorts: [{ id: 'new', name: 'Más recientes', cmp: (a, b) => b.updated - a.updated }, { id: 'name', name: 'Título', cmp: byName((x) => x.title) }, { id: 'long', name: 'Más largos', cmp: (a, b) => b.words - a.words }],
};
async function editFact(p, m, x, body) {
  const v = await form({ title: 'Editar', icon: 'edit', width: 680, fields: [
    { name: 'type', label: 'Tipo', type: 'select', value: x.type, options: Object.entries(FACT_TYPES).map(([value, [label, , hint]]) => ({ value, label: `${label} · ${hint}` })) },
    { name: 'title', label: 'Título', required: true, value: x.title },
    { name: 'description', label: 'De qué trata', value: x.description, hint: 'Una línea: con ella decide la IA si lo abre' },
    { name: 'body', label: 'Qué hay que recordar', type: 'textarea', rows: 10, required: true, value: body.trim() }],
  onSubmit: (y) => p.api.w.put(`${base(m)}/item`, { ...y, file: x.file }) });
  if (v) await change(() => null, 'Guardado');
  return !!v;
}
const forget = async (p, m, x) => await confirm({ title: `¿Olvidar «${x.title}»?`, text: 'La IA dejará de tenerlo en cuenta. Se puede recuperar desde el historial.', yes: 'Olvidar', danger: true }) && await change((api) => api.w.del(`${base(m)}/file?path=${enc(x.file)}`), 'Olvidado');
function FactDialog({ p, m, file: first, close }) {
  const [file, setFile] = useState(first), [trail, setTrail] = useState([]);
  const st = useLoad(async () => { const [d, f, graph] = await Promise.all([p.api.w.get(base(m)), p.api.w.get(`${base(m)}/file?path=${enc(file)}`), p.api.w.get(`${base(m)}/graph`)]); return { d, graph, x: d.items.find((i) => i.file === file) || { file, title: titleOf(d, file), type: '', description: '' }, body: splitFront(f.content).body }; }, [file]);
  const go = (f) => { setTrail((t) => [...t, file]); setFile(f); };
  const now = st.data, x = now?.x, isIndex = file === 'MEMORY.md';
  const near = now ? [...new Set(now.graph.links.filter((l) => !String(l.source + l.target).includes('?') && (l.source === file || l.target === file)).map((l) => (l.source === file ? l.target : l.source)))].filter((f) => f !== 'MEMORY.md') : [];
  return html`<${Dialog} side width=${660} icon=${isIndex ? 'memory' : typeOf(x?.type)[1]} title=${x?.title || '…'} onClose=${() => close()} onBack=${trail.length ? () => { setFile(trail.at(-1)); setTrail(trail.slice(0, -1)); } : undefined}
      foot=${x && html`${!isIndex && html`<${Btn} kind="ghost" icon="trash" onClick=${async () => { if (await forget(p, m, x)) close(); }}>Olvidar<//>`}<span class="grow" /><${Btn} kind="ghost" icon="folderOpen" onClick=${() => openFolder(`${m.path}/${file}`)}>Abrir la carpeta<//>${!isIndex && html`<${Btn} kind="primary" icon="edit" onClick=${async () => { if (await editFact(p, m, x, now.body)) void st.reload(); }}>Editar<//>`}`}>
    <${Loaded} from=${st} rows=${1} height=${200}>${({ d, body }) => html`
      ${!isIndex && html`<div class="facts"><${Tag} icon=${typeOf(x.type)[1]}>${typeOf(x.type)[0]}<//>${x.updated && html`<span class="muted small">${ago(x.updated)}</span>`}<span class="muted small mono">${file}</span></div>`}
      <div class="paper"><${Markdown} text=${body.replace(/^\s*#\s+.*\r?\n/, '')} onRef=${(to) => { const f = resolveRef(d.files, file, to); if (f) go(f); else toast(`No existe «${to}»`, 'info'); }} /></div>
      ${near.length > 0 && html`<h3>Relacionados</h3><ul class="lrows">${near.map((f) => { const y = d.items.find((i) => i.file === f); return html`<${Row} key=${f} icon=${typeOf(y?.type)[1]} title=${titleOf(d, f)} text=${y?.description} onClick=${() => go(f)} />`; })}</ul>`}`}<//>
  <//>`;
}
function Facts({ p, m, d, sub, add }) {
  const l = useList(`facts-${m.name}`, d.items, FACTS), show = (file) => open(FactDialog, { p, m, file });
  const wanted = sub.join('/');
  useEffect(() => { if (d.files.includes(wanted)) { void navigate(href('memory', 'pages'), { replace: true }); void show(wanted); } }, [wanted]);
  if (!d.items.length) return html`<${Empty} icon="memory" title="La memoria está vacía" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${add}>Apuntar algo<//><${Btn} icon="bot" onClick=${() => learn(m)}>Que la IA repase el proyecto<//>`}>La IA irá guardando aquí lo que aprenda: datos del proyecto, tus correcciones y dónde está cada cosa.<//>`;
  const menu = (x) => html`<${Menu} title=${`Opciones de ${x.title}`} items=${[{ label: 'Abrir', icon: 'eye', run: () => { void show(x.file); } }, { label: 'Editar', icon: 'edit', run: async () => { await editFact(p, m, x, splitFront((await p.api.w.get(`${base(m)}/file?path=${enc(x.file)}`)).content).body.replace(/^\s*#\s+.*\r?\n/, '')); } }, { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(`${m.path}/${x.file}`) }, '-', { label: 'Olvidar', icon: 'trash', danger: true, run: () => forget(p, m, x) }]} />`;
  return html`${l.bar}${l.empty ? l.none : l.view === 'rows'
    ? html`<ul class="lrows">${l.list.map((x) => html`<${Row} key=${x.file} icon=${typeOf(x.type)[1]} title=${x.title} text=${x.description} onClick=${() => show(x.file)} meta=${html`<${Tag}>${typeOf(x.type)[0]}<//><small>${ago(x.updated)}</small>`} actions=${menu(x)} />`)}</ul>`
    : html`<ul class="ents">${l.list.map((x) => html`<li key=${x.file} class=${cx('card ent fact-card', x.type)}><header><span class="lrow-ico"><${Icon} name=${typeOf(x.type)[1]} size=${17} /></span><h3 class="grow"><button type="button" onClick=${() => show(x.file)}>${x.title}</button></h3>${menu(x)}</header>
      ${x.description && x.description !== x.title && html`<p class="muted">${x.description}</p>`}<footer><span>${typeOf(x.type)[0]}</span><span class="grow" />${!x.indexed && html`<${Tag} kind="warn" title="La IA no sabe que existe: no está en MEMORY.md">fuera del índice<//>`}<span>${ago(x.updated)}</span></footer></li>`)}</ul>`}`;
}
const learn = (m) => runPrompt(`${m.name}-${m.system === 'karpathy' ? 'save' : 'remember'}`, { title: 'Guardar con IA', intro: 'El asistente guarda en la memoria lo que le digas o, si no escribes nada, lo que valga para el futuro.', label: 'Qué guardar', placeholder: 'Repasa el README y la documentación y guarda lo que no se vea en el código' });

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
      <div class="actions">${!edit && !d.old && html`<${Btn} icon="edit" onClick=${() => setEdit(true)}>Editar<//>`}<${Menu} title="Más opciones" items=${[{ label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(`${m.path}/${file}`) }, !d.old && !d.fixed.includes(file) && { label: 'Eliminar', icon: 'trash', danger: true, run: drop }]} /></div></header>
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
/** Una entidad: lo que se sabe de ella y con qué se relaciona. Se corrige aquí mismo. */
function EntityDialog({ p, m, id, close }) {
  const [name, setName] = useState(id), st = useLoad(() => p.api.w.get(`${base(m)}/graph`), []);
  const edit = async (b, msg) => { if (await change((api) => api.w.post(`${base(m)}/graph`, { name, ...b }), msg) === undefined) return false; await st.reload(); return true; };
  const graph = st.data, n = graph?.nodes.find((x) => x.id === name), rel = graph?.links.filter((l) => l.source === name || l.target === name) || [];
  const observe = async () => { const v = await form({ title: `Apuntar sobre ${name}`, icon: 'edit', fields: [{ name: 'text', label: 'Qué hay que saber', type: 'textarea', rows: 3, required: true }], onSubmit: (x) => p.api.w.post(`${base(m)}/source`, { title: name, text: x.text, type: n.group }) }); if (v) { await change(() => null, 'Guardado'); void st.reload(); } };
  const relate = async () => { const v = await form({ title: `Relacionar ${name}`, icon: 'link', fields: [{ name: 'type', label: 'Relación', value: 'usa', required: true, hint: 'En presente: usa, depende de, pertenece a…' }, { name: 'to', label: 'Con', type: 'select', required: true, options: graph.nodes.filter((x) => !x.missing && x.id !== name).map((x) => ({ value: x.id, label: x.label })) }] }); if (v) await edit({ action: 'relate', ...v }, 'Relación añadida'); };
  const rename = async () => { const v = await form({ title: `Cambiar ${name}`, icon: 'edit', fields: [{ name: 'to', label: 'Nombre', value: name, required: true }, { name: 'type', label: 'Tipo', value: n.group }] }); if (v && await edit({ action: 'rename', ...v }, 'Guardado')) setName(v.to.trim()); };
  const forgetIt = async () => { if (await confirm({ title: `¿Olvidar «${name}»?`, text: 'Se quita del grafo con sus relaciones. Se puede recuperar desde el historial.', yes: 'Olvidar', danger: true }) && await change((api) => api.w.post(`${base(m)}/graph`, { name, action: 'forget' }), 'Olvidado') !== undefined) close(); };
  return html`<${Dialog} side width=${600} title=${n?.label || name} icon="graph" onClose=${() => close()} foot=${n && !n.missing && html`<${Btn} kind="ghost" icon="trash" onClick=${forgetIt}>Olvidar<//><span class="grow" /><${Btn} icon="edit" onClick=${rename}>Nombre y tipo<//><${Btn} kind="primary" icon="plus" onClick=${observe}>Apuntar algo<//>`}>
    <${Loaded} from=${st} rows=${1} height=${160}>${() => (!n ? html`<${Empty} small icon="graph" title="Ya no está en el grafo" />` : html`
      <div class="facts"><${Tag}>${n.group}<//></div>
      ${n.missing && html`<${Note}>Se nombra en una relación, pero no hay ninguna entidad con este nombre.<//>`}
      ${n.detail?.length > 0 && html`<h3>Lo que se sabe</h3><ul class="lrows">${n.detail.map((o, i) => html`<${Row} key=${i} title=${html`<span class="obs">${o}</span>`} actions=${html`<${Btn} size="sm" kind="ghost" icon="x" title="Quitar" aria-label=${`Quitar: ${o}`} onClick=${() => edit({ action: 'forget-observation', observation: o }, 'Quitado')} />`} />`)}</ul>`}
      <h3>Relaciones</h3>
      ${rel.length > 0 && html`<ul class="lrows">${rel.map((l, i) => { const other = l.source === name ? l.target : l.source; return html`<${Row} key=${i} icon="link" title=${other} text=${l.source === name ? `${name} ${l.label || '→'} ${other}` : `${other} ${l.label || '→'} ${name}`} onClick=${() => setName(other)} actions=${!n.missing && html`<${Btn} size="sm" kind="ghost" icon="x" title="Quitar la relación" aria-label=${`Quitar la relación con ${other}`} onClick=${() => edit({ action: 'forget-relation', relation: { from: l.source, to: l.target, relationType: l.label } }, 'Relación quitada')} />`} />`; })}</ul>`}
      ${!n.missing && graph.nodes.length > 1 && html`<div class="actions"><${Btn} size="sm" icon="link" onClick=${relate}>Relacionar con otra<//></div>`}`)}<//>
  <//>`;
}
function MemoryGraph({ p, m, d }) {
  const st = useLoad(() => p.api.w.get(`${base(m)}/graph`), [m.name, d.history[0]?.hash, d.status?.entities]);
  const openNode = (n, graph) => {
    if (m.system === 'graph') { void open(EntityDialog, { p, m, id: n.id }); return; }
    if (n.missing) { toast(`«${n.label}» está enlazada pero todavía no existe`, 'info', m.system === 'facts' ? { label: 'Crearla', run: () => addSource(p, m, { title: n.label }) } : undefined); return; }
    if (m.system === 'facts') { void open(FactDialog, { p, m, file: n.id }); return; }
    void navigate(href('memory', ['pages', n.id]));
  };
  return html`<${Loaded} from=${st} rows=${1} height=${520}>${(graph) => html`
    <${GraphView} data=${graph} height=${Math.max(460, Math.min(760, window.innerHeight - 260))} label=${`Grafo de la memoria ${m.name}`} onOpen=${(n) => openNode(n, graph)} />
    <p class="muted small graph-help">Arrastra para moverte, la rueda acerca y aleja, y un clic abre ${m.system === 'graph' ? 'la entidad' : 'la página'}. Los nodos más grandes son los más enlazados${graph.nodes.some((n) => n.missing) ? '; los punteados, enlaces a páginas que no existen' : ''}.</p>`}<//>`;
}
/** La memoria de grafo, en lista: cada entidad con lo que se sabe de ella y con quién se relaciona. */
const ENTITIES = {
  noun: ['entidad', 'entidades'], placeholder: 'Buscar en la memoria', views: true, text: (n) => [n.label, n.group, ...(n.detail || [])],
  filters: [{ id: 'group', name: 'Tipo', of: (n) => n.group, label: (v) => v[0].toUpperCase() + v.slice(1), all: 'Todos los tipos' }],
  sorts: [{ id: 'links', name: 'Más relacionadas', cmp: (a, b) => b.degree - a.degree || byName((n) => n.label)(a, b) }, { id: 'name', name: 'Nombre', cmp: byName((n) => n.label) }, { id: 'known', name: 'Con más datos', cmp: (a, b) => (b.detail?.length || 0) - (a.detail?.length || 0) }],
};
function Entities({ graph, p, m, add }) {
  const l = useList(`entities-${m.name}`, graph.nodes, ENTITIES), show = (n) => { void open(EntityDialog, { p, m, id: n.id }); };
  if (!graph.nodes.length) return html`<${Empty} icon="graph" title="La memoria está vacía" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${add}>Nueva observación<//><${Btn} icon="bot" onClick=${() => learn(m)}>Que la IA repase el proyecto<//>`}>La IA irá apuntando aquí personas, apps, servicios y conceptos, y cómo se relacionan.<//>`;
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
  if (m.system === 'facts') return html`<${Facts} p=${p} m=${m} d=${d} sub=${sub} add=${() => addSource(p, m)} />`;
  if (m.system === 'graph') return html`<${Loaded} from=${ents} rows=${2} height=${120}>${(g) => g && html`<${Entities} graph=${g} p=${p} m=${m} add=${() => addSource(p, m)} />`}<//>`;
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
const STATE = { vigente: ['Vigente', 'ok'], propuesta: ['Propuesta', 'warn'], sustituida: ['Sustituida'], descartada: ['Descartada'] }, stateName = (s) => STATE[s]?.[0] || s;
function Decision({ p, x, all }) {
  const st = useLoad(() => p.api.w.get(`/decisions/file?path=${enc(x.file)}`), [x.id, x.status]), [edit, setEdit] = useState(false);
  const link = (id) => html`<a href=${href('memory', ['decisions', String(id).padStart(4, '0')])}>${all.find((d) => d.id === String(id).padStart(4, '0'))?.title || id}</a>`;
  return html`<header class="detail-head"><a class="icon-btn only-narrow" href=${href('memory', 'decisions')} aria-label="Volver a la lista"><${Icon} name="left" /></a>
      <div class="grow"><h2>${x.title}</h2><div class="facts"><${Tag} kind=${STATE[x.status]?.[1] || ''}>${stateName(x.status)}<//><span class="muted small">Decisión ${x.id}${x.date ? ` · ${x.date}` : ''}</span></div></div>
      <div class="actions">${!edit && html`<${Btn} icon="edit" onClick=${() => setEdit(true)}>Editar<//>`}${x.status === 'vigente' && html`<${Btn} icon="refresh" title="Escribe una nueva que la sustituye. Esta queda en el histórico" onClick=${() => newDecision({ supersedes: x.id })}>Sustituir<//>`}</div></header>
    ${x.superseded_by && html`<${Note} kind="warn">Ya no se aplica: la sustituye ${link(x.superseded_by)}.<//>`}${x.supersedes && html`<p class="muted small">Sustituye a ${link(x.supersedes)}.</p>`}
    <${Loaded} from=${st} rows=${1} height=${220}>${(f) => (edit ? html`<${Editor} value=${f.content} preview=${{}} label=${x.title} onClose=${() => setEdit(false)} onSave=${async (content) => { await p.api.w.put(`/decisions/file?path=${enc(x.file)}`, { content }); await st.reload(); await change(() => null, 'Decisión guardada'); }} />` : html`<div class="paper"><${Markdown} text=${f.content} /></div>`)}<//>`;
}
const DECISIONS = {
  noun: ['decisión', 'decisiones'], placeholder: 'Buscar una decisión', text: (x) => [x.id, x.title],
  filters: [{ id: 'status', name: 'Estado', of: (x) => x.status, label: stateName }],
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
    <ul class="problems">${list.map((x, i) => html`<li key=${i}><${Icon} name=${x.level === 'info' ? 'info' : 'alert'} size=${16} class=${{ error: 'err', warn: 'warn', info: 'muted' }[x.level]} /><div class="grow"><span>${x.message}</span><small><a href=${href('memory', [x.page.startsWith('raw/') ? 'sources' : 'pages', x.page === 'graph.jsonl' ? '' : x.page])} onClick=${() => close()}>${x.page}</a></small></div></li>`)}</ul>
  <//>`;
}
const review = async (p, m) => { const list = await p.api.w.get(`${base(m)}/lint`); if (list.length) void open(Issues, { m, list }); else toast('La memoria está en orden'); };

/* ---------- vista ---------- */
const MINE = 'Lo que la IA sabe de ti, en todos tus proyectos. Se queda en este ordenador y tu equipo no la ve.';
export const memory = ({ route, p }) => (p ? html`<${ProjectMemory} route=${route} p=${p} />` : html`<div class="page wide"><${PageHead} title="Memoria personal" icon="memory" desc=${MINE} /><${MyMemory} /></div>`);
function ProjectMemory({ route, p }) {
  const m = p.data.memory[0], broken = m?.error;
  const st = useLoad(() => (m && !broken ? p.api.w.get(base(m)) : Promise.resolve(null)), [p.id, m?.name, m?.system, broken]);
  const dec = useLoad(() => p.api.w.get('/decisions'), [p.id]);
  const again = () => { void st.reload(); void dec.reload(); };
  useEffect(() => { if (dec.data) again(); }, [p.version]);
  // La IA escribe en la memoria mientras trabaja: al volver a la ventana se ve lo último.
  useEffect(() => { const f = () => { if (!document.hidden) again(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [p.id, m?.name]);
  // Al cambiar de tipo, lo cargado es todavía de la memoria anterior.
  const d = st.data && st.data.system === m?.system ? st.data : null, asked = route.sub[0];
  const tabs = [
    { id: 'pages', name: { facts: 'Lo que sabe', graph: 'Entidades' }[m?.system] || 'Páginas', icon: 'memory', count: !d ? null : m.system === 'graph' ? d.status.entities : m.system === 'facts' ? d.status.facts : d.status.pages },
    d?.graph && { id: 'graph', name: 'Grafo', icon: 'graph' },
    m?.system === 'karpathy' && { id: 'sources', name: 'Fuentes', icon: 'file', count: d ? d.raw.length : null },
    { id: 'decisions', name: 'Decisiones', icon: 'scroll', count: dec.data ? dec.data.items.length : null },
    m && !d?.old && { id: 'history', name: 'Historial', icon: 'history' },
    { id: 'personal', name: 'Personal', icon: 'user' },
  ].filter(Boolean);
  const tab = tabs.some((t) => t.id === asked) ? asked : tabs[0].id;
  const drop = async () => { if (await confirm({ title: '¿Quitar la memoria del proyecto?', text: `Los asistentes dejarán de usarla. Sus ficheros se quedan en ${m.path}, por si la quieres de vuelta.`, yes: 'Quitar', danger: true })) await change((api) => api.w.del(base(m)), 'Memoria quitada'); };
  return html`<div class="page wide">
    <${PageHead} title="Memoria" icon="memory" desc=${tab === 'personal' ? MINE : 'Lo que la IA recuerda entre sesiones: lo lee antes de empezar y lo actualiza cuando aprende algo.'}>
      ${tab === 'decisions' ? html`<${Btn} kind="primary" icon="plus" onClick=${() => newDecision()}>Nueva decisión<//>` : tab !== 'personal' && m && !broken && !m.old && html`<${Btn} kind="primary" icon="plus" onClick=${() => addSource(p, m)}>${{ facts: 'Apuntar', graph: 'Nueva observación' }[m.system] || 'Añadir fuente'}<//>`}
      ${m && tab !== 'personal' && html`<${Menu} title="Más opciones de la memoria" items=${[
        ...(broken || m.old ? [] : [
          { label: 'Guardar con IA', hint: 'Lo que le digas o lo que haya aprendido', icon: 'bot', run: () => { void learn(m); } },
          { label: 'Cerrar la sesión con IA', hint: 'Guarda lo aprendido y apunta dónde lo dejamos', icon: 'play', run: () => { void handoff(m); } },
          m.system === 'karpathy' && { label: 'Preguntar a la memoria', icon: 'chat', run: () => { void runPrompt(`${m.name}-query`, { title: 'Preguntar a la memoria', label: 'Pregunta', placeholder: '¿Por qué elegimos PostgreSQL?' }); } },
          m.system === 'facts' && { label: 'Ver el índice', hint: 'Lo que lee la IA al empezar', icon: 'layers', run: () => { void open(FactDialog, { p, m, file: 'MEMORY.md' }); } },
          { label: 'Revisar', hint: 'Enlaces rotos, páginas sueltas y duplicados', icon: 'heart', run: () => review(p, m) }, '-']),
        { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(m.path || '.necodemicon/memory') },
        !broken && !m.old && { label: 'Cambiar de tipo', icon: 'refresh', disabled: m.fromTemplate, why: m.fromTemplate ? 'La trae una plantilla: quita la plantilla' : undefined, run: () => { void switchType(p, m); } }, '-',
        { label: 'Quitar la memoria', icon: 'trash', danger: true, disabled: m.fromTemplate, why: m.fromTemplate ? 'La trae una plantilla: quita la plantilla' : undefined, run: drop },
      ]} />`}
    <//>
    ${tab === 'personal' ? '' : d?.old ? html`<${Old} p=${p} m=${m} d=${d} />` : d && tab === 'pages' && html`<${Now} p=${p} m=${m} now=${d.now} />`}
    <${Tabs} value=${tab} tabs=${tabs} href=${(id) => href('memory', id)} />
    ${broken && tab !== 'personal' ? html`<${Note} kind="error" title="No se puede leer la memoria.">${broken}<//>` : ''}
    ${tab === 'personal' ? html`<${MyMemory} />` : tab === 'decisions' ? html`<${Loaded} from=${dec} rows=${2} height=${90}>${(x) => html`<${Decisions} p=${p} d=${x} id=${route.sub[1]} />`}<//>`
      : !m ? html`<${Choose} p=${p} />`
      : !broken && html`<${Loaded} from=${st} rows=${2} height=${140}>${(x) => x && d && (tab === 'pages' ? html`<${Pages} p=${p} m=${m} d=${x} sub=${route.sub.slice(1)} />` : tab === 'graph' ? html`<${MemoryGraph} p=${p} m=${m} d=${x} />` : tab === 'sources' ? html`<${Sources} p=${p} m=${m} d=${x} sub=${route.sub.slice(1)} />` : html`<${History} p=${p} m=${m} d=${x} />`)}<//>`}
  </div>`;
}
