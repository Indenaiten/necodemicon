// Marketplace: recursos y plantillas listos para añadir al proyecto.
import { html, useEffect, useMemo, useState, matches, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon, KINDS } from '../icons.js';
import { Btn, Dialog, Empty, Loaded, Note, PageHead, Search, Tag, attempt, confirm, open, toast, useLoad } from '../ui.js';
import { change, href, project } from '../state.js';
import { navigate } from '../router.js';
import { pickFolder } from '../dialogs.js';
import { Markdown, splitFront } from '../md.js';

const ALL = { templates: { name: 'Plantillas', one: 'plantilla', icon: 'layers', what: 'Todo lo necesario para un tipo de proyecto, de una vez' }, ...KINDS };
const FEMALE = new Set(['templates', 'skills', 'rules', 'tools']);
const sourceName = (s) => (s === 'builtin' ? 'Necodemicon' : s === 'local' ? 'de este proyecto' : s.replace(/^github:/, ''));

/** Cómo está un elemento en el proyecto: null, 'own' (se puede quitar) o 'template' (lo trae una plantilla). */
function usage(data, it) {
  if (it.kind === 'templates') return data.templates.some((t) => t.ref === it.ref) ? 'own' : null;
  const r = data.resources[it.kind].find((x) => x.name === it.name && !x.missing);
  return !r ? null : r.fromTemplate ? 'template' : r.inherited ? 'inherited' : 'own';
}
async function add(it) {
  const ok = await change((api) => (it.kind === 'templates' ? api.w.post('/templates', { ref: it.ref }) : api.w.post(`/resources/${it.kind}/${enc(it.name)}`, { from: it.source })));
  if (ok) toast(`${it.name} ${FEMALE.has(it.kind) ? 'añadida' : 'añadido'}`, 'ok', { label: 'Ver', run: () => navigate(href('resources', it.kind === 'templates' ? 'templates' : [it.kind, it.name])) });
}
const drop = (it) => change((api) => (it.kind === 'templates' ? api.w.del(`/templates?ref=${enc(it.ref)}`) : api.w.del(`/resources/${it.kind}/${enc(it.name)}`)), `${it.name} ${FEMALE.has(it.kind) ? 'quitada' : 'quitado'}`);

function AddButton({ it, data, size = 'sm' }) {
  const use = usage(data, it);
  if (use === 'template') return html`<${Tag} kind="accent" icon="layers">en una plantilla<//>`;
  if (use === 'inherited') return html`<${Tag} icon="layers">heredado<//>`;
  return use ? html`<${Btn} size=${size} icon="check" class="added" title="Está en el proyecto. Pulsa para quitarlo" onClick=${() => drop(it)}>${FEMALE.has(it.kind) ? 'Añadida' : 'Añadido'}<//>` : html`<${Btn} size=${size} icon="plus" kind=${size === 'sm' ? '' : 'primary'} onClick=${() => add(it)}>Añadir<//>`;
}

/* ---------- detalle ---------- */
const TEXT = ['agents', 'skills', 'rules', 'prompts'];
function Detail({ it, close }) {
  const p = project.use();
  const st = useLoad(() => p.api.w.get(`/marketplace/item?kind=${it.kind}&name=${enc(it.name)}&source=${enc(it.source)}`), []);
  const k = ALL[it.kind];
  return html`<${Dialog} side title=${it.name} icon=${k.icon} width=${620} onClose=${() => close()} foot=${html`<span class="muted small grow">${sourceName(it.source)}</span><${AddButton} it=${it} data=${p.data} size="" />`}>
    <p class="lead">${it.description}</p>
    <${Loaded} from=${st} rows=${2} height=${120}>${(d) => (!d ? html`<${Note} kind="warn">No se ha podido leer su contenido.<//>`
      : d.contents ? html`${Object.entries(d.contents).map(([kind, names]) => html`<div key=${kind}><h3 class="sub">${ALL[kind]?.name || 'Memoria'}</h3><div class="tags wrap">${names.map((n) => html`<${Tag} key=${n} icon=${ALL[kind]?.icon || 'memory'}>${n}<//>`)}</div></div>`)}<p class="muted small">Al añadirla, los asistentes reciben todo esto. Si la plantilla se actualiza, tu proyecto también.</p>`
      : TEXT.includes(it.kind) ? html`<div class="paper"><${Markdown} text=${splitFront(d.text).body} /></div>`
      : html`<pre class="code"><code>${d.text}</code></pre>`)}<//>
  <//>`;
}

