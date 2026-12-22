// CHANGELOG de una app en formato Keep a Changelog 1.1.0: versiones como una línea de tiempo, con búsqueda, filtro por
// tipo de cambio y orden. El servidor lo analiza (src/workspace.js) y avisa de lo que se sale del formato.
import { html, useMemo, useState, ago, cx, plural } from './lib.js';
import { Icon } from './icons.js';
import { Btn, Empty, Note, Search, Seg, Tag } from './ui.js';
import { toHtml } from './md.js';

export const TYPES = [
  ['added', 'Añadido', 'plus', 'ok'], ['changed', 'Cambiado', 'edit', 'info'], ['deprecated', 'Obsoleto', 'clock', 'warn'],
  ['removed', 'Eliminado', 'trash', 'danger'], ['fixed', 'Corregido', 'check', 'accent'], ['security', 'Seguridad', 'key', 'danger'], ['other', 'Otros', 'more', ''],
];
const TYPE = Object.fromEntries(TYPES.map(([id, name, icon, kind]) => [id, { name, icon, kind }]));
const BUMP = { major: ['Mayor', 'danger', 'Cambios que rompen lo anterior'], minor: ['Menor', 'ok', 'Funciones nuevas compatibles'], patch: ['Parche', '', 'Arreglos compatibles'], pre: ['Previa', 'warn', 'Versión previa'] };
// «hace 3 días»; de más atrás ya lo dice la fecha.
const since = (d) => { const t = ago(`${d}T12:00:00`); return /^\d/.test(t) ? '' : t; };
const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : null);
const inline = (md) => toHtml(md).replace(/^<p>([\s\S]*)<\/p>$/, '$1');

const num = (v) => String(v || '').split(/[.+-]/).slice(0, 3).map((n) => Number(n) || 0);
/** De la más nueva a la más antigua: lo que está sin publicar, después por versión y, si no son números, por fecha. */
const newest = (a, b) => !!b.unreleased - !!a.unreleased || num(b.version)[0] - num(a.version)[0] || num(b.version)[1] - num(a.version)[1] || num(b.version)[2] - num(a.version)[2] || String(b.date || '').localeCompare(String(a.date || ''));
const OPEN = 6; // cuántas versiones se ven abiertas; las demás se abren al pulsarlas

