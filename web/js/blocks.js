// Editor de bloques al estilo de Notion sobre Markdown normal: cada línea es un bloque (texto, títulos, listas, tareas,
// citas, avisos, código, separador, imagen, enlace a otra página o Markdown tal cual para lo demás, como las tablas).
//
//   /            menú para insertar o convertir el bloque          [[         enlazar otra página
//   # ## ###     títulos         - * +  lista     1.  numerada     [] tarea    > cita    ``` código    --- separador
//   Intro        bloque nuevo (en una lista, otro elemento; vacío, sale de la lista)
//   Retroceso    al principio, lo convierte en texto o lo junta con el anterior
//   Tab          sangra una lista          Ctrl+B / I / E / K   negrita, cursiva, código, enlace
//   Ctrl+Z / Y   deshacer y rehacer        Alt+↑ / ↓  mueve el bloque
//
// El contenido se guarda como Markdown: parse() lo convierte en bloques y serialize() lo devuelve.
import { html, useEffect, useLayoutEffect, useMemo, useRef, useState, cx } from './lib.js';
import { Icon } from './icons.js';
import { Markdown } from './md.js';

import { CALLOUTS, LIST, TEXTY, parse, serialize, uid } from './mdblocks.js';

export { parse, serialize };

/* ---------- Markdown en línea ⇄ HTML editable ---------- */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function inlineHtml(md) {
  const keep = [];
  const hold = (s) => `\u0001${keep.push(s) - 1}\u0001`;
  let t = String(md || '').replace(/`([^`]+)`/g, (_, c) => hold(`<code>${esc(c)}</code>`));
  t = t.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, to, label) => hold(`<a class="wl" data-ref="${esc(to.trim())}" contenteditable="false">${esc(label || to.trim())}</a>`));
  t = t.replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?\s*\)/g, (_, label, to) => hold(`<a href="${esc(to)}">${inlineHtml(label)}</a>`));
  t = esc(t).replace(/\*\*([^*]+?)\*\*/g, '<b>$1</b>').replace(/__([^_]+?)__/g, '<b>$1</b>')
    .replace(/(^|[^\w*])\*([^*\s](?:[^*]*?[^*\s])?)\*(?![\w*])/g, '$1<i>$2</i>').replace(/(^|[^\w_])_([^_\s](?:[^_]*?[^_\s])?)_(?![\w_])/g, '$1<i>$2</i>')
    .replace(/~~([^~]+?)~~/g, '<s>$1</s>').replace(/\n/g, '<br>');
  for (let i = 0; i < 3 && /\u0001/.test(t); i++) t = t.replace(/\u0001(\d+)\u0001/g, (_, n) => keep[n]);
  return t;
}
export function inlineMd(node) {
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { out += n.nodeValue.replace(/ /g, ' ').replace(/​/g, ''); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName, inner = () => inlineMd(n);
    const wrap = (m) => { const x = inner(); if (!x.trim()) return x; const lead = /^\s*/.exec(x)[0], tail = /\s*$/.exec(x)[0]; return `${lead}${m}${x.trim()}${m}${tail}`; };
    if (tag === 'BR') out += '\n';
    else if (n.classList.contains('wl') || n.dataset.ref) out += `[[${n.dataset.ref}]]`;
    else if (tag === 'B' || tag === 'STRONG' || (tag === 'SPAN' && /bold|[6-9]00/.test(n.style.fontWeight))) out += wrap('**');
    else if (tag === 'I' || tag === 'EM' || (tag === 'SPAN' && n.style.fontStyle === 'italic')) out += wrap('*');
    else if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') out += wrap('~~');
    else if (tag === 'CODE') out += `\`${n.textContent}\``;
    else if (tag === 'A' && n.getAttribute('href')) out += `[${inner()}](${n.getAttribute('href')})`;
    else if (tag === 'DIV' || tag === 'P') out += `${out && !out.endsWith('\n') ? '\n' : ''}${inner()}`;
    else out += inner();
  }
  return out;
}

/* ---------- el cursor ---------- */
const sel = () => window.getSelection();
function caretRange(el) { const s = sel(); if (!s.rangeCount) return null; const r = s.getRangeAt(0); return el.contains(r.startContainer) ? r : null; }
function textBefore(el) { const r = caretRange(el); if (!r) return null; const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset); return pre.toString(); }
function atStart(el) { const r = caretRange(el); return !!r && r.collapsed && textBefore(el) === '' && !beforeHasBr(el, r); }
function beforeHasBr(el, r) { const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset); return !!pre.cloneContents().querySelector?.('br, .wl'); }
function atEnd(el) { const r = caretRange(el); if (!r || !r.collapsed) return false; const post = document.createRange(); post.selectNodeContents(el); post.setStart(r.endContainer, r.endOffset); const f = post.cloneContents(); return post.toString() === '' && !f.querySelector?.('.wl, img'); }
function onEdgeLine(el, up) {
  const r = caretRange(el); if (!r) return false;
  const rects = r.getClientRects(), box = el.getBoundingClientRect();
  const rr = rects.length ? rects[0] : null;
  if (!rr) return up ? atStart(el) : atEnd(el);
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 22;
  return up ? rr.top - box.top < lh * 0.9 : box.bottom - rr.bottom < lh * 0.9;
}
/** Pone el cursor a `at` caracteres del principio (o al final con 'end'). */
function placeCaret(el, at) {
  el.focus({ preventScroll: true });
  const s = sel(), r = document.createRange();
  if (at === 'end' || at == null) { r.selectNodeContents(el); r.collapse(false); }
  else if (at === 'start' || at === 0) { r.selectNodeContents(el); r.collapse(true); }
  else {
    let left = at, done = false;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement.closest('.wl')) { left -= n.length; continue; }
      if (left <= n.length) { r.setStart(n, Math.max(0, left)); r.collapse(true); done = true; break; }
      left -= n.length;
    }
    if (!done) { r.selectNodeContents(el); r.collapse(false); }
  }
  s.removeAllRanges(); s.addRange(r);
  el.closest('.blk')?.scrollIntoView({ block: 'nearest' });
}

