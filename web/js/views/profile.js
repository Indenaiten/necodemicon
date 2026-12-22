// Perfil del proyecto: lo que lo presenta a las personas y a la IA (que lo lee con el MCP de Necodemicon).
// Imagen, nombre, lema, descripción, web, repositorio, licencia, tecnologías, enlaces, equipo y las apps del Workspace.
import { html, ago, dateTime, plural, useMemo, useRef, useState } from '../lib.js';
import { Icon, ProjectIcon } from '../icons.js';
import { Btn, Card, Empty, Loaded, Menu, PageHead, Tag, attempt, confirm, form, toast, useLoad } from '../ui.js';
import { apps, href, refresh } from '../state.js';
import { readImage } from '../looks.js';
import { Heatmap, Photo, hue, meHref } from '../people.js';
import { byName, useList } from '../list.js';
import { enc } from '../api.js';

const LICENSES = ['MIT', 'Apache-2.0', 'GPL-3.0-or-later', 'AGPL-3.0-or-later', 'LGPL-3.0-or-later', 'MPL-2.0', 'BSD-3-Clause', 'ISC', 'Unlicense', 'Privada'];
const SUGGESTED = ['TypeScript', 'JavaScript', 'Node.js', 'React', 'Vue', 'Svelte', 'Angular', 'Vite', 'Next.js', 'Astro', 'Python', 'FastAPI', 'Django', 'Java', 'Spring Boot', 'Go', 'Rust', 'PHP', 'Laravel', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Supabase', 'Docker', 'Kubernetes', 'Tailwind CSS'];
const host = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return u; } };

function Avatar({ p, d, onChange }) {
  const input = useRef(), [over, setOver] = useState(false), [busy, setBusy] = useState(false);
  const src = d.avatar ? p.api.url(`/profile/avatar?v=${d.avatar.updated}`) : null;
  const upload = async (file) => {
    setBusy(true);
    const ok = await attempt(async () => { const data = await readImage(file); if (data) await p.api.put('/profile/avatar', { data }); return !!data; }, 'Imagen guardada');
    setBusy(false);
    if (ok) await onChange();
  };
  const remove = async () => { if (await attempt(() => p.api.del('/profile/avatar'), 'Imagen quitada')) await onChange(); };
  return html`<div class=${`pf-avatar${over ? ' over' : ''}${busy ? ' busy' : ''}`}
      onDragOver=${(e) => { e.preventDefault(); setOver(true); }} onDragLeave=${() => setOver(false)}
      onDrop=${(e) => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files[0]); }}>
    <${ProjectIcon} name=${d.name} size=${104} src=${src} />
    <button type="button" class="pf-avatar-btn" title="Cambiar la imagen (o suéltala aquí)" aria-label="Cambiar la imagen del proyecto" onClick=${() => input.current.click()}><${Icon} name="image" size=${18} /></button>
    ${d.avatar && html`<button type="button" class="pf-avatar-del" title="Quitar la imagen" aria-label="Quitar la imagen" onClick=${remove}><${Icon} name="trash" size=${13} /></button>`}
    <input ref=${input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden onChange=${(e) => { void upload(e.target.files[0]); e.target.value = ''; }} />
  </div>`;
}

const editData = (d, save) => form({ title: 'Datos del proyecto', icon: 'edit', width: 560, fields: [
    { name: 'name', label: 'Nombre', value: d.name, required: true },
    { name: 'tagline', label: 'Lema', value: d.tagline, placeholder: 'La tienda online de Taller 3', hint: 'Una línea que lo resuma' },
    { name: 'description', label: 'Descripción', type: 'textarea', rows: 3, value: d.description, hint: 'Los asistentes la leen al empezar cada sesión' },
    { name: 'website', label: 'Web', value: d.website, type: 'url', placeholder: 'https://taller3.es', mono: true },
    { name: 'repository', label: 'Repositorio', value: d.repository, type: 'url', placeholder: 'https://github.com/org/proyecto', mono: true, hint: d.remote ? `El de git es ${d.remote}` : undefined },
    { name: 'license', label: 'Licencia', value: d.license, list: LICENSES, placeholder: 'MIT' },
  ], onSubmit: (v) => save(v, 'Perfil guardado') });
