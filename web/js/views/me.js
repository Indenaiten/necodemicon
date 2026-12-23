// Lo de la persona que usa este ordenador, y de nadie más: su perfil y sus contraseñas.
import { html, ago, dateTime, plural, useEffect, useRef, useState, readImage } from '../lib.js';
import { get, put } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Empty, Loaded, Note, PageHead, Switch, Tabs, attempt, form, toast, useLoad } from '../ui.js';
import { hub, saveSettings } from '../state.js';
import { Heatmap, Photo, hue, loadMe, me as mine, meHref, myMemoryHref, saveMe } from '../people.js';
import { ABOUT } from '../my-memory.js';
import { navigate } from '../router.js';
import { Vault } from '../vault.js';

const TABS = [['', 'Perfil', 'user'], ['passwords', 'Contraseñas', 'lock']];
const DESC = { '': 'Quién eres en este ordenador. Es tuyo: no va a ningún repositorio.', passwords: 'Tus accesos privados, cifrados con una clave maestra que solo sabes tú. Ni el equipo ni la IA pueden verlos.' };

export function me({ route }) {
  const { data } = mine.use(), tab = TABS.some(([id]) => id === route.sub[0]) ? route.sub[0] : '';
  useEffect(() => { if (!data) void loadMe(); }, []);
  // Estaba aquí; ahora va con la del proyecto, en Memoria.
  useEffect(() => { if (route.sub[0] === 'memory') void navigate(myMemoryHref(), { replace: true }); }, [route.sub[0]]);
  return html`<div class="page">
    <${PageHead} title=${tab ? 'Mis contraseñas' : 'Mi perfil'} icon=${TABS.find(([id]) => id === tab)[2]} desc=${DESC[tab]} />
    <${Tabs} value=${tab} href=${(id) => meHref(id)} tabs=${TABS.map(([id, name, icon]) => ({ id, name, icon }))} />
    ${!data ? null : tab === 'passwords' ? html`<${Vault} />` : html`<${Profile} d=${data} />`}
  </div>`;
}

/* ---------- perfil ---------- */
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
    <div class="main-rail"><div class="stack">
      <${Card} icon="commit" title="Tu actividad" desc="Tus commits en los proyectos de este ordenador, en el último año.">
        <${Loaded} from=${act} rows=${1} height=${150}>${(a) => html`<div class="stats-row"><div><b>${a.total}</b><small>${a.total === 1 ? 'commit' : 'commits'}</small></div><div><b>${Object.keys(a.days).length}</b><small>días con commits</small></div><div><b>${a.repos.length}</b><small>${a.repos.length === 1 ? 'repositorio' : 'repositorios'}</small></div></div><${Heatmap} days=${a.days} />`}<//>
      <//>
      <${Card} icon="history" title="Lo último"><${Loaded} from=${act} rows=${3} height=${36}>${(a) => (a.recent.length ? html`<ul class="rows pair">${a.recent.slice(0, 12).map((c) => html`<li key=${c.hash}><${Icon} name="commit" /><div class="grow"><b>${c.subject}</b><small>${c.repo} · <code>${c.hash}</code></small></div><small class="muted" title=${dateTime(c.at)}>${ago(c.at)}</small></li>`)}</ul>` : html`<${Empty} small icon="commit" title="Sin commits tuyos">Aparecen los que lleven tu correo de git.<//>`)}<//><//>
    </div><div class="stack">
      <${Card} icon="memory" title="Lo que la IA sabe de ti" desc="Lo tiene en cuenta en todos tus proyectos." actions=${html`<${Btn} size="sm" href=${myMemoryHref()} iconEnd="right">Abrir<//>`}><ul class="rows know">${ABOUT.map((f) => html`<li key=${f.id}><${Icon} name=${f.icon} /><div class="grow"><b>${f.name}</b><small>${d[f.id] || 'Sin contar todavía'}</small></div>${d[f.id] && html`<${Icon} name="check" class="ok" />`}</li>`)}</ul><//>
      <${Card} icon="repo" title="Dónde trabajas"><${Loaded} from=${act} rows=${2} height=${30}>${(a) => (a.repos.length ? html`<ul class="hbars">${a.repos.slice(0, 8).map((r) => html`<li key=${r.name} title=${plural(r.commits, 'commit')}><span>${r.name}</span><i style=${`--w:${Math.max(2, (r.commits / a.repos[0].commits) * 100)}%`} /><b>${r.commits}</b></li>`)}</ul>` : html`<p class="muted">Todavía nada.</p>`)}<//><//>
      <${Card} icon="github" title="Fotos de GitHub"><div class="setting"><div class="grow"><b>Mostrar la foto de cada persona</b><small>Se pide a github.com la foto pública de los usuarios del equipo, y se guarda una semana en este ordenador.</small></div><${Switch} label="Mostrar las fotos de GitHub" checked=${s?.githubPhotos} onChange=${(v) => attempt(() => saveSettings({ githubPhotos: v }))} /></div><//>
    </div></div>`;
}
