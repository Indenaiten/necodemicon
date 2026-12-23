// Barras por día. Siempre sale el periodo entero (los días sin nada también dicen algo) y, al pasar por uno, su detalle.
import { html, useMemo, useState, cx } from './lib.js';

const dayName = (d) => new Date(`${d}T12:00`).toLocaleDateString('es', { day: 'numeric', month: 'short' });
const DAY = 864e5, isoDay = (t) => new Date(t).toISOString().slice(0, 10);

/**
 * byDay: { 'AAAA-MM-DD': v }. `value(v)` es la altura, `bad(v)` la parte con error (abajo, en rojo) y `say(v)` lo que se
 * lee de ese día. Sin `days`, desde el primer día que haya.
 */
export function DayBars({ byDay = {}, days, value, bad, say, label, none = 'nada' }) {
  const [at, setAt] = useState(null);
  const list = useMemo(() => {
    const first = Object.keys(byDay).sort()[0], n = days || Math.min(120, Math.max(7, Math.round((Date.parse(isoDay(Date.now())) - Date.parse(first || isoDay(Date.now()))) / DAY) + 1));
    return Array.from({ length: n }, (_, i) => { const d = isoDay(Date.now() - (n - 1 - i) * DAY); return [d, byDay[d]]; });
  }, [byDay, days]);
  const max = Math.max(1, ...list.map(([, v]) => (v ? value(v) : 0))), top = list.reduce((m, x) => (x[1] && (!m || value(x[1]) > value(m[1])) ? x : m), null);
  const shown = list.find(([d]) => d === at) || top;
  return html`<figure class="daybars" role="img" aria-label=${`${label}. ${top ? `El día con más, ${dayName(top[0])}: ${say(top[1])}` : 'Sin datos'}`}>
    <div class="daybars-plot" onPointerLeave=${() => setAt(null)}>${list.map(([d, v]) => { const e = v && bad ? bad(v) : 0, n = v ? value(v) : 0; return html`<span key=${d} class=${cx(d === at && 'on')} onPointerEnter=${() => setAt(d)}>${n - e > 0 && html`<i style=${`height:${Math.max(3, ((n - e) / max) * 100)}%`} />`}${e > 0 && html`<i class="bad" style=${`height:${Math.max(3, (e / max) * 100)}%`} />`}</span>`; })}</div>
    <figcaption><span>${dayName(list[0][0])}</span><b>${shown && html`${at ? '' : 'El que más: '}${dayName(shown[0])} · <span>${shown[1] ? say(shown[1]) : none}</span>`}</b><span>hoy</span></figcaption>
  </figure>`;
}