function Hero({ p, d, save, reload, team }) {
  const edit = () => editData(d, save);
  return html`<section class="pf-hero">
    <div class="pf-cover" style=${`--h:${hue(d.name)}`} />
    <${Avatar} p=${p} d=${d} onChange=${reload} />
    <div class="pf-id">
      <h1>${d.name}</h1>
      ${d.tagline ? html`<p class="pf-tagline">${d.tagline}</p>` : html`<button type="button" class="linkish pf-tagline" onClick=${edit}>Añade un lema</button>`}
      ${d.description ? html`<p class="pf-desc">${d.description}</p>` : html`<p class="pf-desc muted">Sin descripción: cuéntales a las personas y a la IA de qué va.</p>`}
      <div class="pf-facts">
        ${d.website && html`<a class="fact" href=${d.website} target="_blank" rel="noopener noreferrer"><${Icon} name="globe" size=${14} />${host(d.website)}</a>`}
        ${d.repository && html`<a class="fact" href=${d.repository} target="_blank" rel="noopener noreferrer"><${Icon} name="git" size=${14} />${host(d.repository)}${d.repository.replace(/^https?:\/\/[^/]+/, '')}</a>`}
        ${d.license && html`<span class="fact"><${Icon} name="scale" size=${14} />${d.license}</span>`}
      </div>
      ${team?.length > 0 && html`<div class="pf-faces">${team.slice(0, 8).map((t) => html`<span key=${t.id} title=${t.name}><${Photo} name=${t.name} github=${t.github} mine=${t.me} size=${30} /></span>`)}<small>${plural(team.length, 'persona')}</small></div>`}
    </div>
    <${Btn} icon="edit" class="pf-edit" onClick=${edit}>Editar<//>
  </section>`;
}

function Stack({ p, d, save }) {
  const [text, setText] = useState(''), seen = useLoad(() => p.api.get('/profile/stack'), [p.id]), found = (seen.data?.found || []).filter((s) => !d.stack.some((x) => x.toLowerCase() === s.toLowerCase()));
  const add = (t) => { const v = t.trim(); setText(''); if (v && !d.stack.some((s) => s.toLowerCase() === v.toLowerCase())) void save({ stack: [...d.stack, v] }); };
  const drop = (t) => save({ stack: d.stack.filter((s) => s !== t) });
  return html`<${Card} icon="code" title="Tecnologías" desc="Con qué está hecho. La IA lo tiene en cuenta al proponer código.">
    <div class="pf-stack">
      ${d.stack.map((s) => html`<span key=${s} class="pf-chip">${s}<button type="button" title=${`Quitar ${s}`} aria-label=${`Quitar ${s}`} onClick=${() => drop(s)}><${Icon} name="plus" size=${12} /></button></span>`)}
      <input class="pf-chip-input" value=${text} list="pf-tech" placeholder=${d.stack.length ? 'Añadir…' : 'Escribe una y pulsa Intro'} aria-label="Añadir una tecnología"
        onInput=${(e) => setText(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } else if (e.key === 'Backspace' && !text && d.stack.length) void drop(d.stack[d.stack.length - 1]); }} />
      <datalist id="pf-tech">${SUGGESTED.map((s) => html`<option key=${s} value=${s} />`)}</datalist>
    </div>
    ${found.length > 0 && html`<div class="pf-suggest"><small class="muted">Detectadas en tus apps:</small>${found.map((s) => html`<button key=${s} type="button" class="pf-chip ghost" onClick=${() => add(s)}><${Icon} name="plus" size=${11} />${s}</button>`)}${found.length > 1 && html`<${Btn} size="sm" kind="ghost" onClick=${() => save({ stack: [...d.stack, ...found] })}>Añadirlas todas<//>`}</div>`}
  <//>`;
}

const editLink = (d, put, l, i) => form({ title: l ? 'Editar el enlace' : 'Nuevo enlace', icon: 'link', fields: [
    { name: 'label', label: 'Nombre', value: l?.label, placeholder: 'Figma, Producción, Jira…' },
    { name: 'url', label: 'Dirección', type: 'url', value: l?.url, required: true, mono: true, placeholder: 'https://' },
  ], onSubmit: (v) => put({ links: l ? d.links.map((x, j) => (j === i ? v : x)) : [...d.links, v] }, l ? 'Enlace guardado' : 'Enlace añadido') });
