// Documentación del proyecto: todos sus proyectos de documentación (la de docs/, y las páginas y webs de cada repositorio
// o app) en tarjetas o en lista, con su web para arrancarla, y todas las páginas juntas. Dentro de uno, su lector y su editor.
import { html, useEffect, useState, cx, matches, plural, ago, LOCAL } from '../lib.js';
import { enc } from '../api.js';
import { Icon, ToolMark, hasMark } from '../icons.js';
import { Btn, Dialog, Empty, Loaded, Menu, Note, PageHead, Search, Spinner, Tabs, Tag, attempt, confirm, open, runDialog, toast, useLoad } from '../ui.js';
import { change, href, openFolder } from '../state.js';
import { navigate } from '../router.js';
import { newDoc } from '../dialogs.js';
import { Editor } from '../editor.js';
import { Markdown } from '../md.js';
import { Tickets } from '../tickets.js';
import { Row, byDate, byName, useList } from '../list.js';

const dirOf = (f) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '');
/** Ruta de un enlace relativo a la página `from`. */
const join = (from, to) => { const at = dirOf(from).split('/').filter(Boolean); for (const s of to.split('/')) if (s === '..') at.pop(); else if (s && s !== '.') at.push(s); return at.join('/'); };
const GROUPS = { decisions: 'Decisiones', guides: 'Guías', guias: 'Guías', reference: 'Referencia', referencia: 'Referencia', docs: 'Documentación', doc: 'Documentación' };
/** Dirección de una página de un conjunto (las de docs/ no llevan `set`) o, sin página, del conjunto. */
const linkTo = (set, file = '', extra = '') => href('docs', file, [(!set.main || !file) && `set=${enc(set.id)}`, extra].filter(Boolean).join('&'));
const setQuery = (set, sep = '&') => (set.main ? '' : `${sep}set=${enc(set.id)}`);
const folderOf = (set) => (set.dir === '.' ? 'La raíz del proyecto' : `${set.dir}/`);
const iconOf = (set) => (set.main ? 'docs' : set.id === '.' ? 'home' : set.repo ? 'repo' : 'folder');
const Mark = ({ set }) => (set.site && hasMark(set.site.tool) ? html`<${ToolMark} id=${set.site.tool} size=${36} />` : html`<span class="page-icon"><${Icon} name=${set.site && !set.pages.length ? 'globe' : iconOf(set)} size=${18} /></span>`);

/* ---------- las webs: arrancarlas, abrirlas y pararlas ---------- */
const BUSY = ['installing', 'starting'];
const stateOf = (set) => (!set.site ? 'none' : BUSY.includes(set.web.state) ? 'starting' : set.web.state);
const STATE = { running: ['ok', 'check', 'En marcha'], starting: ['accent', '', 'Arrancando'], error: ['danger', 'alert', 'No ha arrancado'], stopped: ['', '', 'Parada'], none: ['', '', 'Sin web'] };

/** Lo que va contando una web mientras arranca o está en marcha. */
function Log({ p, set, close }) {
  const st = useLoad(() => p.api.get(`/docs/web?set=${enc(set.id)}`), [set.id]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void st.reload(); }, 1500); return () => clearInterval(t); }, []);
  return html`<${Dialog} title=${`Registro de ${set.site.toolName}`} icon="terminal" side width=${620} onClose=${close}><p class="muted small">${set.name} · <code>${set.site.dir}</code></p>
    <${Loaded} from=${st} rows=${1} height=${260}>${(w) => html`<pre class="log tall">${w.log.join('\n') || 'Aún no ha dicho nada.'}</pre>`}<//><//>`;
}

