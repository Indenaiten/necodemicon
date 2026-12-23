// Tecnologías: Node, Java, Python, Go… en este ordenador, con varias versiones a la vez. En un proyecto se ve además qué
// versión pide cada app y se fija. Las instala mise (src/runtimes.js); lo que ya había en el ordenador no se toca.
import { html, useEffect, useMemo, useState, cx } from '../lib.js';
import { Icon, ToolMark, hasMark } from '../icons.js';
import { Btn, Card, Dialog, Loaded, Menu, Note, PageHead, Search, Spinner, Tag, attempt, confirm, open, runDialog, useLoad } from '../ui.js';
import { get, stream } from '../api.js';
import { Row, byName, useList } from '../list.js';
import { Logo } from '../pieces.js';
import { act as program } from '../programs.js';

const BADGE = { rust: ['#e0653a', 'Rs'], dotnet: ['#8a63f2', '.N'], php: ['#8892d6', 'php'], ruby: ['#e0413a', 'Rb'], kotlin: ['#b06cf5', 'Kt'], scala: ['#e2445f', 'Sc'], dart: ['#2fb8f0', 'Da'], flutter: ['#46b7f7', 'Fl'], zig: ['#f7a41d', 'Zg'], bun: ['#f3d9b1', 'Bn'], deno: ['#8fd3c4', 'De'], yarn: ['#2f9fd0', 'Yn'], gradle: ['#38b2a3', 'Gr'], poetry: ['#6d8bff', 'Po'], opentofu: ['#f5d33b', 'Tf'], helm: ['#7f97f5', 'He'] };
const TechMark = ({ id, size = 36 }) => (hasMark(id) ? html`<${ToolMark} id=${id} size=${size} />` : BADGE[id] ? html`<span class="mark mark-txt" style=${`--c:${BADGE[id][0]};width:${size}px;height:${size}px;font-size:${Math.round(size * .36)}px`} aria-hidden="true">${BADGE[id][1]}</span>` : html`<${Logo} id=${id === 'kubectl' ? 'kubernetes' : id} name=${id} size=${size} />`);
const java8 = (id, v) => (id === 'java' ? v.replace(/^1\.(\d+).*/, '$1') : v);
/** No hay ninguna: ni instalada aquí ni en el sistema. */
const alone = (t) => !t.system && !t.default && !t.versions.length;
const STATE = { ok: ['ok', 'check', 'instalada'], system: ['ok', 'check', 'la del sistema sirve'], missing: ['warn', 'alert', 'falta aquí'], unknown: ['', 'info', ''] };

