// Marketplace: recursos y plantillas listos para añadir al proyecto, y las colecciones de las que salen.
import { html, useEffect, useMemo, cx, matches, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon, KINDS } from '../icons.js';
import { Btn, Dialog, Empty, Loaded, Menu, Note, PageHead, Tabs, Tag, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { byName, Row, useList } from '../list.js';
import { change, href, project } from '../state.js';
import { navigate } from '../router.js';
import { pickFolder } from '../dialogs.js';
import { Editor } from '../editor.js';
import { Markdown, splitFront } from '../md.js';
import { Frame, Logo, textOf, titleOf } from '../pieces.js';

export const ALL = { templates: { name: 'Plantillas', one: 'plantilla', icon: 'layers', what: 'Todo lo necesario para un tipo de proyecto, de una vez' }, ...KINDS };
/** El color de cada tipo, el mismo en toda la página. */
export const TINT = { templates: '#a855f7', agents: '#f97316', skills: '#22c55e', prompts: '#6366f1', rules: '#eab308', mcps: '#06b6d4', hooks: '#ec4899', tools: '#8b9bb4', components: '#14b8a6' };
const FEMALE = new Set(['templates', 'skills', 'rules', 'tools']);
/** Lo que se enseña primero: lo que casi todos los proyectos acaban usando. */
const PICKS = ['fullstack', 'basic', 'react-spa', 'api-node', 'code-reviewer', 'architect', 'conventional-commits', 'context7', 'github', 'playwright', 'chrome-devtools', 'figma', 'postgres', 'sentry', 'notion', 'linear', 'atlassian', 'slack', 'supabase', 'stripe', 'drawio', 'frontend-design'];
const rank = (it) => { const i = PICKS.indexOf(it.name); return i < 0 ? 99 : i; };

let names = new Map(); // nombre de cada colección, por su origen
const sourceName = (s) => (s === 'local' ? 'Propio del proyecto' : names.get(s) || (s === 'builtin' ? 'Necodemicon' : s.replace(/^github:/, '')));

/** Cómo está un elemento en el proyecto: null, 'own' (se puede quitar) o 'template' (lo trae una plantilla). */
function usage(data, it) {
  if (it.kind === 'templates') return data.templates.some((t) => t.ref === it.ref) ? 'own' : null;
  const r = data.resources[it.kind].find((x) => x.name === it.name && !x.missing);
  return !r ? null : r.fromTemplate ? 'template' : r.inherited ? 'inherited' : 'own';
}
export async function addItem(it) {
  const ok = await change((api) => (it.kind === 'templates' ? api.w.post('/templates', { ref: it.ref }) : api.w.post(`/resources/${it.kind}/${enc(it.name)}`, { from: it.source })));
  if (ok) toast(`${it.name} ${FEMALE.has(it.kind) ? 'añadida' : 'añadido'}`, 'ok', { label: 'Ver', run: () => navigate(href('resources', it.kind === 'templates' ? 'templates' : [it.kind, it.name])) });
}
const drop = (it) => change((api) => (it.kind === 'templates' ? api.w.del(`/templates?ref=${enc(it.ref)}`) : api.w.del(`/resources/${it.kind}/${enc(it.name)}`)), `${it.name} ${FEMALE.has(it.kind) ? 'quitada' : 'quitado'}`);

function AddButton({ it, data, size = 'sm' }) {
  const use = usage(data, it);
  if (use === 'template') return html`<${Tag} kind="accent" icon="layers">en una plantilla<//>`;
  if (use === 'inherited') return html`<${Tag} icon="layers">heredado<//>`;
  return use ? html`<${Btn} size=${size} icon="check" class="added" title="Está en el proyecto. Pulsa para quitarlo" onClick=${() => drop(it)}>${FEMALE.has(it.kind) ? 'Añadida' : 'Añadido'}<//>` : html`<${Btn} size=${size} icon="plus" kind=${size === 'sm' ? '' : 'primary'} onClick=${() => addItem(it)}>Añadir<//>`;
}

/* ---------- detalle ---------- */
const TEXT = ['agents', 'skills', 'rules', 'prompts'];
function Detail({ it, close }) {
  const p = project.use();
  const st = useLoad(() => p.api.w.get(`/marketplace/item?kind=${it.kind}&name=${enc(it.name)}&source=${enc(it.source)}`), []);
  const k = ALL[it.kind];
  return html`<${Dialog} side title=${nameOf(it)} icon=${k.icon} width=${620} onClose=${() => close()} foot=${html`<span class="muted small grow">${sourceName(it.source)}</span><${AddButton} it=${it} data=${p.data} size="" />`}>
    <div class="market-lead">${BRANDED.has(it.kind) && html`<${Mark} it=${it} size=${44} />`}<p class="lead">${about(it)}</p></div>
    ${it.type === 'component' && it.stories > 0 && html`<div class=${`cat-frame market-stage${dark() ? ' dark' : ''}`}><div style="width:100%"><${Frame} dark=${dark()} src=${previewOf(it)} title=${`Vista previa de ${it.name}`} /></div></div>`}
    ${(it.requires || it.license || it.info) && html`<dl class="dl">${it.requires && html`<div><dt>Necesita</dt><dd>${it.requires}</dd></div>`}${it.license && html`<div><dt>Licencia</dt><dd>${it.license}</dd></div>`}${it.info && html`<div><dt>Más información</dt><dd><a href=${it.info} target="_blank" rel="noopener noreferrer">${new URL(it.info).host}</a></dd></div>`}</dl>`}
    <${Loaded} from=${st} rows=${2} height=${120}>${(d) => (!d ? html`<${Note} kind="warn">No se ha podido leer su contenido.<//>`
      : d.contents ? html`${Object.entries(d.contents).map(([kind, names]) => html`<div key=${kind}><h3 class="sub">${ALL[kind]?.name || 'Memoria'}</h3><div class="tags wrap">${names.map((n) => html`<${Tag} key=${n} icon=${ALL[kind]?.icon || 'memory'}>${n}<//>`)}</div></div>`)}<p class="muted small">Al añadirla, los asistentes reciben todo esto. Si la plantilla se actualiza, tu proyecto también.</p>`
      : TEXT.includes(it.kind) ? html`<div class="paper"><${Markdown} text=${splitFront(d.text).body} /></div>`
      : html`<pre class="code"><code>${d.text}</code></pre>`)}<//>
  <//>`;
}

