// Prueba la lógica con un DOM mínimo (sin navegador).
import { test } from 'node:test';
import assert from 'node:assert/strict';

class El {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.className = ''; this.textContent = ''; this.parent = null; }
  append(...k) { for (const c of k) { c.parent = this; this.children.push(c); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(e, f) { this.listeners[e] = f; }
  querySelectorAll() { return this.children.filter((c) => c.className.startsWith('t ')); }
}
const registry = new Map();
globalThis.HTMLElement = class { attachShadow() { this.shadowRoot = new El('shadow'); return this.shadowRoot; } };
globalThis.document = { createElement: (t) => new El(t) };
globalThis.customElements = { get: (n) => registry.get(n), define: (n, c) => registry.set(n, c) };

const { NecoToast } = await import('./toast.js');

test('se registra como <neco-toast>', () => assert.equal(registry.get('neco-toast'), NecoToast));

test('muestra el aviso con su tipo y rol accesible', () => {
  const t = new NecoToast();
  const n = t.show('Guardado', { type: 'success', duration: 0 });
  assert.equal(n.className, 't success');
  assert.equal(n.attrs.role, 'status');
  assert.equal(n.children[0].textContent, 'Guardado');
  assert.equal(t.show('Fallo', { type: 'error', duration: 0 }).attrs.role, 'alert');
  assert.equal(t.show('x', { type: 'raro', duration: 0 }).className, 't info');
});

test('se cierra con el botón y con el tiempo', async () => {
  const t = new NecoToast();
  const n = t.show('a', { duration: 0 });
  n.children[1].listeners.click();
  assert.equal(t.shadowRoot.querySelectorAll().length, 0);
  t.show('b', { duration: 10 });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(t.shadowRoot.querySelectorAll().length, 0);
});
