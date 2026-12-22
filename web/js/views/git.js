// Git del proyecto y de sus repositorios: cambios, commits, historial, branches, remotos y stash.
import { html, useEffect, useMemo, useState, ago, cx, dateTime, matches, plural } from '../lib.js';
import { enc } from '../api.js';
import { Icon } from '../icons.js';
import { Btn, Card, Copy, Dialog, Empty, Loaded, Menu, Note, PageHead, Search, Switch, Tabs, Tag, attempt, confirm, form, open, toast, useLoad } from '../ui.js';
import { href, loadGit, openFolder } from '../state.js';
import { navigate } from '../router.js';
import { byDate, byName, useList } from '../list.js';
import { newTerminal } from '../terminal.js';
import { Diff } from '../diff.js';

const OP = { rebase: 'un rebase', merge: 'un merge', 'cherry-pick': 'un cherry-pick', revert: 'un revert' };
const KIND = { M: ['M', 'Modificado', 'warn'], T: ['M', 'Cambia de tipo', 'warn'], A: ['A', 'Nuevo', 'ok'], C: ['A', 'Copiado', 'ok'], '?': ['A', 'Nuevo', 'ok'], D: ['D', 'Eliminado', 'danger'], R: ['R', 'Renombrado', 'accent'], U: ['!', 'En conflicto', 'danger'] };
const NAME = { name: 'name', label: 'Nombre de la branch', required: true, mono: true, placeholder: 'feature/pagos', hint: 'Sin espacios. Se puede agrupar con /' };
const drafts = new Map();
/** La página web de un remoto (git@github.com:a/b.git → https://github.com/a/b), o vacío. Igual que webOf en src/profile.js. */
export const webOf = (url = '') => (/^(git@|ssh:\/\/|https?:\/\/)/.test(url) ? url.replace(/^ssh:\/\/git@/, 'https://').replace(/^git@([^:]+):/, 'https://$1/').replace(/^https?:\/\/[^@/]+@/, 'https://').replace(/\.git$/, '') : '');
/** En la web del remoto: una branch, y la página para abrir su pull request. */
const slashed = (b) => b.split('/').map(encodeURIComponent).join('/');
const branchUrl = (web, b) => `${web}/${/gitlab/i.test(web) ? '-/tree' : /bitbucket/i.test(web) ? 'branch' : 'tree'}/${slashed(b)}`;
const pullUrl = (web, b) => (/gitlab/i.test(web) ? `${web}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(b)}` : /bitbucket/i.test(web) ? `${web}/pull-requests/new?source=${encodeURIComponent(b)}` : `${web}/compare/${slashed(b)}?expand=1`);

/* ---------- cambios ---------- */
function FileRow({ f, staged, on, pick, children }) {
  const [letter, text, kind] = KIND[f.conflict ? 'U' : staged ? f.x : f.y] || KIND.M, i = f.path.lastIndexOf('/');
  return html`<li class=${cx('file-row', on && 'on')}><button type="button" onClick=${pick} title=${`${text}: ${f.from ? `${f.from} → ` : ''}${f.path}`}><i class=${`letter ${kind}`}>${letter}</i><span class="name">${f.path.slice(i + 1)}</span><span class="dir">${i > 0 ? f.path.slice(0, i) : ''}</span></button>${children}</li>`;
}
function CommitBox({ draft, s, act }) {
  const [msg, setMsg] = useState(drafts.get(draft) || ''), [amend, setAmend] = useState(false);
  const write = (v) => { setMsg(v); drafts.set(draft, v); };
  const files = s.files.filter((f) => !f.conflict), staged = files.filter((f) => f.staged), n = staged.length || files.length;
  const can = !s.files.some((f) => f.conflict) && (amend ? msg.trim() || staged.length : msg.trim() && n);
  const commit = async () => {
    if (!can) return;
    if (!staged.length && !amend && !(await act('stage', { paths: files.map((f) => f.path) }))) return;
    if (await act('commit', { message: msg.trim(), amend }, amend ? 'Último commit rehecho' : 'Commit hecho')) { write(''); setAmend(false); }
  };
  return html`<div class="commit-box">
    <textarea rows="3" aria-label="Mensaje del commit" value=${msg} placeholder=${amend ? 'Vacío: conserva el mensaje que tenía' : 'Qué cambia y por qué'} onInput=${(e) => write(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void commit(); } }} />
    <div class="toolbar"><${Btn} kind="primary" icon="check" title="Ctrl Intro" disabled=${!can} onClick=${commit}>${amend ? 'Amend del último' : staged.length ? `Commit de ${plural(staged.length, 'fichero')}` : files.length ? `Commit de todo (${files.length})` : 'Commit'}<//>
      ${!/^\(init/.test(s.head || '') && html`<label class="inline-check"><input type="checkbox" checked=${amend} onChange=${(e) => setAmend(e.target.checked)} />Añadir al último commit</label>`}</div>
  </div>`;
}
function DiffPane({ R, sel, s }) {
  const st = useLoad(() => R.get(`/diff?file=${enc(sel.path)}${sel.staged ? '&staged=1' : ''}`), [sel.path, sel.staged]);
  useEffect(() => { if (st.data) void st.reload(); }, [s]);
  return html`<${Loaded} from=${st} rows=${1} height=${260}>${(d) => html`<${Diff} text=${d.diff} empty=${sel.conflict ? 'Resuelve el conflicto y márcalo como arreglado.' : 'Sin cambios de texto: puede ser un fichero vacío, binario o que solo cambie los permisos.'} />`}<//>`;
}
function Changes({ R, s, act, draft, repo }) {
  const [sel, setSel] = useState(null);
  const conflicts = s.files.filter((f) => f.conflict), staged = s.files.filter((f) => f.staged), rest = s.files.filter((f) => f.unstaged && !f.conflict);
  const exists = sel && s.files.some((f) => f.path === sel.path && (sel.staged ? f.staged : f.unstaged || f.conflict));
  const first = conflicts[0] || staged[0] || rest[0];
  const cur = exists ? sel : first && { path: first.path, staged: !!first.staged && !first.conflict, conflict: first.conflict };
  const row = (f, isStaged, actions) => html`<${FileRow} key=${f.path} f=${f} staged=${isStaged} on=${cur.path === f.path && !!cur.staged === isStaged} pick=${() => setSel({ path: f.path, staged: isStaged, conflict: f.conflict })}>${actions}<//>`;
  const discard = async (files) => { if (await confirm({ title: files.length === 1 ? `¿Descartar los cambios de ${files[0].path.split('/').pop()}?` : `¿Descartar los cambios de ${files.length} ficheros?`, text: `${files.some((f) => f.untracked) ? 'Los ficheros nuevos se eliminan y los demás vuelven' : files.length === 1 ? 'Vuelve' : 'Vuelven'} a como estaba${files.length === 1 && !files[0].untracked ? '' : 'n'} en el último commit. No se puede deshacer.`, yes: 'Descartar', danger: true })) await act('discard', { paths: files.map((f) => f.path) }, 'Cambios descartados'); };
  // En un rebase git llama «ours» a la rama de destino y «theirs» a tus commits.
  const mine = s.operation === 'rebase' ? 'theirs' : 'ours', other = mine === 'ours' ? 'theirs' : 'ours';
  if (!s.files.length) return html`<${Empty} title="No hay cambios" actions=${html`<${Btn} icon="history" href=${repo.log}>Ver el historial<//>`}>Todo lo que hay en ${repo.id === 'project' ? 'el proyecto' : repo.name} está guardado en git${s.ahead ? `, aunque ${s.ahead === 1 ? 'hay un commit sin push' : `hay ${s.ahead} commits sin push`}` : ''}.<//>`;
  return html`<div class="master wide-list">
    <div class="git-side"><${CommitBox} key=${draft} draft=${draft} s=${s} act=${act} />
      <div class="git-files">
        ${conflicts.length > 0 && html`<header><b class="err">En conflicto</b><span class="grow" /></header><ul>${conflicts.map((f) => row(f, false, html`<${Menu} size="sm" title=${`Resolver ${f.path}`} items=${[
          { label: 'Quedarme con mi versión', icon: 'user', run: () => act('resolve', { path: f.path, side: mine }, 'Conflicto resuelto') }, { label: 'Quedarme con la otra', icon: 'branch', run: () => act('resolve', { path: f.path, side: other }, 'Conflicto resuelto') },
          { label: 'Ya lo he arreglado a mano', icon: 'check', run: () => act('resolve', { path: f.path }, 'Conflicto resuelto') }, '-', { label: 'Abrir en el editor', icon: 'code', href: href('code') },
        ]} />`))}</ul>`}
        ${staged.length > 0 && html`<header><b>En el próximo commit</b><i>${staged.length}</i><span class="grow" /><button type="button" class="linkish" onClick=${() => act('unstage', { paths: staged.map((f) => f.path) })}>Unstage de todo</button></header><ul>${staged.map((f) => row(f, true, html`<${Btn} size="sm" icon="up" class="hover" title="Sacar del commit (unstage)" aria-label=${`Sacar ${f.path} del commit`} onClick=${() => act('unstage', { paths: [f.path] })} />`))}</ul>`}
        ${rest.length > 0 && html`<header><b>${staged.length ? 'Se quedan fuera' : 'Cambios'}</b><i>${rest.length}</i><span class="grow" /><button type="button" class="linkish" onClick=${() => act('stage', { paths: rest.map((f) => f.path) })}>Stage de todo</button><${Menu} size="sm" title="Más opciones" items=${[{ label: 'Stash de los cambios', hint: 'Se guardan aparte y se recuperan después', icon: 'download', run: () => stash(act) }, { label: 'Descartar todos', icon: 'undo', danger: true, run: () => discard(rest) }]} /></header>
          <ul>${rest.map((f) => row(f, false, html`<${Btn} size="sm" icon="undo" class="hover" title="Descartar los cambios" aria-label=${`Descartar los cambios de ${f.path}`} onClick=${() => discard([f])} /><${Btn} size="sm" icon="plus" class="hover" title="Añadir al commit (stage)" aria-label=${`Añadir ${f.path} al commit`} onClick=${() => act('stage', { paths: [f.path] })} />`))}</ul>`}
      </div></div>
    <section class="git-diff">${cur && html`<${DiffPane} key=${cur.path + cur.staged} R=${R} sel=${cur} s=${s} />`}</section>
  </div>`;
}
const stash = (act) => form({ title: 'Stash de los cambios', icon: 'download', submit: 'Hacer stash', intro: 'Se guardan aparte y la carpeta vuelve a como estaba en el último commit. Se recuperan cuando quieras.', fields: [{ name: 'message', label: 'Nota', placeholder: 'A medias: formulario de pago' }, { name: 'untracked', label: 'Incluir los ficheros nuevos', type: 'checkbox', value: true }], onSubmit: async (v) => { await act('stash-push', v, 'Cambios en el stash'); } });

