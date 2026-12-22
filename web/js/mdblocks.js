// Markdown ⇄ bloques del editor del Notebook, sin dependencias (se usa en el navegador y en las pruebas).
// parse() lee Markdown normal (el de GitHub, Obsidian o VS Code) y serialize() lo vuelve a escribir igual.
let seq = 0;
export const uid = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;
export const CALLOUTS = { note: ['Nota', 'info'], tip: ['Consejo', 'bolt'], important: ['Importante', 'star'], warning: ['Aviso', 'alert'], caution: ['Cuidado', 'shield'] };
export const LIST = new Set(['ul', 'ol', 'todo']);
export const TEXTY = new Set(['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'quote', 'callout']);

export function parse(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  const startsBlock = (l) => /^(#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s|>|```|~~~|:::|(---|\*\*\*|___)\s*$|!\[[^\]]*\]\([^)]*\)\s*$|\[\[[^\]]+\]\]\s*$|\||<\w)/.test(l);
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = /^(```|~~~)\s*([\w+#.-]*)/.exec(l))) {
      const fence = m[1], body = [];
      for (i++; i < lines.length && !lines[i].startsWith(fence); i++) body.push(lines[i]);
      i++; out.push({ id: uid(), type: 'code', lang: m[2] || '', text: body.join('\n') }); continue;
    }
    if ((m = /^:::(\w+)\s*(.*)$/.exec(l))) {
      const body = [];
      for (i++; i < lines.length && !/^:::\s*$/.test(lines[i]); i++) body.push(lines[i]);
      i++; out.push({ id: uid(), type: 'callout', kind: CALLOUTS[m[1].toLowerCase()] ? m[1].toLowerCase() : m[1].toLowerCase() === 'danger' ? 'caution' : m[1].toLowerCase() === 'info' ? 'note' : 'note', text: body.join('\n').trim() }); continue;
    }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { out.push({ id: uid(), type: `h${Math.min(3, m[1].length)}`, text: m[2].replace(/\s+#+\s*$/, '') }); i++; continue; }
    if ((m = /^(\s*)[-*+]\s+\[([ xX])\]\s?(.*)$/.exec(l))) { out.push({ id: uid(), type: 'todo', indent: Math.min(6, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), checked: m[2] !== ' ', text: m[3] }); i++; continue; }
    if ((m = /^(\s*)[-*+]\s+(.*)$/.exec(l))) { out.push({ id: uid(), type: 'ul', indent: Math.min(6, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), text: m[2] }); i++; continue; }
    if ((m = /^(\s*)\d+[.)]\s+(.*)$/.exec(l))) { out.push({ id: uid(), type: 'ol', indent: Math.min(6, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), text: m[2] }); i++; continue; }
    if (/^>/.test(l)) {
      const body = [];
      for (; i < lines.length && /^>/.test(lines[i]); i++) body.push(lines[i].replace(/^>\s?/, ''));
      const c = /^\[!(\w+)\]\s*(.*)$/.exec(body[0] || '');
      if (c) { const k = c[1].toLowerCase(); out.push({ id: uid(), type: 'callout', kind: CALLOUTS[k] ? k : 'note', text: [c[2], ...body.slice(1)].filter((x, j) => j > 0 || x).join('\n') }); }
      else out.push({ id: uid(), type: 'quote', text: body.join('\n') });
      continue;
    }
    if (/^(---|\*\*\*|___)\s*$/.test(l)) { out.push({ id: uid(), type: 'hr' }); i++; continue; }
    if ((m = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)\s*$/.exec(l))) { out.push({ id: uid(), type: 'image', alt: m[1], src: m[2] }); i++; continue; }
    if ((m = /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*$/.exec(l))) { out.push({ id: uid(), type: 'page', target: m[1].trim() }); i++; continue; }
    if (/^(\||<\w)/.test(l)) {
      const body = [];
      for (; i < lines.length && lines[i].trim(); i++) body.push(lines[i]);
      out.push({ id: uid(), type: 'raw', text: body.join('\n') }); continue;
    }
    const body = [l];
    for (i++; i < lines.length && lines[i].trim() && !startsBlock(lines[i]); i++) body.push(lines[i]);
    out.push({ id: uid(), type: 'p', text: body.join('\n') });
  }
  return out.length ? out : [{ id: uid(), type: 'p', text: '' }];
}

export function serialize(blocks) {
  let out = '', prev = null;
  const nums = [];
  for (const b of blocks) {
    let s;
    const pad = '  '.repeat(b.indent || 0);
    if (b.type === 'ol') { nums.length = (b.indent || 0) + 1; nums[b.indent || 0] = (prev?.type === 'ol' && (prev.indent || 0) >= (b.indent || 0) || (prev && LIST.has(prev.type) && (prev.indent || 0) > (b.indent || 0)) ? (nums[b.indent || 0] || 0) : 0) + 1; }
    else if (!LIST.has(b.type)) nums.length = 0;
    switch (b.type) {
      case 'h1': s = `# ${b.text}`; break;
      case 'h2': s = `## ${b.text}`; break;
      case 'h3': s = `### ${b.text}`; break;
      case 'ul': s = `${pad}- ${b.text}`; break;
      case 'ol': s = `${pad}${nums[b.indent || 0]}. ${b.text}`; break;
      case 'todo': s = `${pad}- [${b.checked ? 'x' : ' '}] ${b.text}`; break;
      case 'quote': s = String(b.text).split('\n').map((x) => `> ${x}`.trimEnd()).join('\n'); break;
      case 'callout': s = [`> [!${(b.kind || 'note').toUpperCase()}]`, ...String(b.text || '').split('\n').filter((x, i, a) => x || a.length > 1).map((x) => `> ${x}`.trimEnd())].join('\n'); break;
      case 'code': s = `\`\`\`${b.lang || ''}\n${b.text || ''}\n\`\`\``; break;
      case 'hr': s = '---'; break;
      case 'image': s = `![${b.alt || ''}](${/\s/.test(b.src) ? `<${b.src}>` : b.src})`; break;
      case 'page': s = `[[${b.target}]]`; break;
      case 'raw': s = b.text; break;
      default: s = String(b.text || '').replace(/^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>)/, '\\$1');
    }
    if (prev) out += LIST.has(prev.type) && LIST.has(b.type) ? '\n' : '\n\n';
    out += s; prev = b;
  }
  return `${out.replace(/\s+$/, '')}\n`;
}