/* ---------- el menú «/» ---------- */
export const TYPES = [
  { id: 'p', name: 'Texto', icon: 'type', hint: 'Un párrafo', keys: 'texto parrafo p' },
  { id: 'h1', name: 'Título 1', icon: 'h1', hint: '#', keys: 'titulo encabezado h1 heading' },
  { id: 'h2', name: 'Título 2', icon: 'h2', hint: '##', keys: 'titulo encabezado h2 heading subtitulo' },
  { id: 'h3', name: 'Título 3', icon: 'h3', hint: '###', keys: 'titulo encabezado h3 heading' },
  { id: 'ul', name: 'Lista', icon: 'menu', hint: '-', keys: 'lista vinetas bullet ul' },
  { id: 'ol', name: 'Lista numerada', icon: 'ol', hint: '1.', keys: 'lista numerada ordenada ol numbered' },
  { id: 'todo', name: 'Tareas', icon: 'check', hint: '[]', keys: 'tareas todo checklist casilla pendiente' },
  { id: 'quote', name: 'Cita', icon: 'quote', hint: '>', keys: 'cita quote' },
  { id: 'callout', name: 'Aviso', icon: 'info', hint: 'Nota, consejo, aviso…', keys: 'aviso nota callout destacado importante consejo' },
  { id: 'code', name: 'Código', icon: 'code', hint: '```', keys: 'codigo code fragmento' },
  { id: 'hr', name: 'Separador', icon: 'minus', hint: '---', keys: 'separador linea divider hr' },
  { id: 'table', name: 'Tabla', icon: 'grid', hint: 'En Markdown', keys: 'tabla table' },
];
const INSERTS = [
  { id: 'image', name: 'Imagen', icon: 'image', hint: 'Sube, pega o arrastra', keys: 'imagen foto captura image' },
  { id: 'subpage', name: 'Subpágina', icon: 'file', hint: 'Una página dentro de esta', keys: 'pagina subpagina page nueva' },
  { id: 'link', name: 'Enlace a una página', icon: 'link', hint: '[[', keys: 'enlace link pagina wiki' },
  { id: 'database', name: 'Base de datos', icon: 'grid', hint: 'Tabla y tablero, como subpágina', keys: 'base de datos tabla tablero database kanban' },
];
const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function Popup({ at, children, onClose, class: cls }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const p = ref.current; if (!p) return;
    const h = p.offsetHeight, w = p.offsetWidth;
    const below = at.bottom + 6 + h <= innerHeight || at.top < h + 12;
    p.style.top = `${Math.max(8, below ? at.bottom + 6 : at.top - h - 6)}px`;
    p.style.left = `${Math.min(Math.max(8, at.left), innerWidth - w - 8)}px`;
    p.style.visibility = 'visible';
  });
  useEffect(() => { const out = (e) => { if (!ref.current?.contains(e.target)) onClose?.(); }; document.addEventListener('pointerdown', out, true); return () => document.removeEventListener('pointerdown', out, true); }, []);
  return html`<div ref=${ref} class=${cx('menu blk-pop', cls)} role="listbox" style="visibility:hidden" onPointerDown=${(e) => e.preventDefault()}>${children}</div>`;
}

