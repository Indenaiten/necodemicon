// Las personas: su foto (la suya, la de GitHub o sus iniciales) y el menú de quien usa este ordenador.
import { html, store, useEffect, useLayoutEffect, useRef, useState, cx } from './lib.js';
import { get, put } from './api.js';
import { Menu, toast } from './ui.js';
import { hub } from './state.js';
import { currentRoute, projectHref } from './router.js';

export const me = store({ data: null });
export const loadMe = () => get('/api/hub/me').then((data) => { me.set({ data }); return data; }, () => null);
export const saveMe = async (patch, ok) => { const data = await put('/api/hub/me', patch); me.set({ data }); if (ok) toast(ok); return data; };
/** Lo mío se abre donde se está: dentro del proyecto, si se está en uno, para no perder su menú. */
export const meHref = (tab = '') => { const r = currentRoute(); return r.scope === 'project' ? projectHref(r.id, 'me', tab) : `/me${tab ? `/${tab}` : ''}`; };
/** Lo que la IA sabe de mí va con el resto de la memoria. */
export const myMemoryHref = () => { const r = currentRoute(); return r.scope === 'project' ? projectHref(r.id, 'memory', 'personal') : '/memory'; };

export const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
export const hue = (n) => [...String(n)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 11);

/** ¿Es quien usa este ordenador? Por el nombre o el correo con el que firma los commits. */
const isMe = (m, name, email) => !!m && ((email && email.toLowerCase() === m.git?.email?.toLowerCase()) || (!!name && [m.git?.name, m.name].includes(name)));
/** La foto de una persona. `mine`: es la de quien usa este ordenador (sin él, se mira por su nombre y su correo). Las de GitHub, solo si se han activado en Mi perfil. */
export function Photo({ name, email, github, mine, size = 40, class: cls }) {
  const s = hub.use().data?.settings, m = me.use().data;
  mine ??= isMe(m, name, email);
  const src = mine && m?.photo ? `/api/hub/me/photo?v=${m.photo}` : github && s?.githubPhotos ? `/api/hub/github/${encodeURIComponent(github)}` : null;
  const [bad, setBad] = useState(null);
  useEffect(() => { if (src && bad && bad !== src) setBad(null); }, [src]);
  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * .36)}px;--h:${hue(name)}`;
  return src && bad !== src ? html`<img class=${cx('pf-person', cls)} src=${src} alt="" style=${style} onError=${() => setBad(src)} />` : html`<span class=${cx('pf-person', cls)} style=${style} aria-hidden="true">${initials(name)}</span>`;
}

/** Quién soy, en la barra de arriba: mi perfil, mi memoria, mis contraseñas y el perfil del proyecto. */
export function MeMenu({ project }) {
  const { data } = me.use();
  useEffect(() => { if (!me.get().data) void loadMe(); }, []);
  if (!data) return null;
  const go = (view, sub) => projectHref(project.id, view, sub);
  return html`<${Menu} class="me-btn" title=${`${data.name}: tu perfil`} items=${[
    { title: data.name }, { label: 'Mi perfil', icon: 'user', href: meHref() }, { label: 'Memoria personal', icon: 'memory', hint: 'Lo que la IA sabe de ti', href: myMemoryHref() }, { label: 'Mis contraseñas', icon: 'lock', href: meHref('passwords') },
    ...(project ? ['-', { label: 'Perfil del proyecto', icon: 'info', href: go('profile') }, { label: 'Ajustes del proyecto', icon: 'settings', href: go('settings') }] : []),
    '-', { label: 'Ajustes de este ordenador', icon: 'sliders', href: '/settings' }]}><${Photo} name=${data.name} github=${data.github} mine size=${28} /><//>`;
}

/** Días con actividad, una columna por semana. Una sola tinta: más intensa, más commits. */
export function Heatmap({ days }) {
  const [tip, setTip] = useState(null), box = useRef(), [weeks, setWeeks] = useState(26);
  // Tantas semanas como quepan, hasta un año: así ocupa el ancho sin que los días crezcan.
  useLayoutEffect(() => { const fit = () => setWeeks(Math.max(10, Math.min(53, Math.floor((box.current.clientWidth - 17) / 17)))), o = new ResizeObserver(fit); fit(); o.observe(box.current); return () => o.disconnect(); }, []);
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const end = new Date(today); end.setDate(end.getDate() + (7 - (end.getDay() || 7)));
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const max = Math.max(1, ...Object.values(days)), step = (n) => (n ? Math.min(4, Math.ceil((n / Math.max(4, max)) * 4)) : 0);
  const cols = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => { const x = new Date(end); x.setDate(x.getDate() - (weeks - 1 - w) * 7 - (6 - d)); return x > today ? null : { d: x, n: days[key(x)] || 0 }; }));
  const say = (c) => `${c.n === 1 ? '1 commit' : `${c.n || 'Ningún'} ${c.n ? 'commits' : 'commit'}`} el ${c.d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}`;
  let last = -1;
  return html`<div ref=${box} class="heat" role="img" aria-label=${`Commits por día en las últimas ${weeks} semanas`} onMouseLeave=${() => setTip(null)}>
    <div class="heat-days" aria-hidden="true"><i /><span>L</span><i /><span>X</span><i /><span>V</span><i /><i /></div>
    ${cols.map((col, i) => { const first = col.find(Boolean)?.d, m = first?.getMonth(), show = first && m !== last && first.getDate() <= 7; if (show) last = m; return html`<div key=${i} class="heat-col"><small>${show ? first.toLocaleDateString('es', { month: 'short' }).replace('.', '') : ''}</small>${col.map((c, j) => (c ? html`<i key=${j} class=${`h${step(c.n)}`} onMouseEnter=${() => setTip(say(c))} title=${say(c)} />` : html`<i key=${j} class="none" />`))}</div>`; })}
  </div>
  <div class="heat-foot"><span class="grow muted small" aria-live="polite">${tip || 'Pasa por un día para ver cuántos'}</span><small class="muted">Menos</small>${[0, 1, 2, 3, 4].map((n) => html`<i key=${n} class=${`h${n}`} />`)}<small class="muted">Más</small></div>`;
}
