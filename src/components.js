// Componentes y snippets probados: código que la IA integra en lugar de escribirlo.
// Cada uno es una carpeta con component.yaml:
//   description, type (component | snippet), stack [vue, react, js…], tags,
//   files (lo que se copia al integrarlo), usage, preview (HTML autónomo),
//   test (comando que lo prueba), design (enlace a Figma o Penpot).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { NecoError, exists, walk } from './util.js';
import { loadManifest } from './manifest.js';
import { allMarketplaces, loadResource, localBase, marketplaceDir, resolveResources } from './resources.js';
import { track } from './tasks.js';

const META = new Set(['component.yaml', 'CHANGELOG.md']);
const asList = (x) => (Array.isArray(x) ? x : []);

/** Datos normalizados de un componente resuelto. */
export function describe(r) {
  const d = r.data || {};
  const all = r.dir ? walk(r.dir).filter((f) => !META.has(f)) : [];
  return {
    name: r.name,
    description: r.description,
    type: d.type === 'snippet' ? 'snippet' : 'component',
    version: String(d.version || '1.0.0'),
    stack: [].concat(d.stack || []),
    tags: [].concat(d.tags || []),
    files: [].concat(d.files || all.filter((f) => f !== d.preview && !/\.test\./.test(f))),
    all,
    usage: d.usage || '',
    preview: d.preview || null,
    // Variantes (como las historias de Storybook) y los atributos que se pueden probar en la vista previa.
    stories: asList(d.stories).filter((s) => s?.name && s?.html).map((s) => ({ name: String(s.name), description: String(s.description || ''), html: String(s.html) })),
    controls: asList(d.controls).filter((x) => /^[a-z][\w-]*$/i.test(x?.name || '')).map((x) => ({ name: x.name, label: String(x.label || x.name), type: ['text', 'number', 'boolean', 'select', 'color'].includes(x.type) ? x.type : 'text', options: asList(x.options).map(String), default: x.default ?? null })),
    test: d.test || null,
    design: d.design || null,
    origin: r.origin,
  };
}

export function listComponents(root, ws) {
  const { resources } = resolveResources(root, loadManifest(root, ws));
  return resources.components.filter((c) => !c.missing).map((c) => ({ ...describe(c), dir: c.dir }));
}

export function getComponent(root, ws, name) {
  const c = listComponents(root, ws).find((x) => x.name === name);
  if (!c) throw new NecoError(`No hay ningún componente "${name}" en el workspace. Añádelo con \`neco add component ${name}\`.`);
  return c;
}

/** Un componente de uno de los marketplaces del proyecto, aunque no esté añadido (para verlo antes). */
export function marketComponent(root, ws, source, name) {
  if (!allMarketplaces(loadManifest(root, ws)).includes(source) && source !== 'local') throw new NecoError('Esa colección no está en el proyecto');
  const r = /^[\w-]+$/.test(name) && loadResource(source === 'local' ? localBase(root) : marketplaceDir(root, source), 'components', name);
  if (!r) throw new NecoError(`No existe el componente ${name}`);
  return { ...describe(r), dir: r.dir };
}

/**
 * La página de una variante: su HTML con el código del componente cargado. Se ve en un iframe sin permisos y escucha
 * del dashboard los atributos que se prueban con los controles y el tema (claro u oscuro).
 */
export function storyPage(c, i) {
  const s = c.stories[i];
  if (!s) return null;
  const scripts = c.files.filter((f) => /\.m?js$/.test(f)), styles = c.files.filter((f) => /\.css$/.test(f));
  return `<!doctype html>
<html lang="es"><meta charset="utf-8"><title>${c.name}</title>
${styles.map((f) => `<link rel="stylesheet" href="./${f}">`).join('\n')}
<style>html{color-scheme:light;background:#fff;color:#1b1720}html.dark{color-scheme:dark;background:#16131c;color:#ece8f3}body{margin:0;min-height:100vh;box-sizing:border-box;padding:24px;display:grid;place-content:center;justify-items:center;font:15px/1.5 system-ui,sans-serif}@layer base{button{font:inherit;padding:7px 14px;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:8px;background:none;color:inherit;cursor:pointer}code{font-size:.92em;padding:2px 6px;border-radius:5px;background:color-mix(in srgb,currentColor 10%,transparent)}}</style>
<body>${s.html}
${scripts.map((f) => `<script type="module" src="./${f}"></script>`).join('\n')}
<script>
addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.neco === 'theme') document.documentElement.classList.toggle('dark', d.dark);
  if (d.neco !== 'attrs') return;
  const el = document.querySelector('[data-target]') || [...document.body.querySelectorAll('*')].find((x) => x.localName.includes('-')) || document.body.firstElementChild;
  for (const [k, v] of Object.entries(d.attrs)) if (v === false || v === null) el.removeAttribute(k); else el.setAttribute(k, v === true ? '' : v);
});
parent.postMessage({ neco: 'ready' }, '*');
</script></body></html>`;
}

