import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { count, KINDS, KIND_SINGULAR, NecoError, listDir, readText, exists } from './util.js';
import { layoutInfo, migrateLayout } from './layout.js';
import { findProjectRoot, requireProjectRoot, initProject, loadManifest, runtimeDir, ASSISTANT_IDS, ROOT_WS, defaultAssistant } from './manifest.js';
import { resolveResources, catalog, previewItem, addGlobalMarketplace, removeGlobalMarketplace, globalMarketplaces } from './resources.js';
import { install } from './install.js';
import { ASSISTANTS } from './assistants.js';
import * as ops from './ops.js';
import { addRepo, removeRepo, repoFolder, reposState, repoChanges } from './repos.js';
import { verifyMcp } from './mcp.js';
import { listSystems, addMemory, convertMemory, removeMemory, findStore, getSystem, pickSystem, memoryInfo, resolvedMemory, commitMemory, addDecision, listDecisions } from './memory/index.js';
import { NOW, readNow } from './memory/now.js';
import * as memGit from './memory/git.js';
import { DEFAULT_PORT, START_PORT, ping, projectPath, startServer } from './server.js';
import { recordFailure } from './health.js';
import * as projects from './projects.js';
import { locations } from './locations.js';
import { necoHome } from './home.js';
import { VERSION } from './version.js';
import * as sync from './sync.js';
import * as tools from './tools.js';
import * as planner from './planner.js';
import * as docs from './docs.js';
import { agentInvocation, promptInvocation, listPrompts, runInvocation, shellLine } from './launch.js';
import { listComponents, getComponent, testComponent } from './components.js';
import * as catalogo from './catalog.js';
import { doctor } from './doctor.js';
import { startSession, endSession, listSessions, openTicketPr, syncTicketPrs } from './sessions.js';
import { summarize, usageLine, fmtTokens, fmtCost } from './usage.js';
import { review } from './review.js';
import * as evals from './evals.js';
import { planner as plannerProject } from './sessions.js';
import { repoName, syncRepos, allRepoDirs } from './repos.js';
import { updateRaw, toList, entry } from './manifest.js';
import { listApps, getApp, createApp, newApp, resolveVars } from './apps.js';
import { spawnSync } from 'node:child_process';
import readline from 'node:readline/promises';
import { summon, SUMMONABLE } from './summon.js';
import { initWizard } from './init-wizard.js';
import { assistantPath } from './harness.js';
import { CodeServer } from './vscode.js';
import * as secrets from './secrets.js';
import * as services from './services.js';
import { phrase } from './i18n.js';
import * as scripts from './scripts.js';

const c = process.stdout.isTTY && !process.env.NO_COLOR
  ? { b: (s) => `\x1b[1m${s}\x1b[0m`, d: (s) => `\x1b[2m${s}\x1b[0m`, g: (s) => `\x1b[32m${s}\x1b[0m`, y: (s) => `\x1b[33m${s}\x1b[0m`, r: (s) => `\x1b[31m${s}\x1b[0m`, c: (s) => `\x1b[36m${s}\x1b[0m` }
  : { b: (s) => s, d: (s) => s, g: (s) => s, y: (s) => s, r: (s) => s, c: (s) => s };

const HELP = `${c.b('Necodemicon')} ${VERSION} — framework de desarrollo con IA (Claude Code, OpenCode, Codex, Gemini CLI y GitHub Copilot)

${c.b('Uso')}: neco <comando> [opciones]   (con --json, la salida para programas)

${c.b('Necodemicon')}
  (sin comando)                Dentro de un proyecto, \`neco start\`; fuera, \`neco dashboard\`
  start [carpeta] [--port P] [--no-open]
                               Dashboard solo de un proyecto: el de la carpeta en la que estás o el que indiques
                               (en el puerto 4667 o el siguiente libre; los demás proyectos no se ven)
  dashboard [--port P] [--no-open]   Dashboard de todos los proyectos de este ordenador (por defecto, en el puerto 4666)
  projects [list | clean | forget <carpeta>]   Proyectos de este ordenador
  me [show] | set <campo> "texto" | remember "frase" [--kind k] | forget <id> | share|learn on|off
                               Tu perfil y tu memoria personal: la IA los lee en todos tus proyectos y no se comparten
  paths                        Dónde guarda Necodemicon cada cosa y qué se versiona
  health                       En qué estado está Necodemicon en este ordenador: versión, programas, asistentes, datos y proyectos
  doctor [--deep]              Comprueba el proyecto (--deep: conecta con los MCP y prueba los componentes)
  profile [show] | set <campo> "texto"   El perfil del proyecto: nombre, descripción, lema, web, repositorio, licencia y tecnologías
  planner [comando]            Tablero, sprints y tickets (\`neco planner help\`)
  planner import <carpeta>     Importa un tablero de Necodemicon 1.x
  work <TICKET> [indicación] [--assistant id] [--agent n] [--worktree] [--pr] [--no-branch]
                               Trabaja en un ticket con IA en su branch (queda registrado en él; --pr abre el PR al salir)
  pr <TICKET> [--draft]        Push de la branch del ticket, abre el PR y pasa el ticket a «En revisión»
  pr status [TICKET]           Estado de los PRs; con el merge hecho, el ticket pasa a «Hecho» y se quitan su worktree
  session list [--issue ID] | end <id>   Sesiones de IA y su ticket
  usage [--issue ID] [--since 7d]       Tokens y coste de las sesiones de IA
  eval list | new <n> --target agent:<a>|prompt:<p> [--example code-reviewer|architect] | run <n> [--case c] [--assistant id] | compare <n>
                               Evalúa agentes y prompts con casos y comprobaciones (manifest/evals/)
  review [TICKET] [--staged] [--base branch] [--assistant id] [--comment-pr]
                               Revisión con IA (code-reviewer) de la branch del ticket, del stage o del último commit
  agent list | run <nombre> [tarea] [--assistant id] [--issue ID] [--dry-run]
  prompt list | run <nombre> [argumentos] [--assistant id] [--dry-run]
  component list | show <n> | new <n> [--snippet] [--stack a,b] [--design URL] | use <n> [carpeta] [--force] | test [n] [--verbose]
  decide "título" ["decisión"] [--why contexto] [--repos a,b] [--supersedes id]
  clone <origen> [--name N] [--ref R]   Clona un repositorio dentro del proyecto
  decide list                  Decisiones del proyecto (docs/decisions o la memoria de decisiones)
  doc [list] | search <texto> | show <página>   Las páginas de la documentación (docs/)
  doc new "Título" [--in carpeta] [--template rfc|reunion|incidente…]
  docs list                    Todas las documentaciones: la del proyecto y las de sus repositorios y apps
  docs init | move             La web del proyecto, con Docusaurus
  docs start | build [carpeta] [--port 3000]   Arranca o genera una (Docusaurus, VitePress, Starlight, MkDocs, Storybook…)
  code [--no-open]             VS Code en el navegador para el proyecto (lo descarga si no está)

${c.b('Invocar')}  (lo que ya existe, listo para usar)
  summon                       Todo lo que se puede invocar: app, service, component, doc, note, ticket, agent…
  summon <qué> [nombre] [dir]  Invoca una pieza
  summon <repositorio> [carpeta] [--yes] [--no-install]   Monta un proyecto entero desde el repositorio de su manifiesto
  summon .                     Lo mismo en un clon del manifiesto; en un proyecto, completa lo que le falte
  blueprint                    De qué repositorio sale cada parte del proyecto y qué se perdería al recrearlo

${c.b('Apps nuevas')}  (plantillas de app de los marketplaces; funciona fuera de un proyecto)
  create                       Lista las plantillas de app
  create show <plantilla>      Variables, stack y pasos de una plantilla
  create <plantilla> <carpeta> [var=valor…] [--from marketplace] [--git] [--neco] [--install] [--force] [--dry-run] [--yes]

${c.b('Proyecto')}
  init [nombre] [--folder carpeta] [--assistants opencode,claude,…] [--template basic,fullstack…]   (neco assistants list: todos)
       [--memory facts|karpathy|graph | --no-memory] [--docs] [--no-planner] [--no-git]
                               Crea el proyecto en su carpeta (o en la actual, sin nombre) y lo deja listo
  adopt [carpeta] [--only a,b] [--keep] [--name N] [--assistants a,b] [--yes] [--dry-run]
                               Con el código que ya tienes: cada proyecto de la carpeta pasa a ser una app del workspace, con su git.
                               En la carpeta de un proyecto, ese es la app. Enseña lo que va a hacer y pregunta (--keep: no mueve nada)
  update [--check] [--yes]     Comprueba si hay una versión nueva (branch release) y la instala; --check solo consulta
  status                       Resumen del proyecto
  config                       Muestra el manifiesto resuelto (YAML)
  install [--dry-run] [--skip-repos] [--keep-edited]   Genera la configuración de los asistentes (solo escribe lo que cambia)

${c.b('Asistentes')}
  assistants [list | set a,b | add <a> | remove <a> | default <a>]
  run <asistente> [--here]     Lanza el asistente en el workspace (terminal nueva; --here en esta)

${c.b('Recursos')}  (tipos: ${KINDS.join(', ')})
  list [tipo]                  Recursos resueltos (plantillas incluidas)
  add <tipo> <nombre> [--from origen]
  remove <tipo> <nombre>
  new <tipo> <nombre> [--description D]   Crea un recurso propio en manifest/resources
  marketplace [búsqueda] [--kind tipo] [--refresh]
  marketplace show <tipo> <nombre> [--from origen]
  marketplace add|remove <ref> [--global]  (builtin | ruta | github:org/repo | URL git; --global: para todos los proyectos y neco create)
  collection [list] | new "Nombre" [--description D] | add <colección> <tipo> <nombre>   Colecciones propias, para compartir
  template list | add <ref> | remove <ref>

${c.b('Repositorios')}
  repo list | add <origen> [--name N] [--ref R] [--mode clone|worktree] [--depth D] | remove <n> | changes <n>
       new <nombre> [--folder ruta] [--template plantilla] [--var k=v]   App nueva en el proyecto, con su git

${c.b('Git')}  (la raíz, el manifiesto, cada app, el planner, el notebook, Pocket, el catálogo y la memoria)
  git [status]                 Todos los repositorios del proyecto: branch, cambios y si están al día
  git fetch|pull|push [repositorio…]   En todos los que tienen remoto, o solo en esos

${c.b('Manifiesto')}  (la configuración del proyecto, con su propio repositorio)
  sync [status] [--no-fetch]   Estado: ahead/behind, cambios, branches guardadas de los repos
  sync setup <remoto> [--branch necodemicon] [--mode push|pull-request]   Primera vez: PUBLISH o PULL
  sync pull                    Fetch y fast-forward
  sync publish [-m mensaje]    Commit + push (o branch + PR en modo pull-request)
  sync resolve [--strategy merge|ours|theirs] [--continue | --abort]
  sync save-branches           Guarda la branch actual de cada app en el manifiesto
  sync diff                    Cambios locales sin publicar

${c.b('Repositorios del planner, notebook, pocket, catálogo y memoria')}  (cada uno con su git)
  remote [list]                A cuál está conectado cada uno y si está al día
  remote connect <carpeta> <repositorio>   Lo conecta (o lo descarga, en el segundo ordenador); --create nombre: uno nuevo en GitHub
  remote sync [carpeta]        Commit, pull y push; si hay conflictos, se quedan las dos versiones
  remote disconnect <carpeta>

${c.b('Herramientas (scripts)')}  (añádelas con \`neco add tool <nombre>\`)
  tools [list]                 Estado, health y alcance de cada herramienta
  tools info <n>               Descriptor, comandos y goals
  tools install|update|uninstall <n>
  tools health <n>
  tools goals <n>
  tools run <n> <goal> [input=valor ...]
  tools config <n> [clave=valor ...]

${c.b('Servicios')}  (Docker; catálogo en marketplace/services)
  service catalog | list | up|add|down|remove <servicio…> | logs [servicio]   (--global: para todos tus proyectos)
  service up|add <servicio…> --private    Solo en este ordenador: no va al manifiesto y el equipo no lo ve
  service install                         Instala los comunes del proyecto que te faltan
  service share|unshare <servicio…>       De privado a común, o al revés (sin tocar sus datos)
  service new <nombre> [--from servicio] [--dockerfile]   Uno propio, en service/<nombre>/

${c.b('Catálogo')}  (piezas probadas para reutilizar, en catalog/ con su git)
  catalog [list] [texto] [--kind component|snippet|app|document]
  catalog show <pieza> | use <pieza> [carpeta] [--force] | new <nombre> [--kind K] [--description D]
  catalog save <nombre> --files a.js,b.css [--snippet] [--description D] [--stack a,b]   Guarda código tuyo como pieza
  catalog release <pieza> --notes "qué cambia" [--minor | --major]   Publica una versión
  catalog uses                 Dónde se usa cada pieza, y si hay versión nueva o la has cambiado
  catalog update [pieza] [--replace] [--conflicts]   Actualiza las copias, con merge de tus cambios
  catalog doc <plantilla> "Título" [--dest fichero.md] [--var k=v]   Documento desde una plantilla

${c.b('Scripts')}  (los comandos que ya tiene el proyecto)
  scripts [list]               Los comandos de cada app (package.json, Makefile, justfile…) y los del proyecto
  scripts run <nombre> [--app A] [--secrets]   Lanza uno aquí (--secrets: con los secretos del proyecto)

${c.b('Secretos')}  (por defecto cifrados en ~/.necodemicon/secrets, fuera del repo; --global: para todos tus proyectos)
  secrets list | set NOMBRE [valor] [--description D] | rm NOMBRE
  secrets exec [--only A,B] -- <comando>   Ejecuta con los secretos en el entorno ({{secret:X}} en los argumentos)
  secrets where                Dónde se guardan los del proyecto y si está listo
  secrets use <almacén> [--migrate]   necodemicon | sops | pass | infisical | openbao (--migrate se lleva los que hay)
  secrets scan [--staged] [ficheros]       Busca secretos antes de versionar
  secrets protect              Instala el pre-commit en el proyecto y en los repos

${c.b('MCP de Necodemicon')}  (el proyecto para cualquier IA; cada llamada queda registrada)
  mcp serve [--read-only] [--no-planner] [--dir RUTA]
                               Servidor MCP por stdio (los asistentes del proyecto lo traen configurado)
  mcp log [texto] [--tool T] [--client C] [--errors] [--limit N]
  mcp log --clear [--before AAAA-MM-DD]    Borra el registro (todo o lo anterior a esa fecha)
  mcp remote [status]          Acceso remoto (ChatGPT, Claude, Gemini): estado y solicitudes pendientes
  mcp remote on [--write] [--port N] [--url https://…] | off
  mcp remote serve             Mantiene abierta la puerta del MCP sin el dashboard
  mcp remote approve|reject <CÓDIGO> [--write]
  mcp remote token "nombre" [--write]      Token personal (se enseña una sola vez)

Actividad de la IA
  activity [--days N] [--assistant id]     Lo que han hecho los asistentes (lo apuntan sus hooks)
  activity live                Quién trabaja ahora y en qué (lo mismo que la Oficina del dashboard)
  activity code [--days N]     Líneas escritas por la IA y por personas (Git AI si está, si no, estimado)
  activity on | off            Pone o quita los hooks de actividad de los asistentes
  mcp verify [nombre]          Comprueba que los MCP del proyecto conectan

${c.b('API')} ${c.d('(especificaciones OpenAPI y Swagger)')}
  api [list]                   Las especificaciones del proyecto y de sus apps
  api check [fichero]          Las valida (sale con error si hay errores: sirve en CI)
  api rename <fichero> "Título" [--to otro.yaml] | copy <fichero> <copia.yaml|json> ["Título"] | remove <fichero> --yes
  api new [fichero.yaml] "Título"   Una de partida

${c.b('Tecnologías')} ${c.d('(Node, Java, Python, Go… con varias versiones a la vez; las instala mise)')}
  runtimes [list]              Lo instalado aquí y lo que pide el proyecto y cada app
  runtimes versions <tec>      Qué versiones hay (Java: además la distribución, p. ej. corretto)
  runtimes install node@22 | uninstall node@22.21.1
  runtimes use java@temurin-21 [--app carpeta | --global]   Fija la del proyecto, la de una app o la de este ordenador
  runtimes unuse java [--app carpeta | --global] | setup    Deja de fijarla | instala mise

${c.b('Medios')} ${c.d('(imágenes, vídeos, diagramas y documentos de todo el proyecto)')}
  media [list] [texto] [--kind image|video|audio|diagram|doc]
  diagram new "Nombre" [--in carpeta]   Un diagrama de draw.io en blanco

${c.b('Notebook')} ${c.d('(notas del proyecto, en notebook/ con su git)')}
  notebook [list]              Las páginas, anidadas
  notebook search <texto>      Busca en títulos y contenido
  notebook new "Título" [--parent P] [--db]   Página nueva (o base de datos)

${c.b('Pocket')} ${c.d('(sitios web guardados, en pocket/ con su git)')}
  pocket [list] [texto] [--tag T] [--folder F]   Lista o busca
  pocket add <url> [--title T] [--folder F] [--tags a,b] [--notes N]
  pocket import <marcadores.html|json> [--folder F]
  pocket export [--json]       Marcadores (HTML) para cualquier navegador

${c.b('Memoria')}
  memory list                  La memoria del proyecto
  memory systems               Los tipos que hay: facts (Memoria), karpathy (Wiki) y graph (Grafo)
  memory add <tipo>            Una sola memoria por proyecto, en .necodemicon/memory/
  memory remove                (conserva los ficheros)
  memory convert               Pasa a la Memoria una de un tipo que ya no se usa
  memory now                   Dónde lo dejamos
  memory commit ["mensaje"]    Guarda los cambios en el git propio de la memoria
  memory log                   Historial de la memoria
  memory status
  memory ingest <fichero>      Copia una fuente a raw/ (pendiente de ingest por el LLM)
  memory note "texto" [--title T] [--type usuario|feedback|proyecto|referencia] [--why P]
  memory lint
  memory search <texto>
`;
/** La ayuda de un comando («neco help memory», «neco memory --help»): sus líneas, con el apartado en el que están. */
function helpOf(name) {
  const out = []; let title = '', put = '', on = false;
  for (const l of HELP.split('\n')) {
    if (/^ {2}\S/.test(l)) on = l.trim().split(/ {2,}/)[0].split(/[\s|]+/)[0] === name || l.trim().split(' ')[0].split('|').includes(name);
    else if (!l.startsWith(' ')) { on = false; if (l) title = l; }
    if (on && name) { if (put !== title) out.push(...(put ? [''] : []), title); put = title; out.push(l); }
  }
  return out.length ? out.join('\n') : HELP;
}


