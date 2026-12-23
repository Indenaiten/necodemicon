// Modal accesible sobre <dialog>: el navegador ya atrapa el foco y gestiona Escape; aquí se añade el resto.

/** Elementos que pueden recibir el foco, en orden. */
export const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Siguiente elemento al pulsar Tab (o Mayús+Tab) dentro del diálogo: el foco da la vuelta. */
export function cycleFocus(items, current, backwards = false) {
  if (!items.length) return null;
  const i = items.indexOf(current);
  if (backwards) return items[i <= 0 ? items.length - 1 : i - 1];
  return items[i === -1 || i === items.length - 1 ? 0 : i + 1];
}

/** Textos y estilo del diálogo de confirmación. */
export function confirmOptions(message, o = {}) {
  return { heading: o.heading || 'Confirmar', message: String(message ?? ''), ok: o.ok || 'Aceptar', cancel: o.cancel || 'Cancelar', danger: !!o.danger };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

if (typeof HTMLElement !== 'undefined' && !customElements.get('neco-modal')) {
  customElements.define('neco-modal', class extends HTMLElement {
    static observedAttributes = ['heading'];
    attributeChangedCallback() { const h = this.shadowRoot?.querySelector('h2'); if (h) h.textContent = this.getAttribute('heading') || ''; }
    connectedCallback() {
      if (this.shadowRoot) return;
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>
        dialog { border: 0; border-radius: 12px; padding: 0; min-width: min(420px, 92vw); max-width: 92vw; background: var(--modal-bg, light-dark(#fff, #221f2a)); color: CanvasText; box-shadow: 0 20px 60px rgba(0,0,0,.25); }
        dialog::backdrop { background: rgba(15, 23, 42, .45); }
        header { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 1px solid color-mix(in srgb, CanvasText 12%, transparent); }
        h2 { margin: 0; font-size: 1.05rem; }
        .body { padding: 18px; } footer { display: flex; justify-content: flex-end; gap: 8px; padding: 0 18px 16px; }
        ::slotted(button) { font: inherit; padding: 7px 14px; border-radius: 8px; border: 1px solid color-mix(in srgb, CanvasText 22%, transparent); background: transparent; color: inherit; cursor: pointer; }
        ::slotted(button.ok) { background: var(--modal-accent, #4f46e5); color: #fff; border-color: transparent; }
        ::slotted(button.danger) { background: var(--modal-danger, #dc2626); }
        .x { font: inherit; background: none; color: inherit; cursor: pointer; border: 0; font-size: 1.3rem; line-height: 1; padding: 2px 8px; }
        @media (prefers-reduced-motion: no-preference) { dialog[open] { animation: in .15s ease-out; } @keyframes in { from { opacity: 0; transform: translateY(8px); } } }
      </style><dialog part="dialog" aria-labelledby="t"><header><h2 id="t" part="heading"></h2><button class="x" aria-label="Cerrar" value="">×</button></header>
      <div class="body" part="body"><slot></slot></div><footer part="footer"><slot name="footer"></slot></footer></dialog>`;
      this.dialog = root.querySelector('dialog');
      root.querySelector('h2').textContent = this.getAttribute('heading') || '';
      root.querySelector('.x').addEventListener('click', () => this.close());
      // Clic en el fondo: el destino del clic es el propio <dialog>.
      this.dialog.addEventListener('click', (e) => { if (e.target === this.dialog && !this.hasAttribute('persistent')) this.close(); });
      this.dialog.addEventListener('cancel', (e) => { if (this.hasAttribute('persistent')) e.preventDefault(); });
      this.dialog.addEventListener('close', () => {
        this.opener?.focus?.();
        this.dispatchEvent(new CustomEvent('close', { detail: { value: this.value ?? null } }));
      });
    }
    open() { this.connectedCallback(); this.value = null; this.opener = document.activeElement; this.dialog.showModal(); }
    close(value = null) { this.value = value; this.dialog?.close(); }
  });
}

/** Diálogo de confirmación: resuelve true (aceptar) o false (cancelar, Escape o clic fuera). */
export function confirmDialog(message, o = {}) {
  const opt = confirmOptions(message, o);
  const m = document.createElement('neco-modal');
  m.setAttribute('heading', opt.heading);
  m.innerHTML = `<p>${esc(opt.message)}</p><button slot="footer" data-v="0">${esc(opt.cancel)}</button><button slot="footer" class="ok${opt.danger ? ' danger' : ''}" data-v="1">${esc(opt.ok)}</button>`;
  document.body.append(m);
  return new Promise((resolve) => {
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) m.close(b.dataset.v === '1'); });
    m.addEventListener('close', (e) => { m.remove(); resolve(e.detail.value === true); }, { once: true });
    m.open();
    m.querySelector('.ok')?.focus();
  });
}
