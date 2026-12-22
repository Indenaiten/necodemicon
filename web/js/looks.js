// El aspecto de las cosas que tienen cara: elegir una imagen, y el icono o la imagen de cada workspace.
import { html, useRef, useState, cx } from './lib.js';
import { enc } from './api.js';
import { Icon } from './icons.js';
import { Btn, Dialog, Note, open, toast } from './ui.js';
import { project, refresh } from './state.js';
import { navigate, projectHref } from './router.js';

/** Lee una imagen elegida o soltada y la devuelve como data URL. */
export const readImage = (file) => new Promise((resolve, reject) => {
  if (!file) { resolve(null); return; }
  if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) { reject(new Error('Elige una imagen PNG, JPG, WebP, GIF o SVG')); return; }
  if (file.size > 2 * 1024 * 1024) { reject(new Error('La imagen pesa más de 2 MB: usa una más pequeña')); return; }
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('No se ha podido leer la imagen'));
  r.readAsDataURL(file);
});

const COLORS = ['#7c3aed', '#4f46e5', '#0284c7', '#0d9488', '#16a34a', '#65a30d', '#d97706', '#dc2626', '#db2777', '#c026d3', '#475569', '#78350f'];
const ICONS = ['home', 'layers', 'cube', 'puzzle', 'grid', 'diagram', 'code', 'terminal', 'server', 'cloud', 'globe', 'api', 'bolt', 'flask', 'rule', 'shield', 'key', 'store', 'gift', 'chart', 'activity', 'users', 'user', 'chat', 'bot', 'wand', 'graph', 'board', 'docs', 'notebook', 'image', 'camera', 'film', 'music', 'folder', 'repo', 'heart', 'star', 'sun', 'moon'];

export const wsName = (ws) => (ws === 'root' ? 'main' : ws);
/** El icono o la imagen de un workspace del proyecto abierto. */
export function WsIcon({ ws, size = 20, look: given, src: preview }) {
  const { info } = project.use(), look = given || info?.looks?.[ws] || { icon: 'layers', color: '#7c3aed' };
  const src = preview !== undefined ? preview : look.image ? `${info.base}/api/workspaces/${enc(ws)}/image?v=${look.image}` : null;
  return src ? html`<img class="ws-icon" src=${src} width=${size} height=${size} alt="" />`
    : html`<span class="ws-icon" style=${`--c:${look.color};width:${size}px;height:${size}px`} aria-hidden="true"><${Icon} name=${look.icon} size=${Math.round(size * .6)} /></span>`;
}

function Editor({ ws, close }) {
  const { api, info, id } = project.get(), old = ws && info.looks?.[ws], input = useRef();
  const [v, setV] = useState({ name: '', description: old?.description || '', icon: old?.icon || 'layers', color: old?.color || COLORS[Math.floor(Math.random() * 6)], image: undefined });
  const [error, setError] = useState(null), [busy, setBusy] = useState(false), set = (x) => { setError(null); setV((y) => ({ ...y, ...x })); };
  const src = v.image !== undefined ? v.image : old?.image ? `${info.base}/api/workspaces/${enc(ws)}/image?v=${old.image}` : null;
  const pick = async (f) => { try { const image = await readImage(f); if (image) set({ image }); } catch (e) { setError(e.message); } };
  const save = async (e) => {
    e?.preventDefault(); setBusy(true);
    try {
      const name = ws || v.name.trim();
      if (!ws) await api.post('/workspaces', { name, description: v.description });
      await api.put(`/workspaces/${enc(name)}/look`, { icon: v.icon, color: v.color, image: v.image, description: ws && ws !== 'root' ? v.description : undefined });
      await refresh({ info: true });
      close(true);
      if (ws) toast('Workspace guardado'); else void navigate(projectHref(id, name));
    } catch (err) { setError(err.message); setBusy(false); }
  };
  const reset = async () => { setBusy(true); try { await api.put(`/workspaces/${enc(ws)}/look`, { reset: true }); await refresh({ info: true }); close(true); } catch (err) { setError(err.message); setBusy(false); } };
  return html`<${Dialog} title=${ws ? `Workspace ${wsName(ws)}` : 'Nuevo workspace'} icon="layers" width=${560} onClose=${() => close()} foot=${html`${old?.custom && html`<${Btn} kind="ghost" onClick=${reset}>Icono de siempre<//>`}<span class="grow" /><${Btn} kind="ghost" onClick=${() => close()}>Cancelar<//><${Btn} kind="primary" icon="check" busy=${busy} disabled=${!ws && !v.name.trim()} onClick=${save}>${ws ? 'Guardar' : 'Crear workspace'}<//>`}>
    <form class="ws-edit" onSubmit=${save}>
      ${!ws && html`<p class="muted">Un espacio dentro del proyecto con sus propios asistentes, repositorios y recursos. Hereda lo que haya en main.</p>`}
      <div class="ws-top"><${WsIcon} ws=${ws} size=${76} look=${v} src=${src} />
        <div class="grow">${!ws && html`<label class="field"><span class="label">Nombre</span><input class="mono" value=${v.name} placeholder="backend" autofocus required onInput=${(e) => set({ name: e.target.value })} /></label>`}
          ${ws !== 'root' ? html`<label class="field"><span class="label">Para qué es <em>opcional</em></span><input value=${v.description} onInput=${(e) => set({ description: e.target.value })} /></label>` : html`<p class="muted">El workspace principal. Los demás heredan de él.</p>`}</div></div>
      <div class="ws-img"><${Btn} size="sm" icon="image" onClick=${() => input.current.click()}>${src ? 'Cambiar la imagen' : 'Usar una imagen'}<//>${src && html`<${Btn} size="sm" kind="ghost" icon="x" onClick=${() => set({ image: null })}>Quitarla y usar un icono<//>`}
        <input ref=${input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden onChange=${(e) => { void pick(e.target.files[0]); e.target.value = ''; }} /></div>
      ${!src && html`<div role="radiogroup" aria-label="Color" class="ws-colors">${COLORS.map((c) => html`<button key=${c} type="button" role="radio" aria-checked=${v.color === c} aria-label=${`Color ${c}`} class="ava-color" style=${`--c:${c}`} onClick=${() => set({ color: c })} />`)}</div>
        <div role="radiogroup" aria-label="Icono" class="ws-icons">${ICONS.map((i) => html`<button key=${i} type="button" role="radio" aria-checked=${v.icon === i} aria-label=${`Icono ${i}`} class=${cx(v.icon === i && 'on')} onClick=${() => set({ icon: i })}><${Icon} name=${i} size=${19} /></button>`)}</div>`}
      <input type="submit" hidden />
    </form>
    ${error && html`<${Note} kind="error">${error}<//>`}
  <//>`;
}
export const newWorkspace = () => open(Editor);
export const editWorkspace = (ws) => open(Editor, { ws });
