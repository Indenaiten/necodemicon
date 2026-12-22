// `neco summon <qué> [nombre] [carpeta]`: invocar cualquier cosa de Necodemicon con un solo verbo.
//   neco summon .                    recrea el proyecto desde el manifiesto que se ha clonado en la carpeta
//   neco summon org/manifiesto demo  lo mismo, clonándolo antes
//   neco summon planner .            proyecto Necodemicon con planner en la carpeta
//   neco summon app --web-viaje .    app nueva desde una plantilla (también: summon app web-viaje .)
//   neco summon service postgres     servicio de desarrollo con Docker
//   neco summon component boton src  componente o snippet del catálogo
//   neco summon doc rfc "Pagos"      documento desde una plantilla
// Traduce a los comandos de siempre, así que todo lo que hace summon también se puede hacer a mano.
import fs from 'node:fs';
import path from 'node:path';
import { configDir, findProjectRoot, isProject } from './manifest.js';

// Opciones reales de los comandos de destino: cualquier otra --x se toma como el nombre (--journey).
const OPTIONS = new Set(['from', 'force', 'yes', 'dry-run', 'git', 'neco', 'install', 'json', 'var', 'workspace', 'name', 'assistants',
  'planner', 'no-planner', 'title', 'notes', 'in', 'type', 'kind', 'dest', 'parent', 'tags', 'folder', 'db', 'own', 'dockerfile', 'snippet', 'secrets', 'app', 'port', 'open', 'no-open', 'assistant', 'agent', 'issue', 'global', 'here', 'path', 'description', 'help']);

const WITH_VALUE = new Set(['from', 'var', 'title', 'notes', 'in', 'type', 'kind', 'dest', 'parent', 'tags', 'folder', 'app', 'workspace', 'name', 'assistants', 'port', 'assistant', 'agent', 'issue', 'path', 'description']);

export const SUMMONABLE = [
  ['.', '', 'Recrea el proyecto entero desde el manifiesto clonado en esta carpeta (o completa lo que le falte)'],
  ['<repositorio>', '[carpeta]', 'Lo mismo, clonando antes el manifiesto: una dirección de git u org/repo de GitHub'],
  ['planner', '[carpeta]', 'Proyecto Necodemicon con planner (crea la carpeta si no existe)'],
  ['app', '<plantilla> [carpeta]', 'App nueva desde una plantilla (también --<plantilla>)'],
  ['service', '<servicio…>', 'Servicio de desarrollo con Docker (postgres, redis, mailpit…); con --own, uno propio en service/'],
  ['component', '<nombre> [carpeta]', 'Copia un componente o snippet del catálogo'],
  ['doc', '[plantilla] "Título"', 'Página de documentación, en blanco o desde una plantilla (rfc, reunion, incidente…)'],
  ['note', '"Título"', 'Página del notebook'],
  ['ticket', '"Título" [--type bug]', 'Ticket en el planner'],
  ['api', '<fichero> "Título"', 'Especificación OpenAPI de partida'],
  ['site', '<url>', 'Guarda un sitio en Pocket'],
  ['script', '<nombre>', 'Lanza un script del proyecto (dev, test, build…)'],
  ['template', '<nombre>', 'Añade una plantilla de recursos: agentes, reglas y herramientas de golpe'],
  ['agent', '<nombre> [tarea]', 'Invoca un agente en el asistente'],
  ['prompt', '<nombre> [argumentos]', 'Lanza un prompt'],
  ['skill | mcp | rule | hook | tool', '<nombre>', 'Añade el recurso al workspace'],
  ['memory', '<sistema>', 'Inicia una memoria para la IA (facts, karpathy, notes, journal, lessons, graph, decisions)'],
  ['assistant', '<id>', 'Abre un harness: opencode, claude, codex, gemini, qwen, copilot, grok, kilo, kiro, kimi, vibe, muse, openharness'],
  ['docs', '', 'Abre la web de la documentación del proyecto (Docusaurus)'],
  ['code', '', 'VS Code en el navegador para el proyecto'],
  ['dashboard', '', 'La aplicación web de Necodemicon'],
  ['secret', '<NOMBRE> [valor]', 'Guarda un secreto fuera del repo'],
];

/** Separa --nombre (desconocido) de las opciones reales y devuelve [qué, nombre, resto]. */
export function parseSummon(argv) {
  const [what, ...rest] = argv;
  let name;
  const positional = [], flags = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    const m = /^--([^=]+)$/.exec(a);
    if (m && !OPTIONS.has(m[1]) && !m[1].startsWith('no-') && name === undefined) { name = m[1]; continue; }
    if (!a.startsWith('-')) { positional.push(a); continue; }
    flags.push(a);
    // Las opciones con valor arrastran su valor.
    if (m && WITH_VALUE.has(m[1]) && rest[i + 1] !== undefined) flags.push(rest[++i]);
    else if (/^-[a-z]$/.test(a) && rest[i + 1] !== undefined) flags.push(rest[++i]);
  }
  return { what, name, positional, flags };
}