function PickList({ items, active, onPick, empty }) {
  const ref = useRef();
  useEffect(() => { ref.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [active]);
  if (!items.length) return html`<div class="menu-title">${empty}</div>`;
  let lastGroup = null;
  return html`<div ref=${ref} class="blk-list">${items.map((it, i) => {
    const head = it.group && it.group !== lastGroup ? html`<div class="menu-title">${it.group}</div>` : null;
    lastGroup = it.group;
    return html`${head}<button key=${it.key || it.id} type="button" role="option" aria-selected=${i === active} class=${cx('blk-opt', i === active && 'on')} onClick=${() => onPick(it)}>
      <span class="blk-opt-ico">${it.emoji ? it.emoji : html`<${Icon} name=${it.icon || 'file'} size=${16} />`}</span><span class="grow"><b>${it.name}</b>${it.hint && html`<small>${it.hint}</small>`}</span></button>`;
  })}</div>`;
}

/* ---------- un bloque ---------- */
function Editable({ b, ed, tag = 'div', placeholder }) {
  const el = useRef(), last = useRef(null);
  useLayoutEffect(() => {
    if (b.text !== last.current) { el.current.innerHTML = inlineHtml(b.text); last.current = b.text; }
  }, [b.text]);
  useLayoutEffect(() => { ed.els.set(b.id, el.current); return () => ed.els.delete(b.id); }, [b.id]);
  const T = tag;
  return html`<${T} ref=${el} class="blk-text" contenteditable="true" spellcheck="true" data-ph=${placeholder}
    onInput=${() => { const md = inlineMd(el.current); last.current = md; ed.text(b.id, md, el.current); }}
    onKeyDown=${(e) => ed.key(e, b, el.current)} onPaste=${(e) => ed.paste(e, b, el.current)}
    onFocus=${() => ed.focused(b.id)} onClick=${(e) => { const a = e.target.closest('a'); if (a && (e.ctrlKey || e.metaKey || a.classList.contains('wl'))) { e.preventDefault(); if (a.dataset.ref) ed.openRef(a.dataset.ref); else window.open(a.href, '_blank', 'noopener'); } }} />`;
}

function CodeBlock({ b, ed }) {
  const ta = useRef();
  const fit = () => { const t = ta.current; if (t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; } };
  useLayoutEffect(fit, [b.text]);
  useLayoutEffect(() => { ed.els.set(b.id, ta.current); return () => ed.els.delete(b.id); }, [b.id]);
  return html`<div class="blk-code">
    <div class="blk-code-bar"><input class="blk-lang" value=${b.lang || ''} placeholder="lenguaje" aria-label="Lenguaje del código" list="blk-langs" onInput=${(e) => ed.patch(b.id, { lang: e.target.value.trim() })} />
      <button type="button" class="icon-btn" title="Copiar el código" onClick=${() => navigator.clipboard?.writeText(b.text || '')}><${Icon} name="copy" size=${14} /></button></div>
    <textarea ref=${ta} class="mono" spellcheck="false" value=${b.text || ''} rows="1" aria-label="Código"
      onInput=${(e) => { ed.text(b.id, e.target.value); fit(); }} onFocus=${() => ed.focused(b.id)}
      onKeyDown=${(e) => {
        if (e.key === 'Tab') { e.preventDefault(); const t = e.target, s = t.selectionStart; t.setRangeText('  ', s, t.selectionEnd, 'end'); ed.text(b.id, t.value); }
        else if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); ed.after(b.id); }
        else if (e.key === 'Backspace' && !e.target.value) { e.preventDefault(); ed.convert(b.id, 'p'); }
        else if (e.key === 'ArrowUp' && e.target.selectionStart === 0) { e.preventDefault(); ed.move(b.id, -1, 'end'); }
        else if (e.key === 'ArrowDown' && e.target.selectionStart === e.target.value.length) { e.preventDefault(); ed.move(b.id, 1, 'start'); }
        else ed.history(e);
      }} />
  </div>`;
}

function Block({ b, ed, index, num }) {
  const [over, setOver] = useState(null);
  let body;
  switch (b.type) {
    case 'h1': case 'h2': case 'h3': body = html`<${Editable} b=${b} ed=${ed} placeholder=${`Título ${b.type[1]}`} />`; break;
    case 'ul': body = html`<span class="blk-bullet" aria-hidden="true">${['•', '◦', '▪'][(b.indent || 0) % 3]}</span><${Editable} b=${b} ed=${ed} placeholder="Lista" />`; break;
    case 'ol': body = html`<span class="blk-num" aria-hidden="true">${num}.</span><${Editable} b=${b} ed=${ed} placeholder="Lista" />`; break;
    case 'todo': body = html`<input type="checkbox" class="blk-check" checked=${!!b.checked} aria-label="Hecha" onChange=${(e) => ed.patch(b.id, { checked: e.target.checked })} /><${Editable} b=${b} ed=${ed} placeholder="Tarea" />`; break;
    case 'quote': body = html`<${Editable} b=${b} ed=${ed} placeholder="Cita" />`; break;
    case 'callout': {
      const [name, icon] = CALLOUTS[b.kind] || CALLOUTS.note;
      body = html`<button type="button" class="blk-callout-ico" title=${`${name}: pulsa para cambiar el tipo`} onClick=${() => { const k = Object.keys(CALLOUTS); ed.patch(b.id, { kind: k[(k.indexOf(b.kind || 'note') + 1) % k.length] }); }}><${Icon} name=${icon} size=${17} /></button><${Editable} b=${b} ed=${ed} placeholder=${name} />`;
      break;
    }
    case 'code': body = html`<${CodeBlock} b=${b} ed=${ed} />`; break;
    case 'hr': body = html`<hr tabindex="0" ref=${(x) => (x ? ed.els.set(b.id, x) : ed.els.delete(b.id))} onKeyDown=${(e) => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); ed.remove(b.id, -1); } else if (e.key === 'Enter') { e.preventDefault(); ed.after(b.id); } else if (e.key === 'ArrowUp') ed.move(b.id, -1, 'end'); else if (e.key === 'ArrowDown') ed.move(b.id, 1, 'start'); }} />`; break;
    case 'image': body = html`<figure class="blk-img" tabindex="0" ref=${(x) => (x ? ed.els.set(b.id, x) : ed.els.delete(b.id))} onKeyDown=${(e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); ed.remove(b.id, -1); } else if (e.key === 'Enter') { e.preventDefault(); ed.after(b.id); } }}>
        <img src=${ed.imageUrl(b.src)} alt=${b.alt || ''} loading="lazy" />
        <figcaption><input value=${b.alt || ''} placeholder="Pie de foto (texto alternativo)" aria-label="Pie de foto" onInput=${(e) => ed.patch(b.id, { alt: e.target.value })} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); ed.after(b.id); } }} /></figcaption></figure>`; break;
    case 'page': {
      const p = ed.resolve(b.target);
      body = html`<a href="#" class=${cx('blk-page', !p && 'missing')} ref=${(x) => (x ? ed.els.set(b.id, x) : ed.els.delete(b.id))} onClick=${(e) => { e.preventDefault(); ed.openRef(b.target); }}
          onKeyDown=${(e) => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); ed.remove(b.id, -1); } else if (e.key === 'ArrowUp') { e.preventDefault(); ed.move(b.id, -1, 'end'); } else if (e.key === 'ArrowDown') { e.preventDefault(); ed.move(b.id, 1, 'start'); } }}>
        <span class="blk-page-ico">${p?.icon || html`<${Icon} name=${p?.db ? 'grid' : 'file'} size=${17} />`}</span><span class="grow">${p?.title || b.target}</span>${!p && html`<small>Sin crear: pulsa para crearla</small>`}</a>`;
      break;
    }
    case 'raw': body = html`<${RawBlock} b=${b} ed=${ed} />`; break;
    default: body = html`<${Editable} b=${b} ed=${ed} placeholder=${index === 0 && ed.count() === 1 ? 'Escribe algo, o pulsa «/» para títulos, listas, tareas, imágenes, subpáginas…' : 'Pulsa «/» para insertar'} />`;
  }
  return html`<div class=${cx('blk', `bt-${b.type}`, b.type === 'todo' && b.checked && 'done', b.type === 'callout' && `k-${b.kind || 'note'}`, over && `drop-${over}`)} style=${b.indent ? `--ind:${b.indent}` : ''} data-id=${b.id}
      onDragOver=${(e) => { if (!ed.dragging()) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setOver(e.clientY < r.top + r.height / 2 ? 'before' : 'after'); }}
      onDragLeave=${() => setOver(null)} onDrop=${(e) => { e.preventDefault(); const w = over; setOver(null); ed.dropOn(b.id, w); }}>
    <div class="blk-handle" contenteditable="false">
      <button type="button" class="blk-add" title="Añadir un bloque debajo (Alt+clic: encima)" tabindex="-1" onClick=${(e) => ed.addAt(b.id, e.altKey ? 'before' : 'after')}><${Icon} name="plus" size=${15} /></button>
      <button type="button" class="blk-grip" title="Arrastra para mover · clic para opciones" tabindex="-1" draggable="true"
        onDragStart=${(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); ed.dragStart(b.id); }} onDragEnd=${() => ed.dragStart(null)}
        onClick=${(e) => ed.blockMenu(b, e.currentTarget.getBoundingClientRect())}><${Icon} name="grip" size=${15} /></button>
    </div>
    <div class="blk-body">${body}</div>
  </div>`;
}

function RawBlock({ b, ed }) {
  const [edit, setEdit] = useState(!b.text);
  const ta = useRef();
  useLayoutEffect(() => { if (edit && ta.current) { ta.current.style.height = 'auto'; ta.current.style.height = `${ta.current.scrollHeight + 2}px`; } });
  useLayoutEffect(() => { const x = edit ? ta.current : null; if (x) ed.els.set(b.id, x); return () => ed.els.delete(b.id); }, [edit, b.id]);
  if (!edit) return html`<div class="blk-raw" tabindex="0" ref=${(x) => x && ed.els.set(b.id, x)} title="Pulsa para editar el Markdown" onClick=${() => setEdit(true)} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); setEdit(true); } }}><${Markdown} text=${b.text} image=${ed.imageUrl} /></div>`;
  return html`<textarea ref=${ta} class="mono blk-raw-edit" value=${b.text} spellcheck="false" aria-label="Markdown" autofocus onBlur=${() => b.text && setEdit(false)}
    onInput=${(e) => { ed.text(b.id, e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight + 2}px`; }}
    onKeyDown=${(e) => { if (e.key === 'Escape') { e.preventDefault(); setEdit(false); ed.after(b.id); } else if (e.key === 'Backspace' && !e.target.value) { e.preventDefault(); ed.convert(b.id, 'p'); } else ed.history(e); }} />`;
}

/* ---------- la barra de formato ---------- */
function FormatBar({ ed }) {
  const [at, setAt] = useState(null), [link, setLink] = useState(null);
  useEffect(() => {
    const on = () => {
      if (link !== null) return;
      const s = sel();
      if (!s.rangeCount || s.isCollapsed) { setAt(null); return; }
      const r = s.getRangeAt(0), el = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
      const host = el?.closest('.blk-text');
      if (!host || !ed.root.current?.contains(host)) { setAt(null); return; }
      const box = r.getBoundingClientRect();
      setAt({ top: box.top, bottom: box.bottom, left: box.left + box.width / 2 - 120, host });
    };
    document.addEventListener('selectionchange', on);
    return () => document.removeEventListener('selectionchange', on);
  }, [link]);
  if (!at) return null;
  const run = (cmd, val) => { document.execCommand(cmd, false, val); at.host.dispatchEvent(new Event('input', { bubbles: true })); };
  const code = () => { const s = sel(); if (!s.rangeCount) return; const t = s.toString(); document.execCommand('insertHTML', false, `<code>${esc(t)}</code>`); at.host.dispatchEvent(new Event('input', { bubbles: true })); };
  if (link !== null) {
    return html`<${Popup} at=${at} class="blk-fmt" onClose=${() => setLink(null)}><form class="blk-link" onSubmit=${(e) => { e.preventDefault(); const s = sel(); s.removeAllRanges(); s.addRange(link.range); if (link.url.trim()) run('createLink', /^[a-z]+:/i.test(link.url) ? link.url.trim() : `https://${link.url.trim()}`); else run('unlink'); setLink(null); setAt(null); }}>
      <input autofocus value=${link.url} placeholder="https://… (vacío quita el enlace)" onInput=${(e) => setLink({ ...link, url: e.target.value })} onKeyDown=${(e) => { if (e.key === 'Escape') { e.preventDefault(); setLink(null); } }} /><button class="btn btn-sm btn-primary">Enlazar</button></form><//>`;
  }
  const btn = (icon, title, fn) => html`<button type="button" class="icon-btn sm" title=${title} aria-label=${title} onPointerDown=${(e) => e.preventDefault()} onClick=${fn}><${Icon} name=${icon} size=${15} /></button>`;
  return html`<${Popup} at=${at} class="blk-fmt" onClose=${() => setAt(null)}>
    ${btn('bold', 'Negrita (Ctrl+B)', () => run('bold'))}${btn('italic', 'Cursiva (Ctrl+I)', () => run('italic'))}${btn('strike', 'Tachado', () => run('strikeThrough'))}${btn('code', 'Código (Ctrl+E)', code)}
    <span class="blk-fmt-sep" />${btn('link', 'Enlace (Ctrl+K)', () => { const s = sel(); const a = s.anchorNode?.parentElement?.closest('a'); setLink({ range: s.getRangeAt(0).cloneRange(), url: a?.getAttribute('href') || '' }); })}
    ${btn('x', 'Quitar el formato', () => run('removeFormat'))}
  <//>`;
}

