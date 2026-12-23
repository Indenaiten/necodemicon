// Edición visual de una especificación OpenAPI, desde su documentación: operaciones, esquemas e información general.
// Cada cambio se manda suelto y el servidor lo aplica al fichero sin tocar lo demás (ni sus comentarios).
import { html, useState, cx } from '../lib.js';
import { Icon } from '../icons.js';
import { Btn, Menu, Note, confirm, form, toast } from '../ui.js';

export const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'];
const TYPES = ['string', 'integer', 'number', 'boolean', 'object', 'array'];
const FORMATS = { string: ['date', 'date-time', 'email', 'uuid', 'uri', 'password', 'binary', 'byte'], integer: ['int32', 'int64'], number: ['float', 'double'] };
const CODES = { 200: 'Todo bien', 201: 'Creado', 202: 'Aceptado', 204: 'Sin contenido', 400: 'Petición no válida', 401: 'Hay que identificarse', 403: 'Sin permiso', 404: 'No existe', 409: 'Conflicto', 422: 'Datos no válidos', 429: 'Demasiadas peticiones', 500: 'Error del servidor' };
const MEDIA = ['application/json', 'multipart/form-data', 'application/x-www-form-urlencoded', 'text/plain', 'application/xml', 'application/octet-stream'];
const without = (o, ...ks) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !ks.includes(k)));
/** Quita lo que queda vacío, para no llenar el fichero de claves sin valor. */
const tidy = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== false && !(Array.isArray(v) && !v.length)));
const ORDER = ['tags', 'summary', 'description', 'externalDocs', 'operationId', 'deprecated', 'parameters', 'requestBody', 'responses', 'callbacks', 'security', 'servers'];
/** Las claves de una operación, en el orden de siempre si ya lo estaban (o si es nueva); si su autor usa otro, se respeta. */
function inOrder(op, was) {
  const at = (k) => (ORDER.indexOf(k) + 1 || 99), before = Object.keys(was || {});
  return before.every((k, i) => !i || at(before[i - 1]) <= at(k)) ? Object.fromEntries(Object.entries(op).sort((a, b) => at(a[0]) - at(b[0]))) : op;
}
const schemaNames = (spec) => Object.keys(spec.components?.schemas || spec.definitions || {});
const refTo = (spec, name) => `#/${spec.swagger ? 'definitions' : 'components/schemas'}/${name}`;

/** El tipo de un esquema en un desplegable: los básicos y los esquemas del documento. */
function TypeSelect({ spec, s, onChange, label = 'Tipo' }) {
  const names = schemaNames(spec), ref = s?.$ref?.split('/').pop();
  const type = Array.isArray(s?.type) ? s.type.find((t) => t !== 'null') : s?.type || (s?.properties ? 'object' : '');
  const value = ref ? `ref:${ref}` : type || 'any';
  const pick = (v) => {
    if (v.startsWith('ref:')) return onChange({ $ref: refTo(spec, v.slice(4)) });
    const keep = tidy({ description: s?.description, nullable: s?.nullable });
    if (v === 'any') return onChange(keep);
    return onChange({ type: v, ...keep, ...(v === 'object' ? { properties: s?.properties || {} } : v === 'array' ? { items: s?.items || (ref ? { $ref: s.$ref } : { type: 'string' }) } : {}) });
  };
  return html`<select class="oae-type" aria-label=${label} value=${value} onChange=${(e) => pick(e.target.value)}>
    <optgroup label="Básicos">${TYPES.map((t) => html`<option key=${t} value=${t}>${t}</option>`)}<option value="any">cualquiera</option></optgroup>
    ${names.length > 0 && html`<optgroup label="Esquemas">${names.map((n) => html`<option key=${n} value=${`ref:${n}`}>${n}</option>`)}</optgroup>`}
    ${ref && !names.includes(ref) && html`<option value=${value}>${ref} (no existe)</option>`}
  </select>`;
}