// opciones booleanas que nunca consumen el siguiente argumento
const FLAGS = new Set(['private', 'interactive', 'read-only', 'errors', 'clear', 'write', 'staged', 'all', 'no-planner', 'no-memory', 'verbose', 'json', 'dry-run', 'skip-repos', 'refresh', 'here', 'force', 'help', 'open', 'version', 'continue', 'abort', 'fetch', 'global', 'git', 'neco', 'install', 'yes', 'local', 'worktree', 'pr', 'draft', 'keep-edited', 'deep', 'comment-pr', 'all-cases', 'snippet', 'changelog', 'check', 'docs', 'reopen']);

function parseArgs(argv) {
  const args = [], opts = {};
  const short = { w: 'workspace', p: 'port', m: 'message' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (k === 'var') { (opts.var ||= []).push(v ?? argv[++i]); continue; }
      if (v !== undefined) opts[k] = v;
      else if (k.startsWith('no-')) opts[k.slice(3)] = false;
      else if (!FLAGS.has(k) && argv[i + 1] !== undefined && !argv[i + 1].startsWith('-')) opts[k] = argv[++i];
      else opts[k] = true;
    } else if (a === '-h') opts.help = true;
    else if (a === '-i') opts.interactive = true;
    else if (/^-[a-z]$/.test(a) && short[a[1]]) opts[short[a[1]]] = argv[++i];
    else args.push(a);
  }
  return { args, opts };
}

