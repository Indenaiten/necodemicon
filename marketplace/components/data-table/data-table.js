// Tabla de datos. Ordenar, filtrar y paginar son funciones puras, para probarlas sin navegador.

const plain = (v) => String(v ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Filas ordenadas por una columna; los valores vacíos van siempre al final. No cambia el array que recibe. */
export function sortRows(rows, column, direction = 'asc') {
  if (!column) return [...rows];
  const sign = direction === 'desc' ? -1 : 1, empty = (v) => v === null || v === undefined || v === '';
  const compare = column.type === 'number' ? (a, b) => Number(a) - Number(b)
    : column.type === 'date' ? (a, b) => new Date(a) - new Date(b)
      : (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  return [...rows].sort((x, y) => {
    const a = x[column.key], b = y[column.key];
    if (empty(a) || empty(b)) return Number(empty(a)) - Number(empty(b));
    return sign * compare(a, b);
  });
}

/** Filas en las que aparecen todas las palabras (sin distinguir acentos ni mayúsculas). */
export function filterRows(rows, columns, query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return words.length ? rows.filter((r) => { const text = columns.map((c) => plain(r[c.key])).join(' '); return words.every((w) => text.includes(w)); }) : rows;
}

/** Una página: { rows, page, pages }. Sin tamaño, todo en una. */
export function pageOf(rows, page, size) {
  if (!(size > 0)) return { rows, page: 0, pages: 1 };
  const pages = Math.max(1, Math.ceil(rows.length / size)), at = Math.min(Math.max(0, page), pages - 1);
  return { rows: rows.slice(at * size, (at + 1) * size), page: at, pages };
}

const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };

if (typeof HTMLElement !== 'undefined' && !customElements.get('neco-table')) {
  customElements.define('neco-table', class extends HTMLElement {
    static observedAttributes = ['filter', 'selectable', 'page-size', 'label', 'empty'];
    #columns = []; #rows = []; #sort = null; #query = ''; #page = 0; #selected = new Set();

    set columns(v) { this.#columns = v || []; this.#draw(); }
    get columns() { return this.#columns; }
    set rows(v) { this.#rows = v || []; const ids = new Set(this.#rows.map((r) => r.id)); this.#selected = new Set([...this.#selected].filter((id) => ids.has(id))); this.#draw(); }
    get rows() { return this.#rows; }
    get selection() { return [...this.#selected]; }

    connectedCallback() {
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' }).innerHTML = `<style>
          :host { display: block; --b: var(--table-border, color-mix(in srgb, CanvasText 16%, transparent)); --a: var(--table-accent, light-dark(#4f46e5, #a5a0ff)); font-size: .95em; }
          .scroll { overflow-x: auto; border: 1px solid var(--b); border-radius: 10px; }
          table { width: 100%; border-collapse: collapse; }
          th, td { padding: 9px 12px; text-align: start; border-bottom: 1px solid var(--b); white-space: nowrap; }
          tbody tr:last-child td { border-bottom: 0; }
          tbody tr:hover { background: var(--table-hover, color-mix(in srgb, CanvasText 5%, transparent)); }
          .num { text-align: end; font-variant-numeric: tabular-nums; }
          th button { all: unset; cursor: pointer; font-weight: 600; display: inline-flex; gap: 6px; }
          th button::after { content: '↕'; opacity: .35; } [aria-sort=ascending] button::after { content: '↑'; opacity: 1; } [aria-sort=descending] button::after { content: '↓'; opacity: 1; }
          :focus-visible { outline: 2px solid var(--a); outline-offset: 2px; border-radius: 4px; }
          input { accent-color: var(--a); font: inherit; } input[type=search] { width: 100%; max-width: 280px; box-sizing: border-box; padding: 7px 10px; margin-bottom: 10px; border: 1px solid var(--b); border-radius: 8px; background: transparent; color: inherit; }
          .check { width: 1px; } .none { text-align: center; padding: 28px 12px; opacity: .7; }
          footer { display: flex; align-items: center; gap: 8px; justify-content: flex-end; padding-top: 10px; }
          footer button { font: inherit; padding: 5px 11px; border: 1px solid var(--b); border-radius: 8px; background: transparent; color: inherit; cursor: pointer; } footer button:disabled { opacity: .4; cursor: default; }
          caption { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
        </style><input type="search" aria-label="Filtrar" placeholder="Filtrar…"><div class="scroll"><table><caption></caption><thead></thead><tbody></tbody></table></div><footer></footer>`;
        this.shadowRoot.querySelector('input').addEventListener('input', (e) => { this.#query = e.target.value; this.#page = 0; this.#draw(); });
      }
      this.#draw();
    }

    attributeChangedCallback() { this.#draw(); }

    #sortBy(key) {
      this.#sort = this.#sort?.key !== key ? { key, dir: 'asc' } : this.#sort.dir === 'asc' ? { key, dir: 'desc' } : null;
      this.#draw();
      this.shadowRoot.querySelector(`th button[data-key="${CSS.escape(key)}"]`)?.focus();
    }

    #select(ids, on) {
      for (const id of ids) if (on) this.#selected.add(id); else this.#selected.delete(id);
      this.dispatchEvent(new CustomEvent('selection', { detail: { ids: this.selection }, bubbles: true }));
      this.#draw();
    }

    #draw() {
      const root = this.shadowRoot;
      if (!root) return;
      const cols = this.#columns, selectable = this.hasAttribute('selectable');
      const found = filterRows(this.#rows, cols, this.hasAttribute('filter') ? this.#query : '');
      const { rows, page, pages } = pageOf(sortRows(found, cols.find((c) => c.key === this.#sort?.key), this.#sort?.dir), this.#page, Number(this.getAttribute('page-size')));
      this.#page = page;
      root.querySelector('input').hidden = !this.hasAttribute('filter');
      root.querySelector('caption').textContent = this.getAttribute('label') || 'Tabla';

      const head = el('tr');
      if (selectable) {
        const all = el('input', { type: 'checkbox', ariaLabel: 'Elegir todas las de esta página', checked: rows.length > 0 && rows.every((r) => this.#selected.has(r.id)) });
        all.addEventListener('change', () => this.#select(rows.map((r) => r.id), all.checked));
        head.append(el('th', { className: 'check', scope: 'col' }, all));
      }
      for (const c of cols) {
        const b = el('button', { type: 'button', textContent: c.label || c.key });
        b.dataset.key = c.key;
        b.addEventListener('click', () => this.#sortBy(c.key));
        const th = el('th', { scope: 'col', className: c.type === 'number' ? 'num' : '' }, b);
        th.setAttribute('aria-sort', this.#sort?.key === c.key ? (this.#sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
        head.append(th);
      }
      root.querySelector('thead').replaceChildren(head);

      root.querySelector('tbody').replaceChildren(...(rows.length ? rows.map((r) => {
        const tr = el('tr');
        if (selectable) {
          const box = el('input', { type: 'checkbox', checked: this.#selected.has(r.id), ariaLabel: `Elegir ${r[cols[0]?.key] ?? 'la fila'}` });
          box.addEventListener('change', () => this.#select([r.id], box.checked));
          tr.append(el('td', { className: 'check' }, box));
        }
        for (const c of cols) {
          const v = r[c.key], text = c.format ? c.format(v, r) : v === null || v === undefined ? '' : c.type === 'number' ? Number(v).toLocaleString() : c.type === 'date' ? new Date(v).toLocaleDateString() : v;
          tr.append(el('td', { className: c.type === 'number' ? 'num' : '', textContent: text }));
        }
        tr.addEventListener('click', (e) => { if (!e.target.closest('input')) this.dispatchEvent(new CustomEvent('row-click', { detail: { row: r }, bubbles: true })); });
        return tr;
      }) : [el('tr', {}, el('td', { colSpan: Math.max(1, cols.length + Number(selectable)), className: 'none', textContent: this.#query ? 'Nada coincide' : this.getAttribute('empty') || 'Sin datos' }))]));

      const nav = root.querySelector('footer');
      nav.hidden = pages < 2;
      const go = (to, label, text) => { const b = el('button', { type: 'button', ariaLabel: label, textContent: text, disabled: to < 0 || to >= pages }); b.addEventListener('click', () => { this.#page = to; this.#draw(); }); return b; };
      nav.replaceChildren(el('span', { textContent: `${page + 1} de ${pages}`, role: 'status' }), go(page - 1, 'Página anterior', '←'), go(page + 1, 'Página siguiente', '→'));
    }
  });
}
