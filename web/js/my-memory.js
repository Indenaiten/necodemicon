// Lo que la IA sabe de la persona, en todos sus proyectos: lo que cuenta ella y los apuntes. Solo está en este ordenador.
import { html, ago, plural, useEffect, useState } from './lib.js';
import { get, post, put } from './api.js';
import { Icon } from './icons.js';
import { Btn, Card, Dialog, Empty, Loaded, Menu, Switch, Tag, attempt, confirm, form, open, toast, useLoad } from './ui.js';
import { loadMe, me as mine, saveMe } from './people.js';
import { setGuard } from './router.js';
import { Markdown } from './md.js';
import { Row, byDate, byName, useList } from './list.js';

/** Lo que cuenta la persona. */
export const ABOUT = [
  { id: 'about', name: 'Quién eres', icon: 'user', ph: 'Tu experiencia, en qué trabajas, qué dominas y qué estás aprendiendo…' },
  { id: 'style', name: 'Cómo quieres que te hable', icon: 'chat', ph: 'Tono, idioma, cuánto detalle, si quieres que pregunte antes de hacer…', ideas: ['Respuestas cortas y al grano', 'Explícame el porqué de cada decisión', 'Pregúntame antes de cambios grandes', 'Sin tecnicismos cuando se pueda'] },
  { id: 'persona', name: 'Qué personalidad quieres que tenga', icon: 'bot', ph: 'Cercana, seria, con humor, crítica con tus ideas…', ideas: ['Cercana y con sentido del humor', 'Seria y precisa', 'Crítica: dime cuando me equivoco', 'Como una mentora paciente'] },
  { id: 'likes', name: 'Qué te gusta y qué no', icon: 'heart', ph: 'Herramientas, estilos de código, diseño, aficiones…' },
];
function About({ d }) {
  const [v, setV] = useState({}), dirty = Object.keys(v).filter((k) => v[k] !== d[k]);
  useEffect(() => { setGuard(dirty.length ? () => confirm({ title: '¿Salir sin guardar?', text: 'Se perderán los cambios que has hecho en el texto.', yes: 'Salir sin guardar', no: 'Seguir editando', danger: true }) : null); return () => setGuard(null); }, [dirty.length > 0]);
  const save = () => attempt(async () => { await saveMe(v, 'Guardado: la IA lo leerá en su próxima sesión'); setV({}); });
  return html`<${Card} icon="user" title="Sobre ti" desc="Escríbelo como se lo contarías a alguien que empieza a trabajar contigo." actions=${dirty.length > 0 && html`<${Btn} size="sm" kind="ghost" onClick=${() => setV({})}>Descartar<//><${Btn} size="sm" kind="primary" icon="check" onClick=${save}>Guardar<//>`}>
    <div class="about-grid">${ABOUT.map((f) => { const val = v[f.id] ?? d[f.id]; return html`<div key=${f.id} class="field"><label class="label" for=${`me-${f.id}`}><${Icon} name=${f.icon} size=${14} /> ${f.name}</label>
      <textarea id=${`me-${f.id}`} rows="4" value=${val} placeholder=${f.ph} onInput=${(e) => setV({ ...v, [f.id]: e.target.value })} onKeyDown=${(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && dirty.length) void save(); }} />
      ${f.ideas && html`<div class="pf-suggest">${f.ideas.filter((x) => !val.includes(x)).map((x) => html`<button key=${x} type="button" class="pf-chip ghost" onClick=${() => setV({ ...v, [f.id]: `${val.trim()}${val.trim() ? '\n' : ''}${x}` })}><${Icon} name="plus" size=${11} />${x}</button>`)}</div>`}</div>`; })}</div>
  <//>`;
}
const KIND_ICON = { persona: 'user', gustos: 'heart', trato: 'chat', trabajo: 'tool', contexto: 'info', otro: 'star' };
const Preview = ({ text, close }) => html`<${Dialog} title="Lo que lee la IA" icon="eye" width=${680} side onClose=${close}>${text ? html`<div class="paper"><${Markdown} text=${text.replace(/^- \[\w+\] /gm, '- ')} /></div>` : html`<p class="muted">Nada: has desactivado que la IA lea tu memoria personal.</p>`}<//>`;

/** La memoria personal, dentro de la página Memoria (del proyecto o, sin proyecto, la general). */
export function MyMemory() {
  const { data } = mine.use();
  useEffect(() => { if (!data) void loadMe(); }, []);
  return data ? html`<${Notes} d=${data} />` : null;
}
function Notes({ d }) {
  const st = useLoad(() => get('/api/hub/me/memory'), [d]), m = st.data, [text, setText] = useState(''), [kind, setKind] = useState('persona');
  const kinds = m?.kinds || {};
  const act = (fn, ok) => attempt(async () => { await fn(); await st.reload(); }, ok);
  const add = async (e) => { e.preventDefault(); if (text.trim() && await act(() => post('/api/hub/me/memory', { text, kind }), 'Apuntado')) setText(''); };
  const edit = (x) => form({ title: 'Editar el apunte', icon: 'edit', fields: [{ name: 'text', label: 'Qué recordar', type: 'textarea', rows: 3, value: x.text, required: true }, { name: 'kind', label: 'De qué trata', type: 'select', value: x.kind, options: Object.entries(kinds).map(([value, label]) => ({ value, label })) }], onSubmit: async (v) => { await put(`/api/hub/me/memory/${x.id}`, v); await st.reload(); toast('Guardado'); } });
  const drop = async (ids, title) => { if (await confirm({ title, text: 'La IA dejará de tenerlo en cuenta.', yes: 'Olvidar', danger: true })) await act(() => post('/api/hub/me/memory/forget', { ids }), 'Olvidado'); };
  const l = useList('memoria-personal', m?.items, {
    text: (x) => [x.text, kinds[x.kind], x.project], placeholder: 'Buscar apuntes…', noun: ['apunte', 'apuntes'],
    filters: [{ id: 'kind', name: 'Tipo', of: (x) => x.kind, label: (k) => kinds[k], icon: (k) => KIND_ICON[k] }, { id: 'by', name: 'Quién lo apuntó', of: (x) => (x.by === 'user' ? 'yo' : 'ia'), label: (x) => (x === 'yo' ? 'Tú' : 'La IA'), seg: true }, { id: 'project', name: 'Proyecto', of: (x) => x.project }],
    sorts: [{ id: 'recent', name: 'Más recientes', cmp: (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byDate((x) => x.at)(a, b) }, { id: 'text', name: 'Alfabético', cmp: byName((x) => x.text) }, { id: 'kind', name: 'Por tipo', cmp: byName((x) => kinds[x.kind]) }],
  });
  return html`<${About} d=${d} />
    <${Loaded} from=${st} rows=${3} height=${70}>${() => html`<div class="main-rail me-memory">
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
      <//></div>`}<//>`;
}