const BRANDED = new Set(['mcps', 'tools']);
export const Mark = ({ it, size = 36 }) => (BRANDED.has(it.kind) ? html`<${Logo} id=${it.name} name=${titleOf(it)} size=${size} />` : html`<span class="mk-mark" style=${`--k:${TINT[it.kind]};width:${size}px;height:${size}px`}><${Icon} name=${ALL[it.kind].icon} size=${size * 0.5} /></span>`);
export const nameOf = (it) => (BRANDED.has(it.kind) ? titleOf(it) : it.name);
export const about = (it) => (BRANDED.has(it.kind) ? textOf(it) : it.description);
const previewOf = (it) => { const p = project.get(); return p.api.w.url(`/marketplace/preview/${enc(it.source)}/${enc(it.name)}/${it.stories ? '__0.html' : enc(it.preview)}`); };
const dark = () => document.documentElement.dataset.theme !== 'light';
const typeName = (it) => it.category || (it.type === 'snippet' ? 'Snippet' : ALL[it.kind].one.replace(/^./, (c) => c.toUpperCase()));
export const Contents = ({ of }) => html`<ul class="mk-has">${Object.entries(of || {}).map(([k, n]) => html`<li key=${k} style=${`--k:${TINT[k]}`} title=${plural(n, ALL[k].one, ALL[k].name.toLowerCase())}><${Icon} name=${ALL[k].icon} size=${13} />${n}</li>`)}</ul>`;

