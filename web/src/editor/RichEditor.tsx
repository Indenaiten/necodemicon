import { Extension, type Editor, type Range } from '@tiptap/core'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extensions'
import { Markdown } from '@tiptap/markdown'
import { NodeSelection, PluginKey, TextSelection } from '@tiptap/pm/state'
import { EditorContent, useEditor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { Column, Columns, columnsContent, DetailsContent, DetailsSummary, focusInserted, Toggle, toggleContent } from './blocks'
import { common, createLowlight } from 'lowlight'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { calloutMarkdown, calloutOf, CODE_LANGUAGES, DEFAULT_CALLOUTS, githubCallout, normLang } from '../callouts'
import type { CalloutDef } from '../../../src/types'
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { I } from '../icons'

const lowlight = createLowlight(common)

/** Las alertas de GitHub («> [!TIP]») se pasan a la forma con emoji, que el editor sabe mostrar y conservar. */
const fromGithubAlerts = (md: string, list: CalloutDef[]) =>
  md.replace(/^([ \t]*>[ \t]*)\[!(\w+)\][ \t]*\r?\n(?:[ \t]*>[ \t]*)?/gm, (all, q: string, kind: string) => {
    const c = githubCallout(kind, list)
    return c ? `${q}${c.emoji} **${c.label}:** ` : all
  })

/** Pinta como aviso (con su color) las citas que empiezan por el emoji de un tipo: «> 💡 **Consejo:** …». */
const CalloutStyle = Extension.create<{ list: () => CalloutDef[] }>({
  name: 'calloutStyle',
  addOptions: () => ({ list: () => DEFAULT_CALLOUTS }),
  addProseMirrorPlugins() {
    const list = this.options.list
    return [
      new Plugin({
        props: {
          decorations(state) {
            const out: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (node.type.name !== 'blockquote') return
              const c = calloutOf(node.textContent, list())
              if (c) out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'callout callout-' + c.id, style: '--co:' + c.color }))
              return false
            })
            return DecorationSet.create(state.doc, out)
          },
        },
      }),
    ]
  },
})

/*
 Editor visual (estilo Notion) que lee y escribe Markdown: el archivo .md sigue siendo la fuente de verdad.
 «/» abre el menú de bloques, «@» menciona a alguien y «#» enlaza una issue.
*/

export type Item = { id: string; label: string; hint?: string; icon?: ReactNode; keywords?: string; run: (e: Editor, range: Range) => void }
export type EditorHooks = {
  onUpload?: (files: File[]) => Promise<string[]>
  /** Abre la biblioteca de archivos y devuelve el Markdown a insertar. */
  pickFile?: () => Promise<string | undefined>
  people: { id: string; name: string }[]
  issues: () => { id: string; title: string }[]
  /** URL real de un adjunto (los enlaces del .md son relativos a la carpeta del proyecto). */
  resolve: (url: string) => string
  /** Avisos del proyecto (Ajustes → Avisos). */
  callouts?: CalloutDef[]
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const isVideo = (u: string) => /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(u)
const isAudio = (u: string) => /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba)(\?|#|$)/i.test(u)

/** Imagen que, si apunta a un vídeo o audio, se muestra con su reproductor. En Markdown sigue siendo ![nombre](ruta). */
const Media = (resolve: (u: string) => string) =>
  Image.extend({
    addNodeView() {
      return ({ node }) => {
        const src = String(node.attrs.src ?? '')
        const url = resolve(src)
        const kind = isVideo(src) ? 'video' : isAudio(src) ? 'audio' : 'img'
        const el = document.createElement(kind)
        el.setAttribute('src', url)
        if (kind === 'img') el.setAttribute('alt', String(node.attrs.alt ?? ''))
        else {
          el.setAttribute('controls', '')
          el.setAttribute('preload', 'metadata')
        }
        el.className = 'ed-media ed-' + kind
        return { dom: el }
      }
    },
  }).configure({ inline: false, allowBase64: false })

/** Crea una extensión de sugerencias (menú flotante) para un carácter. */
function suggest(name: string, char: string, items: (q: string, e: Editor) => Item[], open: (s: MenuState | null) => void, startOfLine = false) {
  return Extension.create({
    name,
    addProseMirrorPlugins() {
      return [
        Suggestion<Item, Item>({
          pluginKey: new PluginKey(name),
          editor: this.editor,
          char,
          startOfLine,
          allowSpaces: char === '#',
          items: ({ query, editor }) => items(query, editor).slice(0, 30),
          command: ({ editor, range, props }) => props.run(editor, range),
          render: () => {
            let state: MenuState | null = null
            const set = (p: SuggestionProps<Item, Item>) => {
              state = { items: p.items, rect: p.clientRect?.() ?? null, getRect: p.clientRect ?? null, run: (it) => p.command(it), title: name === 'slash' ? 'Insertar' : name === 'mention' ? 'Mencionar' : 'Enlazar issue', active: state?.active ?? 0 }
              if (state.active >= p.items.length) state.active = 0
              open({ ...state })
            }
            return {
              onStart: set,
              onUpdate: set,
              onExit: () => open((state = null)),
              onKeyDown: ({ event }: SuggestionKeyDownProps) => {
                if (!state || !state.items.length) return false
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  state.active = (state.active + (event.key === 'ArrowDown' ? 1 : -1) + state.items.length) % state.items.length
                  open({ ...state })
                  return true
                }
                if (event.key === 'Enter' || event.key === 'Tab') {
                  state.run(state.items[state.active])
                  return true
                }
                if (event.key === 'Escape') {
                  open((state = null))
                  return true
                }
                return false
              },
            }
          },
        }),
      ]
    },
  })
}
type MenuState = { items: Item[]; rect: DOMRect | null; getRect: (() => DOMRect | null) | null; run: (it: Item) => void; title: string; active: number }