function Links({ d, put, save }) {
  const edit = (l, i) => editLink(d, put, l, i);
  const drop = (i) => save({ links: d.links.filter((_, j) => j !== i) }, 'Enlace quitado');
  return html`<${Card} icon="link" title="Enlaces" desc="Producción, diseño, gestión… lo que conviene tener a mano." actions=${html`<${Btn} size="sm" icon="plus" onClick=${() => edit()}>Añadir<//>`}>
    ${d.links.length ? html`<ul class="rows pf-links">${d.links.map((l, i) => html`<li key=${l.url + i}>
        <span class="pf-favicon"><${Icon} name="external" size=${14} /></span>
        <a class="grow" href=${l.url} target="_blank" rel="noopener noreferrer"><b>${l.label}</b><small>${host(l.url)}</small></a>
        <${Btn} size="sm" kind="ghost" icon="edit" title="Editar" aria-label=${`Editar ${l.label}`} onClick=${() => edit(l, i)} />
        <${Btn} size="sm" kind="ghost" icon="trash" title="Quitar" aria-label=${`Quitar ${l.label}`} onClick=${() => drop(i)} />
      </li>`)}</ul>`
    : html`<${Empty} small icon="link" title="Sin enlaces">La web en producción, el diseño, el tablero del cliente…<//>`}
  <//>`;
}