/** Los documentos con el estado al día de sus webs, y lo que se puede hacer con ellas. */
function useDocs(p) {
  const st = useLoad(() => p.api.get('/docs'), [p.id]), [webs, setWebs] = useState(null);
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  const sets = st.data?.sets.map((s) => ({ ...s, web: (webs || {})[s.id] || s.web })) || [];
  const refresh = async () => { const w = await p.api.get('/docs/web').catch(() => null); if (w) setWebs(w); return w; };
  const busy = sets.some((s) => BUSY.includes(s.web.state));
  useEffect(() => {
    if (!busy) return undefined;
    const t = setInterval(async () => {
      const w = await refresh();
      for (const s of sets) if (w && BUSY.includes(s.web.state) && !BUSY.includes(w[s.id]?.state)) {
        if (w[s.id]?.state === 'running') toast(`${s.site.toolName} en marcha`, 'ok', LOCAL ? { label: 'Abrir', run: () => window.open(w[s.id].url, '_blank', 'noopener') } : undefined);
        void st.reload();
      }
    }, 1500);
    return () => clearInterval(t);
  }, [busy, st.data]);
  return { st, sets, reload: st.reload,
    start: async (s) => { await attempt(() => p.api.post('/docs/start', { set: s.id })); await refresh(); },
    stop: async (s) => { await attempt(() => p.api.post('/docs/stop', { set: s.id })); await refresh(); },
    log: (s) => { void open(({ close }) => html`<${Log} p=${p} set=${s} close=${close} />`); },
    build: (s) => { void runDialog({ title: `Generar la web${s.main ? '' : ` de ${s.name}`}`, icon: 'docs', okText: 'Web generada', run: (onLine) => p.api.stream('/docs/build', { set: s.id }, onLine), actions: (end) => end.ok && html`<${Btn} icon="folderOpen" onClick=${() => openFolder(end.path || s.site.dir)}>Abrir la carpeta<//>` }).then(() => st.reload()); },
  };
}

/** Los botones de una web según su estado. */
function WebButtons({ set, act, size = 'sm' }) {
  const s = stateOf(set);
  if (s === 'none') return null;
  if (s === 'running') return html`${LOCAL ? html`<${Btn} size=${size} icon="external" href=${set.web.url} target="_blank" title=${set.web.url}>Abrir la web<//>` : html`<${Tag} kind="ok" icon="check">web en marcha<//>`}<${Btn} size=${size} kind="ghost" icon="stop" title="Parar la web" aria-label=${`Parar la web de ${set.name}`} onClick=${() => act.stop(set)} />`;
  if (s === 'starting') return html`<${Spinner} label=${set.web.state === 'installing' ? `Instalando ${set.site.toolName}…` : 'Arrancando…'} /><${Btn} size=${size} kind="ghost" icon="stop" title="Cancelar" aria-label=${`Cancelar el arranque de ${set.name}`} onClick=${() => act.stop(set)} />`;
  return html`<${Btn} size=${size} icon="play" title=${set.site.installed ? `${set.site.toolName} en este ordenador, con recarga al guardar` : `Instala ${set.site.toolName} la primera vez y la arranca`} onClick=${() => act.start(set)}>Arrancar la web<//>${s === 'error' && html`<${Btn} size=${size} kind="ghost" icon="alert" onClick=${() => act.log(set)}>Qué ha fallado<//>`}`;
}
const menuOf = (set, act) => [
  set.pages.length > 0 && { label: 'Leer', icon: 'docs', run: () => navigate(linkTo(set)) },
  !set.id.includes('#') && { label: 'Nueva página', icon: 'plus', run: () => newDoc('', set) },
  { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(set.dir === '.' ? '' : set.dir) },
  ...(set.site ? ['-', { title: set.site.toolName }, { label: 'Generar la web', icon: 'download', run: () => act.build(set) }, set.web.state !== 'stopped' && { label: 'Ver el registro', icon: 'terminal', run: () => act.log(set) },
    set.site.built && { label: 'Abrir la web generada', icon: 'folder', run: () => openFolder(set.site.built) }] : []),
].filter(Boolean);

