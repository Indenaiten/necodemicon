// Temas: la galería de los ajustes, el editor con vista previa en vivo y subir o descargar temas en JSON.
// El servidor valida y guarda (src/themes.js); aquí se repite themeCss para previsualizar sin guardar.
import { html, useEffect, useRef, useState } from './lib.js';
import { get, post, put, del } from './api.js';
import { Icon } from './icons.js';
import { Btn, Card, Dialog, Loaded, Menu, Note, Seg, attempt, confirm, open, toast, useLoad } from './ui.js';
import { hub, saveSettings } from './state.js';

const MAIN = ['accent', 'bg', 'surface', 'sidebar', 'border', 'text', 'text-2'];

/** Igual que en el servidor: deriva del acento los tonos suaves, el foco y el fondo de la página. */
export function themeCss(t) {
  const block = (vars, dark) => {
    const v = { ...vars }, a = v.accent;
    // El fondo de los campos (solo lo tiene el modo oscuro) sigue al fondo y a las tarjetas del tema.
    if (dark && v.bg && !v.field) v.field = `color-mix(in srgb, ${v.bg} 55%, ${v.surface || v.bg})`;
    if (a) {
      const mix = (pct) => `color-mix(in srgb, ${a} ${pct}%, transparent)`;
      v['accent-soft'] ??= mix(14); v.active ??= mix(13); v.glow ??= mix(26); v['accent-strong'] ??= v['accent-text'] || a; v['accent-text'] ??= a;
      v.focus = `0 0 0 2px var(--surface), 0 0 0 4px ${mix(50)}`;
      v.page = `radial-gradient(900px 400px at 85% -10%, ${mix(16)}, transparent 70%), radial-gradient(700px 360px at 0% 110%, ${mix(7)}, transparent 70%), var(--bg)`;
      if (!dark) v['cover-fg'] = 'var(--text-2)';
      v.cover = `radial-gradient(420px 130px at 78% 0%, ${mix(28)}, transparent 70%), radial-gradient(520px 170px at 24% -20%, ${mix(48)}, transparent 70%), linear-gradient(110deg, var(--surface-3), var(--surface) 55%, var(--surface-2))`;
    }
    return Object.entries(v).filter(([, x]) => String(x ?? '').trim()).map(([k, x]) => `--${k}:${x}`).join(';');
  };
  const light = block(t?.light || {}), dark = block(t?.dark || {}, true);
  return `${light ? `html:root:not([data-theme='dark']){${light}}` : ''}${dark ? `html[data-theme='dark']{${dark}}` : ''}`;
}
const inline = (vars) => Object.entries(vars || {}).filter(([, v]) => v).map(([k, v]) => `--${k}:${v}`).join(';');
const asFile = (t) => JSON.stringify({ name: t.name, description: t.description || undefined, author: t.author || undefined, light: t.light, dark: t.dark }, null, 2);
const download = (t) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([asFile(t)], { type: 'application/json' }));
  a.download = `${t.id || 'tema'}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/** Mini dashboard con los colores del tema, en claro y en oscuro (data-theme en el propio elemento). */
const Swatch = ({ t }) => html`<div class="th-swatch" aria-hidden="true">${['light', 'dark'].map((m) => html`
  <div key=${m} class="th-half" data-theme=${m} style=${inline(t[m])}>
    <span class="th-side"><i /><i /><i /></span>
    <span class="th-main"><span class="th-card"><b /><i /><i class="short" /><span class="th-btn" /></span></span>
  </div>`)}</div>`;

function Gallery({ st, current, onEdit }) {
  const use = (t) => attempt(async () => { const r = await put('/api/hub/theme', { id: t.id }); window.necoTheme.skin(r.skin.css); hub.set((s) => ({ data: { ...s.data, settings: { ...s.data.settings, skin: t.id }, skin: r.skin } })); await st.reload(); });
  const remove = async (t) => {
    if (!await confirm({ title: `¿Eliminar el tema ${t.name}?`, text: 'Se borra su fichero de este ordenador. Si lo estás usando, vuelves al Arcano.', yes: 'Eliminar', danger: true })) return;
    const r = await attempt(() => del(`/api/hub/themes/${encodeURIComponent(t.id)}`), 'Tema eliminado');
    if (r) { window.necoTheme.skin(r.skin.css); await st.reload(); }
  };
  return html`<div class="th-grid" role="radiogroup" aria-label="Tema">${st.data.themes.map((t) => html`
    <div key=${t.id} class=${`th-item${t.id === current ? ' on' : ''}${t.error ? ' broken' : ''}`}>
      <button type="button" class="th-pick" role="radio" aria-checked=${t.id === current} disabled=${!!t.error} title=${t.error || `Usar ${t.name}`} onClick=${() => use(t)}>
        <${Swatch} t=${t} />
        <span class="th-name"><b>${t.name}</b>${t.id === current && html`<${Icon} name="check" size=${14} />`}</span>
        <small>${t.error ? `No se puede usar: ${t.error}` : t.description || (t.author ? `De ${t.author}` : 'Tema propio')}</small>
      </button>
      <${Menu} size="sm" kind="ghost" class="th-menu" title=${`Más opciones de ${t.name}`} items=${() => [
        t.custom && !t.error && { label: 'Editar', icon: 'edit', run: () => onEdit(t) },
        !t.custom && { label: 'Duplicar y cambiar', icon: 'copy', run: () => onEdit({ ...t, id: null, name: `${t.name} (copia)`, custom: true }) },
        !t.error && { label: 'Descargar (.json)', icon: 'download', run: () => download(t) },
        t.custom && '-', t.custom && { label: 'Eliminar', icon: 'trash', danger: true, run: () => remove(t) },
      ]} />
    </div>`)}</div>`;
}

/** Un color: el selector nativo (solo admite #rrggbb) y el texto, que admite rgb(), hsl()… */
function ColorField({ name, label, value, base, set }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value || '') ? value : /^#[0-9a-f]{6}$/i.test(base || '') ? base : '#888888';
  return html`<label class="th-color">
    <input type="color" value=${hex} aria-label=${label} onInput=${(e) => set(e.target.value)} />
    <span class="grow"><b>${label}</b><input class="mono" value=${value || ''} placeholder=${base || 'sin cambiar'} spellcheck=${false} aria-label=${`${label} (valor)`} onInput=${(e) => set(e.target.value.trim())} /></span>
    ${value && html`<button type="button" class="icon-btn" title="Volver al valor de la piel" aria-label=${`Quitar ${label}`} onClick=${() => set('')}><${Icon} name="undo" size=${13} /></button>`}
  </label>`;
}

/** Valores de la piel arcana en cada modo, para que el editor enseñe de qué parte cada color. */
function baseVars(vars) {
  const out = { light: {}, dark: {} }, probe = document.createElement('div');
  document.body.appendChild(probe);
  for (const m of ['light', 'dark']) {
    probe.dataset.theme = m;
    const cs = getComputedStyle(probe);
    for (const k of Object.keys(vars)) out[m][k] = cs.getPropertyValue(`--${k}`).trim();
  }
  probe.remove();
  return out;
}

function Editor({ close, theme, vars }) {
  const [t, setT] = useState(() => ({ name: theme?.name || 'Mi tema', description: theme?.description || '', author: theme?.author || '', light: { ...(theme?.light || {}) }, dark: { ...(theme?.dark || {}) } }));
  const [mode, setMode] = useState(() => document.documentElement.dataset.theme || 'dark');
  const [all, setAll] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(null);
  const base = useRef(null);
  if (!base.current) base.current = baseVars(vars);
  const was = useRef(document.documentElement.dataset.theme);
  // Vista previa en vivo: el tema se pinta en toda la página mientras se edita, y se deshace al cerrar sin guardar.
  useEffect(() => { window.necoTheme.preview(themeCss(t)); }, [t]);
  useEffect(() => { document.documentElement.dataset.theme = mode; }, [mode]);
  useEffect(() => () => { document.documentElement.dataset.theme = was.current; window.necoTheme.preview(null); }, []);
  const set = (m, k, v) => { setError(null); setT((x) => ({ ...x, [m]: { ...x[m], [k]: v } })); };
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const clean = { ...t, light: Object.fromEntries(Object.entries(t.light).filter(([, v]) => v)), dark: Object.fromEntries(Object.entries(t.dark).filter(([, v]) => v)) };
      const r = await post('/api/hub/themes', { theme: clean, id: theme?.custom ? theme.id : undefined, use: true });
      window.necoTheme.skin(r.skin.css);
      hub.set((s) => ({ data: { ...s.data, settings: { ...s.data.settings, skin: r.theme.id }, skin: r.skin } }));
      toast('Tema guardado y en uso');
      close(r.theme);
    } catch (e) { setError(e.message); setBusy(false); }
  };
  const keys = all ? Object.keys(vars) : MAIN;
  return html`<${Dialog} side width=${520} icon="sun" title=${theme?.custom && theme.id ? `Editar ${theme.name}` : 'Nuevo tema'} onClose=${() => !busy && close()}
      foot=${html`<${Btn} kind="ghost" icon="download" onClick=${() => download({ ...t, id: theme?.id })}>Descargar<//><span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" busy=${busy} onClick=${save}>Guardar y usar<//>`}>
    <p class="intro">Los cambios se ven ya en toda la página. Lo que no cambies sale de la piel arcana, y los tonos suaves y el brillo se calculan del acento.</p>
    <div class="field"><label class="label" for="th-name">Nombre</label><input id="th-name" value=${t.name} onInput=${(e) => setT((x) => ({ ...x, name: e.target.value }))} /></div>
    <div class="field"><label class="label" for="th-desc">Descripción <em>opcional</em></label><input id="th-desc" value=${t.description} onInput=${(e) => setT((x) => ({ ...x, description: e.target.value }))} /></div>
    <div class="th-modebar"><${Seg} label="Modo que editas" value=${mode} options=${[{ id: 'light', name: 'Claro', icon: 'sun' }, { id: 'dark', name: 'Oscuro', icon: 'moon' }]} onChange=${setMode} /><span class="grow" /><button type="button" class="linkish" onClick=${() => setAll(!all)}>${all ? 'Solo los principales' : `Todos los colores (${Object.keys(vars).length})`}</button></div>
    <div class="th-colors">${keys.map((k) => html`<${ColorField} key=${mode + k} name=${k} label=${vars[k]} value=${t[mode][k]} base=${base.current[mode][k]} set=${(v) => set(mode, k, v)} />`)}</div>
    ${error && html`<p class="th-error" role="alert"><${Icon} name="alert" size=${14} />${error}</p>`}
  <//>`;
}