/* ---------- el editor ---------- */
/**
 * value: Markdown. onChange(md) al cambiar (el que llama decide cuándo guardar).
 * pages: [{ id, title, icon, db }] para enlazar y para los bloques de página.
 * onOpenRef(target), onCreatePage(title|null, { database }) → Promise<{ id, title }>, onUpload(file) → Promise<src>, imageUrl(src) → url.
 */
export function BlockEditor({ value, onChange, pages = [], onOpenRef, onCreatePage, onUpload, imageUrl = (s) => s, readOnly }) {
  const [blocks, setBlocks] = useState(() => parse(value));
  const [menu, setMenu] = useState(null); // { kind: 'slash' | 'link' | 'block', id, at, q, active }
  const els = useRef(new Map()), focusReq = useRef(null), root = useRef(), drag = useRef(null), cur = useRef(null);
  const undo = useRef([]), redo = useRef([]), lastSnap = useRef(0), latest = useRef(blocks);
  latest.current = blocks;

  // Si el Markdown cambia desde fuera (otra página, una versión restaurada), se vuelve a leer.
  const emitted = useRef(value);
  useEffect(() => { if (value !== emitted.current) { emitted.current = value; setBlocks(parse(value)); undo.current = []; redo.current = []; } }, [value]);

  const commit = (next, { snap = true, focus } = {}) => {
    if (snap) { undo.current.push(latest.current); if (undo.current.length > 200) undo.current.shift(); redo.current = []; }
    latest.current = next;
    setBlocks(next);
    if (focus) focusReq.current = focus;
    const md = serialize(next);
    emitted.current = md;
    onChange?.(md);
  };
  useLayoutEffect(() => {
    const f = focusReq.current;
    if (!f) return;
    focusReq.current = null;
    const el = els.current.get(f.id);
    if (!el) return;
    if (el.isContentEditable) placeCaret(el, f.at);
    else { el.focus({ preventScroll: true }); if (el.setSelectionRange && f.at !== undefined) { const n = f.at === 'end' ? el.value.length : f.at === 'start' ? 0 : f.at; el.setSelectionRange(n, n); } el.scrollIntoView?.({ block: 'nearest' }); }
  });

  const byTitle = useMemo(() => { const m = new Map(); for (const p of pages) { const k = p.title.toLowerCase(); if (!m.has(k)) m.set(k, p); m.set(p.id.toLowerCase(), p); } return m; }, [pages]);
  const find = (i) => latest.current.findIndex((b) => b.id === i);
  const replace = (list, i, ...items) => [...list.slice(0, i), ...items, ...list.slice(i + 1)];

  const ed = {
    els: els.current, root,
    count: () => latest.current.length,
    resolve: (t) => byTitle.get(String(t).toLowerCase()) || byTitle.get(String(t).split('/').pop().toLowerCase()) || null,
    imageUrl, openRef: (t) => onOpenRef?.(t),
    dragging: () => !!drag.current,
    dragStart: (i) => { drag.current = i; },
    dropOn: (target, where) => {
      const from = find(drag.current); drag.current = null;
      if (from < 0 || latest.current[from].id === target) return;
      const list = [...latest.current]; const [b] = list.splice(from, 1);
      const to = list.findIndex((x) => x.id === target) + (where === 'after' ? 1 : 0);
      list.splice(to, 0, b); commit(list);
    },
    focused: (i) => { cur.current = i; },
    history: (e) => {
      const k = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || (k !== 'z' && k !== 'y')) return false;
      e.preventDefault();
      const back = k === 'z' && !e.shiftKey;
      const from = back ? undo.current : redo.current, to = back ? redo.current : undo.current;
      if (!from.length) return true;
      to.push(latest.current);
      const prev = from.pop();
      const changed = prev.find((b, i) => latest.current[i]?.id !== b.id || latest.current[i]?.text !== b.text) || prev[prev.length - 1];
      commit(prev, { snap: false, focus: changed && { id: changed.id, at: 'end' } });
      return true;
    },
    text: (i, text, el) => {
      const n = find(i); if (n < 0) return;
      const b = latest.current[n];
      // Atajos de Markdown al principio de un párrafo.
      if (b.type === 'p' && el) {
        const m = /^(#{1,3}|[-*+]|1[.)]|\[ ?\]|>|```|!)\s$/.exec(text.replace(/ /g, ' ')) || (/^---$/.test(text) ? ['---', '---'] : null);
        if (m) {
          const t = m[1] === '---' ? 'hr' : m[1].startsWith('#') ? `h${m[1].length}` : /^[-*+]$/.test(m[1]) ? 'ul' : /^1/.test(m[1]) ? 'ol' : m[1].startsWith('[') ? 'todo' : m[1] === '>' ? 'quote' : m[1] === '```' ? 'code' : 'callout';
          if (t === 'hr') { const p = { id: uid(), type: 'p', text: '' }; commit(replace(latest.current, n, { id: b.id, type: 'hr' }, p), { focus: { id: p.id, at: 'start' } }); return; }
          commit(replace(latest.current, n, { ...b, type: t, text: '', kind: t === 'callout' ? 'note' : undefined, indent: 0 }), { focus: { id: b.id, at: 'start' } }); return;
        }
      }
      const now = Date.now();
      const snap = now - lastSnap.current > 1200; // escribir seguido se deshace de una vez
      if (snap) lastSnap.current = now;
      const next = [...latest.current]; next[n] = { ...b, text };
      if (snap) { undo.current.push(latest.current); redo.current = []; }
      latest.current = next; setBlocks(next);
      const md = serialize(next); emitted.current = md; onChange?.(md);
      if (el) ed.trigger(b, el);
    },
    trigger: (b, el) => {
      const before = textBefore(el);
      if (before == null) return;
      const slash = /(?:^|\s)\/([\p{L}\d ]{0,24})$/u.exec(before);
      const link = /\[\[([^\]]{0,60})$/.exec(before);
      const r = caretRange(el), box = r?.getBoundingClientRect();
      const at = box && (box.top || box.left) ? { top: box.top, bottom: box.bottom, left: box.left } : el.getBoundingClientRect();
      if (link) setMenu({ kind: 'link', id: b.id, at, q: link[1], active: 0, eat: link[0].length });
      else if (slash && !/ {2}$/.test(slash[1])) setMenu({ kind: 'slash', id: b.id, at, q: slash[1], active: 0, eat: slash[1].length + 1 });
      else if (menu && menu.kind !== 'block') setMenu(null);
    },
    patch: (i, p) => { const n = find(i); if (n >= 0) commit(replace(latest.current, n, { ...latest.current[n], ...p })); },
    convert: (i, type, extra = {}) => {
      const n = find(i); if (n < 0) return;
      const b = latest.current[n];
      if (type === 'hr') { const p = { id: uid(), type: 'p', text: '' }; commit(replace(latest.current, n, { id: b.id, type: 'hr' }, ...(latest.current[n + 1] ? [] : [p])), { focus: { id: latest.current[n + 1]?.id || p.id, at: 'start' } }); return; }
      if (type === 'table') { commit(replace(latest.current, n, { id: b.id, type: 'raw', text: '| Columna 1 | Columna 2 |\n| --- | --- |\n|  |  |' }), { focus: { id: b.id, at: 'end' } }); return; }
      const text = TEXTY.has(b.type) || b.type === 'code' || b.type === 'raw' ? b.text || '' : '';
      commit(replace(latest.current, n, { id: b.id, type, text: type === 'code' ? text.replace(/\*\*|`/g, '') : text, indent: LIST.has(type) ? b.indent || 0 : 0, kind: type === 'callout' ? b.kind || 'note' : undefined, checked: type === 'todo' ? !!b.checked : undefined, ...extra }), { focus: { id: b.id, at: 'end' } });
    },
    after: (i, block) => {
      const n = find(i);
      const nb = block || { id: uid(), type: 'p', text: '' };
      const list = [...latest.current]; list.splice(n + 1, 0, nb);
      commit(list, { focus: { id: nb.id, at: 'start' } });
    },
    addAt: (i, where) => {
      const n = find(i), nb = { id: uid(), type: 'p', text: '' };
      const list = [...latest.current]; list.splice(where === 'before' ? n : n + 1, 0, nb);
      commit(list, { focus: { id: nb.id, at: 'start' } });
      setTimeout(() => { const el = els.current.get(nb.id); if (el) { document.execCommand('insertText', false, '/'); } }, 30);
    },
    remove: (i, dir = -1) => {
      const n = find(i); if (n < 0) return;
      let list = latest.current.filter((b) => b.id !== i);
      if (!list.length) list = [{ id: uid(), type: 'p', text: '' }];
      const f = list[Math.max(0, Math.min(list.length - 1, dir < 0 ? n - 1 : n))];
      commit(list, { focus: { id: f.id, at: dir < 0 ? 'end' : 'start' } });
    },
    move: (i, dir, at) => { const n = find(i) + dir; const b = latest.current[n]; if (b) { focusReq.current = { id: b.id, at }; setBlocks([...latest.current]); } },
    shift: (i, dir) => { const n = find(i), m = n + dir; if (m < 0 || m >= latest.current.length) return; const list = [...latest.current]; [list[n], list[m]] = [list[m], list[n]]; commit(list, { focus: { id: i, at: 'end' } }); },
    duplicate: (i) => { const n = find(i); const c = { ...latest.current[n], id: uid() }; const list = [...latest.current]; list.splice(n + 1, 0, c); commit(list, { focus: { id: c.id, at: 'end' } }); },
    blockMenu: (b, at) => setMenu({ kind: 'block', id: b.id, at, q: '', active: -1 }),
    key: (e, b, el) => {
      if (menu && menu.kind !== 'block' && menu.id === b.id) {
        const items = menuItems(menu);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setMenu({ ...menu, active: (menu.active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length) }); return; }
        if ((e.key === 'Enter' || e.key === 'Tab') && items.length) { e.preventDefault(); pick(items[menu.active] || items[0]); return; }
        if (e.key === 'Escape') { e.preventDefault(); setMenu(null); return; }
      }
      if (ed.history(e)) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        if (k === 'b') { e.preventDefault(); document.execCommand('bold'); el.dispatchEvent(new Event('input', { bubbles: true })); return; }
        if (k === 'i') { e.preventDefault(); document.execCommand('italic'); el.dispatchEvent(new Event('input', { bubbles: true })); return; }
        if (k === 'e') { e.preventDefault(); const t = sel().toString(); if (t) { document.execCommand('insertHTML', false, `<code>${esc(t)}</code>`); el.dispatchEvent(new Event('input', { bubbles: true })); } return; }
        if (k === 'k') { e.preventDefault(); const t = sel().toString(); if (t) { const url = window.prompt('Dirección del enlace', 'https://'); if (url) { document.execCommand('createLink', false, url); el.dispatchEvent(new Event('input', { bubbles: true })); } } return; }
      }
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); ed.shift(b.id, e.key === 'ArrowUp' ? -1 : 1); return; }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const n = find(b.id);
        const text = inlineMd(el);
        // Lista vacía: sale de la lista (o desangra).
        if (LIST.has(b.type) && !text.trim()) { if (b.indent) commit(replace(latest.current, n, { ...b, indent: b.indent - 1 }), { focus: { id: b.id, at: 'start' } }); else ed.convert(b.id, 'p'); return; }
        if ((b.type === 'quote' || b.type === 'callout') && text.endsWith('\n')) { /* línea vacía al final: sale */ const nb = { id: uid(), type: 'p', text: '' }; commit([...replace(latest.current, n, { ...b, text: text.replace(/\n+$/, '') })].flatMap((x) => (x.id === b.id ? [x, nb] : [x])), { focus: { id: nb.id, at: 'start' } }); return; }
        if (b.type === 'quote' || b.type === 'callout') { document.execCommand('insertLineBreak'); return; }
        const r = caretRange(el);
        let after = '';
        if (r) { const post = document.createRange(); post.selectNodeContents(el); post.setStart(r.endContainer, r.endOffset); const box = document.createElement('div'); box.appendChild(post.extractContents()); after = inlineMd(box); }
        const head = inlineMd(el);
        const type = LIST.has(b.type) ? b.type : 'p';
        const nb = { id: uid(), type, text: after, indent: LIST.has(type) ? b.indent || 0 : 0, checked: type === 'todo' ? false : undefined };
        const list = replace(latest.current, n, { ...b, text: head }); list.splice(n + 1, 0, nb);
        // Si el bloque se queda vacío por arriba y era un título, el nuevo es texto.
        commit(list, { focus: { id: nb.id, at: 'start' } });
        return;
      }
      if (e.key === 'Backspace' && atStart(el) && sel().isCollapsed) {
        const n = find(b.id);
        if (b.type !== 'p') { e.preventDefault(); if (LIST.has(b.type) && b.indent) commit(replace(latest.current, n, { ...b, indent: b.indent - 1 }), { focus: { id: b.id, at: 'start' } }); else commit(replace(latest.current, n, { ...b, type: 'p', indent: 0, kind: undefined, checked: undefined }), { focus: { id: b.id, at: 'start' } }); return; }
        const prev = latest.current[n - 1];
        if (!prev) return;
        e.preventDefault();
        if (!TEXTY.has(prev.type)) { if (!inlineMd(el).trim()) ed.remove(b.id, -1); else commit(latest.current.filter((x) => x.id !== prev.id), { focus: { id: b.id, at: 'start' } }); return; }
        const pe = els.current.get(prev.id), len = pe ? pe.textContent.length : 0;
        commit(latest.current.filter((x) => x.id !== b.id).map((x) => (x.id === prev.id ? { ...x, text: `${x.text}${inlineMd(el)}` } : x)), { focus: { id: prev.id, at: len } });
        return;
      }
      if (e.key === 'Delete' && atEnd(el) && sel().isCollapsed) {
        const n = find(b.id), next = latest.current[n + 1];
        if (next && TEXTY.has(next.type)) { e.preventDefault(); const len = el.textContent.length; commit(latest.current.filter((x) => x.id !== next.id).map((x) => (x.id === b.id ? { ...x, text: `${inlineMd(el)}${next.text}` } : x)), { focus: { id: b.id, at: len } }); }
        return;
      }
      if (e.key === 'Tab' && LIST.has(b.type)) { e.preventDefault(); const n = find(b.id); commit(replace(latest.current, n, { ...b, indent: Math.max(0, Math.min(6, (b.indent || 0) + (e.shiftKey ? -1 : 1))) }), { focus: { id: b.id, at: 'end' } }); return; }
      if (e.key === 'ArrowUp' && !e.shiftKey && onEdgeLine(el, true)) { const n = find(b.id); if (n > 0) { e.preventDefault(); ed.move(b.id, -1, 'end'); } return; }
      if (e.key === 'ArrowDown' && !e.shiftKey && onEdgeLine(el, false)) { const n = find(b.id); if (n < latest.current.length - 1) { e.preventDefault(); ed.move(b.id, 1, 'start'); } return; }
      if (e.key === 'ArrowLeft' && atStart(el)) { const n = find(b.id); if (n > 0) { e.preventDefault(); ed.move(b.id, -1, 'end'); } return; }
      if (e.key === 'ArrowRight' && atEnd(el)) { const n = find(b.id); if (n < latest.current.length - 1) { e.preventDefault(); ed.move(b.id, 1, 'start'); } }
    },
    paste: async (e, b, el) => {
      const files = [...(e.clipboardData?.files || [])];
      if (files.length && onUpload) {
        e.preventDefault();
        for (const f of files) { try { const src = await onUpload(f); ed.after(b.id, { id: uid(), type: 'image', src, alt: f.name.replace(/\.[^.]+$/, '') }); } catch { /* el que sube avisa */ } }
        return;
      }
      const text = e.clipboardData?.getData('text/plain') || '';
      e.preventDefault();
      if (!text.includes('\n')) { document.execCommand('insertText', false, text); return; }
      // Varias líneas: se leen como Markdown y se insertan como bloques.
      const n = find(b.id), parsed = parse(text);
      const empty = !inlineMd(el).trim() && b.type === 'p';
      const list = [...latest.current]; list.splice(empty ? n : n + 1, empty ? 1 : 0, ...parsed);
      commit(list, { focus: { id: parsed[parsed.length - 1].id, at: 'end' } });
    },
  };

  const pageItems = (q) => {
    const f = fold(q);
    const hits = pages.filter((p) => !f || fold(p.title).includes(f) || fold(p.id).includes(f)).slice(0, 8).map((p) => ({ id: `page:${p.id}`, key: p.id, name: p.title, hint: p.id.includes('/') ? p.id.slice(0, p.id.lastIndexOf('/')) : '', emoji: p.icon, icon: p.db ? 'grid' : 'file', page: p }));
    if (q.trim() && onCreatePage && !pages.some((p) => fold(p.title) === f)) hits.push({ id: 'new', key: 'new', name: `Crear «${q.trim()}»`, hint: 'Como subpágina de esta', icon: 'plus', create: q.trim() });
    return hits;
  };
  const menuItems = (m) => {
    if (m.kind === 'link') return pageItems(m.q);
    const f = fold(m.q);
    const all = [...TYPES.map((t) => ({ ...t, group: 'Bloques' })), ...INSERTS.map((t) => ({ ...t, group: 'Insertar' }))];
    return all.filter((t) => !f || fold(t.name).includes(f) || t.keys.includes(f));
  };
  const eat = (m) => { // quita «/texto» o «[[texto» que se escribió para abrir el menú
    const el = els.current.get(m.id);
    if (!el || !m.eat) return;
    el.focus();
    const s = sel();
    for (let i = 0; i < m.eat; i++) s.modify('extend', 'backward', 'character');
    document.execCommand('delete');
  };
  const pick = async (it) => {
    const m = menu; setMenu(null);
    if (!m) return;
    if (m.kind === 'link') {
      eat(m);
      let target = it.page?.title;
      if (it.create) { const p = await onCreatePage(it.create); if (!p) return; target = p.title; }
      document.execCommand('insertHTML', false, `<a class="wl" data-ref="${esc(target)}" contenteditable="false">${esc(target)}</a>&nbsp;`);
      els.current.get(m.id)?.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    eat(m);
    const el = els.current.get(m.id);
    if (el?.isContentEditable) ed.text(m.id, inlineMd(el));
    const b = latest.current[find(m.id)];
    const blank = b && TEXTY.has(b.type) && !String(b.text || '').trim();
    const put = (nb) => { if (blank) commit(replace(latest.current, find(m.id), { ...nb, id: b.id }), { focus: { id: b.id, at: 'end' } }); else ed.after(m.id, nb); };
    if (it.id === 'image') {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
      input.onchange = async () => { const f = input.files[0]; if (!f) return; try { const src = await onUpload(f); put({ id: uid(), type: 'image', src, alt: f.name.replace(/\.[^.]+$/, '') }); } catch { /* */ } };
      input.click(); return;
    }
    if (it.id === 'subpage' || it.id === 'database') { const p = await onCreatePage(null, { database: it.id === 'database' }); if (p) put({ id: uid(), type: 'page', target: p.title }); return; }
    if (it.id === 'link') { const nb = { id: uid(), type: 'p', text: '' }; put(nb); setTimeout(() => { const x = els.current.get(blank ? b.id : nb.id); if (x) { x.focus(); document.execCommand('insertText', false, '[['); } }, 30); return; }
    if (blank || it.id === 'hr' || it.id === 'table') ed.convert(m.id, it.id);
    else ed.after(m.id, { id: uid(), type: it.id, text: '', kind: it.id === 'callout' ? 'note' : undefined });
  };

  const blockMenuItems = (b) => [
    { title: 'Convertir en' },
    ...TYPES.filter((t) => t.id !== 'table' && t.id !== 'hr').map((t) => ({ label: t.name, icon: t.icon, checked: b.type === t.id, run: () => ed.convert(b.id, t.id) })),
    '-',
    { label: 'Duplicar', icon: 'copy', run: () => ed.duplicate(b.id) },
    { label: 'Subir', icon: 'up', hint: 'Alt+↑', run: () => ed.shift(b.id, -1) },
    { label: 'Bajar', icon: 'down', hint: 'Alt+↓', run: () => ed.shift(b.id, 1) },
    '-',
    { label: 'Borrar', icon: 'trash', danger: true, run: () => ed.remove(b.id, -1) },
  ];

  let n = 0, prevIndent = 0;
  const nums = blocks.map((b) => { if (b.type === 'ol') { n = (b.indent || 0) === prevIndent || n === 0 ? n + 1 : 1; prevIndent = b.indent || 0; return n; } if (!LIST.has(b.type)) n = 0; return 0; });
  const items = menu && menu.kind !== 'block' ? menuItems(menu) : [];
  const mb = menu?.kind === 'block' ? blocks.find((b) => b.id === menu.id) : null;

  const isEmpty = blocks.length === 1 && TEXTY.has(blocks[0].type) && !String(blocks[0].text || '').trim();
  return html`<div ref=${root} class=${cx('blocks', readOnly && 'ro', isEmpty && 'is-empty')}
      onDragOver=${(e) => { if (!drag.current && [...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) e.preventDefault(); }}
      onDrop=${async (e) => { if (drag.current || !onUpload) return; const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/')); if (!files.length) return; e.preventDefault(); const target = e.target.closest?.('.blk')?.dataset.id || latest.current[latest.current.length - 1].id; for (const f of files) { try { const src = await onUpload(f); ed.after(target, { id: uid(), type: 'image', src, alt: f.name.replace(/\.[^.]+$/, '') }); } catch { /* */ } } }}>
    ${blocks.map((b, i) => html`<${Block} key=${b.id} b=${b} ed=${ed} index=${i} num=${nums[i]} />`)}
    <div class="blk-tail" onClick=${() => { const last = latest.current[latest.current.length - 1]; if (last && TEXTY.has(last.type) && !String(last.text).trim()) { focusReq.current = { id: last.id, at: 'end' }; setBlocks([...latest.current]); } else ed.after(last.id); }} />
    ${menu && menu.kind !== 'block' && html`<${Popup} at=${menu.at} onClose=${() => setMenu(null)}><${PickList} items=${items} active=${menu.active} onPick=${pick} empty=${menu.kind === 'link' ? 'Escribe el título de una página' : 'Nada con ese nombre'} /><//>`}
    ${mb && html`<${Popup} at=${menu.at} onClose=${() => setMenu(null)}>${blockMenuItems(mb).map((it, i) => (it === '-' ? html`<hr key=${i} />` : it.title ? html`<div key=${i} class="menu-title">${it.title}</div>` : html`<button key=${i} type="button" role="menuitem" class=${cx('menu-item', it.danger && 'danger')} onClick=${() => { setMenu(null); it.run(); }}><${Icon} name=${it.icon} size=${16} /><span class="grow">${it.label}${it.hint && html`<small>${it.hint}</small>`}</span>${it.checked && html`<${Icon} name="check" size=${15} />`}</button>`))}<//>`}
    <${FormatBar} ed=${ed} />
    <datalist id="blk-langs">${['js', 'ts', 'jsx', 'tsx', 'json', 'yaml', 'bash', 'powershell', 'python', 'java', 'go', 'rust', 'sql', 'html', 'css', 'markdown', 'mermaid', 'diff'].map((l) => html`<option key=${l} value=${l} />`)}</datalist>
  </div>`;
}