/* ---------- todos los proyectos de documentación ---------- */
const WHO = { main: 'Del proyecto', repo: 'Repositorios y apps', folder: 'Otras carpetas' };
const LIST = {
  noun: ['documentación', 'documentaciones'], views: true, placeholder: 'Buscar por nombre, carpeta o página', text: (s) => [s.name, s.dir, s.about, s.site?.toolName, ...Object.values(s.titles)],
  filters: [{ id: 'who', name: 'De quién', of: (s) => (s.main || s.id === '.' ? 'main' : s.repo ? 'repo' : 'folder'), order: Object.keys(WHO), label: (v) => WHO[v] },
    { id: 'tool', name: 'Herramienta', of: (s) => s.site?.toolName || 'Solo páginas' }, { id: 'web', name: 'Web', of: stateOf, order: Object.keys(STATE), label: (v) => STATE[v][2] }],
  sorts: [{ id: 'own', name: 'Las del proyecto primero' }, { id: 'name', name: 'Nombre', cmp: byName() }, { id: 'recent', name: 'Última cambiada', cmp: byDate((s) => s.modified) }, { id: 'pages', name: 'Más páginas', cmp: (a, b) => b.pages.length - a.pages.length }],
};
const facts = (s) => { const [kind, icon, label] = STATE[stateOf(s)]; return html`${s.site && html`<${Tag}>${s.site.toolName}<//>`}<${Tag} icon="file">${s.pages.length ? plural(s.pages.length, 'página') : 'Sin páginas'}<//>${s.site && ['running', 'error'].includes(stateOf(s)) && html`<${Tag} kind=${kind} icon=${icon}>${label}<//>`}`; };
function Projects({ sets, act }) {
  const l = useList('docs-projects', sets, LIST), go = (s) => (s.pages.length ? linkTo(s) : null);
  return html`${l.bar}${!l.list.length ? l.none : l.view === 'rows'
    ? html`<ul class="lrows">${l.list.map((s) => html`<${Row} key=${s.id} mark=${html`<${Mark} set=${s} />`} title=${s.name} text=${folderOf(s)} href=${go(s)} meta=${facts(s)} actions=${html`<${WebButtons} set=${s} act=${act} /><${Menu} size="sm" title=${`Opciones de ${s.name}`} items=${() => menuOf(s, act)} />`} />`)}</ul>`
    : html`<div class="git-cards">${l.list.map((s) => html`<article key=${s.id} class=${cx('card', 'app-card', 'oa-card', s.main && 'is-project')}>
      <header><${Mark} set=${s} /><div class="grow"><h2>${go(s) ? html`<a href=${go(s)}>${s.name}</a>` : s.name}</h2><small class="mono">${folderOf(s)}</small></div><${Menu} title=${`Opciones de ${s.name}`} items=${() => menuOf(s, act)} /></header>
      <p class="app-desc">${s.about || html`<span class="muted">${s.pages.length ? `Empieza por «${s.titles[s.pages[0]]}»` : s.site ? `La web de ${s.site.toolName}, sin páginas en Markdown.` : 'Todavía sin páginas.'}</span>`}</p>
      <div class="facts">${facts(s)}</div>
      <footer>${s.pages.length > 0 && html`<${Btn} size="sm" kind="primary" icon="docs" href=${linkTo(s)}>Leer<//>`}<${WebButtons} set=${s} act=${act} /><span class="grow" />${s.modified && html`<small class="muted" title="Última página cambiada">${ago(s.modified)}</small>`}</footer></article>`)}</div>`}`;
}

/** Las páginas de todas, juntas: para cuando se sabe lo que se busca pero no dónde está. */
const PAGES = {
  noun: ['página', 'páginas'], placeholder: 'Buscar por título, fichero o documentación', text: (x) => [x.title, x.file, x.set.name, x.set.dir],
  filters: [{ id: 'set', name: 'Documentación', of: (x) => x.set.id || 'docs', icon: () => 'docs' }],
  sorts: [{ id: 'title', name: 'Título', cmp: byName((x) => x.title) }, { id: 'recent', name: 'Última cambiada', cmp: byDate((x) => x.at) }, { id: 'set', name: 'Documentación', cmp: byName((x) => `${x.set.main ? '' : x.set.name} ${x.file}`) }],
};
const SHOW = 200;
function Pages({ sets }) {
  const items = sets.flatMap((set) => set.pages.map((file) => ({ set, file, title: set.titles[file] || file, at: set.dates?.[file] })));
  const names = Object.fromEntries(sets.map((s) => [s.id || 'docs', s.name])), [max, setMax] = useState(SHOW);
  const l = useList('docs-pages', items, { ...PAGES, filters: [{ ...PAGES.filters[0], label: (v) => names[v] || v }] });
  return html`${l.bar}${!l.list.length ? l.none : html`<ul class="lrows">${l.list.slice(0, max).map((x) => html`<${Row} key=${`${x.set.id}:${x.file}`} icon="file" title=${x.title} text=${`${x.set.dir === '.' ? '' : `${x.set.dir}/`}${x.file}`} href=${linkTo(x.set, x.file)} meta=${html`<${Tag} icon=${iconOf(x.set)}>${x.set.name}<//>${x.at && html`<small class="muted">${ago(x.at)}</small>`}`} />`)}</ul>
    ${l.list.length > max && html`<div class="center"><${Btn} onClick=${() => setMax(max + SHOW)}>Ver ${Math.min(SHOW, l.list.length - max)} más<//></div>`}`}`;
}

/* ---------- una documentación: sus páginas ---------- */
/** El texto sin su primer título si es el que ya se ve en la cabecera. */
const bodyOf = (text, title) => text.replace(/^((?:---\r?\n[\s\S]*?\r?\n---\r?\n)?\s*)# +(.+?)\s*(?:\r?\n|$)/, (all, head, h) => (h.trim() === title ? head : all));
function Page({ p, set, file, edit, reload }) {
  const st = useLoad(() => p.api.get(`/docs/file?path=${enc(file)}${setQuery(set)}`), [file, set.id]), title = set.titles[file] || file;
  const go = (to) => { const t = join(file, to.replace(/#.*$/, '')), hit = [t, `${t}.md`, `${t}.mdx`, `${t}/index.md`, `${t}/README.md`].find((x) => set.pages.includes(x)); if (hit) void navigate(linkTo(set, hit)); else toast(`No existe la página ${to}`, 'info'); };
  const image = (src) => (/^https?:/.test(src) ? null : p.api.url(`/docs/asset/${join(file, src).split('/').map(enc).join('/')}${setQuery(set, '?')}`));
  const where = `${set.dir === '.' ? '' : `${set.dir}/`}${file}`;
  const drop = async () => { if (await confirm({ title: `¿Eliminar «${title}»?`, text: 'Va a la papelera del proyecto (.necodemicon/cache/papelera).', yes: 'Eliminar', danger: true }) && await attempt(() => p.api.del(`/docs/file?path=${enc(file)}${setQuery(set)}`), 'Página eliminada')) { await reload(); void navigate(linkTo(set)); } };
  return html`<header class="detail-head"><a class="icon-btn only-narrow" href=${linkTo(set)} aria-label="Volver a la lista"><${Icon} name="left" /></a>
      <div class="grow"><h2>${title}</h2><div class="facts"><span class="muted small mono">${where}</span></div></div>
      <div class="actions">${!edit && html`<${Tickets} p=${p} refId=${`doc:${where}`} about=${title} />`}${!edit && html`<${Btn} icon="edit" href=${linkTo(set, file, 'edit=1')}>Editar<//>`}<${Menu} title="Más opciones" items=${[{ label: 'Nueva página aquí', icon: 'plus', run: () => newDoc(dirOf(file), set) }, { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(where) }, '-', { label: 'Eliminar', icon: 'trash', danger: true, run: drop }]} /></div></header>
    <${Loaded} from=${st} rows=${1} height=${260}>${(f) => (edit ? html`<${Editor} value=${f.content} preview=${{ image, onRef: go }} label=${file} onClose=${() => navigate(linkTo(set, file))} onSave=${async (content) => { await p.api.put(`/docs/file?path=${enc(file)}${setQuery(set)}`, { content }); await st.reload(); await reload(); toast('Página guardada'); }} />`
      : html`<div class="paper"><${Markdown} text=${bodyOf(f.content, title)} image=${image} onRef=${go} /></div>`)}<//>`;
}

function Reader({ p, set, wanted, edit, act }) {
  const [q, setQ] = useState('');
  const file = set.pages.includes(wanted) ? wanted : set.pages.find((x) => /^(index|intro|readme)\.mdx?$/i.test(x)) || set.pages[0];
  const list = set.pages.filter((x) => matches(q, x, set.titles[x])), groups = [...new Set(list.map(dirOf))].sort();
  if (!set.pages.length) return html`<${Empty} icon="docs" title="Sin páginas" actions=${!set.id.includes('#') && html`<${Btn} kind="primary" icon="plus" onClick=${() => newDoc('', set)}>Nueva página<//>`}>${set.site ? `${set.site.toolName} no tiene aquí páginas en Markdown: arranca su web para verla.` : ''}<//>`;
  return html`<div class=${cx('master', wanted && 'open')}>
    <nav class="master-list" aria-label="Páginas">${set.pages.length > 8 && html`<${Search} value=${q} onChange=${setQ} placeholder="Buscar una página" />`}
      ${!list.length && html`<p class="muted small pad">Ninguna página coincide.</p>`}
      ${groups.map((g) => html`${g && html`<div class="item-group" key=${g}>${g.split('/').map((x) => GROUPS[x] || x).join(' / ')}</div>`}${list.filter((x) => dirOf(x) === g).map((x) => html`<a key=${x} class="item" href=${linkTo(set, x)} aria-current=${x === file ? 'true' : undefined}><${Icon} name="file" size=${17} /><div class="grow"><b>${set.titles[x] || x}</b>${!set.main && set.titles[x] && html`<small class="muted">${x.split('/').pop()}</small>`}</div></a>`)}`)}</nav>
    <section class="detail">${wanted && file !== wanted && html`<${Note} kind="warn" title=${`La página ${wanted} no existe.`}>Puede que se haya movido o eliminado. Te enseñamos «${set.titles[file] || file}».<//>`}<${Page} key=${`${set.id}:${file}`} p=${p} set=${set} file=${file} edit=${edit} reload=${act.reload} /></section>
  </div>`;
}

const createDocs = () => change((api) => api.post('/docs/init'), 'Documentación creada');

export function docs({ route, p }) {
  const act = useDocs(p), { st, sets } = act, d = st.data, wanted = route.sub.join('/'), asked = route.query.get('set');
  const set = d && (asked != null || wanted) ? sets.find((s) => s.id === (asked || '')) : null;
  if (d && set) return html`<div class="page wide">
    <${PageHead} title=${set.main ? 'Documentación del proyecto' : set.name} icon=${iconOf(set)} back=${href('docs')} desc=${html`<span class="mono">${folderOf(set)}</span>`}>
      ${sets.length > 1 && html`<${Menu} label="Cambiar" icon="docs" title="Cambiar de documentación" items=${() => sets.filter((s) => s.pages.length).map((s) => ({ label: s.name, hint: s.dir, icon: iconOf(s), checked: s.id === set.id, run: () => navigate(linkTo(s)) }))} />`}
      <${WebButtons} set=${set} act=${act} size="" />
      ${set.pages.length > 0 && html`<${Btn} kind="primary" icon="plus" onClick=${() => newDoc(dirOf(wanted), set)}>Nueva página<//>`}
      <${Menu} title="Más opciones" items=${() => menuOf(set, act).filter((x) => !['Leer', 'Nueva página'].includes(x.label))} />
    <//>
    <${Reader} key=${set.id} p=${p} set=${set} wanted=${wanted} edit=${route.query.get('edit') === '1'} act=${act} />
  </div>`;
  const view = route.query.get('ver') === 'paginas' ? 'paginas' : '', shown = sets.filter((s) => !s.main || d.created || s.pages.length || s.site), pages = sets.reduce((n, s) => n + s.pages.length, 0);
  return html`<div class="page wide">
    <${PageHead} title="Documentación" icon="docs" desc="Toda la del proyecto: la suya, en docs/, y la de cada repositorio o app, con sus páginas y su web.">
      ${d && (d.created || sets[0].pages.length > 0) && html`<${Btn} kind="primary" icon="plus" onClick=${() => newDoc('', sets[0])}>Nueva página<//>`}
    <//>
    <${Loaded} from=${st} rows=${3} height=${150}>${() => html`
      ${d.legacy && html`<${Note} kind="warn" title="La documentación está junto a la configuración de Necodemicon." actions=${html`<${Btn} size="sm" kind="primary" onClick=${() => change((api) => api.post('/docs/move'), 'Documentación movida a docs/')}>Moverla a docs/<//>`}>En la raíz del proyecto la ve todo el equipo y se versiona con el código.<//>`}
      ${!d.created && html`<${sets[0].pages.length ? Note : Empty} title=${sets[0].pages.length ? 'La documentación del proyecto no tiene web' : 'El proyecto aún no tiene documentación propia'} actions=${!sets[0].site && html`<${Btn} size=${sets[0].pages.length ? 'sm' : ''} kind="primary" icon="plus" onClick=${createDocs}>${sets[0].pages.length ? 'Añadirle una web' : 'Crear la documentación'}<//>`}>${sets[0].pages.length ? html`Las páginas de <code>docs/</code> se leen aquí. Con Docusaurus, además, se ven y se publican como web.` : html`Crea <code>docs/</code> con una portada: se versiona con el código, la lee la IA y se puede ver como web con Docusaurus.`}<//>`}
      ${!LOCAL && shown.some((s) => s.site) && html`<${Note} title="Estás entrando desde otro dispositivo">Las páginas se leen igual desde aquí. Las webs se arrancan en el ordenador donde está Necodemicon y solo se abren en él.<//>`}
      ${shown.length > 0 && html`<${Tabs} value=${view} href=${(id) => href('docs', '', id && `ver=${id}`)} tabs=${[{ id: '', name: 'Documentaciones', icon: 'docs', count: shown.length }, { id: 'paginas', name: 'Todas las páginas', icon: 'file', count: pages }]} />
        ${view ? html`<${Pages} sets=${sets} />` : html`<${Projects} sets=${shown} act=${act} />`}`}`}<//>
  </div>`;
}