/* ---------- historial ---------- */
/** Reparte los commits en carriles para dibujar cómo se separan y se juntan las ramas. */
function graph(list) {
  const lanes = [];
  const free = () => { const i = lanes.indexOf(null); return i < 0 ? lanes.length : i; };
  return list.map((c) => {
    let col = lanes.indexOf(c.hash);
    const fresh = col < 0;
    if (fresh) { col = free(); lanes[col] = c.hash; }
    const joins = lanes.flatMap((h, i) => (h === c.hash && i !== col ? [i] : [])), before = lanes.map(Boolean);
    for (const i of joins) lanes[i] = null;
    lanes[col] = c.parents[0] || null;
    const forks = c.parents.slice(1).map((h) => { let i = lanes.indexOf(h); if (i < 0) { i = free(); lanes[i] = h; } return i; });
    const pass = before.flatMap((x, i) => (x && i !== col && !joins.includes(i) ? [i] : []));
    while (lanes.length && !lanes.at(-1)) lanes.pop();
    return { c, col, fresh, joins, forks, pass, end: !c.parents.length };
  });
}
const X = (i) => 11 + i * 13, H = 46;
function Lanes({ r, width }) {
  const x = X(r.col), curve = (a, ya, b, yb) => `M${a} ${ya}C${a} ${(ya + yb) / 2} ${b} ${(ya + yb) / 2} ${b} ${yb}`, color = (i) => ({ stroke: `var(--lane-${i % 6})` });
  return html`<svg class="lanes" width=${width} height=${H} viewBox=${`0 0 ${width} ${H}`} aria-hidden="true">
    ${r.pass.map((i) => html`<path key=${i} style=${color(i)} d=${`M${X(i)} 0V${H}`} />`)}
    ${!r.fresh && html`<path style=${color(r.col)} d=${`M${x} 0V${H / 2}`} />`}${!r.end && html`<path style=${color(r.col)} d=${`M${x} ${H / 2}V${H}`} />`}
    ${r.joins.map((i) => html`<path key=${i} style=${color(i)} d=${curve(X(i), 0, x, H / 2)} />`)}${r.forks.map((i) => html`<path key=${i} style=${color(i)} d=${curve(x, H / 2, X(i), H)} />`)}
    <circle cx=${x} cy=${H / 2} r=${r.forks.length ? 3 : 4.5} style=${`fill:var(--lane-${r.col % 6})`} /></svg>`;
}
const Refs = ({ refs }) => refs.map((r) => { const tag = r.startsWith('tag: '), head = r.startsWith('HEAD -> '); return r !== 'HEAD' && !r.endsWith('/HEAD') && html`<${Tag} key=${r} kind=${head ? 'ok' : tag ? 'accent' : ''} icon=${tag ? 'star' : 'branch'}>${r.replace(/^(tag: |HEAD -> )/, '')}<//>`; });