export async function main(argv) {
  if (argv[0] === 'summon') return summon(argv.slice(1), { run: main, help: summonHelp, fallback: summonFallback, recreate: summonProject });
  // secrets exec: todo lo que va tras «--» es el comando, sin interpretar sus opciones.
  if (argv[0] === 'secrets' && argv[1] === 'exec') {
    const sep = argv.indexOf('--');
    const head = sep < 0 ? argv.slice(2) : argv.slice(2, sep);
    const cmd = sep < 0 ? [] : argv.slice(sep + 1);
    const oi = head.indexOf('--only');
    const only = oi >= 0 ? String(head[oi + 1] || '').split(',').map((x) => x.trim()).filter(Boolean) : undefined;
    process.exitCode = await secrets.execWithSecrets(findProjectRoot(), cmd, { only });
    return;
  }
  // El planner tiene sus propias opciones: se le pasan sin interpretar.
  if (argv[0] === 'planner' && argv[1] !== 'import') {
    const root = requireProjectRoot();
    const code = await planner.runPlanner(root, argv.slice(1).filter((a) => !/^--(port|no-open)/.test(a)), loadManifest(root, ROOT_WS).name);
    if (code !== null) { process.exitCode = code; return; }
    const { url } = await planner.servePlanner(root, { port: 4647 });
    console.log(`Planner → \x1b[36m${url}\x1b[0m  (Ctrl+C para salir)`);
    if (!argv.includes('--no-open')) ops.openUrl(url);
    return new Promise(() => {});
  }
  const { args, opts } = parseArgs(argv);
  const [cmd, ...rest] = args;
  if (!cmd && !opts.help && !opts.version && (findProjectRoot() || process.stdout.isTTY)) return main([findProjectRoot() ? 'start' : 'dashboard', ...argv]);
  if ((!cmd && !opts.version) || opts.help || cmd === 'help') { console.log(helpOf(cmd === 'help' ? rest[0] : cmd)); return; }
  if (cmd === '--version' || cmd === 'version' || opts.version) {
    if (!opts.changelog) { console.log(VERSION); return; }
    const { getChangelog } = await import('./changelog.js');
    const ch = getChangelog();
    const ICON = { feat: '✨', fix: '🐛', docs: '📝', perf: '⚡', refactor: '♻️' };
    if (opts.json) { console.log(JSON.stringify(ch, null, 2)); return; }
    ((x) => {
      console.log(`${c.b('Necodemicon')} ${x.version}`);
      for (const r of x.releases.slice(0, Number(opts.limit) || 5)) {
        console.log(`\n${c.c(`v${r.version}`)} ${c.d(r.unreleased ? 'sin publicar' : String(r.date || '').slice(0, 10))}`);
        for (const cm of r.commits) console.log(`  ${ICON[cm.type] || '·'} ${cm.scope ? c.d(`${cm.scope}: `) : ''}${cm.subject}${cm.breaking ? c.r(' (rompe compatibilidad)') : ''}`);
      }
      if (!x.releases.length) console.log(c.d('Sin historial de cambios.'));
    })(ch);
    return;
  }

  if (cmd === 'update') {
    const u = await import('./update.js');
    // --pid: lo pasa el dashboard al actualizarse; hay que esperar a que suelte sus ficheros.
    if (opts.pid) await waitExit(Number(opts.pid));
    const r = await u.checkUpdate().catch((e) => { throw new NecoError(`${e.message}. Si aún no se ha publicado la primera release con \`neco update\`, reinstala a mano (pnpm/npm add -g github:Indenaiten/necodemicon#release).`); });
    const short = (b) => (b?.sha || '').slice(0, 7);
    const name = (b, v) => `${b?.version || v || ''} (${short(b)})`.trim();
    if (opts.json) { console.log(JSON.stringify(r, null, 2)); return; }
    if (r.state === 'source') { console.log(c.d(`Instalación desde el código fuente (${r.version}): actualiza con git pull y \`npm run setup\`.`)); return; }
    if (r.state === 'current') { console.log(`${c.g('✔')} Necodemicon ${name(r.installed, r.version)} está al día`); return; }
    console.log(r.state === 'unknown'
      ? `${c.y('!')} No consta qué compilación tienes instalada; la última es ${c.b(name(r.latest))} (${String(r.latest.date || '').slice(0, 10)})`
      : `${c.y('↑')} Hay una versión nueva: ${name(r.installed, r.version)} → ${c.b(name(r.latest))} (${String(r.latest.date || '').slice(0, 10)})`);
    if (opts.check) { process.exitCode = 1; return; }
    const [bin, args] = u.installCommand();
    console.log(c.d(`  ${bin} ${args.join(' ')}`));
    if (!opts.yes) {
      if (!process.stdin.isTTY) { console.log('Ejecuta con --yes para instalar sin preguntar.'); return; }
      const rl = (await import('node:readline/promises')).createInterface({ input: process.stdin, output: process.stdout });
      const a = (await rl.question('¿Actualizar ahora? [s/N] ')).trim().toLowerCase();
      rl.close();
      if (!['s', 'si', 'sí', 'y', 'yes'].includes(a)) return;
    }
    if (!u.runInstall()) throw new NecoError('La instalación ha fallado');
    console.log(`${c.g('✔')} Actualizado. Ejecuta \`neco version\` para comprobarlo.`);
    // --reopen=<carpeta>: venía del dashboard de un solo proyecto (neco start).
    const win = process.platform === 'win32';
    if (opts.reopen) spawnSync('neco', typeof opts.reopen === 'string' ? ['start', win ? `"${opts.reopen}"` : opts.reopen] : ['dashboard'], { stdio: 'inherit', shell: win });
    return;
  }

  const json = !!opts.json;
  const out = (data, human) => { if (json) console.log(JSON.stringify(data, null, 2)); else human(data); };
  const ws = ROOT_WS;
  if (opts.workspace && !['main', 'root'].includes(opts.workspace)) throw new NecoError(`Cada proyecto tiene un solo workspace: quita -w ${opts.workspace}. Si el proyecto tenía varios, júntalos con \`neco migrate\``);

  if (cmd === 'init' && opts.interactive) return initInteractive(rest, opts);
  if (cmd === 'init') {
    // neco init <nombre> [--folder carpeta]: crea la carpeta (por defecto con el nombre del proyecto) e inicia dentro.
    const folder = typeof opts.folder === 'string' ? opts.folder : rest[0];
    const root = folder ? path.resolve(folder) : process.cwd();
    const list = (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
    const name = rest[0] || (typeof opts.name === 'string' ? opts.name : undefined);
    if (projects.kindOf(root) === 'project') {
      if (!opts.force) throw new NecoError(`${root} ya es un proyecto de Necodemicon. Ábrelo con \`neco\`; con --force se vuelve a escribir su manifiesto.`);
      initProject(root, { name, assistants: list(opts.assistants), force: true });
      console.log(`${c.g('✔')} Manifiesto de ${c.b(loadManifest(root).name)} escrito de nuevo. Genera la configuración con ${c.c('neco install')}`);
      return;
    }
    // En una carpeta que ya tiene código, crear el repositorio git es cosa de su dueño (--git lo pide).
    const empty = !listDir(root).length;
    const r = await projects.createProject({
      dir: root, name, assistants: list(opts.assistants), templates: list(opts.template), planner: opts.planner !== false,
      memory: opts.memory === false ? undefined : typeof opts.memory === 'string' ? opts.memory : 'facts', docs: !!opts.docs, git: opts.git ?? empty,
    }, { onLog: (level, msg) => console.log(`${{ warn: c.y('!'), error: c.r('✖'), success: c.g('✔') }[level] || c.d('·')} ${msg}`) });
    const rel = path.relative(process.cwd(), r.root);
    console.log(`  ${rel ? `${c.c(`cd ${/\s/.test(rel) ? `"${rel}"` : rel}`)} y ` : ''}${c.c('neco')} para abrir el dashboard`);
    return;
  }

  if (cmd === 'adopt') return adoptCmd(rest, opts, out);
  if (cmd === 'create' || cmd === 'new-app') return createCommand(rest, opts, out);
  if ((cmd === 'secrets' || cmd === 'secret') && (opts.global || !findProjectRoot())) return secretsCmd(null, rest, { ...opts, global: true }, out);
  if ((cmd === 'marketplace' || cmd === 'market') && opts.global) {
    const [sub, ref] = rest;
    if (sub === 'add') { console.log(`${c.g('✔')} Marketplace global ${addGlobalMarketplace(ref)} añadido`); return; }
    if (sub === 'remove') { removeGlobalMarketplace(ref); console.log(`${c.g('✔')} Marketplace global ${ref} eliminado`); return; }
    out(globalMarketplaces(), (l) => (l.length ? l.forEach((x) => console.log('  ' + x)) : console.log(c.d('Sin marketplaces globales'))));
    return;
  }

  if (cmd === 'dashboard' || cmd === 'console' || cmd === 'web' || cmd === 'ui') {
    // El proyecto en el que estás aparece en la lista, aunque el dashboard se abra en la pantalla de todos.
    const here = findProjectRoot();
    if (here) projects.register(here, { opened: true, name: projects.projectName(here) });
    return openDashboard(null, opts);
  }
  if (cmd === 'start') return startProject(rest[0], opts);
  if (cmd === 'me') return meCmd(rest, opts, out);
  if (cmd === 'projects') {
    const [sub = 'list', dir] = rest;
    if (sub === 'clean') { const n = projects.forgetMissing(); console.log(`${c.g('✔')} ${n} proyectos quitados de la lista (su carpeta ya no existe)`); return; }
    if (sub === 'forget') {
      if (!dir) throw new NecoError('Uso: neco projects forget <carpeta>');
      projects.forget(path.resolve(dir)); console.log(`${c.g('✔')} ${path.resolve(dir)} fuera de la lista (la carpeta no se toca)`); return;
    }
    if (sub !== 'list') throw new NecoError('Uso: neco projects [list | clean | forget <carpeta>]');
    out(projects.listProjects(), (l) => {
      if (!l.length) console.log(c.d('Ningún proyecto todavía. Crea uno con `neco init <nombre>` o desde el dashboard.'));
      for (const p of l) console.log(`  ${p.missing ? c.r('✖') : p.pinned ? c.y('★') : c.g('●')} ${c.b(p.name.padEnd(24))} ${p.missing ? c.d('(ya no existe) ') : ''}${c.d(p.path)}`);
    });
    return;
  }
  if (cmd === 'paths') {
    const l = locations(findProjectRoot());
    out(l, () => {
      const git = { true: c.g('se versiona'), false: c.d('no se versiona'), own: c.c('git propio') };
      for (const [id, title] of Object.entries(l.scopes)) {
        const items = l.items.filter((x) => x.scope === id);
        if (!items.length) continue;
        console.log(c.b(title));
        for (const x of items) console.log(`  ${x.exists ? c.g('●') : c.d('○')} ${x.name.padEnd(36)} ${x.path}  ${id === 'pc' ? '' : git[x.git]}\n    ${c.d(x.why)}`);
      }
    });
    return;
  }

  if (cmd === 'health' || cmd === 'salud' || (cmd === 'doctor' && !findProjectRoot())) {
    const { health, AREAS } = await import('./health.js'), h = await health();
    out(h, () => printChecks(h.checks, (a) => AREAS[a]));
    if (h.checks.some((x) => x.level === 'error')) process.exitCode = 1;
    return;
  }
  if (['runtimes', 'runtime', 'tech'].includes(cmd)) return runtimesCmd(findProjectRoot(opts.dir || process.env.NECO_PROJECT || undefined), rest, opts, out);
  // --dir (o NECO_PROJECT): el proyecto, cuando el comando se lanza desde otra carpeta (una app de escritorio que
  // arranca `neco mcp serve`, por ejemplo).
  const at = opts.dir || process.env.NECO_PROJECT;
  if (['service', 'services'].includes(cmd) && opts.global) return serviceCmd(null, rest, opts, out);
  const root = requireProjectRoot(at ? path.resolve(String(at)) : undefined);

  switch (cmd) {
    case 'status': {
      const m = loadManifest(root, ws);
      const { resources, templates, memory } = resolveResources(root, m);
      const data = {
        project: m.name, root, runtime: runtimeDir(root, m), installed: exists(path.join(runtimeDir(root, m), 'AGENTS.md')),
        assistants: m.assistants, templates: templates.map((t) => t.name), repos: (m.repos || []).map((r) => r.name),
        resources: Object.fromEntries(KINDS.map((k) => [k, resources[k].length])), memory: memory.map((x) => `${x.name} (${x.system})`),
      };
      out(data, (d) => {
        console.log(`${c.b(d.project)} · ${d.installed ? c.g('instalado') : c.y('sin instalar')}`);
        console.log(`  workspace   ${d.runtime}`);
        console.log(`  asistentes  ${d.assistants.join(', ') || '—'}`);
        console.log(`  plantillas  ${d.templates.join(', ') || '—'}`);
        console.log(`  apps        ${d.repos.join(', ') || '—'}`);
        console.log(`  recursos    ${KINDS.map((k) => `${k}:${d.resources[k]}`).join('  ')}`);
        console.log(`  memoria     ${d.memory.join(', ') || '—'}`);
      });
      return;
    }
    case 'config': {
      const m = loadManifest(root, ws);
      console.log(json ? JSON.stringify(m, null, 2) : YAML.stringify(m));
      return;
    }
    case 'install': {
      const res = install(root, ws, {
        dryRun: !!opts['dry-run'], skipRepos: !!opts['skip-repos'], keepEdited: !!opts['keep-edited'],
        onLog: json ? () => {} : (lvl, msg) => console.log(`${{ warn: c.y('!'), error: c.r('✖'), success: c.g('✔') }[lvl] || c.d('·')} ${msg}`),
      });
      if (json) console.log(JSON.stringify(res, null, 2));
      else if (opts['dry-run']) {
        for (const [k, label, col] of [['added', '+', c.g], ['updated', '~', c.y], ['removed', '-', c.r]]) res.changes[k].forEach((f) => console.log(`  ${col(label)} ${f}`));
      }
      return;
    }
    case 'planner': {
      const items = planner.importPlanner(root, rest[1]);
      console.log(`${c.g('✔')} Tablero importado: ${items.join(', ')}`);
      return;
    }
    case 'doc': {
      const [sub = 'list', name] = rest;
      if (sub === 'new') {
        if (!name) throw new NecoError('Uso: neco doc new "Título" [--template plantilla] [--in carpeta]');
        const tpl = typeof opts.template === 'string' && opts.template;
        if (tpl) return catalogCmd(root, ws, ['doc', tpl, name], opts, out);
        console.log(`${c.g('✔')} ${docs.newPage(root, name, { folder: typeof opts.in === 'string' ? opts.in : '' })}`);
        return;
      }
      const pages = docs.listPages(root);
      if (sub === 'show') {
        const p = pages.find((x) => x.path === name || x.path === `docs/${name}` || x.path.replace(/\.mdx?$/, '') === `docs/${name}`);
        if (!p) throw new NecoError(`No hay ninguna página ${name || ''}. Míralas con: neco doc`);
        out(p, () => console.log(p.text));
        return;
      }
      // list, search <texto>, o directamente el texto.
      const words = (sub === 'list' ? '' : sub === 'search' ? rest.slice(1).join(' ') : rest.join(' ')).toLowerCase().split(/\s+/).filter(Boolean);
      const l = pages.filter((p) => words.every((w) => `${p.title} ${p.text}`.toLowerCase().includes(w))).map(({ text, ...p }) => p);
      out(l, () => { if (!l.length) console.log(c.d(words.length ? 'Ninguna página coincide' : 'Sin documentación. Empieza con: neco doc new "Título"')); for (const p of l) console.log(`  ${p.title.padEnd(38)} ${c.d(p.path)}`); });
      return;
    }
    case 'docs': {
      const [sub = 'start', id = ''] = rest;
      if (sub === 'list') {
        const l = docs.docSets(root).map((s) => ({ id: s.id, name: s.name, folder: s.dir, pages: s.pages.length, tool: s.site?.toolName || null, installed: s.site?.installed, built: s.site?.built }));
        out(l, () => { for (const s of l) console.log(`  ${s.name.padEnd(26)} ${count(s.pages, 'página').padEnd(13)} ${(s.tool || 'sin web').padEnd(12)} ${c.d(s.id && s.id !== s.folder ? s.id : s.folder)}`); });
      } else if (sub === 'init') console.log(`${c.g('✔')} Documentación creada en ${docs.initDocs(root, loadManifest(root, ws).name)}`);
      else if (sub === 'start' || sub === 'build') process.exitCode = docs.runDocs(root, sub, id, { port: Number(opts.port) || undefined });
      else if (sub === 'move') console.log(`${c.g('✔')} Documentación movida a ${docs.moveDocs(root, loadManifest(root, ws).name)}`);
      else throw new NecoError('Uso: neco docs list | init | start [carpeta] | build [carpeta] | move');
      return;
    }
    case 'agent': case 'agents': case 'prompt': case 'prompts': {
      const isAgent = cmd.startsWith('agent');
      const [sub, name, ...words] = rest;
      if (sub === 'list' || !sub) {
        const list = isAgent
          ? resolveResources(root, loadManifest(root, ws)).resources.agents.filter((a) => !a.missing).map((a) => ({ name: a.name, description: a.description }))
          : listPrompts(root, ws);
        out(list, (l) => {
          if (!l.length) console.log(c.d(isAgent ? 'Sin agentes. Añade uno con `neco add agent architect`.' : 'Sin prompts. Añade uno con `neco add prompt review-pr`.'));
          l.forEach((a) => console.log(`  ${c.b(a.name.padEnd(22))} ${c.d(phrase(a.description))}${a.hint ? c.c(` ${a.hint}`) : ''}`));
        });
        return;
      }
      const usage = isAgent ? 'neco agent run <nombre> [tarea] [--assistant id] [--dry-run]' : 'neco prompt run <nombre> [argumentos] [--assistant id] [--dry-run]';
      if (sub !== 'run' || !name) throw new NecoError(`Uso: ${usage}`);
      if (isAgent && opts.issue) return workOn(root, ws, { issue: opts.issue, task: words.join(' '), assistant: opts.assistant, agent: name }, opts, out);
      const inv = (isAgent ? agentInvocation : promptInvocation)(root, ws, name, words.join(' '), { assistant: opts.assistant });
      if (opts['dry-run']) { out(inv, () => console.log(`${shellLine(inv)}   ${c.d(`(en ${inv.cwd})`)}`)); return; }
      process.exitCode = runInvocation(inv);
      return;
    }
    case 'component': case 'components': {
      const [sub = 'list', name, dest] = rest;
      if (sub === 'list') {
        out(listComponents(root, ws).map(({ dir, all, ...x }) => x), (l) => {
          if (!l.length) console.log(c.d('Sin componentes. Mira el catálogo con `neco marketplace --kind components`.'));
          for (const x of l) console.log(`  ${c.b(x.name.padEnd(18))} ${x.type.padEnd(9)} ${c.c(x.stack.join(',').slice(0, 22).padEnd(22))} ${x.test ? c.g('test') : c.y('sin test')}  ${c.d(phrase(x.description).slice(0, 70))}`);
        });
        return;
      }
      if (sub === 'test') {
        const list = name ? [getComponent(root, ws, name)] : listComponents(root, ws);
        let failed = 0;
        for (const x of list) {
          const r = await testComponent(x, { onOutput: (st, l) => !json && opts.verbose && console.log(c.d(`    ${l}`)) });
          if (r.skipped) console.log(`${c.y('–')} ${x.name}: sin test`);
          else { console.log(`${r.ok ? c.g('✔') : c.r('✖')} ${x.name}${r.ok ? '' : ` (exit ${r.code}${r.timedOut ? ', timeout' : ''}; --verbose para ver la salida)`}`); if (!r.ok) failed++; }
        }
        if (failed) process.exitCode = 1;
        return;
      }
      if (sub === 'new') {
        if (!name) throw new NecoError('Uso: neco component new <nombre> [--description D] [--snippet] [--stack a,b] [--design URL]');
        catalogo.create(root, { kind: opts.snippet ? 'snippet' : 'component', name, description: typeof opts.description === 'string' ? opts.description : '', stack: typeof opts.stack === 'string' ? opts.stack.split(',') : undefined, design: typeof opts.design === 'string' ? opts.design : '' });
        console.log(`${c.g('✔')} ${name} en catalog/components/${name}. Pruébalo con neco component test ${name}; ejecuta neco install para que lo vean los asistentes.`);
        return;
      }
      if (!name) throw new NecoError('Uso: neco component list | show <n> | new <n> | use <n> [carpeta] [--force] | test [n]');
      if (sub === 'show') {
        const x = getComponent(root, ws, name);
        console.log(`${c.b(x.name)} · ${x.type} · ${x.stack.join(', ')}\n${phrase(x.description)}\n`);
        if (x.usage) console.log(`${c.b('Uso')}\n${x.usage}`);
        console.log(`${c.b('Ficheros')} ${x.files.join(', ')}${x.preview ? `   ${c.b('Vista previa')} ${x.preview}` : ''}${x.design ? `   ${c.b('Diseño')} ${x.design}` : ''}`);
        return;
      }
      if (sub === 'use') {
        const r = catalogo.use(root, ws, name, dest, { force: !!opts.force, cwd: process.cwd() });
        console.log(`${c.g('✔')} ${name} ${r.version}: ${r.files.join(', ')} → ${r.target}`);
        return;
      }
      throw new NecoError(`Subcomando desconocido: ${sub}`);
    }
    case 'decide': {
      const [title, ...words] = rest;
      if (!title) throw new NecoError('Uso: neco decide "título" ["decisión"] [--why contexto] [--repos a,b] [--supersedes 0003]');
      if (title === 'list' && !words.length) {
        const l = listDecisions(root, ws);
        out(l, () => {
          if (!l.items.length) console.log(c.d('Ninguna decisión todavía. Registra una con `neco decide "título" "decisión" --why "por qué"`.'));
          for (const d of l.items) console.log(`  ${c.b(d.id)} ${d.status === 'vigente' ? c.g(d.status.padEnd(11)) : c.d(d.status.padEnd(11))} ${c.d(d.date)} ${d.title}  ${c.d(path.posix.join(l.path, d.file))}`);
        });
        return;
      }
      // Con la memoria «Decisiones (ADR)» se guarda en ella; con otra (o ninguna), en docs/decisions/, versionada con el proyecto.
      const r = addDecision(root, ws, { title, text: words.join(' ') || undefined, context: opts.why, repos: opts.repos ? String(opts.repos).split(',') : undefined, supersedes: opts.supersedes });
      console.log(`${c.g('✔')} Decisión guardada en ${r.file}${r.own ? c.d(' (versionada con el proyecto)') : ''}`);
      return;
    }
    case 'work': {
      const [issue, ...words] = rest;
      if (!issue) throw new NecoError('Uso: neco work <TICKET> [indicación] [--assistant id] [--agent nombre] [--dry-run]');
      return workOn(root, ws, { issue, task: words.join(' '), assistant: opts.assistant, agent: opts.agent, branch: opts.branch !== false, worktree: !!opts.worktree, pr: !!opts.pr }, opts, out);
    }
    case 'pr': {
      const [a, b] = rest;
      if (!a) throw new NecoError('Uso: neco pr <TICKET> [--draft] | neco pr status [TICKET]');
      if (a === 'status') {
        const l = await syncTicketPrs(root, ws, { key: b });
        out(l, (x) => {
          if (!x.length) console.log(c.d('Ningún ticket tiene branch todavía. Empieza con `neco work <TICKET>`.'));
          for (const r of x) {
            console.log(`${c.b(r.issue.padEnd(10))} ${c.c(r.branch)}${r.done ? c.g('  merge → Hecho') : ''}`);
            for (const p of r.prs) console.log(`  ${p.repo.padEnd(14)} ${(p.state || '').padEnd(8)} ${p.url || p.note || ''}`);
            if (!r.prs.length) console.log(c.d('  sin PR: ábrelo con neco pr ' + r.issue));
            if (r.keptWorktrees?.length) console.log(c.y(`  worktrees con cambios sin guardar, no se han quitado: ${r.keptWorktrees.join(', ')}`));
          }
        });
        return;
      }
      const prs = await openTicketPr(root, ws, a, { draft: !!opts.draft });
      out(prs, (x) => {
        for (const p of x) console.log(`${p.url ? c.g('✔') : c.y('!')} ${p.repo}: ${p.url || ''}${p.note ? c.d(`  ${p.note}`) : ''}`);
        if (x.some((p) => p.url)) console.log(c.d(`${a.toUpperCase()} pasa a «En revisión». Cuando se fusione: neco pr status`));
      });
      return;
    }
    case 'eval': case 'evals': {
      const [sub = 'list', name] = rest;
      if (sub === 'list') {
        out(evals.listEvals(root), (l) => {
          if (!l.length) console.log(c.d('Sin evals. Crea uno con neco eval new <nombre> --target agent:code-reviewer'));
          for (const e of l) console.log(`  ${c.b(e.name.padEnd(20))} ${c.c(String(e.target).padEnd(26))} ${String(e.cases).padStart(2)} casos  ${e.last ? `${e.last.passed === e.last.total ? c.g(`${e.last.passed}/${e.last.total}`) : c.y(`${e.last.passed}/${e.last.total}`)} ${c.d(`${e.last.date.slice(0, 16).replace('T', ' ')} · ${e.last.assistant}`)}` : c.d('sin ejecutar')}`);
        });
        return;
      }
      if (!name) throw new NecoError('Uso: neco eval list | new <n> --target agent:<a> | run <n> | compare <n>');
      if (sub === 'new') { const f = evals.newEval(root, name, { target: opts.target, example: typeof opts.example === 'string' ? opts.example : undefined }); console.log(`${c.g('✔')} ${path.relative(root, f)} creado; pon los ficheros de prueba en .necodemicon/evals/fixtures/${name}/`); return; }
      if (sub === 'run') {
        const r = await evals.runEval(root, ws, name, { assistant: opts.assistant, caseName: typeof opts.case === 'string' ? opts.case : undefined, onOutput: json ? () => {} : (s, l) => console.log(s === 'stderr' ? c.r(l) : s === 'info' ? l : c.d(l)) });
        if (json) console.log(JSON.stringify(r, null, 2));
        if (!r.ok) process.exitCode = 1;
        return;
      }
      if (sub === 'compare') {
        out(evals.compareEval(root, name), (x) => {
          if (!x.runs.length) { console.log(c.d('Sin ejecuciones. Lanza neco eval run ' + name)); return; }
          console.log(`  ${'caso'.padEnd(24)} ${x.runs.map((r) => `${r.started.slice(5, 16).replace('T', ' ')}`.padEnd(12)).join(' ')}`);
          console.log(`  ${''.padEnd(24)} ${x.runs.map((r) => `${r.hash.slice(0, 7)}·${r.assistant.slice(0, 4)}`.padEnd(12)).join(' ')}`);
          for (const cs of x.cases) console.log(`  ${cs.padEnd(24)} ${x.runs.map((r) => (r.results[cs] === undefined ? c.d('—') : r.results[cs] ? c.g('✔') : c.r('✖')) + ''.padEnd(11)).join(' ')}`);
          for (const ch of x.changes) console.log(`  ${ch.to ? c.g('mejora') : c.r('empeora')} ${ch.case} (${ch.run.slice(0, 16).replace('T', ' ')})${ch.hashChanged ? ' · cambió el recurso' : ''}${ch.assistantChanged ? ' · cambió el asistente' : ''}`);
        });
        return;
      }
      throw new NecoError(`Subcomando de eval desconocido: ${sub}`);
    }
    case 'review': {
      const r = await review(root, ws, {
        key: rest[0], base: typeof opts.base === 'string' ? opts.base : undefined, staged: !!opts.staged, assistant: opts.assistant,
        commentPr: !!opts['comment-pr'], plannerFn: (r0) => plannerProject(r0, 'Revisión IA'),
        onOutput: json ? () => {} : (s, l) => console.log(s === 'stderr' ? c.d(l) : l),
      });
      out(r, (x) => {
        console.log(`\n${c.g('✔')} Informe en ${path.relative(root, x.file)}${rest[0] ? ` y comentado en ${rest[0].toUpperCase()}` : ''}${x.usage ? c.d(` · ${usageLine({ ...x.usage, cacheRead: 0, models: [], estimated: false })}`) : ''}`);
        for (const p of x.prComments) console.log(`  ${p.ok ? c.g('✔') : c.y('!')} PR ${p.url}`);
      });
      return;
    }
    case 'usage': {
      const days = /^(\d+)d$/.exec(String(opts.since || ''))?.[1];
      const since = days ? new Date(Date.now() - Number(days) * 864e5).toISOString() : '';
      const list = listSessions(root, { issue: opts.issue?.toUpperCase(), limit: 100000 }).filter((x) => !since || x.started >= since);
      const sum = summarize(list);
      out(sum, (u) => {
        const row = (label, t) => console.log(`  ${label.padEnd(16)} ${String(t.sessions).padStart(4)} ses · ${String(t.minutes).padStart(5)} min · ${fmtTokens(t.input).padStart(7)} entrada · ${fmtTokens(t.output).padStart(7)} salida · ${fmtCost(t.cost)}${t.costKnown ? '' : c.d(' (parcial)')}`);
        console.log(c.b('Total')); row('', u.total);
        console.log(c.b('Por asistente')); for (const [k, t] of Object.entries(u.byAssistant)) row(ASSISTANTS[k]?.name || k, t);
        console.log(c.b('Por ticket')); for (const [k, t] of Object.entries(u.byIssue).sort((x, y) => y[1].cost - x[1].cost).slice(0, 20)) row(k, t);
        if (!u.total.sessions) console.log(c.d('  Sin sesiones cerradas todavía.'));
      });
      return;
    }
    case 'session': case 'sessions': {
      const [sub = 'list', id] = rest;
      if (sub === 'end') {
        const s = await endSession(root, id, { code: opts.code });
        console.log(`${c.g('✔')} Sesión ${s.id} cerrada: ${s.minutes} min y ${s.commits.length} commits registrados en ${s.issue}${s.usage ? c.d(` · ${usageLine(s.usage)}`) : ''}`);
        for (const p of s.prs || []) console.log(`  PR ${p.repo}: ${p.url || p.note}`);
        return;
      }
      if (sub !== 'list') throw new NecoError('Uso: neco session list [--issue ID] | end <id> [--code N]');
      out(listSessions(root, { issue: opts.issue?.toUpperCase() }), (l) => {
        if (!l.length) console.log(c.d('Sin sesiones. Empieza una con `neco work <TICKET>`.'));
        for (const s of l) console.log(`  ${c.d(new Date(s.started).toLocaleString('sv').slice(0, 16))} ${c.b(s.issue.padEnd(10))} ${(ASSISTANTS[s.assistant]?.name || s.assistant).padEnd(14)} ${s.ended ? `${s.minutes} min · ${s.commits.length} commits` : c.y('abierta')}  ${c.d(s.title)}${s.resume ? c.c(`  ${s.resume}`) : ''}`);
      });
      return;
    }
    case 'migrate': {
      const info = layoutInfo(root);
      if (!info.needed) { console.log(`${c.g('✔')} La estructura del proyecto ya está al día`); info.blocked.forEach((b) => console.log(`  ${c.y('!')} ${b}`)); return; }
      for (const [from, to] of info.moves) console.log(`  ${from} ${c.d('→')} ${c.b(to)}`);
      info.blocked.forEach((b) => console.log(`  ${c.y('!')} ${b}`));
      if (opts['dry-run']) return;
      migrateLayout(root, { onLog: (level, msg) => console.log(`${{ warn: c.y('!'), success: c.g('✔') }[level] || c.d('·')} ${msg}`) });
      return;
    }
    case 'doctor': {
      const checks = await doctor(root, ws, { deep: !!opts.deep }), { AREAS } = await import('./health.js');
      out(checks, (l) => printChecks(l, (a) => AREAS[a] || a));
      if (checks.some((x) => x.level === 'error')) process.exitCode = 1;
      return;
    }
    case 'clone': {
      const [source] = rest;
      const name = addRepo(root, ws, { source, name: opts.name, ref: opts.ref, mode: opts.mode, depth: opts.depth });
      const m = loadManifest(root, ws);
      let failed = false;
      syncRepos(root, { ...m, repos: m.repos.filter((r) => r.name === name) }, runtimeDir(root, m), { log: (msg, level) => { failed ||= level === 'error'; console.log(msg); } });
      if (failed) { removeRepo(root, ws, name); process.exitCode = 1; }
      else console.log(`${c.g('✔')} Proyecto ${name} en ${repoFolder(root, runtimeDir(root, m), m.repos.find((r) => r.name === name))}`);
      return;
    }
    case 'workspace': case 'workspaces': {
      if (rest[0] === 'create') throw new NecoError('Cada proyecto tiene un solo workspace, con todas sus apps. Para añadir una: neco repo new <nombre>, neco repo add <origen> o, si ya la tienes en el disco, neco adopt');
      const { appList } = await import('./workspace.js'), list = appList(root, ws).filter((a) => !a.project).map((a) => ({ id: a.id, name: a.name, path: path.relative(root, a.dir).split(path.sep).join('/'), downloaded: exists(a.dir) }));
      out(list, (l) => (l.length ? l.forEach((a) => console.log(`  ${c.b(a.id.padEnd(24))} ${a.path}${a.downloaded ? '' : c.y('  sin descargar')}`)) : console.log(c.d('El workspace no tiene apps todavía: neco repo new <nombre>, neco repo add <origen> o neco adopt'))));
      return;
    }
    case 'assistants': case 'assistant': {
      const [sub, val] = rest;
      const m = loadManifest(root, ws);
      if (sub === 'set') ops.setAssistants(root, ws, (val || '').split(',').map((s) => s.trim()).filter(Boolean));
      else if (sub === 'add') ops.setAssistants(root, ws, [...m.assistants, val]);
      else if (sub === 'remove') ops.setAssistants(root, ws, m.assistants.filter((a) => a !== val));
      else if (sub === 'default') ops.setDefaultAssistant(root, ws, val);
      const curM = loadManifest(root, ws), cur = curM.assistants, def = defaultAssistant(curM);
      out(ASSISTANT_IDS.map((id) => ({ id, name: ASSISTANTS[id].name, active: cur.includes(id), default: id === def, available: ops.assistantAvailable(id) })), (l) => {
        for (const a of l) console.log(`${a.active ? c.g('●') : c.d('○')} ${a.id.padEnd(9)} ${a.name.padEnd(15)} ${a.available ? c.d('instalado') : c.y('no encontrado en PATH')}${a.default ? c.c(' [POR DEFECTO]') : ''}`);
        if (sub) console.log(c.d('Ejecuta `neco install` para regenerar la configuración de los asistentes.'));
      });
      return;
    }
    case 'run': {
      const id = rest[0];
      if (!id) throw new NecoError(`Indica el asistente: ${ASSISTANT_IDS.join(', ')}`);
      const r = ops.launchAssistant(root, ws, id, { inline: !!opts.here });
      if (!opts.here) console.log(`${c.g('✔')} ${ASSISTANTS[id].name} lanzado en ${r.cwd}`);
      return;
    }
    case 'list': case 'ls': {
      const m = loadManifest(root, ws);
      const kinds = rest[0] ? [ops.normKind(rest[0])] : KINDS;
      const { resources, templates } = resolveResources(root, m, { onWarn: (w) => !json && console.error(c.y(`! ${w}`)) });
      const data = Object.fromEntries(kinds.map((k) => [k, resources[k].map((r) => ({ name: r.name, description: r.description, origin: r.origin, fromTemplate: !!r.fromTemplate, missing: !!r.missing }))]));
      out({ templates, ...data }, () => {
        if (!rest[0]) console.log(`${c.b('TEMPLATES')}  ${templates.map((t) => `${t.name} (${t.resources})`).join(', ') || c.d('—')}`);
        for (const k of kinds) {
          console.log(`${c.b(k.toUpperCase())}`);
          if (!data[k].length) console.log(c.d('  —'));
          for (const r of data[k]) console.log(`  ${r.missing ? c.r(r.name) : r.name}${r.fromTemplate ? c.c(' [TEMPLATE]') : ''} ${c.d(`· ${r.origin}`)}  ${c.d(phrase(r.description).slice(0, 80))}`);
        }
      });
      return;
    }
    case 'add': {
      const [kind, name] = rest;
      if (!name) throw new NecoError('Uso: neco add <tipo> <nombre> [--from origen]');
      if (/^templ/.test(kind)) { const r = ops.addTemplate(root, ws, name); console.log(`${c.g('✔')} Plantilla ${r} activada`); return; }
      const f = ops.addResource(root, ws, kind, name, opts.from);
      console.log(`${c.g('✔')} ${KIND_SINGULAR[ops.normKind(kind)]} ${c.b(name)} añadido (${f.source}). Ejecuta \`neco install\`.`);
      return;
    }
    case 'remove': case 'rm': {
      const [kind, name] = rest;
      if (/^templ/.test(kind || '')) { ops.removeTemplate(root, ws, name); console.log(`${c.g('✔')} Plantilla ${name} eliminada`); return; }
      if (kind === 'memory') { removeMemory(root, ws, name); console.log(`${c.g('✔')} Memoria ${name} desactivada`); return; }
      ops.removeResource(root, ws, kind, name);
      console.log(`${c.g('✔')} ${name} eliminado del proyecto`);
      return;
    }
    case 'new': {
      const [kind, name] = rest;
      const r = ops.newResource(root, ws, kind, name, { description: opts.description });
      console.log(`${c.g('✔')} Creado ${path.relative(root, r.file)} y activado. Edítalo y ejecuta \`neco install\`.`);
      return;
    }
    case 'marketplace': case 'market': {
      const [sub, a1, a2] = rest;
      if (sub === 'add') { ops.addMarketplace(root, ws, a1); catalog(root, loadManifest(root, ws), { refresh: true }); console.log(`${c.g('✔')} Marketplace ${a1} añadido`); return; }
      if (sub === 'remove') { ops.removeMarketplace(root, ws, a1); console.log(`${c.g('✔')} Marketplace ${a1} eliminado`); return; }
      const m = loadManifest(root, ws);
      if (sub === 'show') {
        const p = previewItem(root, m, { kind: a1 === 'templates' || a1 === 'template' ? 'templates' : ops.normKind(a1), name: a2, source: opts.from || 'builtin' });
        if (!p) throw new NecoError('No encontrado');
        console.log(p.text); return;
      }
      const items = catalog(root, m, { q: sub || '', kind: opts.kind ? (opts.kind.startsWith('templ') ? 'templates' : ops.normKind(opts.kind)) : '', refresh: !!opts.refresh });
      out(items, (l) => {
        let last = '';
        for (const i of l) {
          if (i.kind !== last) { console.log(c.b(i.kind.toUpperCase())); last = i.kind; }
          console.log(`  ${i.name.padEnd(24)} ${c.d(i.source.padEnd(10))} ${phrase(i.description).slice(0, 80)}`);
        }
        if (!l.length) console.log(c.d('Sin resultados'));
      });
      return;
    }
    case 'collection': case 'collections': return collectionCmd(root, ws, rest, opts, out);
    case 'git': return gitCmd(root, ws, rest, out);
    case 'blueprint': return blueprintCmd(root, out);
    case 'profile': return profileCmd(root, rest, out);
    case 'media': case 'diagram': case 'diagrams': return mediaCmd(root, cmd, rest, opts, out);
    case 'template': case 'templates': {
      const [sub, ref] = rest;
      if (sub === 'add') { const r = ops.addTemplate(root, ws, ref); console.log(`${c.g('✔')} Plantilla ${r} activada`); return; }
      if (sub === 'remove') { ops.removeTemplate(root, ws, ref); console.log(`${c.g('✔')} Plantilla ${ref} eliminada`); return; }
      const { templates } = resolveResources(root, loadManifest(root, ws));
      out(templates, (l) => { if (!l.length) console.log(c.d('Sin plantillas activas')); l.forEach((t) => console.log(`  ${c.b(t.name)} ${c.d(t.ref)} · ${t.resources} recursos · ${phrase(t.description)}`)); });
      return;
    }
    case 'repo': case 'repos': {
      const [sub, a1] = rest;
      if (sub === 'add') { const n = addRepo(root, ws, { source: a1, name: opts.name, ref: opts.ref, mode: opts.mode, depth: opts.depth }); console.log(`${c.g('✔')} Repo ${n} añadido. \`neco install\` lo descargará.`); return; }
      if (sub === 'remove') { removeRepo(root, ws, a1); console.log(`${c.g('✔')} Repo ${a1} quitado del manifiesto (no se borra del disco)`); return; }
      if (sub === 'new') {
        const vars = {};
        for (const p of [].concat(opts.var || [])) { const m = /^([a-zA-Z_]\w*)=(.*)$/s.exec(p); if (!m) throw new NecoError(`«${p}» no es variable=valor`); vars[m[1]] = m[2]; }
        const r = newApp(root, ws, { name: a1, folder: opts.folder, template: opts.template, vars, from: opts.from });
        out(r, () => {
          console.log(`${c.g('✔')} App ${c.b(r.name)} creada en ${r.path}, con su propio git${opts.template ? ` (${r.files} archivos de ${opts.template})` : ''}`);
          if (r.after.length) console.log(`  Siguiente: ${c.c(['cd ' + r.path, ...r.after].join(' && '))}`);
          console.log(c.d('  `neco install` actualiza lo que saben los asistentes.'));
        });
        return;
      }
      if (sub === 'changes') { const ch = repoChanges(root, ws, a1); out(ch, (d) => { d.files.forEach((f) => console.log(`${c.y(f.status.padEnd(2))} ${f.file}`)); if (d.diff) console.log('\n' + d.diff); }); return; }
      out(reposState(root, ws), (l) => {
        if (!l.length) console.log(c.d('Sin repositorios'));
        for (const r of l) {
          if (!r.downloaded) { console.log(`  ${c.b(r.name.padEnd(20))} ${c.y('no descargado')}  ${c.d(r.source)}`); continue; }
          const sync = r.ahead == null ? '—' : `↑${r.ahead} ↓${r.behind}`;
          console.log(`  ${c.b(r.name.padEnd(20))} ${r.tags.join(',').padEnd(16)} ${String(r.branch).padEnd(18)} ${r.commit}  ${r.status === 'clean' ? c.g('clean') : c.y(`${r.changes} cambios`)}  ${sync}`);
        }
      });
      return;
    }
    case 'activity': return activityCmd(root, rest, opts, out);
    case 'mcp': case 'mcps': {
      const [sub, name] = rest;
      if (sub === 'serve') {
        // stdout es el canal JSON-RPC: aquí no se imprime nada más.
        const { serveStdio } = await import('./neco-mcp.js');
        return serveStdio({ root, mode: opts['read-only'] ? 'read' : 'write', planner: opts.planner !== false });
      }
      if (sub === 'log') return mcpLogCmd(root, rest.slice(1), opts, out);
      if (sub === 'remote') return mcpRemoteCmd(root, rest.slice(1), opts, out);
      if (sub !== 'verify') throw new NecoError('Uso: neco mcp serve | log | verify (neco help para ver las opciones)');
      const { resources } = resolveResources(root, loadManifest(root, ws));
      const list = resources.mcps.filter((r) => !r.missing && (!name || r.name === name));
      const results = await Promise.all(list.map(async (r) => ({ name: r.name, ...(await verifyMcp(r.data, { root })) })));
      out(results, (l) => { if (!l.length) console.log(c.d('Sin MCPs')); l.forEach((r) => console.log(`  ${r.status === 'connected' ? c.g('CONNECTED') : c.r(r.status.toUpperCase())}  ${c.b(r.name)}  ${c.d(r.detail || '')}`)); });
      return;
    }
    case 'memory': case 'mem': return memoryCmd(root, ws, rest, opts, out);
    case 'pocket': return pocketCmd(root, rest, opts, out);
    case 'notebook': case 'nb': return notebookCmd(root, rest, opts, out);
    case 'api': case 'openapi': return apiCmd(root, rest, opts, out);
    case 'remote': case 'remotes': return remoteCmd(root, rest, opts, out);
    case 'catalog': case 'catalogo': return catalogCmd(root, ws, rest, opts, out);
    case 'scripts': case 'script': return scriptsCmd(root, ws, rest, opts, out);
    case 'sync': return syncCmd(root, rest, opts, out);
    case 'tools': case 'tool': return toolsCmd(root, ws, rest, opts, out);
    case 'secrets': case 'secret': return secretsCmd(root, rest, opts, out);
    case 'code': case 'vscode': {
      const srv = new CodeServer(root);
      const t = setInterval(() => { while (srv.log.length > shown) console.log(c.d('  ' + srv.log[shown++])); }, 500);
      let shown = 0;
      const info = await srv.start();
      clearInterval(t);
      console.log(`VS Code → ${c.c(info.url)}  (Ctrl+C para salir)`);
      if (opts.open !== false) ops.openUrl(info.url);
      for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { srv.stop(); process.exit(0); });
      return new Promise(() => {});
    }
    case 'service': case 'services': return serviceCmd(root, rest, opts, out);
    default:
      throw new NecoError(`Comando desconocido: ${cmd}. Usa \`neco help\`.`);
  }
}