const isFolder = (s) => /^(\.{1,2}([\\/].*)?|[a-z]:[\\/].*|\/.*|~[\\/].*)$/i.test(s || '') && !/\.git[\\/]?$/.test(s);
const isRepo = (s) => /^(https?|ssh|git|file):\/\/|^git@[\w.-]+:|^github:|\.git[\\/]?$|^[\w.-]+\/[\w.-]+$/i.test(s || '');

/** Comandos equivalentes. `run(args)` es el main del CLI. */
export async function summon(argv, { run, log = console.log, help, fallback, recreate }) {
  const { what, name, positional, flags } = parseSummon(argv);
  if (recreate && isFolder(what)) return recreate({ dir: what, flags });
  if (recreate && isRepo(what)) return recreate({ source: what, dir: positional[0], flags });
  const take = () => (name !== undefined ? name : positional.shift());
  switch (what) {
    case undefined: case 'list': case 'help': return help();
    case 'planner': case 'project': {
      const dir = path.resolve(positional[0] || '.');
      fs.mkdirSync(dir, { recursive: true });
      const prev = process.cwd();
      process.chdir(dir);
      try {
        if (!isProject(dir)) await run(['init', ...flags]);
        else await run(['planner', 'status']);
      } finally { process.chdir(prev); }
      log(`  Abre el planner con: cd ${path.relative(prev, dir) || '.'} && neco planner`);
      return;
    }
    case 'app': {
      const tpl = take();
      if (!tpl) return run(['create']);
      // Dentro de un proyecto es una app suya, con su git; fuera, una carpeta suelta.
      const root = findProjectRoot(process.cwd());
      if (!root) return run(['create', tpl, positional[0] || '.', ...positional.slice(1), ...flags]);
      const [dir, vars] = [positional.find((x) => !x.includes('=')), positional.filter((x) => x.includes('='))];
      const folder = dir ? path.relative(root, path.resolve(dir)).split(path.sep).join('/') : undefined;
      return run(['repo', 'new', path.basename(folder || tpl), '--template', tpl, ...(folder ? ['--folder', folder] : []), ...vars.flatMap((v) => ['--var', v]), ...flags]);
    }
    case 'service': case 'services': {
      const names = [...(name ? [name] : []), ...positional];
      if (!names.length) return run(['service', 'catalog']);
      if (flags.includes('--own')) return run(['service', 'new', names[0], ...flags.filter((f) => f !== '--own')]);
      return run(['service', 'up', ...names, ...flags]);
    }
    case 'component': case 'snippet': { const n = take(); return run(n ? ['catalog', 'use', n, ...positional, ...flags] : ['catalog', 'list', '--kind', what]); }
    case 'doc': case 'document': { const n = take(); return run(!n ? ['catalog', 'doc'] : positional.length ? ['catalog', 'doc', n, ...positional, ...flags] : ['doc', 'new', n, ...flags]); }
    case 'note': case 'page': case 'notebook': { const n = take(); return run(n ? ['notebook', 'new', n, ...flags] : ['notebook', 'list']); }
    case 'ticket': case 'issue': { const n = take(); return run(n ? ['planner', 'new', n, ...flags] : ['planner', 'ls']); }
    case 'api': case 'openapi': { const n = take(); return run(n ? ['api', 'new', n, ...positional, ...flags] : ['api', 'list']); }
    case 'site': case 'pocket': { const n = take(); return run(n ? ['pocket', 'add', n, ...flags] : ['pocket', 'list']); }
    case 'script': { const n = take(); return run(n ? ['scripts', 'run', n, ...flags] : ['scripts']); }
    case 'template': { const n = take(); if (!n) return run(['marketplace', '--kind', 'templates']); await run(['template', 'add', n.includes('#') ? n : `builtin#templates/${n}`, ...flags]); log('  Aplica los cambios con: neco install'); return; }
    case 'agent': { const n = take(); return run(n ? ['agent', 'run', n, ...positional, ...flags] : ['agent', 'list']); }
    case 'prompt': { const n = take(); return run(n ? ['prompt', 'run', n, ...positional, ...flags] : ['prompt', 'list']); }
    case 'skill': case 'mcp': case 'rule': case 'hook': case 'tool': {
      const n = take();
      if (!n) return run(['marketplace', '--kind', `${what}s`]);
      await run(['add', `${what}s`, n, ...flags]);
      log('  Aplica los cambios con: neco install');
      return;
    }
    case 'memory': { const n = take(); return run(n ? ['memory', 'add', n, ...positional, ...flags] : ['memory', 'systems']); }
    case 'assistant': case 'harness': case 'ai': { const n = take(); return run(n ? ['run', n, ...flags] : ['assistants']); }
    case 'docs': return run(['docs', fs.existsSync(configDir(process.cwd(), 'docs')) ? 'start' : 'init']);
    case 'code': case 'vscode': return run(['code', ...positional, ...flags]);
    case 'dashboard': case 'web': return run(['dashboard', ...flags]);
    case 'secret': { const n = take(); return run(['secrets', 'set', n, ...positional, ...flags]); }
    default:
      // neco summon claude → el harness; neco summon postgres → el servicio
      return fallback(what, argv.slice(1));
  }
}
