// Perfil del proyecto: lo que lo presenta a las personas y a la IA (que lo lee con el MCP de Necodemicon).
// Imagen, nombre, lema, descripción, web, repositorio, licencia, tecnologías, enlaces, equipo y las apps del Workspace.
import { html, useRef, useState } from '../lib.js';
import { Icon, ProjectIcon } from '../icons.js';
import { Btn, Card, Empty, Loaded, PageHead, Tag, attempt, confirm, form, toast, useLoad } from '../ui.js';
import { apps, href, refresh } from '../state.js';

const LICENSES = ['MIT', 'Apache-2.0', 'GPL-3.0-or-later', 'AGPL-3.0-or-later', 'LGPL-3.0-or-later', 'MPL-2.0', 'BSD-3-Clause', 'ISC', 'Unlicense', 'Privada'];
const SUGGESTED = ['TypeScript', 'JavaScript', 'Node.js', 'React', 'Vue', 'Svelte', 'Angular', 'Vite', 'Next.js', 'Astro', 'Python', 'FastAPI', 'Django', 'Java', 'Spring Boot', 'Go', 'Rust', 'PHP', 'Laravel', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Supabase', 'Docker', 'Kubernetes', 'Tailwind CSS'];
const host = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return u; } };
const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const hue = (n) => [...String(n)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 11);

/** Lee una imagen elegida o soltada y la devuelve como data URL. */
const readImage = (file) => new Promise((resolve, reject) => {
  if (!file) { resolve(null); return; }
  if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) { reject(new Error('Elige una imagen PNG, JPG, WebP, GIF o SVG')); return; }
  if (file.size > 2 * 1024 * 1024) { reject(new Error('La imagen pesa más de 2 MB: usa una más pequeña')); return; }
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('No se ha podido leer la imagen'));
  r.readAsDataURL(file);
});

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

function Hero({ p, d, save, reload }) {
  const edit = () => form({ title: 'Datos del proyecto', icon: 'edit', width: 560, fields: [
    { name: 'name', label: 'Nombre', value: d.name, required: true },
    { name: 'tagline', label: 'Lema', value: d.tagline, placeholder: 'La tienda online de Taller 3', hint: 'Una línea que lo resuma' },
    { name: 'description', label: 'Descripción', type: 'textarea', rows: 3, value: d.description, hint: 'Los asistentes la leen al empezar cada sesión' },
    { name: 'website', label: 'Web', value: d.website, type: 'url', placeholder: 'https://taller3.es', mono: true },
    { name: 'repository', label: 'Repositorio', value: d.repository, type: 'url', placeholder: 'https://github.com/org/proyecto', mono: true, hint: d.remote ? `El de git es ${d.remote}` : undefined },
    { name: 'license', label: 'Licencia', value: d.license, list: LICENSES, placeholder: 'MIT' },
  ], onSubmit: (v) => save(v, 'Perfil guardado') });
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
        ${d.team.length > 0 && html`<span class="fact"><${Icon} name="users" size=${14} />${d.team.length === 1 ? '1 persona' : `${d.team.length} personas`}</span>`}
      </div>
    </div>
    <${Btn} icon="edit" class="pf-edit" onClick=${edit}>Editar<//>
  </section>`;
}

function Stack({ d, save }) {
  const [text, setText] = useState('');
  const add = (t) => { const v = t.trim(); setText(''); if (v && !d.stack.some((s) => s.toLowerCase() === v.toLowerCase())) void save({ stack: [...d.stack, v] }); };
  const drop = (t) => save({ stack: d.stack.filter((s) => s !== t) });
  const hint = SUGGESTED.filter((s) => !d.stack.includes(s)).slice(0, 8);
  return html`<${Card} icon="code" title="Tecnologías" desc="Con qué está hecho. La IA lo tiene en cuenta al proponer código.">
    <div class="pf-stack">
      ${d.stack.map((s) => html`<span key=${s} class="pf-chip">${s}<button type="button" title=${`Quitar ${s}`} aria-label=${`Quitar ${s}`} onClick=${() => drop(s)}><${Icon} name="plus" size=${12} /></button></span>`)}
      <input class="pf-chip-input" value=${text} list="pf-tech" placeholder=${d.stack.length ? 'Añadir…' : 'Escribe una y pulsa Intro'} aria-label="Añadir una tecnología"
        onInput=${(e) => setText(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } else if (e.key === 'Backspace' && !text && d.stack.length) void drop(d.stack[d.stack.length - 1]); }} />
      <datalist id="pf-tech">${SUGGESTED.map((s) => html`<option key=${s} value=${s} />`)}</datalist>
    </div>
    ${d.stack.length < 3 && hint.length > 0 && html`<div class="pf-suggest"><small class="muted">Sugerencias:</small>${hint.map((s) => html`<button key=${s} type="button" class="pf-chip ghost" onClick=${() => add(s)}><${Icon} name="plus" size=${11} />${s}</button>`)}</div>`}
  <//>`;
}