/** Comprobaciones de salud por apartados, con cómo arreglar cada una. */
function printChecks(list, name) {
  let area = '';
  for (const x of list) {
    if (x.area !== area) { console.log(c.b(name(x.area))); area = x.area; }
    console.log(`  ${{ ok: c.g('✔'), warn: c.y('!'), error: c.r('✖'), info: c.d('·') }[x.level]} ${x.message}${x.fix && x.level !== 'ok' ? c.d(`  → ${x.fix}`) : ''}`);
  }
}

async function gitCmd(root, ws, [sub = 'status', ...names], out) {
  const G = await import('./gitops.js'), all = await G.overview(root, ws), idOf = (r) => r.id.replace(/^~/, '');
  const unknown = names.filter((n) => !all.some((r) => idOf(r) === n));
  if (unknown.length) throw new NecoError(`No hay ningún repositorio «${unknown[0]}». Están: ${all.map(idOf).join(', ')}`);
  const list = all.filter((r) => !names.length || names.includes(idOf(r)));
  if (sub === 'status' || sub === 'list') {
    return out(list, (l) => l.forEach((r) => {
      const state = r.error ? c.r(r.error) : [r.conflicts ? c.r(`${r.conflicts} con conflictos`) : '', r.changes ? c.y(`${r.changes} sin commit`) : '', r.ahead ? c.y(`${r.ahead} sin push`) : '', r.behind ? c.y(`${r.behind} para pull`) : '', r.remote ? '' : c.d('sin remoto')].filter(Boolean).join(' · ') || c.g('al día');
      console.log(`  ${idOf(r).padEnd(16)} ${c.c(String(r.branch || '—').padEnd(22))} ${state} ${c.d(r.path)}`);
    }));
  }
  if (!['fetch', 'pull', 'push'].includes(sub)) throw new NecoError('Uso: neco git [status] | fetch|pull|push [repositorio…]');
  const res = list.filter((r) => r.remote).map((r) => { try { const o = G.act(path.resolve(root, r.path), sub); return { id: idOf(r), ok: true, output: o.output }; } catch (e) { return { id: idOf(r), ok: false, output: e.message }; } });
  if (res.some((r) => !r.ok)) process.exitCode = 1;
  return out(res, (l) => { if (!l.length) console.log(c.d('Ninguno tiene remoto: conéctalos con neco remote connect')); l.forEach((r) => console.log(`${r.ok ? c.g('✔') : c.r('✖')} ${r.id.padEnd(16)} ${c.d(String(r.output || '').trim().split('\n').pop() || '')}`)); });
}

async function blueprintCmd(root, out) {
  const b = await (await import('./recreate.js')).blueprint(root);
  if (b.legacy) throw new NecoError('El proyecto usa la estructura de carpetas anterior: actualízalo con neco migrate');
  const mark = { ok: c.g('✔'), changes: c.y('!'), local: c.y('!'), missing: c.r('✖') };
  return out(b, () => {
    b.items.forEach((i) => console.log(`  ${mark[i.state] || c.d('·')} ${i.name.padEnd(20)} ${i.remote || c.d('sin publicar')}${i.text ? c.d(`  ${i.text}`) : ''}`));
    console.log(b.remote ? `\nEn otro ordenador: ${c.b(b.command)}` : `\n${c.d('Publica el manifiesto con')} neco sync setup <repositorio>`);
  });
}

const PROFILE = { name: 'Nombre', description: 'Descripción', tagline: 'Lema', website: 'Web', repository: 'Repositorio', license: 'Licencia', stack: 'Tecnologías' };
async function profileCmd(root, [sub, field, ...words], out) {
  const P = await import('./profile.js');
  if (sub === 'set') {
    if (!PROFILE[field]) throw new NecoError(`Uso: neco profile set <${Object.keys(PROFILE).join('|')}> "texto"`);
    P.saveProfile(root, { [field]: words.join(' ').trim() });
    console.log(`${c.g('✔')} Guardado: ${PROFILE[field].toLowerCase()}`);
    return undefined;
  }
  if (sub && sub !== 'show') throw new NecoError('Uso: neco profile [show] | set <campo> "texto"');
  const p = P.getProfile(root);
  return out(p, () => {
    for (const [k, n] of Object.entries(PROFILE)) { const v = [].concat(p[k] || []).join(', '); console.log(`  ${n.padEnd(14)} ${v || c.d('sin poner')}`); }
    if (p.team?.length) console.log(`  ${'Equipo'.padEnd(14)} ${p.team.map((x) => `${x.name}${x.role ? ` (${x.role})` : ''}`).join(', ')}`);
  });
}

async function collectionCmd(root, ws, [sub = 'list', a, b, d], opts, out) {
  const C = await import('./collections.js');
  if (sub === 'new' || sub === 'create') { if (!a) throw new NecoError('Uso: neco collection new "Nombre" [--description D]'); const r = C.createCollection(root, ws, { name: a, description: opts.description || '' }); console.log(`${c.g('✔')} Colección creada en ${r.ref}`); return undefined; }
  const list = C.collections(root, ws).filter((x) => x.type === 'own');
  if (sub === 'add') {
    const col = list.find((x) => x.name === a || x.ref === a || String(x.ref).endsWith(`/${a}`));
    if (!col || !b || !d) throw new NecoError(`Uso: neco collection add <colección> <tipo> <nombre>${list.length ? `. Están: ${list.map((x) => x.name).join(', ')}` : ''}`);
    C.addToCollection(root, { ref: col.ref, kind: ops.normKind(b), name: d, from: opts.from }); console.log(`${c.g('✔')} ${d} añadido a ${col.name}`);
    return undefined;
  }
  if (sub !== 'list') throw new NecoError('Uso: neco collection [list] | new "Nombre" | add <colección> <tipo> <nombre>');
  return out(list, (l) => { if (!l.length) console.log(c.d('No hay colecciones propias: neco collection new "Nombre"')); l.forEach((x) => console.log(`  ${c.b(x.name)}  ${c.d(x.ref)} ${phrase(x.description) || ''}`)); });
}

/** Node, Java, Python… y sus versiones. Funciona también fuera de un proyecto. */
async function runtimesCmd(root, [sub = 'list', a, ...more], opts, out) {
  const R = await import('./runtimes.js'), say = (level, line) => { if (!opts.json) console.log(level === 'info' ? c.b(line) : c.d(line)); };
  const usage = 'Uso: neco runtimes [list] | versions <tecnología> | install <tecnología>@<versión> | use <tecnología>@<versión> [--app carpeta | --global] | unuse <tecnología> [--app carpeta | --global] | uninstall <tecnología>@<versión> | setup';
  const [id, version] = String(a || '').split(/@(.*)/s);
  const folder = opts.app ? String(opts.app).replace(/\\/g, '/').replace(/^\.\/|\/$/g, '') : '';
  const at = () => { if (!root) throw new NecoError('Aquí no hay ningún proyecto. Con --global se elige la de este ordenador.'); if (!folder) return ''; const f = R.runtimeFolders(root).find((x) => x.path === folder || x.name === folder); if (!f) throw new NecoError(`No hay ninguna app «${folder}»`); return f.path; };
  if (sub === 'setup') { const M = await import('./machine.js'), t = await M.detectTool('mise', { refresh: true }); if (t.installed) { console.log(`${c.g('✔')} mise ${t.version || ''} ya está instalado`); return; } const r = await M.manageTool('mise', 'install', { onOutput: say }); if (!r.ok) process.exitCode = 1; return; }
  if (sub === 'list') {
    const d = root ? await R.projectRuntimes(root) : await R.runtimes();
    return out(d, () => {
      if (!d.engine.installed) console.log(`  ${c.y('!')} Falta mise, el programa que instala las versiones: ${c.b('neco runtimes setup')}\n`);
      for (const t of d.list.filter((x) => x.versions.length || x.system)) console.log(`  ${t.name.padEnd(12)} ${[...t.versions.map((v) => (v.default ? c.g(`${v.version} (por defecto)`) : v.version)), t.system && c.d(`${t.system.version} del sistema`)].filter(Boolean).join('  ')}`);
      const asked = (d.folders || []).filter((f) => f.wants.length);
      if (asked.length) console.log(`\n${c.b('Lo que pide el proyecto')}`);
      for (const f of asked) for (const w of f.wants) console.log(`  ${w.state === 'missing' ? c.r('✖') : c.g('✔')} ${(f.path || '.').padEnd(24)} ${w.name || w.id} ${w.version} ${c.d(`(${w.file})${w.state === 'missing' ? ` falta: neco runtimes install ${w.id}@${w.suggest}` : ''}`)}`);
    });
  }
  if (!id) throw new NecoError(usage);
  if (sub === 'versions') return out(await R.availableVersions(id, { vendor: more[0] || '' }), (d) => d.lines.slice(0, 20).forEach((l) => console.log(`  ${l.line.padEnd(16)} ${l.latest} ${c.d(`${l.date || ''}${l.lts ? ' · soporte largo' : ''}`)}`)));
  if (sub === 'install') { const r = await R.installRuntime(id, version || (await R.availableVersions(id)).lines.find((l, _, all) => l.lts || !all.some((x) => x.lts)).line, say); return out(r, () => console.log(`${c.g('✔')} ${id} ${r.version} instalado`)); }
  if (sub === 'uninstall') { await R.uninstallRuntime(id, version, say); console.log(`${c.g('✔')} ${id} ${version} quitado de este ordenador`); return; }
  if (sub === 'use' || sub === 'unuse') {
    if (sub === 'use' && !version) throw new NecoError(usage);
    const v = sub === 'use' ? version : null;
    if (opts.global) { await R.setDefault(id, v, say); console.log(`${c.g('✔')} ${v ? `${id} ${v} por defecto en este ordenador` : `${id}: vuelve a usarse el del sistema`}`); return; }
    const f = at();
    if (v && R.miseExe()) await R.installRuntime(id, v, say);
    R.setProjectRuntime(root, f, id, v); console.log(`${c.g('✔')} ${f || 'El proyecto'} ${v ? `usa ${id} ${v}` : `ya no fija ${id}`}`); return;
  }
  throw new NecoError(usage);
}