/** Elegir versión e instalarla: la rama (Node 22) o una exacta, y dónde se usa. */
function Picker({ t, folders, target, version = '', close }) {
  const [vendor, setVendor] = useState(() => (t.vendors.some((v) => version.startsWith(`${v.id}-`)) ? t.vendors.find((v) => version.startsWith(`${v.id}-`)).id : t.vendors[0]?.id || ''));
  const st = useLoad(() => get(`/api/hub/runtimes/${t.id}/versions?vendor=${vendor}`), [vendor]);
  const [pick, setPick] = useState(version), [all, setAll] = useState(false), [q, setQ] = useState(''), [use, setUse] = useState(target ?? (alone(t) ? '*' : ''));
  const lines = st.data?.lines || [], lts = lines.some((l) => l.lts);
  // Una que no sale en la lista (una beta, por ejemplo) se puede pedir por su nombre.
  const named = (s) => /^[\w][\w.+-]*\d[\w.+-]*$/.test(s) && `${vendor && !s.startsWith(`${vendor}-`) ? `${vendor}-` : ''}${s}`;
  const typed = all && named(q.trim()), other = typed && st.data && !st.data.all.some((x) => x.version === typed);
  const fit = st.data && (pick === typed || lines.some((l) => l.line === pick) || st.data.all.some((x) => x.version === pick));
  // Al llegar la lista se propone la más nueva con soporte largo; si no hay, la más nueva.
  useEffect(() => { if (st.data && !fit) setPick((lines.find((l) => l.lts) || lines[0])?.line || ''); }, [st.data]);
  const have = (v) => t.versions.some((x) => x.version === v || x.line === v), bare = (v) => (vendor && v.startsWith(`${vendor}-`) ? v.slice(vendor.length + 1) : v);
  const shown = all ? (st.data?.all || []).filter((x) => x.version.includes(q.trim())).slice(0, 60) : lines.slice(0, 12);
  const go = () => close({ version: pick, use });
  // Lo que se instala es siempre lo que se está viendo: al buscar se marca la que coincide, y al cambiar de vista, su rama o su última versión.
  const look = (text) => { const s = text.trim(), list = st.data?.all || []; setQ(text); if (s) setPick((list.find((x) => x.version === named(s)) || list.find((x) => x.version.includes(s)))?.version || named(s) || ''); };
  const turn = () => { const l = lines.find((x) => x.line === pick || pick.startsWith(`${x.line}.`)) || lines[0]; setQ(''); setAll(!all); if (l) setPick(all ? l.line : pick === l.line ? l.latest : pick); };
  const radio = (v, label, hint, tags) => html`<button key=${v} type="button" role="radio" aria-checked=${pick === v} class="choice rt-line" onClick=${() => setPick(v)}><span class="grow"><strong>${label}</strong>${hint && html`<small>${hint}</small>`}</span>${tags}</button>`;
  return html`<${Dialog} title=${`${t.name}: elegir versión`} icon="download" width=${620} onClose=${() => close()} foot=${html`<${Btn} onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" icon=${have(pick) ? 'check' : 'download'} disabled=${!pick || (have(pick) && !use)} onClick=${go}>${have(pick) ? (use ? 'Usar esta versión' : 'Ya la tienes') : `Instalar ${bare(pick)}`}<//>`}>
    ${t.note && html`<${Note} kind="warn">${t.note}<//>`}
    ${t.vendors.length > 0 && html`<div class="field"><label class="label" for="rt-vendor">Distribución</label><select id="rt-vendor" value=${vendor} onChange=${(e) => { setPick(''); setVendor(e.target.value); }}>${t.vendors.map((v) => html`<option key=${v.id} value=${v.id}>${v.name} — ${v.hint}</option>`)}</select><p class="hint">Todas son el mismo Java. Si tu empresa no pide una en concreto, deja la primera.</p></div>`}
    <div class="field"><div class="rt-head"><span class="label">Versión</span><button type="button" class="link-btn" onClick=${turn}>${all ? 'Ver solo las ramas' : 'Buscar una exacta'}</button></div>
      ${all && html`<${Search} value=${q} onChange=${look} placeholder="22.11" />`}
      ${st.error ? html`<${Note} kind="error" actions=${html`<${Btn} size="sm" icon="refresh" onClick=${st.reload}>Reintentar<//>`}>${st.error.message}<//>` : !st.data ? html`<${Spinner} label="Buscando versiones…" />`
        : html`<div class=${cx('choices rt-lines', all && 'exact')} role="radiogroup" aria-label="Versión">${shown.map((x) => (all ? radio(x.version, bare(x.version), x.date, have(x.version) && html`<${Tag} kind="ok">instalada<//>`)
          : radio(x.line, `${t.name} ${bare(x.line)}`, `${bare(x.latest)}${x.date ? ` · ${new Date(x.date).toLocaleDateString('es', { month: 'short', year: 'numeric' })}` : ''}`, html`${lts && x.lts && html`<${Tag} title="Con soporte largo: la recomendada para trabajar">LTS<//>`}${have(x.line) && html`<${Tag} kind="ok">instalada<//>`}`)))}
          ${other && radio(typed, `Pedir la ${q.trim()}`, shown.length ? 'Tal cual, aunque no salga en la lista' : 'No sale en la lista: se instala si existe')}</div>
          ${!shown.length && !other && html`<p class="muted">Ninguna versión coincide.</p>`}`}</div>
    <div class="field"><label class="label" for="rt-use">Usarla en</label><select id="rt-use" value=${use} onChange=${(e) => setUse(e.target.value)}>
      <option value="">Ningún sitio todavía: solo tenerla</option><option value="*">Este ordenador, donde no se pida otra</option>
      ${(folders || []).map((f) => html`<option key=${f.path} value=${`/${f.path}`}>${f.path ? `La app ${f.name}` : 'Todo el proyecto (se comparte con el equipo)'}</option>`)}</select>
      ${use.startsWith('/') && html`<p class="hint">${use === '/' ? 'Se apunta en el manifiesto y en mise.toml, en la raíz.' : `Se escribe en ${use.slice(1)}/mise.toml, dentro de su repositorio.`}</p>`}</div>
  <//>`;
}

/** Los pasos comunes: elegir, comprobar mise y ejecutar. */
function useActions({ p, data, reload }) {
  const engine = data?.engine, folders = p ? data?.folders : null;
  const setup = (o) => program(engine, 'install', reload, o);
  // La primera vez se instala mise y se sigue con lo que se había elegido.
  const ready = async (what) => {
    if (engine.installed) return true;
    if (!(await confirm({ title: `${what}: primero, mise`, text: 'mise es el programa que descarga y guarda las versiones de cada tecnología. Es gratis, de código abierto y ocupa muy poco. Se instala una sola vez y después se sigue con lo que has elegido.', yes: 'Instalar mise y seguir', icon: 'download' }))) return false;
    await setup({ autoClose: true });
    return (await reload()).engine.installed;
  };
  const run = async (title, icon, job, okText) => { await runDialog({ title, icon, okText, run: job }); await reload(); };
  const pick = async (t, o = {}) => {
    const r = await open(({ close }) => html`<${Picker} t=${t} folders=${folders} close=${close} ...${o} />`), title = r && `${t.name} ${r.version}`;
    if (!r || !(await ready(title))) return;
    if (r.use.startsWith('/')) await run(title, 'download', (line) => p.api.stream('/runtimes/use', { folder: r.use.slice(1), id: t.id, version: r.version, install: true }, line), 'Listo');
    else await run(title, 'download', (line) => stream('POST', `/api/hub/runtimes/${t.id}/install`, { version: r.version, default: r.use === '*' }, line), 'Listo');
  };
  /** La elegida en la tarjeta. Si es la primera que hay de esa tecnología, es también la de este ordenador. */
  const install1 = async (t, version) => { const title = `${t.name} ${version}`; if (await ready(title)) await run(title, 'download', (line) => stream('POST', `/api/hub/runtimes/${t.id}/install`, { version, default: alone(t) }, line), 'Instalada'); };
  const byDefault = (t, version) => run(version ? `${t.name} ${version} por defecto` : `${t.name}: el del sistema`, 'pin', (line) => stream('POST', `/api/hub/runtimes/${t.id}/default`, { version }, line), 'Hecho');
  const usedBy = (t, v) => (folders || []).filter((f) => f.wants.some((w) => w.id === t.id && w.have === v)).map((f) => f.name);
  const remove = async (t, v) => {
    const who = usedBy(t, v);
    if (await confirm({ title: `¿Quitar ${t.name} ${v}?`, text: `Se borra de este ordenador. ${who.length ? `Aquí la usa ${who.join(', ')}: dejará de funcionar hasta que la instales otra vez.` : 'Si algún proyecto la pide, se podrá volver a instalar.'}`, yes: 'Quitar', danger: true })) await run(`Quitar ${t.name} ${v}`, 'trash', (line) => stream('POST', `/api/hub/runtimes/${t.id}/uninstall`, { version: v }, line), 'Quitada');
  };
  const unset = (f, w) => run(`${f.name}: quitar ${w.name}`, 'undo', (line) => p.api.stream('/runtimes/use', { folder: f.path, id: w.id, version: null }, line), 'Ya no se fija');
  const install = async (list) => { if (await ready(list ? `${list.name} ${list.suggest}` : 'Las versiones que faltan')) await (list ? run(`Instalar ${list.name} ${list.suggest}`, 'download', (line) => stream('POST', `/api/hub/runtimes/${list.id}/install`, { version: list.suggest }, line), 'Instalada') : run('Instalar las versiones que faltan', 'download', (line) => p.api.stream('/runtimes/missing', {}, line), 'Todo instalado')); };
  return { setup, pick, install1, byDefault, remove, unset, install };
}

/** Lo que pide cada carpeta del proyecto. */
function Folders({ d, act }) {
  const tech = (id) => d.list.find((t) => t.id === id), asked = d.folders.some((f) => f.wants.length);
  const add = (f) => html`<${Menu} size="sm" icon="plus" label="Fijar" title=${`Fijar una versión en ${f.name}`} items=${() => d.list.filter((t) => !f.wants.some((w) => w.id === t.id && !w.range)).map((t) => ({ label: t.name, mark: html`<${TechMark} id=${t.id} size=${20} />`, run: () => act.pick(t, { target: `/${f.path}`, version: f.wants.find((w) => w.id === t.id)?.suggest || '' }) }))} />`;
  const chip = (f, w) => { const [kind, icon, label] = STATE[w.state]; return html`<${Menu} key=${w.id} icon=${null} class=${cx('rt-want', w.state)} title=${`${w.name} ${w.version}: ${label}`} label=${html`<${TechMark} id=${w.id} size=${20} /><b>${w.name}</b><span>${w.version}</span><${Icon} name=${icon} size=${14} />`} items=${() => [
    { title: `${label}${w.have && w.have !== w.version ? ` (${java8(w.id, w.have)})` : ''} · ${w.file}` },
    w.state === 'missing' && { label: `Instalar ${w.suggest}`, icon: 'download', run: () => act.install(w) },
    tech(w.id) && { label: w.range ? 'Fijar una versión' : 'Cambiar de versión', icon: 'edit', run: () => act.pick(tech(w.id), { target: `/${f.path}`, version: w.suggest }) },
    !w.range && (w.team || /mise\.toml$/.test(w.file)) && { label: 'Dejar de fijarla', icon: 'undo', run: () => act.unset(f, w) }]} />`; };
  return html`<${Card} icon="pin" title="Lo que pide este proyecto" desc="Cada app usa su versión en las terminales, los asistentes y el editor de Necodemicon. Si una no fija ninguna, vale la del proyecto."
    actions=${d.missing.length > 0 && html`<${Btn} kind="primary" size="sm" icon="download" onClick=${() => { void act.install(); }}>Instalar ${d.missing.length === 1 ? 'la que falta' : `las ${d.missing.length} que faltan`}<//>`}>
    ${!asked && html`<p class="muted">Todavía no se fija ninguna versión. Fíjalas para que todo el equipo, y la IA, trabaje con las mismas.</p>`}
    <ul class="lrows flat rt-folders">${d.folders.map((f) => html`<li key=${f.path} class="lrow rt-folder"><span class="lrow-ico"><${Icon} name=${f.path ? 'repo' : 'home'} size=${17} /></span><div class="lrow-main"><b>${f.name}</b><small class="mono">${f.path || 'manifiesto y raíz'}</small></div><div class="rt-wants">${f.wants.map((w) => chip(f, w))}</div><div class="lrow-act">${add(f)}</div></li>`)}</ul>
  <//>`;
}

const SystemTag = ({ t }) => t.system && html`<${Tag} icon="power" title=${`Ya estaba en este ordenador: ${t.system.path}. Se usa donde no se pida otra`}>${java8(t.id, t.system.version)} del sistema<//>`;
/** Elegir la versión sin salir de la tarjeta: las ramas más nuevas y, al final, cualquier otra. */
function Quick({ t, lines, act }) {
  const [picked, setPicked] = useState(''), own = lines.data?.[t.id], bare = (v) => v.replace(/^[a-z][a-z-]*-(?=\d)/, '');
  if (!lines.data && !lines.error) return html`<span class="rt-quick"><select disabled aria-label=${`Versión de ${t.name}`}><option>Buscando versiones…</option></select></span>`;
  if (!own?.length) return html`<span class="rt-quick"><${Btn} size="sm" icon="download" onClick=${() => { void act.pick(t); }}>Elegir versión…<//></span>`;
  // 'last': está la última de su rama; 'old': hay una anterior.
  const have = (l) => { const m = t.versions.filter((v) => v.line === l.line); return !m.length ? '' : m.some((v) => v.version === l.latest) ? 'last' : 'old'; };
  const value = picked || (t.versions.length ? '' : (own.find((l) => l.lts) || own[0]).line), x = own.find((l) => l.line === value), state = x && have(x);
  return html`<span class="rt-quick"><select value=${value} aria-label=${`Versión de ${t.name}`} onChange=${(e) => { if (e.target.value === '+') { e.target.value = value; void act.pick(t); } else setPicked(e.target.value); }}>
      ${t.versions.length > 0 && html`<option value="">Añadir una versión…</option>`}
      ${own.map((l) => html`<option key=${l.line} value=${l.line}>${`${bare(l.line)}${l.lts ? ' LTS' : ''}${t.vendors.length ? '' : ` · ${l.latest}`}${have(l) === 'last' ? ' ✓' : ''}`}</option>`)}
      <option value="+">${t.vendors.length ? 'Otra versión o distribución…' : 'Otra versión…'}</option></select>
    <${Btn} size="sm" kind=${x && state !== 'last' ? 'primary' : ''} icon=${state === 'last' ? 'check' : 'download'} disabled=${!x || state === 'last'} onClick=${() => act.install1(t, state === 'old' ? x.latest : x.line).then(() => setPicked(''))}>${state === 'last' ? 'La tienes' : state === 'old' ? 'Actualizar' : 'Instalar'}<//></span>`;
}
function useTech(t, act) {
  const menu = html`<${Menu} size="sm" title=${`Más opciones de ${t.name}`} items=${() => [
    { label: 'Elegir versión y dónde se usa', icon: 'pin', run: () => act.pick(t) },
    t.default && { label: t.system ? `Volver a la del sistema (${java8(t.id, t.system.version)})` : 'No usar ninguna por defecto', icon: 'undo', run: () => act.byDefault(t, null) },
    { label: 'Página oficial', icon: 'external', href: t.docs, target: '_blank' }]} />`;
  const version = (v) => html`<li key=${v.version} class="rt-version"><span class="mono">${v.version}</span>${v.default && html`<${Tag} kind="ok" title="La que se usa en este ordenador donde no se pida otra">por defecto<//>`}<span class="grow" /><${Menu} size="sm" title=${`Opciones de ${t.name} ${v.version}`} items=${() => [
    !v.default && { label: 'Usar por defecto en este ordenador', icon: 'pin', run: () => act.byDefault(t, v.version) },
    { label: 'Copiar su carpeta', icon: 'copy', hint: v.path, run: () => attempt(() => navigator.clipboard.writeText(v.path), 'Copiada') },
    { label: 'Quitar', icon: 'trash', danger: true, run: () => act.remove(t, v.version) }]} /></li>`;
  return { menu, version };
}
function TechCard({ t, act, lines }) {
  const { menu, version } = useTech(t, act);
  return html`<article class=${cx('card rt', (t.versions.length || t.system) && 'on')}>
    <header><${TechMark} id=${t.id} /><div class="grow"><h2>${t.name}</h2></div>${menu}</header>
    <p class="muted small">${t.about}</p>
    ${t.versions.length > 0 && html`<ul class="rt-versions">${t.versions.map(version)}</ul>`}
    ${t.system && html`<p><${SystemTag} t=${t} /></p>`}
    <footer><${Quick} t=${t} lines=${lines} act=${act} /></footer>
  </article>`;
}
function TechRow({ t, act, lines }) {
  const { menu } = useTech(t, act);
  return html`<${Row} mark=${html`<${TechMark} id=${t.id} size=${30} />`} title=${t.name} text=${t.about} meta=${html`${t.versions.slice(0, 3).map((v) => html`<${Tag} key=${v.version} kind="ok" title=${v.default ? 'Por defecto en este ordenador' : ''}>${v.version}${v.default ? ' ★' : ''}<//>`)}${t.versions.length > 3 && html`<${Tag}>+${t.versions.length - 3}<//>`}<${SystemTag} t=${t} />`} actions=${html`<${Quick} t=${t} lines=${lines} act=${act} />${menu}`} />`;
}

const HAVE = { mine: 'Instaladas', system: 'Del sistema', none: 'Sin instalar' };
export function runtimes({ p }) {
  const load = (refresh) => (p ? p.api.get(`/runtimes${refresh ? '?refresh=1' : ''}`) : get(`/api/hub/runtimes${refresh ? '?refresh=1' : ''}`));
  const st = useLoad(() => load(), [p?.id]), d = st.data;
  const reload = async () => { const fresh = await load(true); st.set(fresh); return fresh; };
  const lines = useLoad(() => get('/api/hub/runtimes/lines'), []);
  const act = useActions({ p, data: d, reload });
  const groups = useMemo(() => Object.fromEntries(d?.groups || []), [d]);
  const rank = (t) => (t.versions.length ? 0 : t.system ? 1 : 2);
  const l = useList('runtimes', d?.list || [], {
    text: (t) => [t.name, t.id, t.about, ...t.versions.map((v) => v.version)], placeholder: 'Node, Java, Python…', noun: ['tecnología', 'tecnologías'], views: true,
    filters: [{ id: 'have', name: 'Estado', seg: true, all: 'Todas', of: (t) => (rank(t) === 2 ? 'none' : [t.versions.length && 'mine', t.system && 'system'].filter(Boolean)), label: (v) => HAVE[v], order: ['mine', 'system', 'none'] }, { id: 'group', name: 'Tipo', of: (t) => t.group, label: (v) => groups[v], order: (d?.groups || []).map(([id]) => id) }],
    sorts: [{ id: 'have', name: 'Lo instalado primero', cmp: (a, b) => rank(a) - rank(b) }, { id: 'name', name: 'Nombre', cmp: byName() }],
  });
  return html`<div class="page wide">
    <${PageHead} title="Tecnologías" icon="stack" desc=${p ? 'Node, Java, Python, Go… Qué versión usa cada app de este proyecto y cuáles tienes en este ordenador.' : 'Node, Java, Python, Go… Elige la versión que quieras de cada una y ten varias a la vez: cada proyecto usa la suya.'}>
      <${Btn} icon="refresh" onClick=${() => attempt(reload, 'Comprobado')}>Comprobar de nuevo<//>
    <//>
    <${Loaded} from=${st} rows=${4} height=${110}>${() => html`
      ${!d.engine.installed && html`<${Note} title="Falta el instalador de versiones" actions=${html`<${Btn} size="sm" kind="primary" icon="download" onClick=${() => { void act.setup(); }}>Instalar mise<//>`}>Necodemicon usa <a href="https://mise.jdx.dev/" target="_blank" rel="noopener">mise</a>, gratis y de código abierto, para tener varias versiones a la vez. No toca lo que ya tienes instalado. Si eliges una versión sin tenerlo, se instala antes.<//>`}
      ${d.error && html`<${Note} kind="error" title="mise no responde bien">${d.error}<//>`}
      ${p && html`<${Folders} d=${d} act=${act} />`}
      ${l.bar}
      ${!l.list.length ? l.none : (l.view === 'rows' ? html`<ul class="lrows">${l.list.map((t) => html`<${TechRow} key=${t.id} t=${t} act=${act} lines=${lines} />`)}</ul>` : html`<div class="cards rt-cards">${l.list.map((t) => html`<${TechCard} key=${t.id} t=${t} act=${act} lines=${lines} />`)}</div>`)}
      <p class="muted small rt-foot"><${Icon} name="info" size=${14} /> <span>Las versiones que instalas aquí se usan en todo lo que abre Necodemicon. Para tenerlas también en tus otras terminales, sigue <a href="https://mise.jdx.dev/getting-started.html" target="_blank" rel="noopener">la guía de mise</a>.</span></p>`}<//>
  </div>`;
}
