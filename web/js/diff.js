// Muestra un diff de git por ficheros, con números de línea.
import { html, useState, cx, plural } from './lib.js';
import { Icon } from './icons.js';

export function parseDiff(text) {
  const files = [];
  let file = null, a = 0, b = 0;
  for (const l of String(text || '').split('\n')) {
    let m;
    if ((m = /^diff --git (?:"?a\/(.*?)"?) (?:"?b\/(.*?)"?)$/.exec(l))) { file = { from: m[1], path: m[2], add: 0, del: 0, lines: [], note: '' }; files.push(file); continue; }
    if (!file) { if (l.trim()) { file = { path: '', add: 0, del: 0, lines: [], note: '' }; files.push(file); } else continue; }
    if ((m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(l))) { a = Number(m[1]); b = Number(m[2]); file.lines.push({ t: '@', s: m[3].trim() }); continue; }
    if (/^(index |--- |\+\+\+ |similarity|dissimilarity|old mode|new mode)/.test(l)) continue;
    if (/^new file/.test(l)) { file.note = 'nuevo'; continue; }
    if (/^deleted file/.test(l)) { file.note = 'eliminado'; continue; }
    if (/^rename (from|to)/.test(l)) { file.note = `antes ${file.from}`; continue; }
    if (/^Binary files/.test(l)) { file.lines.push({ t: '@', s: 'Fichero binario' }); continue; }
    if (l[0] === '+') { file.add++; file.lines.push({ t: '+', b: b++, s: l.slice(1) }); } else if (l[0] === '-') { file.del++; file.lines.push({ t: '-', a: a++, s: l.slice(1) }); } else if (l[0] === ' ') file.lines.push({ t: ' ', a: a++, b: b++, s: l.slice(1) }); else if (l[0] === '\\') continue;
  }
  return files;
}

const LIMIT = 600;
function DiffFile({ f, open }) {
  const [shown, setShown] = useState(open), [all, setAll] = useState(false);
  const lines = all ? f.lines : f.lines.slice(0, LIMIT);
  return html`<div class="diff-file">
    ${f.path && html`<button type="button" class="diff-head" aria-expanded=${shown} onClick=${() => setShown(!shown)}><${Icon} name=${shown ? 'down' : 'right'} size=${14} /><span class="grow mono">${f.path}</span>${f.note && html`<small>${f.note}</small>`}<b class="add">+${f.add}</b><b class="del">−${f.del}</b></button>`}
    ${shown && html`<div class="diff-body"><table>${lines.map((l, i) => html`<tr key=${i} class=${cx(l.t === '+' && 'add', l.t === '-' && 'del', l.t === '@' && 'hunk')}><td>${l.a ?? ''}</td><td>${l.b ?? ''}</td><td>${l.s || ' '}</td></tr>`)}</table>
      ${f.lines.length > lines.length && html`<button type="button" class="btn btn-ghost" onClick=${() => setAll(true)}>Ver las ${f.lines.length - LIMIT} líneas que faltan</button>`}</div>`}
  </div>`;
}
export function Diff({ text, empty = 'Sin cambios' }) {
  const files = parseDiff(text);
  if (!files.length) return html`<p class="muted pad">${empty}</p>`;
  const add = files.reduce((n, f) => n + f.add, 0), del = files.reduce((n, f) => n + f.del, 0);
  return html`<div class="diff">${files.length > 1 && html`<p class="muted small">${plural(files.length, 'fichero')} · <b class="add">+${add}</b> <b class="del">−${del}</b></p>`}${files.map((f, i) => html`<${DiffFile} key=${f.path + i} f=${f} open=${files.length < 12 || i < 4} />`)}</div>`;
}