async function mediaCmd(root, cmd, [sub, name], opts, out) {
  const M = await import('./media.js');
  if (cmd !== 'media' && sub === 'new') { const it = M.newDiagram(root, name, opts.in); return out(it, () => console.log(`${c.g('✔')} ${it.path} ${c.d('(ábrelo en Medios)')}`)); }
  if (cmd !== 'media' && sub && sub !== 'list') throw new NecoError('Uso: neco diagram [list] | new "Nombre" [--in carpeta]');
  const q = String((sub === 'list' ? name : cmd === 'media' ? sub : '') || '').toLowerCase(), kind = cmd === 'media' ? opts.kind : 'diagram';
  const items = M.listMedia(root).items.filter((x) => (!kind || x.kind === kind) && (!q || x.path.toLowerCase().includes(q)));
  return out(items, (l) => { if (!l.length) console.log(c.d('Nada')); l.forEach((x) => console.log(`  ${String(x.kind).padEnd(9)} ${x.path} ${c.d(`${Math.max(1, Math.round(x.size / 1024))} KB`)}`)); });
}

async function apiCmd(root, [sub, file, title, more], opts, out) {
  const oa = await import('./openapi.js');
  if (sub === 'new') {
    // «neco api new "Pagos"» o «neco api new apps/api/openapi.yaml "Pagos"».
    const given = /\.(ya?ml|json)$/i.test(file || '');
    const r = oa.newSpec(root, { path: given ? path.relative(root, path.resolve(file)).split(path.sep).join('/') : 'openapi.yaml', title: (given ? title : file) || 'Mi API' });
    console.log(`${c.g('✔')} ${r.path}`);
    return;
  }
  const specs = file ? [{ path: file }] : oa.findSpecs(root);
  if (sub === 'check') {
    if (!specs.length) throw new NecoError('No hay especificaciones OpenAPI en el proyecto');
    const res = specs.map((s) => { const r = oa.readSpec(root, s.path); return { path: r.path, error: r.error, issues: r.error ? [{ level: 'error', path: '', message: r.error.message }] : r.issues }; });
    out(res, (l) => l.forEach((r) => {
      const errs = r.issues.filter((i) => i.level === 'error'), warns = r.issues.filter((i) => i.level === 'warning');
      console.log(`${errs.length ? c.r('✖') : c.g('✔')} ${c.b(r.path)}  ${c.d(`${errs.length} ${errs.length === 1 ? 'error' : 'errores'} · ${warns.length} ${warns.length === 1 ? 'aviso' : 'avisos'}`)}`);
      [...errs, ...warns].forEach((i) => console.log(`    ${i.level === 'error' ? c.r('error') : c.y('aviso')}  ${i.path ? `${i.path}: ` : ''}${i.message}`));
    }));
    if (res.some((r) => r.issues.some((i) => i.level === 'error'))) process.exitCode = 1;
    return;
  }
  const inside = (f) => path.relative(root, path.resolve(f)).split(path.sep).join('/');
  if (sub === 'rename') {
    if (!file || !(title || opts.to)) throw new NecoError('Uso: neco api rename <fichero> "Título" [--to otro.yaml]');
    const r = oa.renameSpec(root, inside(file), { title, to: opts.to && inside(String(opts.to)) });
    return out({ path: r.path }, () => console.log(`${c.g('✔')} ${r.path}`));
  }
  if (sub === 'copy') {
    if (!file || !title) throw new NecoError('Uso: neco api copy <fichero> <copia.yaml|json> ["Título"]');
    const r = oa.copySpec(root, inside(file), { to: inside(title), title: more });
    return out({ path: r.path }, () => console.log(`${c.g('✔')} ${r.path}`));
  }
  if (sub === 'remove' || sub === 'rm') {
    if (!file) throw new NecoError('Uso: neco api remove <fichero> --yes');
    if (!opts.yes) throw new NecoError(`Se borraría ${inside(file)}: repítelo con --yes`);
    oa.deleteSpec(root, inside(file)); console.log(`${c.g('✔')} ${inside(file)} borrada`);
    return;
  }
  if (sub && sub !== 'list') throw new NecoError('Uso: neco api [list] | check [fichero] | new [fichero.yaml] "Título" | rename | copy | remove');
  out(specs, (l) => { if (!l.length) console.log(c.d('No hay especificaciones OpenAPI. Créalas desde el dashboard (API → Nueva) o con un openapi.yaml.')); l.forEach((s) => console.log(`  ${c.b(s.path)}  ${s.title} ${c.d(`· ${s.kind} ${s.version}`)}`)); });
}

async function remoteCmd(root, [sub = 'list', id, url], opts, out) {
  const R = await import('./remotes.js');
  if (sub === 'connect') {
    if (!id || !(url || opts.create)) throw new NecoError('Uso: neco remote connect <notebook|pocket|catalog|memory> <repositorio> | --create nombre [--public]');
    const r = await R.connect(root, id, opts.create ? { create: { name: String(opts.create), public: !!opts.public } } : { url });
    console.log(`${c.g('✔')} ${r.name} ${r.cloned ? 'descargado de' : 'sincronizado con'} ${r.remote}`);
    return;
  }
  if (sub === 'disconnect') { const r = await R.disconnect(root, id); console.log(`${c.g('✔')} ${r.name} ya no se sincroniza (no se ha borrado nada)`); return; }
  const list = await R.listRemotes(root);
  if (sub === 'sync') {
    const some = list.filter((f) => f.remote && (!id || f.id === id));
    if (!some.length) throw new NecoError('No hay ninguna carpeta conectada. Con: neco remote connect notebook <repositorio>');
    for (const f of some) {
      try { const r = await R.syncFolder(root, f.id); console.log(`${c.g('✔')} ${f.name}: pull de ${r.pulled}, push de ${r.pushed}${r.copies.length ? c.y(`. Dos versiones guardadas de: ${r.copies.join(', ')}`) : ''}`); } catch (e) { console.error(`${c.r('✖')} ${f.name}: ${e.message}`); process.exitCode = 1; }
    }
    return;
  }
  if (sub !== 'list') throw new NecoError('Uso: neco remote [list] | connect <carpeta> <repositorio> | sync [carpeta] | disconnect <carpeta>');
  out(list, () => list.forEach((f) => console.log(`  ${c.b(f.id.padEnd(10))} ${f.remote || c.d(f.exists ? 'solo en este ordenador' : 'sin nada todavía')}${f.remote ? c.d(`  ${f.pending + (f.ahead || 0) + (f.behind || 0) ? 'por sincronizar' : 'al día'}`) : ''}${f.error ? c.r(`  ${f.error}`) : ''}`)));
}

async function catalogCmd(root, ws, [sub = 'list', name, dest], opts, out) {
  const str = (k) => (typeof opts[k] === 'string' ? opts[k] : undefined);
  const NAMES = { component: 'Interfaz', snippet: 'Snippets', app: 'Apps base', document: 'Documentos' };
  const find = (n) => {
    const l = catalogo.overview(root, ws).pieces.filter((p) => p.id === n || p.name === n);
    if (!l.length) throw new NecoError(`No hay ninguna pieza «${n}». Míralas con: neco catalog`);
    if (l.length > 1) throw new NecoError(`Hay varias «${n}»: ${l.map((p) => p.id).join(', ')}`);
    return l[0];
  };
  switch (sub) {
    case 'show': {
      const p = catalogo.detail(root, ws, find(name).id);
      out(p, () => {
        console.log(`${c.b(p.title || p.name)} ${p.version}  ${c.d(p.id)}\n${phrase(p.description)}`);
        if (p.usage) console.log(`\n${c.b('Uso')}\n${p.usage}`);
        if (p.variables?.length) console.log(`\n${c.b('Variables')} ${p.variables.map((v) => v.name).join(', ')}`);
        for (const u of p.usages) console.log(`${c.b('En uso')} ${u.dest} (${u.version})`);
        if (p.changelog) console.log(`\n${p.changelog.trim()}`);
      });
      return;
    }
    case 'use': {
      const p = find(name);
      if (p.kind === 'app') throw new NecoError(`Las apps base se crean con: neco repo new <nombre> --template ${p.name}`);
      if (p.kind === 'document') throw new NecoError(`Los documentos se crean con: neco catalog doc ${p.name} "Título"`);
      const r = catalogo.use(root, ws, p.name, dest, { force: !!opts.force, cwd: process.cwd() });
      console.log(`${c.g('✔')} ${p.name} ${r.version}: ${r.files.join(', ')} → ${r.dest}`);
      if (r.usage) console.log(c.d(r.usage.trimEnd().split('\n').map((l) => `  ${l}`).join('\n')));
      return;
    }
    case 'new': {
      const r = catalogo.create(root, { kind: str('kind') || (opts.snippet ? 'snippet' : 'component'), name, description: str('description') || '', stack: str('stack')?.split(',') });
      console.log(`${c.g('✔')} ${r.id} creada en el catálogo. Los asistentes la verán tras neco install.`);
      return;
    }
    case 'save': {
      const files = (str('files') || '').split(',').map((f) => f.trim()).filter(Boolean).map((f) => path.relative(root, path.resolve(f)));
      const r = catalogo.harvest(root, { name, files, type: opts.snippet ? 'snippet' : 'component', description: str('description') || '', stack: str('stack')?.split(',') || [], usage: str('usage') || '' });
      console.log(`${c.g('✔')} ${r.id} 1.0.0 guardada (${r.files.join(', ')})`);
      return;
    }
    case 'release': {
      const r = catalogo.release(root, find(name).id, { level: opts.major ? 'major' : opts.minor ? 'minor' : 'patch', notes: str('notes') || '' });
      console.log(`${c.g('✔')} ${name} ${r.version} publicada. Copias por actualizar: neco catalog uses`);
      return;
    }
    case 'uses': {
      const l = catalogo.listUses(root, ws);
      out(l, () => {
        if (!l.length) console.log(c.d('Todavía no se ha usado ninguna pieza. Con: neco catalog use <pieza> <carpeta>'));
        for (const u of l) console.log(`  ${c.b(u.name.padEnd(20))} ${String(u.version).padEnd(8)} ${u.dest}  ${[u.gone && c.y('ya no está en el catálogo'), u.outdated && c.y(`hay una nueva (${u.latest})`), u.modified.length && c.d('con cambios tuyos'), u.missing.length && c.y(`faltan ${u.missing.join(', ')}`)].filter(Boolean).join(' · ')}`);
      });
      return;
    }
    case 'update': {
      const l = catalogo.listUses(root, ws).filter((u) => u.outdated && (!name || u.name === name));
      if (!l.length) { console.log(`${c.g('✔')} Todas las copias están al día`); return; }
      for (const u of l) {
        try {
          const r = catalogo.updateUse(root, ws, u.id, { replace: !!opts.replace, conflicts: !!opts.conflicts });
          console.log(`${r.conflicts ? c.y('!') : c.g('✔')} ${u.name} ${u.version} → ${r.version} en ${u.dest}${r.conflicts ? ` con ${r.conflicts === 1 ? 'un choque marcado' : `${r.conflicts} choques marcados`}: resuélvelos` : ''}`);
        } catch (e) { console.error(`${c.r('✖')} ${u.name} en ${u.dest}: ${e.message} ${c.d('(--conflicts: marcarlos; --replace: descartar los tuyos)')}`); process.exitCode = 1; }
      }
      return;
    }
    case 'doc': case 'document': {
      if (!name) { catalogo.listDocuments(root).forEach((d) => console.log(`  ${c.b(d.name.padEnd(20))} ${c.d(phrase(d.description))}`)); return; }
      const vars = Object.fromEntries([].concat(opts.var || []).map((v) => { const [k, ...x] = String(v).split('='); return [k, x.join('=')]; }));
      const r = catalogo.fillDocument(root, name, { title: dest, vars, dest: str('dest') });
      console.log(`${c.g('✔')} ${r.path}`);
      return;
    }
    default: {
      // list [texto], o directamente el texto.
      const q = (sub === 'list' || sub === 'ls' ? name || '' : sub).toLowerCase();
      const l = catalogo.overview(root, ws).pieces.filter((p) => (!str('kind') || p.kind === opts.kind) && `${p.name} ${p.description} ${p.tags.join(' ')}`.toLowerCase().includes(q));
      out(l, () => {
        if (!l.length) console.log(c.d(q ? `Nada coincide con «${q}»` : 'El catálogo está vacío'));
        for (const k of Object.keys(NAMES)) {
          const some = l.filter((p) => p.kind === k);
          if (some.length) console.log(`\n${c.b(NAMES[k])}`);
          for (const p of some) console.log(`  ${p.name.padEnd(22)} ${c.d(p.version.padEnd(7))} ${c.d(phrase(p.description).slice(0, 80))}${p.uses ? c.g(`  en ${p.uses === 1 ? '1 sitio' : `${p.uses} sitios`}`) : ''}${p.outdated ? c.y('  por actualizar') : ''}`);
        }
      });
    }
  }
}

async function scriptsCmd(root, ws, [sub = 'list', name], opts, out) {
  const all = () => {
    const d = scripts.listScripts(root, ws);
    return [
      ...d.custom.map((s) => ({ ...s, app: '', source: 'proyecto' })),
      ...d.places.flatMap((pl) => pl.groups.flatMap((g) => g.list.map((s) => ({ ...s, dir: pl.dir, app: pl.project ? '' : pl.id, source: g.source })))),
    ];
  };
  switch (sub) {
    case 'list': case 'ls': {
      const l = all();
      out(l, () => {
        if (!l.length) { console.log(c.d('Sin scripts. Aparecen solos los de package.json, Makefile, justfile, Taskfile, composer, deno y scripts/.')); return; }
        let last = null;
        for (const s of l) {
          const head = `${s.app || 'raíz'} · ${s.source}`;
          if (head !== last) { console.log(`\n${c.b(head)}`); last = head; }
          console.log(`  ${s.name.padEnd(22)} ${c.d(phrase(s.description) || s.detail || s.command)}${s.secrets ? c.y('  [secretos]') : ''}`);
        }
      });
      return;
    }
    case 'run': {
      if (!name) throw new NecoError('Uso: neco scripts run <nombre> [--app A] [--secrets]');
      const hits = all().filter((s) => s.name === name && (!opts.app || s.app === opts.app || (opts.app === 'raíz' && !s.app)));
      if (!hits.length) throw new NecoError(`No hay ningún script «${name}»${opts.app ? ` en ${opts.app}` : ''}. Míralos con: neco scripts`);
      if (hits.length > 1 && !hits[0].custom) throw new NecoError(`Hay ${hits.length} scripts «${name}» (${hits.map((h) => h.app || 'raíz').join(', ')}): elige uno con --app`);
      const s = hits[0], cwd = path.join(root, s.dir || '');
      console.log(c.d(`$ ${s.command}${s.dir ? `   (en ${s.dir})` : ''}`));
      if (opts.secrets || s.secrets) { process.exitCode = await secrets.execWithSecrets(root, [s.command], { cwd, shell: true }); return; }
      const r = spawnSync(s.command, { cwd, stdio: 'inherit', shell: true });
      process.exitCode = r.status ?? 1;
      return;
    }
    default: throw new NecoError('Uso: neco scripts [list] | run <nombre> [--app A] [--secrets]');
  }
}

async function notebookCmd(root, [sub, ...args], opts, out) {
  const nb = await import('./notebook.js');
  if (sub === 'search') {
    const r = nb.search(root, args.join(' '));
    out(r, (l) => { if (!l.length) console.log(c.d('Nada')); l.forEach((x) => console.log(`  ${c.b(x.id)}  ${c.d(x.snippet.slice(0, 90))}`)); });
    return;
  }
  if (sub === 'new') {
    const p = nb.createPage(root, { title: args.join(' '), parent: opts.parent || '', database: !!opts.db });
    out(p, () => console.log(`${c.g('✔')} ${p.database ? 'Base de datos' : 'Página'} ${c.b(p.id)} en notebook/${p.id}.md`));
    return;
  }
  if (sub && sub !== 'list') throw new NecoError('Uso: neco notebook [list] | search <texto> | new "Título" [--parent P] [--db]');
  nb.ensureNotebook(root);
  const t = nb.tree(root);
  const print = (nodes, d) => nodes.forEach((n) => { console.log(`  ${'  '.repeat(d)}${n.icon ? `${n.icon} ` : ''}${c.b(n.title)}${n.db ? c.c(` [base de datos · ${n.rows} filas]`) : ''}`); print(n.children, d + 1); });
  out(t.pages, () => print(t.pages, 0));
}

