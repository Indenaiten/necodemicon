// Bloques extra del editor que se guardan en Markdown con HTML estándar, legible también en GitHub:
//
//  Desplegable                          Columnas (2, 3 o 4)
//  <details>                            <div class="columns">
//  <summary>Título</summary>            <div class="column">
//
//  contenido en Markdown                contenido en Markdown
//
//  </details>                           </div>
//                                       <div class="column">
//                                       …
//                                       </div>
//                                       </div>
import { mergeAttributes, Node, type Editor, type JSONContent, type MarkdownRendererHelpers, type MarkdownToken } from '@tiptap/core'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'

/** Busca el cierre que empareja con la apertura (cuenta las aperturas anidadas). */
function matchClose(src: string, from: number, open: RegExp, close: RegExp) {
  const re = new RegExp(`${open.source}|${close.source}`, 'gim')
  re.lastIndex = from
  let level = 1
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (new RegExp('^' + open.source, 'i').test(m[0])) level++
    else if (--level === 0) return { start: m.index, end: m.index + m[0].length }
  }
  return undefined
}

type Lexer = { blockTokens: (s: string) => MarkdownToken[]; inlineTokens: (s: string) => MarkdownToken[] }
const blocks = (lexer: Lexer, md: string) => {
  const toks = lexer.blockTokens(md)
  toks.forEach((t) => {
    if (t.text && (!t.tokens || !t.tokens.length) && t.type !== 'code') t.tokens = lexer.inlineTokens(t.text)
  })
  return toks
}
const renderBlocks = (h: MarkdownRendererHelpers, nodes: JSONContent[] | undefined) =>
  (nodes ?? [])
    .map((n, k) => (h.renderChild ? h.renderChild(n, k) : h.renderChildren([n])))
    .join('\n\n')
    .trim()
/** Contenido de un bloque entre líneas en blanco (las necesita el Markdown dentro de HTML). */
const inner = (md: string) => (md ? `\n\n${md}\n\n` : '\n\n')

/** Desplegable: <details><summary>…</summary> … </details>. Se abre y cierra con el triángulo. */
export const Toggle = Details.extend({
  markdownTokenizer: {
    name: 'details',
    level: 'block',
    start: (src: string) => src.search(/^<details[\s>]/im),
    tokenize(src: string, _tokens: MarkdownToken[], lexer: Lexer) {
      const head = /^<details(\s+open)?\s*>[ \t]*\n?[ \t]*<summary>([\s\S]*?)<\/summary>[ \t]*\n?/i.exec(src)
      if (!head) return
      const close = matchClose(src, head[0].length, /<details[\s>]/, /<\/details>/)
      if (!close) return
      const body = src.slice(head[0].length, close.start)
      const end = /^[ \t]*(\n|$)/.exec(src.slice(close.end))
      return {
        type: 'details',
        raw: src.slice(0, close.end + (end?.[0].length ?? 0)),
        open: !!head[1],
        summaryTokens: lexer.inlineTokens(head[2].trim()),
        tokens: blocks(lexer, body.trim()),
      } as MarkdownToken
    },
  },
  parseMarkdown(token: MarkdownToken, h) {
    const t = token as MarkdownToken & { summaryTokens: MarkdownToken[]; open: boolean }
    const content = h.parseChildren(t.tokens ?? [])
    return h.createNode('details', { open: t.open }, [
      h.createNode('detailsSummary', {}, h.parseInline(t.summaryTokens ?? [])),
      h.createNode('detailsContent', {}, content.length ? content : [{ type: 'paragraph' }]),
    ])
  },
  renderMarkdown(node: JSONContent, h: MarkdownRendererHelpers) {
    const [summary, content] = node.content ?? []
    const title = h.renderChildren(summary?.content ?? []).replace(/\n+/g, ' ').trim()
    return `<details>\n<summary>${title || 'Detalles'}</summary>${inner(renderBlocks(h, content?.content))}</details>`
  },
}).configure({ persist: true, HTMLAttributes: { class: 'ed-details' } })