/** Ejecuta el test declarado del componente en su carpeta. */
export function testComponent(c, { onOutput = () => {}, timeout = 120000 } = {}) {
  if (!c.test) return Promise.resolve({ ok: null, code: null, skipped: true });
  return new Promise((resolve) => {
    const child = track(spawn(c.test, { cwd: c.dir, shell: true, windowsHide: true }));
    const timer = setTimeout(() => { child.kill(); resolve({ ok: false, code: null, timedOut: true }); }, timeout);
    const pipe = (stream) => (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => onOutput(stream, l));
    child.stdout.on('data', pipe('stdout'));
    child.stderr.on('data', pipe('stderr'));
    child.on('error', (e) => onOutput('stderr', e.message));
    child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, code }); });
  });
}

/** Sección de AGENTS.md: un catálogo corto; el detalle se lee solo cuando hace falta. */
export function agentsSection(components) {
  if (!components.length) return [];
  const out = ['## Componentes y snippets probados', '',
    'Antes de escribir desde cero interfaz o utilidades comunes, busca aquí. Están probados: cópialos con',
    '`neco component use <nombre> <carpeta>` (o la herramienta `catalog_use`) e intégralos adaptando solo estilos, textos y props. No reescribas su lógica;',
    'si no encaja o falla, dilo. Lee `components/<nombre>/component.yaml` solo del que vayas a usar.', '',
    '| Nombre | Tipo | Stack | Para qué |', '|---|---|---|---|'];
  for (const c of components) out.push(`| \`${c.name}\` | ${c.type} | ${c.stack.join(', ') || '—'} | ${c.description.replace(/\|/g, '\\|')} |`);
  out.push('');
  return out;
}

/**
 * Crea un componente en `base` (por defecto, .necodemicon/resources/components) con su component.yaml, el código,
 * un test con node:test y, si es un componente visual, preview.html. No pisa uno existente.
 */
export function newComponent(root, { name, description = '', type = 'component', stack = ['web-component'], design = '', base } = {}) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name || '')) throw new NecoError('Nombre inválido: usa minúsculas, números y guiones (p. ej. date-picker)');
  const dir = path.join(base || path.join(root, '.necodemicon', 'resources', 'components'), name);
  if (exists(dir)) throw new NecoError(`Ya existe el componente ${name}`);
  const stacks = [].concat(stack).flatMap((s) => String(s).split(',')).map((s) => s.trim()).filter(Boolean);
  const snippet = type === 'snippet';
  const tagName = name.includes('-') ? name : `x-${name}`;
  const fn = name.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
  const files = {
    'component.yaml': [
      `description: ${JSON.stringify(description || `Componente ${name}`)}`,
      'version: 1.0.0',
      `type: ${snippet ? 'snippet' : 'component'}`,
      `stack: [${stacks.join(', ')}]`,
      'tags: []',
      `files: [${name}.js]`,
      ...(snippet ? [] : ['preview: preview.html', 'stories:', '  - name: Normal', `    html: <${tagName} text="Hola"></${tagName}>`, 'controls:', '  - { name: text, label: Texto, type: text, default: Hola }']),
      'test: node --test',
      ...(design ? [`design: ${JSON.stringify(design)}`] : []),
      'usage: |',
      ...(snippet ? [`  import { ${fn} } from './${name}.js'`] : [`  import './${name}.js'              // registra <${tagName}>`, `  // <${tagName}></${tagName}>`]),
      '',
    ].join('\n'),
    [`${name}.js`]: snippet
      ? `// ${description || name}\nexport function ${fn}(value) {\n  return value;\n}\n`
      : `// ${description || name}\n// Lógica pura exportada (se prueba sin DOM) y Web Component que la usa.\nexport function render(props = {}) {\n  return \`<div part="root">\${props.text ?? '${name}'}</div>\`;\n}\n\nif (typeof HTMLElement !== 'undefined' && !customElements.get('${tagName}')) {\n  customElements.define('${tagName}', class extends HTMLElement {\n    static observedAttributes = ['text'];\n    connectedCallback() { this.attachShadow({ mode: 'open' }); this.paint(); }\n    attributeChangedCallback() { if (this.shadowRoot) this.paint(); }\n    paint() { this.shadowRoot.innerHTML = render({ text: this.getAttribute('text') ?? undefined }); }\n  });\n}\n`,
    [`${name}.test.mjs`]: snippet
      ? `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { ${fn} } from './${name}.js';\n\ntest('${name}', () => {\n  assert.equal(${fn}(1), 1);\n});\n`
      : `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { render } from './${name}.js';\n\ntest('${name} pinta el texto', () => {\n  assert.match(render({ text: 'hola' }), /hola/);\n});\n`,
  };
  if (!snippet) files['preview.html'] = `<!doctype html>\n<html lang="es">\n<meta charset="utf-8">\n<title>${name}</title>\n<style>body { font-family: system-ui, sans-serif; padding: 24px; }</style>\n<script type="module" src="./${name}.js"></script>\n<${tagName} text="Vista previa de ${name}"></${tagName}>\n</html>\n`;
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), content);
  return { dir, files: Object.keys(files) };
}