async function pocketCmd(root, [sub, ...args], opts, out) {
  const pocket = await import('./pocket.js');
  switch (sub) {
    case 'add': {
      if (!args[0]) throw new NecoError('Uso: neco pocket add <url> [--title T] [--folder F] [--tags a,b] [--notes N]');
      let meta = {};
      if (!opts.title) { try { meta = await pocket.fetchMeta(args[0]); } catch { /* sin conexión */ } }
      const s = pocket.saveSite(root, { url: args[0], title: opts.title || meta.title, description: opts.notes ?? meta.description ?? '', folder: opts.folder || '', tags: opts.tags ? String(opts.tags) : [], image: meta.image, icon: meta.icon });
      out(s, () => console.log(`${c.g('✔')} Guardado ${c.b(s.title)} en pocket/${s.id}.md`));
      return;
    }
    case 'import': {
      if (!args[0]) throw new NecoError('Uso: neco pocket import <marcadores.html|json> [--folder F]');
      const r = pocket.importSites(root, fs.readFileSync(path.resolve(args[0]), 'utf8'), { folder: opts.folder || '' });
      out(r, () => console.log(`${c.g('✔')} ${r.added} importados${r.skipped ? c.d(` · ${r.skipped} ya estaban`) : ''}${r.failed ? c.y(` · ${r.failed} no válidos`) : ''}`));
      return;
    }
    case 'export': process.stdout.write(pocket.exportSites(root, opts.json ? 'json' : 'html')); return;
    case undefined: case 'list': default: {
      const q = (sub && sub !== 'list' ? [sub, ...args] : args).join(' ').toLowerCase();
      const list = pocket.listPocket(root).sites.filter((s) => !s.trashed && (!opts.tag || s.tags.includes(String(opts.tag))) && (!opts.folder || s.folder === opts.folder || s.folder.startsWith(`${opts.folder}/`))
        && q.split(/\s+/).filter(Boolean).every((w) => `${s.title} ${s.url} ${s.description} ${s.tags.join(' ')}`.toLowerCase().includes(w)));
      out(list, (l) => { if (!l.length) console.log(c.d('Sin sitios. Guarda uno con `neco pocket add <url>` o desde la página Pocket del dashboard.')); l.forEach((s) => console.log(`  ${c.b(s.title)} ${c.d(s.url)}${s.folder ? c.c(` [${s.folder}]`) : ''}${s.tags.length ? c.d(` #${s.tags.join(' #')}`) : ''}`)); });
    }
  }
}

/** Con el dashboard en marcha, un fallo suelto se apunta en Salud en vez de cerrarlo con las terminales que tenga abiertas. */
function keepAlive() {
  for (const ev of ['uncaughtException', 'unhandledRejection']) process.on(ev, (e) => { console.error(e); recordFailure(e instanceof Error ? e : new Error(String(e)), 'servidor'); });
}

async function memoryCmd(root, ws, [sub, name, arg], opts, out) {
  const m = loadManifest(root, ws);
  switch (sub) {
    case 'systems':
      out(listSystems(), (l) => l.forEach((s) => console.log(`  ${c.b(s.id.padEnd(10))} ${phrase(s.name)}\n  ${' '.repeat(10)} ${c.d(phrase(s.description))}`)));
      return;
    case undefined: case 'list': {
      const l = resolvedMemory(root, m).map((cfg) => memoryInfo(root, cfg));
      out(l, (x) => { if (!x.length) console.log(c.d('Sin memoria. Añade una con `neco memory add facts` (la recomendada; `neco memory systems` lista todas).')); x.forEach((i) => console.log(`  ${c.b(i.name)} · ${phrase(i.systemName)} · ${i.path} · ${i.status.pages} páginas${i.old ? c.y(' · ya no se usa: neco memory convert') : ''}${i.status.pending?.length ? c.y(` · ${i.status.pending.length} fuentes pendientes`) : ''}${i.fromTemplate ? c.c(' [TEMPLATE]') : ''}`)); });
      return;
    }
    case 'add': {
      // Campos extra que declare cada sistema (`fields`): se pasan como --campo valor.
      const options = Object.fromEntries((pickSystem(name).fields || []).filter((f) => opts[f.name] !== undefined).map((f) => [f.name, String(opts[f.name])]));
      const st = addMemory(root, ws, { system: name, options });
      console.log(`${c.g('✔')} Memoria ${c.b(st.name)} (${phrase(getSystem(st.system).name)}) creada en ${st.path}. Ejecuta \`neco install\`.`);
      return;
    }
    case 'convert': {
      const r = convertMemory(root, ws);
      out(r, () => {
        console.log(`${c.g('✔')} La memoria de tipo ${r.type} ahora es ${c.b('Memoria')} (${r.path})`);
        for (const l of [r.facts && `${r.facts} ${r.facts === 1 ? 'hecho pasado' : 'hechos pasados'}`, r.now && 'Dónde lo dejamos, también', r.decisions && `${r.decisions} ${r.decisions === 1 ? 'decisión' : 'decisiones'} en docs/decisions`, r.left].filter(Boolean)) console.log(`  ${l}`);
        console.log(c.d(`  Lo de antes sigue en ${r.from}. Ejecuta \`neco install\`.`));
      });
      return;
    }
    case 'remove': {
      const cur = name || (m.memory || [])[0]?.name;
      if (!cur) throw new NecoError('El proyecto no tiene memoria');
      removeMemory(root, ws, cur); console.log(`${c.g('✔')} Memoria ${cur} desactivada (ficheros conservados)`); return;
    }
  }
  // Solo hay una memoria: el nombre es opcional (`neco memory note "texto"`).
  const mems = resolvedMemory(root, m);
  if (!mems.length) throw new NecoError('Sin memoria. Añade una con `neco memory add facts` (la recomendada; `neco memory systems` lista todas).');
  if (mems.length === 1 && (!name || (mems[0].name !== name && arg === undefined))) { arg = name; name = mems[0].name; }
  const st = findStore(root, m, name);
  const sys = getSystem(st.system);
  sys.init(st);
  switch (sub) {
    case 'status': {
      const s = sys.status(st);
      out(s, (d) => {
        console.log(`${c.b(st.name)} · ${phrase(sys.name)} · ${st.path}`);
        console.log(`  páginas ${d.pages} · fuentes ${d.raw}${d.pending?.length ? c.y(` · pendientes: ${d.pending.join(', ')}`) : ''}`);
        for (const e of d.lastEntries || []) console.log(`  ${c.d(e.date)} ${c.c(e.op.padEnd(7))} ${e.title}`);
        const pend = memGit.pendingChanges(st.dir);
        if (pend) console.log(c.y(`  ${pend} cambios sin guardar en el git de la memoria: neco memory commit "mensaje"`));
      });
      return;
    }
    case 'commit': {
      if (!memGit.hasRepo(st.dir)) { if (!memGit.initRepo(st.dir)) throw new NecoError('No se pudo crear el repositorio de la memoria (¿está git instalado?)'); }
      console.log(commitMemory(st, arg || opts.message || 'Actualiza la memoria') ? `${c.g('✔')} Cambios guardados en el git de la memoria` : c.d('Nada que guardar'));
      return;
    }
    case 'log': {
      const l = memGit.log(st.dir, Number(opts.limit) || 20);
      out(l, (x) => { if (!x.length) console.log(c.d('Sin historial (la memoria no tiene git: neco memory commit lo crea)')); x.forEach((e) => console.log(`  ${c.c(e.hash)} ${c.d(e.date)} ${e.subject}`)); });
      return;
    }
    case 'ingest': case 'add-source': {
      if (!arg || !exists(arg)) throw new NecoError('Indica un fichero existente');
      const rel = await sys.addSource(st, { file: path.resolve(arg) });
      commitMemory(st, `Fuente añadida: ${rel}`);
      console.log(`${c.g('✔')} ${rel} añadido.${st.system === 'karpathy' ? ` Pídele al asistente \`/${st.name}-ingest\` para procesarlo.` : ''}`);
      return;
    }
    case 'note': {
      // Cada sistema toma sus campos: --title, y según el tipo --type, --why, --how…
      const rel = await sys.addSource(st, { ...opts, text: arg, title: opts.title });
      commitMemory(st, `Nota: ${opts.title || String(arg || '').slice(0, 60)}`);
      console.log(`${c.g('✔')} Nota guardada en ${rel}`);
      return;
    }
    case 'now': {
      const now = readNow(st.dir);
      out(now, () => {
        if (!now) return console.log(c.d(`Nada apuntado. Al cerrar la sesión, lanza /${st.name}-handoff en el asistente.`));
        for (const s of now.sections) console.log(`${c.b(s.title)}\n${s.text.split('\n').map((l) => `  ${l}`).join('\n')}\n`);
        console.log(c.d(`${path.posix.join(st.path, NOW)} · ${new Date(now.updated).toLocaleString('es-ES')}`));
      });
      return;
    }
    case 'lint': {
      const issues = sys.lint(st);
      out(issues, (l) => { if (!l.length) console.log(c.g('✔ Sin problemas')); l.forEach((i) => console.log(`  ${{ error: c.r('error'), warn: c.y('warn '), info: c.d('info ') }[i.level]} ${i.page}: ${i.message}`)); });
      if (issues.some((i) => i.level === 'error')) process.exitCode = 1;
      return;
    }
    case 'search': {
      const hits = await sys.search(st, arg || '');
      out(hits, (l) => { if (!l.length) console.log(c.d('Sin resultados')); l.forEach((h) => console.log(`  ${c.c(h.score != null ? `${Math.round(h.score * 100)}%` : `${h.file}:${h.line}`)} ${h.text}`)); });
      return;
    }
    case 'show': {
      const file = path.join(st.dir, arg || { karpathy: 'index.md', facts: 'MEMORY.md', graph: 'GRAFO.md' }[st.system] || sys.pages(st)[0] || 'README.md');
      if (!exists(file)) throw new NecoError(`No existe ${path.relative(root, file)}`);
      console.log(readText(file, ''));
      return;
    }
    default: throw new NecoError(`Subcomando de memoria desconocido: ${sub}`);
  }
}

const SYNC_LABEL = {
  'not-configured': ['SIN CONFIGURAR', 'd'], unpublished: ['SIN PUBLICAR', 'y'], conflict: ['CONFLICTO', 'r'], 'local-changes': ['CAMBIOS LOCALES', 'y'],
  diverged: ['DIVERGED', 'r'], ahead: ['AHEAD', 'y'], behind: ['BEHIND', 'y'], 'in-sync': ['IN SYNC', 'g'],
};
export const syncLabel = (s) => SYNC_LABEL[s]?.[0] || s;

function printSync(st) {
  const [label, col] = SYNC_LABEL[st.status] || [st.status, 'd'];
  console.log(`${c.b('Config sync')}  ${c[col](label)}`);
  console.log(`  path     ${st.path}`);
  console.log(`  remote   ${st.remote || '—'}`);
  console.log(`  branch   ${st.branch}   mode ${st.mode}`);
  if (st.status !== 'not-configured') console.log(`  ahead/behind  ${st.ahead}/${st.behind}${st.fetched === false ? c.y('  (fetch falló: estado posiblemente desactualizado)') : ''}`);
  if (st.lastCommit) console.log(`  último   ${c.d(st.lastCommit)}`);
  for (const ch of st.changes || []) console.log(`  ${c.y(ch.status.padEnd(2))} ${ch.file}`);
  for (const f of st.conflicts || []) console.log(`  ${c.r('U ')} ${f} ${c.r('(conflicto)')}`);
}

function syncCmd(root, [sub = 'status', a1], opts, out) {
  switch (sub) {
    case 'status': {
      const st = sync.status(root, { doFetch: opts.fetch !== false });
      const backup = sync.branchBackup(root);
      out({ ...st, branchBackup: backup }, () => {
        printSync(st);
        if (backup.length) {
          console.log(c.b('Repository branch backup'));
          for (const b of backup) console.log(`  ${b.repo.padEnd(18)} guardada ${String(b.saved || '—').padEnd(16)} → actual ${b.differs ? c.y(b.current) : b.current}`);
        }
        const hint = { 'not-configured': 'neco sync setup <url-del-repo>', behind: 'neco sync pull', ahead: 'neco sync publish', 'local-changes': 'neco sync publish', unpublished: 'neco sync publish', diverged: 'neco sync resolve', conflict: 'edita los ficheros y `neco sync resolve --continue` (o --abort)' }[st.status];
        if (hint) console.log(c.d(`→ ${hint}`));
      });
      return;
    }
    case 'setup': {
      const r = sync.setup(root, { remote: a1 || opts.remote, branch: opts.branch, mode: opts.mode || 'push' });
      out(r, () => {
        console.log(r.action === 'publish' ? `${c.g('✔')} PUBLISH: configuración publicada en la branch ${r.status.branch}` : `${c.g('✔')} PULL: configuración del equipo descargada (copia de la local en ${r.backup})`);
        printSync(r.status);
      });
      return;
    }
    case 'pull': { const r = sync.pull(root); out(r, () => { console.log(r.updated ? `${c.g('✔')} Configuración actualizada. Ejecuta \`neco install\`.` : c.d('Ya estaba al día')); }); return; }
    case 'publish': case 'push': {
      const r = sync.publish(root, { message: opts.message });
      out(r, () => {
        if (!r.published) console.log(c.d(r.reason));
        else if (r.mode === 'push') console.log(`${c.g('✔')} Publicado en ${r.status.branch}`);
        else { console.log(`${c.g('✔')} Branch ${r.branch} publicada`); if (r.prUrl) console.log(`  PR: ${c.c(r.prUrl)}`); if (r.note) console.log(c.y(`  ${r.note}`)); }
      });
      return;
    }
    case 'resolve': {
      const r = sync.resolve(root, { strategy: opts.strategy || 'merge', op: opts.continue ? 'continue' : opts.abort ? 'abort' : 'start' });
      out(r, () => {
        if (r.conflicts?.length) { console.log(c.y(`Conflictos en: ${r.conflicts.join(', ')}`)); console.log(c.d('Edita .necodemicon/<fichero>, quita las marcas <<<<<<< ======= >>>>>>> y ejecuta `neco sync resolve --continue`.')); }
        else console.log(`${c.g('✔')} ${opts.abort ? 'Merge cancelado' : 'Integrado'}. Publica con \`neco sync publish\`.`);
      });
      return;
    }
    case 'save-branches': { const ch = sync.updateSavedBranches(root); out(ch, (l) => { if (!l.length) console.log(c.d('Nada que actualizar')); l.forEach((b) => console.log(`${c.g('✔')} ${b.repo}: ${b.saved || '—'} → ${b.current}`)); }); return; }
    case 'diff': console.log(sync.diff(root)); return;
    default: throw new NecoError(`Subcomando de sync desconocido: ${sub}`);
  }
}

function kv(list) {
  const o = {};
  for (const a of list) {
    const i = a.indexOf('=');
    if (i < 1) throw new NecoError(`Formato esperado clave=valor: ${a}`);
    o[a.slice(0, i)] = a.slice(i + 1);
  }
  return o;
}

const STATUS_COL = { installed: (s) => c.g('INSTALLED'), missing: (s) => c.y('MISSING') };
const HEALTH_COL = { healthy: () => c.g('HEALTHY'), unhealthy: () => c.r('UNHEALTHY'), unknown: () => c.d('—') };

async function toolsCmd(root, ws, [sub = 'list', name, ...rest], opts, out) {
  const stream = (s, l) => { if (!opts.json) console.log(s === 'stderr' ? c.y(l) : s === 'info' ? c.d(l) : l); };
  if (sub === 'list' || sub === 'status') {
    const list = tools.resolveTools(root, ws, { onWarn: (w) => !opts.json && console.error(c.y(`! ${w}`)) });
    const states = await Promise.all(list.map((t) => tools.fullState(t)));
    const data = list.map((t, i) => ({ name: t.name, description: t.description, origin: t.origin, fromTemplate: t.fromTemplate, scope: t.scope, goals: t.goals.map((g) => g.name), ...states[i] }));
    out(data, (l) => {
      if (!l.length) console.log(c.d('Sin herramientas. Añade una con `neco add tool context-size`.'));
      for (const t of l) console.log(`  ${c.b(t.name.padEnd(16))} ${STATUS_COL[t.status](t.status).padEnd(18)} ${HEALTH_COL[t.health]().padEnd(18)} ${t.scope.toUpperCase().padEnd(10)} ${c.d(t.origin)}${t.fromTemplate ? c.c(' [TEMPLATE]') : ''}${t.goals.length ? c.d(`  goals: ${t.goals.join(', ')}`) : ''}`);
    });
    return;
  }
  if (!name) throw new NecoError(`Uso: neco tools ${sub} <nombre>`);
  if (sub === 'config') {
    const values = kv(rest);
    let found = false;
    updateRaw(root, ws, (m) => {
      const list = toList(m.tools).map(entry);
      const e = list.find((x) => x.name === name);
      if (e) { Object.assign(e, values); found = true; }
      m.tools = list;
    });
    if (!found) throw new NecoError(`"${name}" no está declarada en el proyecto (si viene de una plantilla, añádela con \`neco add tool ${name}\` para configurarla)`);
    const t = tools.getTool(root, ws, name);
    out(t.config, (cfg) => console.log(`${c.g('✔')} Configuración de ${name}: ${JSON.stringify(cfg)}`));
    return;
  }
  const tool = tools.getTool(root, ws, name);
  switch (sub) {
    case 'info': {
      const i = tools.info(tool);
      out(i, () => {
        console.log(`${c.b(i.name)} ${i.version ? c.d(i.version) : ''} · ${i.scope.toUpperCase()} · ${i.origin}\n  ${phrase(i.description)}\n  ${c.d(i.dir)}`);
        if (Object.keys(i.config).length) console.log(`  config: ${JSON.stringify(i.config)}`);
        for (const [a, cmd] of Object.entries(i.commands)) console.log(`  ${c.c(a.padEnd(9))} ${cmd ?? c.d('(no disponible en esta plataforma)')}`);
        for (const g of i.goals) console.log(`  ${c.b('goal')} ${g.name} — ${phrase(g.description)}${g.inputs.length ? c.d(`  [${g.inputs.map((x) => `${x.name}${x.required ? '*' : ''}${x.default !== undefined ? `=${x.default}` : ''}`).join(' ')}]`) : ''}`);
      });
      return;
    }
    case 'install': case 'uninstall': case 'update': {
      const r = await tools.runAction(tool, sub, { onOutput: stream });
      if (opts.json) console.log(JSON.stringify(r));
      else console.log(r.ok ? `${c.g('✔')} ${name}: ${sub} completado` : `${c.r('✖')} ${name}: ${sub} falló (exit ${r.code}${r.timedOut ? ', timeout' : ''})`);
      if (!r.ok) process.exitCode = 1;
      return;
    }
    case 'health': {
      const h = await tools.health(tool);
      out(h, (x) => console.log(`${HEALTH_COL[x.health]()} ${c.d(x.detail)}`));
      if (h.health === 'unhealthy') process.exitCode = 1;
      return;
    }
    case 'goals': {
      out(tool.goals, (l) => { if (!l.length) console.log(c.d('Sin goals')); l.forEach((g) => console.log(`  ${c.b(g.name.padEnd(14))} ${phrase(g.description)}${g.inputs.length ? c.d(`  [${g.inputs.map((x) => `${x.name}${x.required ? '*' : ''}`).join(' ')}]`) : ''}`)); });
      return;
    }
    case 'run': {
      const [goal, ...inputs] = rest;
      if (!goal) throw new NecoError(`Uso: neco tools run ${name} <goal> [input=valor ...]. Goals: ${tool.goals.map((g) => g.name).join(', ')}`);
      const r = await tools.runGoal(tool, goal, kv(inputs), { onOutput: stream });
      if (opts.json) console.log(JSON.stringify(r));
      if (!r.ok) { if (!opts.json) console.log(c.r(`✖ exit ${r.code}${r.timedOut ? ' (timeout)' : ''}`)); process.exitCode = 1; }
      return;
    }
    default: throw new NecoError(`Subcomando de tools desconocido: ${sub}`);
  }
}

export { findProjectRoot };

/** Espera a que termine un proceso (como mucho 20 s). */
async function waitExit(pid) {
  for (let i = 0; i < 100; i++) {
    try { process.kill(pid, 0); } catch { return; }
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** `neco adopt`: enseña qué proyectos hay en la carpeta, pregunta y los convierte en las apps de uno de Necodemicon. */
async function adoptCmd([folder = '.'], opts, out) {
  const { adopt, findApps } = await import('./adopt.js'), found = findApps(folder), { root, kind } = found;
  const names = (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : []), only = names(opts.only), apps = only.length ? found.apps.filter((a) => only.includes(a.name)) : found.apps;
  if (!apps.length) throw new NecoError(kind === 'project' ? 'Este proyecto ya tiene en el workspace todas las apps que hay en su carpeta' : `No encuentro ningún proyecto en ${root}. Para empezar uno de cero: neco init`);
  if (opts['dry-run'] && opts.json) { out(found); return; }
  const to = (a) => (opts.keep || a.path.startsWith('workspace/') ? a.path : `workspace/${a.name}`);
  if (!opts.json) {
    console.log(kind === 'one' ? `${c.b(path.basename(root))} es un proyecto: pasará a ser la app de uno de Necodemicon en esta misma carpeta` : kind === 'project' ? `${c.b(projects.projectName(root))} ya es de Necodemicon: se le ${apps.length === 1 ? 'añade una app' : `añaden ${apps.length} apps`}` : `He encontrado ${c.b(apps.length === 1 ? 'un proyecto' : `${apps.length} proyectos`)} en ${root}: serán las apps de uno de Necodemicon`);
    for (const a of apps) console.log(`  ${c.b(a.name.padEnd(20))} ${a.path === to(a) ? a.path : `${a.path === '.' ? 'toda la carpeta' : a.path} ${c.d('→')} ${to(a)}`}  ${c.d([a.git ? a.remote || 'git sin remoto' : 'sin git: se le crea', ...a.stack].join(' · '))}`);
    for (const s of found.skipped) console.log(`  ${c.y('!')} ${s}`);
    if (kind === 'many') console.log(c.d(`  Lo demás que haya en la carpeta no se toca${opts.keep ? '' : '. Con --keep, las apps tampoco se mueven'}`));
  }
  if (opts['dry-run']) return;
  if (!opts.yes) {
    if (!process.stdin.isTTY) { console.log(c.d('  Añade --yes para hacerlo')); return; }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout }), a = await rl.question(`${c.b('?')} ¿Lo hago? ${c.d('[s/N]')}: `);
    rl.close();
    if (!/^(s|si|sí|y|yes)$/i.test(a.trim())) { console.log('  No se ha tocado nada'); return; }
  }
  const r = await adopt(root, { only, keep: !!opts.keep, project: { name: typeof opts.name === 'string' ? opts.name : undefined, assistants: names(opts.assistants), planner: opts.planner !== false, memory: opts.memory === false ? '' : typeof opts.memory === 'string' ? opts.memory : undefined, docs: !!opts.docs, git: opts.git } },
    { onLog: (level, msg) => { if (!opts.json) console.log(`${{ warn: c.y('!'), error: c.r('✖'), success: c.g('✔') }[level] || c.d('·')} ${msg}`); } });
  out(r, () => { const rel = path.relative(process.cwd(), r.root); console.log(`  ${rel ? `${c.c(`cd ${/\s/.test(rel) ? `"${rel}"` : rel}`)} y ` : ''}${c.c('neco')} para abrir el dashboard`); });
}

/** Abre el dashboard de todos los proyectos. Si ya está abierto, se usa ese: un solo proceso para todos. */
async function openDashboard(root, opts) {
  const port = opts.port ? Number(opts.port) : DEFAULT_PORT;
  const host = opts.host || '127.0.0.1';
  const running = await ping(port, host);
  if (running && !running.single && running.version === VERSION && running.home === necoHome()) {
    if (root) projects.register(root, { opened: true, name: loadManifest(root).name });
    const url = `http://${host}:${port}${root ? projectPath(root) : '/'}`;
    console.log(`Necodemicon ya está abierto → ${c.c(url)}`);
    if (opts.open !== false) ops.openUrl(url);
    return undefined;
  }
  await startServer({ root, port, fallback: !opts.port, host, open: opts.open !== false, allowedOrigin: opts['allowed-origin'] });
  keepAlive();
  return new Promise(() => {}); // mantener vivo
}

/**
 * `neco start [carpeta]`: el dashboard solo de un proyecto, en su propio proceso. Si ya hay uno abierto para ese
 * proyecto (en los puertos de `neco start`), se abre ese.
 */
async function startProject(dir, opts) {
  const from = path.resolve(dir || '.');
  if (!fs.existsSync(from)) throw new NecoError(`No existe la carpeta ${from}`);
  const root = findProjectRoot(from);
  if (!root) throw new NecoError(`${dir ? from : 'Esta carpeta'} no es un proyecto de Necodemicon. Créalo con \`neco init${dir ? ` ${dir}` : ''}\` o abre todos con \`neco dashboard\``);
  const host = opts.host || '127.0.0.1', id = projects.projectId(root);
  for (let port = START_PORT; port <= START_PORT + 10 && !opts.port; port++) {
    const running = await ping(port, host);
    if (running?.single !== id || running.version !== VERSION || running.home !== necoHome()) continue;
    const url = `http://${host}:${port}${projectPath(root)}`;
    console.log(`El dashboard de ${projects.projectName(root)} ya está abierto → ${c.c(url)}`);
    if (opts.open !== false) ops.openUrl(url);
    return undefined;
  }
  await startServer({ root, single: true, port: opts.port ? Number(opts.port) : START_PORT, fallback: !opts.port, host, open: opts.open !== false, allowedOrigin: opts['allowed-origin'] });
  keepAlive();
  return new Promise(() => {}); // mantener vivo
}

/** Abre el asistente sobre un ticket en esta terminal y registra la sesión en el ticket al salir. */
async function workOn(root, ws, o, opts, out) {
  const { session, inv, env } = await startSession(root, ws, { ...o, dryRun: !!opts['dry-run'] });
  if (opts['dry-run']) { out(inv, () => console.log(`${shellLine(inv)}   ${c.d(`(en ${inv.cwd})`)}`)); return; }
  console.log(`${c.g('✔')} ${session.issue} en curso · sesión ${session.id}${session.branch ? ` · branch ${c.c(session.branch)}${session.worktree ? ' (worktree)' : ''}` : ''}${session.resume ? c.d(` · reanudar con ${session.resume}`) : ''}`);
  // Ctrl+C va al asistente: aquí se ignora para poder registrar el final de la sesión.
  const ignore = () => {};
  process.on('SIGINT', ignore);
  let code = 1;
  try { code = runInvocation(inv, env); } finally { process.off('SIGINT', ignore); }
  const s = await endSession(root, session.id, { code });
  console.log(`${c.g('✔')} Registrado en ${s.issue}: ${s.minutes} min, ${s.commits.length} commits${s.usage ? ` · ${usageLine(s.usage)}` : ''}`);
  for (const p of s.prs || []) console.log(`  PR ${p.repo}: ${p.url || p.note}`);
  process.exitCode = code;
}

/* ---------- neco create: apps nuevas desde plantillas ---------- */

/** neco init -i: pregunta los ajustes iniciales y crea el proyecto con ellos. */
async function initInteractive(rest, opts) {
  if (!process.stdin.isTTY) throw new NecoError('neco init -i hace preguntas: ejecútalo en una terminal. Sin preguntas: neco init <nombre>.');
  const name = rest[0] || (typeof opts.name === 'string' ? opts.name : undefined);
  const folder = typeof opts.folder === 'string' ? opts.folder : name ? undefined : (listDir(process.cwd()).length ? undefined : '.');
  const w = await initWizard({ name: name || (folder === '.' ? path.basename(process.cwd()) : undefined), folder, git: true }, { installed: (id) => !!assistantPath(id) });
  if (!w) { console.log(c.d('Cancelado: no se ha creado nada.')); return; }
  const root = path.resolve(w.folder);
  if (projects.kindOf(root) === 'project') throw new NecoError(`${root} ya es un proyecto de Necodemicon. Ábrelo con \`neco\`.`);
  console.log();
  const r = await projects.createProject({
    dir: root, name: w.name, assistants: w.assistants, planner: w.planner, memory: w.memory, docs: w.docs, permissions: w.permissions, remote: w.remote, git: w.git,
  }, { onLog: (level, msg) => console.log(`${{ warn: c.y('!'), error: c.r('✖'), success: c.g('✔') }[level] || c.d('·')} ${msg}`) });
  const rel = path.relative(process.cwd(), r.root);
  console.log(`  ${rel ? `${c.c(`cd ${/\s/.test(rel) ? `"${rel}"` : rel}`)} y ` : ''}${c.c('neco')} para abrir el dashboard`);
}

async function createCommand(rest, opts, out) {
  const [first, second, ...pairs] = rest;
  const from = typeof opts.from === 'string' ? opts.from : undefined;
  if (!first || first === 'list') {
    const apps = listApps({ from });
    out(apps.map(({ dir, template, ...a }) => a), (l) => {
      if (!l.length) console.log(c.d('No hay plantillas de app. Añade un marketplace que las tenga: neco marketplace add <ruta> --global'));
      for (const a of l) console.log(`  ${c.b(a.name.padEnd(22))} ${c.d(String(a.source).padEnd(12).slice(0, 40))} ${phrase(a.description).slice(0, 90)}`);
      for (const w of apps.warnings) console.log(c.y('! ' + w));
      if (l.length) console.log(c.d('\n  neco create show <plantilla>  ·  neco create <plantilla> <carpeta> nombre=valor…'));
    });
    return;
  }
  if (first === 'show') {
    const a = getApp(second, { from });
    out({ ...a, dir: undefined, template: undefined }, () => {
      console.log(`${c.b(a.name)}  ${c.d(a.source)}\n${phrase(a.description)}`);
      if (a.stack.length) console.log(`${c.b('Stack')} ${a.stack.join(', ')}`);
      if (a.origin) console.log(`${c.b('Origen')} ${a.origin}`);
      if (a.components.length) console.log(`${c.b('Componentes')} ${a.components.join(', ')}`);
      console.log(c.b('Variables'));
      for (const v of a.variables) console.log(`  ${v.name.padEnd(16)} ${v.required ? c.y('obligatoria') : c.d('opcional   ')} ${phrase(v.description) || ''}${v.default != null ? c.d(` [${v.default}]`) : ''}`);
      if (a.after.length) console.log(`${c.b('Después')} ${a.after.join(' && ')}`);
      if (a.notes) console.log('\n' + phrase(a.notes.trim()));
    });
    return;
  }
  const dest = second;
  if (!dest) throw new NecoError('Uso: neco create <plantilla> <carpeta> [variable=valor…]');
  const app = getApp(first, { from });
  const given = {};
  for (const p of [...pairs, ...(opts.var || [])]) {
    const m = /^([a-zA-Z_]\w*)=(.*)$/s.exec(p);
    if (!m) throw new NecoError(`«${p}» no es variable=valor`);
    given[m[1]] = m[2];
  }
  // Lo que falte se pregunta si hay terminal (con --yes se usan los valores por defecto).
  if (process.stdin.isTTY && !opts.yes && !opts.json) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      for (const v of app.variables) {
        if (given[v.name] != null) continue;
        const { vars } = resolveVars(app, given, { folder: dest });
        const def = vars[v.name] ?? '';
        const ans = (await rl.question(`${c.b(v.name)}${phrase(v.description) ? c.d(' · ' + phrase(v.description)) : ''}${def ? c.d(` [${def}]`) : ''}: `)).trim();
        if (ans) given[v.name] = ans; else if (!def && v.required) throw new NecoError(`${v.name} es obligatoria`);
      }
    } finally { rl.close(); }
  }
  const r = createApp(app, dest, given, { force: !!opts.force, dryRun: !!opts['dry-run'] });
  const rel = path.relative(process.cwd(), r.dest) || '.';
  if (opts['dry-run']) { out(r.files, (l) => { l.forEach((f) => console.log('  ' + f)); console.log(c.d(`${l.length} archivos (no se ha escrito nada)`)); }); return; }
  // Con --json solo sale el resultado en JSON (los comandos que se ejecuten no escriben en stdout).
  const log = opts.json ? () => {} : console.log;
  log(`${c.g('✔')} App ${c.b(r.vars.nombre || path.basename(r.dest))} creada en ${rel} desde ${c.b(app.name)} (${r.files.length} archivos)`);
  const sh = (cmd) => spawnSync(cmd, { cwd: r.dest, stdio: opts.json ? ['ignore', 'ignore', 'inherit'] : 'inherit', shell: true }).status === 0;
  if (opts.git && !exists(path.join(r.dest, '.git'))) {
    if (sh('git init -q') && sh('git add -A') && sh('git commit -q -m "Proyecto creado con neco create ' + app.name + '"')) log(`${c.g('✔')} Repositorio git con el primer commit`);
  }
  if (opts.neco && !findProjectRoot(r.dest)) {
    await projects.createProject({ dir: r.dest, name: r.vars.nombre || path.basename(r.dest), git: false });
    log(`${c.g('✔')} Proyecto de Necodemicon creado en ${rel}: ábrelo con neco`);
  }
  if (opts.install) {
    for (const cmd of app.after) { log(c.d('$ ' + cmd)); if (!sh(cmd)) throw new NecoError(`Falló «${cmd}»`); }
  } else if (app.after.length) log(`  Siguiente: ${c.c(['cd ' + rel, ...app.after].join(' && '))}`);
  if (app.notes) log(c.d(app.notes.trim().split('\n').map((l) => '  ' + l).join('\n')));
  if (opts.json) out({ app: app.name, dest: r.dest, files: r.files, vars: r.vars, after: app.after }, () => {});
}

