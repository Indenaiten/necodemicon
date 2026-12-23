// Editor de texto con vista previa: páginas, memoria, recursos y manifiestos. Avisa antes de perder cambios.
import { html, useEffect, useRef, useState, cx } from './lib.js';
import { Btn, Note, Seg, confirm } from './ui.js';
import { setGuard } from './router.js';
import { Markdown } from './md.js';

const wide = matchMedia('(min-width: 1180px)');
/**
 * `value`: texto guardado. `onSave(texto)` lo guarda (si falla, el error se ve aquí y no se pierde nada).
 * Con `preview` (props de Markdown) se puede ver el resultado al lado.
 */
export function Editor({ value, onSave, onClose, preview, label, saveLabel = 'Guardar', hint, extra }) {
  const [base, setBase] = useState(value), [text, setText] = useState(value), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(preview && wide.matches ? 'split' : 'write');
  const area = useRef(), leave = useRef(false), shown = useRef();
  const dirty = text !== base;
  const discard = () => confirm({ title: '¿Salir sin guardar?', text: 'Se perderán los cambios que has hecho en el texto.', yes: 'Salir sin guardar', no: 'Seguir editando', danger: true });
  useEffect(() => { area.current?.focus(); area.current?.setSelectionRange(0, 0); if (area.current) area.current.scrollTop = 0; }, []);
  useEffect(() => { setBase(value); setText(value); }, [value]);
  useEffect(() => { setGuard(dirty ? discard : null); return () => setGuard(null); }, [dirty]);
  const save = async () => {
    if (busy) return false;
    setBusy(true); setError(null);
    try { await onSave(text); setBase(text); return true; } catch (e) { setError(e.message); return false; } finally { setBusy(false); }
  };
  const close = async () => { if (!dirty || await discard()) { setGuard(null); onClose(); } };
  const onKey = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); return; }
    // El tabulador sangra; con Esc y luego Tab se sale del texto con el teclado.
    if (e.key === 'Escape') { leave.current = true; return; }
    if (e.key === 'Tab' && !e.shiftKey && !leave.current) { e.preventDefault(); document.execCommand('insertText', false, '  '); return; }
    if (e.key !== 'Shift') leave.current = false;
  };
  const sync = (e) => { const p = shown.current, t = e.currentTarget; if (p) p.scrollTop = (t.scrollTop / Math.max(1, t.scrollHeight - t.clientHeight)) * (p.scrollHeight - p.clientHeight); };
  return html`<div class="editor">
    <div class="editor-bar">
      ${preview && html`<${Seg} label="Cómo se ve" value=${mode} options=${[{ id: 'write', name: 'Escribir', icon: 'edit' }, { id: 'split', name: 'Los dos', icon: 'sidebar' }, { id: 'view', name: 'Resultado', icon: 'eye' }]} onChange=${setMode} />`}
      ${hint && html`<span class="muted small">${hint}</span>`}<span class="grow" />
      ${dirty && html`<span class="muted small">Sin guardar</span>`}${extra}
      ${onClose && html`<${Btn} kind="ghost" onClick=${close}>${dirty ? 'Cancelar' : 'Cerrar'}<//>`}
      <${Btn} kind="primary" icon="check" busy=${busy} disabled=${!dirty} title="Ctrl S" onClick=${save}>${saveLabel}<//>
    </div>
    ${error && html`<${Note} kind="error">${error}<//>`}
    <div class=${cx('editor-panes', preview && mode === 'split' && 'two')}>
      ${mode !== 'view' && html`<textarea ref=${area} class="mono" aria-label=${label || 'Texto'} spellcheck=${!!preview} value=${text} onInput=${(e) => setText(e.target.value)} onKeyDown=${onKey} onScroll=${mode === 'split' ? sync : undefined} />`}
      ${preview && mode !== 'write' && html`<div class="editor-view" ref=${shown}><${Markdown} text=${text} ...${preview} /></div>`}
    </div>
  </div>`;
}
