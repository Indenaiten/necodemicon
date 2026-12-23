// Pestañas accesibles. La navegación por teclado es una función pura (nextIndex) para poder probarla.

/** Índice de la pestaña tras pulsar `key` estando en `current` (de `count`); null si la tecla no navega. */
export function nextIndex(key, current, count, { orientation = 'horizontal' } = {}) {
  const prev = orientation === 'vertical' ? 'ArrowUp' : 'ArrowLeft';
  const next = orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight';
  if (key === next) return (current + 1) % count;
  if (key === prev) return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

let uid = 0;
if (typeof HTMLElement !== 'undefined' && !customElements.get('neco-tabs')) {
  customElements.define('neco-tabs', class extends HTMLElement {
    static get observedAttributes() { return ['selected']; }
    connectedCallback() {
      if (this.shadowRoot) return;
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>
        :host { display: block; }
        [role=tablist] { display: flex; gap: 4px; border-bottom: 1px solid var(--tabs-border, color-mix(in srgb, CanvasText 16%, transparent)); }
        ::slotted([slot=tab]) { border: 0; background: none; color: inherit; padding: 8px 12px; cursor: pointer; border-bottom: 2px solid transparent; font: inherit; }
        ::slotted([slot=tab][aria-selected=true]) { border-bottom-color: var(--tabs-accent, light-dark(#4f46e5, #a5a0ff)); font-weight: 600; }
        ::slotted([slot=tab]:focus-visible) { outline: 2px solid var(--tabs-accent, light-dark(#4f46e5, #a5a0ff)); outline-offset: 2px; }
        .panels { padding-top: 12px; }
      </style><div role="tablist" part="tablist"><slot name="tab"></slot></div><div class="panels" part="panels"><slot name="panel"></slot></div>`;
      const id = `neco-tabs-${++uid}`;
      this.tabs.forEach((t, i) => { t.setAttribute('role', 'tab'); t.id ||= `${id}-tab-${i}`; });
      this.panels.forEach((p, i) => { p.setAttribute('role', 'tabpanel'); p.id ||= `${id}-panel-${i}`; p.setAttribute('aria-labelledby', this.tabs[i]?.id || ''); p.tabIndex = 0; });
      this.addEventListener('click', (e) => { const i = this.tabs.indexOf(e.target.closest('[slot=tab]')); if (i >= 0) this.select(i); });
      this.addEventListener('keydown', (e) => {
        const cur = this.tabs.indexOf(e.target.closest('[slot=tab]'));
        if (cur < 0) return;
        if (this.hasAttribute('manual') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.select(cur); return; }
        const n = nextIndex(e.key, cur, this.tabs.length, { orientation: this.getAttribute('orientation') || 'horizontal' });
        if (n === null) return;
        e.preventDefault();
        this.tabs[n].focus();
        if (!this.hasAttribute('manual')) this.select(n);
      });
      this.select(Number(this.getAttribute('selected') || 0), { silent: true });
    }
    attributeChangedCallback(_, __, v) { if (this.shadowRoot) this.select(Number(v || 0), { silent: true }); }
    get tabs() { return [...this.querySelectorAll(':scope > [slot=tab]')]; }
    get panels() { return [...this.querySelectorAll(':scope > [slot=panel]')]; }
    select(i, { silent = false } = {}) {
      this.tabs.forEach((t, j) => { t.setAttribute('aria-selected', String(i === j)); t.setAttribute('aria-controls', this.panels[j]?.id || ''); t.tabIndex = i === j ? 0 : -1; });
      this.panels.forEach((p, j) => { p.hidden = i !== j; });
      this.index = i;
      if (!silent) this.dispatchEvent(new CustomEvent('tab-change', { detail: { index: i }, bubbles: true }));
    }
  });
}
