// Lo de la persona que usa este ordenador, y de nadie más: su perfil, lo que la IA recuerda de ella y sus contraseñas.
import { html, ago, dateTime, plural, useEffect, useRef, useState } from '../lib.js';
import { get, post, put } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Dialog, Empty, Loaded, Menu, Note, PageHead, Switch, Tabs, Tag, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { hub, saveSettings } from '../state.js';
import { readImage } from '../looks.js';
import { Heatmap, Photo, hue, loadMe, me as mine, meHref } from '../people.js';
import { Markdown } from '../md.js';
import { Row, byDate, byName, useList } from '../list.js';
import { Vault } from '../vault.js';

const TABS = [['', 'Perfil', 'user'], ['memory', 'Memoria personal', 'memory'], ['passwords', 'Contraseñas', 'lock']];
const DESC = { '': 'Quién eres en este ordenador. Es tuyo: no va a ningún repositorio.', memory: 'Lo que la IA sabe de ti, en todos tus proyectos. Se queda en este ordenador y tu equipo no la ve.', passwords: 'Tus accesos privados, cifrados con una clave maestra que solo sabes tú. Ni el equipo ni la IA pueden verlos.' };

export function me({ route }) {
  const { data } = mine.use(), tab = TABS.some(([id]) => id === route.sub[0]) ? route.sub[0] : '';
  useEffect(() => { if (!data) void loadMe(); }, []);
  return html`<div class="page">
    <${PageHead} title=${{ '': 'Mi perfil', memory: 'Memoria personal', passwords: 'Mis contraseñas' }[tab]} icon=${TABS.find(([id]) => id === tab)[2]} desc=${DESC[tab]} />
    <${Tabs} value=${tab} href=${(id) => meHref(id)} tabs=${TABS.map(([id, name, icon]) => ({ id, name, icon }))} />
    ${!data ? null : tab === 'memory' ? html`<${Memory} d=${data} />` : tab === 'passwords' ? html`<${Vault} />` : html`<${Profile} d=${data} />`}
  </div>`;
}

