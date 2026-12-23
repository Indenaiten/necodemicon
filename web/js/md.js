// Markdown → HTML seguro: todo se escapa y solo se generan las etiquetas de aquí. Cubre lo que usan los documentos,
// la memoria y los recursos (títulos, listas, tareas, tablas, código, citas, avisos de Docusaurus y [[enlaces]] de wiki).
import { html, cx, copy } from './lib.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s-]/g, '').trim().replace(/[\s-]+/g, '-');

// Colores del código: comentarios, textos, palabras clave, opciones y números. Lo justo para leerlo mejor.
const LANGS = { bash: 'sh', sh: 'sh', shell: 'sh', console: 'sh', zsh: 'sh', powershell: 'sh', ps1: 'sh', dockerfile: 'sh', yaml: 'yaml', yml: 'yaml', toml: 'yaml', ini: 'yaml', env: 'yaml', json: 'json', jsonc: 'json', js: 'js', mjs: 'js', jsx: 'js', ts: 'js', tsx: 'js', javascript: 'js', typescript: 'js' };
const STR = `"(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'`, NUM = '\\b(?:true|false|null|\\d+(?:\\.\\d+)?)\\b';
const TOKENS = {
  sh: [['c', '(?<=^|\\s)#[^\\n]*'], ['s', STR], ['k', '(?<=^[ \\t]*(?:\\$ )?|(?:&&|\\|\\|?|;) *)[\\w./-]+(?=\\s|$)'], ['f', '(?<=\\s)--?[\\w][\\w-]*'], ['n', '\\$\\{?\\w+\\}?|<[\\wáéíóúñ -]+>']],
  yaml: [['c', '(?<=^|\\s)#[^\\n]*'], ['k', '(?<=^[ \\t]*(?:- +)?)["\\w./@-]+(?=\\s*[:=](?:\\s|$))|^\\[+[^\\]\\n]+\\]+'], ['s', STR], ['n', NUM]],
  json: [['c', '//[^\\n]*'], ['k', '"(?:\\\\.|[^"\\\\\\n])*"(?=\\s*:)'], ['s', STR], ['n', NUM]],
  js: [['c', '//[^\\n]*|/\\*[\\s\\S]*?\\*/'], ['s', `${STR}|\`(?:\\\\.|[^\`\\\\])*\``], ['k', '\\b(?:const|let|var|function|return|if|else|for|of|in|while|import|export|from|default|class|extends|new|await|async|try|catch|finally|throw|typeof|interface|type)\\b'], ['n', NUM]],
};
const painters = {};
export function paint(code, lang) {
  const kind = LANGS[String(lang || '').toLowerCase()];
  if (!kind || code.length > 40000) return esc(code);
  const re = painters[kind] ||= new RegExp(TOKENS[kind].map(([k, src]) => `(?<${k}>${src})`).join('|'), 'gm');
  let out = '', at = 0;
  for (const m of code.matchAll(re)) {
    if (!m[0]) continue;
    out += `${esc(code.slice(at, m.index))}<span class="tk-${Object.entries(m.groups).find(([, v]) => v != null)[0]}">${esc(m[0])}</span>`;
    at = m.index + m[0].length;
  }
  return out + esc(code.slice(at));
}

/** Separa el encabezado YAML. → { front, body } */
export function splitFront(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text || '');
  return m ? { front: m[1], body: text.slice(m[0].length) } : { front: null, body: text || '' };
}