/** `compact`: sin el resumen ni los avisos de formato (para una pieza del catálogo). */
export function ChangelogView({ data, onCreate, file, compact }) {
  const [q, setQ] = useState(''), [types, setTypes] = useState(() => new Set()), [order, setOrder] = useState('new'), [showWarn, setShowWarn] = useState(false);
  const counts = useMemo(() => {
    const c = {};
    for (const v of data.versions) for (const s of v.sections) c[s.type] = (c[s.type] || 0) + s.items.length;
    return c;
  }, [data]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = [];
    for (const v of [...data.versions].sort(newest)) {
      const sections = v.sections.map((s) => ({ ...s, items: s.items.filter((it) => (!types.size || types.has(s.type)) && (!needle || it.toLowerCase().includes(needle) || v.version.toLowerCase().includes(needle))) })).filter((s) => s.items.length);
      if (sections.length || (!needle && !types.size)) out.push({ ...v, sections });
    }
    return order === 'old' ? out.reverse() : out;
  }, [data, q, types, order]);
  const toggle = (t) => setTypes((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; });

  if (!data.path && !compact) {
    return html`<${Empty} icon="history" title="Esta app no tiene CHANGELOG" actions=${onCreate && html`<${Btn} kind="primary" icon="plus" onClick=${onCreate}>Crear CHANGELOG.md<//>`}>
      Un CHANGELOG.md con el formato de <a href="https://keepachangelog.com/es-ES/1.1.0/" target="_blank" rel="noopener">Keep a Changelog</a> cuenta, versión a versión, qué se ha añadido, cambiado o corregido. Los asistentes lo mantienen al día si la regla <code>keep-a-changelog</code> está activa.<//>`;
  }
  const released = data.versions.filter((v) => !v.unreleased).sort(newest);
  const pending = data.versions.find((v) => v.unreleased);
  return html`<div class="changelog">
    ${!compact && html`<div class="cl-summary">
      <div><small>Última versión</small><b>${released[0] ? `v${released[0].version}` : '—'}</b><span class="muted small">${released[0]?.date ? day(released[0].date) : 'sin publicar'}</span></div>
      <div><small>Versiones</small><b>${released.length}</b><span class="muted small">${released.at(-1)?.date ? `desde ${day(released.at(-1).date)}` : ''}</span></div>
      <div><small>Sin publicar</small><b>${pending ? pending.sections.reduce((n, s) => n + s.items.length, 0) : 0}</b><span class="muted small">cambios en «Unreleased»</span></div>
      <div><small>Formato</small><b class=${data.warnings.length ? 'warn' : 'ok'}>${data.warnings.length ? `${data.warnings.length} ${data.warnings.length === 1 ? 'aviso' : 'avisos'}` : 'Correcto'}</b><span class="muted small">Keep a Changelog 1.1.0</span></div>
    </div>`}
    ${!compact && data.warnings.length > 0 && html`<${Note} kind="warn" title="Hay partes que no siguen el formato." actions=${html`<${Btn} size="sm" kind="ghost" onClick=${() => setShowWarn(!showWarn)}>${showWarn ? 'Ocultar' : 'Ver cuáles'}<//>`}>
      ${showWarn ? html`<ul class="cl-warn">${data.warnings.map((w) => html`<li key=${w}>${w}</li>`)}</ul>` : 'Se enseña todo igualmente; corregirlas ayuda a las herramientas y a la IA a leerlo bien.'}<//>`}
    ${(!compact || data.versions.length > 2) && html`<div class="cl-tools">
      <${Search} value=${q} onChange=${setQ} placeholder="Buscar en los cambios o una versión" />
      <div class="chips" role="group" aria-label="Tipo de cambio">
        ${TYPES.filter(([id]) => counts[id]).map(([id, name, icon]) => html`<button key=${id} type="button" class=${cx('chip', `chip-${id}`, types.has(id) && 'on')} aria-pressed=${types.has(id)} onClick=${() => toggle(id)}><${Icon} name=${icon} size=${13} />${name}<b>${counts[id]}</b></button>`)}
        ${types.size > 0 && html`<button type="button" class="chip chip-clear" onClick=${() => setTypes(new Set())}>Quitar filtro</button>`}
      </div>
      <span class="grow" />
      <${Seg} value=${order} onChange=${setOrder} options=${[{ id: 'new', name: 'Más reciente' }, { id: 'old', name: 'Más antigua' }]} label="Orden" />
    </div>`}
    ${!list.length ? html`<${Empty} icon="search" title="Nada coincide">Prueba con otras palabras o quita el filtro.<//>` : html`<ol class="cl-list">
      ${list.map((v, i) => html`<li key=${v.version} class=${cx('cl-version', v.unreleased && 'unreleased', v.yanked && 'yanked')}>
        <div class="cl-when">${v.date ? html`<time datetime=${v.date}>${day(v.date)}</time>${since(v.date) && html`<small>${since(v.date)}</small>`}` : html`<small>${v.unreleased ? 'En curso' : 'Sin fecha'}</small>`}</div>
        <div class="cl-dot" aria-hidden="true" />
        <details class="cl-card" open=${i < OPEN || !!q || types.size > 0}><summary>
          <h3>${v.unreleased ? 'Sin publicar' : `v${v.version}`}</h3>
          ${v.bump && BUMP[v.bump] && html`<${Tag} kind=${BUMP[v.bump][1]} title=${BUMP[v.bump][2]}>${BUMP[v.bump][0]}<//>`}
          ${v.yanked && html`<${Tag} kind="danger" title="Retirada: no se debe usar">Retirada<//>`}
          ${v.unreleased && html`<${Tag} kind="warn">Próxima versión<//>`}
          <span class="grow" /><small class="muted">${plural(v.sections.reduce((n, s) => n + s.items.length, 0), 'cambio')}</small>
          ${v.url && html`<a class="muted small" href=${v.url} target="_blank" rel="noopener">${v.unreleased ? 'Ver los cambios' : 'Comparar'} <${Icon} name="external" size=${12} /></a>`}
        </summary>
        ${!v.sections.length ? html`<p class="muted small">Sin cambios apuntados.</p>` : v.sections.map((s) => html`<section key=${s.name} class=${cx('cl-section', `t-${s.type}`)}>
          <h4><${Icon} name=${TYPE[s.type].icon} size=${14} />${s.type === 'other' ? s.name : TYPE[s.type].name}<span class="muted">${s.items.length}</span></h4>
          <ul>${s.items.map((it, i) => html`<li key=${i} dangerouslySetInnerHTML=${{ __html: inline(it) }} />`)}</ul>
        </section>`)}</details>
      </li>`)}
    </ol>`}
    ${file && html`<p class="muted small">De <code>${file}</code>.</p>`}
  </div>`;
}