export { DetailsContent, DetailsSummary }

/** Una columna dentro de un bloque de columnas. */
export const Column = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,
  defining: true,
  parseHTML: () => [{ tag: 'div[data-type="column"]' }, { tag: 'div.column' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'column', class: 'ed-column' }), 0],
})

/** Bloque de 2 a 4 columnas. */
export const Columns = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column{2,4}',
  isolating: true,
  defining: true,
  parseHTML: () => [{ tag: 'div[data-type="columns"]' }, { tag: 'div.columns' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'columns', class: 'ed-columns', 'data-count': String(node.childCount) }), 0],
  markdownTokenizer: {
    name: 'columns',
    level: 'block',
    start: (src: string) => src.search(/^<div class="columns">/im),
    tokenize(src: string, _tokens: MarkdownToken[], lexer: Lexer) {
      const head = /^<div class="columns">[ \t]*\n?/i.exec(src)
      if (!head) return
      const close = matchClose(src, head[0].length, /<div[\s>]/, /<\/div>/)
      if (!close) return
      const inner = src.slice(head[0].length, close.start)
      // Cada columna: <div class="column"> … </div>
      const cols: string[] = []
      let rest = inner
      for (let m = /<div class="column">[ \t]*\n?/i.exec(rest); m; m = /<div class="column">[ \t]*\n?/i.exec(rest)) {
        const from = m.index + m[0].length
        const c = matchClose(rest, from, /<div[\s>]/, /<\/div>/)
        if (!c) break
        cols.push(rest.slice(from, c.start))
        rest = rest.slice(c.end)
      }
      if (cols.length < 2) return
      const end = /^[ \t]*(\n|$)/.exec(src.slice(close.end))
      return {
        type: 'columns',
        raw: src.slice(0, close.end + (end?.[0].length ?? 0)),
        columns: cols.slice(0, 4).map((c) => blocks(lexer, c.trim())),
      } as MarkdownToken
    },
  },
  parseMarkdown(token: MarkdownToken, h) {
    const cols = (token as MarkdownToken & { columns: MarkdownToken[][] }).columns
    return h.createNode(
      'columns',
      {},
      cols.map((toks) => {
        const c = h.parseChildren(toks)
        return h.createNode('column', {}, c.length ? c : [{ type: 'paragraph' }])
      }),
    )
  },
  renderMarkdown(node: JSONContent, h: MarkdownRendererHelpers) {
    const cols = (node.content ?? []).map((c) => `<div class="column">${inner(renderBlocks(h, c.content))}</div>`)
    return `<div class="columns">\n${cols.join('\n')}\n</div>`
  },
})

/** Tras insertar un bloque, pone el cursor dentro: en la primera columna o seleccionando el título del desplegable. */
export function focusInserted(editor: Editor, from: number, type: 'column' | 'detailsSummary') {
  let target: { pos: number; size: number } | undefined
  editor.state.doc.nodesBetween(Math.max(0, from - 2), editor.state.doc.content.size, (node, pos) => {
    if (target) return false
    if (node.type.name === type) target = { pos, size: node.content.size }
  })
  if (!target) return
  if (type === 'detailsSummary') editor.chain().focus().setTextSelection({ from: target.pos + 1, to: target.pos + 1 + target.size }).run()
  else editor.chain().focus().setTextSelection(target.pos + 2).run()
}

/** Contenido para insertar: n columnas vacías, o un desplegable. */
export const columnsContent = (n: number): JSONContent => ({
  type: 'columns',
  content: Array.from({ length: n }, () => ({ type: 'column', content: [{ type: 'paragraph' }] })),
})
export const toggleContent = (): JSONContent => ({
  type: 'details',
  attrs: { open: true },
  content: [
    { type: 'detailsSummary', content: [{ type: 'text', text: 'Título del desplegable' }] },
    { type: 'detailsContent', content: [{ type: 'paragraph' }] },
  ],
})
