// «Invocar»: lo que ya está hecho y listo para traer al proyecto (apps base, servicios, documentos, piezas de código,
// agentes, MCP…) o para lanzar (agentes, prompts y scripts). «Crear» es para lo que se hace desde cero.
import { html, useMemo } from './lib.js';
import { Icon, KINDS, Mage } from './icons.js';
import { Btn, Dialog, Empty, Loaded, Tag, form, open, runDialog, useLoad } from './ui.js';
import { byName, Row, useList } from './list.js';
import { Logo, textOf, titleOf } from './pieces.js';
import { loadPending, project } from './state.js';
import { runAgent, runPrompt } from './dialogs.js';
import { addItem } from './views/market.js';
import { usePiece } from './views/catalog.js';
import { runScript, scriptList } from './views/scripts.js';

/** Cada tipo: nombre, icono y qué pasa al invocarlo. El orden es el de la lista. */
const TYPES = {
  app: ['Apps base', 'repo', 'Crea una app nueva, con su git'], service: ['Servicios', 'server', 'Se instala con Docker'], document: ['Documentos', 'scroll', 'Una página nueva desde una plantilla'],
  component: ['Componentes', 'cube', 'Copia el código donde le digas'], snippet: ['Snippets', 'code', 'Copia el código donde le digas'], templates: ['Paquetes', 'layers', 'Agentes, reglas y herramientas de una vez'],
  agents: [KINDS.agents.name, 'bot'], skills: [KINDS.skills.name, 'wand'], prompts: [KINDS.prompts.name, 'prompt'], rules: [KINDS.rules.name, 'rule'], mcps: [KINDS.mcps.name, 'plug'], hooks: [KINDS.hooks.name, 'hook'], tools: [KINDS.tools.name, 'tool'],
  run: ['Para lanzar', 'play', 'Se abre en una terminal'],
};
const ORDER = Object.keys(TYPES);

const addService = async (p, c) => {
  const v = await form({
    title: `Instalar ${titleOf(c)}`, icon: 'server', submit: 'Instalar', intro: c.conflicts.length ? `${textOf(c)} Ojo: el puerto ${c.conflicts.map((x) => x.port).join(', ')} ya lo usa ${[...new Set(c.conflicts.map((x) => x.by))].join(', ')}, y no arrancará hasta que se libere.` : textOf(c),
    fields: [{ name: 'scope', label: 'Para quién', type: 'choice', options: [
      { value: 'project', label: 'Común al proyecto', hint: 'Va en el manifiesto: al equipo le saldrá para instalarlo', icon: 'users' }, { value: 'private', label: 'Privado', hint: 'Solo para ti en este proyecto', icon: 'lock' },
      c.global && { value: 'global', label: 'Global', hint: 'Lo comparten todos los proyectos de este ordenador', icon: 'globe' }].filter(Boolean) }],
  });
  if (!v) return;
  await runDialog({ title: `Instalar ${titleOf(c)}`, icon: 'cube', autoClose: false, run: (line) => p.api.stream('/services/add', { name: c.name, scope: v.scope }, line) });
  void loadPending();
};

/** Todo lo invocable, en una sola lista. Lo que falle al cargarse (sin red, sin Docker) no quita lo demás. */
async function load(p) {
  const [cat, market, svc, scr, prompts] = await Promise.all([p.api.w.get('/catalog'), p.api.w.get('/marketplace'), p.api.get('/services'), p.api.w.get('/scripts'), p.api.w.get('/prompts')].map((x) => x.catch(() => null)));
  const res = p.data?.resources || {}, tpl = p.data?.templates || [], own = (k) => (res[k] || []).filter((r) => !r.missing);
  const item = (type, name, x) => ({ type, name, id: `${type}:${x.id || name}`, title: name, text: '', ...x });
  return [
    ...(cat?.pieces || []).map((x) => item(x.kind, x.name, { title: x.title || x.name, text: x.description, tags: x.stack, icon: TYPES[x.kind]?.[1], run: () => usePiece(p, x, async () => {}) })),
    ...(svc?.catalog || []).map((c) => item('service', c.name, { title: titleOf(c), text: textOf(c), logo: true, tags: [c.category], have: c.where.length > 0, off: svc.docker ? null : 'Hace falta Docker en marcha', run: () => addService(p, c) })),
    ...(market?.items || []).filter((x) => x.kind !== 'components').map((x) => item(x.kind, x.name, { id: `${x.source}/${x.name}`, title: titleOf(x), text: textOf(x), logo: x.kind === 'mcps', icon: TYPES[x.kind]?.[1], have: x.kind === 'templates' ? tpl.some((t) => t.ref === x.ref) : own(x.kind).some((r) => r.name === x.name), run: () => addItem(x) })),
    ...own('agents').map((x) => item('run', x.name, { id: `agent/${x.name}`, text: x.description || 'Agente del proyecto', icon: 'bot', tag: 'agente', run: () => runAgent(x.name) })),
    ...(prompts || []).map((x) => item('run', `/${x.name}`, { id: `prompt/${x.name}`, text: x.description || 'Prompt del proyecto', icon: 'prompt', tag: 'prompt', run: () => runPrompt(x.name) })),
    ...(scr ? scriptList(scr) : []).map((s) => item('run', s.name, { id: `script/${s.dir || ''}/${s.source || 'custom'}/${s.name}`, text: s.description || s.detail || s.command, icon: 'terminal', tag: s.where || s.placeName ? `script de ${s.where || s.placeName}` : 'script', run: () => runScript(p, s) })),
  ];
}