/* ---------- summon ---------- */
/** `neco summon .` y `neco summon <repositorio> [carpeta]`: el proyecto entero desde su manifiesto. */
async function summonProject({ source, dir, flags }) {
  const R = await import('./recreate.js'), yes = flags.includes('--yes') || flags.includes('-y');
  const onLog = (level, msg) => console.log(`${{ warn: c.y('!'), error: c.r('✖'), stderr: c.r('✖'), success: c.g('✔') }[level] || c.d('·')} ${msg}`);
  const to = source && !dir ? repoName(source).replace(/[-_.]?(manifest|manifiesto)$/i, '') || repoName(source) : dir;
  const r = await R.recreate({ source, dir: to }, { onLog });
  const rel = path.relative(process.cwd(), r.root), bye = () => console.log(`  ${rel ? `${c.c(`cd ${/\s/.test(rel) ? `"${rel}"` : rel}`)} y ` : ''}${c.c('neco')} para abrir el dashboard`);
  const need = await R.missing(r.root), can = need.filter((x) => x.install && !x.optional);
  if (need.length) {
    console.log(`\n${c.b('Falta en este ordenador')}`);
    for (const x of need) console.log(`  ${x.install ? c.y('•') : c.d('•')} ${c.b(x.name.padEnd(22))} ${c.d(`${x.text}${x.optional ? ' (opcional)' : ''}${x.kind === 'secret' ? `: neco secrets set ${x.id}` : ''}`)}`);
  }
  if (can.length && !flags.includes('--no-install')) {
    let go = yes;
    if (!yes && process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      go = !/^n/i.test((await rl.question(`\n¿Instalar ahora ${can.map((x) => x.name).join(', ')}? [S/n] `)).trim());
      rl.close();
    }
    if (go) {
      const done = await R.installMissing(r.root, null, (level, line) => (/^── /.test(line) ? console.log(c.b(line)) : console.log(level === 'stderr' ? c.d(line) : line)));
      if (!done.ok) { console.error(`${c.r('✖')} ${done.error}`); process.exitCode = 1; }
    } else console.log(c.d(`\n  Para instalarlo: neco summon . --yes`));
  }
  if (r.warnings.length) console.log(c.d('\n  Cuando lo de los avisos esté resuelto, repítelo dentro del proyecto con neco summon . : solo hace lo que falte'));
  bye();
}
function summonHelp() {
  console.log(`${c.b('neco summon')} <qué> [nombre] [carpeta]   Invoca cualquier cosa de Necodemicon\n`);
  for (const [w, a, d] of SUMMONABLE) console.log(`  ${c.b(w.padEnd(34))} ${c.d(a.padEnd(24))} ${d}`);
  console.log(c.d('\n  Ejemplos: neco summon .  ·  neco summon planner .  ·  neco summon app api-node apps/api  ·  neco summon service postgres redis  ·  neco summon doc rfc "Pagos"'));
}
async function summonFallback(what, rest) {
  if (ASSISTANT_IDS.includes(what)) return main(['run', what, ...rest]);
  const root = findProjectRoot();
  if (root && services.serviceCatalog(root).some((s) => s.name === what)) return main(['service', 'up', what, ...rest]);
  // El nombre de una pieza del catálogo, de un script o de un agente.
  if (root) {
    const piece = catalogo.overview(root).pieces.find((p) => p.name === what);
    if (piece) return main(piece.kind === 'app' ? ['create', what, ...(rest.length ? rest : ['.'])] : piece.kind === 'document' ? ['catalog', 'doc', what, ...rest] : ['catalog', 'use', what, ...rest]);
    const d = scripts.listScripts(root);
    if ([...d.custom, ...d.places.flatMap((p) => p.groups.flatMap((g) => g.list))].some((s) => s.name === what)) return main(['scripts', 'run', what, ...rest]);
    if (resolveResources(root, loadManifest(root)).resources.agents.some((a) => a.name === what)) return main(['agent', 'run', what, ...rest]);
  }
  throw new NecoError(`No sé invocar «${what}». Mira las opciones con \`neco summon\`.`);
}

/* ---------- secretos ---------- */
async function readSecretValue(name) {
  if (!process.stdin.isTTY) { let d = ''; for await (const ch of process.stdin) d += ch; return d.replace(/\r?\n$/, ''); }
  // Lectura sin eco para que el valor no quede en pantalla ni en el historial.
  process.stdout.write(`Valor de ${name}: `);
  return new Promise((resolve) => {
    const stdin = process.stdin; let v = '';
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    const on = (ch) => {
      for (const k of ch) {
        if (k === '\r' || k === '\n') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', on); process.stdout.write('\n'); return resolve(v); }
        if (k === '\u0003') { stdin.setRawMode(false); process.stdout.write('\n'); process.exit(130); }
        if (k === '\u007f' || k === '\b') v = v.slice(0, -1); else v += k;
      }
    };
    stdin.on('data', on);
  });
}