const today = () => new Date().toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })

export default function RichEditor({
  value,
  onChange,
  onSave,
  onCancel,
  placeholder = 'Escribe, o pulsa «/» para insertar bloques…',
  autoFocus,
  hooks,
  minHeight = 140,
}: {
  value: string
  onChange: (md: string) => void
  onSave?: () => void
  onCancel?: () => void
  placeholder?: string
  autoFocus?: boolean
  hooks: EditorHooks
  minHeight?: number
}) {
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [drag, setDrag] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const H = useRef(hooks)
  H.current = hooks
  const cb = useRef({ onChange, onSave, onCancel })
  cb.current = { onChange, onSave, onCancel }
  const last = useRef(value)
  const ed = useRef<Editor | null>(null)

  const upload = async (e: Editor, files: File[], at?: number) => {
    if (!H.current.onUpload || !files.length) return
    const md = await H.current.onUpload(files)
    if (at !== undefined) e.chain().focus().setTextSelection(at).run()
    e.chain().focus().insertContent(md.join('\n\n'), { contentType: 'markdown' }).run()
    // El cursor queda detrás de lo insertado (si no, lo siguiente que se escriba o pegue lo sustituiría).
    const { state, view } = e
    if (state.selection instanceof NodeSelection) view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(state.selection.to), 1)))
  }
  const askFiles = (e: Editor, accept = '') => {
    const inp = document.createElement('input')
    inp.type = 'file'
    inp.multiple = true
    if (accept) inp.accept = accept
    inp.onchange = () => void upload(e, [...(inp.files ?? [])])
    inp.click()
  }

  const blocks = useMemo<Item[]>(
    () => [
      { id: 'p', label: 'Texto', hint: 'Párrafo normal', icon: <b>¶</b>, keywords: 'parrafo texto', run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
      { id: 'h1', label: 'Título 1', hint: '#', icon: <b>H1</b>, keywords: 'titulo encabezado heading', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
      { id: 'h2', label: 'Título 2', hint: '##', icon: <b>H2</b>, keywords: 'titulo encabezado heading', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
      { id: 'h3', label: 'Título 3', hint: '###', icon: <b>H3</b>, keywords: 'titulo encabezado heading', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
      { id: 'ul', label: 'Lista', hint: '-', icon: <I.list size={15} />, keywords: 'viñetas bullet', run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
      { id: 'ol', label: 'Lista numerada', hint: '1.', icon: <b>1.</b>, keywords: 'ordenada numeros', run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
      { id: 'todo', label: 'Lista de tareas', hint: '[ ]', icon: <I.checklist size={15} />, keywords: 'checklist casillas todo tareas', run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
      { id: 'quote', label: 'Cita', hint: '>', icon: <span>❝</span>, keywords: 'quote', run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
      ...(hooks.callouts ?? DEFAULT_CALLOUTS).map(
        (c): Item => ({
          id: 'callout-' + c.id,
          label: c.label,
          hint: 'Aviso',
          icon: <span>{c.emoji}</span>,
          keywords: 'callout aviso destacado ' + c.id + ' ' + c.label.toLowerCase(),
          run: (e, r) => e.chain().focus().deleteRange(r).insertContent(calloutMarkdown(c), { contentType: 'markdown' }).run(),
        }),
      ),
      {
        id: 'toggle',
        label: 'Desplegable',
        hint: 'Se abre y se cierra',
        icon: <I.chevronRight size={15} />,
        keywords: 'toggle contraible expandible plegable details acordeon',
        run: (e, r) => (e.chain().focus().deleteRange(r).insertContent(toggleContent()).run(), focusInserted(e, r.from, 'detailsSummary')),
      },
      ...[2, 3, 4].map(
        (n): Item => ({
          id: 'cols' + n,
          label: n + ' columnas',
          hint: 'Lado a lado',
          icon: <I.board size={15} />,
          keywords: 'columnas columns lado ' + n,
          run: (e, r) => (e.chain().focus().deleteRange(r).insertContent(columnsContent(n)).run(), focusInserted(e, r.from, 'column')),
        }),
      ),
      { id: 'code', label: 'Bloque de código', hint: '```', icon: <span className="mono">{'</>'}</span>, keywords: 'codigo code', run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
      { id: 'table', label: 'Tabla', hint: '3 × 3', icon: <I.layers size={15} />, keywords: 'tabla table', run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
      { id: 'hr', label: 'Separador', hint: '---', icon: <span>—</span>, keywords: 'linea divisor hr', run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
      { id: 'img', label: 'Imagen', hint: 'Subir', icon: <I.upload size={15} />, keywords: 'foto imagen subir', run: (e, r) => (e.chain().focus().deleteRange(r).run(), askFiles(e, 'image/*')) },
      { id: 'video', label: 'Vídeo o audio', hint: 'Subir', icon: <I.play size={15} />, keywords: 'video audio grabacion', run: (e, r) => (e.chain().focus().deleteRange(r).run(), askFiles(e, 'video/*,audio/*')) },
      {
        id: 'voice',
        label: 'Nota de voz',
        hint: 'Grabar',
        icon: <I.mic size={15} />,
        keywords: 'audio grabar voz microfono nota',
        run: (e, r) => {
          e.chain().focus().deleteRange(r).run()
          // El grabador vive en la barra del editor (con su contador); se pone en marcha desde aquí.
          ;(e.view.dom.closest('.md-editor')?.querySelector('.md-rec') as HTMLButtonElement | null)?.click()
        },
      },
      { id: 'file', label: 'Archivo', hint: 'Subir', icon: <I.paperclip size={15} />, keywords: 'adjunto fichero documento pdf', run: (e, r) => (e.chain().focus().deleteRange(r).run(), askFiles(e)) },
      {
        id: 'library',
        label: 'De la biblioteca',
        hint: 'Archivos del proyecto',
        icon: <I.folderOpen size={15} />,
        keywords: 'biblioteca archivos existentes media',
        run: async (e, r) => {
          e.chain().focus().deleteRange(r).run()
          const md = await H.current.pickFile?.()
          if (md) e.chain().focus().insertContent(md, { contentType: 'markdown' }).run()
        },
      },
      { id: 'issue', label: 'Enlace a issue', hint: '#', icon: <I.link size={15} />, keywords: 'referencia issue ticket', run: (e, r) => e.chain().focus().deleteRange(r).insertContent('#').run() },
      { id: 'mention', label: 'Mencionar', hint: '@', icon: <I.user size={15} />, keywords: 'persona mencion', run: (e, r) => e.chain().focus().deleteRange(r).insertContent('@').run() },
      { id: 'date', label: 'Fecha de hoy', hint: today(), icon: <I.calendar size={15} />, keywords: 'hoy fecha dia', run: (e, r) => e.chain().focus().deleteRange(r).insertContent(today() + ' ').run() },
    ],
    [JSON.stringify(hooks.callouts ?? null)], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const blocksRef = useRef(blocks)
  blocksRef.current = blocks
  const filter = (list: Item[], q: string) => {
    const n = norm(q)
    return list.filter((it) => !n || norm(it.label + ' ' + (it.keywords ?? '') + ' ' + it.id).includes(n))
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true }, codeBlock: false }),
      CodeBlockLowlight.configure({ lowlight, defaultLanguage: null, HTMLAttributes: { spellcheck: 'false' } }),
      Toggle,
      DetailsSummary,
      DetailsContent,
      Columns,
      Column,
      CalloutStyle.configure({ list: () => H.current.callouts ?? DEFAULT_CALLOUTS }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({ table: { resizable: false } }),
      Highlight,
      Media((u) => H.current.resolve(u)),
      Placeholder.configure({ placeholder: ({ node }) => (node.type.name === 'heading' ? 'Título' : placeholder) }),
      Markdown,
      suggest('slash', '/', (q) => filter(blocksRef.current, q), setMenu),
      suggest(
        'mention',
        '@',
        (q) =>
          H.current.people
            .filter((p) => !q || norm(p.name + ' ' + p.id).includes(norm(q)))
            .map((p) => ({ id: p.id, label: p.name, hint: '@' + p.id, icon: <I.user size={14} />, run: (e, r) => e.chain().focus().deleteRange(r).insertContent(`@${p.id} `).run() })),
        setMenu,
      ),
      suggest(
        'issueref',
        '#',
        (q) => {
          const n = norm(q)
          return H.current
            .issues()
            .filter((i) => !n || norm(i.id + ' ' + i.title).includes(n))
            .slice(0, 30)
            .map((i) => ({ id: i.id, label: i.title, hint: i.id, run: (e, r) => e.chain().focus().deleteRange(r).insertContent(i.id + ' ').run() }))
        },
        setMenu,
      ),
      Extension.create({
        name: 'necoKeys',
        addKeyboardShortcuts: () => ({
          'Mod-Enter': () => (cb.current.onSave?.(), true),
          Escape: () => (cb.current.onCancel ? (cb.current.onCancel(), true) : false),
          'Mod-Shift-h': ({ editor }) => editor.chain().focus().toggleHighlight().run(),
        }),
      }),
    ],
    content: fromGithubAlerts(value, hooks.callouts ?? DEFAULT_CALLOUTS),
    contentType: 'markdown',
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: { class: 'markdown ed-content', style: `min-height:${minHeight}px` },
      handlePaste: (_view, e) => {
        const files = [...(e.clipboardData?.files ?? [])]
        if (!files.length || !H.current.onUpload || !ed.current) return false
        e.preventDefault()
        void upload(ed.current, files)
        return true
      },
      handleDrop: (view, e) => {
        const files = [...(e.dataTransfer?.files ?? [])]
        if (!files.length || !H.current.onUpload || !ed.current) return false
        e.preventDefault()
        setDrag(false)
        const pos = view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos
        void upload(ed.current, files, pos)
        return true
      },
    },
    onUpdate: ({ editor }) => {
      const md = editor.getMarkdown()
      last.current = md
      cb.current.onChange(md)
    },
  })
  ed.current = editor
  // Cambios desde fuera (por ejemplo, al cambiar de modo o al cancelar): se recarga el contenido.
  useEffect(() => {
    if (editor && value !== last.current) {
      last.current = value
      editor.commands.setContent(fromGithubAlerts(value, H.current.callouts ?? DEFAULT_CALLOUTS), { contentType: 'markdown', emitUpdate: false })
    }
  }, [value, editor])

  if (!editor) return <div className="ed-loading" style={{ minHeight }} />
  const mark = (label: string, active: boolean, run: () => void, icon: ReactNode) => (
    <button type="button" className={active ? 'on' : ''} title={label} aria-label={label} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {icon}
    </button>
  )
  const inTable = editor.isActive('table')
  const inCode = editor.isActive('codeBlock')
  return (
    <div
      className={'rich-editor' + (drag ? ' drag' : '')}
      onDragOver={(e) => H.current.onUpload && e.dataTransfer.types.includes('Files') && (e.preventDefault(), setDrag(true))}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDrag(false)}
    >
      <BubbleMenu editor={editor} className="ed-bubble" shouldShow={({ editor, from, to }) => from !== to && !editor.isActive('image') && !editor.isActive('codeBlock')}>
        {link !== null ? (
          <form
            className="ed-link"
            onSubmit={(e) => {
              e.preventDefault()
              if (!link.trim() || link === 'https://') editor.chain().focus().extendMarkRange('link').unsetLink().run()
              else editor.chain().focus().extendMarkRange('link').setLink({ href: link.trim() }).run()
              setLink(null)
            }}
          >
            <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.preventDefault(), setLink(null), editor.commands.focus())} aria-label="Dirección del enlace" placeholder="https://… o LUDO-12" />
            <button type="submit" className="on" title="Aplicar">
              <I.check size={14} />
            </button>
            {editor.isActive('link') && (
              <button type="button" title="Quitar enlace" onClick={() => (editor.chain().focus().extendMarkRange('link').unsetLink().run(), setLink(null))}>
                <I.close size={14} />
              </button>
            )}
          </form>
        ) : (
          <>
        {mark('Negrita (Ctrl+B)', editor.isActive('bold'), () => editor.chain().focus().toggleBold().run(), <b>B</b>)}
        {mark('Cursiva (Ctrl+I)', editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run(), <i>I</i>)}
        {mark('Tachado', editor.isActive('strike'), () => editor.chain().focus().toggleStrike().run(), <s>S</s>)}
        {mark('Código', editor.isActive('code'), () => editor.chain().focus().toggleCode().run(), <span className="mono">{'</>'}</span>)}
        {mark('Resaltar (Ctrl+Mayús+H)', editor.isActive('highlight'), () => editor.chain().focus().toggleHighlight().run(), <span className="ed-hl">A</span>)}
        {mark('Enlace', editor.isActive('link'), () => setLink((editor.getAttributes('link').href as string | undefined) ?? 'https://'), <I.link size={14} />)}
        <span className="ed-sep" />
        {mark('Título', editor.isActive('heading', { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), <b>H</b>)}
        {mark('Cita', editor.isActive('blockquote'), () => editor.chain().focus().toggleBlockquote().run(), <span>❝</span>)}
        {mark('Lista de tareas', editor.isActive('taskList'), () => editor.chain().focus().toggleTaskList().run(), <I.checklist size={14} />)}
          </>
        )}
      </BubbleMenu>
      {inTable && (
        <div className="ed-table-tools" onMouseDown={(e) => e.preventDefault()}>
          <span className="muted small">Tabla</span>
          <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}>+ Fila</button>
          <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}>+ Columna</button>
          <button type="button" onClick={() => editor.chain().focus().deleteRow().run()}>− Fila</button>
          <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()}>− Columna</button>
          <button type="button" className="danger" onClick={() => editor.chain().focus().deleteTable().run()}>
            Quitar tabla
          </button>
        </div>
      )}
      {inCode && (
        <div className="ed-table-tools ed-code-tools" onMouseDown={(e) => e.target instanceof HTMLSelectElement || e.preventDefault()}>
          <span className="muted small">Código</span>
          <select
            value={normLang(editor.getAttributes('codeBlock').language as string | undefined)}
            onChange={(e) => editor.chain().focus().updateAttributes('codeBlock', { language: e.target.value || null }).run()}
            aria-label="Lenguaje del bloque de código"
          >
            {CODE_LANGUAGES.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      <EditorContent editor={editor} />
      {menu && menu.rect && <SuggestMenu menu={menu} onHover={(k) => setMenu({ ...menu, active: k })} />}
    </div>
  )
}

function SuggestMenu({ menu, onHover }: { menu: MenuState; onHover: (k: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  // La posición se recalcula al hacer scroll (en cualquier contenedor) o al cambiar el tamaño: el menú sigue pegado al «/».
  const [, setTick] = useState(0)
  useEffect(() => {
    let raf = 0
    const on = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => setTick((n) => n + 1))
    }
    addEventListener('scroll', on, true)
    addEventListener('resize', on)
    return () => (cancelAnimationFrame(raf), removeEventListener('scroll', on, true), removeEventListener('resize', on))
  }, [])
  const r = menu.getRect?.() ?? menu.rect!
  const below = innerHeight - r.bottom > 300
  useEffect(() => {
    ref.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }, [menu.active])
  return createPortal(
    <div
      ref={ref}
      className="ed-menu"
      role="listbox"
      style={{ left: Math.min(r.left, innerWidth - 300), ...(below ? { top: r.bottom + 6 } : { bottom: innerHeight - r.top + 6 }) }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="ed-menu-title">{menu.title}</div>
      {menu.items.length ? (
        menu.items.map((it, k) => (
          <button key={it.id + k} type="button" role="option" aria-selected={k === menu.active} className={k === menu.active ? 'active' : ''} onMouseEnter={() => onHover(k)} onClick={() => menu.run(it)}>
            <span className="ed-menu-icon">{it.icon ?? <I.list size={14} />}</span>
            <span className="grow ellipsis">{it.label}</span>
            {it.hint && <span className="muted small mono">{it.hint}</span>}
          </button>
        ))
      ) : (
        <div className="muted small ed-menu-empty">Sin resultados</div>
      )}
    </div>,
    document.body,
  )
}
