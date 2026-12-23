// Las contraseñas personales: crear la caja, abrirla con la clave maestra, buscar, copiar y editar.
// El testigo con el que se abrió vive solo en la memoria de esta pestaña: al recargarla hay que volver a poner la clave.
import { html, ago, copy, dateTime, plural, store, useEffect, useState } from './lib.js';
import { request } from './api.js';
import { Icon } from './icons.js';
import { Btn, Card, Dialog, Empty, Field, Menu, Note, Skeleton, Switch, Tag, attempt, confirm, form, open, toast } from './ui.js';
import { Row, byDate, byName, useList } from './list.js';

const box = store({ state: null, token: null, items: null });
const api = async (method, path = '', body) => {
  try { return await request(method, `/api/hub/vault${path}`, body, box.get().token ? { 'x-neco-vault': box.get().token } : {}); } catch (e) { if (e.code === 'vault-locked') box.set({ token: null, items: null }); throw e; }
};
const loadState = async () => { const state = await api('GET'); box.set(state.open ? { state } : { state, token: null, items: null }); return state; };
const loadItems = async () => box.set({ items: await api('GET', '/items') });
const enter = async (r) => { box.set({ token: r.token }); await loadState(); await loadItems(); };
export const lock = async () => { await attempt(() => api('POST', '/lock')); box.set({ token: null, items: null }); closeAll(); };
let closeAll = () => {};

/* ---------- cómo de buena es ---------- */
/** Bits de una contraseña al azar con esos caracteres; las repeticiones no suman. Orienta, no mide. */
function strength(p) {
  if (!p) return null;
  const pool = [[/[a-z]/, 26], [/[A-Z]/, 26], [/\d/, 10], [/[^\w\s]|_/, 30], [/\s/, 1]].reduce((n, [r, k]) => n + (r.test(p) ? k : 0), 0);
  const bits = Math.log2(Math.max(2, pool)) * Math.min(p.length, new Set(p).size * 2);
  return bits < 45 ? { n: 1, text: 'Débil', kind: 'error' } : bits < 65 ? { n: 2, text: 'Regular', kind: 'warn' } : bits < 90 ? { n: 3, text: 'Buena', kind: 'ok' } : { n: 4, text: 'Muy buena', kind: 'ok' };
}
const Meter = ({ value }) => { const s = strength(value); return html`<div class="meter" role="status">${[1, 2, 3, 4].map((i) => html`<i key=${i} class=${s && i <= s.n ? s.kind : ''} />`)}<small>${s ? s.text : 'Escribe una'}</small></div>`; };