/* ---------- colecciones ---------- */
function Sources({ close, onChange }) {
  const p = project.use(), [ref, setRef] = useState('');
  const own = p.data.ownMarketplaces, list = p.data.marketplace;
  const save = async (value) => { if (await change((api) => api.w.post('/marketplaces', { ref: value }), 'Colección añadida')) { setRef(''); onChange(); } };
  const remove = async (x) => { if (await confirm({ title: '¿Quitar esta colección?', text: 'Lo que uses de ella dejará de encontrarse, salvo que tengas una copia propia.', yes: 'Quitar', danger: true }) && await change((api) => api.w.del(`/marketplaces?ref=${enc(x)}`), 'Colección quitada')) onChange(); };
  return html`<${Dialog} title="Colecciones de este proyecto" icon="store" width=${600} onClose=${() => close()}>
    <p class="intro">De dónde salen los recursos. Puedes añadir la de tu equipo: una carpeta o un repositorio con la misma estructura.</p>
    <ul class="rows">${list.map((x) => html`<li key=${x}><${Icon} name=${x === 'builtin' ? 'star' : /^(github:|https?:|git@|ssh:)/.test(x) ? 'cloud' : 'folder'} class=${x === 'builtin' ? 'accent' : ''} /><div class="grow"><b class=${x === 'builtin' ? '' : 'mono'}>${x === 'builtin' ? 'Necodemicon' : x}</b><small>${x === 'builtin' ? 'La que viene de serie' : own.includes(x) ? 'De este proyecto' : 'De todos tus proyectos'}</small></div>${x !== 'builtin' && own.includes(x) && html`<${Btn} size="sm" icon="trash" title="Quitar" aria-label=${`Quitar ${x}`} onClick=${() => remove(x)} />`}</li>`)}</ul>
    <div class="path-bar"><input class="mono" value=${ref} placeholder="github:org/repo, una dirección de git o una carpeta" aria-label="Origen de la colección" onInput=${(e) => setRef(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && ref.trim()) void save(ref); }} /><${Btn} icon="folder" title="Elegir una carpeta" aria-label="Elegir una carpeta" onClick=${async () => { const f = await pickFolder({ title: 'Carpeta de la colección' }); if (f) await save(f); }} /><${Btn} kind="primary" disabled=${!ref.trim()} onClick=${() => save(ref)}>Añadir<//></div>
    <p class="muted small">Para tener una colección en todos tus proyectos, añádela en <a href="/marketplaces">Marketplaces de este equipo</a>.</p>
  <//>`;
}

/* ---------- vista ---------- */
const Card = ({ it, data }) => html`<article class="market-card">
  <header><span class="page-icon"><${Icon} name=${ALL[it.kind].icon} size=${18} /></span><div class="grow"><h3><button type="button" onClick=${() => open(Detail, { it })}>${it.name}</button></h3><small>${ALL[it.kind].one}${it.source !== 'builtin' ? ` · ${sourceName(it.source)}` : ''}</small></div></header>
  <p>${it.description}</p>
  <footer><${AddButton} it=${it} data=${data} /></footer>
</article>`;

export function market({ route, p }) {
  const kind = ALL[route.query.get('kind')] ? route.query.get('kind') : '';
  const [q, setQ] = useState(route.query.get('q') || '');
  const st = useLoad(() => p.api.w.get('/marketplace'), [p.id, p.ws]);
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  // El mismo recurso puede estar en el proyecto y en una colección: manda la copia del proyecto.
  const items = useMemo(() => { const seen = new Set(); return (st.data?.items || []).filter((i) => { const id = `${i.kind}/${i.name}`; if (seen.has(id)) return false; seen.add(id); return true; }); }, [st.data]);
  const hits = items.filter((i) => matches(q, i.name, i.description, ALL[i.kind].one, ALL[i.kind].name)), shown = hits.filter((i) => !kind || i.kind === kind);
  const count = (k) => hits.filter((i) => i.kind === k).length;
  const pick = (k) => navigate(href('market', '', k && `kind=${k}`), { replace: true });
  const update = () => attempt(async () => { await p.api.w.get('/marketplace?refresh=1'); await st.reload(); }, 'Colecciones actualizadas');
  const grid = (list) => html`<div class="market">${list.map((i) => html`<${Card} key=${i.kind + i.name} it=${i} data=${p.data} />`)}</div>`;
  return html`<div class="page wide">
    <${PageHead} title="Marketplace" desc="Recursos listos para usar. Se añaden con un clic y los asistentes los ven al momento.">
      ${(st.data?.sources || []).length > 1 && html`<${Btn} icon="refresh" onClick=${update}>Actualizar<//>`}<${Btn} icon="layers" onClick=${() => open(Sources, { onChange: st.reload })}>Colecciones<//>
    <//>
    <${Loaded} from=${st} rows=${3} height=${130}>${() => html`
      <div class="market-bar"><${Search} value=${q} onChange=${setQ} placeholder="Buscar: tests, postgres, revisión…" autofocus />
        <div class="chips" role="radiogroup" aria-label="Tipo de recurso"><button type="button" role="radio" aria-checked=${!kind} onClick=${() => pick('')}>Todo <b>${hits.length}</b></button>${Object.entries(ALL).map(([id, k]) => html`<button key=${id} type="button" role="radio" aria-checked=${kind === id} disabled=${!count(id) && kind !== id} onClick=${() => pick(id)}><${Icon} name=${k.icon} size=${14} />${k.name} <b>${count(id)}</b></button>`)}</div></div>
      ${!shown.length ? html`<${Empty} title="Nada por aquí" small actions=${html`${kind && hits.length > 0 && html`<${Btn} onClick=${() => pick('')}>Ver ${plural(hits.length, 'resultado')} de otros tipos<//>`}<${Btn} onClick=${() => { setQ(''); void pick(''); }}>Quitar los filtros<//>`}>${q ? `Nada coincide con «${q}»${kind ? ` en ${ALL[kind].name.toLowerCase()}` : ''}.` : 'No hay nada de este tipo.'}<//>`
        : kind || q ? html`${kind && html`<p class="muted">${ALL[kind].what}.</p>`}${grid(shown)}`
        : Object.entries(ALL).map(([id, k]) => { const list = items.filter((i) => i.kind === id); return list.length > 0 && html`<section key=${id} class="market-group"><header><h2>${k.name}</h2><p class="grow">${k.what}</p>${list.length > 4 && html`<${Btn} size="sm" kind="ghost" iconEnd="right" onClick=${() => pick(id)}>Ver ${FEMALE.has(id) ? 'las' : 'los'} ${list.length}<//>`}</header>${grid(list.slice(0, 4))}</section>`; })}
    `}<//>
  </div>`;
}
