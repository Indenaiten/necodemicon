import fs from 'node:fs';
import path from 'node:path';
import { applyRuntimes } from './runtimes.js';
import { writeText, readText, exists, isInside, walk, git, sha1 } from './util.js';
import { describe as describeComponent, agentsSection as componentsSection } from './components.js';
import { configName, ensureGitignore, loadManifest, plannerDir, runtimeDir, wsLabel } from './manifest.js';
import { resolveResources } from './resources.js';
import { ASSISTANTS } from './assistants.js';
import { agentsSection as servicesSection } from './services.js';
import { getSystem, store as memStore, decisionStore, prepareMemory } from './memory/index.js';
import { isFlat, repoHome, syncRepos } from './repos.js';
import { resolvePermissions } from './permissions.js';

const TRACK = '.neco-generated.json';

/**
 * Genera el runtime de un workspace para todos los asistentes activos.
 * onLog(level, msg) recibe el progreso (se usa también para SSE en la consola).
 */
export function install(root, ws, { onLog = () => {}, skipRepos = false, dryRun = false, keepEdited = false, plan = false } = {}) {
  // plan: solo calcula qué cambiaría, sin tocar nada (ni memoria, ni repos, ni enlaces). Lo usan el doctor y --dry-run.
  if (plan) { dryRun = true; skipRepos = true; }
  const log = (msg, level = 'info') => onLog(level, msg);
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  log(`Workspace ${wsLabel(ws)} → ${path.relative(root, rt).split(path.sep).join('/') || '.'}`);
  if (!plan) ensureGitignore(root, m);

  const { resources, templates, memory } = resolveResources(root, m, { onWarn: (w) => log(w, 'warn') });
  if (!dryRun) { fs.mkdirSync(rt, { recursive: true }); if (applyRuntimes(root)) log('mise.toml: las versiones que pide el proyecto'); }

  // Lo generado se acumula aquí (ruta → contenido) y al final solo se escribe lo que ha cambiado.
  const pending = new Map();
  const written = new Set();
  const ctx = {
    root, rt, m, resources, templates,
    up: posixRel(rt, root), // del runtime a la carpeta del proyecto («../..»)
    warn: (w) => log(w, 'warn'),
    write(rel, content) {
      written.add(rel);
      pending.set(rel, Buffer.from(content, 'utf8'));
    },
    copyDir(src, rel) {
      for (const f of walk(src)) { written.add(`${rel}/${f}`); pending.set(`${rel}/${f}`, fs.readFileSync(path.join(src, f))); }
    },
    memories: [],
    perms: resolvePermissions(m.permissions, (w) => log(w, 'warn')),
  };

  // Memoria: inicializa el almacén y lo enlaza dentro del runtime
  for (const cfg of memory) {
    const st = memStore(root, cfg);
    let sys;
    try { sys = getSystem(cfg.system); } catch (e) { log(e.message, 'error'); continue; }
    if (!plan && !dryRun) prepareMemory(root, st);
    const { rel, external } = linkMemory(root, rt, st, log, dryRun);
    ctx.memories.push({ store: st, sys, rel, external, absDir: st.dir, instructions: sys.instructions(st, rel), prompts: sys.prompts(st, rel), mcps: sys.mcps ? sys.mcps(st, rel) : [] });
    log(`Memoria ${st.name} (${sys.name}) → ${rel}`);
  }

  if (!skipRepos && m.repos?.length) syncRepos(root, m, rt, { log, dryRun });

  // Lo editado a mano en el runtime se guarda antes de regenerarlo.
  const edited = driftFiles(rt);
  if (edited.length && !dryRun && !keepEdited) {
    const backup = path.join(rt, '.neco-backup', new Date().toISOString().replace(/[:.]/g, '-'));
    for (const f of edited) { fs.mkdirSync(path.dirname(path.join(backup, f)), { recursive: true }); fs.copyFileSync(path.join(rt, f), path.join(backup, f)); }
    log(`${edited.length} ficheros generados se habían editado a mano (${edited.slice(0, 5).join(', ')}${edited.length > 5 ? '…' : ''}). Copia en ${path.relative(root, backup)}; para conservar los cambios, llévalos a ${configName(root)}/.`, 'warn');
  }

  ctx.components = resources.components.filter((c) => !c.missing).map(describeComponent);
  for (const c of resources.components.filter((x) => !x.missing)) ctx.copyDir(c.dir, `components/${c.name}`);

  ctx.write('AGENTS.md', buildAgentsMd(ctx));
  for (const id of m.assistants) {
    const a = ASSISTANTS[id];
    log(`Generando ${a.name}…`);
    a.generate(ctx);
  }

  // Solo se escribe lo nuevo o cambiado. Con --keep-edited no se pisan los editados a mano.
  const prevTrack = readTrack(rt);
  const changes = { added: [], updated: [], unchanged: [], removed: [], kept: [] };
  const track = {};
  for (const [rel, buf] of [...pending].sort(([a], [b]) => a.localeCompare(b))) {
    const abs = path.join(rt, rel);
    const hash = sha1(buf);
    let cur = null;
    try { cur = sha1(fs.readFileSync(abs)); } catch { /* no existe */ }
    if (keepEdited && edited.includes(rel)) { changes.kept.push(rel); track[rel] = prevTrack[rel] ?? null; continue; }
    track[rel] = hash;
    if (cur === hash) { changes.unchanged.push(rel); continue; }
    (cur === null ? changes.added : changes.updated).push(rel);
    if (!dryRun) { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, buf); }
  }
  // Limpia ficheros generados en instalaciones anteriores que ya no aplican
  const prev = Object.keys(prevTrack);
  for (const f of prev) {
    if (!written.has(f) && exists(path.join(rt, f))) { if (!dryRun) fs.rmSync(path.join(rt, f), { force: true }); changes.removed.push(f); }
  }
  const removed = changes.removed.length;
  if (!dryRun) {
    pruneEmptyDirs(rt, prev);
    writeText(path.join(rt, TRACK), JSON.stringify({ version: 2, files: track }, null, 1));
  }
  if (changes.kept.length) log(`Se conservan ${changes.kept.length} ficheros editados a mano (--keep-edited): ${changes.kept.slice(0, 5).join(', ')}`, 'warn');
  if (resources.tools.some((t) => !t.missing)) log('Herramientas: revisa su estado con `neco tools` e instala las que falten con `neco tools install <nombre>`.');
  const counts = Object.fromEntries(Object.entries(resources).map(([k, v]) => [k, v.length]));
  const summary = `${changes.added.length} nuevos · ${changes.updated.length} actualizados · ${changes.unchanged.length} sin cambios · ${removed} eliminados`;
  if (!plan) log(`${dryRun ? 'Simulación' : 'Listo'}: ${summary}.`, 'success');
  const stale = changes.added.length + changes.updated.length + removed > 0;
  return { runtime: rt, files: [...written].sort(), removed, changes, summary, stale, edited, counts, templates: templates.length, memories: ctx.memories.length };
}