/** Lo que cabe en «Más»: formato, valores posibles, ejemplo y límites. */
const details = (s, onChange, title) => form({ title, icon: 'sliders', submit: 'Aplicar', fields: [
  { name: 'description', label: 'Descripción', value: s.description, type: 'textarea', rows: 2 },
  ...(s.$ref ? [] : [
    FORMATS[s.type] && { name: 'format', label: 'Formato', value: s.format, list: FORMATS[s.type], mono: true },
    ['string', 'integer', 'number'].includes(s.type) && { name: 'enum', label: 'Valores posibles', value: (s.enum || []).join(', '), hint: 'Separados por comas. Vacío, cualquiera.' },
    s.type && !['object', 'array'].includes(s.type) && { name: 'example', label: 'Ejemplo', value: s.example === undefined ? '' : String(s.example) },
    s.type && !['object', 'array'].includes(s.type) && { name: 'default', label: 'Por defecto', value: s.default === undefined ? '' : String(s.default) },
    s.type === 'string' && { name: 'pattern', label: 'Patrón (expresión regular)', value: s.pattern, mono: true },
    ...(['integer', 'number'].includes(s.type) ? [{ name: 'minimum', label: 'Mínimo', value: s.minimum, type: 'number' }, { name: 'maximum', label: 'Máximo', value: s.maximum, type: 'number' }] : []),
    ...(s.type === 'string' ? [{ name: 'minLength', label: 'Longitud mínima', value: s.minLength, type: 'number' }, { name: 'maxLength', label: 'Longitud máxima', value: s.maxLength, type: 'number' }] : []),
    { name: 'nullable', label: 'Puede ser null', type: 'checkbox', value: !!s.nullable },
    { name: 'deprecated', label: 'Obsoleto', type: 'checkbox', value: !!s.deprecated },
  ]),
], onSubmit: (v) => {
  const cast = (x) => (x === '' || x == null ? undefined : ['integer', 'number'].includes(s.type) ? Number(x) : s.type === 'boolean' ? x === 'true' : x);
  const num = (x) => (x === '' || x == null ? undefined : Number(x));
  const known = ['description', 'format', 'enum', 'example', 'default', 'pattern', 'minimum', 'maximum', 'minLength', 'maxLength', 'nullable', 'deprecated'];
  const next = { ...without(s, ...known), ...tidy({ description: v.description, format: v.format, enum: String(v.enum || '').split(',').map((x) => x.trim()).filter(Boolean).map(cast), pattern: v.pattern, nullable: v.nullable, deprecated: v.deprecated }) };
  for (const [k, x] of [['example', cast(v.example)], ['default', cast(v.default)], ['minimum', num(v.minimum)], ['maximum', num(v.maximum)], ['minLength', num(v.minLength)], ['maxLength', num(v.maxLength)]]) if (x !== undefined && !Number.isNaN(x)) next[k] = x;
  onChange(next);
} });

