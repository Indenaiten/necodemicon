// Menú desplegable (patrón WAI-ARIA menu button). La navegación es una función pura para poder probarla.

/**
 * Índice del elemento activo tras pulsar `key`. `labels` son los textos (para buscar por letra) y
 * `disabled` los índices deshabilitados, que se saltan. Devuelve null si la tecla no navega.
 */
export function menuIndex(key, current, labels, disabled = []) {
  const n = labels.length;
  const ok = (i) => !disabled.includes(i);
  const step = (from, dir) => { for (let k = 1; k <= n; k++) { const i = (from + dir * k + n * k) % n; if (ok(i)) return i; } return current; };
  if (key === 'ArrowDown') return step(current, 1);
  if (key === 'ArrowUp') return step(current < 0 ? 0 : current, -1);
  if (key === 'Home') return step(-1, 1);
  if (key === 'End') return step(n, -1);
  if (key.length === 1 && /\S/.test(key)) {
    const k = key.toLowerCase();
    for (let s = 1; s <= n; s++) { const i = (current + s) % n; if (ok(i) && labels[i].trim().toLowerCase().startsWith(k)) return i; }
    return current;
  }
  return null;
}

if (typeof HTMLElement !== 'undefined' && !customElements.get('neco-dropdown')) {
  customElements.define('neco-dropdown', class extends HTMLElement {
    static observedAttributes = ['label'];
    attributeChangedCallback() { if (this.trigger) this.trigger.textContent = `${this.getAttribute('label') || 'Menú'} ▾`; }
    connectedCallback() {
      if (this.shadowRoot) return;
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>
        :host { position: relative; display: inline-block; }
        .trigger { font: inherit; padding: 7px 12px; border: 1px solid color-mix(in srgb, CanvasText 22%, transparent); border-radius: 8px; background: transparent; color: inherit; cursor: pointer; }
        [role=menu] { position: absolute; z-index: 10; top: calc(100% + 4px); left: 0; min-width: 100%; padding: 4px; border-radius: 8px; background: var(--dropdown-bg, light-dark(#fff, #221f2a)); box-shadow: 0 8px 24px rgba(0,0,0,.15); }
        [role=menu][hidden] { display: none; }
        ::slotted(*) { display: block; width: 100%; text-align: left; font: inherit; border: 0; background: none; color: inherit; padding: 6px 10px; border-radius: 6px; cursor: pointer; white-space: nowrap; }
        ::slotted(:focus) { outline: none; background: var(--dropdown-accent, light-dark(#eef2ff, #37324a)); }
      </style><button class="trigger" part="trigger" aria-haspopup="menu" aria-expanded="false"></button><div role="menu" part="menu" hidden><slot></slot></div>`;
      this.trigger = root.querySelector('.trigger');
      this.menu = root.querySelector('[role=menu]');
      this.trigger.textContent = `${this.getAttribute('label') || 'Menú'} ▾`;
      this.items.forEach((i) => { i.setAttribute('role', 'menuitem'); i.tabIndex = -1; });
      this.trigger.addEventListener('click', () => (this.menu.hidden ? this.open(0) : this.close()));
      this.trigger.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.open(e.key === 'ArrowUp' ? this.items.length - 1 : 0); } });
      this.addEventListener('keydown', (e) => {
        if (this.menu.hidden || e.target === this) return;
        if (e.key === 'Escape') { e.preventDefault(); this.close(true); return; }
        if (e.key === 'Tab') { this.close(); return; }
        const items = this.items;
        const cur = items.indexOf(e.target.closest('[role=menuitem]'));
        const n = menuIndex(e.key, cur, items.map((i) => i.textContent || ''), items.flatMap((x, i) => (x.disabled ? [i] : [])));
        if (n !== null) { e.preventDefault(); items[n].focus(); }
      });
      this.addEventListener('click', (e) => {
        const item = e.target.closest('[role=menuitem]');
        if (!item || item.disabled) return;
        this.dispatchEvent(new CustomEvent('select', { detail: { value: item.value ?? item.getAttribute('value') ?? item.textContent }, bubbles: true }));
        this.close(true);
      });
      this.outside = (e) => { if (!e.composedPath().includes(this)) this.close(); };
    }
    get items() { return [...this.children].filter((c) => c.getAttribute('role') === 'menuitem' || c.tagName === 'BUTTON'); }
    open(i = 0) {
      this.menu.hidden = false; this.trigger.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', this.outside);
      this.items[i]?.focus();
    }
    close(refocus = false) {
      this.menu.hidden = true; this.trigger.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', this.outside);
      if (refocus) this.trigger.focus();
    }
  });
}