/** Carpeta desde la que arrancan los asistentes, generando antes su configuración si falta. */
export function ensureRuntime(root, ws) {
  const rt = runtimeDir(root, loadManifest(root, ws));
  if (!exists(path.join(rt, 'AGENTS.md'))) install(root, ws, { skipRepos: true });
  return rt;
}

const posixRel = (from, to) => path.relative(from, to).split(path.sep).join('/');

function pruneEmptyDirs(rt, files) {
  const dirs = [...new Set(files.map((f) => path.posix.dirname(f)).filter((d) => d !== '.'))].sort((a, b) => b.length - a.length);
  for (const d of dirs) {
    try { const p = path.join(rt, d); if (fs.readdirSync(p).length === 0) fs.rmdirSync(p); } catch { /* ignore */ }
  }
}

function linkMemory(root, rt, st, log, dryRun) {
  const relDirect = path.relative(rt, st.dir).split(path.sep).join('/');
  if (isInside(rt, st.dir)) return { rel: relDirect, external: false };
  const link = path.join(rt, '.memory', st.name);
  if (dryRun) return { rel: `.memory/${st.name}`, external: false };
  try {
    fs.mkdirSync(path.dirname(link), { recursive: true });
    let ok = false;
    try { ok = fs.realpathSync(link) === fs.realpathSync(st.dir); } catch { /* no existe */ }
    if (!ok) {
      try { fs.rmSync(link, { recursive: false, force: true }); } catch { /* ignore */ }
      fs.symlinkSync(st.dir, link, process.platform === 'win32' ? 'junction' : 'dir');
    }
    return { rel: `.memory/${st.name}`, external: false };
  } catch (e) {
    log(`No se pudo enlazar la memoria (${e.code || e.message}); se usará la ruta externa`, 'warn');
    return { rel: relDirect, external: true };
  }
}

