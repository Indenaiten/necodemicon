// Editor de texto para ficheros de configuración (YAML, JSON, Dockerfile): números de línea, Tab que sangra con dos
// espacios, la línea con error marcada y saltar a una línea. Sin dependencias: para ficheros cortos sobra.
import { html, useRef, cx } from './lib.js';

/** Selecciona la línea n (desde 1) y la deja a la vista. */
export function goToLine(ta, n) {
  if (!ta || !n) return;
  const lines = ta.value.split('\n');
  const start = lines.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0);
  ta.focus();
  ta.setSelectionRange(start, start + (lines[n - 1] || '').length);
  ta.scrollTop = Math.max(0, (n - 5) * 20);
}

export function CodeArea({ value, onChange, errorLine, label = 'Contenido', taRef, class: cls, readOnly }) {
  const own = useRef(), gutter = useRef();
  const ta = taRef || own;
  const lines = value.split('\n').length;
  return html`<div class=${cx('code-area', cls)}>
    <div ref=${gutter} class="code-gutter" aria-hidden="true">${Array.from({ length: lines }, (_, i) => html`<span key=${i} class=${cx(errorLine === i + 1 && 'bad')}>${i + 1}</span>`)}</div>
    <textarea ref=${ta} class="mono code-text" value=${value} spellcheck="false" aria-label=${label} wrap="off" readOnly=${readOnly}
      onInput=${(e) => onChange(e.target.value)} onScroll=${(e) => { if (gutter.current) gutter.current.scrollTop = e.target.scrollTop; }}
      onKeyDown=${(e) => {
        if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        const t = e.target, s = t.selectionStart, end = t.selectionEnd;
        if (e.shiftKey) { // quita dos espacios al principio de la línea
          const ls = t.value.lastIndexOf('\n', s - 1) + 1;
          if (t.value.slice(ls, ls + 2) === '  ') { t.setRangeText('', ls, ls + 2, 'preserve'); t.setSelectionRange(Math.max(ls, s - 2), Math.max(ls, end - 2)); }
        } else t.setRangeText('  ', s, end, 'end');
        onChange(t.value);
      }} />
  </div>`;
}