/* ---------- tarjetas ---------- */
const Card = ({ it, data }) => { const live = it.type === 'component' && (it.stories > 0 || it.preview), use = usage(data, it); return html`<li class=${cx('mk-card', `k-${it.kind}`, use && 'on')} style=${`--k:${TINT[it.kind]}`}>
  ${live ? html`<div class=${cx('mk-cover live', dark() && it.stories && 'dark')}><${Frame} live=${it.stories > 0} dark=${dark()} src=${previewOf(it)} loading="lazy" scrolling="no" tabindex="-1" title=${`Vista previa de ${it.name}`} /></div>`
    : html`<div class="mk-cover"><${Icon} name=${ALL[it.kind].icon} size=${96} class="ghost" /><${Mark} it=${it} size=${it.kind === 'templates' ? 50 : 44} />${it.kind === 'templates' && html`<${Contents} of=${it.contents} />`}</div>`}
  <div class="mk-body"><h3><button type="button" onClick=${() => open(Detail, { it })}>${nameOf(it)}</button></h3><small>${typeName(it)}${it.source !== 'builtin' ? ` · ${sourceName(it.source)}` : ''}</small><p>${about(it)}</p></div>
  <footer><${AddButton} it=${it} data=${data} /></footer>
</li>`; };
const ItemRow = ({ it, data }) => html`<${Row} mark=${html`<${Mark} it=${it} size=${34} />`} title=${nameOf(it)} text=${about(it)} onClick=${() => open(Detail, { it })} on=${!!usage(data, it)} meta=${html`<${Tag} icon=${ALL[it.kind].icon}>${typeName(it)}<//>${it.source !== 'builtin' && html`<small>${sourceName(it.source)}</small>`}`} actions=${html`<${AddButton} it=${it} data=${data} />`} />`;
const Grid = ({ list, data, rows }) => (rows ? html`<ul class="lrows">${list.map((i) => html`<${ItemRow} key=${i.kind + i.name} it=${i} data=${data} />`)}</ul>` : html`<ul class="mk-grid">${list.map((i) => html`<${Card} key=${i.kind + i.name} it=${i} data=${data} />`)}</ul>`);

/** Unos cuantos para empezar, donde todavía no hay ninguno. */
export function Suggested({ p, kind, n = 4 }) {
  const st = useLoad(() => p.api.w.get('/marketplace'), [p.id]);
  const list = useMemo(() => { const seen = new Set(); return (st.data?.items || []).filter((i) => i.kind === kind && !usage(p.data, i) && !seen.has(i.name) && seen.add(i.name)).sort((a, b) => rank(a) - rank(b) || byName(nameOf)(a, b)).slice(0, n); }, [st.data, kind, p.data]);
  return list.length > 0 && html`<section class="mk-shelf"><header><div class="grow"><h2>Para empezar</h2><p>Del marketplace, listos para usar</p></div><a class="btn btn-sm" href=${href('market', '', `kind=${kind}`)}>Ver todos</a></header><${Grid} list=${list} data=${p.data} /></section>`;
}