const ROLES = ['Frontend', 'Backend', 'Full stack', 'Diseño', 'Producto', 'QA', 'DevOps', 'Datos', 'Dirección'];
/** El equipo: quien hace commits sale solo; aquí se le pone papel, se esconde a quien no es del equipo o se añade a alguien más. */
function Team({ p, st }) {
  const all = st.data || [], [hidden, setHidden] = useState(false), shown = useMemo(() => all.filter((t) => !!t.hidden === hidden), [all, hidden]), gone = all.filter((t) => t.hidden).length;
  const call = async (fn, ok) => { st.set(await fn()); if (ok) toast(ok); };
  const edit = (t) => form({ title: t ? `Editar a ${t.name}` : 'Añadir al equipo', icon: 'user', fields: [
    { name: 'name', label: 'Nombre', value: t?.name, required: true }, { name: 'role', label: 'Papel', value: t?.role, list: ROLES, placeholder: 'Frontend' },
    { name: 'github', label: 'Usuario de GitHub', value: t?.github, mono: true, placeholder: 'octocat', hint: 'Une sus commits con su cuenta' }, { name: 'email', label: 'Correo', type: 'email', value: t?.email, mono: true },
  ], onSubmit: (v) => call(() => (t ? p.api.put(`/team/${enc(t.id)}`, v) : p.api.post('/team', v)), t ? 'Guardado' : `${v.name} está en el equipo`) });
  const drop = async (t) => { if (await confirm({ title: `¿Quitar a ${t.name} del equipo?`, text: t.commits ? 'Sus commits se quedan. Puedes volver a añadirle desde «Fuera del equipo».' : undefined, yes: 'Quitar', danger: true })) await attempt(() => call(() => p.api.del(`/team/${enc(t.id)}`), 'Quitado del equipo')); };
  const merge = (t) => form({ title: `${t.name} es la misma persona que…`, icon: 'users', submit: 'Unir', intro: 'Pasa cuando alguien hace commits con dos nombres o dos correos. Se juntan sus commits.', fields: [{ name: 'into', label: 'Persona', type: 'select', options: all.filter((x) => x.id !== t.id && !x.hidden).map((x) => ({ value: x.id, label: x.name })) }], onSubmit: (v) => call(() => p.api.post(`/team/${enc(t.id)}/merge`, v), 'Unidos') });
  const l = useList(`equipo-${p.id}`, shown, { text: (t) => [t.name, t.role, t.github, t.email], placeholder: 'Buscar en el equipo…', noun: ['persona', 'personas'], filters: [{ id: 'role', name: 'Papel', of: (t) => t.role || '', label: (r) => r || 'Sin papel' }],
    sorts: [{ id: 'commits', name: 'Más commits', cmp: (a, b) => Number(b.me) - Number(a.me) || b.commits - a.commits }, { id: 'name', name: 'Nombre', cmp: byName() }, { id: 'role', name: 'Papel', cmp: byName((t) => t.role || 'zz') }] });
  return html`<${Card} icon="users" title=${hidden ? 'Fuera del equipo' : 'Equipo'} desc=${hidden ? 'Han hecho commits, pero no cuentan como parte del equipo.' : 'Quien hace commits aparece solo. Es el mismo en el planner, Notebook y Pocket, y la IA sabe a quién preguntar.'}
      actions=${html`${gone > 0 && html`<${Btn} size="sm" kind="ghost" onClick=${() => setHidden(!hidden)}>${hidden ? 'Ver el equipo' : `Fuera (${gone})`}<//>`}${!hidden && html`<${Btn} size="sm" icon="plus" onClick=${() => edit()}>Añadir<//>`}`}>
    <${Loaded} from=${st} rows=${2} height=${56}>${() => html`${shown.length > 5 && l.bar}${l.empty ? l.none : html`<ul class="pf-team">${(shown.length > 5 ? l.list : shown).map((t) => html`<li key=${t.id}>
        <${Photo} name=${t.name} github=${t.github} mine=${t.me} size=${42} />
        <div class="grow"><b>${t.name}${t.me && html` <${Tag} kind="accent">tú<//>`}</b><small>${t.role || (hidden ? '' : html`<button type="button" class="linkish" onClick=${() => edit(t)}>Poner su papel</button>`)}</small>
          <div class="pf-handles">${t.github && html`<a href=${`https://github.com/${t.github}`} target="_blank" rel="noopener noreferrer"><${Icon} name="github" size=${12} />${t.github}</a>`}${t.email && html`<a href=${`mailto:${t.email}`}><${Icon} name="chat" size=${12} />${t.email}</a>`}</div></div>
        <small class="pf-commits" title=${`${plural(t.commits, 'commit')} en el proyecto y sus apps`}><${Icon} name="commit" size=${13} />${t.commits}</small>
        ${hidden ? html`<${Btn} size="sm" icon="plus" onClick=${() => attempt(() => call(() => p.api.put(`/team/${enc(t.id)}`, { hidden: false }), `${t.name} vuelve al equipo`))}>Añadir<//>`
          : html`<${Menu} title=${`Opciones de ${t.name}`} size="sm" items=${[t.me && { label: 'Mi perfil', icon: 'user', href: meHref() }, { label: 'Editar', icon: 'edit', run: () => edit(t) }, all.length > 1 && { label: 'Es la misma persona que…', icon: 'users', run: () => merge(t) }, !t.me && '-', !t.me && { label: 'Quitar del equipo', icon: 'trash', danger: true, run: () => drop(t) }]} />`}
      </li>`)}</ul>`}`}<//>
  <//>`;
}

/** Qué le falta al perfil, y dónde ponerlo. */
function Missing({ d, team, save, addLink }) {
  const list = [[!d.avatar, 'Imagen', () => document.querySelector('.pf-avatar-btn')?.click()], [!d.tagline, 'Lema', () => editData(d, save)], [!d.description, 'Descripción', () => editData(d, save)], [!d.website, 'Web', () => editData(d, save)], [!d.repository, 'Repositorio', () => editData(d, save)], [!d.license, 'Licencia', () => editData(d, save)], [!d.stack.length, 'Tecnologías', () => document.querySelector('.pf-chip-input')?.focus()], [!d.links.length, 'Enlaces', addLink], [!team?.some((t) => t.role), 'Papeles del equipo', () => document.querySelector('.pf-team .linkish')?.click()]];
  const left = list.filter(([no]) => no), done = list.length - left.length;
  if (!left.length) return null;
  return html`<section class="pf-missing"><div class="pf-ring" style=${`--p:${Math.round((done / list.length) * 100)}`}><b>${Math.round((done / list.length) * 100)} %</b></div><div class="grow"><b>Completa el perfil</b><small>Es lo primero que ven las personas y la IA. Falta:</small></div><div class="actions">${left.map(([, name, run]) => html`<button key=${name} type="button" class="pf-chip ghost" onClick=${run}><${Icon} name="plus" size=${11} />${name}</button>`)}</div></section>`;
}

function Activity({ p }) {
  const st = useLoad(() => p.api.get('/profile/activity'), [p.id]);
  return html`<${Card} icon="activity" title="Actividad" desc="Commits del proyecto y de sus apps en las últimas 26 semanas." actions=${html`<${Btn} size="sm" href=${href('activity')} iconEnd="right">Actividad<//>`}>
    <${Loaded} from=${st} rows=${1} height=${170}>${(a) => html`<div class="stats-row"><div><b>${a.total}</b><small>${a.total === 1 ? 'commit' : 'commits'}</small></div><div><b>${Object.keys(a.people).length}</b><small>${Object.keys(a.people).length === 1 ? 'correo distinto' : 'correos distintos'}</small></div><div><b>${a.repos.length}</b><small>${a.repos.length === 1 ? 'repositorio' : 'repositorios'}</small></div>${a.recent[0] && html`<div><b class="t">${ago(a.recent[0].at)}</b><small>el último</small></div>`}</div>
      <${Heatmap} days=${a.days} />
      ${a.recent.length > 0 && html`<ul class="rows pf-recent">${a.recent.slice(0, 5).map((c) => html`<li key=${c.hash}><div class="grow"><b>${c.subject}</b><small>${c.name} · ${c.repo}</small></div><small class="muted" title=${dateTime(c.at)}>${ago(c.at)}</small></li>`)}</ul>`}`}<//>
  <//>`;
}

function Repos() {
  const { list } = apps.use();
  return html`<${Card} icon="repo" title="Repositorios" desc="Las apps del Workspace." actions=${html`<${Btn} size="sm" href=${href('workspace')} iconEnd="right">Workspace<//>`}>
    ${!list ? html`<p class="muted">Cargando…</p>` : list.length ? html`<ul class="rows pf-repos">${list.map((a) => html`<li key=${a.id}>
        <${Icon} name=${a.id === 'project' ? 'home' : 'folder'} />
        <a class="grow" href=${href('workspace', a.id)}><b>${a.id === 'project' ? 'Proyecto' : a.name}</b><small class="mono">${a.path || '.'}</small></a>
        ${a.version && html`<${Tag} icon="tag">${String(a.version).replace(/^v?/, 'v')}<//>`}
      </li>`)}</ul>`
    : html`<${Empty} small icon="repo" title="Sin apps">Crea o añade una desde el Workspace.<//>`}
  <//>`;
}

export function profile({ p }) {
  const st = useLoad(() => p.api.get('/profile'), [p.id]), team = useLoad(() => p.api.get('/team?all=1'), [p.id]), people = team.data?.filter((t) => !t.hidden);
  // put lanza el error (los formularios lo enseñan dentro); save lo avisa con un toast.
  const put = async (patch, ok) => {
    const r = await p.api.put('/profile', patch);
    st.set(r);
    if (patch.name !== undefined || patch.description !== undefined) await refresh({ info: true });
    if (ok) toast(ok);
    return r;
  };
  const save = (patch, ok) => attempt(() => put(patch, ok));
  const reload = async () => { await st.reload(); await refresh({ info: true }); };
  return html`<div class="page">
    <${PageHead} title="Perfil del proyecto" icon="user" back=${href('settings')} desc="Lo que presenta el proyecto a las personas y a la IA. Se guarda en el manifiesto y lo comparte todo el equipo." />
    <${Loaded} from=${st} rows=${3} height=${140}>${(d) => html`
      <${Hero} p=${p} d=${d} save=${put} reload=${reload} team=${people} />
      <${Missing} d=${d} team=${people} save=${put} addLink=${() => editLink(d, put)} />
      <div class="pf-grid">
        <div class="pf-col"><${Team} p=${p} st=${team} /><${Activity} p=${p} /></div>
        <div class="pf-col"><${Stack} p=${p} d=${d} save=${save} /><${Links} d=${d} put=${put} save=${save} /><${Repos} /></div>
      </div>`}<//>
  </div>`;
}