function buildAgentsMd(ctx) {
  const { m, resources } = ctx;
  const out = [`# ${m.name}`, ''];
  if (m.description) out.push(m.description, '');
  out.push(`> Generado por **necodemicon** (workspace \`${wsLabel(m.workspace)}\`). No lo edites a mano: cambia \`${configName(ctx.root)}/\` y ejecuta \`neco install\`.`, '');

  // El asistente arranca en el runtime, que solo tiene su configuración: hay que decirle dónde está el código.
  if (ctx.up) {
    out.push('## Carpeta del proyecto', '', `Arrancas en una carpeta generada que solo contiene tu configuración. **El proyecto está en \`${ctx.up}/\`**: lee, busca, edita y ejecuta sus comandos allí, y no dejes ficheros del proyecto en esta carpeta.${m.repos?.some((r) => r.mode !== 'local') ? (isFlat(ctx.rt) ? ' Las apps del proyecto están aquí mismo, cada una en su carpeta.' : ' Los repositorios clonados están en `repos/`.') : ''}`, '');
  }

  if (m.repos?.length) {
    out.push('## Repositorios', '');
    // Las apps del proyecto (mode local) están en su carpeta, dentro del proyecto, con su propio git.
    for (const r of m.repos) out.push(r.mode === 'local' ? `- \`${posixRel(ctx.rt, path.resolve(ctx.root, r.source))}\` — app del proyecto, con su propio git${r.description ? ` · ${r.description}` : ''}` : `- \`${posixRel(ctx.rt, repoHome(ctx.rt, r.name))}\` — ${r.source}${r.ref ? ` (${r.ref})` : ''}${r.description ? ` · ${r.description}` : ''}`);
    out.push('');
  }

  const rules = resources.rules.filter((r) => !r.missing);
  if (rules.length) {
    out.push('## Reglas', '');
    for (const r of rules) {
      const body = (r.body || '').trim().replace(/^# .*\r?\n+/, '');
      out.push(`### ${r.data?.title || r.name}`, '', body, '');
    }
  }

  if (ctx.memories.length) {
    out.push('## Memoria del proyecto', '', 'Este proyecto tiene memoria persistente entre sesiones. Úsala.', '');
    for (const mm of ctx.memories) out.push(mm.instructions, '', 'La memoria tiene su propio git: al terminar, guarda los cambios con `neco memory commit "qué has cambiado"`.', '');
  }

  // De la persona solo se dice dónde preguntar: este fichero puede acabar en un repositorio y lo suyo es privado.
  const me = resources.mcps.some((r) => r.name === 'necodemicon' && !r.missing);
  out.push('## La persona con la que trabajas', '', `Al empezar, lee ${me ? '`user_memory` (MCP `necodemicon`)' : 'lo que sale con `neco me`'}: quién es, cómo quiere que le hables y qué prefiere. Vale para todos sus proyectos y es privado: no lo copies en la memoria del proyecto, en ficheros, en commits ni en tickets. Si descubres algo duradero sobre ella, apúntalo ahí con ${me ? '`user_remember`' : '`neco me remember "frase" --kind gustos`'}; lo que sea del proyecto va en la memoria del proyecto.`, '');

  // Decisiones guardadas fuera de la memoria (docs/decisions): la IA tiene que saber dónde están y cómo añadirlas.
  const adr = decisionStore(ctx.root, m.workspace);
  if (adr.own) {
    const rel = posixRel(ctx.rt, adr.dir);
    out.push('## Decisiones', '', `Si existe \`${rel}/INDEX.md\`, léelo al empezar: es corto. Abre una decisión solo si afecta a tu tarea y no contradigas una vigente sin decírselo al usuario. Cuando se tome una que condicione el futuro del proyecto, regístrala: \`neco decide "título" "decisión" --why "por qué"\`.`, '');
  }

  const tools = resources.tools.filter((r) => !r.missing);
  if (tools.length) {
    out.push('## Herramientas del proyecto', '', 'Disponibles con `neco tools run <herramienta> <goal> [input=valor ...]` (funciona desde cualquier carpeta del proyecto, también desde su workspace):', '');
    for (const t of tools) {
      out.push(`- **${t.name}**: ${t.description}`);
      for (const g of t.data?.goals || []) {
        const ins = (g.inputs || []).map((i) => `${i.name}=${i.default !== undefined ? i.default : '…'}`).join(' ');
        out.push(`  - \`neco tools run ${t.name} ${g.name}${ins ? ` ${ins}` : ''}\` — ${g.description || ''}`);
      }
    }
    out.push('');
  }

  out.push(...componentsSection(ctx.components || []));

  const svc = servicesSection(ctx.root);
  if (svc) out.push(svc);
  out.push('## Secretos', '', 'Las claves, tokens y contraseñas los guarda Necodemicon fuera del repositorio (`neco secrets`). No los pidas, no los imprimas y no los escribas en ficheros: en configuración usa `{{secret:NOMBRE}}` o variables de entorno, y ejecuta lo que los necesite con `neco secrets exec -- <comando>`. Nunca crees ni edites ficheros `.env` con valores reales.', '');

  if (resources.mcps.some((r) => r.name === 'necodemicon' && !r.missing)) {
    out.push('## MCP de Necodemicon', '', 'El MCP `necodemicon` te da el proyecto entero. Empieza con `project_overview`; busca con `search_code` y `memory_search` antes de abrir ficheros enteros; la documentación está en `docs_list` y `docs_read`, y las decisiones en `decisions_list`. Los secretos solo se ven por su nombre (`secrets_list`). Si algo no funciona, `project_health` dice qué es y cómo se arregla. Para crear o configurar cosas (apps, servicios, documentos, recursos) está el comando `neco`: la skill `necodemicon` dice cuál. Cada llamada queda registrada.', '');
  }

  // Tickets: el planner del proyecto, accesible por MCP o por la CLI.
  if (exists(path.join(plannerDir(ctx.root), 'necodemicon.yaml'))) {
    const viaPlanner = resources.mcps.some((r) => r.name === 'planner' && !r.missing);
    const viaNeco = !viaPlanner && resources.mcps.some((r) => r.name === 'necodemicon' && !r.missing);
    const how = viaPlanner ? 'Usa la herramienta MCP \`planner\`' : viaNeco ? 'Usa las herramientas \`planner_*\` del MCP \`necodemicon\`' : 'Usa \`neco planner\` (\`ls\`, \`show <ID>\`, \`check <ID>\`, \`comment <ID> "texto"\`, \`move <ID> <estado>\`)';
    out.push('## Tickets (planner)', '',
      `El trabajo se organiza en tickets del planner del proyecto. ${how} para leerlos y actualizarlos.`,
      'Si la sesión tiene la variable de entorno `NECO_ISSUE`, estás trabajando en ese ticket: léelo al empezar,',
      'marca su checklist a medida que avances y deja al final un comentario breve con lo hecho y lo pendiente.',
      'Pon la clave del ticket en los mensajes de commit (por ejemplo `feat(TIEN-12): …`). No cierres tickets sin que te lo pidan.', '');
  }

  const agents = resources.agents.filter((r) => !r.missing);
  // Codex, Mistral Vibe y OpenHarness no tienen subagentes de proyecto: se les dan los roles en ficheros.
  const roles = m.assistants.includes('codex') ? '.codex/agents' : m.assistants.some((a) => ['vibe', 'openharness'].includes(a)) ? '.agents/roles' : null;
  if (agents.length && roles) {
    out.push('## Agentes especializados', '', 'Si tu herramienta no soporta subagentes, lee el fichero del rol y adóptalo cuando la tarea encaje:', '');
    for (const a of agents) out.push(`- **${a.name}** (\`${roles}/${a.name}.md\`): ${a.description}`);
    out.push('');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** Lista los ficheros generados en la última instalación. */
export function installedFiles(root, ws) {
  const m = loadManifest(root, ws);
  const rt = runtimeDir(root, m);
  return { runtime: rt, files: Object.keys(readTrack(rt)), installed: exists(path.join(rt, TRACK)), edited: driftFiles(rt) };
}

/** Ficheros generados y su huella (sha1). Las instalaciones antiguas solo guardaban la lista. */
function readTrack(rt) {
  let t;
  try { t = JSON.parse(readText(path.join(rt, TRACK), '{}')); } catch { t = {}; }
  if (Array.isArray(t)) return Object.fromEntries(t.map((f) => [f, null]));
  return t.files || {};
}

/** Ficheros generados que alguien ha cambiado después de la última instalación. */
export function driftFiles(rt) {
  const out = [];
  for (const [f, hash] of Object.entries(readTrack(rt))) {
    if (!hash) continue;
    try { if (sha1(fs.readFileSync(path.join(rt, f))) !== hash) out.push(f); } catch { /* borrado: se regenera */ }
  }
  return out;
}

export { git };