/* ---------- explorar ---------- */
const STATE = { own: 'En el proyecto', template: 'En el proyecto', inherited: 'En el proyecto' };
function Explore({ p, route, st }) {
  const kind = ALL[route.query.get('kind')] ? route.query.get('kind') : '', from = route.query.get('de') || '';
  const pick = (k) => navigate(href('market', '', new URLSearchParams({ ...(k ? { kind: k } : {}), ...(from ? { de: from } : {}) }).toString()), { replace: true });
  // El mismo recurso puede estar en el proyecto y en una colección: manda la copia del proyecto.
  const items = useMemo(() => { const seen = new Set(); return st.data.items.filter((i) => { if (from && i.source !== from) return false; const id = `${i.kind}/${i.name}`; if (seen.has(id)) return false; seen.add(id); return true; }); }, [st.data, from]);
  const ofKind = useMemo(() => (kind ? items.filter((i) => i.kind === kind) : items), [items, kind]);
  const text = (i) => [i.name, nameOf(i), i.description, i.category, ALL[i.kind].one, ALL[i.kind].name];
  const l = useList(`market-${p.id}`, ofKind, { text, q0: route.query.get('q') || '', placeholder: 'Buscar: tests, postgres, revisión…', noun: ['recurso', 'recursos'], views: true,
    filters: [{ id: 'cat', name: 'Categoría', of: (i) => i.category, all: 'Todas las categorías' }, { id: 'source', name: 'Colección', of: (i) => i.source, label: sourceName, all: 'Todas las colecciones' }, { id: 'state', name: 'Estado', of: (i) => STATE[usage(p.data, i)] || 'Sin añadir', all: 'Añadidos o no' }],
    sorts: [{ id: 'best', name: 'Recomendados', cmp: (a, b) => rank(a) - rank(b) || byName(nameOf)(a, b) }, { id: 'name', name: 'Nombre', cmp: byName(nameOf) }, { id: 'cat', name: 'Categoría', cmp: (a, b) => typeName(a).localeCompare(typeName(b), 'es') || byName(nameOf)(a, b) }, { id: 'kind', name: 'Tipo', cmp: (a, b) => Object.keys(ALL).indexOf(a.kind) - Object.keys(ALL).indexOf(b.kind) || byName(nameOf)(a, b) }] });
  const hits = items.filter((i) => !l.q || matches(l.q, ...text(i).filter(Boolean))), count = (k) => hits.filter((i) => i.kind === k).length;
  const shelves = !kind && !l.q && !Object.values(l.filters).some(Boolean) && !from && l.sort === 'best' && l.view !== 'rows';
  return html`
    <div class="mk-kinds" role="radiogroup" aria-label="Tipo de recurso">
      <button type="button" role="radio" aria-checked=${!kind} onClick=${() => pick('')} style="--k:var(--accent)"><span><${Icon} name="store" size=${19} /></span><b>Todo</b><small>${hits.length}</small></button>
      ${Object.entries(ALL).map(([id, k]) => html`<button key=${id} type="button" role="radio" aria-checked=${kind === id} disabled=${!count(id) && kind !== id} title=${k.what} onClick=${() => pick(id)} style=${`--k:${TINT[id]}`}><span><${Icon} name=${k.icon} size=${19} /></span><b>${k.name}</b><small>${count(id)}</small></button>`)}
    </div>
    ${from && html`<p class="mk-from"><${Icon} name="layers" size=${15} />Solo lo de «${sourceName(from)}» <button type="button" class="link-btn" onClick=${() => navigate(href('market', '', kind && `kind=${kind}`), { replace: true })}>Ver todas las colecciones</button></p>`}
    ${l.bar}
    ${kind && !l.empty && html`<p class="muted mk-what">${ALL[kind].what}.</p>`}
    ${l.empty ? html`<${Empty} icon="search" small title="Nada por aquí" actions=${html`${kind && hits.length > 0 && html`<${Btn} onClick=${() => pick('')}>Ver ${plural(hits.length, 'resultado')} de otros tipos<//>`}<${Btn} icon="x" onClick=${() => { l.clear(); void pick(''); }}>Quitar los filtros<//>`}>${l.q ? `Nada coincide con «${l.q}»${kind ? ` en ${ALL[kind].name.toLowerCase()}` : ''}.` : 'No hay nada con esos filtros.'}<//>`
      : !ofKind.length ? html`<${Empty} icon=${kind ? ALL[kind].icon : 'store'} title="Todavía no hay nada aquí" />`
      : shelves ? Object.entries(ALL).map(([id, k]) => { const list = l.list.filter((i) => i.kind === id); return list.length > 0 && html`<section key=${id} class="mk-shelf" style=${`--k:${TINT[id]}`}><header><span class="mk-mark" style="width:30px;height:30px"><${Icon} name=${k.icon} size=${16} /></span><div class="grow"><h2>${k.name}</h2><p>${k.what}</p></div>${list.length > 6 && html`<${Btn} size="sm" kind="ghost" iconEnd="right" onClick=${() => pick(id)}>Ver ${FEMALE.has(id) ? 'las' : 'los'} ${list.length}<//>`}</header><${Grid} list=${list.slice(0, id === 'mcps' ? 12 : 6)} data=${p.data} /></section>`; })
      : html`<${Grid} list=${l.list} data=${p.data} rows=${l.view === 'rows'} />`}`;
}

/* ---------- colecciones ---------- */
const COL = { builtin: ['De serie', 'star'], own: ['De este proyecto', 'layers'], git: ['Repositorio', 'cloud'], folder: ['Carpeta', 'folder'] };
const colId = (c) => c.ref.split('/').pop();
async function newCollection(reload) {
  const r = await form({ title: 'Nueva colección', icon: 'layers', submit: 'Crear', intro: 'Una colección reúne agentes, skills, reglas, MCP y plantillas vuestros. Va en el repositorio del manifiesto, así que la tiene todo el equipo, y se puede usar en otros proyectos.',
    fields: [{ name: 'name', label: 'Nombre', required: true, placeholder: 'Equipo de pagos' }, { name: 'description', label: 'Para qué es', placeholder: 'Lo que usamos en todos los servicios de pagos' }],
    onSubmit: (v) => project.get().api.w.post('/collections', v) });
  if (r) { await reload(); void navigate(href('market', ['colecciones', r.ref.split('/').pop()])); }
}
async function addCollection(reload) {
  const r = await form({ title: 'Añadir una colección que ya existe', icon: 'plus', submit: 'Añadir', intro: 'Un repositorio o una carpeta con la estructura de un marketplace: agents/, skills/, mcps/, templates/…',
    fields: [{ name: 'ref', label: 'De dónde sale', required: true, mono: true, placeholder: 'github:org/repo, una dirección de git o una carpeta', end: (_, set) => html`<${Btn} icon="folder" title="Elegir una carpeta" aria-label="Elegir una carpeta" onClick=${async () => { const f = await pickFolder({ title: 'Carpeta de la colección' }); if (f) set(f); }} />` }],
    onSubmit: (v) => project.get().api.w.post('/marketplaces', v) });
  if (r) { await reload(); toast('Colección añadida'); }
}
const editCollection = (c, reload) => form({ title: 'Nombre y descripción', icon: 'edit', submit: 'Guardar', fields: [{ name: 'name', label: 'Nombre', required: true, value: c.name }, { name: 'description', label: 'Para qué es', value: c.description }], onSubmit: async (v) => { await project.get().api.w.put('/collections', { ref: c.ref, ...v }); await reload(); } });
async function removeCollection(c, reload) {
  const own = c.type === 'own';
  if (!await confirm({ title: own ? `¿Borrar «${c.name}»?` : `¿Quitar «${c.name}»?`, text: own ? 'Se borra del proyecto con todo lo que tiene. Su carpeta se guarda en la papelera (.necodemicon/cache/papelera).' : 'Lo que uses de ella dejará de encontrarse, salvo que tengas una copia propia.', yes: own ? 'Borrar' : 'Quitar', danger: true })) return false;
  const ok = await change((api) => api.w.del(`/${own ? 'collections' : 'marketplaces'}?ref=${enc(c.ref)}`), own ? 'Colección borrada' : 'Colección quitada');
  if (ok) await reload();
  return ok;
}
const share = (c, reload) => attempt(async () => { await project.get().api.w.post('/collections/share', { ref: c.ref }); await reload(); }, 'Ahora se ofrece en todos tus proyectos de este ordenador');
const colMenu = (c, reload, after) => [
  { label: 'Ver sus recursos', icon: 'store', run: () => navigate(href('market', '', `de=${enc(c.ref)}`)) },
  c.type === 'own' && { label: 'Cambiar el nombre', icon: 'edit', run: () => editCollection(c, reload) },
  c.type === 'own' && !c.shared && { label: 'Usar en todos mis proyectos', icon: 'copy', hint: 'En este ordenador', run: () => share(c, reload) },
  c.type !== 'builtin' && c.project && '-',
  c.type !== 'builtin' && c.project && { label: c.type === 'own' ? 'Borrar' : 'Quitar del proyecto', icon: 'trash', danger: true, run: async () => { if (await removeCollection(c, reload)) after?.(); } },
];
const ColMark = ({ c, size = 46 }) => (c.type === 'builtin' ? html`<span class="mk-mark" style=${`--k:var(--accent);width:${size}px;height:${size}px`}><${Icon} name="star" size=${size * 0.5} /></span>` : html`<${Logo} id=${c.ref} name=${c.name} size=${size} />`);

function Collections({ st, reload }) {
  const l = useList('market-collections', st.data, { text: (c) => [c.name, c.description, c.ref], placeholder: 'Buscar colecciones', noun: ['colección', 'colecciones'], filters: [{ id: 'type', name: 'De dónde', of: (c) => c.type, label: (v) => COL[v][0], seg: true, order: ['own', 'git', 'folder', 'builtin'] }], sorts: [{ id: 'def', name: 'Como están' }, { id: 'name', name: 'Nombre', cmp: byName() }, { id: 'count', name: 'Más recursos', cmp: (a, b) => b.count - a.count }],
    extra: html`<${Btn} icon="plus" onClick=${() => addCollection(reload)}>Añadir una que ya existe<//>` });
  const card = (c) => html`<li key=${c.ref} class=${cx('mk-col', c.error && 'bad')}>
    <header><${ColMark} c=${c} /><div class="grow"><h3><a href=${c.type === 'own' ? href('market', ['colecciones', colId(c)]) : href('market', '', `de=${enc(c.ref)}`)}>${c.name}</a></h3><small><${Icon} name=${COL[c.type][1]} size=${13} />${COL[c.type][0]}${c.global || c.shared ? ' · en todos tus proyectos' : ''}</small></div><${Menu} size="sm" title=${`Más opciones de ${c.name}`} items=${() => colMenu(c, reload)} /></header>
    <p>${c.error ? html`<span class="err">${c.error}</span>` : c.description || html`<code>${c.ref}</code>`}</p>
    <footer>${c.count ? html`<${Contents} of=${c.kinds} />` : html`<small class="muted">Vacía</small>`}</footer>
  </li>`;
  return html`${l.bar}${l.empty ? l.none : html`<ul class="mk-cols">${l.list.map(card)}<li class="mk-new"><button type="button" onClick=${() => newCollection(reload)}><${Icon} name="plus" size=${22} /><b>Nueva colección</b><small>Con los agentes, skills y reglas de tu equipo</small></button></li></ul>`}`;
}

/** Una colección propia: su contenido se crea, se edita y se quita aquí. */
function ItemEditor({ p, c, it, reload, close }) {
  const st = useLoad(() => p.api.w.get(`/marketplace/item?kind=${it.kind}&name=${enc(it.name)}&source=${enc(c.ref)}`), []);
  const save = async (text) => { await p.api.w.put('/collections/items', { ref: c.ref, kind: it.kind, name: it.name, text }); toast('Guardado'); await reload(); };
  return html`<${Dialog} title=${it.name} icon=${ALL[it.kind].icon} width=${900} onClose=${() => close()}><${Loaded} from=${st} rows=${1} height=${320}>${(d) => html`<${Editor} value=${d.text} onSave=${save} onClose=${() => close()} preview=${TEXT.includes(it.kind) ? {} : undefined} label=${`Contenido de ${it.name}`} />`}<//><//>`;
}
function Collection({ p, c, items, reload }) {
  const mine = (st) => st.filter((i) => i.source === c.ref), list = mine(items);
  const local = items.filter((i) => i.source === 'local' && !list.some((x) => x.kind === i.kind && x.name === i.name));
  const add = (body, msg) => attempt(async () => { await p.api.w.post('/collections/items', { ref: c.ref, ...body }); await reload(); }, msg);
  const addMine = async () => { const v = await form({ title: 'Añadir uno del proyecto', icon: 'plus', submit: 'Añadir', intro: 'Se copia a la colección. El del proyecto se queda como está.', fields: [{ name: 'item', label: 'Recurso', type: 'select', options: local.map((i) => ({ value: `${i.kind}/${i.name}`, label: `${i.name} · ${ALL[i.kind].one}` })) }] }); if (v) { const [kind, ...n] = v.item.split('/'); await add({ kind, name: n.join('/'), from: 'local' }, 'Añadido a la colección'); } };
  const create = async () => { const v = await form({ title: 'Nuevo recurso', icon: 'plus', submit: 'Crear', fields: [{ name: 'kind', label: 'Tipo', type: 'select', options: Object.entries(KINDS).map(([value, k]) => ({ value, label: k.name })) }, { name: 'name', label: 'Nombre', required: true, placeholder: 'revisor-de-accesibilidad' }, { name: 'description', label: 'Para qué sirve', required: true, hint: 'El asistente lo lee para saber cuándo usarlo' }] }); if (v && await add(v, 'Creado')) open(ItemEditor, { p, c, it: { kind: v.kind, name: v.name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }, reload }); };
  const template = async () => { const v = await form({ title: 'Plantilla con todo', icon: 'layers', submit: 'Crear', intro: 'Reúne lo que tiene ahora la colección, para añadirlo a un proyecto de una vez.', fields: [{ name: 'name', label: 'Nombre', required: true, value: colId(c) }, { name: 'description', label: 'Para qué proyectos es' }] }); if (v) await add({ kind: 'templates', ...v }, 'Plantilla creada'); };
  const drop = async (it) => { if (await confirm({ title: `¿Quitar «${it.name}» de la colección?`, text: 'Se guarda en la papelera del proyecto. Quien lo use de esta colección dejará de encontrarlo.', yes: 'Quitar', danger: true }) && await attempt(() => p.api.w.del(`/collections/items?ref=${enc(c.ref)}&kind=${it.kind}&name=${enc(it.name)}`), 'Quitado')) await reload(); };
  const l = useList(`collection-${c.ref}`, list, { text: (i) => [i.name, i.description], placeholder: 'Buscar en la colección', noun: ['recurso', 'recursos'], filters: [{ id: 'kind', name: 'Tipo', of: (i) => i.kind, label: (v) => ALL[v].name, icon: (v) => ALL[v].icon }], sorts: [{ id: 'name', name: 'Nombre', cmp: byName() }, { id: 'kind', name: 'Tipo', cmp: (a, b) => Object.keys(ALL).indexOf(a.kind) - Object.keys(ALL).indexOf(b.kind) }] });
  const actions = html`${local.length > 0 && html`<${Btn} icon="copy" onClick=${addMine}>Uno del proyecto<//>`}<${Btn} icon="plus" kind="primary" onClick=${create}>Nuevo recurso<//>`;
  return html`<div class="page wide">
    <${PageHead} title=${c.name} back=${href('market', 'colecciones')} desc=${c.description || 'Colección de este proyecto'}>${list.length > 1 && html`<${Btn} icon="layers" onClick=${template}>Plantilla con todo<//>`}${actions}<${Menu} title="Más opciones" items=${() => colMenu(c, reload, () => navigate(href('market', 'colecciones')))} /><//>
    <p class="muted small mk-path"><${Icon} name="folder" size=${14} /> <code>${c.ref}</code> · va en el repositorio del manifiesto</p>
    ${!list.length ? html`<${Empty} icon="layers" title="Todavía está vacía" actions=${actions}>Añade los agentes, skills, reglas o MCP que queráis compartir. Después aparecen en el Marketplace como los demás.<//>`
      : html`${l.bar}${l.empty ? l.none : html`<ul class="lrows">${l.list.map((it) => html`<${Row} key=${it.kind + it.name} mark=${html`<${Mark} it=${it} size=${34} />`} title=${it.name} text=${it.description} onClick=${() => open(ItemEditor, { p, c, it, reload })} meta=${html`<${Tag}>${ALL[it.kind].one}<//>`} actions=${html`<${AddButton} it=${it} data=${p.data} /><${Btn} size="sm" icon="edit" title="Editar" aria-label=${`Editar ${it.name}`} onClick=${() => open(ItemEditor, { p, c, it, reload })} /><${Btn} size="sm" icon="trash" title="Quitar de la colección" aria-label=${`Quitar ${it.name}`} onClick=${() => drop(it)} />`} />`)}</ul>`}`}
  </div>`;
}

/* ---------- la página ---------- */
const WALL = ['github', 'figma', 'postgres', 'playwright', 'notion', 'sentry', 'slack', 'stripe', 'supabase', 'linear', 'mongodb', 'cloudflare'];
export function market({ route, p }) {
  const st = useLoad(() => p.api.w.get('/marketplace'), [p.id]), cols = useLoad(() => p.api.w.get('/collections'), [p.id]);
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  const reload = () => Promise.all([st.reload(), cols.reload()]);
  names = useMemo(() => new Map((cols.data || []).map((c) => [c.ref, c.name])), [cols.data]);
  const tab = route.sub[0] === 'colecciones' ? 'colecciones' : 'explorar', one = tab === 'colecciones' && route.sub[1];
  const update = () => attempt(async () => { await p.api.w.get('/marketplace?refresh=1'); await reload(); }, 'Colecciones actualizadas');
  if (one) {
    const c = cols.data?.find((x) => x.type === 'own' && colId(x) === one);
    if (st.error || cols.error || !st.data || !cols.data) return html`<div class="page wide"><${Loaded} from=${st.error || !st.data ? st : cols} rows=${3} height=${90}>${() => null}<//></div>`;
    return c ? html`<${Collection} key=${c.ref} p=${p} c=${c} items=${st.data.items} reload=${reload} />` : html`<div class="page"><${Empty} title="Esa colección ya no está" actions=${html`<${Btn} href=${href('market', 'colecciones')}>Ver las colecciones<//>`} /></div>`;
  }
  return html`<div class="page wide">
    <div class="mk-hero"><${PageHead} title="Marketplace" icon="store" desc="Agentes, skills, reglas, MCP y plantillas listos para usar. Se añaden con un clic y los asistentes los ven al momento.">
      ${(cols.data || []).some((c) => c.type === 'git') && html`<${Btn} icon="refresh" onClick=${update}>Actualizar<//>`}<${Btn} icon="plus" kind="primary" onClick=${() => newCollection(reload)}>Nueva colección<//>
    <//><div class="mk-wall" aria-hidden="true">${WALL.map((n) => html`<${Logo} key=${n} id=${n} size=${38} />`)}</div></div>
    <${Tabs} value=${tab} href=${(id) => href('market', id === 'explorar' ? '' : id)} tabs=${[{ id: 'explorar', name: 'Explorar', icon: 'store', count: st.data && new Set(st.data.items.map((i) => `${i.kind}/${i.name}`)).size }, { id: 'colecciones', name: 'Colecciones', icon: 'layers', count: cols.data?.length }]} />
    ${tab === 'colecciones' ? html`<${Loaded} from=${cols} rows=${2} height=${150}>${() => html`<${Collections} st=${cols} reload=${reload} />`}<//>` : html`<${Loaded} from=${st} rows=${3} height=${160}>${() => html`<${Explore} p=${p} route=${route} st=${st} />`}<//>`}
  </div>`;
}