/** neco activity: lo que apuntan los hooks de los asistentes y quién ha escrito el código. */
/** `neco me`: lo de la persona que usa este ordenador. Las contraseñas no están aquí: solo se abren en el dashboard. */
async function meCmd([sub, ...rest], opts, out) {
  const M = await import('./me.js');
  if (!sub || sub === 'show') { const text = M.forAssistant(); return out({ me: M.getMe(), memory: M.personalMemory() }, () => console.log(text || c.d('La memoria personal está desactivada para la IA (neco me share on)'))); }
  if (sub === 'remember') {
    const text = rest.join(' ').trim();
    if (!text) throw new NecoError(`Uso: neco me remember "frase" [--kind ${Object.keys(M.KINDS).join('|')}]`);
    const it = M.remember({ text, kind: opts.kind, by: process.env.NECO_ASSISTANT || 'CLI' });
    return out(it, () => console.log(it.known ? c.d('Ya lo sabía') : `${c.g('✔')} Apuntado en tu memoria personal (${it.id})`));
  }
  if (sub === 'forget') { if (!rest.length) throw new NecoError('Uso: neco me forget <id>…'); const r = M.forget(rest); return out(r, () => console.log(`${c.g('✔')} Olvidado`)); }
  if (sub === 'set') {
    const [k, ...v] = rest;
    if (!M.FIELDS.some((f) => f.id === k)) throw new NecoError(`Uso: neco me set <${M.FIELDS.map((f) => f.id).join('|')}> "texto"`);
    return out(M.saveMe({ [k]: v.join(' ') }), () => console.log(`${c.g('✔')} Guardado`));
  }
  if (sub === 'share' || sub === 'learn') {
    if (!['on', 'off'].includes(rest[0])) throw new NecoError(`Uso: neco me ${sub} on|off`);
    return out(M.memorySettings({ [sub]: rest[0] === 'on' }), () => console.log(`${c.g('✔')} La IA ${rest[0] === 'on' ? 'puede' : 'no puede'} ${sub === 'share' ? 'leer tu memoria personal' : 'apuntar cosas en ella'}`));
  }
  throw new NecoError('Uso: neco me [show] | set <campo> "texto" | remember "frase" [--kind k] | forget <id> | share on|off | learn on|off');
}

async function activityCmd(root, [sub = 'log'], opts, out) {
  const A = await import('./activity.js');
  const days = Number(opts.days) || undefined;
  const hm = (iso) => new Date(iso).toLocaleString('es', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  switch (sub) {
    case 'log': {
      const r = A.readActivity(root, { days: days || 1, assistant: opts.assistant, limit: Number(opts.limit) || 40 });
      return out(r, (x) => {
        if (!x.items.length) { console.log(c.d('  Sin actividad. Los asistentes la apuntan al trabajar (neco activity on).')); return; }
        for (const e of x.items.slice().reverse()) console.log(`  ${c.d(hm(e.at))}  ${c.b(e.assistant.padEnd(9))} ${e.event === 'tool' ? `${e.tool}${e.target ? ` ${c.c(e.target)}` : ''}` : `${e.event}${e.text ? ` ${c.d(e.text)}` : ''}`}`);
      });
    }
    case 'live': {
      const s = A.liveSessions(root);
      return out(s, (list) => {
        if (!list.length) { console.log(c.d('  Ningún asistente trabajando ahora.')); return; }
        const state = { working: c.g('trabajando'), waiting: c.y('te espera  '), idle: c.d('en pausa   ') };
        for (const x of list) console.log(`  ${state[x.state]}  ${c.b(x.assistant.padEnd(9))} ${x.state === 'waiting' ? x.text || '' : x.tool ? `${x.tool} ${c.c(x.target || '')}` : ''}`);
      });
    }
    case 'code': {
      const { codeAttribution } = await import('./attribution.js');
      const a = await codeAttribution(root, { days: days || 90 });
      return out(a, (x) => {
        const t = x.total;
        const pct = t.added ? Math.round((t.ai / t.added) * 100) : 0;
        console.log(`  Últimos ${x.days} días · ${t.commits} ${t.commits === 1 ? 'commit' : 'commits'} en ${x.repos.join(', ')}`);
        console.log(`  IA ${c.b(String(t.ai))} líneas (${pct} %) · personas ${c.b(String(t.human))} · ${t.exact ? c.g('exacto con Git AI') : c.y('estimado por commits enteros')}`);
        for (const [id, v] of Object.entries(x.byAssistant).sort((p, q) => q[1].lines - p[1].lines)) console.log(`    ${id.padEnd(10)} ${String(v.lines).padStart(7)} líneas  ${c.d(Object.keys(v.models).join(', '))}`);
      });
    }
    case 'on': case 'off':
      updateRaw(root, ROOT_WS, (m) => { if (sub === 'on') delete m.activity; else m.activity = false; });
      install(root, ROOT_WS);
      console.log(`${c.g('✔')} Hooks de actividad ${sub === 'on' ? 'puestos' : 'quitados'} en los asistentes del proyecto`);
      return;
    default: throw new NecoError('Uso: neco activity [log | live | code | on | off]');
  }
}

/** neco mcp remote: el acceso remoto al MCP desde la terminal (útil en un servidor sin dashboard). */
async function mcpRemoteCmd(root, [sub = 'status', arg], opts, out) {
  const R = await import('./mcp-remote.js');
  const mode = opts.write ? 'write' : 'read';
  const findPending = (code) => {
    const want = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const p = R.readState().pending.find((x) => x.status === 'pending' && x.code.replace('-', '') === want);
    if (!p) throw new NecoError(`No hay ninguna solicitud pendiente con el código ${code || '(falta)'}`);
    return p;
  };
  const show = () => {
    const i = R.remoteInfo(root);
    out(i, (x) => {
      console.log(`  Acceso remoto  ${x.enabled ? c.g('encendido') : c.d('apagado')}  ${c.d(`puerto ${x.port}`)}${x.publicUrl ? `  ${c.c(x.publicUrl)}` : c.d('  sin URL pública')}`);
      if (!x.shared) { console.log(c.d('  Este proyecto no está compartido: neco mcp remote on')); return; }
      console.log(`  Este proyecto  ${c.c(x.shared.url)}  ${x.shared.mode === 'write' ? c.y('lee y cambia') : c.d('solo lee')}`);
      for (const p of x.pending) console.log(`  ${c.y('!')} ${c.b(p.client)} pide entrar (vuelve a ${p.redirectHost}). Código ${c.b(p.code)} → neco mcp remote approve ${p.code}`);
      const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
      console.log(c.d(`  ${n(x.grants.length, 'conexión aprobada', 'conexiones aprobadas')} · ${n(x.tokens.length, 'token personal', 'tokens personales')}`));
    });
  };
  switch (sub) {
    case 'status': return show();
    case 'on':
      R.configure({ enabled: true, ...(opts.port ? { port: opts.port } : {}), ...(opts.url !== undefined ? { publicUrl: opts.url === true ? '' : opts.url } : {}) });
      R.shareProject(root, { mode });
      console.log(`${c.g('✔')} Acceso remoto encendido. La puerta se abre con el dashboard o con \`neco mcp remote serve\`.`);
      return show();
    case 'off': R.configure({ enabled: false }); console.log(`${c.g('✔')} Acceso remoto apagado`); return;
    case 'approve': { const p = findPending(arg); R.approve(p.id, { mode }); console.log(`${c.g('✔')} ${p.client_name} ya puede entrar (${mode === 'write' ? 'lee y cambia' : 'solo lee'})`); return; }
    case 'reject': { const p = findPending(arg); R.reject(p.id); console.log(`${c.g('✔')} Solicitud de ${p.client_name} rechazada`); return; }
    case 'token': {
      const t = R.createToken(root, { name: arg || 'Token', mode });
      console.log(`${c.g('✔')} Token «${t.name}» (${mode === 'write' ? 'lee y cambia' : 'solo lee'}). Cópialo ahora, no se vuelve a enseñar:\n\n  ${t.token}\n`);
      return;
    }
    case 'serve': {
      R.configure({ enabled: true });
      if (!R.remoteInfo(root).shared) R.shareProject(root, { mode: 'read' });
      const r = await R.syncGateway();
      console.log(`Puerta del MCP en ${c.c(`http://127.0.0.1:${r.port}`)}  (Ctrl+C para salir)`);
      show();
      // Avisa de las solicitudes nuevas, que se aprueban desde otra terminal o desde el dashboard.
      const told = new Set();
      setInterval(() => {
        for (const p of R.readState().pending) if (p.status === 'pending' && !told.has(p.id)) { told.add(p.id); console.log(`${c.y('!')} ${c.b(p.client_name)} pide entrar. Código ${c.b(p.code)} → neco mcp remote approve ${p.code}`); }
      }, 2000);
      for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { void R.stopGateway(); process.exit(0); });
      return new Promise(() => {});
    }
    default: throw new NecoError('Uso: neco mcp remote [status | on | off | serve | approve <código> | reject <código> | token "nombre"]');
  }
}

/** neco mcp log: las llamadas que han hecho las IA a través del MCP de Necodemicon. */
async function mcpLogCmd(root, args, opts, out) {
  const log = await import('./mcp-log.js');
  if (opts.clear) {
    const n = log.removeEntries(root, opts.before ? { before: String(opts.before) } : { all: true });
    console.log(`${c.g('✔')} ${n} ${n === 1 ? 'llamada borrada' : 'llamadas borradas'} del registro`);
    return;
  }
  const r = log.query(root, { q: args.join(' '), tool: opts.tool, client: opts.client, status: opts.errors ? 'error' : undefined, limit: Number(opts.limit) || 50 });
  out(r, (x) => {
    if (!x.items.length) { console.log(c.d('Sin llamadas registradas. Las IA las hacen a través de `neco mcp serve`.')); return; }
    // Lo más antiguo arriba y lo último justo encima del prompt, como un log.
    for (const e of x.items.slice().reverse()) {
      const when = e.at.replace('T', ' ').slice(0, 19);
      console.log(`  ${c.d(when)}  ${e.ok ? c.g('OK ') : c.r('ERR')}  ${c.b(String(e.client?.name || '?').padEnd(12))} ${e.tool.padEnd(24)} ${c.d(`${e.ms} ms`)}${e.error ? `  ${c.r(e.error)}` : ''}`);
    }
    console.log(c.d(`  ${x.total} ${x.total === 1 ? 'llamada' : 'llamadas'}${x.errors ? `, ${x.errors} con error` : ''}${x.total > x.items.length ? ` (se ven las ${x.items.length} últimas; --limit N para más)` : ''}`));
  });
}

async function secretsCmd(root, [sub = 'list', name, value], opts, out) {
  const global = !!opts.global;
  switch (sub) {
    case 'list': case 'ls': {
      const l = secrets.listSecrets(root);
      out(l, () => {
        if (!l.length) console.log(c.d('Sin secretos. Guarda uno con: neco secrets set NOMBRE'));
        for (const x of l) console.log(`  ${c.b(x.name.padEnd(28))} ${c.d(x.scope.padEnd(8))} ${c.d((x.updated || '').slice(0, 10))} ${x.description}`);
      });
      return;
    }
    case 'set': case 'add': {
      if (!name) throw new NecoError('Uso: neco secrets set NOMBRE [valor] [--global] [--description D]  (sin valor lo pide sin mostrarlo)');
      const v = value ?? await readSecretValue(name);
      const r = secrets.setSecret(root, name, v, { global, description: typeof opts.description === 'string' ? opts.description : undefined });
      console.log(`${c.g('✔')} Secreto ${c.b(r.name)} guardado ${r.backend ? `en ${secrets.BACKENDS[r.backend].name}` : `en este ordenador (${r.scope === 'global' ? 'para todos tus proyectos' : 'solo este proyecto'})`}. Úsalo como ${c.c(`{{secret:${r.name}}}`)}`);
      return;
    }
    case 'remove': case 'rm': secrets.removeSecret(root, name, { global }); console.log(`${c.g('✔')} Secreto ${name} eliminado`); return;
    case 'scan': {
      const cwd = process.cwd();
      const hits = secrets.scan(root, cwd, { staged: !!opts.staged, files: [name, value].filter(Boolean) });
      out(hits, () => {
        if (!hits.length) { console.log(`${c.g('✔')} Sin secretos a la vista`); return; }
        console.error(c.r(`✖ Posibles secretos (${hits.length}). Guárdalos con \`neco secrets set\` y usa {{secret:NOMBRE}} o variables de entorno:`));
        for (const h of hits) console.error(`  ${h.file}${h.line ? ':' + h.line : ''}  ${h.kind}`);
        if (opts.staged) console.error(c.d('  Si es un falso positivo: git commit --no-verify'));
      });
      if (hits.length) process.exitCode = 1;
      return;
    }
    case 'hook': case 'protect': {
      // Protege el repo del proyecto y los de sus apps: pre-commit + .gitignore.
      const dirs = [root, ...allRepoDirs(root)];
      for (const d of [...new Set(dirs)]) {
        try { const r = secrets.installGitHook(d); console.log(`${r.changed ? c.g('✔') : c.d('·')} ${path.relative(root, r.file) || r.file}${r.changed ? '' : ' (ya estaba)'}`); }
        catch (e) { console.log(c.d(`· ${path.relative(root, d) || '.'}: ${e.message}`)); }
      }
      return;
    }
    case 'where': case 'backend': {
      const st = secrets.backendStatus(root);
      out(st, () => { console.log(`  ${c.b(st.name)}  ${(st.ok ? c.g : c.y)(st.message)}`); if (st.publicKey) console.log(c.d(`  Tu clave pública age: ${st.publicKey}`)); });
      return;
    }
    case 'use': {
      if (!name) throw new NecoError(`Uso: neco secrets use <${Object.keys(secrets.BACKENDS).join('|')}> [--migrate] [--file F] [--prefix P] [--projectId I --env E] [--addr A --mount M --path P]`);
      const cfg = { backend: name, ...Object.fromEntries(['file', 'prefix', 'projectId', 'env', 'path', 'addr', 'mount'].filter((k) => opts[k]).map((k) => [k, opts[k]])) };
      const r = secrets.switchBackend(root, cfg, { migrate: !!opts.migrate });
      console.log(`${c.g('✔')} Los secretos del proyecto se guardan en ${secrets.BACKENDS[name].name}${r.moved ? ` (${r.moved} copiados)` : ''}`);
      return;
    }
    default: throw new NecoError('Uso: neco secrets list | set NOMBRE [valor] | rm NOMBRE | exec [--only A,B] -- cmd | scan [--staged] | protect | where | use <almacén> [--migrate]  (--global para los compartidos)');
  }
}

/* ---------- servicios ---------- */
async function serviceCmd(project, [sub = 'list', ...names], opts, out) {
  // --global: los servicios de este ordenador, que comparten todos los proyectos (en ~/.necodemicon/services).
  const root = opts.global ? services.GLOBAL : project;
  if (sub === 'new' && opts.global) throw new NecoError('Un servicio propio es de un proyecto: neco service new <nombre>, sin --global');
  switch (sub) {
    case 'catalog': {
      const l = services.serviceCatalog(root);
      out(l, () => { for (const s of l) console.log(`  ${c.b(s.name.padEnd(16))} ${c.d(String(s.image || `${Object.keys(s.compose?.services || {}).length} contenedores`).padEnd(34))} ${phrase(s.description || '')}`); console.log(c.d('\n  neco summon service <nombre…>')); });
      return;
    }
    case 'list': case 'status': case 'ls': {
      const l = opts.global ? services.servicesStatus(root) : services.allServicesStatus(root);
      out(l, () => {
        if (!l.length) console.log(c.d('Sin servicios. Mira el catálogo con: neco service catalog'));
        for (const s of l) console.log(`  ${c.b(s.name.padEnd(16))} ${(s.state === 'running' ? c.g : c.d)(String(s.state).padEnd(10))} ${c.d((s.ports || []).join(' '))}  ${s.scope !== 'project' ? c.d(`${s.scope === 'global' ? 'global' : 'privado'}  `) : ''}${s.connection || ''}`);
      });
      return;
    }
    case 'add': { const r = services.addServices(root, names, { secret: opts.private }); console.log(`${c.g('✔')} ${r.services.join(', ')} → ${opts.global ? r.file : path.relative(root, opts.private && r.private ? r.private : r.file)}`); return; }
    case 'share': case 'unshare': {
      if (opts.global || !names.length) throw new NecoError(`Uso: neco service ${sub} <servicio…>`);
      for (const n of names) { services.shareService(root, n, sub === 'share'); console.log(`${c.g('✔')} ${n} ${sub === 'share' ? 'es ahora común: está en el manifiesto y le saldrá al equipo' : 'es ahora privado: solo está en este ordenador'}`); }
      return;
    }
    case 'install': {
      const need = opts.global ? [] : await services.pendingServices(root);
      if (!need.length) { console.log(`${c.g('✔')} No falta ningún servicio común del proyecto`); return; }
      console.log(`Faltan: ${need.join(', ')}`);
      return serviceCmd(project, ['up', ...need], opts, out);
    }
    case 'remove': case 'rm': {
      for (const n of names) { services.compose(root, ['rm', '-sf', ...services.expand(root, [n])]); services.removeService(root, n); console.log(`${c.g('✔')} ${n} quitado (los datos siguen en su volumen)`); }
      return;
    }
    case 'new': {
      const s = services.createOwn(root, { name: names[0], from: opts.from, dockerfile: !!opts.dockerfile });
      console.log(`${c.g('✔')} ${s.file}${s.dockerfile ? ' y su Dockerfile' : ''}. Arráncalo desde Servicios o con: docker compose -f ${s.file} up -d`);
      return;
    }
    case 'up': case 'start': {
      if (names.length) services.addServices(root, names, { secret: opts.private || (!opts.global && names.every((n) => services.privateServices(root).includes(n))) });
      else services.writeCompose(root);
      const missing = services.servicesSecrets(root).filter((n) => !secrets.listSecrets(opts.global ? null : root).some((x) => x.name === n));
      if (missing.length) console.log(c.y(`! Sin secreto, se usa el valor de desarrollo: ${missing.join(', ')}  (neco secrets set NOMBRE)`));
      const r = services.compose(root, ['up', '-d', ...services.expand(root, names)]);
      if (!r.ok) process.exitCode = r.code || 1;
      else console.log(`${c.g('✔')} Servicios arrancados. Estado: neco service list`);
      return;
    }
    case 'down': case 'stop': { const r = services.compose(root, [names.length ? 'stop' : 'down', ...services.expand(root, names)]); if (!r.ok) process.exitCode = r.code || 1; return; }
    case 'logs': { services.compose(root, ['logs', '--tail', '200', ...(opts.follow ? ['-f'] : []), ...services.expand(root, names)]); return; }
    default: throw new NecoError('Uso: neco service catalog | list | add|up|down|remove <servicio…> [--private] | install | share|unshare <servicio…> | logs [servicio] | new <nombre> [--from servicio] [--dockerfile]  (--global: los de este ordenador, para todos tus proyectos)');
  }
}