/** Las propiedades de un objeto (o los elementos de una lista), en filas que se pueden anidar. */
export function SchemaEdit({ spec, s, onChange, depth = 0 }) {
  if (s?.$ref) return null;
  if (s?.allOf || s?.oneOf || s?.anyOf) return html`<p class="muted small oae-raw">Combina varios esquemas (${s.allOf ? 'allOf' : s.oneOf ? 'oneOf' : 'anyOf'}): se cambia en la pestaña YAML.</p>`;
  if (s?.type === 'array') return html`<div class="oae-items"><span class="muted small">de</span><${TypeSelect} spec=${spec} s=${s.items || {}} label="Tipo de los elementos" onChange=${(items) => onChange({ ...s, items })} /><div class="oae-nest"><${SchemaEdit} spec=${spec} s=${s.items || {}} depth=${depth + 1} onChange=${(items) => onChange({ ...s, items })} /></div></div>`;
  if (s?.type !== 'object' && !s?.properties) return null;
  const list = Object.entries(s.properties || {}), req = s.required || [];
  const put = (entries, required = req) => onChange(tidy({ ...s, properties: Object.fromEntries(entries), required: required.filter((r) => entries.some(([k]) => k === r)) }));
  const rename = (i, name) => { if (list.some(([k], j) => j !== i && k === name)) return toast(`Ya hay una propiedad «${name}»`, 'error'); const old = list[i][0]; return put(list.map((e, j) => (j === i ? [name, e[1]] : e)), req.map((r) => (r === old ? name : r))); };
  const set = (i, v) => put(list.map((e, j) => (j === i ? [e[0], v] : e)));
  const add = () => { let n = 'campo', c = 1; while (list.some(([k]) => k === n)) n = `campo${++c}`; put([...list, [n, { type: 'string' }]]); };
  const move = (i, d) => { const l = [...list]; [l[i], l[i + d]] = [l[i + d], l[i]]; put(l); };
  return html`<div class=${cx('oae-props', depth && 'nested')}>
    ${list.map(([k, v], i) => html`<div class="oae-prop" key=${i}>
      <div class="oae-row"><input class="mono oae-name" value=${k} aria-label="Nombre de la propiedad" onChange=${(e) => { const n = e.target.value.trim(); if (n && n !== k) rename(i, n); else e.target.value = k; }} />
        <${TypeSelect} spec=${spec} s=${v} onChange=${(n) => set(i, n)} />
        <label class="oae-req" title="Obligatorio"><input type="checkbox" checked=${req.includes(k)} onChange=${(e) => put(list, e.target.checked ? [...req, k] : req.filter((r) => r !== k))} />obligatorio</label>
        <input class="oae-desc" value=${v?.description || ''} placeholder="Descripción" aria-label="Descripción" disabled=${!!v?.$ref} onChange=${(e) => set(i, tidy({ ...v, description: e.target.value }))} />
        <${Menu} size="sm" title=${`Más de ${k}`} items=${[!v?.$ref && { label: 'Formato, valores, ejemplo…', icon: 'sliders', run: () => details(v, (n) => set(i, n), k) }, i > 0 && { label: 'Subir', icon: 'up', run: () => move(i, -1) }, i < list.length - 1 && { label: 'Bajar', icon: 'down', run: () => move(i, 1) }, '-', { label: 'Quitar', icon: 'trash', danger: true, run: () => put(list.filter((_, j) => j !== i)) }]} /></div>
      <${SchemaEdit} spec=${spec} s=${v} depth=${depth + 1} onChange=${(n) => set(i, n)} />
    </div>`)}
    <button type="button" class="oae-add" onClick=${add}><${Icon} name="plus" size=${13} />Propiedad</button>
  </div>`;
}

/** Los tipos de contenido de un cuerpo o de una respuesta, cada uno con su esquema. */
function ContentEdit({ spec, content, onChange }) {
  const list = Object.entries(content || {});
  return html`<div class="oae-content">${list.map(([type, media], i) => html`<div class="oae-media" key=${i}>
      <div class="oae-row"><select class="mono" aria-label="Tipo de contenido" value=${type} onChange=${(e) => !content[e.target.value] && onChange(Object.fromEntries(list.map((x, j) => (j === i ? [e.target.value, x[1]] : x))))}>${[...new Set([...MEDIA, type])].map((m) => html`<option key=${m} value=${m}>${m}</option>`)}</select>
        <${TypeSelect} spec=${spec} s=${media.schema || {}} label="Esquema" onChange=${(schema) => onChange({ ...content, [type]: { ...media, schema } })} />
        <span class="grow" /><button type="button" class="icon-btn sm" aria-label=${`Quitar ${type}`} title="Quitar" onClick=${() => onChange(without(content, type))}><${Icon} name="trash" size=${14} /></button></div>
      <${SchemaEdit} spec=${spec} s=${media.schema || {}} onChange=${(schema) => onChange({ ...content, [type]: { ...media, schema } })} /></div>`)}
    <button type="button" class="oae-add" onClick=${() => { const type = MEDIA.find((m) => !content?.[m]) || 'text/plain'; onChange({ ...content, [type]: { schema: { type: 'object', properties: {} } } }); }}><${Icon} name="plus" size=${13} />${list.length ? 'Otro tipo de contenido' : 'Contenido'}</button>
  </div>`;
}