/** Lo que se puede hacer con un commit. `pushed`: ya está en el remoto, así que reescribirlo afecta a los demás. */
function commitMenu({ c, act, branch, inBranch, pushed, message }) {
  const warn = pushed ? 'Este commit ya está en el remoto. Si lo cambias tendrás que hacer force push, y quien lo tenga deberá actualizarse.' : '';
  return [
    { label: 'Crear una branch desde aquí', icon: 'branch', run: () => { void form({ title: 'Nueva branch', icon: 'branch', submit: 'Crear y cambiar', intro: `Parte de «${c.subject}».`, fields: [NAME], onSubmit: async (v) => { if (!(await act('checkout', { name: v.name.trim(), create: true, from: c.hash }, `Ahora estás en ${v.name.trim()}`))) throw new Error('No se ha podido crear la branch'); } }); } },
    { label: 'Copiar el identificador', icon: 'copy', run: () => navigator.clipboard.writeText(c.hash).then(() => toast('Copiado')) }, '-',
    !inBranch && { label: `Cherry-pick a ${branch}`, hint: 'Copia este commit en tu branch', icon: 'download', run: () => act('cherry-pick', { hash: c.hash }, 'Commit añadido a tu branch') },
    { label: 'Revert', hint: 'Lo deshace con otro commit: el historial no cambia', icon: 'undo', run: () => act('revert', { hash: c.hash }, 'Commit deshecho') },
    inBranch && { label: 'Cambiar el mensaje', icon: 'edit', run: () => { void form({ title: 'Cambiar el mensaje', icon: 'edit', intro: warn, fields: [{ name: 'message', label: 'Mensaje', type: 'textarea', rows: 5, value: message || c.subject, required: true }], onSubmit: async (v) => { await act('reword', { hash: c.hash, message: v.message }, 'Mensaje cambiado'); } }); } },
    inBranch && { label: 'Squash desde aquí', hint: 'Junta estos commits en uno solo', icon: 'layers', run: () => { void form({ title: 'Squash de commits', icon: 'layers', submit: 'Hacer squash', intro: `Este commit y todos los que van después pasan a ser uno. ${warn}`, fields: [{ name: 'message', label: 'Mensaje', type: 'textarea', rows: 5, value: message || c.subject, required: true }], onSubmit: async (v) => { await act('squash', { hash: c.hash, message: v.message }, 'Commits juntados'); } }); } },
    '-', inBranch && { label: 'Reset a este punto…', hint: 'La branch pasa a terminar aquí', icon: 'history', danger: true, run: () => { void form({ title: 'Reset a este punto', icon: 'history', submit: 'Hacer reset', danger: true, intro: `La branch ${branch} pasa a terminar en «${c.subject}». ${warn}`, fields: [{ name: 'mode', label: 'Qué hacer con lo que vino después', type: 'choice', value: 'mixed', options: [{ value: 'mixed', label: 'Conservarlo', hint: 'mixed: quedan como cambios sin commit', icon: 'edit' }, { value: 'hard', label: 'Tirarlo', hint: 'hard: también los cambios sin commit. No se puede deshacer', icon: 'trash' }] }], onSubmit: async (v) => { await act('reset', { hash: c.hash, mode: v.mode }, `Has vuelto a ${c.short}`); } }); } },
  ];
}
function Commit({ R, c, act, close, ...more }) {
  const st = useLoad(() => R.get(`/diff?commit=${c.hash}`), []);
  const at = st.data ? st.data.diff.indexOf('diff --git ') : -1, all = (st.data?.diff || '').slice(0, at < 0 ? undefined : at).split('\n');
  const end = all.findIndex((l, i) => i > 3 && /^ (.+\|\s+(\d+|Bin)|\d+ files? changed)/.test(l)), message = all.slice(4, end < 0 ? undefined : end).join('\n').trim();
  const then = async (...a) => { close(); return act(...a); };
  return html`<${Dialog} side width=${860} icon="commit" title=${c.subject} onClose=${() => close()}>
    <div class="facts"><b>${c.author}</b><span class="muted" title=${dateTime(c.date)}>${ago(c.date)}</span><code>${c.short}</code><${Copy} text=${c.hash} label="Copiar el identificador" /><${Refs} refs=${c.refs} /><span class="grow" /><${Menu} title="Acciones" label="Acciones" icon=${null} size="sm" items=${() => commitMenu({ c, act: then, message, ...more })} /></div>
    ${message.includes('\n') && html`<pre class="commit-msg">${message.split('\n').slice(1).join('\n').trim()}</pre>`}
    <${Loaded} from=${st} rows=${2} height=${140}>${() => html`<${Diff} text=${at < 0 ? '' : st.data.diff.slice(at)} empty="Este commit no cambia ficheros (es un merge)." />`}<//>
  <//>`;
}
function History({ R, s, act, turn }) {
  const [all, setAll] = useState(false), [limit, setLimit] = useState(100), [q, setQ] = useState('');
  const st = useLoad(() => R.get(`/log?limit=${limit}${all ? '&all=1' : ''}`), [all, limit]);
  useEffect(() => { if (st.data) void st.reload(); }, [turn]);
  const rows = useMemo(() => graph(st.data || []), [st.data]), max = Math.min(9, Math.max(1, ...rows.map((r) => 1 + Math.max(r.col, ...r.pass, ...r.joins, ...r.forks))));
  // Commits de la rama actual: los que se alcanzan desde HEAD.
  const reach = useMemo(() => { const by = new Map((st.data || []).map((c) => [c.hash, c])), seen = new Set(), todo = [(st.data || []).find((c) => c.refs.some((r) => r.startsWith('HEAD')))?.hash]; while (todo.length) { const h = todo.pop(); if (h && !seen.has(h)) { seen.add(h); todo.push(...(by.get(h)?.parents || [])); } } return seen; }, [st.data]);
  const pos = useMemo(() => { const m = new Map(); let k = 0; for (const r of rows) if (reach.has(r.c.hash)) m.set(r.c.hash, k++); return m; }, [rows, reach]);
  const shown = q ? rows.filter(({ c }) => matches(q, c.subject, c.author, c.hash, c.refs.join(' '))) : rows;
  return html`<div class="toolbar"><${Search} value=${q} onChange=${setQ} placeholder="Buscar por mensaje, autor o identificador" /><span class="grow" /><label class="inline-check"><${Switch} checked=${all} onChange=${setAll} label="Todas las branches" />Todas las branches</label></div>
    <${Loaded} from=${st} rows=${6} height=${44}>${() => (!rows.length ? html`<${Empty} small icon="history" title="Aún no hay commits">El primero guarda el punto de partida del proyecto.<//>` : html`<ul class="log-list">${shown.map((r) => { const { c } = r, inBranch = reach.has(c.hash), more = { branch: s.branch, inBranch, pushed: !!s.upstream && inBranch && pos.get(c.hash) >= s.ahead };
      return html`<li key=${c.hash} class=${inBranch ? '' : 'faded'}>${!q && html`<${Lanes} r=${r} width=${X(max - 1) + 11} />`}<button type="button" onClick=${() => open(Commit, { R, c, act, ...more })}><span class="subject">${c.subject}</span><${Refs} refs=${c.refs} /><small>${c.author} · ${ago(c.date)}</small></button><${Menu} size="sm" class="hover" title=${`Acciones de ${c.short}`} items=${() => commitMenu({ c, act, ...more })} /></li>`; })}</ul>
      ${!shown.length && html`<p class="muted pad">Nada coincide con «${q}».</p>`}${rows.length >= limit && !q && html`<div class="center"><${Btn} onClick=${() => setLimit(limit * 3)}>Ver más antiguos<//></div>`}`)}<//>`;
}