const SETS = { lower: 'abcdefghijkmnpqrstuvwxyz', upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ', digits: '23456789', symbols: '!@#$%&*+-_=?.:' };
/** Un entero al azar sin sesgo. */
const pick = (n) => { const max = Math.floor(2 ** 32 / n) * n, b = new Uint32Array(1); do crypto.getRandomValues(b); while (b[0] >= max); return b[0] % n; };
export function generate({ length = 20, upper = true, digits = true, symbols = true } = {}) {
  const sets = ['lower', upper && 'upper', digits && 'digits', symbols && 'symbols'].filter(Boolean).map((k) => SETS[k]), all = sets.join('');
  const out = [...sets.map((s) => s[pick(s.length)]), ...Array.from({ length: length - sets.length }, () => all[pick(all.length)])];
  for (let i = out.length - 1; i > 0; i--) { const j = pick(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}

/* ---------- crear y abrir ---------- */
const Secret = ({ label, value, set, hint, auto = 'off', focus }) => { const [see, setSee] = useState(false); return html`<div class="field"><label class="label">${label}</label><div class="with-end"><input type=${see ? 'text' : 'password'} class="mono" value=${value} aria-label=${label} autocomplete=${auto} spellcheck=${false} autofocus=${focus} onInput=${(e) => set(e.target.value)} /><button type="button" class="icon-btn sm" aria-label=${see ? 'Ocultar' : 'Ver'} title=${see ? 'Ocultar' : 'Ver'} onClick=${() => setSee(!see)}><${Icon} name=${see ? 'eyeOff' : 'eye'} size=${15} /></button></div>${hint && html`<small>${hint}</small>`}</div>`; };
async function restore() {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  const data = await file.text();
  await form({ title: 'Recuperar una copia', icon: 'upload', intro: box.get().token ? 'Sustituye a las contraseñas de ahora, que se guardan aparte por si acaso.' : 'Se abre con la clave maestra que tenía cuando se hizo.', submit: 'Recuperar', fields: [{ name: 'master', label: 'Clave maestra de la copia', type: 'password', required: true }], onSubmit: async (v) => { await enter(await api('POST', '/restore', { data, master: v.master })); toast('Copia recuperada'); } });
}
const pickFile = (accept) => new Promise((resolve) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => resolve(i.files[0]); i.oncancel = () => resolve(null); i.click(); });

function Create() {
  const [a, setA] = useState(''), [b, setB] = useState(''), [ok, setOk] = useState(false), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const send = async (e) => { e.preventDefault(); if (a !== b) { setError('Las dos claves no coinciden'); return; } setBusy(true); try { await enter(await api('POST', '/create', { master: a })); } catch (x) { setError(x.message); } setBusy(false); };
  return html`<${Card} class="vault-gate" icon="lock" title="Crea tu caja de contraseñas" desc="Solo se abre con una clave maestra, que eliges ahora y no se guarda en ningún sitio.">
    <form onSubmit=${send}><${Secret} label="Clave maestra" value=${a} set=${(v) => { setA(v); setError(null); }} auto="new-password" focus hint="Al menos 10 caracteres. Una frase de cuatro o cinco palabras es larga y se recuerda bien." /><${Meter} value=${a} />
      <${Secret} label="Repítela" value=${b} set=${(v) => { setB(v); setError(null); }} auto="new-password" />
      <div class="field check"><${Switch} checked=${ok} onChange=${setOk} label="Entiendo que si la olvido no se puede recuperar" /><div><label onClick=${() => setOk(!ok)}>Entiendo que, si la olvido, nadie puede recuperar lo que haya dentro</label></div></div>
      ${error && html`<${Note} kind="error">${error}<//>`}
      <div class="actions"><${Btn} type="submit" kind="primary" icon="lock" busy=${busy} disabled=${!ok || a.length < 10 || !b}>Crear la caja<//><${Btn} kind="ghost" icon="upload" onClick=${restore}>Recuperar una copia<//></div></form>
  <//>`;
}
function Unlock() {
  const [v, setV] = useState(''), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const send = async (e) => { e.preventDefault(); if (!v || busy) return; setBusy(true); try { await enter(await api('POST', '/open', { master: v })); } catch (x) { setError(x.message); setV(''); } setBusy(false); };
  return html`<${Card} class="vault-gate" icon="lock" title="Bloqueadas" desc="Escribe tu clave maestra para abrirlas.">
    <form onSubmit=${send}><${Secret} label="Clave maestra" value=${v} set=${(x) => { setV(x); setError(null); }} auto="current-password" focus />${error && html`<${Note} kind="error">${error}<//>`}
      <div class="actions"><${Btn} type="submit" kind="primary" icon="key" busy=${busy} disabled=${!v}>Abrir<//></div></form>
  <//>`;
}

/* ---------- una contraseña ---------- */
const web = (u) => (/^https?:\/\//i.test(u) ? u : u ? `https://${u}` : '');
const host = (u) => { try { return new URL(web(u)).host.replace(/^www\./, ''); } catch { return u; } };
const secretOf = (id) => api('GET', `/items/${id}`);
const copied = (what) => toast(`${what}: en el portapapeles`);
const copyPassword = (x) => attempt(async () => { await copy((await secretOf(x.id)).password); copied('Contraseña copiada'); });
const copyCode = (x) => attempt(async () => { const c = await api('GET', `/items/${x.id}/code`); await copy(c.code); copied(`Código copiado, vale ${c.left} s más`); });

function Code({ id }) {
  const [c, setC] = useState(null);
  useEffect(() => { let t, on = true; const tick = async () => { const r = await api('GET', `/items/${id}/code`).catch(() => null); if (!on || !r) return; setC(r); t = setTimeout(tick, r.left * 1000 + 200); }; void tick(); return () => { on = false; clearTimeout(t); }; }, [id]);
  useEffect(() => { if (!c) return; const t = setInterval(() => setC((x) => x && { ...x, left: Math.max(0, x.left - 1) }), 1000); return () => clearInterval(t); }, [c?.code]);
  return c && html`<div class="vault-line"><small>Código en dos pasos</small><b class="mono vault-code">${c.code.replace(/^(.{3,4})(.+)$/, '$1 $2')}</b><span class="muted small">${c.left} s</span><${Btn} size="sm" icon="copy" onClick=${async () => { await copy(c.code); copied('Código copiado'); }}>Copiar<//></div>`;
}
function Item({ id, close, editing, preset }) {
  const [x, setX] = useState(id ? null : { name: '', url: '', user: '', password: generate(), notes: '', totp: '', tags: [], fav: false, history: [], ...preset }), [edit, setEdit] = useState(!id || editing), [see, setSee] = useState(!id), [v, setV] = useState({}), [error, setError] = useState(null), [busy, setBusy] = useState(false), [gen, setGen] = useState({ length: 20, upper: true, digits: true, symbols: true });
  useEffect(() => { if (id) void attempt(async () => setX(await secretOf(id))).then((ok) => { if (ok === undefined && !box.get().token) close(); }); }, [id]);
  useEffect(() => { closeAll = close; if (!id) document.querySelector('dialog.side input[name=name]')?.focus(); return () => { closeAll = () => {}; }; }, []);
  if (!x) return html`<${Dialog} title="Contraseña" icon="lock" side width=${480} onClose=${close}><${Skeleton} rows=${3} /><//>`;
  const cur = { ...x, ...v }, set = (k) => (val) => { setError(null); setV((o) => ({ ...o, [k]: val })); }, roll = (g) => { setGen(g); setSee(true); set('password')(generate(g)); };
  const save = async (e) => { e?.preventDefault(); setBusy(true); try { await api('POST', '/items', { ...(id ? { id } : {}), ...cur, history: undefined, tags: typeof cur.tags === 'string' ? cur.tags.split(',') : cur.tags }); await loadItems(); toast('Guardada'); close(true); } catch (err) { setError(err.message); setBusy(false); } };
  const leave = async () => { if (edit && Object.keys(v).length && !(await confirm({ title: '¿Salir sin guardar?', yes: 'Salir', danger: true }))) return; close(); };
  const drop = async () => { if (await confirm({ title: `¿Borrar «${x.name}»?`, text: 'No se puede deshacer, salvo que tengas una copia.', yes: 'Borrar', danger: true }) && await attempt(async () => { await api('POST', '/items/remove', { ids: [id] }); await loadItems(); return true; }, 'Borrada')) close(true); };
  if (!edit) return html`<${Dialog} title=${x.name} icon="lock" side width=${480} onClose=${close} foot=${html`<${Btn} kind="ghost" icon="trash" onClick=${drop}>Borrar<//><span class="grow" /><${Btn} kind="primary" icon="edit" onClick=${() => setEdit(true)}>Editar<//>`}>
    ${x.url && html`<div class="vault-line"><small>Web</small><a class="grow" href=${web(x.url)} target="_blank" rel="noopener noreferrer">${host(x.url)}</a><${Btn} size="sm" icon="external" href=${web(x.url)} target="_blank">Abrir<//></div>`}
    ${x.user && html`<div class="vault-line"><small>Usuario</small><b class="grow mono">${x.user}</b><${Btn} size="sm" icon="copy" onClick=${async () => { await copy(x.user); copied('Usuario copiado'); }}>Copiar<//></div>`}
    ${x.password && html`<div class="vault-line"><small>Contraseña</small><b class="grow mono">${see ? x.password : '••••••••••••'}</b><${Btn} size="sm" kind="ghost" icon=${see ? 'eyeOff' : 'eye'} title=${see ? 'Ocultar' : 'Ver'} aria-label=${see ? 'Ocultar' : 'Ver'} onClick=${() => setSee(!see)} /><${Btn} size="sm" icon="copy" onClick=${async () => { await copy(x.password); copied('Contraseña copiada'); }}>Copiar<//></div><${Meter} value=${x.password} />`}
    ${x.totp && html`<${Code} id=${id} />`}
    ${x.notes && html`<div class="vault-notes"><small>Notas</small><p>${x.notes}</p></div>`}
    ${x.tags?.length > 0 && html`<div class="actions">${x.tags.map((t) => html`<${Tag} key=${t} icon="tag">${t}<//>`)}</div>`}
    <p class="muted small">Creada el ${dateTime(x.created)}${x.changed ? ` · contraseña de ${ago(x.changed)}` : ''}</p>
    ${x.history.length > 0 && html`<details><summary>Contraseñas anteriores (${x.history.length})</summary><ul class="rows">${x.history.map((h) => html`<li key=${h.until}><code class="grow">${see ? h.password : '••••••••'}</code><small class="muted">hasta ${dateTime(h.until)}</small><${Btn} size="sm" kind="ghost" icon="copy" title="Copiar" aria-label="Copiar" onClick=${async () => { await copy(h.password); copied('Contraseña copiada'); }} /></li>`)}</ul></details>`}
  <//>`;
  return html`<${Dialog} title=${id ? `Editar ${x.name}` : 'Nueva contraseña'} icon="lock" side width=${480} onClose=${leave} foot=${html`<${Btn} kind="ghost" onClick=${leave}>Cancelar<//><span class="grow" /><${Btn} kind="primary" icon="check" busy=${busy} onClick=${save}>Guardar<//>`}>
    <form onSubmit=${save}>
      <${Field} f=${{ name: 'name', label: 'Nombre', placeholder: 'Correo, banco, foro…', required: true }} value=${cur.name} set=${set('name')} />
      <${Field} f=${{ name: 'url', label: 'Web', placeholder: 'https://', mono: true }} value=${cur.url} set=${set('url')} />
      <${Field} f=${{ name: 'user', label: 'Usuario o correo', mono: true }} value=${cur.user} set=${set('user')} />
      <${Field} f=${{ name: 'password', label: 'Contraseña', type: see ? 'text' : 'password', autocomplete: 'new-password', mono: true, optional: false, end: () => html`<button type="button" class="icon-btn sm" title=${see ? 'Ocultar' : 'Ver'} aria-label=${see ? 'Ocultar' : 'Ver'} onClick=${() => setSee(!see)}><${Icon} name=${see ? 'eyeOff' : 'eye'} size=${15} /></button>` }} value=${cur.password} set=${set('password')} />
      <${Meter} value=${cur.password} />
      <fieldset class="vault-gen"><legend>Generar una</legend><label>${gen.length} caracteres <input type="range" min="10" max="64" value=${gen.length} onInput=${(e) => roll({ ...gen, length: Number(e.target.value) })} /></label>
        ${[['upper', 'Mayúsculas'], ['digits', 'Números'], ['symbols', 'Símbolos']].map(([k, n]) => html`<label key=${k}><input type="checkbox" checked=${gen[k]} onChange=${() => roll({ ...gen, [k]: !gen[k] })} /> ${n}</label>`)}<${Btn} size="sm" icon="refresh" onClick=${() => roll(gen)}>Otra<//></fieldset>
      <${Field} f=${{ name: 'totp', label: 'Verificación en dos pasos', mono: true, placeholder: 'La clave o el enlace otpauth://', hint: 'Lo que hay detrás del QR: con ella salen aquí los códigos. Guardarlos junto a la contraseña es cómodo, pero es un solo sitio que proteger.' }} value=${cur.totp} set=${set('totp')} />
      <${Field} f=${{ name: 'tags', label: 'Etiquetas', placeholder: 'personal, trabajo', hint: 'Separadas por comas' }} value=${Array.isArray(cur.tags) ? cur.tags.join(', ') : cur.tags} set=${set('tags')} />
      <${Field} f=${{ name: 'notes', label: 'Notas', type: 'textarea', rows: 3 }} value=${cur.notes} set=${set('notes')} />
      <${Field} f=${{ name: 'fav', label: 'Favorita', type: 'checkbox' }} value=${cur.fav} set=${set('fav')} />
      <input type="submit" hidden />
    </form>
    ${error && html`<${Note} kind="error">${error}<//>`}
  <//>`;
}
const show = (id, o = {}) => { void open(Item, { id, ...o }); };

/* ---------- todas ---------- */
const importCsv = () => attempt(async () => {
  const f = await pickFile('.csv,text/csv');
  if (!f) return;
  const r = await api('POST', '/import', { csv: await f.text() });
  await loadItems();
  toast(`${plural(r.added, 'contraseña importada', 'contraseñas importadas')}${r.skipped ? ` y ${r.skipped} que ya estaban` : ''}. Borra ahora el CSV: tiene tus contraseñas sin cifrar`);
});
const backup = () => attempt(async () => { const b = await api('POST', '/backup'); const a = document.createElement('a'); a.href = `data:application/json;charset=utf-8,${encodeURIComponent(b.data)}`; a.download = b.name; a.click(); }, 'Copia descargada. Va cifrada: se abre con tu clave maestra de ahora');
const master = () => form({ title: 'Cambiar la clave maestra', icon: 'key', fields: [{ name: 'old', label: 'La de ahora', type: 'password', required: true }, { name: 'master', label: 'La nueva', type: 'password', required: true, autocomplete: 'new-password', hint: 'Al menos 10 caracteres' }, { name: 'again', label: 'Repite la nueva', type: 'password', required: true, autocomplete: 'new-password' }], onSubmit: async (v) => { if (v.master !== v.again) throw new Error('Las dos claves nuevas no coinciden'); await api('POST', '/master', v); toast('Clave maestra cambiada. Las copias anteriores siguen con la de antes'); } });
const minutes = (now) => form({ title: 'Bloquear sola', icon: 'clock', fields: [{ name: 'minutes', label: 'Tras este tiempo sin usarla', type: 'select', value: String(now), options: [1, 5, 10, 15, 30, 60, 120].map((n) => ({ value: String(n), label: n < 60 ? plural(n, 'minuto') : plural(n / 60, 'hora') })) }], onSubmit: async (v) => { await api('POST', '/minutes', v); await loadState(); toast('Guardado'); } });
const STATE = { weak: ['Débiles', 'alert'], reused: ['Repetidas', 'copy'], old: ['Con más de un año', 'clock'], totp: ['Con dos pasos', 'shield'], fav: ['Favoritas', 'star'] };
const statesOf = (x) => [x.weak && 'weak', x.reused && 'reused', x.old && 'old', x.hasTotp && 'totp', x.fav && 'fav'].filter(Boolean);

function Open({ items, state }) {
  const l = useList('contrasenas', items, { views: true, view0: 'rows', text: (x) => [x.name, x.url, x.user, ...(x.tags || [])], placeholder: 'Buscar por nombre, web o usuario…', noun: ['contraseña', 'contraseñas'],
    filters: [{ id: 'state', name: 'Estado', of: statesOf, label: (s) => STATE[s][0], icon: (s) => STATE[s][1] }, { id: 'tag', name: 'Etiqueta', of: (x) => x.tags, icon: () => 'tag' }],
    sorts: [{ id: 'name', name: 'Nombre', cmp: (a, b) => Number(b.fav) - Number(a.fav) || byName()(a, b) }, { id: 'recent', name: 'Cambiadas hace poco', cmp: byDate((x) => x.updated) }, { id: 'oldest', name: 'Las más antiguas', cmp: (a, b) => byDate((x) => x.changed || x.created)(b, a) }] });
  const bad = items.filter((x) => x.weak || x.reused);
  const tags = (x) => html`${x.weak && html`<${Tag} kind="error">débil<//>`}${x.reused && html`<${Tag} kind="warn">repetida<//>`}${x.hasTotp && html`<${Tag} icon="shield">2FA<//>`}`;
  const acts = (x) => html`${x.user && html`<${Btn} size="sm" kind="ghost" icon="user" title="Copiar el usuario" aria-label=${`Copiar el usuario de ${x.name}`} onClick=${async () => { await copy(x.user); copied('Usuario copiado'); }} />`}${x.hasPassword && html`<${Btn} size="sm" kind="ghost" icon="copy" title="Copiar la contraseña" aria-label=${`Copiar la contraseña de ${x.name}`} onClick=${() => copyPassword(x)} />`}${x.hasTotp && html`<${Btn} size="sm" kind="ghost" icon="shield" title="Copiar el código en dos pasos" aria-label=${`Copiar el código de ${x.name}`} onClick=${() => copyCode(x)} />`}${x.url && html`<${Btn} size="sm" kind="ghost" icon="external" title=${`Abrir ${host(x.url)}`} aria-label=${`Abrir ${x.name}`} href=${web(x.url)} target="_blank" />`}`;
  const face = (x) => html`<span class="vault-face" aria-hidden="true">${(x.name || '?').slice(0, 1).toUpperCase()}</span>`;
  return html`<div class="stack">
    <div class="actions"><${Btn} kind="primary" icon="plus" onClick=${() => show(null)}>Nueva contraseña<//><${Btn} icon="lock" onClick=${lock}>Bloquear<//><small class="muted">Se bloquean solas tras ${plural(state.minutes, 'minuto')} sin usarlas</small><span class="grow" />
      <${Menu} title="Más opciones" items=${[{ label: 'Importar un CSV', hint: 'De Chrome, Edge, Firefox, Bitwarden…', icon: 'upload', run: importCsv }, { label: 'Descargar una copia cifrada', icon: 'download', run: backup }, { label: 'Recuperar una copia', icon: 'history', run: restore }, '-', { label: 'Cambiar la clave maestra', icon: 'key', run: master }, { label: 'Cuándo se bloquean', icon: 'clock', run: () => minutes(state.minutes) }]} /></div>
    ${bad.length > 0 && !l.filters.state && html`<${Note} kind="warn" title=${bad.length === 1 ? 'Hay una contraseña que conviene cambiar.' : `Hay ${bad.length} contraseñas que conviene cambiar.`} actions=${html`<${Btn} size="sm" onClick=${() => l.pick('state', bad.some((x) => x.reused) ? 'reused' : 'weak')}>Verlas<//>`}>Son fáciles de adivinar o se usan en más de un sitio.<//>`}
    ${!items.length ? html`<${Empty} icon="lock" title="La caja está vacía" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => show(null)}>Guardar la primera<//><${Btn} icon="upload" onClick=${importCsv}>Importar de tu navegador<//>`}>Guarda tus accesos personales o tráelos de otro gestor.<//>`
      : html`${l.bar}${l.empty ? l.none : l.view === 'rows' ? html`<ul class="lrows">${l.list.map((x) => html`<${Row} key=${x.id} mark=${face(x)} title=${html`${x.name}${x.fav && html` <${Icon} name="star" size=${12} class="accent" />`}`} text=${[x.user, host(x.url)].filter(Boolean).join(' · ') || 'Sin usuario'} onClick=${() => show(x.id)} meta=${tags(x)} actions=${acts(x)} />`)}</ul>`
        : html`<div class="vault-cards">${l.list.map((x) => html`<article key=${x.id} class="card vault-card"><button type="button" class="vault-open" onClick=${() => show(x.id)}>${face(x)}<span><b>${x.name}</b><small>${x.user || host(x.url) || 'Sin usuario'}</small></span></button><div class="actions">${tags(x)}<span class="grow" />${acts(x)}</div></article>`)}</div>`}`}
  </div>`;
}

export function Vault() {
  const { state, token, items } = box.use(), [error, setError] = useState(null);
  useEffect(() => { const look = () => loadState().then(() => setError(null), (e) => setError(e.message)); void look(); if (box.get().token) void attempt(loadItems); const t = setInterval(() => { if (box.get().token) void look().then(() => { if (!box.get().token) closeAll(); }); }, 20000); return () => clearInterval(t); }, []);
  if (error) return html`<${Note} kind="error" title="No se ha podido abrir la caja.">${error}<//>`;
  if (!state) return html`<${Skeleton} rows=${1} height=${220} />`;
  if (!state.exists) return html`<${Create} />`;
  if (!token || !items) return html`<${Unlock} />`;
  return html`<${Open} items=${items} state=${state} />`;
}