/** `keep`: lo ya resuelto (código, enlaces…), que se reserva para no volver a interpretarlo. Un enlace interpreta su texto con la misma lista. */
function inline(src, ctx, keep = []) {
  const inner = arguments.length > 2;
  const hold = (s) => `\u0001${keep.push(s) - 1}\u0001`;
  let t = src.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, __, c) => hold(`<code>${esc(c.trim())}</code>`));
  t = t.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, (_, ch) => hold(esc(ch)));
  t = t.replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"([^"]*)")?\s*\)/g, (all, alt, src2) => { const u = ctx.image(src2); return u ? hold(`<img src="${esc(u)}" alt="${esc(alt)}" loading="lazy">`) : hold(`<span class="muted">[imagen: ${esc(alt || src2)}]</span>`); });
  t = t.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, to, label) => hold(`<a href="#" data-ref="${esc(to.trim())}">${esc(label || to)}</a>`));
  t = t.replace(/\[([^\]]+)\]\(\s*<?([^)\s>]*)>?(?:\s+"[^"]*")?\s*\)/g, (_, label, to) => hold(link(to, inline(label, ctx, keep))));
  t = t.replace(/<(https?:\/\/[^\s>]+)>/g, (_, u) => hold(link(u, esc(u))));
  t = t.replace(/\bhttps?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/g, (u) => hold(link(u, esc(u))));
  t = esc(t)
    .replace(/\*\*([^\s*](?:[\s\S]*?[^\s*])??)\*\*/g, '<strong>$1</strong>').replace(/__([^\s_](?:[\s\S]*?[^\s_])??)__/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*([^\s*](?:[^*]*?[^\s*])?)\*(?![\w*])/g, '$1<em>$2</em>').replace(/(^|[^\w_])_([^\s_](?:[^_]*?[^\s_])?)_(?![\w_])/g, '$1<em>$2</em>')
    .replace(/~~([\s\S]+?)~~/g, '<del>$1</del>').replace(/ {2,}\n|\\\n/g, '<br>');
  if (inner) return t;
  // Lo reservado puede llevar dentro más reservas (código dentro de un enlace).
  for (let i = 0; i < 4 && /\u0001/.test(t); i++) t = t.replace(/\u0001(\d+)\u0001/g, (_, n) => keep[n]);
  return t;
}
function link(to, label) {
  if (/^(https?:|mailto:)/i.test(to)) return `<a href="${esc(to)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  if (/^[a-z][\w+.-]*:/i.test(to)) return label; // javascript:, data:…
  return `<a href="#" data-ref="${esc(to)}">${label}</a>`;
}

const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
function blocks(lines, ctx) {
  const out = [];
  let i = 0;
  const para = [];
  const flush = () => { if (para.length) out.push(`<p>${inline(para.splice(0).join('\n'), ctx)}</p>`); };
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (!l.trim()) { flush(); i++; continue; }
    if ((m = /^\s*(```+|~~~+)\s*([\w+-]*)/.exec(l))) {
      flush();
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(m[1]); i++) code.push(lines[i]);
      i++;
      out.push(`<div class="md-code"><pre class="code"${m[2] ? ` data-lang="${esc(m[2])}"` : ''}><code>${paint(code.join('\n'), m[2])}</code></pre><button type="button" class="md-copy" data-copy title="Copiar" aria-label="Copiar el código"></button></div>`);
      continue;
    }
    if ((m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(l))) { flush(); const text = m[2]; out.push(`<h${m[1].length} id="${slug(text)}">${inline(text, ctx)}</h${m[1].length}>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); out.push('<hr>'); i++; continue; }
    if ((m = /^:::(\w+)\s*(.*)$/.exec(l))) {
      flush();
      const inner = [];
      for (i++; i < lines.length && !/^:::\s*$/.test(lines[i]); i++) inner.push(lines[i]);
      i++;
      const kind = { tip: 'ok', info: 'info', note: 'info', warning: 'warn', caution: 'warn', danger: 'error' }[m[1]] || 'info';
      out.push(`<div class="note note-${kind}"><div class="grow">${m[2] ? `<strong>${inline(m[2].replace(/^\[(.*)\]$/, '$1'), ctx)}</strong>` : ''}${blocks(inner, ctx)}</div></div>`);
      continue;
    }
    if (/^\s*>/.test(l)) {
      flush();
      const q = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) q.push(lines[i].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${blocks(q, ctx)}</blockquote>`);
      continue;
    }
    if (l.includes('|') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || '')) {
      flush();
      const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
      const head = cells(l), align = cells(lines[i + 1]).map((c) => (/^:.*:$/.test(c) ? 'center' : /:$/.test(c) ? 'right' : ''));
      const cell = (t, c, n) => `<${t}${align[n] ? ` style="text-align:${align[n]}"` : ''}>${inline(c || '', ctx)}</${t}>`;
      const body = [];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) body.push(`<tr>${head.map((_, n) => cell('td', cells(lines[i])[n], n)).join('')}</tr>`);
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((c, n) => cell('th', c, n)).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>`);
      continue;
    }
    if ((m = LIST.exec(l))) {
      flush();
      const indent = m[1].length, ordered = /\d/.test(m[2]), items = [];
      while (i < lines.length) {
        const k = LIST.exec(lines[i]);
        if (k && k[1].length <= indent + 1 && k[1].length >= indent && /\d/.test(k[2]) === ordered) { items.push([k[3]]); i++; continue; }
        if (!items.length) break;
        const pad = /^\s*/.exec(lines[i])[0].length;
        if (!lines[i].trim()) {
          // Una línea en blanco solo sigue en la lista si lo siguiente está sangrado o es otro elemento.
          const next = lines[i + 1] || '', nk = LIST.exec(next);
          if ((nk && nk[1].length >= indent) || (next.trim() && /^\s*/.exec(next)[0].length > indent)) { items.at(-1).push(''); i++; continue; }
          break;
        }
        if (pad > indent) { items.at(-1).push(lines[i].slice(Math.min(pad, indent + 2))); i++; continue; }
        if (k || /^(#{1,6}\s|```|~~~|>)/.test(lines[i])) break;
        items.at(-1).push(lines[i]); i++;
      }
      const tag = ordered ? 'ol' : 'ul', start = ordered && Number.parseInt(m[2], 10) !== 1 ? ` start="${Number.parseInt(m[2], 10)}"` : '';
      out.push(`<${tag}${start}>${items.map((it) => {
        const task = /^\[([ xX])\]\s+/.exec(it[0]);
        if (task) it[0] = it[0].slice(task[0].length);
        const body = it.length === 1 ? inline(it[0], ctx) : blocks(it, ctx).replace(/^<p>([\s\S]*?)<\/p>/, '$1');
        return `<li${task ? ' class="task"' : ''}>${task ? `<input type="checkbox" disabled${task[1] === ' ' ? '' : ' checked'}> ` : ''}${body}</li>`;
      }).join('')}</${tag}>`);
      continue;
    }
    if (/^<!--/.test(l.trim())) { flush(); while (i < lines.length && !lines[i].includes('-->')) i++; i++; continue; }
    para.push(l.trimStart());
    i++;
  }
  flush();
  return out.join('\n');
}

export function toHtml(text, { image } = {}) {
  const ctx = { image: (u) => (/^data:image\//.test(u) ? u : image?.(u) || null) };
  return blocks(splitFront(text).body.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), ctx);
}

/** `onRef(destino)`: enlace a otra página del mismo sitio. */
export const Markdown = ({ text, image, onRef, class: cls }) => html`<div class=${cx('md', cls)} dangerouslySetInnerHTML=${{ __html: toHtml(text, { image }) }}
  onClick=${(e) => { const b = e.target.closest('[data-copy]'); if (b) { void copy(b.previousElementSibling.textContent).then(() => { b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 1500); }); return; } const a = e.target.closest('a[data-ref]'); if (!a) return; e.preventDefault(); const to = a.dataset.ref; if (to.startsWith('#')) document.getElementById(to.slice(1))?.scrollIntoView({ behavior: 'smooth' }); else onRef?.(to); }} />`;