function Summon({ close, type }) {
  const p = project.get(), st = useLoad(() => load(p), [p.id, p.ws]), items = useMemo(() => st.data || [], [st.data]);
  const l = useList('summon', items, {
    noun: ['cosa', 'cosas'], placeholder: 'Qué quieres invocar: postgres, react, acta, revisión…', text: (x) => [x.title, x.name, x.text, TYPES[x.type]?.[0], ...(x.tags || [])], start: type ? { type } : {},
    filters: [{ id: 'type', name: 'Tipo', of: (x) => x.type, label: (v) => TYPES[v]?.[0], icon: (v) => TYPES[v]?.[1], order: ORDER }, { id: 'have', name: 'En el proyecto', of: (x) => (x.have ? 'yes' : 'no'), label: (v) => (v === 'yes' ? 'Ya está en el proyecto' : 'Todavía no está') }],
    sorts: [{ id: 'type', name: 'Tipo', cmp: (a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || byName((x) => x.title)(a, b) }, { id: 'name', name: 'Nombre', cmp: byName((x) => x.title) }],
  });
  const go = (x) => { close(); void x.run(); }, grouped = l.sort === 'type';
  const row = (x) => html`<${Row} key=${x.id} mark=${x.logo ? html`<${Logo} id=${x.name} name=${x.title} size=${32} />` : undefined} icon=${x.icon} title=${x.title} text=${x.text} onClick=${x.off || x.have ? undefined : () => go(x)}
    meta=${(x.tag || !grouped) && html`<${Tag}>${x.tag || TYPES[x.type]?.[0].toLowerCase()}<//>`}
    actions=${x.have ? html`<${Tag} kind="ok" icon="check">en el proyecto<//>` : html`<${Btn} size="sm" kind="primary" icon=${x.type === 'run' ? 'play' : 'wand'} disabled=${!!x.off} title=${x.off || TYPES[x.type]?.[2] || 'Se añade al proyecto'} onClick=${() => go(x)}>${x.type === 'run' ? 'Lanzar' : 'Invocar'}<//>`} />`;
  // Ordenado por tipo se separan los grupos; por nombre, todo seguido.
  const groups = grouped ? ORDER.map((t) => [t, l.list.filter((x) => x.type === t)]).filter(([, g]) => g.length) : [[null, l.list]];
  return html`<${Dialog} side width=${860} icon="wand" title="Invocar" onClose=${() => close()}>
    <div class="summon-top"><${Mage} vortex size=${76} /><p>Lo que ya está hecho, listo para usar: elige y aparece en el proyecto. Desde la terminal es <code>neco summon</code>.</p></div>
    <${Loaded} from=${st} rows=${6} height=${54}>${() => html`${l.bar}
      ${!items.length ? html`<${Empty} icon="wand" title="Nada que invocar">Añade una colección en el Marketplace.<//>` : l.empty ? l.none : groups.map(([t, g]) => html`<section key=${t || 'all'} class="summon-group">${t && html`<h3><${Icon} name=${TYPES[t][1]} size=${15} />${TYPES[t][0]}<small>${g.length}</small></h3>`}<ul class="lrows">${g.map(row)}</ul></section>`)}`}<//>
  <//>`;
}
export const summonDialog = (type) => { void open(Summon, { type }); };
