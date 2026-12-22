// El visor de Markdown del dashboard: lo que se ve en Documentación, el notebook, los README y la ayuda.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// md.js se carga en el navegador con htm y preact: aquí solo hace falta su función pura.
const src = fs.readFileSync(new URL('../web/js/md.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export const Markdown[\s\S]*$/m, '');
const { toHtml } = await import(`data:text/javascript;base64,${Buffer.from(src.includes('cx(') ? `const cx = (...a) => a.filter(Boolean).join(' ');\n${src}` : src).toString('base64')}`);
const p = (t) => toHtml(t).replace(/^<p>|<\/p>$/g, '');

test('markdown: negritas de un carácter y varias en la misma línea', () => {
  assert.equal(p('En **⋯**: reiniciar, y **no sus datos**.'), 'En <strong>⋯</strong>: reiniciar, y <strong>no sus datos</strong>.');
  assert.equal(p('**a** **b**'), '<strong>a</strong> <strong>b</strong>');
  assert.equal(p('2 ** 3 ** 4'), '2 ** 3 ** 4');
});

test('markdown: código y negrita dentro de un enlace', () => {
  assert.match(p('Mira [`scripts/`](https://a.b/c) y `x`'), /^Mira <a href="https:\/\/a\.b\/c"[^>]*><code>scripts\/<\/code><\/a> y <code>x<\/code>$/);
  assert.match(p('`uno` [**dos** `tres`](guia.md)'), /^<code>uno<\/code> <a href="#" data-ref="guia\.md"><strong>dos<\/strong> <code>tres<\/code><\/a>$/);
});

test('markdown: nada de lo escrito se ejecuta', () => {
  assert.doesNotMatch(toHtml('<img src=x onerror=alert(1)> [x](javascript:alert(1)) ![y](javascript:1)'), /<img|href="javascript/);
  assert.match(toHtml('```html\n<script>1</script>\n```'), /&lt;script&gt;/);
});
