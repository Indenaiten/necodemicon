// Documentación del proyecto con Docusaurus en <proyecto>/.necodemicon/docs/.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DIR } from './manifest.js';
import { NecoError, exists, writeText } from './util.js';

export const docsDir = (root) => path.join(root, DIR, 'docs');
export const hasDocs = (root) => exists(path.join(docsDir(root), 'docusaurus.config.js'));

export function initDocs(root, name) {
  const dir = docsDir(root);
  if (hasDocs(root)) throw new NecoError('La documentación ya existe en .necodemicon/docs');
  const put = (file, text) => writeText(path.join(dir, file), text);
  put('package.json', JSON.stringify({
    name: 'docs', private: true,
    scripts: { start: 'docusaurus start', build: 'docusaurus build' },
    dependencies: { '@docusaurus/core': '^3', '@docusaurus/preset-classic': '^3', react: '^19', 'react-dom': '^19' },
  }, null, 2) + '\n');
  put('docusaurus.config.js', `module.exports = {
  title: ${JSON.stringify(name)},
  url: 'http://localhost',
  baseUrl: '/',
  i18n: { defaultLocale: 'es', locales: ['es'] },
  presets: [['classic', { docs: { routeBasePath: '/' }, blog: false }]],
};
`);
  put('docs/intro.md', `---\nslug: /\n---\n\n# ${name}\n\nDocumentación del proyecto.\n`);
  put('.gitignore', 'node_modules/\nbuild/\n.docusaurus/\n');
  return dir;
}

/** `start` o `build`; instala las dependencias la primera vez. */
export function runDocs(root, script) {
  const dir = docsDir(root);
  if (!hasDocs(root)) throw new NecoError('No hay documentación. Créala con `neco docs init`.');
  const npm = (args) => spawnSync('npm', args, { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1;
  if (!exists(path.join(dir, 'node_modules')) && npm(['install']) !== 0) throw new NecoError('npm install ha fallado.');
  return npm(['run', script]);
}