/* ---------- branches y remotos ---------- */
const newBranch = (act, from) => form({ title: 'Nueva branch', icon: 'branch', submit: 'Crear y cambiar', intro: from && html`Parte de <b>${from}</b>. Los cambios sin commit se vienen contigo.`, fields: [NAME], onSubmit: async (v) => { await act('checkout', { name: v.name.trim(), create: true }, `Ahora estás en ${v.name.trim()}`); } });
const addRemote = (act, then) => form({ title: 'Conectar con un remoto', icon: 'cloud', submit: 'Conectar', intro: 'La dirección de un repositorio vacío en GitHub, GitLab o tu servidor.', fields: [{ name: 'url', label: 'Dirección', required: true, mono: true, placeholder: 'git@github.com:tu-usuario/proyecto.git' }, { name: 'name', label: 'Nombre', value: 'origin', required: true, mono: true }], onSubmit: async (v) => { if (!(await act('remote-add', { name: v.name.trim(), url: v.url.trim() }, 'Remoto conectado'))) throw new Error('No se ha podido conectar'); await then?.(); } });
function Branches({ s, act, br }) {
  const [q, setQ] = useState('');
  const track = (t) => (t || '').replace('ahead ', '↑').replace('behind ', '↓').replace('gone', 'ya no está en el remoto');
  const drop = async (b) => {
    if (!(await confirm({ title: `¿Eliminar ${b.name}?`, text: b.remote ? 'Se elimina del remoto, para todos.' : 'Se elimina de este ordenador.', yes: 'Eliminar', danger: true }))) return;
    if (b.remote) { await act('branch-delete-remote', { name: b.name }, 'Branch eliminada del remoto'); return; }
    if (await act('branch-delete', { name: b.name }, 'Branch eliminada', { quiet: true })) return;
    if (await confirm({ title: `${b.name} tiene commits que no están en ${s.branch}`, text: 'Si la eliminas se pierden.', yes: 'Eliminar igualmente', danger: true })) await act('branch-delete', { name: b.name, force: true }, 'Branch eliminada');
  };
  return html`<${Loaded} from=${br} rows=${4} height=${50}>${(list) => {
    const local = list.filter((b) => !b.remote && matches(q, b.name)), have = new Set(list.filter((b) => !b.remote).map((b) => b.upstream).filter(Boolean)), remote = list.filter((b) => b.remote && !have.has(b.name) && matches(q, b.name));
    const row = (b) => html`<li key=${b.name}><${Icon} name=${b.remote ? 'cloud' : 'branch'} class=${b.current ? 'accent' : ''} /><div class="grow"><b class="mono">${b.name}</b><small>${b.subject} · ${b.when}</small></div>
      ${b.current && html`<${Tag} kind="ok" icon="check">actual<//>`}${b.track && html`<${Tag} title=${`Respecto a ${b.upstream}`}>${track(b.track)}<//>`}${!b.current && html`<${Btn} size="sm" onClick=${() => act('checkout', { name: b.name, remote: b.remote }, `Ahora estás en ${b.remote ? b.name.split('/').slice(1).join('/') : b.name}`)}>Checkout<//>`}
      <${Menu} title=${`Opciones de ${b.name}`} items=${[
        !b.current && { label: `Merge en ${s.branch}`, hint: `Trae a ${s.branch} lo que hay en ${b.name}`, icon: 'pr', run: () => act('merge', { name: b.name }, `Merge de ${b.name} hecho`) },
        !b.current && { label: `Rebase de ${s.branch} sobre ella`, hint: 'Pone tus commits encima de los suyos', icon: 'layers', run: () => act('rebase', { onto: b.name }, 'Rebase terminado') },
        !b.remote && { label: 'Cambiar el nombre', icon: 'edit', run: () => { void form({ title: 'Cambiar el nombre', icon: 'edit', fields: [{ ...NAME, value: b.name }], onSubmit: async (v) => { await act('branch-rename', { from: b.name, to: v.name.trim() }, 'Nombre cambiado'); } }); } },
        !b.current && '-', !b.current && { label: b.remote ? 'Eliminar del remoto' : 'Eliminar', icon: 'trash', danger: true, run: () => drop(b) },
      ]} /></li>`;
    return html`<div class="two-thirds"><div class="stack">
      <${Card} icon="branch" title="Branches" actions=${html`${list.length > 8 && html`<${Search} value=${q} onChange=${setQ} placeholder="Buscar una branch" />`}<${Btn} size="sm" icon="plus" onClick=${() => newBranch(act, s.branch)}>Nueva branch<//>`}>
        ${local.length ? html`<ul class="rows">${local.map(row)}</ul>` : html`<p class="muted">${q ? 'Ninguna coincide.' : 'La primera branch aparece con el primer commit.'}</p>`}<//>
      ${remote.length > 0 && html`<${Card} icon="cloud" title="Solo en el remoto" desc="Haz checkout para trabajar en ellas en este ordenador."><ul class="rows">${remote.slice(0, 60).map(row)}</ul>${remote.length > 60 && html`<p class="muted small">Y ${remote.length - 60} más: búscalas por su nombre.</p>`}<//>`}</div>
      <${Card} icon="cloud" title="Remotos" actions=${html`<${Btn} size="sm" icon="plus" onClick=${() => addRemote(act)}>Añadir<//>`}>
        ${s.remotes.length ? html`<ul class="rows">${s.remotes.map((r) => html`<li key=${r.name}><div class="grow"><b>${r.name}</b><small class="mono">${webOf(r.url) ? html`<a href=${webOf(r.url)} target="_blank" rel="noopener">${r.url}</a>` : r.url}</small></div><${Btn} size="sm" icon="trash" title="Quitar" aria-label=${`Quitar ${r.name}`} onClick=${async () => { if (await confirm({ title: `¿Quitar el remoto ${r.name}?`, text: 'Este repositorio dejará de saber dónde está. En el servidor no cambia nada.', yes: 'Quitar', danger: true })) await act('remote-remove', { name: r.name }, 'Remoto quitado'); }} /></li>`)}</ul>` : html`<p class="muted">Sin remoto, el código solo está en este ordenador.</p>`}
        ${s.remotes.some((r) => /github\.com/.test(r.url)) && html`<${Btn} size="sm" icon="copy" onClick=${async () => { if (await confirm({ title: '¿Hacer un fork en GitHub?', text: 'Crea una copia del repositorio en tu cuenta y la deja como origin. El original pasa a llamarse upstream. Necesita GitHub CLI con la sesión iniciada.', yes: 'Hacer el fork' })) await act('fork', {}, 'Fork creado'); }}>Hacer un fork<//>`}<//></div>`;
  }}<//>`;
}

/* ---------- stash ---------- */
function Stashes({ s, act }) {
  if (!s.stashes.length) return html`<${Empty} small icon="download" title="Nada en el stash" actions=${s.files.length > 0 && html`<${Btn} icon="download" onClick=${() => stash(act)}>Stash de los cambios de ahora<//>`}>Guarda los cambios a medias para cambiar de branch o hacer pull, y recupéralos después.<//>`;
  return html`${s.files.length > 0 && html`<div class="toolbar"><span class="grow" /><${Btn} icon="download" onClick=${() => stash(act)}>Stash de los cambios de ahora<//></div>`}<ul class="rows boxed">${s.stashes.map((x) => html`<li key=${x.ref}><${Icon} name="download" /><div class="grow"><b>${x.message.replace(/^(On|WIP on) ([^:]+): /, '')}</b><small>${/^(?:On|WIP on) ([^:]+):/.exec(x.message)?.[1] || ''} · ${x.when}</small></div>
    <${Btn} size="sm" title="Los pone en la carpeta y los quita de aquí" onClick=${() => act('stash-pop', { ref: x.ref }, 'Cambios recuperados')}>Pop<//><${Menu} title="Más opciones" items=${[{ label: 'Apply', hint: 'Los aplica sin quitarlos del stash', icon: 'copy', run: () => act('stash-apply', { ref: x.ref }, 'Cambios aplicados') }, { label: 'Eliminar', icon: 'trash', danger: true, run: async () => { if (await confirm({ title: '¿Eliminar estos cambios?', text: 'No se pueden recuperar.', yes: 'Eliminar', danger: true })) await act('stash-drop', { ref: x.ref }, 'Eliminado'); } }]} /></li>`)}</ul>`;
}

