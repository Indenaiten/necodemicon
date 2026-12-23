// Inicio del proyecto: qué hay en marcha, qué falta por preparar y si todo está sano.
import { html, useEffect, useState, ago, cx, plural, store$ } from '../lib.js';
import { AssistantMark, Icon, KINDS, Mage, ProjectIcon } from '../icons.js';
import { Btn, Card, Empty, Loaded, Spinner, attempt, form, useLoad } from '../ui.js';
import { change, href, hub, launch, manageAssistant, openFolder, project, runFix } from '../state.js';
import { showTerminal, termSize } from '../terminal.js';
import { newDecision, newTicket, workOn } from '../dialogs.js';
import { Photo } from '../people.js';
import { Markdown } from '../md.js';

export const editProject = () => {
  const { data } = project.get();
  return form({ title: 'Datos del proyecto', icon: 'edit', fields: [{ name: 'name', label: 'Nombre', value: data.name, required: true }, { name: 'description', label: 'Descripción', type: 'textarea', rows: 3, value: data.description, hint: 'Los asistentes la leen al empezar cada sesión' }], onSubmit: async (v) => { await project.get().api.put('/project', v); await change(() => null, 'Guardado'); } });
};

function Steps({ d, p }) {
  const key = `neco-steps:${p.id}`, [hidden, setHidden] = useState(store$.get(key) === '1');
  const main = p.data.assistants.find((a) => a.default) || p.data.assistants.find((a) => a.active);
  const steps = [
    { done: d.assistants.some((a) => a.active && a.installed), name: main ? `Instalar ${main.name}` : 'Elegir un asistente', hint: 'Quien escribe el código', run: () => (main ? manageAssistant(main, 'install') : null), to: main ? null : href('assistants'), label: main ? 'Instalar' : 'Elegir' },
    { done: !!d.description, name: 'Contar de qué va el proyecto', hint: 'Una frase basta: la IA la lee al empezar', run: editProject, label: 'Escribirla' },
    { done: d.planner.total > 0, name: 'Crear el primer ticket', hint: 'Lo que quieres que se haga', run: () => newTicket(), label: 'Crear' },
    { done: d.resources.agents + d.resources.skills + d.resources.rules > 0, name: 'Darle algo de criterio', hint: 'Reglas, agentes o una plantilla del marketplace', to: href('market', '', 'kind=templates'), label: 'Ver plantillas' },
    { done: d.sessions.length > 0, name: 'Trabajar en un ticket con la IA', hint: 'En su propia branch, y queda registrado', run: () => (d.tickets[0] ? workOn(d.tickets[0]) : newTicket()), label: 'Empezar' },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (!left || hidden) return null;
  return html`<section class="card steps">
    <header><${Mage} size=${74} /><div class="grow"><h2>Primeros pasos</h2><p>${left === steps.length ? 'El ritual empieza aquí.' : `Te ${left === 1 ? 'falta uno' : `faltan ${left}`} para tenerlo todo a punto.`}</p><div class="bar"><i style=${`width:${((steps.length - left) / steps.length) * 100}%`} /></div></div><${Btn} icon="x" size="sm" title="Ocultar los primeros pasos" aria-label="Ocultar los primeros pasos" onClick=${() => { store$.set(key, '1'); setHidden(true); }} /></header>
    <ul>${steps.map((s) => html`<li key=${s.name} class=${s.done ? 'done' : ''}><span class="step-check">${s.done && html`<${Icon} name="check" size=${13} />`}</span><div class="grow"><b>${s.name}</b>${!s.done && html`<small>${s.hint}</small>`}</div>${!s.done && html`<${Btn} size="sm" href=${s.to || undefined} onClick=${s.to ? undefined : s.run}>${s.label}<//>`}</li>`)}</ul>
  </section>`;
}

/** Lo que la última sesión dejó apuntado en la memoria. */
const LeftOff = ({ now }) => (now ? html`<${Card} icon="play" title="Dónde lo dejamos" actions=${html`<small class="muted">${ago(now.updated)}</small><${Btn} size="sm" kind="ghost" href=${href('memory')}>Memoria<//>`}>
  <div class="now-cols">${now.sections.map((s) => html`<div key=${s.title}><h3>${s.title}</h3><${Markdown} text=${s.text} /></div>`)}</div><//>` : null);

function Work({ d }) {
  const pl = d.planner;
  if (!pl.available) return html`<${Card} icon="board" title="Trabajo"><p class="muted">El planner no está compilado. En la carpeta de Necodemicon ejecuta <code>npm run setup</code>.</p><//>`;
  const total = pl.total || 1;
  return html`<${Card} icon="board" title="Trabajo" actions=${html`<${Btn} size="sm" icon="plus" onClick=${() => newTicket()}>Ticket<//>${pl.initialized && html`<${Btn} size="sm" href=${href('planner')}>Abrir el planner<//>`}`}>
    ${pl.total > 0 && html`<div class="flow"><div class="flow-bar">${pl.statuses.filter((s) => s.count).map((s) => html`<i key=${s.id} style=${`flex:${s.count / total};background:${s.color}`} title=${`${s.name}: ${s.count}`} />`)}</div><div class="flow-legend">${pl.statuses.map((s) => html`<span key=${s.id} class=${s.count ? '' : 'faded'}><i class="dot" style=${`--c:${s.color}`} />${s.name} <b>${s.count}</b></span>`)}</div></div>`}
    ${d.tickets.length ? html`<ul class="tickets">${d.tickets.map((t) => html`<li key=${t.id}><i class="dot" style=${`--c:${t.color}`} title=${t.status} /><a class="grow" href=${href('planner', `issue/${t.id}`)}><code>${t.id}</code> ${t.title}</a>${t.who && html`<span class="t-who" title=${t.mine ? 'Es tuyo' : `Lo lleva ${t.who}`}><${Photo} name=${t.who} size=${20} /></span>`}<small>${t.status}</small><${Btn} size="sm" kind="ghost" icon="bot" onClick=${() => workOn(t)}>Trabajar<//></li>`)}</ul>`
      : html`<${Empty} small icon="ticket" title=${pl.total ? 'Nada pendiente' : 'Aún no hay tickets'} actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => newTicket()}>Crear un ticket<//>`}>${pl.total ? 'Todos los tickets están hechos.' : 'Apunta lo que quieres hacer y deja que la IA lo lea, lo trabaje y lo actualice.'}<//>`}
  <//>`;
}

function Sessions({ d, p }) {
  if (!d.sessions.length) return null;
  const resume = (s) => attempt(async () => showTerminal(await p.api.post(`/sessions/${s.id}/resume`, termSize())));
  return html`<${Card} icon="history" title="Últimas sesiones con IA" actions=${html`<${Btn} size="sm" href=${href('activity')}>Ver todas<//>`}>
    <ul class="rows">${d.sessions.map((s) => html`<li key=${s.id}><${AssistantMark} id=${s.assistant} size=${28} /><div class="grow"><b>${s.issue} · ${s.title}</b><small>${ago(s.started)}${s.minutes ? ` · ${s.minutes} min` : ''}${s.commits?.length ? ` · ${plural(s.commits.length, 'commit')}` : ''}${s.ended ? '' : ' · en marcha'}</small></div>${s.resume && html`<${Btn} size="sm" icon="play" onClick=${() => resume(s)}>Seguir<//>`}</li>`)}</ul>
  <//>`;
}

/** Problemas del diagnóstico, cada uno con el botón que lo arregla. */
export function Problems({ list }) {
  return html`<ul class="problems">${list.map((c, i) => html`<li key=${i}><${Icon} name=${{ info: 'info', ok: 'check' }[c.level] || 'alert'} size=${16} class=${{ error: 'err', warn: 'warn', info: 'muted', ok: 'ok' }[c.level]} /><div class="grow"><span>${c.message}</span>${!c.action && c.fix && c.level !== 'ok' && html`<small>${c.fix}</small>`}</div>${c.action && html`<${Btn} size="sm" onClick=${() => runFix(c.action)}>${c.action.label}<//>`}</li>`)}</ul>`;
}
function Health({ p }) {
  const st = useLoad(() => p.api.w.get('/doctor'), [p.id]);
  useEffect(() => { if (st.data) void st.reload(); }, [p.version, p.runtime]);
  const bad = (st.data || []).filter((c) => c.level === 'error' || c.level === 'warn');
  return html`<${Card} icon="heart" title="Salud" actions=${html`<${Btn} size="sm" kind="ghost" href=${href('health')}>Detalle<//>`}>
    ${!st.data ? html`<${Spinner} label="Comprobando…" />` : bad.length ? html`<${Problems} list=${bad.slice(0, 5)} />${bad.length > 5 && html`<a href=${href('health')}>Y ${bad.length - 5} más</a>`}` : html`<p class="all-good"><${Icon} name="check" size=${18} />Todo en orden</p>`}
  <//>`;
}

export function home({ p }) {
  const st = useLoad(() => p.api.w.get('/home'), [p.id]);
  const { updates } = hub.use();
  useEffect(() => { if (st.data) void st.reload(); }, [p.version]);
  // Al volver a la ventana puede haber tickets o commits nuevos.
  useEffect(() => { const f = () => { if (!document.hidden) void st.reload(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [p.id]);
  return html`<div class="page wide"><${Loaded} from=${st} rows=${3} height=${150}>${(d) => {
    const g = d.git, active = d.assistants.filter((a) => a.active), mem = d.memory;
    return html`
      <section class="banner">
        <div class="cover" />
        <a class="banner-avatar" href=${href('profile')} title="Perfil del proyecto"><${ProjectIcon} name=${d.name} size=${68} src=${p.info?.avatar ? p.api.url(`/profile/avatar?v=${p.info.avatar}`) : null} /></a>
        <div class="grow"><h1>${d.name}</h1>
          ${d.tagline && html`<p class="tagline">${d.tagline}</p>`}
          <p class="desc">${d.description || html`<button type="button" class="linkish" onClick=${editProject}>Añade una descripción</button>`}</p>
          <div class="facts"><button type="button" class="fact" title="Abrir la carpeta" onClick=${() => openFolder()}><${Icon} name="folderOpen" size=${14} /><span>${d.root}</span></button>
            ${g ? html`<a class="fact" href=${href('workspace', 'project/git')}><${Icon} name="branch" size=${14} />${g.branch || 'sin branch'}${g.changes > 0 && html` · <b class="warn">${plural(g.changes, 'cambio')}</b>`}${g.ahead > 0 && ` · ${g.ahead} sin push`}${g.behind > 0 && ` · ${g.behind} para pull`}</a>` : html`<a class="fact" href=${href('workspace', 'project/git')}><${Icon} name="branch" size=${14} />sin repositorio git</a>`}</div></div>
        <${Mage} size=${132} class="banner-mage" />
        <${Btn} icon="edit" class="banner-edit" title="Perfil del proyecto" aria-label="Perfil del proyecto" href=${href('profile')} />
      </section>
      <div class="dash">
        <div class="stack"><${Steps} d=${d} p=${p} /><${LeftOff} now=${d.memory?.now} /><${Work} d=${d} /><${Sessions} d=${d} p=${p} /></div>
        <div class="stack">
          <${Health} p=${p} />
          <${Card} icon="bot" title="Asistentes" actions=${html`<${Btn} size="sm" kind="ghost" href=${href('assistants')}>Gestionar<//>`}>
            ${active.length ? html`<ul class="rows">${active.map((a) => { const full = p.data.assistants.find((x) => x.id === a.id); return html`<li key=${a.id}><${AssistantMark} id=${a.id} size=${30} /><div class="grow"><b>${a.name}</b><small>${a.installed ? `v${a.version}${updates[a.id]?.outdated ? ` · hay ${updates[a.id].latest}` : ''}` : 'Sin instalar'}${a.default && active.length > 1 ? ' · por defecto' : ''}</small></div>${a.installed ? html`<${Btn} size="sm" icon="play" onClick=${() => launch(a.id)}>Abrir<//>` : html`<${Btn} size="sm" icon="download" onClick=${() => manageAssistant(full, 'install')}>Instalar<//>`}</li>`; })}</ul>` : html`<p class="muted">Ninguno todavía.</p><${Btn} href=${href('assistants')}>Elegir asistente<//>`}
          <//>
          <${Card} icon="memory" title="Conocimiento">
            <ul class="links">
              <li><a href=${href('docs')}><${Icon} name="docs" size=${17} /><span class="grow">Documentación</span><small>${d.docs.created ? plural(d.docs.pages, 'página') : 'sin crear'}</small></a></li>
              <li><a href=${href('memory')}><${Icon} name="memory" size=${17} /><span class="grow">Memoria</span><small>${mem ? (mem.status?.pending?.length ? html`<b class="warn">${plural(mem.status.pending.length, 'nota')} por incorporar</b>` : mem.status ? (mem.status.entities != null ? plural(mem.status.entities, 'entidad', 'entidades') : plural(mem.status.pages, 'página')) : 'lista') : 'sin memoria'}</small></a></li>
              <li><a href=${href('memory', 'decisions')}><${Icon} name="scroll" size=${17} /><span class="grow">Decisiones</span><small>${d.decisions.length ? d.decisions[0].title : 'ninguna'}</small></a><${Btn} size="sm" icon="plus" title="Nueva decisión" aria-label="Nueva decisión" onClick=${() => newDecision()} /></li>
            </ul>
          <//>
          <${Card} icon="puzzle" title="Recursos" actions=${html`<${Btn} size="sm" kind="ghost" icon="store" href=${href('market')}>Marketplace<//>`}>
            <div class="kind-grid">${Object.entries(KINDS).map(([k, v]) => html`<a key=${k} href=${href('resources', k)} class=${cx(!d.resources[k] && 'faded')} title=${v.what}><${Icon} name=${v.icon} size=${17} /><span>${v.name}</span><b>${d.resources[k]}</b></a>`)}</div>
          <//>
        </div>
      </div>`;
  }}<//></div>`;
}
