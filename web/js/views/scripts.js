// Scripts: los comandos de cada app del proyecto (package.json, Makefile, justfile, Taskfile, composer, deno, scripts/…)
// y los propios del proyecto, para lanzarlos con un clic en una terminal integrada. «Con secretos» los lanza con
// `neco secrets exec`, que les pasa los secretos del proyecto sin que se vean en la pantalla ni en la terminal.
import { html, useMemo, useState, store$ } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Empty, Loaded, Menu, PageHead, Tag, attempt, confirm, form, toast, useLoad } from '../ui.js';
import { newTerminal } from '../terminal.js';
import { byName, useList } from '../list.js';

const KIND = {
  dev: ['Desarrollo', 'play'], test: ['Tests', 'flask'], build: ['Compilar', 'cube'], lint: ['Calidad', 'check'],
  db: ['Base de datos', 'layers'], deploy: ['Publicar', 'upload'], other: ['Otros', 'terminal'],
};
const TOOL = { npm: 'npm', pnpm: 'pnpm', yarn: 'Yarn', bun: 'Bun', make: 'make', just: 'just', task: 'Task', composer: 'Composer', deno: 'Deno', cargo: 'Cargo', go: 'Go', mvn: 'Maven', gradle: 'Gradle', file: 'ficheros' };