/* ---------- vista ---------- */
/** Git de un repositorio. Con `embedded` va dentro de la página de una app del Workspace, sin cabecera propia. */
export function Repo({ p, repo: given, repos = [], tab, tabHref = (id) => href('workspace', `${given.id}/git${id === 'changes' ? '' : `/${id}`}`), embedded, back }) {
  const repo = { ...given, log: tabHref('log') };
  const R = useMemo(() => ({ get: (path) => p.api.w.get(`/git/${enc(repo.id)}${path}`), act: (a, b) => p.api.w.post(`/git/${enc(repo.id)}/${a}`, b) }), [p.api, repo.id]);
  const st = useLoad(() => R.get('/status'), [R]), [turn, setTurn] = useState(0), br = useLoad(() => R.get('/branches'), [R]);
  const reload = async () => { await Promise.all([st.reload(), br.reload()]); setTurn((n) => n + 1); void loadGit(); };
  /** Hace una acción de git, avisa y recarga. Devuelve undefined si falla. */
  const act = async (action, body = {}, ok, { quiet } = {}) => {
    let r;
    if (quiet) r = await R.act(action, body).catch(() => undefined); else r = await attempt(() => R.act(action, body));
    if (r && ok) toast(ok);
    await reload();
    return r;
  };
  // Los asistentes y el editor cambian ficheros mientras esta vista está abierta.
  useEffect(() => { const look = () => { if (!document.hidden) void st.reload(); }, t = setInterval(look, 5000); document.addEventListener('visibilitychange', look); return () => { clearInterval(t); document.removeEventListener('visibilitychange', look); }; }, [R]);
  const s = st.data, conflicts = s?.files.filter((f) => f.conflict).length;
  const push = async (force) => {
    if (!s.remotes.length) { await addRemote(act, () => act('push', {}, 'Push hecho: la branch ya está en el remoto')); return; }
    if (force && !(await confirm({ title: '¿Hacer force push?', text: `Sustituye lo que haya en ${s.upstream || 'el remoto'} por tu versión. Si alguien ha hecho push de algo que no tienes, git lo impide.`, yes: 'Force push', danger: true }))) return;
    await act('push', { force }, s.upstream ? 'Push hecho' : 'Push hecho: la branch ya está en el remoto');
  };
  const state = !s ? '' : !s.remotes.length ? 'Solo en este ordenador' : !s.upstream ? 'Sin push todavía' : s.ahead || s.behind ? [s.ahead && `${s.ahead} sin push`, s.behind && `${s.behind} para pull`].filter(Boolean).join(' · ') : `Al día con ${s.upstream}`;
  // El repositorio en su web (GitHub, GitLab…), si el remoto tiene una.
  const web = repo.web || webOf(s?.remotes.find((r) => r.name === 'origin')?.url || s?.remotes[0]?.url);
  const actions = s && html`${web && html`<${Btn} icon=${/github\.com/.test(web) ? 'github' : 'external'} href=${web} target="_blank" rel="noopener" title=${`Abrir ${web}`}>${web.replace(/^https?:\/\/(www\.)?/, '').replace(/^github\.com\//, '')}<//>`}<${Btn} icon="down" title="git pull" disabled=${!s.upstream} onClick=${() => act('pull', {}, 'Ya tienes lo último')}>Pull${s.behind ? ` ${s.behind}` : ''}<//>
        <${Btn} icon="up" kind=${s.ahead || (!s.upstream && s.remotes.length) ? 'primary' : ''} title="git push" onClick=${() => push(false)}>${!s.remotes.length ? 'Conectar con un remoto' : `Push${s.upstream && s.ahead ? ` ${s.ahead}` : ''}`}<//>
        <${Menu} title="Más opciones de git" items=${[
          { label: 'Fetch', hint: 'Mira si hay commits nuevos', icon: 'refresh', disabled: !s.remotes.length, run: () => act('fetch', {}, 'Comprobado') }, { label: 'Pull con rebase', hint: 'Pone tus commits encima', icon: 'layers', disabled: !s.upstream, run: () => act('pull', { rebase: true }, 'Ya tienes lo último') },
          { label: 'Force push', icon: 'alert', disabled: !s.upstream, run: () => push(true) }, '-', { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(repo.path) },
        ]} />`;
  const body = html`<div class="git-bar">
      ${!embedded && repos.length > 1 && html`<${Menu} icon="repo" label=${repo.name} align="start" title="Repositorio" items=${repos.map((r) => ({ label: r.name, hint: r.path === '.' ? 'La carpeta del proyecto' : r.path, icon: 'repo', checked: r.id === repo.id, href: href('git', [r.id, tab === 'changes' ? '' : tab]) }))} />`}
      ${s && html`<${Menu} icon="branch" label=${s.branch === '(detached)' ? `En el commit ${s.head}` : s.branch} align="start" title="Cambiar de branch" items=${() => [...(br.data || []).filter((b) => !b.remote).slice(0, 25).map((b) => ({ label: b.name, hint: b.current ? null : b.when, icon: 'branch', checked: b.current, disabled: b.current, run: () => act('checkout', { name: b.name }, `Ahora estás en ${b.name}`) })), '-', { label: 'Nueva branch…', icon: 'plus', run: () => { void newBranch(act, s.branch); } }]} /><span class="muted small">${state}</span>`}
      ${embedded && html`<span class="grow" />${actions}`}
    </div>
    <${Loaded} from=${st} rows=${3} height=${110}>${() => html`
      ${s.operation && html`<${Note} kind="warn" title=${`Hay ${OP[s.operation]} a medias.`} actions=${html`<${Btn} size="sm" onClick=${() => act('abort', {}, 'Cancelado: todo vuelve a como estaba')}>Cancelar<//>${['rebase', 'cherry-pick'].includes(s.operation) && html`<${Btn} size="sm" onClick=${() => act('skip', {}, 'Commit saltado')}>Saltar este commit<//>`}<${Btn} size="sm" kind="primary" disabled=${conflicts > 0} onClick=${() => act('continue', {}, 'Terminado')}>Continuar<//>`}>${conflicts ? `${plural(conflicts, 'fichero')} en conflicto: decide con qué versión te quedas en cada uno.` : 'Los conflictos están resueltos: ya puedes continuar.'}<//>`}
      <${Tabs} value=${tab} href=${tabHref} tabs=${[{ id: 'changes', name: 'Cambios', icon: 'edit', count: s.files.length }, { id: 'log', name: 'Historial', icon: 'history' }, { id: 'branches', name: 'Branches', icon: 'branch', count: br.data ? br.data.filter((b) => !b.remote).length : null }, { id: 'stash', name: 'Stash', icon: 'download', count: s.stashes.length || null }]} />
      ${tab === 'log' ? html`<${History} R=${R} s=${s} act=${act} turn=${turn} />` : tab === 'branches' ? html`<${Branches} s=${s} act=${act} br=${br} />` : tab === 'stash' ? html`<${Stashes} s=${s} act=${act} />` : html`<${Changes} R=${R} s=${s} act=${act} repo=${repo} draft=${`${p.id}/${p.ws}/${repo.id}`} />`}
    `}<//>`;
  if (embedded) return html`<div class="git-embed">${body}</div>`;
  return html`<div class="page wide">
    <${PageHead} title=${repo.name} icon="git" back=${back} desc=${repo.path === '.' ? 'El repositorio de la carpeta del proyecto' : repo.path}>${actions}<//>
    ${body}
  </div>`;
}

/* ---------- la página: todos los repositorios y todas sus branches ---------- */
const KINDS = { project: ['El proyecto', 'home'], app: ['Apps', 'repo'], planner: ['Planner', 'board'], notebook: ['Notebook', 'notebook'], pocket: ['Pocket', 'pin'], catalog: ['Catálogo', 'cube'], manifest: ['Manifiesto', 'scroll'], memory: ['Memoria de la IA', 'memory'] };
const STATE = { op: 'A medias', changes: 'Con cambios', behind: 'Con commits para pull', ahead: 'Con commits sin push', local: 'Sin remoto', ok: 'Al día', error: 'Con problemas' };
const stateOf = (r) => { const l = [r.error && 'error', r.operation && 'op', r.changes > 0 && 'changes', r.behind > 0 && 'behind', (r.ahead > 0 || (r.remote && !r.upstream)) && 'ahead', !r.error && !r.remote && 'local'].filter(Boolean); return l.length ? l : ['ok']; };
const branchOf = (r) => (r.branch === '(detached)' ? `commit ${r.head}` : r.branch || '—');
const Num = ({ t }) => { const a = /ahead (\d+)/.exec(t || '')?.[1], b = /behind (\d+)/.exec(t || '')?.[1]; return html`${a && html`<${Tag} kind="warn" title="Commits sin push">↑ ${a}<//>`}${b && html`<${Tag} kind="accent" title="Commits para pull">↓ ${b}<//>`}${/gone/.test(t || '') && html`<${Tag} title="La branch del remoto ya no existe">sin remoto<//>`}`; };

/** Hace lo mismo en varios repositorios, de uno en uno, y cuenta cómo ha ido en cada uno. */
const Many = ({ title, icon, list, run, close, done }) => {
  const [res, setRes] = useState({});
  useEffect(() => { void (async () => { for (const r of list) { setRes((x) => ({ ...x, [r.key || r.id]: 'run' })); let v; try { v = { ok: true, text: await run(r) }; } catch (e) { v = { ok: false, text: e.message }; } setRes((x) => ({ ...x, [r.key || r.id]: v })); } setRes((x) => ({ ...x, end: true })); await done?.(); })(); }, []);
  const bad = Object.values(res).filter((x) => x?.ok === false).length;
  return html`<${Dialog} title=${title} icon=${icon} side width=${520} onClose=${close} foot=${html`<span class="grow muted small">${res.end ? bad ? `${plural(bad, 'ha fallado', 'han fallado')}: los demás están hechos` : 'Todo hecho' : 'En marcha…'}</span><${Btn} kind="primary" onClick=${close}>${res.end ? 'Hecho' : 'Cerrar'}<//>`}>
    <ul class="rows">${list.map((r) => { const v = res[r.key || r.id]; return html`<li key=${r.key || r.id}>${!v ? html`<${Icon} name="clock" class="muted" />` : v === 'run' ? html`<span class="spin" />` : html`<${Icon} name=${v.ok ? 'check' : 'alert'} class=${v.ok ? 'ok' : 'err'} />`}<div class="grow"><b>${r.label || r.name}</b>${v?.text && html`<small>${String(v.text).split('\n').filter(Boolean).pop()}</small>`}</div></li>`; })}</ul><//>`;
};

export function git({ p, route }) {
  const st = useLoad(() => p.api.w.get('/git-all'), [p.id, p.ws]), [id, sub] = route.sub, old = ['log', 'branches', 'stash', 'changes'].includes(id) || route.query.get('repo');
  // Direcciones de antes: /git/log?repo=web.
  useEffect(() => { if (old) void navigate(href('git', [route.query.get('repo') || 'project', id && id !== 'changes' ? id : '']), { replace: true }); }, [old]);
  useEffect(() => { if (st.data) void st.reload(); }, [id]);
  if (old) return null;
  if (id && id !== 'repos' && !st.data) return html`<div class="page wide"><${Loaded} from=${st} rows=${4} height=${90} /></div>`;
  if (id && id !== 'repos') return html`<${Loaded} from=${st} rows=${3} height=${110}>${(repos) => { const repo = repos.find((r) => r.id === id); return repo ? html`<${Repo} key=${repo.id} p=${p} repo=${repo} repos=${repos} back=${href('git')} tab=${['log', 'branches', 'stash'].includes(sub) ? sub : 'changes'} tabHref=${(t) => href('git', [repo.id, t === 'changes' ? '' : t])} />` : html`<div class="page"><${Empty} icon="git" title="Ese repositorio no está" actions=${html`<${Btn} href=${href('git')}>Ver todos<//>`}>Puede que se haya quitado del Workspace o que ya no tenga git.<//></div>`; }}<//>`;
  return html`<${All} p=${p} st=${st} tab=${id === 'repos' ? 'repos' : 'branches'} />`;
}

function All({ p, st, tab }) {
  const repos = st.data || [], post = (r, a, b) => p.api.w.post(`/git/${enc(r.id)}/${a}`, b || {}).then((x) => x.output);
  const reload = async () => { await st.reload(); void loadGit(); };
  const act = async (r, action, body, ok) => { const x = await attempt(() => p.api.w.post(`/git/${enc(r.id)}/${action}`, body || {})); if (x && ok) toast(ok); await reload(); return x; };
  const many = (title, icon, list, run) => (list.length ? open(Many, { title, icon, list, run, done: reload }) : toast('No hay nada que hacer', 'info'));
  useEffect(() => { const look = () => { if (!document.hidden) void st.reload(); }; document.addEventListener('visibilitychange', look); return () => document.removeEventListener('visibilitychange', look); }, [p.id, p.ws]);
  const pickRepos = (title, icon, fields, run) => form({ title, icon, width: 560, fields: (v) => [...fields(v), ...repos.filter((r) => !r.error).map((r) => ({ name: `r:${r.id}`, label: r.name, type: 'checkbox', value: ['project', 'app'].includes(r.kind), hint: `en ${branchOf(r)}` }))], submit: 'Seguir', onSubmit: (v) => { const l = repos.filter((r) => v[`r:${r.id}`]); if (!l.length) throw new Error('Elige al menos un repositorio'); setTimeout(() => run(l, v), 0); } });
  const createIn = () => pickRepos('La misma branch en varios repositorios', 'branch', () => [NAME, { name: 'go', label: 'Cambiar a ella', type: 'checkbox', value: true }], (l, v) => many(`Crear ${v.name}`, 'branch', l, (r) => post(r, v.go ? 'checkout' : 'branch-create', { name: v.name.trim(), create: true })));
  const names = [...new Set(repos.flatMap((r) => r.branches.map((b) => (b.remote ? b.name.split('/').slice(1).join('/') : b.name))))].sort();
  const goAll = () => form({ title: 'Checkout en todos', icon: 'branch', intro: 'Cambia de branch en cada repositorio que la tenga. Los demás se quedan como están.', submit: 'Checkout', fields: [{ name: 'name', label: 'Branch', required: true, mono: true, list: names, placeholder: 'develop' }], onSubmit: (v) => { const n = v.name.trim(), l = repos.flatMap((r) => { if (r.branch === n) return []; const b = r.branches.find((x) => !x.remote && x.name === n) || r.branches.find((x) => x.remote && x.name.split('/').slice(1).join('/') === n); return b ? [{ ...r, b }] : []; }); if (!l.length) throw new Error(`Ningún repositorio tiene «${n}», o ya están en ella`); setTimeout(() => many(`Checkout de ${n}`, 'branch', l, (r) => post(r, 'checkout', { name: r.b.name, remote: r.b.remote })), 0); } });
  const merged = repos.flatMap((r) => r.branches.filter((b) => !b.remote && b.merged && !/^(main|master|develop|dev|release)$/.test(b.name)).map((b) => ({ ...r, key: `${r.id}/${b.name}`, label: `${b.name} · ${r.name}`, b })));
  const clean = async () => { if (await confirm({ title: `¿Eliminar ${plural(merged.length, 'branch que ya tiene', 'branches que ya tienen')} el merge hecho?`, text: 'Solo de este ordenador, y sin perder ningún commit: ya están en la branch actual de cada repositorio.', yes: 'Eliminar', danger: true, children: html`<ul class="rows">${merged.slice(0, 12).map((m) => html`<li key=${m.key}><${Icon} name="branch" /><code class="grow">${m.b.name}</code><small class="muted">${m.name}</small></li>`)}</ul>${merged.length > 12 && html`<p class="muted small">Y ${merged.length - 12} más.</p>`}` })) void many('Limpiar branches', 'trash', merged, (m) => post(m, 'branch-delete', { name: m.b.name })); };
  const behind = repos.filter((r) => r.behind > 0), ahead = repos.filter((r) => r.remote && !r.error && (r.ahead > 0 || !r.upstream) && r.branch !== '(detached)');
  const total = repos.reduce((n, r) => n + r.branches.filter((b) => !b.remote).length, 0);
  return html`<div class="page wide">
    <${PageHead} title="Git" icon="git" desc="Todos los repositorios del proyecto y sus branches: las apps, el planner, Notebook, Pocket, el catálogo y el manifiesto.">
      <${Btn} icon="refresh" onClick=${() => { void many('Fetch de todos', 'refresh', repos.filter((r) => r.remote), (r) => post(r, 'fetch')); }}>Fetch<//>
      <${Btn} icon="down" kind=${behind.length ? 'primary' : ''} disabled=${!behind.length} title="Pull en los que tienen commits nuevos" onClick=${() => { void many('Pull', 'down', behind, (r) => post(r, 'pull')); }}>Pull${behind.length ? ` (${behind.length})` : ''}<//>
      <${Btn} icon="up" disabled=${!ahead.length} title="Push de los que tienen commits sin subir" onClick=${async () => { if (await confirm({ title: `¿Push en ${plural(ahead.length, 'repositorio')}?`, text: ahead.map((r) => `${r.name} (${branchOf(r)})`).join(', '), yes: 'Push' })) void many('Push', 'up', ahead, (r) => post(r, 'push')); }}>Push${ahead.length ? ` (${ahead.length})` : ''}<//>
      <${Menu} title="Más opciones" items=${[{ label: 'Crear una branch en varios', icon: 'plus', run: createIn }, { label: 'Checkout en todos', icon: 'branch', run: goAll }, '-', { label: 'Limpiar las que ya tienen merge', hint: merged.length ? plural(merged.length, 'branch', 'branches') : 'No hay ninguna', icon: 'trash', disabled: !merged.length, run: clean }]} />
    <//>
    <${Tabs} value=${tab} href=${(t) => href('git', t === 'repos' ? 'repos' : '')} tabs=${[{ id: 'branches', name: 'Branches', icon: 'branch', count: st.data && total }, { id: 'repos', name: 'Repositorios', icon: 'repo', count: st.data && repos.length }]} />
    <${Loaded} from=${st} rows=${5} height=${56}>${() => (!repos.length ? html`<${Empty} icon="git" title="Todavía no hay repositorios" actions=${html`<${Btn} kind="primary" href=${href('workspace')}>Ir al Workspace<//>`}>Crea una app o trae una de un repositorio y aparecerá aquí.<//>` : tab === 'repos' ? html`<${RepoList} p=${p} repos=${repos} act=${act} />` : html`<${BranchList} repos=${repos} act=${act} />`)}<//>
  </div>`;
}

const kindFilter = { id: 'kind', name: 'De', of: (x) => (x.r || x).kind, order: Object.keys(KINDS), label: (k) => KINDS[k][0], icon: (k) => KINDS[k][1] };
function BranchList({ repos, act }) {
  const items = useMemo(() => repos.flatMap((r) => r.branches.map((b) => ({ r, b, id: `${r.id}/${b.name}` }))), [repos]);
  const l = useList('git-branches', items, { text: ({ r, b }) => [b.name, r.name, b.subject, b.author], placeholder: 'Buscar por branch, repositorio, commit o persona…', noun: ['branch', 'branches'], start: { where: 'local' },
    filters: [{ id: 'where', name: 'Dónde', of: ({ b }) => (b.remote ? 'remote' : 'local'), order: ['local', 'remote'], label: (v) => ({ local: 'Aquí', remote: 'Solo en el remoto' })[v], seg: true, all: 'Todas' }, kindFilter, { id: 'repo', name: 'Repositorio', of: ({ r }) => r.name, icon: () => 'repo' },
      { id: 'state', name: 'Estado', of: ({ b }) => [b.current && 'current', /ahead/.test(b.track) && 'ahead', /behind/.test(b.track) && 'behind', b.merged && 'merged', !b.remote && !b.upstream && 'alone', /gone/.test(b.track) && 'gone'].filter(Boolean), order: ['current', 'ahead', 'behind', 'alone', 'merged', 'gone'], label: (v) => ({ current: 'La actual', ahead: 'Con commits sin push', behind: 'Con commits para pull', alone: 'Sin push todavía', merged: 'Con el merge hecho', gone: 'Borrada en el remoto' })[v] }, { id: 'author', name: 'Persona', of: ({ b }) => b.author, icon: () => 'user' }],
    sorts: [{ id: 'recent', name: 'Commit más reciente', cmp: byDate(({ b }) => b.at) }, { id: 'name', name: 'Nombre', cmp: byName(({ b }) => b.name) }, { id: 'repo', name: 'Repositorio', cmp: (x, y) => byName(({ r }) => r.name)(x, y) || Number(y.b.current) - Number(x.b.current) || byName(({ b }) => b.name)(x, y) }, { id: 'old', name: 'Las más antiguas', cmp: (x, y) => byDate(({ b }) => b.at)(y, x) }] });
  const drop = async ({ r, b }) => {
    if (!(await confirm({ title: `¿Eliminar ${b.name}?`, text: b.remote ? `Se elimina del remoto de ${r.name}, para todo el equipo.` : `Se elimina de ${r.name} en este ordenador.`, yes: 'Eliminar', danger: true }))) return;
    if (!b.remote && !b.merged && !(await confirm({ title: `${b.name} tiene commits que no están en ${branchOf(r)}`, text: b.upstream && !/ahead|gone/.test(b.track) ? 'Siguen en el remoto, así que se pueden recuperar.' : 'Si la eliminas se pierden.', yes: 'Eliminar igualmente', danger: true }))) return;
    await act(r, b.remote ? 'branch-delete-remote' : 'branch-delete', { name: b.name, force: !b.remote && !b.merged }, 'Branch eliminada');
  };
  const short = (b) => (b.remote ? b.name.split('/').slice(1).join('/') : b.name), there = (b) => (b.remote ? short(b) : b.upstream.split('/').slice(1).join('/')); // cómo se llama en el remoto
  return html`${l.bar}${l.empty ? l.none : html`<ul class="lrows gitb">${l.list.slice(0, 300).map((x) => { const { r, b } = x; return html`<li key=${x.id} class="lrow">
      <span class="lrow-ico" title=${KINDS[r.kind][0]}><${Icon} name=${KINDS[r.kind][1]} size=${17} /></span>
      <a class="lrow-main" href=${href('git', [r.id, 'branches'])}><b class="mono">${b.name}</b><small>${b.subject || 'Sin commits'}</small></a>
      <div class="lrow-meta"><${Tag} icon="repo">${r.name}<//>${b.current && html`<${Tag} kind="ok" icon="check">actual<//>`}${b.current && r.changes > 0 && html`<${Tag} kind="warn">${plural(r.changes, 'cambio')}<//>`}<${Num} t=${b.track} />${b.merged && html`<${Tag} title=${`Todo lo suyo está ya en ${branchOf(r)}`}>merge hecho<//>`}${!b.remote && !b.upstream && r.remote && html`<${Tag}>sin push<//>`}<small class="muted gitb-when" title=${`${b.author} · ${dateTime(b.at)}`}>${b.author ? `${b.author.split(' ')[0]}, ` : ''}${ago(b.at)}</small></div>
      <div class="lrow-act">${b.current ? (r.behind > 0 ? html`<${Btn} size="sm" icon="down" onClick=${() => act(r, 'pull', {}, 'Ya tienes lo último')}>Pull<//>` : r.remote && (r.ahead > 0 || !r.upstream) ? html`<${Btn} size="sm" icon="up" onClick=${() => act(r, 'push', {}, 'Push hecho')}>Push<//>` : html`<${Btn} size="sm" kind="ghost" href=${href('git', r.id)}>Cambios<//>`) : html`<${Btn} size="sm" onClick=${() => act(r, 'checkout', { name: b.name, remote: b.remote }, `${r.name} está ahora en ${short(b)}`)}>Checkout<//>`}
        <${Menu} title=${`Opciones de ${b.name}`} size="sm" items=${[
          { label: 'Nueva branch desde aquí', icon: 'plus', run: () => { void form({ title: 'Nueva branch', icon: 'branch', submit: 'Crear y cambiar', intro: html`Parte de <b>${b.name}</b>, en ${r.name}.`, fields: [NAME], onSubmit: async (v) => { await act(r, 'checkout', { name: v.name.trim(), create: true, from: b.name }, `${r.name} está ahora en ${v.name.trim()}`); } }); } },
          !b.current && { label: `Merge en ${branchOf(r)}`, icon: 'pr', run: () => act(r, 'merge', { name: b.name }, `Merge de ${b.name} hecho`) }, !b.current && { label: `Rebase de ${branchOf(r)} sobre ella`, icon: 'layers', run: () => act(r, 'rebase', { onto: b.name }, 'Rebase terminado') }, '-',
          !b.remote && r.remote && !b.current && { label: 'Push', icon: 'up', run: () => act(r, 'branch-push', { name: b.name }, 'Push hecho') }, !b.remote && b.upstream && !b.current && { label: 'Pull', icon: 'down', run: () => act(r, 'branch-pull', { name: b.name }, 'Ya tienes lo último') },
          ...(r.web && (b.remote || b.upstream) ? [{ label: 'Ver en el remoto', icon: 'external', href: branchUrl(r.web, there(b)), target: '_blank' }, !b.merged && !/^(main|master)$/.test(there(b)) && { label: 'Abrir una pull request', icon: 'pr', href: pullUrl(r.web, there(b)), target: '_blank' }] : []), { label: 'Ver el historial', icon: 'history', href: href('git', [r.id, 'log']) },
          !b.remote && { label: 'Cambiar el nombre', icon: 'edit', run: () => { void form({ title: 'Cambiar el nombre', icon: 'edit', fields: [{ ...NAME, value: b.name }], onSubmit: async (v) => { await act(r, 'branch-rename', { from: b.name, to: v.name.trim() }, 'Nombre cambiado'); } }); } },
          !b.current && '-', !b.current && { label: b.remote ? 'Eliminar del remoto' : 'Eliminar', icon: 'trash', danger: true, run: () => drop(x) }]} /></div></li>`; })}</ul>${l.list.length > 300 && html`<p class="muted small">Se ven las 300 primeras: busca o filtra para encontrar las demás.</p>`}`}`;
}

function RepoList({ p, repos, act }) {
  const l = useList('git-repos', repos, { views: true, text: (r) => [r.name, r.path, r.branch, r.web], placeholder: 'Buscar un repositorio…', noun: ['repositorio', 'repositorios'],
    filters: [kindFilter, { id: 'state', name: 'Estado', of: stateOf, order: Object.keys(STATE), label: (s) => STATE[s] }], sorts: [{ id: 'kind', name: 'Por tipo', cmp: (a, b) => Object.keys(KINDS).indexOf(a.kind) - Object.keys(KINDS).indexOf(b.kind) || byName()(a, b) }, { id: 'name', name: 'Nombre', cmp: byName() }, { id: 'changes', name: 'Más cambios', cmp: (a, b) => (b.changes || 0) - (a.changes || 0) }, { id: 'recent', name: 'Commit más reciente', cmp: byDate((r) => r.branches.find((b) => b.current)?.at) }] });
  const tags = (r) => html`${r.error ? html`<${Tag} kind="error">no se puede leer<//>` : html`${r.operation && html`<${Tag} kind="error">${OP[r.operation]} a medias<//>`}${r.conflicts > 0 && html`<${Tag} kind="error">${plural(r.conflicts, 'conflicto')}<//>`}${r.changes > 0 && html`<${Tag} kind="warn" icon="edit">${plural(r.changes, 'cambio')}<//>`}<${Num} t=${[r.ahead && `ahead ${r.ahead}`, r.behind && `behind ${r.behind}`].filter(Boolean).join(', ')} />${!r.remote ? html`<${Tag}>sin remoto<//>` : !r.upstream ? html`<${Tag}>sin push<//>` : !r.changes && !r.ahead && !r.behind && html`<${Tag} kind="ok" icon="check">al día<//>`}`}`;
  const swap = (r) => html`<${Menu} icon="branch" size="sm" class="mono" label=${branchOf(r)} align="start" title="Cambiar de branch" items=${() => [...r.branches.filter((b) => !b.remote).slice(0, 25).map((b) => ({ label: b.name, hint: b.current ? null : b.when, icon: 'branch', checked: b.current, disabled: b.current, run: () => act(r, 'checkout', { name: b.name }, `${r.name} está ahora en ${b.name}`) })), '-', { label: 'Nueva branch', icon: 'plus', run: () => newBranch((a, b, ok) => act(r, a, b, ok), r.branch) }]} />`;
  const acts = (r) => html`${r.behind > 0 && html`<${Btn} size="sm" icon="down" onClick=${() => act(r, 'pull', {}, 'Ya tienes lo último')}>Pull<//>`}${r.remote && (r.ahead > 0 || !r.upstream) && html`<${Btn} size="sm" icon="up" onClick=${() => act(r, 'push', {}, 'Push hecho')}>Push<//>`}
    <${Menu} size="sm" title=${`Opciones de ${r.name}`} items=${[{ label: 'Historial', icon: 'history', href: href('git', [r.id, 'log']) }, { label: 'Branches', icon: 'branch', href: href('git', [r.id, 'branches']) }, { label: 'Stash', icon: 'download', hint: r.stashes ? String(r.stashes) : null, href: href('git', [r.id, 'stash']) }, '-', { label: 'Fetch', icon: 'refresh', disabled: !r.remote, run: () => act(r, 'fetch', {}, 'Comprobado') }, r.web && { label: 'Abrir en su web', icon: /github\.com/.test(r.web) ? 'github' : 'external', href: r.web, target: '_blank' }, { label: 'Terminal aquí', icon: 'terminal', run: () => newTerminal({ dir: r.path, workspace: p.ws }) }, { label: 'Abrir la carpeta', icon: 'folderOpen', run: () => openFolder(r.path) }]} />`;
  const face = (r) => html`<span class="page-icon"><${Icon} name=${KINDS[r.kind][1]} size=${18} /></span>`, last = (r) => { const b = r.branches.find((x) => x.current); return b ? html`${b.subject} · ${ago(b.at)}` : 'Sin commits todavía'; };
  return html`${l.bar}${l.empty ? l.none : l.view === 'rows' ? html`<ul class="lrows gitb">${l.list.map((r) => html`<li key=${r.id} class="lrow"><span class="lrow-ico"><${Icon} name=${KINDS[r.kind][1]} size=${17} /></span><a class="lrow-main" href=${href('git', r.id)}><b>${r.name}</b><small>${r.error || last(r)}</small></a><div class="lrow-meta">${tags(r)}${!r.error && swap(r)}</div><div class="lrow-act">${acts(r)}</div></li>`)}</ul>`
    : html`<div class="git-cards">${l.list.map((r) => html`<article key=${r.id} class="card app-card"><header>${face(r)}<div class="grow"><h2><a href=${href('git', r.id)}>${r.name}</a></h2><small class="mono">${r.path === '.' ? 'Raíz del proyecto' : r.path}</small></div></header>
      <div class="facts">${!r.error && swap(r)}${tags(r)}</div><p class="muted small git-last">${r.error || last(r)}</p>
      <footer><${Btn} size="sm" kind=${r.changes ? 'primary' : ''} href=${href('git', r.id)}>${r.changes ? 'Ver los cambios' : 'Abrir'}<//><span class="grow" />${acts(r)}</footer></article>`)}</div>`}`;
}
