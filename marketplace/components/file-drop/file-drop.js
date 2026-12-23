// Zona para soltar ficheros. Las comprobaciones son funciones puras, para probarlas sin navegador.
// Son una ayuda para quien los sube: el servidor tiene que volver a comprobarlo todo.

const UNITS = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 };
/** «2MB» → 2097152. Sin unidad, bytes. Infinity si no se entiende. */
export function parseSize(text) {
  const m = /^\s*([\d.,]+)\s*(b|kb|mb|gb)?\s*$/i.exec(text ?? '');
  return m ? Number(m[1].replace(',', '.')) * UNITS[(m[2] || 'b').toLowerCase()] : Infinity;
}

/** ¿Encaja con un `accept` de HTML? («image/*,.pdf,text/plain»; vacío: todo). */
export function accepts(file, accept) {
  const rules = String(accept || '').split(',').map((r) => r.trim().toLowerCase()).filter(Boolean);
  if (!rules.length) return true;
  const type = (file.type || '').toLowerCase(), name = file.name.toLowerCase();
  return rules.some((r) => (r.startsWith('.') ? name.endsWith(r) : r.endsWith('/*') ? type.startsWith(r.slice(0, -1)) : type === r));
}

/** Separa los que valen de los que no, con el motivo. */
export function checkFiles(files, { accept, maxSize = Infinity, multiple = true } = {}) {
  const ok = [], rejected = [];
  for (const file of files) {
    if (!accepts(file, accept)) rejected.push({ file, reason: 'No es de un tipo permitido' });
    else if (file.size > maxSize) rejected.push({ file, reason: 'Pesa demasiado' });
    else if (!multiple && ok.length) rejected.push({ file, reason: 'Solo se puede uno' });
    else ok.push(file);
  }
  return { files: ok, rejected };
}

if (typeof HTMLElement !== 'undefined' && !customElements.get('neco-file-drop')) {
  customElements.define('neco-file-drop', class extends HTMLElement {
    static observedAttributes = ['label', 'accept', 'max-size', 'multiple'];
    connectedCallback() {
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open', delegatesFocus: true }).innerHTML = `<style>
          :host { display: block; --a: var(--drop-accent, light-dark(#4f46e5, #a5a0ff)); }
          button { width: 100%; font: inherit; color: inherit; cursor: pointer; padding: 28px 18px; border: 2px dashed var(--drop-border, color-mix(in srgb, CanvasText 25%, transparent)); border-radius: 14px; background: transparent; display: grid; gap: 4px; justify-items: center; }
          button:hover, button.over { border-color: var(--a); background: color-mix(in srgb, var(--a) 8%, transparent); }
          button:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
          svg { width: 28px; height: 28px; opacity: .7; } small { opacity: .65; }
          ul { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 4px; font-size: .9em; } .bad { color: light-dark(#b42318, #ff9a8f); }
        </style><button type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg><b></b><small></small></button><input type="file" hidden><ul aria-live="polite"></ul>`;
        const $ = (s) => this.shadowRoot.querySelector(s), drop = $('button'), input = $('input');
        drop.addEventListener('click', () => input.click());
        input.addEventListener('change', () => { this.#take(input.files); input.value = ''; });
        let depth = 0; // Pasar por encima de un hijo también dispara dragleave.
        drop.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; drop.classList.add('over'); });
        drop.addEventListener('dragover', (e) => e.preventDefault());
        drop.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } });
        drop.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; drop.classList.remove('over'); this.#take(e.dataTransfer.files); });
      }
      this.#sync();
    }
    attributeChangedCallback() { this.#sync(); }
    #sync() {
      if (!this.shadowRoot) return;
      const $ = (s) => this.shadowRoot.querySelector(s), accept = this.getAttribute('accept'), max = this.getAttribute('max-size');
      $('b').textContent = this.getAttribute('label') || 'Suelta aquí los ficheros';
      $('small').textContent = ['o pulsa para elegirlos', accept, max && `hasta ${max}`].filter(Boolean).join(' · ');
      $('input').accept = accept || ''; $('input').multiple = this.hasAttribute('multiple');
    }
    #take(list) {
      const r = checkFiles([...list], { accept: this.getAttribute('accept'), maxSize: parseSize(this.getAttribute('max-size')), multiple: this.hasAttribute('multiple') });
      const row = (text, className) => Object.assign(document.createElement('li'), { textContent: text, className });
      this.shadowRoot.querySelector('ul').replaceChildren(...r.files.map((f) => row(`✓ ${f.name}`, '')), ...r.rejected.map((x) => row(`✕ ${x.file.name}: ${x.reason.toLowerCase()}`, 'bad')));
      this.dispatchEvent(new CustomEvent('files', { detail: r, bubbles: true }));
    }
  });
}