/* ---------- perfil ---------- */
const saveMe = async (patch, ok) => { const d = await put('/api/hub/me', patch); mine.set({ data: d }); if (ok) toast(ok); return d; };
function Profile({ d }) {
  const act = useLoad(() => get('/api/hub/me/activity'), []), s = hub.use().data?.settings, input = useRef();
  const upload = (f) => attempt(async () => { const photo = await readImage(f); if (photo) await saveMe({ photo }, 'Foto guardada'); });
  const edit = () => form({ title: 'Mi perfil', icon: 'user', fields: [
    { name: 'name', label: 'Nombre', value: d.name, required: true }, { name: 'headline', label: 'A qué te dedicas', value: d.headline, placeholder: 'Desarrolladora full stack' },
    { name: 'github', label: 'Usuario de GitHub', value: d.github, mono: true, placeholder: 'octocat', hint: 'Con él se te reconoce en el equipo de cada proyecto' },
  ], onSubmit: (v) => saveMe(v, 'Perfil guardado') });
  const identity = () => form({ title: 'Con qué firmas los commits', icon: 'commit', intro: 'Es la identidad global de git en este ordenador. Un repositorio puede tener la suya.', fields: [
    { name: 'name', label: 'Nombre', value: d.git.name || d.name, required: true }, { name: 'email', label: 'Correo', type: 'email', value: d.git.email, required: true, mono: true, hint: 'GitHub enlaza tus commits con tu cuenta por este correo' },
  ], onSubmit: async (v) => { mine.set({ data: await put('/api/hub/me/git', v) }); toast('Identidad de git guardada'); } });
  return html`
    <section class="pf-hero"><div class="pf-cover" style=${`--h:${hue(d.name)}`} />
      <div class="pf-avatar" onDragOver=${(e) => e.preventDefault()} onDrop=${(e) => { e.preventDefault(); void upload(e.dataTransfer.files[0]); }}>
        <${Photo} name=${d.name} github=${d.github} mine size=${104} class="big" />
        <button type="button" class="pf-avatar-btn" title="Cambiar la foto (o suéltala aquí)" aria-label="Cambiar mi foto" onClick=${() => input.current.click()}><${Icon} name="camera" size=${18} /></button>
        ${d.photo && html`<button type="button" class="pf-avatar-del" title="Quitar la foto" aria-label="Quitar la foto" onClick=${() => attempt(() => saveMe({ photo: null }, 'Foto quitada'))}><${Icon} name="trash" size=${13} /></button>`}
        <input ref=${input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange=${(e) => { void upload(e.target.files[0]); e.target.value = ''; }} /></div>
      <div class="pf-id"><h1>${d.name}</h1>${d.headline ? html`<p class="pf-tagline">${d.headline}</p>` : html`<button type="button" class="linkish pf-tagline" onClick=${edit}>Cuenta a qué te dedicas</button>`}
        ${d.about && html`<p class="pf-desc">${d.about}</p>`}
        <div class="pf-facts">${d.github ? html`<a class="fact" href=${`https://github.com/${d.github}`} target="_blank" rel="noopener noreferrer"><${Icon} name="github" size=${14} />${d.github}</a>` : html`<button type="button" class="fact" onClick=${edit}><${Icon} name="github" size=${14} />Añadir tu usuario de GitHub</button>`}
          <button type="button" class="fact" onClick=${identity} title="Con qué firmas los commits"><${Icon} name="commit" size=${14} />${d.git.email ? `${d.git.name} · ${d.git.email}` : 'Falta tu identidad de git'}</button></div></div>
      <${Btn} icon="edit" class="pf-edit" onClick=${edit}>Editar<//></section>
    ${(!d.git.name || !d.git.email) && html`<${Note} kind="warn" title="Git no sabe quién eres." actions=${html`<${Btn} size="sm" kind="primary" onClick=${identity}>Ponerlo<//>`}>Sin nombre y correo no se pueden hacer commits.<//>`}
    <div class="pf-grid"><div class="pf-col">
      <${Card} icon="commit" title="Tu actividad" desc="Tus commits en los proyectos de este ordenador, en las últimas 26 semanas.">
        <${Loaded} from=${act} rows=${1} height=${150}>${(a) => html`<div class="stats-row"><div><b>${a.total}</b><small>${a.total === 1 ? 'commit' : 'commits'}</small></div><div><b>${Object.keys(a.days).length}</b><small>días con commits</small></div><div><b>${a.repos.length}</b><small>${a.repos.length === 1 ? 'repositorio' : 'repositorios'}</small></div></div><${Heatmap} days=${a.days} />`}<//>
      <//>
      <${Card} icon="history" title="Lo último"><${Loaded} from=${act} rows=${3} height=${36}>${(a) => (a.recent.length ? html`<ul class="rows">${a.recent.slice(0, 10).map((c) => html`<li key=${c.hash}><${Icon} name="commit" /><div class="grow"><b>${c.subject}</b><small>${c.repo} · <code>${c.hash}</code></small></div><small class="muted" title=${dateTime(c.at)}>${ago(c.at)}</small></li>`)}</ul>` : html`<${Empty} small icon="commit" title="Sin commits tuyos">Aparecen los que lleven tu correo de git.<//>`)}<//><//>
    </div><div class="pf-col">
      <${Card} icon="memory" title="Lo que la IA sabe de ti" actions=${html`<${Btn} size="sm" href=${meHref('memory')} iconEnd="right">Abrir<//>`}><p class="muted">Cuéntale cómo quieres que te hable, qué te gusta y cómo trabajas. Lo tendrá en cuenta en todos tus proyectos.</p><//>
      <${Card} icon="repo" title="Dónde trabajas"><${Loaded} from=${act} rows=${2} height=${30}>${(a) => (a.repos.length ? html`<ul class="hbars">${a.repos.slice(0, 8).map((r) => html`<li key=${r.name} title=${plural(r.commits, 'commit')}><span>${r.name}</span><i style=${`--w:${Math.max(2, (r.commits / a.repos[0].commits) * 100)}%`} /><b>${r.commits}</b></li>`)}</ul>` : html`<p class="muted">Todavía nada.</p>`)}<//><//>
      <${Card} icon="github" title="Fotos de GitHub"><div class="setting"><div class="grow"><b>Mostrar la foto de cada persona</b><small>Se pide a github.com la foto pública de los usuarios del equipo, y se guarda una semana en este ordenador.</small></div><${Switch} label="Mostrar las fotos de GitHub" checked=${s?.githubPhotos} onChange=${(v) => attempt(() => saveSettings({ githubPhotos: v }))} /></div><//>
    </div></div>`;
}

/* ---------- memoria personal ---------- */
const ABOUT = [
  { id: 'about', name: 'Quién eres', icon: 'user', ph: 'Tu experiencia, en qué trabajas, qué dominas y qué estás aprendiendo…' },
  { id: 'style', name: 'Cómo quieres que te hable', icon: 'chat', ph: 'Tono, idioma, cuánto detalle, si quieres que pregunte antes de hacer…', ideas: ['Respuestas cortas y al grano', 'Explícame el porqué de cada decisión', 'Pregúntame antes de cambios grandes', 'Sin tecnicismos cuando se pueda'] },
  { id: 'persona', name: 'Qué personalidad quieres que tenga', icon: 'bot', ph: 'Cercana, seria, con humor, crítica con tus ideas…', ideas: ['Cercana y con sentido del humor', 'Seria y precisa', 'Crítica: dime cuando me equivoco', 'Como una mentora paciente'] },
  { id: 'likes', name: 'Qué te gusta y qué no', icon: 'heart', ph: 'Herramientas, estilos de código, diseño, aficiones…' },
];
function About({ d }) {
  const [v, setV] = useState({}), dirty = Object.keys(v).filter((k) => v[k] !== d[k]);
  const save = () => attempt(async () => { await saveMe(v, 'Guardado: la IA lo leerá en su próxima sesión'); setV({}); });
  return html`<${Card} icon="user" title="Sobre ti" desc="Escríbelo como se lo contarías a alguien que empieza a trabajar contigo." actions=${dirty.length > 0 && html`<${Btn} size="sm" kind="ghost" onClick=${() => setV({})}>Descartar<//><${Btn} size="sm" kind="primary" icon="check" onClick=${save}>Guardar<//>`}>
    <div class="about-grid">${ABOUT.map((f) => { const val = v[f.id] ?? d[f.id]; return html`<div key=${f.id} class="field"><label class="label" for=${`me-${f.id}`}><${Icon} name=${f.icon} size=${14} /> ${f.name}</label>
      <textarea id=${`me-${f.id}`} rows="4" value=${val} placeholder=${f.ph} onInput=${(e) => setV({ ...v, [f.id]: e.target.value })} onKeyDown=${(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && dirty.length) void save(); }} />
      ${f.ideas && html`<div class="pf-suggest">${f.ideas.filter((x) => !val.includes(x)).map((x) => html`<button key=${x} type="button" class="pf-chip ghost" onClick=${() => setV({ ...v, [f.id]: `${val.trim()}${val.trim() ? '\n' : ''}${x}` })}><${Icon} name="plus" size=${11} />${x}</button>`)}</div>`}</div>`; })}</div>
  <//>`;
}
const KIND_ICON = { persona: 'user', gustos: 'heart', trato: 'chat', trabajo: 'tool', contexto: 'info', otro: 'star' };
const Preview = ({ text, close }) => html`<${Dialog} title="Lo que lee la IA" icon="eye" width=${680} side onClose=${close}>${text ? html`<div class="paper"><${Markdown} text=${text.replace(/^- \[\w+\] /gm, '- ')} /></div>` : html`<p class="muted">Nada: has desactivado que la IA lea tu memoria personal.</p>`}<//>`;

