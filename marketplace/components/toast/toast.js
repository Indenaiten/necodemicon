// <neco-toast>: avisos emergentes accesibles. API: el.show(texto, { type, duration }).
const STYLE = `
:host { position: fixed; inset: auto 16px 16px auto; display: flex; flex-direction: column; gap: 8px; z-index: 9999; font: 14px/1.4 system-ui, sans-serif; }
.t { display: flex; gap: 10px; align-items: center; min-width: 220px; max-width: 380px; padding: 10px 14px; border-radius: 8px;
  background: var(--toast-bg, #1f2328); color: var(--toast-fg, #fff); box-shadow: 0 4px 16px rgb(0 0 0 / .25);
  border-left: 4px solid var(--c); animation: in .18s ease-out; }
.t.success { --c: var(--toast-success, #2da44e); } .t.error { --c: var(--toast-error, #cf222e); } .t.info { --c: var(--toast-info, #0969da); }
.t span { flex: 1; }
button { all: unset; cursor: pointer; opacity: .7; padding: 0 4px; } button:hover, button:focus-visible { opacity: 1; outline: 1px solid currentColor; border-radius: 4px; }
@keyframes in { from { opacity: 0; transform: translateY(8px); } }
@media (prefers-reduced-motion: reduce) { .t { animation: none; } }`;

export class NecoToast extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    root.append(style);
  }

  /** Muestra un aviso. type: success | error | info. duration en ms (0 = hasta cerrarlo). */
  show(text, { type = 'info', duration = 4000 } = {}) {
    const t = document.createElement('div');
    t.className = `t ${['success', 'error', 'info'].includes(type) ? type : 'info'}`;
    t.setAttribute('role', type === 'error' ? 'alert' : 'status');
    const msg = document.createElement('span');
    msg.textContent = text;
    const close = document.createElement('button');
    close.textContent = '✕';
    close.setAttribute('aria-label', 'Cerrar aviso');
    close.addEventListener('click', () => t.remove());
    t.append(msg, close);
    this.shadowRoot.append(t);
    if (duration > 0) setTimeout(() => t.remove(), duration);
    return t;
  }

  clear() { this.shadowRoot.querySelectorAll('.t').forEach((t) => t.remove()); }
}

if (!customElements.get('neco-toast')) customElements.define('neco-toast', NecoToast);
