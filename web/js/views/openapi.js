// API: las especificaciones OpenAPI / Swagger del proyecto. Documentación navegable (operaciones por etiqueta,
// parámetros, cuerpos, respuestas y esquemas), «Probar» cada operación contra la API y un editor con avisos.
import { html, useEffect, useMemo, useRef, useState, ago, cx, plural, store$ } from '../lib.js';
import { Icon } from '../icons.js';
import { Btn, Empty, Loaded, Menu, PageHead, Tabs, Tag, attempt, confirm, form, toast, useLoad } from '../ui.js';
import { apps, href } from '../state.js';
import { Row, byDate, byName, useList } from '../list.js';
import { newTicket } from '../dialogs.js';
import { navigate } from '../router.js';
import { Markdown } from '../md.js';
import { CodeArea, goToLine } from '../codearea.js';
import { Tickets } from '../tickets.js';
import { OperationEdit, SchemaForm, editInfo, editTag } from './openapi-edit.js';

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'];
const resolve = (spec, ref) => String(ref).replace(/^#\//, '').split('/').reduce((o, k) => o?.[k.replace(/~1/g, '/').replace(/~0/g, '~')], spec);
const refName = (ref) => String(ref).split('/').pop();
const deref = (spec, x) => { let n = x, i = 0; while (n?.$ref && i++ < 20) n = resolve(spec, n.$ref); return n; };
const specHref = (path, mode) => href('openapi', path ? path.split('/').map(encodeURIComponent).join('/') : '', mode ? `modo=${mode}` : '');

/* ---------- esquemas ---------- */
function typeOf(spec, s) {
  if (!s) return 'cualquiera';
  if (s.$ref) return refName(s.$ref);
  if (s.enum) return `${s.type || ''} enum`.trim();
  if (s.type === 'array') return `${typeOf(spec, s.items)}[]`;
  if (s.oneOf || s.anyOf) return (s.oneOf || s.anyOf).map((x) => typeOf(spec, x)).join(' | ');
  if (s.allOf) return s.allOf.map((x) => typeOf(spec, x)).join(' & ');
  const t = Array.isArray(s.type) ? s.type.join(' | ') : s.type || (s.properties ? 'object' : 'cualquiera');
  return s.format ? `${t} (${s.format})` : t;
}
export function exampleOf(spec, s, depth = 0, seen = new Set()) {
  if (!s || depth > 6) return null;
  if (s.$ref) { if (seen.has(s.$ref)) return {}; return exampleOf(spec, resolve(spec, s.$ref), depth + 1, new Set([...seen, s.$ref])); }
  if (s.example !== undefined) return s.example;
  if (s.examples && Array.isArray(s.examples)) return s.examples[0];
  if (s.default !== undefined) return s.default;
  if (s.enum) return s.enum[0];
  if (s.allOf) return Object.assign({}, ...s.allOf.map((x) => exampleOf(spec, x, depth + 1, seen)).filter((x) => x && typeof x === 'object'));
  if (s.oneOf || s.anyOf) return exampleOf(spec, (s.oneOf || s.anyOf)[0], depth + 1, seen);
  const t = Array.isArray(s.type) ? s.type.find((x) => x !== 'null') : s.type;
  if (t === 'object' || s.properties) return Object.fromEntries(Object.entries(s.properties || {}).filter(([, v]) => !v.readOnly).map(([k, v]) => [k, exampleOf(spec, v, depth + 1, seen)]));
  if (t === 'array') return [exampleOf(spec, s.items, depth + 1, seen)];
  if (t === 'integer' || t === 'number') return s.minimum ?? 0;
  if (t === 'boolean') return true;
  if (t === 'string') return { 'date-time': new Date().toISOString(), date: new Date().toISOString().slice(0, 10), email: 'ana@ejemplo.com', uuid: '3fa85f64-5717-4562-b3fc-2c963f66afa6', uri: 'https://ejemplo.com' }[s.format] || 'texto';
  return null;
}

/** «por defecto 20 · mín. 1 · máx. 100 · patrón ^a» */
function limits(s) {
  if (!s || s.$ref) return '';
  const l = [];
  if (s.default !== undefined) l.push(`por defecto ${JSON.stringify(s.default)}`);
  if (s.minimum !== undefined) l.push(`mín. ${s.minimum}`);
  if (s.maximum !== undefined) l.push(`máx. ${s.maximum}`);
  if (s.minLength !== undefined) l.push(`${s.minLength}+ caracteres`);
  if (s.maxLength !== undefined) l.push(`hasta ${s.maxLength} caracteres`);
  if (s.pattern) l.push(`patrón ${s.pattern}`);
  return l.join(' · ');
}

function Schema({ spec, s, depth = 0, seen = [] }) {
  const [open, setOpen] = useState(depth < 1);
  if (!s) return html`<span class="muted">cualquiera</span>`;
  const ref = s.$ref, node = ref ? resolve(spec, ref) : s;
  if (ref && seen.includes(ref)) return html`<span class="oa-type">${refName(ref)} <small class="muted">(se repite)</small></span>`;
  const next = ref ? [...seen, ref] : seen;
  if (!node) return html`<span class="oa-bad">$ref roto: ${ref}</span>`;
  const props = node.properties ? Object.entries(node.properties) : null;
  const req = new Set(node.required || []);
  const kids = node.type === 'array' || node.items ? [['[ ]', node.items]] : null;
  const combo = node.allOf || node.oneOf || node.anyOf;
  const body = props || kids || combo;
  return html`<div class="oa-schema">
    <button type="button" class=${cx('oa-schema-head', !body && 'leaf')} disabled=${!body} aria-expanded=${body ? open : undefined} aria-label=${body ? `${open ? 'Plegar' : 'Ver'} los campos de ${typeOf(spec, s) || 'este esquema'}` : undefined} onClick=${() => body && setOpen(!open)}>
      ${body && html`<${Icon} name=${open ? 'down' : 'right'} size=${12} />`}<span class="oa-type">${typeOf(spec, s)}</span>
      ${node.enum && html`<span class="oa-enum">${node.enum.slice(0, 8).map((e) => html`<code key=${String(e)}>${JSON.stringify(e)}</code>`)}${node.enum.length > 8 && html`<small>+${node.enum.length - 8}</small>`}</span>`}
      ${node.nullable && html`<small class="muted">o null</small>`}
      ${limits(node) && html`<small class="muted">${limits(node)}</small>`}
    </button>
    ${node.description && depth === 0 && html`<div class="oa-desc"><${Markdown} text=${node.description} /></div>`}
    ${open && body && html`<ul class="oa-props">
      ${props && props.map(([k, v]) => { const dv = deref(spec, v); return html`<li key=${k}><div class="oa-prop"><code class="oa-name">${k}</code>${req.has(k) && html`<span class="oa-req" title="Obligatorio">*</span>`}${dv?.readOnly && html`<small class="muted">solo lectura</small>`}${dv?.deprecated && html`<small class="oa-dep">obsoleto</small>`}<${Schema} spec=${spec} s=${v} depth=${depth + 1} seen=${next} /></div>${dv?.description && html`<p class="oa-prop-desc">${dv.description}</p>`}</li>`; })}
      ${kids && html`<li><div class="oa-prop"><code class="oa-name">elementos</code><${Schema} spec=${spec} s=${node.items} depth=${depth + 1} seen=${next} /></div></li>`}
      ${combo && combo.map((x, i) => html`<li key=${i}><div class="oa-prop"><small class="muted">${node.allOf ? 'y' : node.oneOf ? 'uno de' : 'alguno de'}</small><${Schema} spec=${spec} s=${x} depth=${depth + 1} seen=${next} /></div></li>`)}
    </ul>`}
  </div>`;
}

/* ---------- una operación ---------- */
function Content({ spec, content }) {
  const types = Object.keys(content || {});
  const [type, setType] = useState(types[0]);
  if (!types.length) return null;
  const media = content[type] || {};
  const ex = media.example ?? (media.examples ? deref(spec, Object.values(media.examples)[0])?.value : undefined) ?? exampleOf(spec, media.schema);
  const [show, setShow] = useState('schema');
  return html`<div class="oa-content">
    <div class="oa-content-bar">${types.length > 1 ? html`<select value=${type} aria-label="Tipo de contenido" onChange=${(e) => setType(e.target.value)}>${types.map((t) => html`<option key=${t}>${t}</option>`)}</select>` : html`<code class="muted">${type}</code>`}
      <span class="grow" /><div class="seg">${[['schema', 'Esquema'], ['example', 'Ejemplo']].map(([id, n]) => html`<button key=${id} type="button" role="radio" aria-checked=${show === id} onClick=${() => setShow(id)}>${n}</button>`)}</div></div>
    ${show === 'schema' ? html`<${Schema} spec=${spec} s=${media.schema} />` : html`<pre class="oa-pre">${ex === undefined || ex === null ? 'Sin ejemplo' : typeof ex === 'string' ? ex : JSON.stringify(ex, null, 2)}</pre>`}
  </div>`;
}

function TryIt({ p, path: specPathRel, spec, method, route, op, params, base }) {
  const body = deref(spec, op.requestBody);
  const bodyType = body ? Object.keys(body.content || {})[0] : null;
  const [vals, setVals] = useState(() => Object.fromEntries(params.map((x) => [`${x.in}:${x.name}`, x.example ?? x.schema?.example ?? x.schema?.default ?? ''])));
  const [text, setText] = useState(() => { if (!bodyType) return ''; const ex = exampleOf(spec, body.content[bodyType]?.schema); return ex == null ? '' : typeof ex === 'string' ? ex : JSON.stringify(ex, null, 2); });
  const [auth, setAuth] = useState(() => sessionStorage.getItem('neco-oa-auth') || '');
  const [res, setRes] = useState(null), [busy, setBusy] = useState(false);
  const url = () => {
    let u = String(base || '').replace(/\/$/, '') + route.replace(/\{([^}]+)\}/g, (_, n) => encodeURIComponent(vals[`path:${n}`] ?? ''));
    const q = params.filter((x) => x.in === 'query' && vals[`query:${x.name}`] !== '' && vals[`query:${x.name}`] != null).map((x) => `${encodeURIComponent(x.name)}=${encodeURIComponent(vals[`query:${x.name}`])}`);
    return q.length ? `${u}?${q.join('&')}` : u;
  };
  const send = async () => {
    setBusy(true); setRes(null);
    const headers = Object.fromEntries(params.filter((x) => x.in === 'header' && vals[`header:${x.name}`]).map((x) => [x.name, vals[`header:${x.name}`]]));
    if (bodyType) headers['content-type'] = bodyType;
    if (auth.trim()) headers.authorization = /^(bearer|basic)\s/i.test(auth.trim()) ? auth.trim() : `Bearer ${auth.trim()}`;
    try { setRes(await p.api.post('/openapi/try', { spec: specPathRel, method, url: url(), headers, body: bodyType ? text : undefined })); }
    catch (e) { setRes({ error: e.message }); }
    setBusy(false);
  };
  const pretty = (b, h) => { if (/json/.test(h?.['content-type'] || '')) { try { return JSON.stringify(JSON.parse(b), null, 2); } catch { /* tal cual */ } } return b; };
  const needsAuth = (op.security ?? spec.security ?? []).length > 0;
  return html`<div class="oa-try">
    <div class="oa-try-url"><span class=${`oa-m m-${method}`}>${method.toUpperCase()}</span><code>${url() || route}</code></div>
    ${!base && html`<p class="oa-warn"><${Icon} name="alert" size=${14} />La especificación no tiene «servers»: añade uno (por ejemplo <code>http://localhost:3000</code>) para probarla.</p>`}
    ${params.length > 0 && html`<div class="oa-try-grid">${params.map((x) => html`<label key=${`${x.in}:${x.name}`} class="field"><span class="label">${x.name}${x.required && html`<span class="oa-req">*</span>`} <em>${x.in}</em></span>
      ${x.schema?.enum ? html`<select value=${vals[`${x.in}:${x.name}`]} onChange=${(e) => setVals({ ...vals, [`${x.in}:${x.name}`]: e.target.value })}><option value="">—</option>${x.schema.enum.map((e) => html`<option key=${e}>${e}</option>`)}</select>`
        : html`<input class="mono" value=${vals[`${x.in}:${x.name}`]} placeholder=${typeOf(spec, x.schema)} onInput=${(e) => setVals({ ...vals, [`${x.in}:${x.name}`]: e.target.value })} />`}</label>`)}</div>`}
    ${needsAuth && html`<label class="field"><span class="label">Autorización <em>se guarda solo en esta pestaña</em></span><input class="mono" type="password" autocomplete="off" value=${auth} placeholder="Token (se envía como Bearer) o «Basic …»" onInput=${(e) => { setAuth(e.target.value); sessionStorage.setItem('neco-oa-auth', e.target.value); }} /></label>`}
    ${bodyType && html`<label class="field"><span class="label">Cuerpo <em>${bodyType}</em></span><textarea class="mono oa-body" rows=${Math.min(14, Math.max(4, text.split('\n').length))} value=${text} spellcheck="false" onInput=${(e) => setText(e.target.value)} /></label>`}
    <div class="oa-try-foot"><${Btn} kind="primary" icon="play" busy=${busy} disabled=${!base} onClick=${send}>Enviar<//><small class="muted">Se envía desde Necodemicon (así no hay problemas de CORS). Solo a este ordenador o a los servidores de la especificación.</small></div>
    ${res && (res.error ? html`<p class="oa-bad" role="alert"><${Icon} name="alert" size=${14} />${res.error}</p>` : html`<div class="oa-res">
      <div class="oa-res-head"><span class=${cx('oa-code', `c${String(res.status)[0]}`)}>${res.status}</span><b>${res.statusText}</b><span class="grow" /><small class="muted">${res.ms} ms · ${res.size > 1024 ? `${(res.size / 1024).toFixed(1)} kB` : `${res.size} B`}${res.cut ? ' (recortado a 1 MB)' : ''}</small>
        <button type="button" class="icon-btn sm" title="Copiar la respuesta" onClick=${() => { navigator.clipboard?.writeText(res.body); toast('Copiada'); }}><${Icon} name="copy" size=${14} /></button></div>
      <details class="oa-res-h"><summary>Cabeceras (${Object.keys(res.headers).length})</summary><pre class="oa-pre">${Object.entries(res.headers).map(([k, v]) => `${k}: ${v}`).join('\n')}</pre></details>
      <pre class="oa-pre oa-res-body">${pretty(res.body, res.headers) || '(sin cuerpo)'}</pre></div>`)}
  </div>`;
}

function Operation({ p, specPathRel, spec, route, method, op, item, base, openId, setOpen, save }) {
  const id = `${method} ${route}`;
  const open = openId === id;
  const [tab, setTab] = useState('docs');
  useEffect(() => { if (!open) setTab('docs'); }, [open]);
  const params = [...(item.parameters || []), ...(op.parameters || [])].map((x) => deref(spec, x)).filter(Boolean).filter((x, i, a) => a.findIndex((y) => y.name === x.name && y.in === x.in) === i);
  const body = deref(spec, op.requestBody);
  const codes = Object.entries(op.responses || {});
  return html`<li class=${cx('oa-op', `m-${method}`, open && 'open', op.deprecated && 'dep')} id=${`op-${method}-${route}`}>
    <button type="button" class="oa-op-head" aria-expanded=${open} onClick=${() => setOpen(open ? null : id)}>
      <span class=${`oa-m m-${method}`}>${method.toUpperCase()}</span>
      <code class="oa-path">${route.split(/(\{[^}]+\})/).map((x, i) => (i % 2 ? html`<i key=${i}>${x}</i>` : x))}</code>
      <span class="oa-sum">${op.summary || ''}</span>
      ${op.deprecated && html`<${Tag} kind="warn">Obsoleta<//>`}
      ${(op.security ?? spec.security ?? []).length > 0 && html`<${Icon} name="lock" size=${13} class="muted" title="Necesita autorización" />`}
      <${Icon} name=${open ? 'up' : 'down'} size=${15} />
    </button>
    ${open && html`<div class="oa-op-body">
      <div class="seg oa-op-tabs">${[['docs', 'Documentación'], ['try', 'Probar'], save && ['edit', 'Editar']].filter(Boolean).map(([t, n]) => html`<button key=${t} type="button" role="radio" aria-checked=${tab === t} onClick=${() => setTab(t)}><${Icon} name=${t === 'try' ? 'play' : t === 'edit' ? 'edit' : 'docs'} size=${14} />${n}</button>`)}</div>
      ${tab === 'edit' ? html`<${OperationEdit} spec=${spec} route=${route} method=${method} op=${op} item=${item} save=${save} close=${(to) => { setTab('docs'); if (to) setOpen(to); }} />` : tab === 'try' ? html`<${TryIt} p=${p} path=${specPathRel} spec=${spec} method=${method} route=${route} op=${op} params=${params} base=${base} />` : html`
        ${op.description && html`<div class="oa-desc"><${Markdown} text=${op.description} /></div>`}
        ${op.operationId && html`<p class="oa-opid"><small class="muted">operationId</small> <code>${op.operationId}</code></p>`}
        ${params.length > 0 && html`<section><h4>Parámetros</h4><table class="oa-params"><tbody>${params.map((x) => html`<tr key=${`${x.in}:${x.name}`}><td><code class="oa-name">${x.name}</code>${x.required && html`<span class="oa-req" title="Obligatorio">*</span>`}<div><small class="muted">${x.in}</small></div></td><td><span class="oa-type">${typeOf(spec, x.schema || x)}</span>${limits(x.schema) && html` <small class="muted">${limits(x.schema)}</small>`}${x.schema?.enum && html`<span class="oa-enum">${x.schema.enum.map((e) => html`<code key=${String(e)}>${JSON.stringify(e)}</code>`)}</span>`}${x.description && html`<p class="oa-prop-desc">${x.description}</p>`}</td></tr>`)}</tbody></table></section>`}
        ${body && html`<section><h4>Cuerpo de la petición ${body.required && html`<span class="oa-req">*</span>`}</h4>${body.description && html`<p class="oa-prop-desc">${body.description}</p>`}<${Content} spec=${spec} content=${body.content} /></section>`}
        <section><h4>Respuestas</h4><div class="oa-resps">${codes.map(([code, r0]) => { const r = deref(spec, r0) || {}; return html`<details key=${code} class="oa-resp" open=${codes.length < 3 && /^2/.test(code)}><summary><span class=${cx('oa-code', `c${code[0]}`)}>${code}</span>${r.description || ''}</summary>${r.content ? html`<${Content} spec=${spec} content=${r.content} />` : html`<p class="muted oa-prop-desc">Sin cuerpo.</p>`}</details>`; })}</div></section>`}
    </div>`}
  </li>`;
}

/* ---------- la documentación ---------- */
function Docs({ p, path: rel, spec, issues, save }) {
  const [adding, setAdding] = useState(null), [schema, setSchema] = useState(null); // adding: null o { tag }; schema: null, '' (nuevo) o su nombre
  const [method, setMethod] = useState(''), [order, setOrder] = useState('');
  const [q, setQ] = useState(''), [openId, setOpen] = useState(null);
  const servers = (spec.servers || []).map((s) => ({ ...s, url: String(s.url).replace(/\{([^}]+)\}/g, (_, n) => s.variables?.[n]?.default ?? n) }));
  if (!servers.length && spec.host) servers.push({ url: `${(spec.schemes || ['http'])[0]}://${spec.host}${spec.basePath || ''}` });
  const [base, setBase] = useState(() => store$.get(`neco-oa-base-${rel}`) || servers[0]?.url || '');
  useEffect(() => { if (base) store$.set(`neco-oa-base-${rel}`, base); }, [base]);
  const ops = useMemo(() => Object.entries(spec.paths || {}).flatMap(([route, item]) => METHODS.filter((m) => item?.[m]).map((m) => ({ route, method: m, op: item[m], item }))), [spec]);
  const shown = ops.filter(({ method: m, op }) => !method || (method === 'deprecated' ? op.deprecated : m === method)).filter(({ route, method, op }) => !q || `${method} ${route} ${op.summary || ''} ${op.operationId || ''} ${(op.tags || []).join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  const tagOrder = [...(spec.tags || []).map((t) => t.name), ...new Set(ops.flatMap((o) => o.op.tags || []))].filter((t, i, a) => a.indexOf(t) === i);
  if (order) shown.sort((a, b) => (order === 'method' ? METHODS.indexOf(a.method) - METHODS.indexOf(b.method) : 0) || a.route.localeCompare(b.route) || METHODS.indexOf(a.method) - METHODS.indexOf(b.method));
  const groups = [...tagOrder.map((t) => [t, shown.filter((o) => (o.op.tags || []).includes(t))]), ['Sin etiqueta', shown.filter((o) => !(o.op.tags || []).length)]].filter(([, l]) => l.length);
  const schemas = Object.entries(spec.components?.schemas || spec.definitions || {});
  const errs = issues.filter((i) => i.level === 'error').length, warns = issues.filter((i) => i.level === 'warning').length;
  return html`<div class="oa-docs">
    <header class="oa-info">
      <div class="oa-info-top"><h2>${spec.info?.title || 'Sin título'}</h2><${Tag}>${spec.info?.version || '¿versión?'}<//><${Tag} kind="accent">${spec.openapi ? `OpenAPI ${spec.openapi}` : `Swagger ${spec.swagger}`}<//>
        ${errs + warns > 0 && html`<a class=${cx('oa-issues-chip', errs ? 'err' : 'warn')} href=${specHref(rel, 'editar')}><${Icon} name="alert" size=${13} />${errs ? plural(errs, 'error', 'errores') : ''}${errs && warns ? ' · ' : ''}${warns ? plural(warns, 'aviso') : ''}</a>`}
        ${save && html`<span class="grow" /><${Btn} size="sm" icon="edit" onClick=${() => editInfo(spec, save)}>Editar información<//>`}</div>
      ${spec.info?.description && html`<div class="oa-desc"><${Markdown} text=${spec.info.description} /></div>`}
      <div class="oa-meta">${spec.info?.contact?.email && html`<a href=${`mailto:${spec.info.contact.email}`}><${Icon} name="chat" size=${13} />${spec.info.contact.name || spec.info.contact.email}</a>`}${spec.info?.license?.name && html`<span><${Icon} name="scale" size=${13} />${spec.info.license.name}</span>`}${spec.externalDocs?.url && html`<a href=${spec.externalDocs.url} target="_blank" rel="noopener noreferrer"><${Icon} name="external" size=${13} />${spec.externalDocs.description || 'Más documentación'}</a>`}</div>
    </header>
    <div class="oa-bar">
      <label class="search"><${Icon} name="search" size=${14} /><input type="search" value=${q} placeholder="Buscar operaciones" aria-label="Buscar operaciones" onInput=${(e) => setQ(e.target.value)} /></label>
      <select value=${method} aria-label="Filtrar por método" onChange=${(e) => setMethod(e.target.value)}><option value="">Todos los métodos</option>${METHODS.filter((m) => ops.some((o) => o.method === m)).map((m) => html`<option key=${m} value=${m}>${m.toUpperCase()}</option>`)}${ops.some((o) => o.op.deprecated) && html`<option value="deprecated">Obsoletas</option>`}</select>
      <select value=${order} aria-label="Ordenar" onChange=${(e) => setOrder(e.target.value)}><option value="">Como en el fichero</option><option value="route">Por ruta</option><option value="method">Por método</option></select>
      <span class="grow" />
      <label class="oa-server"><span class="muted">Servidor</span>
        ${servers.length ? html`<select value=${base} aria-label="Servidor" onChange=${(e) => setBase(e.target.value)}>${servers.map((s) => html`<option key=${s.url} value=${s.url}>${s.url}${s.description ? ` · ${s.description}` : ''}</option>`)}</select>`
          : html`<input class="mono" value=${base} placeholder="http://localhost:3000" aria-label="Servidor" onInput=${(e) => setBase(e.target.value)} />`}</label>
      ${save && html`<${Btn} icon="plus" onClick=${() => setAdding({})}>Operación<//>`}
    </div>
    ${adding && html`<section class="oa-op open oa-new" ref=${(el) => el && !el.dataset.seen && (el.dataset.seen = 1, el.scrollIntoView({ block: 'nearest' }), el.querySelector('input')?.focus())}><h3>Nueva operación</h3><${OperationEdit} create spec=${spec} focusTag=${adding.tag} save=${save} close=${(to) => { setAdding(null); if (to) setOpen(to); }} /></section>`}
    ${ops.length === 0 ? html`<${Empty} small icon="api" title="Sin operaciones" actions=${save && !adding && html`<${Btn} kind="primary" icon="plus" onClick=${() => setAdding({})}>Añadir la primera<//>`}>Aquí saldrán las rutas de la API.<//>`
    : groups.map(([tag, list]) => { const info = (spec.tags || []).find((t) => t.name === tag); return html`<section key=${tag} class="oa-group"><h3>${tag}<span class="count">${list.length}</span>${save && html`<span class="oa-group-acts">${tag !== 'Sin etiqueta' && html`<button type="button" class="icon-btn sm" title="Describir la etiqueta" aria-label=${`Describir ${tag}`} onClick=${() => editTag(spec, tag, save)}><${Icon} name="edit" size=${14} /></button>`}<button type="button" class="icon-btn sm" title="Añadir una operación aquí" aria-label=${`Añadir una operación en ${tag}`} onClick=${() => setAdding({ tag: tag === 'Sin etiqueta' ? undefined : tag })}><${Icon} name="plus" size=${14} /></button></span>`}</h3>${info?.description && html`<p class="muted oa-tag-desc">${info.description}</p>`}
        <ul class="oa-ops">${list.map((o) => html`<${Operation} key=${`${o.method} ${o.route}`} p=${p} specPathRel=${rel} spec=${spec} ...${o} base=${base} openId=${openId} setOpen=${setOpen} save=${save} />`)}</ul></section>`; })}
    ${shown.length === 0 && ops.length > 0 && html`<p class="muted">Ninguna operación coincide. <button type="button" class="link-btn" onClick=${() => { setQ(''); setMethod(''); }}>Quitar los filtros</button></p>`}
    ${(schemas.length > 0 || save) && html`<section class="oa-group"><h3>Esquemas<span class="count">${schemas.length}</span>${save && html`<span class="oa-group-acts"><button type="button" class="icon-btn sm" title="Nuevo esquema" aria-label="Nuevo esquema" onClick=${() => setSchema('')}><${Icon} name="plus" size=${14} /></button></span>`}</h3>
      ${schema === '' && html`<div class="oa-op open oa-new"><${SchemaForm} spec=${spec} save=${save} close=${() => setSchema(null)} /></div>`}
      ${!schemas.length && schema === null && html`<p class="muted small">Los datos que usan varias operaciones (Pedido, Usuario…) se definen aquí una vez. <button type="button" class="link-btn" onClick=${() => setSchema('')}>Crear un esquema</button></p>`}<ul class="oa-schemas">${schemas.map(([name, s]) => html`<li key=${name}><details open=${schema === name || undefined}><summary><code class="oa-name">${name}</code><span class="muted">${typeOf(spec, s)}</span><span class="grow" />${save && html`<button type="button" class="icon-btn sm" title="Editar" aria-label=${`Editar ${name}`} onClick=${(e) => { e.preventDefault(); setSchema(schema === name ? null : name); }}><${Icon} name="edit" size=${14} /></button>`}</summary>${schema === name ? html`<${SchemaForm} spec=${spec} name=${name} schema=${s} save=${save} close=${() => setSchema(null)} />` : html`<${Schema} spec=${spec} s=${s} />`}</details></li>`)}</ul></section>`}
  </div>`;
}

/* ---------- el editor ---------- */
function SpecEditor({ p, data, onSaved }) {
  const [text, setText] = useState(data.text), [chk, setChk] = useState({ spec: data.spec, error: data.error, issues: data.issues });
  const [busy, setBusy] = useState(false), [side, setSide] = useState('issues');
  const base = useRef(data.modified), ta = useRef();
  const dirty = text !== data.text;
  useEffect(() => { const t = setTimeout(() => { void p.api.post('/openapi/check', { text, format: data.format }).then(setChk, () => {}); }, 450); return () => clearTimeout(t); }, [text]);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try { const r = await p.api.put('/openapi/spec', { path: data.path, text, base: base.current }); base.current = r.modified; toast('Guardado'); onSaved(r); }
    catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  useEffect(() => { const b = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; addEventListener('beforeunload', b); return () => removeEventListener('beforeunload', b); }, [dirty]);
  const goLine = (n) => goToLine(ta.current, n);
  const lineOf = (where) => { // «GET /users» → la línea de «/users:»; «info.title» → la de «title:»
    const key = /^[A-Z]+ (\/\S*)/.exec(where)?.[1] || where.split('.').pop();
    const i = text.split('\n').findIndex((l) => l.trimStart().replace(/^["']/, '').startsWith(key) && /[:"']/.test(l));
    return i >= 0 ? i + 1 : null;
  };
  const all = [...(chk.error ? [{ level: 'error', path: '', message: chk.error.message, line: chk.error.line }] : []), ...chk.issues];
  return html`<div class="oa-editor">
    <div class="oa-ed-bar">${dirty ? html`<${Tag} kind="warn">Sin guardar<//>` : html`<small class="muted">Ctrl+S guarda · los avisos se actualizan mientras escribes</small>`}<span class="grow" />
      ${dirty && html`<${Btn} kind="ghost" size="sm" onClick=${() => setText(data.text)}>Descartar<//>`}
      <${Btn} kind="primary" size="sm" icon="check" busy=${busy} disabled=${!dirty || !!chk.error} title=${chk.error ? 'Corrige el error para poder guardar' : 'Guardar (Ctrl+S)'} onClick=${save}>Guardar<//></div>
    <div class="oa-ed-split">
      <${CodeArea} value=${text} onChange=${setText} errorLine=${chk.error?.line} label="Especificación" taRef=${ta} />
      <aside class="oa-side">
        <div class="seg">${[['issues', `Avisos${all.length ? ` (${all.length})` : ''}`], ['preview', 'Vista previa']].map(([id, n]) => html`<button key=${id} type="button" role="radio" aria-checked=${side === id} onClick=${() => setSide(id)}>${n}</button>`)}</div>
        ${side === 'preview' ? (chk.spec ? html`<div class="oa-preview"><${Docs} p=${p} path=${data.path} spec=${chk.spec} issues=${chk.issues} /></div>` : html`<p class="muted">Corrige el error para ver la vista previa.</p>`)
        : all.length === 0 ? html`<${Empty} small icon="check" title="Todo en orden">No hay errores ni avisos.<//>`
        : html`<ul class="oa-issue-list">${all.map((i, n) => { const ln = i.line || lineOf(i.path); return html`<li key=${n} class=${`lv-${i.level}`}><button type="button" onClick=${() => goLine(ln)} disabled=${!ln}><${Icon} name=${i.level === 'info' ? 'info' : 'alert'} size=${14} /><span class="grow"><b>${i.path || 'Sintaxis'}</b>${i.message}</span>${ln && html`<small class="muted">línea ${ln}</small>`}</button></li>`; })}</ul>`}
      </aside>
    </div>
  </div>`;
}

/* ---------- la página ---------- */
function SpecView({ p, rel, mode }) {
  const st = useLoad(() => p.api.get(`/openapi/spec?path=${encodeURIComponent(rel)}`), [rel]);
  // Cada cambio visual se guarda al momento y se puede deshacer: vuelve a escribir el texto de antes.
  const save = async (d, edits, ok) => {
    const r = await p.api.post('/openapi/edit', { path: d.path, base: d.modified, edits });
    st.set(r);
    toast(ok, 'ok', { label: 'Deshacer', run: async () => { try { st.set(await p.api.put('/openapi/spec', { path: d.path, text: d.text, base: r.modified })); toast('Deshecho'); } catch (e) { toast(e.message, 'error'); } } });
    return r;
  };
  return html`<${Loaded} from=${st} rows=${4} height=${48}>${(d) => (mode === 'editar' ? html`<${SpecEditor} key=${d.path} p=${p} data=${d} onSaved=${(r) => st.set(r)} />`
    : d.spec ? html`<${Docs} p=${p} path=${d.path} spec=${d.spec} issues=${d.issues} save=${(edits, ok) => save(d, edits, ok)} />`
    : html`<${Empty} icon="alert" title="No se puede leer" actions=${html`<${Btn} kind="primary" icon="edit" href=${specHref(rel, 'editar')}>Corregirla<//>`}>${d.error?.message}<//>`)}<//>`;
}

/* ---------- crear, renombrar, duplicar y borrar ---------- */
const slugOf = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'api';
/** Un fichero libre para una API: openapi.yaml si es la primera de esa carpeta y, si no, <nombre>.openapi.yaml. */
const fileFor = (list, dir, title, ext = 'yaml') => { const at = (n) => `${dir ? `${dir}/` : ''}${n}`, taken = (f) => list.some((s) => s.path === f); let f = at(`openapi.${ext}`), i = 1; while (taken(f)) f = at(`${slugOf(title)}${i++ > 1 ? `-${i - 1}` : ''}.openapi.${ext}`); return f; };
const dirOf = (f) => f.split('/').slice(0, -1).join('/');
const places = (list) => { const l = (apps.get().list || []).filter((a) => a.exists && !a.project).map((a) => ({ value: a.path, label: a.name, hint: a.path })); return [{ value: '', label: 'Raíz del proyecto' }, ...l, ...[...new Set(list.map((s) => dirOf(s.path)))].filter((d) => d && !l.some((x) => x.value === d)).map((d) => ({ value: d, label: d }))]; };
const create = (p, list, reload) => form({ title: 'Nueva API', icon: 'api', submit: 'Crear', intro: 'Se crea su especificación OpenAPI con una ruta de ejemplo (/health) para empezar.',
  fields: (v) => [{ name: 'title', label: 'Nombre de la API', required: true, placeholder: 'API de la tienda' }, { name: 'dir', label: 'Dónde', type: 'select', options: places(list), hint: 'La app a la que pertenece, o el proyecto' }, { name: 'ext', label: 'Formato', type: 'choice', value: 'yaml', options: [{ value: 'yaml', label: 'YAML' }, { value: 'json', label: 'JSON' }] }, { name: 'path', label: 'Fichero', mono: true, placeholder: fileFor(list, v.dir, v.title, v.ext), hint: 'Vacío, el que se propone.' }],
  onSubmit: async (v) => { const r = await p.api.post('/openapi/new', { title: v.title, path: v.path?.trim() || fileFor(list, v.dir, v.title, v.ext) }); await reload(); navigate(specHref(r.path)); } });
const rename = (p, s, done) => form({ title: 'Cambiar el nombre', icon: 'edit', submit: 'Guardar', fields: [{ name: 'title', label: 'Nombre de la API', required: true, value: s.title }, { name: 'to', label: 'Fichero', required: true, mono: true, value: s.path, hint: 'Si lo cambias, el fichero se mueve.' }], onSubmit: async (v) => { const r = await p.api.post('/openapi/rename', { path: s.path, title: v.title, to: v.to.trim() }); toast('Nombre cambiado'); await done(r); } });
const copy = (p, s, list, done) => form({ title: `Duplicar ${s.title}`, icon: 'copy', submit: 'Duplicar', fields: (v) => [{ name: 'title', label: 'Nombre de la copia', required: true, value: `${s.title} (copia)` }, { name: 'to', label: 'Fichero', mono: true, placeholder: fileFor(list, dirOf(s.path), v.title || `${s.title} copia`, /json$/i.test(s.path) ? 'json' : 'yaml'), hint: 'Con .json o .yaml se convierte al otro formato.' }],
  onSubmit: async (v) => { const r = await p.api.post('/openapi/copy', { path: s.path, title: v.title, to: v.to?.trim() || fileFor(list, dirOf(s.path), v.title, /json$/i.test(s.path) ? 'json' : 'yaml') }); toast('Copia creada'); await done(r); } });
const remove = async (p, s, done) => {
  if (!(await confirm({ title: `¿Borrar ${s.title}?`, text: `Se borra el fichero ${s.path}. El código de la API no se toca.`, yes: 'Borrar', danger: true }))) return;
  const r = await attempt(() => p.api.del(`/openapi/spec?path=${encodeURIComponent(s.path)}`));
  if (!r) return;
  toast(`${s.title} borrada`, 'ok', { label: 'Deshacer', run: async () => { if (await attempt(() => p.api.put('/openapi/spec', { path: r.path, text: r.text }), 'Recuperada')) await done(); } });
  await done();
};
const menuOf = (p, s, list, done, { inside } = {}) => [
  !inside && { label: 'Editar el fichero', icon: 'code', href: specHref(s.path, 'editar') }, { label: 'Cambiar el nombre', icon: 'edit', run: () => rename(p, s, done) }, { label: 'Duplicar', icon: 'copy', run: () => copy(p, s, list, done) },
  { label: 'Abrir en el editor', icon: 'external', href: href('code', '', `open=${encodeURIComponent(s.path)}`) }, { label: 'Nuevo ticket sobre esto', icon: 'ticket', run: () => newTicket({ title: `${s.title}: `, refs: [`api:${s.path}`] }) }, '-', { label: 'Borrar', icon: 'trash', danger: true, run: () => remove(p, s, inside ? async () => { await done(); navigate(specHref('')); } : done) }].filter(Boolean);

/* ---------- todas las API ---------- */
const appOf = (s) => (apps.get().list || []).filter((a) => !a.project && a.path && s.path.startsWith(`${a.path}/`)).sort((a, b) => b.path.length - a.path.length)[0]?.name || 'El proyecto';
const health = (s) => (s.error ? 'broken' : s.errors ? 'errors' : s.warnings ? 'warnings' : 'ok');
const HEALTH = { ok: ['ok', 'check', 'Sin avisos'], warnings: ['warn', 'info', 'Con avisos'], errors: ['error', 'alert', 'Con errores'], broken: ['error', 'alert', 'No se puede leer'] };
const LIST = {
  noun: ['API', 'API'], views: true, placeholder: 'Buscar por nombre, fichero o etiqueta', text: (s) => [s.title, s.path, s.about, ...(s.tags || []), ...(s.servers || [])],
  filters: [{ id: 'app', name: 'App', of: appOf, icon: () => 'repo' }, { id: 'state', name: 'Estado', of: health, order: Object.keys(HEALTH), label: (v) => HEALTH[v][2] }, { id: 'kind', name: 'Formato', of: (s) => (/json$/i.test(s.path) ? 'JSON' : 'YAML') }],
  sorts: [{ id: 'name', name: 'Nombre', cmp: byName((s) => s.title) }, { id: 'recent', name: 'Última cambiada', cmp: byDate((s) => s.modified) }, { id: 'size', name: 'Más operaciones', cmp: (a, b) => (b.operations || 0) - (a.operations || 0) }],
};
function Specs({ p, list, reload }) {
  apps.use();
  const l = useList('openapi', list, LIST);
  const state = (s) => { const [kind, icon, label] = HEALTH[health(s)]; return html`<${Tag} kind=${kind} icon=${icon}>${s.errors ? plural(s.errors, 'error', 'errores') : s.warnings ? plural(s.warnings, 'aviso') : label}<//>`; };
  const methods = (s) => METHODS.filter((m) => s.methods?.[m]).map((m) => html`<span key=${m} class=${`oa-count m-${m}`} title=${`${s.methods[m]} ${m.toUpperCase()}`}><i />${m.toUpperCase()}<b>${s.methods[m]}</b></span>`);
  return html`${l.bar}${l.empty ? l.none : l.view === 'rows' ? html`<ul class="lrows">${l.list.map((s) => html`<${Row} key=${s.path} icon="api" title=${s.title} text=${s.error || s.path} href=${specHref(s.path)} meta=${html`<${Tag} icon="repo">${appOf(s)}<//>${!s.error && html`<${Tag}>${plural(s.operations, 'operación', 'operaciones')}<//>`}${s.apiVersion && html`<${Tag}>v${s.apiVersion}<//>`}${state(s)}`} actions=${html`<${Menu} size="sm" title=${`Opciones de ${s.title}`} items=${() => menuOf(p, s, list, reload)} />`} />`)}</ul>`
    : html`<div class="git-cards">${l.list.map((s) => html`<article key=${s.path} class="card app-card oa-card">
      <header><span class="page-icon"><${Icon} name="api" size=${18} /></span><div class="grow"><h2><a href=${specHref(s.path)}>${s.title}</a></h2><small class="mono">${s.path}</small></div><${Menu} title=${`Opciones de ${s.title}`} items=${() => menuOf(p, s, list, reload)} /></header>
      <p class="app-desc">${s.error ? html`<span class="err">${s.error}</span>` : s.about.replace(/[#*`_>]/g, '').split('\n').find((x) => x.trim()) || html`<span class="muted">Sin descripción</span>`}</p>
      ${!s.error && html`<div class="oa-counts">${s.operations ? methods(s) : html`<span class="muted small">Todavía sin operaciones</span>`}</div>`}
      <div class="facts"><${Tag} icon="repo">${appOf(s)}<//>${s.apiVersion && html`<${Tag}>v${s.apiVersion}<//>`}${s.version && html`<${Tag}>${s.kind === 'swagger' ? 'Swagger' : 'OpenAPI'} ${s.version}<//>`}${s.schemas > 0 && html`<${Tag}>${plural(s.schemas, 'esquema')}<//>`}${state(s)}</div>
      <footer><${Btn} size="sm" kind="primary" iconEnd="right" href=${specHref(s.path, s.error ? 'editar' : '')}>${s.error ? 'Corregirla' : 'Abrir'}<//>${!s.error && html`<${Btn} size="sm" kind="ghost" icon="code" href=${specHref(s.path, 'editar')}>${/json$/i.test(s.path) ? 'JSON' : 'YAML'}<//>`}<span class="grow" /><small class="muted">${ago(s.modified)}</small></footer></article>`)}</div>`}`;
}

export function openapi({ p, route }) {
  const rel = route.sub.join('/'), st = useLoad(() => p.api.get('/openapi/list'), [p.id]);
  useEffect(() => { if (st.data && !rel) void st.reload(); }, [rel]);
  const mode = route.query.get('modo') === 'editar' ? 'editar' : 'docs', cur = rel && st.data?.find((s) => s.path === rel), list = st.data || [];
  const [turn, setTurn] = useState(0);
  // Dentro de una: al cambiarle el nombre o duplicarla se va a la que toca.
  const done = async (r) => { await st.reload(); setTurn((n) => n + 1); if (r?.path && r.path !== rel) navigate(specHref(r.path)); };
  if (rel) return html`<div class="page wide openapi">
    <${PageHead} title=${cur?.title || 'API'} icon="api" back=${specHref('')} desc=${html`<span class="mono">${rel}</span>`}>
      ${list.length > 1 && html`<${Menu} label="Cambiar de API" icon="api" items=${() => list.map((s) => ({ label: s.title, hint: s.path, checked: s.path === rel, run: () => navigate(specHref(s.path, mode === 'editar' ? 'editar' : '')) }))} />`}
      <${Tickets} p=${p} refId=${`api:${rel}`} about=${cur?.title || rel} />
      ${cur && html`<${Menu} title="Opciones de la API" items=${() => menuOf(p, cur, list, done, { inside: true })} />`}
    <//>
    <div class="oa-layout">
      <div class="oa-head"><${Tabs} value=${mode} href=${(id) => specHref(rel, id === 'editar' ? 'editar' : '')} tabs=${[{ id: 'docs', name: 'Documentación', icon: 'docs' }, { id: 'editar', name: /json$/i.test(rel) ? 'JSON' : 'YAML', icon: 'code' }]} /></div>
      <${SpecView} key=${`${rel}:${mode}:${turn}`} p=${p} rel=${rel} mode=${mode} />
    </div>
  </div>`;
  const add = () => create(p, list, st.reload);
  return html`<div class="page wide openapi">
    <${PageHead} title="API" icon="api" desc="Las API del proyecto y de sus apps: entra en una para leerla, probarla y cambiarla."><${Btn} kind="primary" icon="plus" onClick=${() => { void add(); }}>Nueva API<//><//>
    <${Loaded} from=${st} rows=${3} height=${150}>${() => (list.length ? html`<${Specs} p=${p} list=${list} reload=${st.reload} />`
      : html`<${Empty} icon="api" title="Todavía no hay ninguna API" actions=${html`<${Btn} kind="primary" icon="plus" onClick=${() => { void add(); }}>Crear una<//>`}>Crea la primera, o deja su <code>openapi.yaml</code> o <code>swagger.json</code> en el proyecto o en una de sus apps y aparecerá aquí.<//>`)}<//>
  </div>`;
}