function Memory({ d }) {
  const st = useLoad(() => get('/api/hub/me/memory'), [d]), m = st.data, [text, setText] = useState(''), [kind, setKind] = useState('persona');
  const kinds = m?.kinds || {};
  const act = (fn, ok) => attempt(async () => { await fn(); await st.reload(); }, ok);
  const add = async (e) => { e.preventDefault(); if (text.trim() && await act(() => post('/api/hub/me/memory', { text, kind }), 'Apuntado')) setText(''); };
  const edit = (x) => form({ title: 'Editar el apunte', icon: 'edit', fields: [{ name: 'text', label: 'Qué recordar', type: 'textarea', rows: 3, value: x.text, required: true }, { name: 'kind', label: 'De qué trata', type: 'select', value: x.kind, options: Object.entries(kinds).map(([value, label]) => ({ value, label })) }], onSubmit: async (v) => { await put(`/api/hub/me/memory/${x.id}`, v); await st.reload(); toast('Guardado'); } });
  const drop = async (ids, title) => { if (await confirm({ title, text: 'La IA dejará de tenerlo en cuenta.', yes: 'Olvidar', danger: true })) await act(() => post('/api/hub/me/memory/forget', { ids }), 'Olvidado'); };
  const l = useList('memoria-personal', m?.items, {
    text: (x) => [x.text, kinds[x.kind], x.project], placeholder: 'Buscar en lo que sabe de ti…', noun: ['apunte', 'apuntes'],
    filters: [{ id: 'kind', name: 'Tipo', of: (x) => x.kind, label: (k) => kinds[k], icon: (k) => KIND_ICON[k] }, { id: 'by', name: 'Quién lo apuntó', of: (x) => (x.by === 'user' ? 'yo' : 'ia'), label: (x) => (x === 'yo' ? 'Tú' : 'La IA'), seg: true }, { id: 'project', name: 'Proyecto', of: (x) => x.project }],
    sorts: [{ id: 'recent', name: 'Más recientes', cmp: (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byDate((x) => x.at)(a, b) }, { id: 'text', name: 'Alfabético', cmp: byName((x) => x.text) }, { id: 'kind', name: 'Por tipo', cmp: byName((x) => kinds[x.kind]) }],
  });
  return html`<div class="stack">
    <${About} d=${d} />
    <${Loaded} from=${st} rows=${3} height=${70}>${() => html`
      <${Card} icon="shield" title="Qué puede hacer la IA con esto" actions=${html`<${Btn} size="sm" icon="eye" onClick=${() => { void open(Preview, { text: m.preview }); }}>Ver lo que lee<//>`}>
        <div class="setting"><div class="grow"><b>Leerla</b><small>Los asistentes de tus proyectos la leen al empezar cada sesión. Las conexiones remotas del MCP, nunca.</small></div><${Switch} label="La IA puede leerla" checked=${m.share} onChange=${(share) => act(() => put('/api/hub/me/memory', { share }))} /></div>
        <div class="setting"><div class="grow"><b>Apuntar cosas nuevas</b><small>Cuando descubra algo duradero sobre ti, lo guarda aquí. Puedes corregirlo o borrarlo.</small></div><${Switch} label="La IA puede apuntar cosas" disabled=${!m.share} checked=${m.learn && m.share} onChange=${(learn) => act(() => put('/api/hub/me/memory', { learn }))} /></div>
      <//>
      <${Card} icon="memory" title="Apuntes" desc="Frases sueltas: las tuyas y las que ha ido apuntando la IA." actions=${m.items.length > 0 && html`<${Menu} title="Más opciones" items=${[{ label: 'Olvidar los que se ven', icon: 'trash', danger: true, disabled: !l.list.length, run: () => drop(l.list.map((x) => x.id), `¿Olvidar ${plural(l.list.length, 'apunte')}?`) }]} />`}>
        <form class="note-add" onSubmit=${add}><select value=${kind} aria-label="De qué trata" onChange=${(e) => setKind(e.target.value)}>${Object.entries(kinds).map(([id, name]) => html`<option key=${id} value=${id}>${name}</option>`)}</select><input value=${text} placeholder="Prefiero pnpm a npm, trabajo por las tardes, me gusta el código sin comentarios obvios…" aria-label="Qué tiene que recordar de ti" maxlength="1000" onInput=${(e) => setText(e.target.value)} /><${Btn} type="submit" kind="primary" icon="plus" disabled=${!text.trim()}>Apuntar<//></form>
        ${m.items.length > 0 && l.bar}
        ${!m.items.length ? html`<${Empty} small icon="memory" title="Aún no hay apuntes">Escribe uno o deja que la IA los vaya guardando.<//>` : l.empty ? l.none : html`<ul class="lrows">${l.list.map((x) => html`<${Row} key=${x.id} icon=${KIND_ICON[x.kind]} title=${x.text} on=${x.pinned}
          text=${html`${kinds[x.kind]} · ${x.by === 'user' ? 'lo apuntaste tú' : `lo apuntó ${x.by === 'IA' ? 'la IA' : x.by}`}${x.project ? ` en ${x.project}` : ''} · ${ago(x.at)}`} meta=${x.pinned && html`<${Tag} icon="pin">fijado<//>`}
          actions=${html`<${Btn} size="sm" kind="ghost" icon="pin" title=${x.pinned ? 'Dejar de fijar' : 'Fijar arriba'} aria-label="Fijar" onClick=${() => act(() => put(`/api/hub/me/memory/${x.id}`, { pinned: !x.pinned }))} /><${Btn} size="sm" kind="ghost" icon="edit" title="Editar" aria-label="Editar" onClick=${() => edit(x)} /><${Btn} size="sm" kind="ghost" icon="trash" title="Olvidar" aria-label="Olvidar" onClick=${() => drop([x.id], '¿Olvidar este apunte?')} />`} />`)}</ul>`}
      <//>`}<//>
  </div>`;
}
