// Genera web/js/brands.js: los logos de los productos del marketplace, sacados de Simple Icons (CC0-1.0,
// https://simpleicons.org). Van dentro de Necodemicon para no pedir imágenes a internet. Las marcas son de sus dueños.
//   npm pack simple-icons && tar xzf simple-icons-*.tgz && node scripts/brands.mjs ./package
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), src = process.argv[2];
if (!src) { console.error('Uso: node scripts/brands.mjs <carpeta del paquete simple-icons>'); process.exit(1); }

// Los que en Simple Icons se llaman de otra forma.
const ALIAS = {
  argocd: 'argo', 'chrome-devtools': 'googlechrome', 'cloudflare-docs': 'cloudflare', drawio: 'diagramsdotnet', sonarqube: 'sonarqubeserver', 'grafana-lgtm': 'grafana', postgres: 'postgresql',
  'gemini-cli': 'googlegemini', oxlint: 'oxc', 'qwen-code': 'qwen', 'mcp-inspector': 'modelcontextprotocol', 'spec-kit': 'github', npkill: 'npm', 'claude-code': 'claude', filesystem: null, time: null, memory: null, fetch: null,
};
const TITLE = { 'chrome-devtools': 'Chrome DevTools', 'cloudflare-docs': 'Cloudflare Docs', 'grafana-lgtm': 'Grafana LGTM', 'mcp-inspector': 'MCP Inspector', 'spec-kit': 'Spec Kit', npkill: 'npkill', 'gemini-cli': 'Gemini CLI', 'qwen-code': 'Qwen Code', oxlint: 'Oxlint', 'claude-code': 'Claude Code', argocd: 'Argo CD', sonarqube: 'SonarQube' };

const all = await import(new URL(`file:///${path.resolve(src, 'index.mjs').replace(/\\/g, '/')}`));
const icons = new Map(Object.values(all).filter((i) => i?.slug).map((i) => [i.slug, i]));
const luminance = (hex) => { const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };

const out = {}, paths = new Map(), missing = [];
for (const kind of ['mcps', 'services', 'tools']) {
  for (const f of fs.readdirSync(path.join(repo, 'marketplace', kind))) {
    const id = f.replace(/\.ya?ml$/, ''), slug = id in ALIAS ? ALIAS[id] : id.replace(/[^a-z0-9]/g, ''), icon = slug && icons.get(slug);
    if (!icon) { missing.push(id); continue; }
    const l = luminance(icon.hex);
    if (!paths.has(icon.slug)) paths.set(icon.slug, [`#${icon.hex}`, l < 0.09 ? 'dark' : l > 0.75 ? 'light' : '', icon.path]);
    out[id] = [TITLE[id] || icon.title, icon.slug];
  }
}
const lines = [
  '// Generado por scripts/brands.mjs a partir de Simple Icons (CC0-1.0, https://simpleicons.org). No editar a mano.',
  '// Las marcas y sus logos son de sus dueños: aquí solo identifican cada producto.',
  '/** logo → [color, si es muy oscuro o muy claro, trazado de 24×24] */', 'const LOGOS = {',
  ...[...paths].sort(([a], [b]) => a.localeCompare(b)).map(([slug, v]) => `  ${JSON.stringify(slug)}: ${JSON.stringify(v)},`), '};',
  '/** nombre en el marketplace → [título, logo] */', 'const BRANDS = {', ...Object.entries(out).sort(([a], [b]) => a.localeCompare(b)).map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)},`), '};',
  "export const brandOf = (id) => { const b = BRANDS[id]; if (!b) return null; const [color, tone, path] = LOGOS[b[1]]; return { title: b[0], color, tone, path }; };", '',
];
fs.writeFileSync(path.join(repo, 'web', 'js', 'brands.js'), lines.join('\n'));
console.log(`${Object.keys(out).length} con logo, ${paths.size} logos. Sin logo: ${missing.join(' ')}`);