function Links({ d, put, save }) {
  const edit = (l, i) => form({ title: l ? 'Editar el enlace' : 'Nuevo enlace', icon: 'link', fields: [
    { name: 'label', label: 'Nombre', value: l?.label, placeholder: 'Figma, Producción, Jira…' },
    { name: 'url', label: 'Dirección', type: 'url', value: l?.url, required: true, mono: true, placeholder: 'https://' },
  ], onSubmit: (v) => put({ links: l ? d.links.map((x, j) => (j === i ? v : x)) : [...d.links, v] }, l ? 'Enlace guardado' : 'Enlace añadido') });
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

function Team({ d, put, save }) {
  const edit = (t, i) => form({ title: t ? `Editar a ${t.name}` : 'Añadir al equipo', icon: 'user', fields: [
    { name: 'name', label: 'Nombre', value: t?.name, required: true },
    { name: 'role', label: 'Papel', value: t?.role, list: ['Frontend', 'Backend', 'Full stack', 'Diseño', 'Producto', 'QA', 'DevOps', 'Datos'], placeholder: 'Frontend' },
    { name: 'github', label: 'Usuario de GitHub', value: t?.github, mono: true, placeholder: 'octocat' },
    { name: 'email', label: 'Correo', type: 'email', value: t?.email, mono: true },
  ], onSubmit: (v) => put({ team: t ? d.team.map((x, j) => (j === i ? v : x)) : [...d.team, v] }, t ? 'Guardado' : `${v.name} está en el equipo`) });
  const drop = async (t, i) => { if (await confirm({ title: `¿Quitar a ${t.name} del equipo?`, yes: 'Quitar', danger: true })) await save({ team: d.team.filter((_, j) => j !== i) }, 'Quitado del equipo'); };
  return html`<${Card} icon="users" title="Equipo" desc="Quién trabaja en el proyecto. Sirve para asignar tickets y para que la IA sepa a quién preguntar." actions=${html`<${Btn} size="sm" icon="plus" onClick=${() => edit()}>Añadir<//>`}>
    ${d.team.length ? html`<ul class="pf-team">${d.team.map((t, i) => html`<li key=${t.name + i}>
        <span class="pf-person" style=${`--h:${hue(t.name)}`} aria-hidden="true">${initials(t.name)}</span>
        <div class="grow"><b>${t.name}</b>${t.role && html`<small>${t.role}</small>`}
          <div class="pf-handles">${t.github && html`<a href=${`https://github.com/${t.github}`} target="_blank" rel="noopener noreferrer"><${Icon} name="git" size=${12} />${t.github}</a>`}${t.email && html`<a href=${`mailto:${t.email}`}><${Icon} name="chat" size=${12} />${t.email}</a>`}</div></div>
        <${Btn} size="sm" kind="ghost" icon="edit" title="Editar" aria-label=${`Editar a ${t.name}`} onClick=${() => edit(t, i)} />
        <${Btn} size="sm" kind="ghost" icon="trash" title="Quitar" aria-label=${`Quitar a ${t.name}`} onClick=${() => drop(t, i)} />
      </li>`)}</ul>`
    : html`<${Empty} small icon="users" title="Todavía no hay nadie" actions=${html`<${Btn} size="sm" icon="plus" onClick=${() => edit()}>Añadir a alguien<//>`}>Añade a las personas del proyecto con su papel y su usuario de GitHub.<//>`}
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
  const st = useLoad(() => p.api.get('/profile'), [p.id]);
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
    <${PageHead} title="Perfil del proyecto" icon="user" back=${href('settings')} desc="Lo que presenta el proyecto a las personas y a la IA, que lo consulta con el MCP de Necodemicon. Se guarda en .necodemicon/profile.yaml." />
    <${Loaded} from=${st} rows=${3} height=${140}>${(d) => html`
      <${Hero} p=${p} d=${d} save=${put} reload=${reload} />
      <div class="pf-grid">
        <div class="pf-col"><${Stack} d=${d} save=${save} /><${Team} d=${d} put=${put} save=${save} /></div>
        <div class="pf-col"><${Repos} /><${Links} d=${d} put=${put} save=${save} /></div>
      </div>`}<//>
  </div>`;
}
