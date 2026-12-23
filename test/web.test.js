// La web no se compila, así que un nombre sin importar solo se vería al abrir la página: aquí se comprueba que lo que
// exportan los módulos propios y se usa en un fichero esté importado, y que lo que se importa exista.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/i18n.js';

const JS = fileURLToPath(new URL('../web/js/', import.meta.url));
const files = fs.readdirSync(JS, { recursive: true }).map(String).filter((f) => f.endsWith('.js')).map((f) => path.join(JS, f));
const read = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));
/** Sin comentarios ni textos sueltos, dejando lo que va dentro de ${…}. */
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{(])\/\/.*$/gm, '$1').replace(/'(?:\\.|[^'\\\n])*'/g, "''");
const names = (list) => list.split(',').map((x) => x.trim()).filter(Boolean);
const exportsOf = (f) => {
  const s = read.get(f), out = new Set();
  for (const m of s.matchAll(/^export (?:async )?(?:function\*?|const|let|class) (\w[\w$]*)/gm)) out.add(m[1]);
  // «export const get = …, post = …»: varios en la misma línea.
  for (const m of s.matchAll(/^export const .*$/gm)) for (const x of m[0].matchAll(/,\s*(\w[\w$]*)\s*=\s/g)) out.add(x[1]);
  for (const m of s.matchAll(/^export \{([^}]*)\}/gm)) for (const n of names(m[1])) out.add(n.split(/\s+as\s+/).pop());
  if (/^export \*/m.test(s)) out.add('*');
  return out;
};
const all = new Map(files.map((f) => [f, exportsOf(f)]));
// Los que comparten todas las páginas: si se usan, hay que importarlos.
const SHARED = ['lib.js', 'ui.js', 'state.js', 'router.js', 'pieces.js'].flatMap((f) => [...all.get(path.join(JS, f))]).filter((n) => n.length > 4 && n !== '*');

test('web: todo lo que se importa existe, y lo que se usa está importado', () => {
  const bad = [];
  for (const f of files) {
    const s = read.get(f), have = new Set();
    for (const m of s.matchAll(/^import \{([^}]*)\} from '(\.[^']+)'/gm)) {
      const from = path.resolve(path.dirname(f), m[2]), ex = all.get(from);
      if (!ex) { bad.push(`${path.relative(JS, f)}: no existe ${m[2]}`); continue; }
      for (const n of names(m[1])) { const [orig, as] = n.split(/\s+as\s+/); have.add(as || orig); if (!ex.has(orig) && !ex.has('*')) bad.push(`${path.relative(JS, f)}: ${m[2]} no exporta ${orig}`); }
    }
    const body = code(s.replace(/^import [\s\S]*?;$/gm, ''));
    for (const n of SHARED) {
      if (have.has(n)) continue;
      const id = n.replace(/\$/g, '\\$');
      const used = new RegExp(`(?:^|[^\\w$.'"\`-])${id}\\(|<\\$\\{${id}\\}`, 'm').test(body);
      const own = new RegExp(`(?:function\\*?|const|let|var|class)\\s+${id}\\b|[{,(\\[]\\s*${id}\\s*[,})\\]=:]|\\b${id}\\s*=>|,\\s*${id}\\s*=`, 'm').test(body);
      if (used && !own) bad.push(`${path.relative(JS, f)}: usa ${n} sin importarlo`);
    }
  }
  assert.deepEqual(bad, []);
});

/** Las etiquetas de una plantilla html`…` que no casan: htm no avisa, y la página deja de pintarse al llegar a ella. */
function unbalanced(chunks) {
  const s = chunks.map((c, n) => (n ? `\0${n - 1}\0` : '') + c).join('').replace(/<!--[\s\S]*?-->/g, ''), open = [];
  for (const m of s.matchAll(/<(\/?)(\0\d+\0|[A-Za-z][\w-]*|\/|)((?:"[^"]*"|'[^']*'|[^"'>])*?)(\/?)>/g)) {
    const [, end, name, , self] = m, near = s.slice(m.index, m.index + 60).replace(/\0\d+\0/g, '${…}');
    if (!end) { if (!self) open.push([name, near]); continue; }
    const last = open.pop();
    if (!last) return `sobra ${near}`;
    if (name && name !== '/' && !name.startsWith('\0') && last[0] !== name) return `${last[1]} … se cierra con ${near}`;
  }
  return open.length ? `sin cerrar ${open.at(-1)[1]}` : '';
}
test('web: las plantillas cierran lo que abren', () => {
  const bad = [];
  const walk = (nodes, f) => { for (const n of nodes) if (n?.holes) { if (n.kind === 'html') { const b = unbalanced(n.chunks); if (b) bad.push(`${path.relative(JS, f)}: ${b}`); } for (const h of n.holes) walk(h, f); } };
  for (const f of files) walk(parse(read.get(f)), f);
  assert.deepEqual(bad, []);
  assert.match(unbalanced(['<div><b>x</b></div></div>']), /sobra/); assert.match(unbalanced(['<', '><p>x<//>']), /sin cerrar/); assert.equal(unbalanced(['<', ' on=', '><br />', '<//>']), '');
});