/** Una operación entera: método y ruta, resumen, parámetros, cuerpo y respuestas. */
export function OperationEdit({ spec, route: route0, method: method0, op: op0, item, create, save, close, focusTag }) {
  const [route, setRoute] = useState(route0 || '/'), [method, setMethod] = useState(method0 || 'get'), [busy, setBusy] = useState(false), [error, setError] = useState(null);
  const [op, setOp] = useState(() => op0 || { ...(focusTag ? { tags: [focusTag] } : {}), summary: '', responses: { 200: { description: CODES[200] } } });
  const set = (o) => setOp((x) => ({ ...x, ...o }));
  const v2 = !!spec.swagger, params = op.parameters || [], responses = Object.entries(op.responses || {}), body = op.requestBody;
  const tags = [...new Set([...(spec.tags || []).map((t) => t.name), ...Object.values(spec.paths || {}).flatMap((i) => METHODS.flatMap((m) => i?.[m]?.tags || []))])];
  // Los parámetros de la ruta se declaran solos: es el fallo más común al escribir una especificación a mano.
  const names = [...route.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
  const shared = (item?.parameters || []).filter(() => route === route0);
  const missing = names.filter((n) => !params.some((x) => x.in === 'path' && x.name === n) && !shared.some((x) => x.in === 'path' && x.name === n) && ![...params, ...shared].some((x) => x.$ref));
  const setParam = (i, o) => set({ parameters: params.map((x, j) => (j === i ? tidy({ ...x, ...o }) : x)) });
  const setResp = (i, code, r) => set({ responses: Object.fromEntries(responses.map((x, j) => (j === i ? [code, r] : x))) });
  const addResp = () => { const code = Object.keys(CODES).find((c) => !op.responses?.[c] && c !== '202') || 'default'; set({ responses: { ...op.responses, [code]: { description: CODES[code] || 'Otras respuestas' } } }); };
  const submit = async () => {
    const r = route.trim();
    if (!r.startsWith('/')) { setError('La ruta debe empezar por /'); return; }
    setBusy(true); setError(null);
    const added = missing.map((name) => (v2 ? { name, in: 'path', required: true, type: 'string' } : { name, in: 'path', required: true, schema: { type: 'string' } }));
    const value = tidy({ ...op, parameters: [...params.filter((x) => x.$ref || (x.name && (x.in !== 'path' || names.includes(x.name)))), ...added] });
    if (!value.responses || !Object.keys(value.responses).length) value.responses = { 200: { description: CODES[200] } };
    try { await save([{ op: 'operation', create, path: ['paths', route0 || r, method0 || method], route: r, method, value: inOrder(value, op0) }], create ? 'Operación creada' : 'Operación guardada'); close(`${method} ${r}`); } catch (e) { setError(e.message); setBusy(false); }
  };
  const uid = `oae-${method0 || 'new'}-${route0 || ''}`;
  return html`<form class="oae" onSubmit=${(e) => { e.preventDefault(); void submit(); }}>
    <div class="oae-row oae-url"><select class=${`mono oae-method m-${method}`} aria-label="Método" value=${method} onChange=${(e) => setMethod(e.target.value)}>${METHODS.map((m) => html`<option key=${m} value=${m}>${m.toUpperCase()}</option>`)}</select>
      <input class="mono grow" value=${route} aria-label="Ruta" placeholder="/pedidos/{id}" spellcheck="false" onInput=${(e) => setRoute(e.target.value)} /></div>
    ${missing.length > 0 && html`<p class="muted small"><${Icon} name="info" size=${13} /> Se añadirá ${missing.length === 1 ? 'el parámetro' : 'los parámetros'} de ruta ${missing.join(', ')}.</p>`}
    <div class="oae-grid">
      <label class="field span2"><span class="label">Resumen</span><input value=${op.summary || ''} placeholder="Qué hace, en una frase" onInput=${(e) => set({ summary: e.target.value })} /></label>
      <label class="field span2"><span class="label">Descripción <em>Markdown</em></span><textarea rows="3" value=${op.description || ''} onInput=${(e) => set({ description: e.target.value })} /></label>
      <label class="field"><span class="label">Etiquetas <em>separadas por comas</em></span><input value=${(op.tags || []).join(', ')} list=${`${uid}-tags`} onChange=${(e) => set({ tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /><datalist id=${`${uid}-tags`}>${tags.map((t) => html`<option key=${t} value=${t} />`)}</datalist></label>
      <label class="field"><span class="label">operationId <em>opcional</em></span><input class="mono" value=${op.operationId || ''} placeholder="getPedido" onInput=${(e) => set({ operationId: e.target.value.trim() })} /></label>
    </div>
    <label class="oae-check"><input type="checkbox" checked=${!!op.deprecated} onChange=${(e) => set({ deprecated: e.target.checked })} />Obsoleta</label>
    ${v2 ? html`<${Note}>Es una especificación Swagger 2.0: los parámetros, el cuerpo y las respuestas se cambian en la pestaña YAML.<//>` : html`
    <section><h4>Parámetros</h4>
      ${shared.length > 0 && html`<p class="muted small">Además, los de toda la ruta: ${shared.map((x) => x.name || x.$ref?.split('/').pop()).join(', ')}.</p>`}
      ${params.map((x, i) => (x.$ref ? html`<div class="oae-row" key=${i}><code>${x.$ref.split('/').pop()}</code><small class="muted">compartido</small><span class="grow" /><button type="button" class="icon-btn sm" aria-label="Quitar" onClick=${() => set({ parameters: params.filter((_, j) => j !== i) })}><${Icon} name="trash" size=${14} /></button></div>`
        : html`<div class="oae-row" key=${i}>
          <input class="mono oae-name" value=${x.name || ''} placeholder="nombre" aria-label="Nombre del parámetro" onInput=${(e) => setParam(i, { name: e.target.value.trim() })} />
          <select aria-label="Dónde va" value=${x.in} onChange=${(e) => setParam(i, { in: e.target.value, ...(e.target.value === 'path' ? { required: true } : {}) })}>${[['query', 'query'], ['path', 'path'], ['header', 'header'], ['cookie', 'cookie']].map(([v, n]) => html`<option key=${v} value=${v}>${n}</option>`)}</select>
          <${TypeSelect} spec=${spec} s=${x.schema || {}} onChange=${(schema) => setParam(i, { schema })} />
          <label class="oae-req"><input type="checkbox" checked=${!!x.required} disabled=${x.in === 'path'} onChange=${(e) => setParam(i, { required: e.target.checked })} />obligatorio</label>
          <input class="oae-desc" value=${x.description || ''} placeholder="Descripción" aria-label="Descripción" onInput=${(e) => setParam(i, { description: e.target.value })} />
          <${Menu} size="sm" title=${`Más de ${x.name || 'este parámetro'}`} items=${[!x.schema?.$ref && { label: 'Formato, valores, ejemplo…', icon: 'sliders', run: () => details({ ...x.schema }, (schema) => setParam(i, { schema }), x.name || 'Parámetro') }, { label: 'Quitar', icon: 'trash', danger: true, run: () => set({ parameters: params.filter((_, j) => j !== i) }) }]} /></div>`))}
      <button type="button" class="oae-add" onClick=${() => set({ parameters: [...params, { name: '', in: 'query', schema: { type: 'string' } }] })}><${Icon} name="plus" size=${13} />Parámetro</button></section>
    ${!['get', 'head', 'trace'].includes(method) || body ? html`<section><h4>Cuerpo de la petición</h4>
      ${!body ? html`<button type="button" class="oae-add" onClick=${() => set({ requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: {} } } } } })}><${Icon} name="plus" size=${13} />Cuerpo</button>`
        : body.$ref ? html`<div class="oae-row"><code>${body.$ref.split('/').pop()}</code><small class="muted">compartido: se cambia en YAML</small></div>`
        : html`<label class="oae-check"><input type="checkbox" checked=${!!body.required} onChange=${(e) => set({ requestBody: tidy({ ...body, required: e.target.checked }) })} />Obligatorio</label><${ContentEdit} spec=${spec} content=${body.content} onChange=${(content) => (Object.keys(content).length ? set({ requestBody: { ...body, content } }) : setOp((x) => without(x, 'requestBody')))} />`}</section>` : null}
    <section><h4>Respuestas</h4>
      ${responses.map(([code, r], i) => html`<div class="oae-resp" key=${i}><div class="oae-row">
          <input class=${cx('mono oae-code', `c${code[0]}`)} value=${code} list="oae-codes" aria-label="Código" onChange=${(e) => { const n = e.target.value.trim(); if (/^([1-5](\d\d|XX)|default)$/.test(n) && (n === code || !op.responses[n])) setResp(i, n, r); else e.target.value = code; }} />
          ${r.$ref ? html`<code>${r.$ref.split('/').pop()}</code><small class="muted">compartida</small><span class="grow" />` : html`<input class="oae-desc" value=${r.description || ''} placeholder="Cuándo se devuelve" aria-label="Descripción" onInput=${(e) => setResp(i, code, { ...r, description: e.target.value })} />`}
          <button type="button" class="icon-btn sm" aria-label=${`Quitar ${code}`} title="Quitar" onClick=${() => set({ responses: without(op.responses, code) })}><${Icon} name="trash" size=${14} /></button></div>
          ${!r.$ref && html`<${ContentEdit} spec=${spec} content=${r.content} onChange=${(content) => setResp(i, code, Object.keys(content).length ? { ...r, content } : without(r, 'content'))} />`}</div>`)}
      <datalist id="oae-codes">${Object.entries(CODES).map(([c, n]) => html`<option key=${c} value=${c}>${n}</option>`)}</datalist>
      <button type="button" class="oae-add" onClick=${addResp}><${Icon} name="plus" size=${13} />Respuesta</button></section>`}
    ${error && html`<${Note} kind="error">${error}<//>`}
    <footer class="oae-foot">${!create && html`<${Btn} kind="ghost" icon="trash" onClick=${async () => { if (await confirm({ title: `¿Quitar ${method0.toUpperCase()} ${route0}?`, text: 'Se quita de la especificación. La API no cambia.', yes: 'Quitar', danger: true })) { await save(Object.keys(item).filter((k) => METHODS.includes(k)).length > 1 ? [{ op: 'remove', path: ['paths', route0, method0] }] : [{ op: 'remove', path: ['paths', route0] }], 'Operación quitada').catch((e) => setError(e.message)); } }}>Quitar<//>`}<span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" type="submit" icon="check" busy=${busy}>${create ? 'Crear operación' : 'Guardar'}<//></footer>
  </form>`;
}

/** Un esquema con su nombre: al cambiarlo, los $ref que lo usan van detrás. */
export function SchemaForm({ spec, name: name0 = '', schema, save, close }) {
  const [name, setName] = useState(name0), [s, setS] = useState(schema || { type: 'object', properties: {} }), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const at = spec.swagger ? ['definitions'] : ['components', 'schemas'];
  const submit = async () => {
    const n = name.trim();
    if (!/^[\w.-]+$/.test(n)) { setError('El nombre solo puede llevar letras, números, puntos y guiones'); return; }
    if (n !== name0 && schemaNames(spec).includes(n)) { setError(`Ya existe «${n}»`); return; }
    setBusy(true); setError(null);
    try { await save([...(name0 && n !== name0 ? [{ op: 'rename', path: [...at, name0], to: n }] : []), { op: 'set', path: [...at, n], value: s }], name0 ? 'Esquema guardado' : 'Esquema creado'); close(n); } catch (e) { setError(e.message); setBusy(false); }
  };
  return html`<form class="oae" onSubmit=${(e) => { e.preventDefault(); void submit(); }}>
    <div class="oae-row"><input class="mono oae-name" value=${name} placeholder="Pedido" aria-label="Nombre del esquema" onInput=${(e) => setName(e.target.value)} /><${TypeSelect} spec=${spec} s=${s} onChange=${setS} />
      <input class="oae-desc" value=${s.description || ''} placeholder="Descripción" aria-label="Descripción" disabled=${!!s.$ref} onInput=${(e) => setS(tidy({ ...s, description: e.target.value }))} />
      ${!s.$ref && !['object', 'array'].includes(s.type) && html`<${Btn} size="sm" icon="sliders" title="Formato, valores, ejemplo…" aria-label="Más" onClick=${() => details(s, setS, name || 'Esquema')} />`}</div>
    <${SchemaEdit} spec=${spec} s=${s} onChange=${setS} />
    ${error && html`<${Note} kind="error">${error}<//>`}
    <footer class="oae-foot">${name0 && html`<${Btn} kind="ghost" icon="trash" onClick=${async () => { const used = JSON.stringify(spec).split(`${refTo(spec, name0)}"`).length - 1; if (await confirm({ title: `¿Quitar «${name0}»?`, text: used ? `Se usa en ${used} ${used === 1 ? 'sitio, que quedaría roto' : 'sitios, que quedarían rotos'}.` : 'No se usa en ningún sitio.', yes: 'Quitar', danger: true })) await save([{ op: 'remove', path: [...at, name0] }], 'Esquema quitado').catch((e) => setError(e.message)); }}>Quitar<//>`}<span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" type="submit" icon="check" busy=${busy}>${name0 ? 'Guardar' : 'Crear esquema'}<//></footer>
  </form>`;
}

/** Título, versión, descripción y servidores. */
export const editInfo = (spec, save) => form({ title: 'Información de la API', icon: 'api', width: 640, submit: 'Guardar', fields: [
  { name: 'title', label: 'Nombre', value: spec.info?.title, required: true },
  { name: 'version', label: 'Versión', value: spec.info?.version, required: true, mono: true },
  { name: 'description', label: 'Descripción', value: spec.info?.description, type: 'textarea', rows: 6, hint: 'Admite Markdown' },
  !spec.swagger && { name: 'servers', label: 'Servidores', value: (spec.servers || []).map((s) => (s.description ? `${s.url} ${s.description}` : s.url)).join('\n'), type: 'textarea', rows: 3, mono: true, placeholder: 'http://localhost:3000 En este ordenador\nhttps://api.tienda.com Producción', hint: 'Uno por línea: la dirección y, detrás, su descripción' },
], onSubmit: (v) => {
  const servers = String(v.servers || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [url, ...d] = l.split(/\s+/); return { ...(spec.servers || []).find((s) => s.url === url), ...tidy({ url, description: d.join(' ') }) }; });
  return save([{ op: 'set', path: ['info'], value: tidy({ ...spec.info, title: v.title, version: v.version, description: v.description }) }, ...(spec.swagger ? [] : servers.length ? [{ op: 'set', path: ['servers'], value: servers }] : spec.servers ? [{ op: 'remove', path: ['servers'] }] : [])], 'Información guardada');
} });

/** La descripción de una etiqueta (el grupo de operaciones). */
export const editTag = (spec, name, save) => form({ title: `Etiqueta «${name}»`, icon: 'tag', submit: 'Guardar', fields: [{ name: 'description', label: 'Descripción', value: (spec.tags || []).find((t) => t.name === name)?.description, type: 'textarea', rows: 3 }],
  onSubmit: (v) => { const tags = spec.tags || []; return save([{ op: 'set', path: ['tags'], value: tags.some((t) => t.name === name) ? tags.map((t) => (t.name === name ? tidy({ ...t, description: v.description }) : t)) : [...tags, tidy({ name, description: v.description })] }], 'Etiqueta guardada'); } });