/** La tarjeta «Aspecto» de los ajustes del equipo: modo claro u oscuro y el tema de colores. */
export function Appearance({ s }) {
  const st = useLoad(() => get('/api/hub/themes'), []);
  const file = useRef();
  const edit = async (theme) => { if (await open(Editor, { theme, vars: st.data.vars })) await st.reload(); };
  const upload = async (f) => {
    if (!f) return;
    const r = await attempt(async () => {
      if (f.size > 64 * 1024) throw new Error('El fichero es demasiado grande para ser un tema');
      let theme;
      try { theme = JSON.parse(await f.text()); } catch { throw new Error('El fichero no es un JSON válido'); }
      return post('/api/hub/themes', { theme, use: true });
    }, (x) => `Tema «${x.theme.name}» añadido y en uso`);
    if (r) { window.necoTheme.skin(r.skin.css); hub.set((x) => ({ data: { ...x.data, settings: { ...x.data.settings, skin: r.theme.id }, skin: r.skin } })); await st.reload(); }
  };
  const { langs, spoken } = hub.use().data;
  return html`<${Card} icon="sun" title="Aspecto" desc="El idioma, el modo y los colores del dashboard en este ordenador."
      actions=${html`<${Btn} size="sm" icon="upload" onClick=${() => file.current.click()}>Subir tema<//><${Btn} size="sm" icon="plus" onClick=${() => edit(null)} disabled=${!st.data}>Crear tema<//>`}>
    <input ref=${file} type="file" accept=".json,application/json" hidden onChange=${(e) => { void upload(e.target.files[0]); e.target.value = ''; }} />
    <div class="setting"><div class="grow"><b>Idioma</b><small>El de Necodemicon y sus apps. Lo que escribís tú, tu equipo y la IA se queda como está.</small></div><${Seg} label="Idioma" value=${s.lang} options=${Object.entries(langs).map(([id, name]) => ({ id, name }))} onChange=${(lang) => attempt(async () => { await saveSettings({ lang }); location.reload(); })} /></div>
    ${spoken !== s.lang && html`<${Note}>Los avisos del programa y la consola cambiarán de idioma la próxima vez que abras Necodemicon.<//>`}
    <div class="setting"><div class="grow"><b>Modo</b><small>De noche, de día o el que use tu sistema.</small></div><${Seg} label="Modo" value=${s.theme} options=${[{ id: 'dark', name: 'Oscuro', icon: 'moon' }, { id: 'light', name: 'Claro', icon: 'sun' }, { id: 'auto', name: 'Sistema', icon: 'settings' }]} onChange=${(theme) => attempt(() => saveSettings({ theme }))} /></div>
    <${Loaded} from=${st} rows=${1} height=${150}>${(d) => html`<${Gallery} st=${st} current=${d.current} onEdit=${edit} />`}<//>
    <p class="muted th-hint">Un tema es un JSON con <code>name</code> y los colores de <code>light</code> y <code>dark</code>. Los propios se guardan en <code>~/.necodemicon/themes/</code>; descarga uno para ver el formato.</p>
  <//>`;
}