// Fijados y recientes, por proyecto, en este navegador (localStorage solo guarda texto).
const listGet = (k) => { try { const v = JSON.parse(store$.get(k) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const listSet = (k, v) => store$.set(k, JSON.stringify(v));
const keyOf = (s) => `${s.dir || ''}|${s.custom ? 'custom' : s.source}|${s.name}`;
const withSecrets = (cmd) => `neco secrets exec -- ${cmd}`;

export function runScript(p, s, { secrets = s.secrets } = {}) {
  const go = async () => {
    const command = secrets ? withSecrets(s.command) : s.command;
    listSet(`neco-scripts-recent-${p.id}`, [keyOf(s), ...listGet(`neco-scripts-recent-${p.id}`).filter((k) => k !== keyOf(s))].slice(0, 6));
    await newTerminal({ ...(s.dir ? { dir: s.dir } : { cwd: 'root' }), workspace: p.ws, command, title: s.name });
  };
  if (s.kind !== 'deploy') return go();
  return confirm({ title: `¿Lanzar ${s.name}?`, text: `Parece que publica algo fuera de tu ordenador (${s.detail || s.command}). Se abre en una terminal, donde puedes pararlo con Ctrl+C.`, yes: 'Lanzar' }).then((ok) => ok && go());
}

const editScript = (p, s, places, reload) => form({
  title: s ? `Editar ${s.name}` : 'Nuevo script', icon: 'terminal', submit: 'Guardar',
  intro: 'Un comando del proyecto que quieres tener a mano. Se guarda en la configuración del proyecto, así que lo ve todo el equipo.',
  fields: [
    { name: 'name', label: 'Nombre', required: true, value: s?.name, placeholder: 'Arrancar todo' },
    { name: 'command', label: 'Comando', required: true, mono: true, value: s?.command, placeholder: 'docker compose up -d && pnpm dev', hint: 'Se escribe tal cual en la terminal. Varios comandos: únelos con &&.' },
    { name: 'dir', label: 'Dónde se lanza', type: 'select', value: s?.dir || '', options: places.map((x) => ({ value: x.dir, label: x.dir ? `${x.name} · ${x.dir}` : `${x.name} (la raíz)` })) },
    { name: 'description', label: 'Para qué es', value: s?.description },
    { name: 'secrets', label: 'Con los secretos del proyecto', type: 'checkbox', value: !!s?.secrets, hint: 'Se lanza con neco secrets exec: el comando los recibe como variables de entorno, sin que se vean.' },
  ],
  onSubmit: async (v) => { const r = await p.api.post('/scripts/custom', { ...v, previous: s?.name }); await reload(); toast(s ? 'Script guardado' : 'Script añadido'); return r; },
});

function ScriptRow({ p, s, pinned, onPin, onEdit, onRemove }) {
  const [label, icon] = KIND[s.kind] || KIND.other;
  const items = [
    { label: 'Lanzar con secretos', hint: 'neco secrets exec', icon: 'key', run: () => runScript(p, s, { secrets: true }) },
    { label: 'Copiar el comando', hint: s.command, icon: 'copy', run: () => navigator.clipboard.writeText(s.command).then(() => toast('Copiado')) },
    { label: pinned ? 'Quitar de fijados' : 'Fijar arriba', icon: 'pin', run: onPin },
    ...(s.custom ? ['-', { label: 'Editar', icon: 'edit', run: onEdit }, { label: 'Eliminar', icon: 'trash', danger: true, run: onRemove }] : []),
  ];
  return html`<li class="scr-row">
    <span class=${`scr-kind k-${s.kind}`} title=${label}><${Icon} name=${icon} size=${15} /></span>
    <button type="button" class="scr-main" onClick=${() => runScript(p, s)} title=${`Lanzar: ${s.secrets ? withSecrets(s.command) : s.command}`}>
      <b class="mono">${s.name}</b>
      <small class=${s.description ? '' : 'mono'}>${s.description || s.detail || s.command}</small>
    </button>
    <span class="scr-tags">${s.long && html`<${Tag} title="Se queda en marcha hasta que lo pares (Ctrl+C en su terminal)">sin parar<//>`}${s.secrets && html`<${Tag} kind="accent" icon="key">secretos<//>`}${s.where && html`<span class="scr-where">${s.where}</span>`}</span>
    <${Btn} size="sm" icon="play" title=${`Lanzar ${s.name} en una terminal`} onClick=${() => runScript(p, s)}>Lanzar<//>
    <${Menu} title=${`Opciones de ${s.name}`} items=${items} />
  </li>`;
}

/** Todos en una lista plana, con su carpeta y su origen: los del proyecto y los de cada app. */
export function scriptList(d) {
  const placeOf = (dir) => d.places.find((x) => x.dir === (dir || ''));
  return [
    ...d.custom.map((s) => ({ ...s, dir: s.dir || '', where: placeOf(s.dir)?.project === false ? placeOf(s.dir).name : '' })),
    ...d.places.flatMap((pl) => pl.groups.flatMap((g) => g.list.map((s) => ({ ...s, dir: pl.dir, place: pl.id, placeName: pl.project ? '' : pl.name, source: g.source, tool: g.tool })))),
  ];
}

export function scripts({ p }) {
  const st = useLoad(() => p.api.w.get('/scripts'), [p.id, p.ws, p.version]);
  const [pins, setPins] = useState(() => listGet(`neco-scripts-pins-${p.id}`));
  const togglePin = (s) => { const k = keyOf(s); const next = pins.includes(k) ? pins.filter((x) => x !== k) : [...pins, k]; setPins(next); listSet(`neco-scripts-pins-${p.id}`, next); };

  // Todo en una lista plana (con su carpeta y su origen) para buscar, filtrar y fijar.
  const all = useMemo(() => (st.data ? scriptList(st.data) : []), [st.data]);
  const places = Object.fromEntries((st.data?.places || []).map((x) => [x.id, x.name]));
  const l = useList(`scripts-${p.id}`, all, {
    noun: ['script', 'scripts'], placeholder: 'Buscar un script', text: (s) => [s.name, s.description, s.detail, s.command],
    filters: [
      { id: 'kind', name: 'Tipo', seg: true, of: (s) => s.kind, order: Object.keys(KIND), label: (k) => KIND[k]?.[0] || k },
      { id: 'place', name: 'App', of: (s) => (s.custom ? 'custom' : s.place), label: (v) => (v === 'custom' ? 'Guardados del proyecto' : places[v] || v) },
      { id: 'tool', name: 'Herramienta', of: (s) => (s.custom ? null : s.tool), label: (v) => TOOL[v] || v },
    ],
    sorts: [{ id: 'own', name: 'Como en su fichero' }, { id: 'name', name: 'Nombre', cmp: byName() }, { id: 'kind', name: 'Tipo', cmp: (a, b) => Object.keys(KIND).indexOf(a.kind) - Object.keys(KIND).indexOf(b.kind) || byName()(a, b) }],
  });
  const remove = async (s) => { if (await confirm({ title: `¿Eliminar ${s.name}?`, text: 'Se quita de los scripts del proyecto (el comando no se toca).', yes: 'Eliminar', danger: true })) { await attempt(() => p.api.del(`/scripts/custom/${enc(s.name)}`), 'Script eliminado'); await st.reload(); } };
  const row = (s) => html`<${ScriptRow} key=${keyOf(s)} p=${p} s=${s} pinned=${pins.includes(keyOf(s))} onPin=${() => togglePin(s)} onEdit=${() => editScript(p, s, st.data.places, st.reload)} onRemove=${() => remove(s)} />`;

  return html`<div class="page wide">
    <${PageHead} title="Scripts" icon="terminal" desc="Los comandos de cada app del proyecto, para lanzarlos con un clic en una terminal integrada. Los secretos se les pasan sin que se vean.">
      ${st.data && html`<${Btn} kind="primary" icon="plus" onClick=${() => editScript(p, null, st.data.places, st.reload)}>Nuevo script<//>`}
    <//>
    <${Loaded} from=${st} rows=${4} height=${52}>${(d) => {
      if (!all.length) return html`<${Empty} icon="terminal" title="Ningún script todavía" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => editScript(p, null, d.places, st.reload)}>Nuevo script<//>`}>Aparecen solos los de <code>package.json</code>, <code>Makefile</code>, <code>justfile</code>, <code>Taskfile.yml</code>, <code>composer.json</code>, <code>deno.json</code> y la carpeta <code>scripts/</code> de cada app. También puedes guardar comandos propios del proyecto.<//>`;
      const shown = l.list, pinned = shown.filter((s) => pins.includes(keyOf(s)));
      return html`
        ${l.bar}${l.empty && l.none}
        <div class="scr-cols">${pinned.length > 0 && html`<${Card} icon="pin" title="Fijados"><ul class="scr-list">${pinned.map(row)}</ul><//>`}
        ${shown.some((s) => s.custom) && html`<${Card} icon="star" title="Del proyecto" desc="Comandos guardados para todo el equipo"><ul class="scr-list">${shown.filter((s) => s.custom).map(row)}</ul><//>`}
        ${d.places.map((pl) => {
          const groups = pl.groups.map((g) => ({ ...g, list: shown.filter((s) => !s.custom && s.place === pl.id && s.source === g.source) })).filter((g) => g.list.length);
          return groups.length > 0 && html`<${Card} key=${pl.id} icon=${pl.project ? 'home' : 'repo'} title=${pl.name} desc=${pl.dir || 'La raíz del proyecto'}
            actions=${html`<${Btn} size="sm" kind="ghost" icon="terminal" title=${`Abrir una terminal en ${pl.dir || 'la raíz'}`} onClick=${() => newTerminal({ ...(pl.dir ? { dir: pl.dir } : { cwd: 'root' }), workspace: p.ws, title: pl.name })}>Terminal<//>`}>
            ${groups.map((g) => html`<div class="scr-group" key=${g.source}><h3><code>${g.source}</code>${g.tool !== 'file' && html`<span>con ${TOOL[g.tool] || g.tool}</span>`}</h3><ul class="scr-list">${g.list.map(row)}</ul></div>`)}
          <//>`;
        })}</div>
        <p class="muted small scr-foot"><${Icon} name="info" size=${14} /> Cada script se abre en su propia terminal (abajo), donde ves lo que hace y lo paras con Ctrl+C. Desde la consola: <code>neco scripts</code> y <code>neco scripts run NOMBRE</code>.</p>`;
    }}<//>
  </div>`;
}
