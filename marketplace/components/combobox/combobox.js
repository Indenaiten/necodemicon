// Campo con sugerencias. Buscar y moverse por la lista son funciones puras, para probarlas sin navegador.

const plain = (v) => String(v ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Opciones que contienen el texto; las que empiezan por él, primero. */
export function matchOptions(options, query, limit = 50) {
  const q = plain(query).trim();
  if (!q) return options.slice(0, limit);
  const hits = options.map((o) => ({ o, at: plain(`${o.label} ${o.hint || ''}`).indexOf(q) })).filter((x) => x.at >= 0);
  return hits.sort((a, b) => Number(a.at > 0) - Number(b.at > 0)).slice(0, limit).map((x) => x.o);
}

/** Opción activa tras pulsar una tecla (-1: ninguna); null si la tecla no mueve. */
export function moveActive(key, active, count) {
  if (!count) return key === 'ArrowDown' || key === 'ArrowUp' ? -1 : null;
  if (key === 'ArrowDown') return active >= count - 1 ? 0 : active + 1;
  if (key === 'ArrowUp') return active <= 0 ? count - 1 : active - 1;
  return null;
}

let uid = 0;
if (typeof HTMLElement !== 'undefined' && !customElements.get('neco-combobox')) {
  customElements.define('neco-combobox', class extends HTMLElement {
    static formAssociated = true;
    static observedAttributes = ['label', 'placeholder', 'disabled', 'value', 'required'];
    #internals = this.attachInternals();
    #options = []; #shown = []; #active = -1; #value = ''; #text = ''; #turn = 0; #timer;
    /** Función asíncrona que devuelve las sugerencias de un texto, en vez de `options`. */
    load = null;

    set options(v) { this.#options = v || []; this.#sync(); }
    get options() { return this.#options; }
    get value() { return this.#value; }
    set value(v) { const o = this.#options.find((x) => String(x.value) === String(v ?? '')); this.#set(o || (v ? { value: v, label: v } : null), false); }

    connectedCallback() {
      if (this.shadowRoot) return;
      const id = `neco-combo-${++uid}`;
      this.attachShadow({ mode: 'open', delegatesFocus: true }).innerHTML = `<style>
        :host { display: inline-block; position: relative; --b: var(--combo-border, color-mix(in srgb, CanvasText 22%, transparent)); --a: var(--combo-accent, light-dark(#4f46e5, #a5a0ff)); }
        label { display: block; font-size: .85em; font-weight: 600; margin-bottom: 5px; }
        input { width: 100%; box-sizing: border-box; font: inherit; padding: 8px 11px; border: 1px solid var(--b); border-radius: 8px; background: transparent; color: inherit; }
        input:focus-visible { outline: 2px solid var(--a); outline-offset: 1px; } input:disabled { opacity: .5; }
        ul { position: absolute; z-index: 20; inset-inline: 0; margin: 5px 0 0; padding: 5px; list-style: none; max-height: 240px; overflow: auto; border: 1px solid var(--b); border-radius: 10px; background: var(--combo-bg, light-dark(#fff, #221f2a)); box-shadow: 0 10px 30px rgb(0 0 0 / .18); }
        li { padding: 7px 9px; border-radius: 6px; cursor: pointer; } li[aria-selected=true] { background: color-mix(in srgb, var(--a) 18%, transparent); }
        li small { display: block; opacity: .65; } .info { cursor: default; opacity: .65; }
      </style><label for="${id}"></label><input id="${id}" role="combobox" autocomplete="off" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-l"><ul id="${id}-l" role="listbox" hidden></ul>`;
      this.input = this.shadowRoot.querySelector('input'); this.list = this.shadowRoot.querySelector('ul'); this.id_ = id;
      this.input.addEventListener('input', () => { this.#set(null, true, this.input.value); void this.#open(); });
      this.input.addEventListener('focus', () => { this.input.select(); });
      this.input.addEventListener('click', () => { void this.#open(); });
      this.input.addEventListener('blur', () => this.#close());
      this.input.addEventListener('keydown', (e) => this.#key(e));
      this.list.addEventListener('pointerdown', (e) => { e.preventDefault(); const li = e.target.closest('li[data-i]'); if (li) this.#pick(Number(li.dataset.i)); });
      this.#sync();
      if (this.hasAttribute('value')) this.value = this.getAttribute('value');
    }

    attributeChangedCallback(name, _, v) { if (!this.shadowRoot) return; if (name === 'value') this.value = v; else this.#sync(); }
    formResetCallback() { this.value = this.getAttribute('value') || ''; }

    #sync() {
      if (!this.shadowRoot) return;
      this.shadowRoot.querySelector('label').textContent = this.getAttribute('label') || '';
      this.input.placeholder = this.getAttribute('placeholder') || '';
      this.input.disabled = this.hasAttribute('disabled');
      this.#internals.setValidity(this.hasAttribute('required') && !this.#value ? { valueMissing: true } : {}, 'Elige una opción de la lista', this.input);
    }
    #set(option, typing, text = '') {
      const before = this.#value;
      this.#value = option ? String(option.value) : ''; this.#text = option ? option.label : text;
      if (this.input && !typing) this.input.value = this.#text;
      this.#internals.setFormValue(this.#value);
      this.#sync();
      if (before !== this.#value) this.dispatchEvent(new Event('change', { bubbles: true }));
    }
    async #open() {
      if (this.hasAttribute('disabled')) return;
      const turn = ++this.#turn, query = this.#value ? '' : this.input.value;
      if (this.load) {
        this.#paint([], 'Buscando…');
        await new Promise((ok) => { clearTimeout(this.#timer); this.#timer = setTimeout(ok, 200); });
        let found = [], failed = false;
        try { found = await this.load(query); } catch { failed = true; }
        if (turn !== this.#turn) return; // Ha llegado tarde: ya se ha escrito otra cosa.
        this.#paint(found, failed ? 'No se ha podido buscar' : 'Sin resultados');
      } else this.#paint(matchOptions(this.#options, query), 'Sin resultados');
    }
    #paint(options, message) {
      this.#shown = options; this.#active = -1;
      this.list.replaceChildren(...(options.length ? options.map((o, i) => {
        const li = document.createElement('li');
        li.id = `${this.id_}-${i}`; li.dataset.i = i; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false'); li.textContent = o.label;
        if (o.hint) li.append(Object.assign(document.createElement('small'), { textContent: o.hint }));
        return li;
      }) : [Object.assign(document.createElement('li'), { className: 'info', textContent: message, role: 'status' })]));
      this.list.hidden = false; this.input.setAttribute('aria-expanded', 'true');
    }
    #mark(i) {
      this.#active = i;
      [...this.list.children].forEach((li, j) => { li.setAttribute('aria-selected', String(i === j)); if (i === j) li.scrollIntoView({ block: 'nearest' }); });
      if (i >= 0) this.input.setAttribute('aria-activedescendant', `${this.id_}-${i}`); else this.input.removeAttribute('aria-activedescendant');
    }
    #close() { this.#turn++; clearTimeout(this.#timer); this.list.hidden = true; this.input.setAttribute('aria-expanded', 'false'); this.input.removeAttribute('aria-activedescendant'); if (!this.#value) this.input.value = ''; }
    #pick(i) { const o = this.#shown[i]; if (!o) return; this.#set(o, false); this.#close(); }
    #key(e) {
      const next = moveActive(e.key, this.#active, this.#shown.length);
      if (next !== null) { e.preventDefault(); if (this.list.hidden) void this.#open(); else this.#mark(next); return; }
      if (e.key === 'Enter' && !this.list.hidden && this.#active >= 0) { e.preventDefault(); this.#pick(this.#active); }
      if (e.key === 'Escape' && !this.list.hidden) { e.preventDefault(); e.stopPropagation(); this.#close(); }
    }
  });
}
