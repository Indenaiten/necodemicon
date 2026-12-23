// Copiar al portapapeles: API Clipboard y, si no está (http, iframes), textarea + execCommand.
export async function copyText(text, { nav = globalThis.navigator, doc = globalThis.document } = {}) {
  const value = String(text ?? '');
  try {
    if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(value); return true; }
  } catch { /* sin permiso: se prueba el respaldo */ }
  if (!doc?.createElement) return false;
  const ta = doc.createElement('textarea');
  ta.value = value;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed'; ta.style.opacity = '0';
  doc.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = doc.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

if (typeof HTMLElement !== 'undefined' && !customElements.get('neco-copy')) {
  customElements.define('neco-copy', class extends HTMLElement {
    connectedCallback() {
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<button part="button" type="button"><slot>Copiar</slot></button><span part="status" role="status" aria-live="polite"></span>';
      const status = root.querySelector('span');
      root.querySelector('button').addEventListener('click', async () => {
        const ok = await copyText(this.getAttribute('text') ?? this.textContent);
        status.textContent = ok ? (this.getAttribute('copied') || 'Copiado') : 'No se pudo copiar';
        this.dispatchEvent(new CustomEvent(ok ? 'copied' : 'copy-error', { bubbles: true }));
        setTimeout(() => { status.textContent = ''; }, 1500);
      });
    }
  });
}
