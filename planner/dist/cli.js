#!/usr/bin/env node
import { fieldText } from './fields.js';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDemo } from './demo.js';
import { flushCommits } from './commits.js';
import { gitAction, gitCheckAccess, gitLog, gitStatus } from './git.js';
import { credentialsInfo, forgetCredentials, loadCredentials, saveCredentials } from './credentials.js';
import { serveMcp } from './mcp.js';
import { mcpConfig, skillMarkdown, skillZip } from './skill.js';
import * as R from './resolve.js';
import { register, scan, summaries, unregister } from './registry.js';
import { createServer } from './server.js';
import { initProject, isProject, Project } from './store.js';
import { linkLabel } from './links.js';
// node:sqlite avisa de que es experimental en cada arranque: no aporta nada a quien usa la terminal.
{
    const emit = process.emitWarning.bind(process);
    process.emitWarning = ((w, ...a) => (String(w?.message ?? w).includes('SQLite') ? undefined : emit(w, ...a)));
}
const HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = (() => {
    try {
        return JSON.parse(fs.readFileSync(path.join(HOME, 'package.json'), 'utf8')).version;
    }
    catch {
        return '?';
    }
})();
/** Repositorio público y rama con la versión compilada (la publica .github/workflows/release.yml). */
const REPO = process.env.NECO_REPO ?? 'Indenaiten/necodemicon';
const CHANNEL = 'release';
const SOURCE = `github:${REPO}#${CHANNEL}`;
// ───────────── Argumentos ─────────────
/** Letras cortas → nombre largo. */
const SHORT = { t: 'type', p: 'priority', a: 'assignee', s: 'sprint', l: 'labels', r: 'repos', m: 'message', e: 'edit', f: 'field', n: 'limit', h: 'help', v: 'version' };
/** Opciones que nunca llevan valor. */
const BOOL = new Set(['open', 'no-open', 'json', 'edit', 'help', 'version', 'check', 'all', 'mine', 'force', 'yes', 'config', 'print', 'forget', 'claude', 'user']);
const flags = {};
const args = [];
/** --field campo=valor (se puede repetir). */
const fieldFlags = [];
{
    const argv = process.argv.slice(2);
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        const long = a.startsWith('--') ? a.slice(2) : /^-[a-z]$/i.test(a) ? SHORT[a[1]] ?? a[1] : undefined;
        if (long === undefined) {
            args.push(a);
            continue;
        }
        const [k, ...rest] = long.split('=');
        const v = rest.length ? rest.join('=') : undefined;
        if (k === 'field') {
            const val = v ?? argv[++i];
            if (val !== undefined)
                fieldFlags.push(val);
            continue;
        }
        if (v !== undefined)
            flags[k] = v;
        else if (!BOOL.has(k) && argv[i + 1] !== undefined && !argv[i + 1].startsWith('-'))
            flags[k] = argv[++i];
        else
            flags[k] = true;
    }
}
const flag = (k) => (typeof flags[k] === 'string' ? flags[k] : undefined);
// ───────────── Salida ─────────────
// «neco ls | head» cierra la tubería antes de tiempo: no es un error.
process.stdout.on('error', (e) => (e.code === 'EPIPE' ? process.exit(0) : undefined));
const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const sgr = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = { bold: sgr('1'), dim: sgr('2'), red: sgr('31'), green: sgr('32'), yellow: sgr('33'), blue: sgr('34'), cyan: sgr('36') };
const hex = (color, s) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(color ?? '');
    if (!tty || !m)
        return s;
    const n = parseInt(m[1], 16);
    return `\x1b[38;2;${n >> 16};${(n >> 8) & 255};${n & 255}m${s}\x1b[0m`;
};
const width = (s) => s.replace(/\x1b\[[0-9;]*m/g, '').length;
const pad = (s, n) => s + ' '.repeat(Math.max(0, n - width(s)));
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const die = (msg) => {
    console.error(c.red('✖ ') + msg);
    process.exit(1);
};
const ok = (msg) => console.log(c.green('✔ ') + msg);
/** Pregunta en la terminal; con `hidden` no muestra lo que se escribe (contraseñas, tokens). */
async function ask(q, hidden = false) {
    if (!process.stdin.isTTY)
        die('Hace falta una terminal interactiva para pedir credenciales. Usa neco auth con --token o --passphrase.');
    const rl = (await import('node:readline')).createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
        const out = rl;
        out._writeToOutput = (s) => {
            if (s.includes(q))
                out.output.write(s);
            else if (s === '\r\n' || s === '\n')
                out.output.write(s);
        };
    }
    const a = await new Promise((r) => rl.question(q, r));
    rl.close();
    if (hidden)
        process.stdout.write('\n');
    return a;
}
/** Pide el acceso que falta (token HTTPS o contraseña de la clave SSH), lo prueba y lo guarda. */
async function askCredentials(root, need) {
    console.log(c.yellow(`\n${need.host ?? 'El remoto'} pide autenticación.`) + c.dim(' Se guardará cifrado en .neco/ de este equipo (nunca se sube).'));
    const before = loadCredentials(root);
    let patch;
    if (need.auth === 'https') {
        const username = (await ask(`Usuario${before?.https ? c.dim(` (${before.https.username})`) : ''}: `)).trim() || before?.https?.username || 'git';
        const token = await ask('Token de acceso: ', true);
        if (!token)
            die('Cancelado.');
        patch = { https: { username, token } };
    }
    else {
        const passphrase = await ask('Contraseña de la clave SSH: ', true);
        patch = { ssh: { ...before?.ssh, passphrase: passphrase || undefined } };
    }
    saveCredentials(root, patch);
    try {
        await gitCheckAccess(root);
    }
    catch (e) {
        forgetCredentials(root);
        if (before)
            saveCredentials(root, before);
        die('No ha funcionado: ' + e.message);
    }
    ok('Acceso guardado.');
}
/** Ejecuta una acción de Git y, si falla por autenticación, pide el acceso una vez y reintenta. */
async function withAuth(root, fn) {
    try {
        return await fn();
    }
    catch (e) {
        const x = e;
        if (x.status !== 401 || !x.extra?.auth || !process.stdin.isTTY)
            throw e;
        await askCredentials(root, { auth: x.extra.auth, host: x.extra.host });
        return fn();
    }
}
const ago = (iso) => {
    if (!iso)
        return '';
    const d = (Date.now() - new Date(iso).getTime()) / 1000;
    if (d < 60)
        return 'ahora';
    if (d < 3600)
        return `hace ${Math.floor(d / 60)} min`;
    if (d < 86400)
        return `hace ${Math.floor(d / 3600)} h`;
    if (d < 86400 * 30)
        return `hace ${Math.floor(d / 86400)} d`;
    return iso.slice(0, 10);
};
// ───────────── Proyecto ─────────────
/** Busca necodemicon.yaml hacia arriba desde el directorio actual. */
function findRoot(start = process.cwd()) {
    let d = path.resolve(start);
    for (;;) {
        if (isProject(d))
            return d;
        const up = path.dirname(d);
        if (up === d)
            return undefined;
        d = up;
    }
}
let cached;
function project() {
    if (cached)
        return cached;
    const root = flag('dir') ? path.resolve(flag('dir')) : findRoot();
    if (!root || !isProject(root))
        die('No estás dentro de un proyecto de Necodemicon. Crea uno con: ' + c.bold('neco summon .'));
    cached = new Project(root).enableCommits();
    if (process.env.NECO_AGENT)
        cached.asAgent(process.env.NECO_AGENT);
    register(cached.root);
    return cached;
}
const issueId = (raw) => R.issueId(project(), raw);
/** «doc:docs/guia.md», «url:https://…»: algo del proyecto, no otra issue. */
const isRef = (s) => /^[a-z]+:\S/.test(s ?? '');
const pick = R.pick;
const statusOf = (raw) => R.statusOf(project(), raw);
const memberOf = (raw) => R.memberOf(project(), raw);
const sprintOf = (raw) => R.sprintOf(project(), raw);
// ───────────── Presentación de issues ─────────────
function row(i) {
    const cfg = project().config();
    const st = cfg.statuses.find((s) => s.id === i.status);
    const ty = cfg.types.find((t) => t.id === i.type);
    const pr = cfg.priorities.find((x) => x.id === i.priority);
    const member = cfg.members.find((m) => m.id === i.assignee);
    return {
        id: c.bold(i.id),
        tipo: hex(ty?.color, ty?.name ?? i.type),
        estado: hex(st?.color, st?.name ?? i.status),
        prio: hex(pr?.color, pr?.name ?? i.priority),
        persona: i.assignee ? (member?.name ?? i.assignee) : c.dim('—'),
        título: cut(i.title, 60) + (i.due && st?.category !== 'done' && i.due < new Date().toISOString().slice(0, 10) ? ' ' + c.red('vencida') : ''),
    };
}
function table(rows, empty = 'Sin resultados.') {
    if (!rows.length)
        return console.log(c.dim(empty));
    const keys = Object.keys(rows[0]);
    const w = keys.map((k) => Math.max(width(k), ...rows.map((r) => width(r[k]))));
    console.log(c.dim(keys.map((k, n) => pad(k, w[n])).join('  ')));
    for (const r of rows)
        console.log(keys.map((k, n) => pad(r[k], w[n])).join('  ').trimEnd());
}
function list(q, empty) {
    const n = Number(flag('limit') ?? (flags.json ? 1000 : 200));
    const r = project().search(q, { sort: flag('sort') ?? 'status', limit: n, offset: Number(flag('offset') ?? 0) });
    if (flags.json)
        return console.log(JSON.stringify(r.items, null, 2));
    table(r.items.map(row), empty);
    if (r.total > r.items.length)
        console.log(c.dim(`… ${r.items.length} de ${r.total}${r.capped ? '+' : ''} (usa --limit, --offset o afina la búsqueda)`));
}
// ───────────── Servidor ─────────────
function browse(url) {
    const [cmd, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    try {
        spawn(cmd, a, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    }
    catch { }
}
/** ¿Qué proyecto sirve un Necodemicon ya abierto en ese puerto? (undefined si no hay ninguno) */
function running(port) {
    return new Promise((resolve) => {
        const req = http.get({ host: '127.0.0.1', port, path: '/api/instance', timeout: 800 }, (res) => {
            let t = '';
            res.on('data', (d) => (t += d));
            res.on('end', () => {
                try {
                    const value = JSON.parse(t);
                    resolve(res.statusCode === 200 && typeof value?.standalone === 'boolean' ? value : undefined);
                }
                catch {
                    resolve(undefined);
                }
            });
        });
        req.on('error', () => resolve(undefined));
        req.on('timeout', () => (req.destroy(), resolve(undefined)));
    });
}
/** Abre el dashboard. Si ya hay uno abierto con este proyecto, reutiliza esa pestaña; si el puerto está ocupado, busca otro. */
async function serve(root, page = '', standalone = false) {
    const requested = flag('port');
    const first = Number(requested ?? process.env.PORT ?? (standalone ? 4647 : 4646));
    if (!Number.isInteger(first) || first < 1 || first > 65535)
        die('Indica un puerto entre 1 y 65535.');
    const last = requested === undefined ? Math.min(first + 19, 65535) : first;
    const show = (port) => flags.open !== false && !flags['no-open'] && browse(`http://127.0.0.1:${port}/${page}`);
    for (let port = first; port <= last; port++) {
        const other = await running(port);
        if (other) {
            if (Boolean(other.standalone) !== standalone)
                continue;
            if (!root && page === 'launcher') {
                console.log(`Abriendo el panel de proyectos en ${c.cyan(`http://127.0.0.1:${port}/launcher`)} (Necodemicon ya estaba abierto)`);
                show(port);
                return;
            }
            if (root && other.current && path.resolve(other.current) === path.resolve(root)) {
                console.log(`Necodemicon ya está abierto con este proyecto en ${c.cyan(`http://127.0.0.1:${port}/`)}`);
                show(port);
                return;
            }
            continue;
        }
        const server = createServer({ root, standalone });
        const ok = await new Promise((resolve) => {
            server.once('error', (e) => (e.code === 'EADDRINUSE' ? resolve(false) : die(e.message)));
            server.listen(port, '127.0.0.1', () => resolve(true));
        });
        if (!ok)
            continue;
        const url = `http://127.0.0.1:${port}/`;
        console.log(`${c.bold('Necodemicon')} · ${c.cyan(url)}` + (root ? c.dim(`\nProyecto: ${root}`) : c.dim('\nPanel de proyectos: elige, crea o busca proyectos en el navegador.')));
        console.log(c.dim('Ctrl+C para cerrar.'));
        show(port);
        return;
    }
    die(first === last ? `El puerto ${first} está ocupado.` : `No hay ningún puerto libre entre ${first} y ${last}.`);
}
const ISSUE_OPTS = `Opciones:
  -t, --type TIPO        bug, historia, tarea… (id o nombre)
  -p, --priority PRIO    alta, media… (id o nombre)
  -a, --assignee PERSONA nombre, id, «me» o «none»
  -s, --sprint SPRINT    S-3, «actual» o «none»
  -l, --labels a,b       etiquetas separadas por comas
  -r, --repos a,b        repositorios afectados (neco repo ls)
      --points N         puntos de historia
      --parent ID        épica o issue padre
      --due AAAA-MM-DD   vencimiento
      --template NOMBRE  plantilla de templates/
      --body TEXTO       descripción en Markdown
  -f, --field C=VALOR    campo personalizado (repetible): -f cliente=Acme -f entrega=2026-12-20
                         listas múltiples y personas separadas por comas; vacío lo quita (-f cliente=)
  -e, --edit             abre el archivo en tu editor al terminar`;
function fields(base = {}) {
    const patch = {};
    if (fieldFlags.length) {
        const given = {};
        for (const kv of fieldFlags) {
            const at = kv.indexOf('=');
            if (at < 1)
                die(`Usa --field campo=valor (p. ej. --field cliente=Acme). Recibido: ${kv}`);
            given[kv.slice(0, at).trim()] = kv.slice(at + 1).trim();
        }
        patch.fields = R.customFields(project(), given, base);
    }
    const cfg = project().config();
    if (flag('type'))
        patch.type = pick(cfg.types, flag('type'), 'Tipo').id;
    if (flag('priority'))
        patch.priority = pick(cfg.priorities, flag('priority'), 'Prioridad').id;
    if (flag('assignee') !== undefined)
        patch.assignee = memberOf(flag('assignee'));
    if (flag('sprint') !== undefined)
        patch.sprint = sprintOf(flag('sprint'));
    if (flag('labels') !== undefined)
        patch.labels = R.fieldsFrom(project(), { labels: flag('labels') }).labels;
    if (flag('repos') !== undefined)
        patch.repos = R.fieldsFrom(project(), { repos: flag('repos') }).repos;
    if (flag('points') !== undefined)
        patch.points = flag('points') === '' ? undefined : Number(flag('points'));
    if (flag('parent'))
        patch.parent = issueId(flag('parent'));
    if (flag('due') !== undefined)
        patch.due = flag('due') || undefined;
    if (flag('status'))
        patch.status = statusOf(flag('status'));
    if (flag('title'))
        patch.title = flag('title');
    if (flag('body') !== undefined)
        patch.body = flag('body');
    return patch;
}
function edit(file) {
    const ed = process.env.VISUAL || process.env.EDITOR;
    if (ed) {
        const r = spawnSync(ed, [file], { stdio: 'inherit', shell: true });
        if (r.status === 0)
            return;
    }
    // Sin $EDITOR: el programa asociado a .md en el sistema.
    browse(file);
}
function summon(target) {
    const dir = path.resolve(target);
    const root = initProject(dir, { name: flag('name') ?? path.basename(dir), key: flag('key')?.toUpperCase() });
    const pkg = path.join(root, 'package.json');
    if (!fs.existsSync(pkg))
        fs.writeFileSync(pkg, JSON.stringify({ name: path.basename(root).toLowerCase().replace(/[^a-z0-9-_.]+/g, '-'), private: true, scripts: { start: 'neco' } }, null, 2) + '\n');
    else {
        const j = JSON.parse(fs.readFileSync(pkg, 'utf8'));
        j.scripts = j.scripts ?? {};
        if (!j.scripts.start) {
            j.scripts.start = 'neco';
            fs.writeFileSync(pkg, JSON.stringify(j, null, 2) + '\n');
        }
        else if (!/^neco( open)?$/.test(j.scripts.start))
            console.log(c.yellow('Aviso: ') + 'package.json ya tiene un script «start»; no se ha tocado.');
    }
    const ign = path.join(root, '.gitignore');
    if (!fs.existsSync(ign))
        fs.writeFileSync(ign, 'node_modules/\n.DS_Store\n');
    if (!fs.existsSync(path.join(root, '.git')) && spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: root }).status === 0) {
        console.log(c.dim('Repositorio Git iniciado.'));
        // Repositorio recién creado: todo lo que hay es el esqueleto del proyecto, y se guarda como primer commit.
        const env = { ...process.env, GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME ?? 'Necodemicon', GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL ?? 'neco@localhost', GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME ?? 'Necodemicon', GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL ?? 'neco@localhost' };
        const run = (...a) => spawnSync('git', a, { cwd: root, env, stdio: 'ignore' }).status === 0;
        if (run('add', '-A') && run('commit', '-q', '--no-verify', '-m', 'chore: crear el proyecto ' + path.basename(root)))
            console.log(c.dim('Primer commit hecho.'));
    }
    const p = new Project(root);
    register(root, { name: p.config().name });
    ok(`Proyecto «${p.config().name}» (${p.config().key}) listo en ${root}`);
    const here = path.resolve(root) === process.cwd();
    console.log(`\n${here ? '' : `  cd "${path.relative(process.cwd(), root) || '.'}"\n`}  neco              ${c.dim('abre el tablero (o pnpm start)')}\n  neco new "Algo"   ${c.dim('crea la primera issue')}`);
}
const commands = {
    open: {
        group: 'Proyecto',
        usage: 'neco [open] [carpeta|ID] [--port 4646] [--no-open]',
        help: 'Abre el tablero en el navegador (es lo que hace «neco» sin más). Con un ID abre esa issue.',
        more: 'Si ya está abierto con este proyecto, solo abre la pestaña. Si el puerto está ocupado, usa el siguiente libre.',
        run: async () => {
            const a = args[0];
            if (a && (/^\d+$/.test(a) || /^[a-z][a-z0-9]*-\d+$/i.test(a)) && findRoot())
                return serve(findRoot(), 'issue/' + issueId(a));
            const dir = a ? path.resolve(a) : findRoot();
            if (a && !isProject(dir))
                die(`${dir} no es un proyecto. Créalo con: neco summon "${a}"`);
            return dir ? serve(dir) : serve(undefined, 'launcher');
        },
    },
    hub: {
        group: 'Proyecto',
        usage: 'neco hub   (o «neco start» sin nada más)',
        help: 'Panel con todos los proyectos de este equipo: su estado, y abrirlos, crearlos o buscarlos.',
        aliases: ['dashboard'],
        run: () => serve(undefined, 'launcher'),
    },
    projects: {
        group: 'Proyecto',
        usage: 'neco projects [--scan [carpeta]] [--forget carpeta] [--json]',
        help: 'Lista en la terminal los proyectos de este equipo. --scan busca más en disco.',
        aliases: ['ps'],
        more: 'Cada proyecto que abres o creas queda apuntado en ~/.necodemicon/projects.json.\n  --scan          busca carpetas con necodemicon.yaml en tu carpeta personal (o en la que indiques)\n  --forget RUTA   quita un proyecto de la lista (no borra nada del disco)',
        run: async () => {
            if (flags.scan) {
                const dir = typeof flags.scan === 'string' ? flags.scan : args[0] ?? os.homedir();
                process.stdout.write(c.dim(`Buscando en ${dir}… `));
                const r = scan(path.resolve(dir));
                console.log(r.added.length ? c.green(`${r.added.length} nuevos`) : c.dim(r.found ? 'ninguno nuevo' : 'ninguno') + (r.timedOut ? c.yellow(' (cortado por tiempo)') : ''));
            }
            if (flag('forget')) {
                unregister(path.resolve(flag('forget')));
                ok('Quitado de la lista.');
            }
            const list = await summaries();
            if (flags.json)
                return console.log(JSON.stringify(list, null, 2));
            if (!list.length)
                return console.log(c.dim('Todavía no hay proyectos apuntados. Prueba «neco projects --scan» o «neco summon mi-app».'));
            list.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.opened ?? '').localeCompare(a.opened ?? ''));
            table(list.map((x) => ({
                proyecto: x.missing ? c.dim(x.name) : c.bold(x.name) + (x.key ? c.dim(` ${x.key}`) : ''),
                abiertas: x.missing ? '' : String(x.open ?? ''),
                tuyas: x.mine ? c.cyan(String(x.mine)) : x.missing ? '' : '0',
                vencidas: x.overdue ? c.red(String(x.overdue)) : '',
                sprint: x.sprint ? `${cut(x.sprint.name, 22)} ${c.dim(`${x.sprint.done}/${x.sprint.total}`)}` : '',
                git: x.missing ? c.red('no existe') : x.git ? x.git.branch + (x.git.changes ? c.yellow(` ●${x.git.changes}`) : '') + (x.git.ahead ? ` ↑${x.git.ahead}` : '') + (x.git.behind ? c.cyan(` ↓${x.git.behind}`) : '') : c.dim('sin git'),
                ruta: c.dim(x.path),
            })));
            console.log(c.dim('\nÁbrelos todos desde el navegador con: neco hub'));
        },
    },
    summon: {
        group: 'Proyecto',
        usage: 'neco summon [carpeta] [--key CLAVE] [--name "Nombre"]',
        help: 'Crea un proyecto (en la carpeta actual si no indicas otra), con Git y «pnpm start».',
        aliases: ['init'],
        run: () => summon(args[0] ?? '.'),
    },
    status: {
        group: 'Proyecto',
        usage: 'neco status',
        help: 'Resumen: sprint activo, tu trabajo, lo vencido y el estado de Git.',
        aliases: ['st'],
        run: async () => {
            const p = project();
            const cfg = p.config();
            const cat = (s) => cfg.statuses.find((x) => x.id === s)?.category;
            const byStatus = p.countBy('', 'status');
            const total = Object.values(byStatus).reduce((n, x) => n + x.count, 0);
            const openN = Object.entries(byStatus).reduce((n, [k, x]) => n + (cat(k) !== 'done' ? x.count : 0), 0);
            console.log(`${c.bold(cfg.name)} ${c.dim(`(${cfg.key}) · ${total} issues, ${openN} abiertas`)}`);
            const sp = p.sprints().find((s) => s.state === 'active');
            if (sp) {
                const sc = p.countBy('sprint:' + sp.id, 'status');
                const siN = Object.values(sc).reduce((n, x) => n + x.count, 0);
                const done = Object.entries(sc).reduce((n, [k, x]) => n + (cat(k) === 'done' ? x.count : 0), 0);
                const bar = 20;
                const fill = siN ? Math.round((done / siN) * bar) : 0;
                const left = sp.end ? Math.ceil((new Date(sp.end).getTime() - Date.now()) / 86400000) : undefined;
                console.log(`\n${c.bold(/sprint/i.test(sp.name) ? sp.name : 'Sprint ' + sp.name)}${sp.end ? c.dim(` · hasta ${sp.end}` + (left !== undefined ? (left >= 0 ? `, quedan ${left} d` : c.red(`, terminó hace ${-left} d`)) : '')) : ''}`);
                console.log(`  ${c.green('█'.repeat(fill))}${c.dim('░'.repeat(bar - fill))} ${done}/${siN} hechas`);
                for (const s of cfg.statuses) {
                    const n = sc[s.id]?.count ?? 0;
                    if (n)
                        process.stdout.write('  ' + hex(s.color, `${s.name} ${n}`));
                }
                console.log();
            }
            else
                console.log(c.dim('\nSin sprint activo.'));
            const mine = p.search('assignee:me is:open', { sort: 'status', limit: 10 });
            console.log(`\n${c.bold('Tu trabajo')} ${c.dim(`(${p.me()})`)}`);
            table(mine.items.map(row), 'No tienes nada asignado. Coge algo con: neco start ID');
            if (mine.total > 10)
                console.log(c.dim(`… y ${mine.capped ? 'muchas' : mine.total - 10} más: neco mine`));
            const late = p.search('is:overdue', { sort: 'due', limit: 10 });
            if (late.total) {
                console.log(`\n${c.red(c.bold('Vencidas'))}${late.total > 10 ? c.dim(` (${late.total}${late.capped ? '+' : ''}; las 10 más antiguas)`) : ''}`);
                table(late.items.map(row));
            }
            const g = await gitStatus(p.root);
            if (g.repo) {
                const bits = [g.changes.length && c.yellow(`${g.changes.length} cambios sin guardar`), g.ahead && `${g.ahead} por enviar`, g.behind && c.cyan(`${g.behind} por recibir`)].filter(Boolean);
                console.log(`\n${c.bold('Git')} ${g.branch}${g.remote ? '' : c.dim(' (sin remoto)')} · ${bits.length ? bits.join(' · ') + c.dim(' → neco sync') : c.green('al día')}`);
            }
            else
                console.log(c.dim('\nSin Git. Usa «neco sync» para crear el repositorio.'));
        },
    },
    new: {
        group: 'Issues',
        usage: 'neco new "Título" [opciones]',
        help: 'Crea una issue.',
        more: ISSUE_OPTS + '\n\nEjemplo: neco new "Falla el login" -t bug -p alta -a me -s actual',
        aliases: ['add', 'create'],
        run: () => {
            const title = args.join(' ').trim();
            if (!title)
                die('Falta el título. Ejemplo: neco new "Falla el login" -t bug');
            const i = project().create({ ...fields(), title, template: flag('template') });
            if (flags.json)
                return console.log(JSON.stringify(i, null, 2));
            ok(`${c.bold(i.id)} creada: ${i.title}`);
            if (flags.edit)
                edit(i.file);
        },
    },
    find: {
        group: 'Issues',
        usage: 'neco find "texto" [filtros] [-n 10] [--json]',
        help: 'Búsqueda general, como el buscador de la web: tickets (por título, descripción, checklist, campos y comentarios), comentarios y personas.',
        more: 'Ejemplos:\n  neco find login\n  neco find "error pago" assignee:me\n  neco find marta          personas y lo que han comentado',
        aliases: ['search', 'buscar', 'grep'],
        run: () => {
            const p = project();
            const q = args.join(' ').trim();
            if (!q)
                die('Escribe qué buscar: neco find "texto"');
            const n = Number(flag('limit') ?? 10);
            const r = p.searchAll(q, { limit: n });
            if (flags.json)
                return console.log(JSON.stringify({ ...r, issues: { total: r.issues.total, items: r.issues.items.map((i) => R.brief(p, i)) } }, null, 2));
            const head = (t, total, shown) => console.log('\n' + c.bold(t) + c.dim(` ${total}${total > shown ? ` (se muestran ${shown}; usa -n)` : ''}`));
            head('Tickets', r.issues.total, r.issues.items.length);
            table(r.issues.items.map((i) => ({ ...row(i), ...(r.why ? { motivo: r.why[i.id]?.join(', ') ?? '' } : {}) })), '  Ninguno.');
            head('Comentarios', r.comments.total, r.comments.items.length);
            if (!r.comments.items.length)
                console.log(c.dim('  Ninguno.'));
            for (const x of r.comments.items) {
                const who = p.config().members.find((m) => m.id === x.author)?.name ?? x.author;
                console.log(`  ${c.bold(x.issue)} ${c.dim(cut(x.title, 40))} · ${who} ${c.dim(ago(x.created))}\n    ${x.snippet}`);
            }
            head('Personas', r.people.length, r.people.length);
            if (!r.people.length)
                console.log(c.dim('  Nadie.'));
            for (const m of r.people)
                console.log(`  ${c.bold(m.name)} ${c.dim('@' + m.id)} · ${m.open} abiertas · ${m.total} asignadas · ${m.reported} informadas · ${m.commented} comentarios`);
        },
    },
    ls: {
        group: 'Issues',
        usage: 'neco ls [búsqueda] [--all] [-n 20] [--json]',
        help: 'Lista issues. Sin búsqueda, las abiertas. Usa el mismo lenguaje que la barra de búsqueda de la web.',
        more: 'Ejemplos:\n  neco ls type:bug priority:high\n  neco ls assignee:me sprint:active\n  neco ls due:<+7d          vencen en la próxima semana\n  neco ls login             texto libre\n  neco ls --all             incluye las hechas',
        aliases: ['list'],
        run: () => {
            const q = args.join(' ');
            // Compatibilidad con las opciones antiguas (--status, --assignee…).
            const extra = [flag('status') && `status:${statusOf(flag('status'))}`, flag('assignee') && `assignee:${memberOf(flag('assignee')) || 'none'}`, flag('sprint') && `sprint:${sprintOf(flag('sprint')) || 'none'}`, flag('type') && `type:${flag('type')}`]
                .filter(Boolean)
                .join(' ');
            const full = [q, extra].filter(Boolean).join(' ');
            list(flags.all || /\bis:(done|open)\b|status:/.test(full) ? full : `is:open ${full}`);
        },
    },
    mine: {
        group: 'Issues',
        usage: 'neco mine [--all]',
        help: 'Tus issues abiertas (las del sprint activo primero).',
        run: () => list(`assignee:me ${flags.all ? '' : 'is:open'}`, 'No tienes nada asignado.'),
    },
    show: {
        group: 'Issues',
        usage: 'neco show ID',
        help: 'Muestra una issue con su descripción y comentarios.',
        aliases: ['view', 'cat'],
        run: () => {
            const p = project();
            const d = p.detail(issueId(args[0]));
            if (flags.json)
                return console.log(JSON.stringify(d, null, 2));
            const i = d.issue;
            const r = row(i);
            console.log(`${c.bold(i.id)} ${c.bold(i.title)}`);
            console.log([r.tipo, r.estado, r.prio, i.assignee ? '@' + r.persona : c.dim('sin asignar'), i.sprint && c.dim(i.sprint), i.points != null && c.dim(`${i.points} pts`), i.due && c.dim('vence ' + i.due)]
                .filter(Boolean)
                .join(c.dim(' · ')));
            if (i.labels.length)
                console.log(c.dim('Etiquetas: ') + i.labels.join(', '));
            if (i.repos?.length)
                console.log(c.dim('Repositorios: ') + i.repos.map((r) => p.config().repos.find((x) => x.id === r)?.name ?? r).join(', '));
            if (i.parent)
                console.log(c.dim('Padre: ') + i.parent + ' ' + (p.exists(i.parent) ? p.issue(i.parent).title : ''));
            for (const r of i.refs ?? [])
                console.log(c.dim('Del proyecto: ') + r);
            for (const l of d.linked)
                console.log(c.dim(`${linkLabel(l.type)}: `) + l.issue.id + ' ' + l.issue.title);
            for (const f of p.config().fields) {
                const v = fieldText(f, i.fields?.[f.id], p.config());
                if (v)
                    console.log(c.dim(f.name + ': ') + v.replace(/\n/g, '\n  '));
            }
            if (i.body.trim())
                console.log('\n' + i.body.trim());
            if (i.tasks?.length) {
                const done = i.tasks.filter((t) => t.done).length;
                console.log('\n' + c.bold('Checklist') + c.dim(` ${done}/${i.tasks.length} · ${Math.round((done / i.tasks.length) * 100)} %`));
                i.tasks.forEach((t, k) => console.log(`  ${c.dim(String(k + 1).padStart(2))} ${t.done ? c.green('☑') : '☐'} ${t.done ? c.dim(t.text) : t.text}`));
            }
            if (d.attachments.length)
                console.log('\n' + c.dim('Adjuntos: ') + d.attachments.map((a) => a.name).join(', '));
            for (const cm of d.comments)
                console.log(`\n${c.bold(cm.author)} ${c.dim(ago(cm.created))}\n${cm.body.trim()}`);
            console.log(c.dim(`\n${path.relative(process.cwd(), i.file)}`));
        },
    },
    edit: {
        group: 'Issues',
        usage: 'neco edit ID [opciones]',
        help: 'Cambia campos de una issue; sin opciones, abre su archivo en tu editor ($EDITOR).',
        more: ISSUE_OPTS.replace(/\n.*--template.*/, '').replace(/\n.*--edit.*/, '') + '\n      --title TEXTO       nuevo título\n      --status ESTADO     nuevo estado',
        aliases: ['set'],
        run: () => {
            const id = issueId(args[0]);
            const patch = fields(project().issue(id).fields);
            if (!Object.keys(patch).length)
                return edit(project().issue(id).file);
            const i = project().update(id, patch);
            ok(`${c.bold(i.id)} actualizada`);
        },
    },
    move: {
        group: 'Flujo',
        usage: 'neco move ID ESTADO',
        help: 'Cambia el estado (por id, nombre o «hecho», «en curso»…).',
        aliases: ['mv'],
        run: () => {
            const id = issueId(args[0]);
            if (!args[1])
                die('Falta el estado. Opciones: ' + project().config().statuses.map((s) => s.name).join(', '));
            const i = project().update(id, { status: statusOf(args.slice(1).join(' ')) });
            ok(`${c.bold(i.id)} → ${row(i).estado}`);
        },
    },
    start: {
        group: 'Flujo',
        usage: 'neco start [.|ID] [--port 4646] [--no-open]',
        help: 'Abre el panel de proyectos. Puerto predeterminado 4646. Con «.» abre el tablero de la carpeta actual en el 4647. Con un ID inicia esa issue.',
        run: () => {
            if (!args[0])
                return serve(undefined, 'launcher');
            if (args[0] === '.') {
                const root = process.cwd();
                if (!isProject(root))
                    die('La carpeta actual no es un proyecto de Necodemicon. Créalo con: neco summon .');
                return serve(root, 'board', true);
            }
            const p = project();
            const id = issueId(args[0]);
            const doing = p.config().statuses.find((s) => s.category === 'doing') ?? die('No hay ningún estado de categoría «en curso».');
            const cur = p.issue(id);
            const i = p.update(id, { status: doing.id, ...(cur.assignee && cur.assignee !== p.me() && !flags.force ? {} : { assignee: p.me() }) });
            ok(`${c.bold(i.id)} → ${row(i).estado}${i.assignee === p.me() ? c.dim(' · asignada a ti') : c.yellow(` · sigue asignada a ${i.assignee} (usa --force para quedártela)`)}`);
        },
    },
    done: {
        group: 'Flujo',
        usage: 'neco done ID [ID…]',
        help: 'Marca una o varias issues como hechas.',
        aliases: ['close'],
        run: () => {
            const p = project();
            const done = p.config().statuses.find((s) => s.category === 'done');
            if (!args.length)
                die('Falta el identificador.');
            for (const a of args) {
                const i = p.update(issueId(a), { status: done.id });
                ok(`${c.bold(i.id)} → ${row(i).estado}  ${c.dim(cut(i.title, 50))}`);
            }
        },
    },
    check: {
        group: 'Flujo',
        usage: 'neco check ID [ls] | check ID add "Texto" | check ID done N | check ID undo N | check ID rm N',
        help: 'Checklist de una issue: casillas que marcan su progreso (no son issues; para eso, las subtareas).',
        aliases: ['checklist', 'task', 'tasks'],
        more: 'neco check 12                    lista con su número\nneco check 12 add "Probar en móvil"\nneco check 12 done 2             marca el 2\nneco check 12 undo 2 · neco check 12 rm 2',
        run: () => {
            const p = project();
            const id = issueId(args[0]);
            const [sub = 'ls', ...rest] = args.slice(1);
            const tasks = [...(p.issue(id).tasks ?? [])];
            const nth = () => {
                const n = Number(rest[0]);
                if (!Number.isInteger(n) || n < 1 || n > tasks.length)
                    die(`Indica el número del elemento (1-${tasks.length || 0}). Míralos con: neco check ${id}`);
                return n - 1;
            };
            if (sub === 'add') {
                const text = rest.join(' ').trim();
                if (!text)
                    die('Escribe el texto del elemento.');
                tasks.push({ text, done: false });
            }
            else if (sub === 'done' || sub === 'undo')
                tasks[nth()] = { ...tasks[nth()], done: sub === 'done' };
            else if (sub === 'rm')
                tasks.splice(nth(), 1);
            else if (sub !== 'ls')
                die('Subcomando desconocido: ' + sub);
            const i = sub === 'ls' ? p.issue(id) : p.update(id, { tasks });
            if (flags.json)
                return console.log(JSON.stringify(i.tasks, null, 2));
            if (!i.tasks.length)
                return console.log(c.dim(`${id} no tiene checklist. Añade algo: neco check ${id} add "Texto"`));
            const done = i.tasks.filter((t) => t.done).length;
            console.log(c.bold(id) + c.dim(` · ${done}/${i.tasks.length} · ${Math.round((done / i.tasks.length) * 100)} %`));
            i.tasks.forEach((t, k) => console.log(`  ${c.dim(String(k + 1).padStart(2))} ${t.done ? c.green('☑') : '☐'} ${t.done ? c.dim(t.text) : t.text}`));
        },
    },
    assign: {
        group: 'Flujo',
        usage: 'neco assign ID PERSONA',
        help: 'Asigna a alguien («me» para ti, «none» para quitarla).',
        run: () => {
            const id = issueId(args[0]);
            const i = project().update(id, { assignee: memberOf(args.slice(1).join(' ') || 'me') });
            ok(`${c.bold(i.id)} → ${i.assignee ? '@' + row(i).persona : 'sin asignar'}`);
        },
    },
    comment: {
        group: 'Flujo',
        usage: 'neco comment ID "Texto"',
        help: 'Añade un comentario (en Markdown). Sin texto, lo lee de la entrada estándar.',
        run: () => {
            const id = issueId(args[0]);
            let body = args.slice(1).join(' ');
            if (!body && !process.stdin.isTTY)
                body = fs.readFileSync(0, 'utf8');
            if (!body.trim())
                die('Falta el texto del comentario.');
            project().addComment(id, body);
            ok('Comentario añadido a ' + c.bold(id));
        },
    },
    repo: {
        group: 'Proyecto',
        usage: 'neco repo [ls] | repo add ID [URL] [--name N] [--desc D] | repo edit ID ... | repo rm ID',
        help: 'Repositorios (proyectos de código) que gestiona este tablero. Las issues pueden afectar a varios: --repos api,web.',
        aliases: ['repos'],
        more: 'neco repo                                   lista\nneco repo add api git@github.com:org/api.git --name "API" --desc "Backend"\nneco repo edit api --url https://github.com/org/api\nneco repo rm api\nneco ls repo:api is:open                     issues que afectan a un repositorio',
        run: () => {
            const p = project();
            const cfg = p.config();
            const [sub = 'ls', id, url] = args;
            const palette = ['#2f6fed', '#14a37f', '#d9822b', '#9b51e0', '#e0457b', '#0ea5b7', '#7a8a1f', '#c2410c'];
            if (sub === 'ls' || sub === 'list') {
                if (flags.json)
                    return console.log(JSON.stringify(cfg.repos, null, 2));
                if (!cfg.repos.length)
                    return console.log(c.dim('Sin repositorios. Añade uno: neco repo add api git@github.com:org/api.git --name "API"'));
                for (const r of cfg.repos) {
                    const open = p.search(`repo:${r.id} is:open`, { limit: 0 });
                    console.log(`${hex(r.color, '●')} ${c.bold(r.name)} ${c.dim(r.id)}  ${open.total}${open.capped ? '+' : ''} abiertas${r.url ? '  ' + c.cyan(r.url) : ''}${r.description ? '\n    ' + c.dim(r.description) : ''}`);
                }
                return;
            }
            if (!id)
                die('Indica el id del repositorio.');
            const rid = id.toLowerCase();
            const repos = [...cfg.repos];
            const at = repos.findIndex((r) => r.id === rid || r.name.toLowerCase() === rid);
            if (sub === 'add') {
                if (at >= 0)
                    die(`Ya existe ${repos[at].name}. Usa neco repo edit.`);
                repos.push({ id: rid, name: flag('name') ?? id, url: flag('url') ?? url, description: flag('desc') ?? flag('description'), color: flag('color') ?? palette[repos.length % palette.length] });
            }
            else if (sub === 'edit') {
                if (at < 0)
                    die('No existe el repositorio ' + id);
                const r = { ...repos[at] };
                if (flag('name') !== undefined)
                    r.name = flag('name');
                if (flag('url') !== undefined || url)
                    r.url = flag('url') ?? url;
                if (flag('desc') !== undefined || flag('description') !== undefined)
                    r.description = flag('desc') ?? flag('description');
                if (flag('color'))
                    r.color = flag('color');
                repos[at] = r;
            }
            else if (sub === 'rm' || sub === 'remove') {
                if (at < 0)
                    die('No existe el repositorio ' + id);
                const used = p.search(`repo:${repos[at].id}`, { limit: 0 }).total;
                if (used && !flags.yes)
                    die(`${used} issues lo usan. Añade --yes para quitarlo igualmente (las issues conservan la referencia).`);
                repos.splice(at, 1);
            }
            else
                die('Subcomando desconocido: ' + sub);
            p.saveConfig({ ...cfg, repos });
            ok(sub === 'rm' || sub === 'remove' ? 'Repositorio quitado.' : 'Repositorio guardado.');
        },
    },
    sprint: {
        group: 'Flujo',
        usage: 'neco sprint [SPRINT-n] | sprint new ["Nombre"] | sprint start SPRINT-n | sprint close SPRINT-n',
        help: 'El sprint activo como tablero en la terminal; y crear, iniciar o completar sprints.',
        more: 'neco sprint                       el activo (o: neco sprint SPRINT-4)\nneco sprint ls                    todos los sprints\nneco sprint new [--board CLAVE] [--goal "…"] [--start AAAA-MM-DD] [--end AAAA-MM-DD]   se llama SPRINT-n (el código se cambia en Ajustes → General)\nneco sprint new "Lanzamiento"     con un nombre propio\nneco sprint start SPRINT-5 [--end AAAA-MM-DD] [--goal "…"]\nneco sprint close [SPRINT-4] [--to SPRINT-5|backlog]   lo pendiente pasa al indicado (o al backlog)',
        run: () => {
            const p = project();
            const cfg = p.config();
            const sub = args[0];
            if (sub === 'ls' || sub === 'list') {
                return table(p.sprints().map((x) => ({
                    id: c.bold(x.id),
                    nombre: x.name,
                    estado: x.state === 'active' ? c.green('activo') : x.state === 'planned' ? 'planificado' : c.dim('cerrado'),
                    fechas: x.start && x.end ? `${x.start} → ${x.end}` : '',
                    issues: String(p.search('sprint:' + x.id, { limit: 0 }).total),
                })), 'Sin sprints. Crea uno con: neco sprint new');
            }
            if (sub === 'new' || sub === 'create') {
                const x = p.createSprint({ board: flag('board'), name: args.slice(1).join(' ') || undefined, goal: flag('goal'), start: flag('start'), end: flag('end') });
                return ok(`${c.bold(x.id)} creado: ${x.name}`);
            }
            if (sub === 'start') {
                const x = p.startSprint(sprintOf(args[1] ?? die('Indica qué sprint: neco sprint start S-2')), { start: flag('start'), end: flag('end'), goal: flag('goal') });
                return ok(`${c.bold(x.id)} iniciado${x.end ? c.dim(' · hasta ' + x.end) : ''}`);
            }
            if (sub === 'close' || sub === 'complete') {
                const id = sprintOf(args[1] ?? 'actual');
                const to = flag('to') ? sprintOf(flag('to')) || undefined : undefined;
                p.completeSprint(id, to);
                return ok(`${c.bold(id)} completado${to ? c.dim(' · lo pendiente pasa a ' + to) : c.dim(' · lo pendiente vuelve al backlog')}`);
            }
            const sp = args[0] ? p.sprint(sprintOf(args[0])) : (p.sprints().find((s) => s.state === 'active') ?? die('No hay sprint activo. Planifícalo en el Backlog de la web.'));
            console.log(`${c.bold(sp.name)} ${c.dim([sp.start && sp.end && `${sp.start} → ${sp.end}`, sp.goal].filter(Boolean).join(' · '))}`);
            for (const s of cfg.statuses) {
                const items = p.search(`sprint:${sp.id} status:${s.id}`, { limit: 500 }).items;
                if (!items.length)
                    continue;
                console.log('\n' + hex(s.color, c.bold(`${s.name.toUpperCase()} (${items.length})`)));
                for (const i of items) {
                    const r = row(i);
                    console.log(`  ${pad(r.id, 10)} ${cut(i.title, 56)} ${c.dim(i.assignee ? '@' + r.persona : '')}${i.points != null ? c.dim(` · ${i.points}`) : ''}`);
                }
            }
        },
    },
    sync: {
        group: 'Git',
        usage: 'neco sync',
        help: 'Trae y envía los commits de la rama actual (pull + push), como el botón Sync. Cada cambio que haces con neco o con la app ya se guarda como su propio commit (Conventional Commits).',
        run: async () => {
            const p = project();
            const g = await gitStatus(p.root);
            const r = await withAuth(p.root, () => gitAction(p.root, g.repo ? 'sync' : 'init', { commitPending: p.config().git?.autoCommit === false }));
            ok(r.output || 'Hecho.');
        },
    },
    auth: {
        group: 'Git',
        usage: 'neco auth [--token [TOKEN] --user U | --passphrase [P] | --key RUTA | --check | --forget]',
        help: 'Acceso al remoto si es privado: token HTTPS o contraseña de la clave SSH. Se pide una vez y se guarda cifrado en .neco/ (nunca se sube). Sin opciones, muestra lo guardado.',
        run: async () => {
            const p = project();
            const g = await gitStatus(p.root);
            if (flags.forget) {
                forgetCredentials(p.root);
                return ok('Credenciales olvidadas.');
            }
            const tokenFlag = flags.token;
            const passFlag = flags.passphrase;
            if (tokenFlag !== undefined || passFlag !== undefined || flags.key !== undefined) {
                const patch = {};
                if (tokenFlag !== undefined) {
                    const token = typeof tokenFlag === 'string' ? tokenFlag : await ask('Token de acceso: ', true);
                    const username = flag('user') ?? loadCredentials(p.root)?.https?.username ?? ((await ask('Usuario: ')).trim() || 'git');
                    patch.https = { username, token };
                }
                if (passFlag !== undefined || flags.key !== undefined) {
                    const passphrase = typeof passFlag === 'string' ? passFlag : passFlag !== undefined ? await ask('Contraseña de la clave SSH: ', true) : loadCredentials(p.root)?.ssh?.passphrase;
                    const key = typeof flags.key === 'string' ? path.resolve(flags.key.replace(/^~(?=$|[\\/])/, os.homedir())) : loadCredentials(p.root)?.ssh?.key;
                    if (key && !fs.existsSync(key))
                        die('No encuentro la clave ' + key);
                    patch.ssh = { passphrase: passphrase || undefined, key };
                }
                const before = loadCredentials(p.root);
                saveCredentials(p.root, patch);
                if (g.remote) {
                    try {
                        ok((await gitCheckAccess(p.root)).output);
                    }
                    catch (e) {
                        forgetCredentials(p.root);
                        if (before)
                            saveCredentials(p.root, before);
                        die('No se guarda: ' + e.message);
                    }
                }
                return ok('Guardado en .neco/ (cifrado, fuera del repositorio).');
            }
            if (flags.check)
                return ok((await withAuth(p.root, () => gitCheckAccess(p.root))).output);
            const i = credentialsInfo(p.root);
            console.log(`${c.bold('Remoto')}  ${g.remote ?? c.dim('sin configurar')}`);
            if (!i.https && !i.ssh)
                console.log(c.dim('Sin credenciales guardadas: se usan las de Git del sistema. Si el remoto pide clave, neco sync la pedirá una vez.'));
            if (i.https)
                console.log(`${c.bold('HTTPS')}   token de «${i.https.username}»`);
            if (i.ssh)
                console.log(`${c.bold('SSH')}     ${[i.ssh.passphrase && 'contraseña de la clave', i.ssh.key && 'clave ' + i.ssh.key].filter(Boolean).join(' · ')}`);
            if (i.saved)
                console.log(c.dim('Guardado ' + ago(i.saved)));
        },
    },
    log: {
        group: 'Git',
        usage: 'neco log [ID] [-n 20]',
        help: 'Historial de commits del proyecto, o de una issue.',
        run: async () => {
            const p = project();
            const n = Number(flag('limit') ?? 20);
            let paths;
            if (args[0]) {
                const i = p.issue(issueId(args[0]));
                paths = [path.relative(p.root, i.file).split(path.sep).join('/'), `issues/${i.id}/`];
            }
            const list = await gitLog(p.root, { paths, limit: n });
            if (flags.json)
                return console.log(JSON.stringify(list, null, 2));
            if (!list.length)
                return console.log(c.dim('Sin commits todavía.'));
            for (const k of list)
                console.log(`${c.yellow(k.short)} ${k.subject} ${c.dim(`· ${k.author}, ${ago(k.at)}`)}${!args[0] && k.issues.length ? ' ' + c.cyan(k.issues.slice(0, 4).join(' ') + (k.issues.length > 4 ? '…' : '')) : ''}`);
        },
    },
    link: {
        group: 'Flujo',
        usage: 'neco link ID TIPO ID2',
        help: 'Vincula dos issues: bloquea, causa, relacionada, duplica, clona o implementa.',
        more: 'Ejemplos: neco link 12 bloquea 15  ·  neco link 20 causa 18 (18 queda «causada por» 20)  ·  Con algo del proyecto: neco link 12 doc:docs/guia.md  ·  Quitar: neco unlink 12 15',
        run: () => {
            const p = project();
            const id = issueId(args[0]);
            const [type, target] = args.length >= 3 ? [args[1], args[2]] : ['relacionada', args[1]];
            if (args.length === 2 && isRef(target)) {
                p.update(id, { refs: [...new Set([...(p.issue(id).refs ?? []), target])] });
                return ok(`${c.bold(id)} enlaza con ${c.bold(target)}`);
            }
            const to = issueId(target);
            const t = R.linkTypeOf(type);
            p.update(id, { links: [...p.issue(id).links.filter((l) => l.id !== to), { type: t, id: to }] });
            ok(`${c.bold(id)} ${linkLabel(t)} ${c.bold(to)}`);
        },
    },
    unlink: {
        group: '',
        usage: 'neco unlink ID ID2',
        help: '',
        run: () => {
            const p = project();
            const id = issueId(args[0]);
            if (isRef(args[1])) {
                p.update(id, { refs: (p.issue(id).refs ?? []).filter((r) => r !== args[1]) });
                return ok(`Enlace entre ${id} y ${args[1]} quitado`);
            }
            const to = issueId(args[1]);
            p.update(id, { links: p.issue(id).links.filter((l) => l.id !== to) });
            ok(`Vínculo entre ${id} y ${to} quitado`);
        },
    },
    attach: {
        group: 'Flujo',
        usage: 'neco attach ID ARCHIVO [ARCHIVO…]',
        help: 'Adjunta archivos a una issue e imprime el Markdown para enlazarlos.',
        run: () => {
            const p = project();
            const id = issueId(args[0]);
            if (args.length < 2)
                die('Indica al menos un archivo.');
            for (const src of args.slice(1)) {
                if (!fs.statSync(src, { throwIfNoEntry: false })?.isFile())
                    die('No existe el archivo ' + src);
                const { file, name } = p.attachmentTarget(id, path.basename(src));
                fs.copyFileSync(src, file, fs.constants.COPYFILE_EXCL);
                p.attached(id, name);
                const rel = `${id}/attachments/${encodeURIComponent(name)}`;
                ok(`${name} → ${c.bold(id)}   ${c.dim(/\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|mp3|wav|ogg|m4a)$/i.test(name) ? `![${name}](${rel})` : `[${name}](${rel})`)}`);
            }
        },
    },
    rm: {
        group: 'Flujo',
        usage: 'neco rm ID [--yes]',
        help: 'Borra una issue (con sus comentarios y adjuntos). Pide confirmación salvo con --yes.',
        aliases: ['delete'],
        run: async () => {
            const p = project();
            const id = issueId(args[0]);
            if (!flags.yes) {
                if (!process.stdin.isTTY)
                    die('Añade --yes para confirmar el borrado.');
                const rl = (await import('node:readline')).createInterface({ input: process.stdin, output: process.stdout });
                const a = await new Promise((r) => rl.question(`¿Borrar ${id} «${p.issue(id).title}»? Escribe el ID para confirmar: `, r));
                rl.close();
                if (a.trim().toUpperCase() !== id)
                    die('Cancelado.');
            }
            p.remove(id);
            ok(`${id} borrada`);
        },
    },
    activity: {
        group: 'Proyecto',
        usage: 'neco activity [-n 30] [--json]',
        help: 'Últimos cambios del proyecto (marca los hechos por IA).',
        run: () => {
            const p = project();
            const list = p.activity(Number(flag('limit') ?? 30));
            if (flags.json)
                return console.log(JSON.stringify(list, null, 2));
            for (const e of list)
                console.log(`${c.dim(ago(e.at).padEnd(12))} ${c.bold(e.by)}${e.agent ? c.cyan(` [IA: ${e.agent}${e.for ? ' para ' + e.for : ''}]`) : ''} ${e.field}${e.issue ? ' ' + c.bold(e.issue) : e.sprint ? ' ' + c.bold(e.sprint) : ''}${e.to !== undefined && typeof e.to !== 'object' ? c.dim(' → ' + cut(String(e.to), 40)) : ''}`);
        },
    },
    files: {
        group: 'Proyecto',
        usage: 'neco files [búsqueda] [--kind image|video|audio|doc] [--json]',
        help: 'Lista los archivos adjuntos del proyecto.',
        run: () => {
            const r = project().library({ q: args.join(' ') || undefined, kind: flag('kind'), limit: Number(flag('limit') ?? 200) });
            if (flags.json)
                return console.log(JSON.stringify(r, null, 2));
            table(r.files.map((f) => ({ issue: c.bold(f.issue), archivo: f.name, tipo: f.kind, tamaño: f.size < 1048576 ? Math.round(f.size / 1024) + ' KB' : (f.size / 1048576).toFixed(1) + ' MB', fecha: ago(f.modified) })), 'Sin archivos.');
            if (r.total > r.files.length)
                console.log(c.dim(`… ${r.total - r.files.length} más`));
        },
    },
    mcp: {
        group: 'IA',
        usage: 'neco mcp [--dir carpeta] [--agent "Nombre"] | neco mcp --config',
        help: 'Servidor MCP para agentes de IA (stdio). Con --config muestra cómo conectarlo.',
        more: 'Lo que haga la IA queda en el historial como hecho por ella (con su nombre) en nombre de la persona.\nEl nombre se toma del cliente (Claude Code, Codex…) o de --agent / NECO_AGENT.',
        run: async () => {
            if (flags.config) {
                const win = process.platform === 'win32';
                const m = mcpConfig();
                console.log(c.bold('Claude Code') + '\n  ' + m.claudeCode + '\n');
                console.log(c.bold('Codex') + '\n  ' + m.codex + '\n');
                console.log(c.bold('Claude Desktop, Cursor y otros') + c.dim(' (mcpServers en su JSON de configuración)'));
                console.log(JSON.stringify(win ? { mcpServers: { necodemicon: { command: 'cmd', args: ['/c', 'neco', 'planner', 'mcp'] } } } : m.json, null, 2));
                console.log(c.dim('\nArráncalo dentro de la carpeta del proyecto, o añade "--dir", "RUTA" a args (o la variable NECO_PROJECT).'));
                return;
            }
            await serveMcp({ dir: flag('dir') ? path.resolve(flag('dir')) : undefined, version: VERSION, agent: flag('agent') ?? process.env.NECO_AGENT });
        },
    },
    skill: {
        group: 'IA',
        usage: 'neco skill [--install [carpeta]] [--claude] [--user] [--zip archivo.zip] [--print]',
        help: 'La skill de Necodemicon para agentes de IA: instálala, empaquétala o muéstrala.',
        more: 'Es una Agent Skill (SKILL.md, estándar abierto). Cambia la carpeta según la IA:\nneco skill --install                .agents/skills del proyecto (Codex, Cursor, Gemini CLI, Copilot)\nneco skill --install --claude       .claude/skills del proyecto (Claude Code)\nneco skill --install --user         ~/.agents/skills (todos tus proyectos; con --claude, ~/.claude/skills)\nneco skill --install CARPETA        en CARPETA/necodemicon\nneco skill --zip necodemicon.zip    paquete para Claude (app o web) u otros clientes\nneco skill --print                  muestra el SKILL.md',
        run: () => {
            if (flags.print || (!flags.install && !flags.zip)) {
                if (!flags.print)
                    console.log(c.dim('(usa --install, --zip o --print; por defecto se muestra)\n'));
                return console.log(skillMarkdown(VERSION));
            }
            if (flags.zip) {
                const out = path.resolve(typeof flags.zip === 'string' ? flags.zip : 'necodemicon-skill.zip');
                fs.writeFileSync(out, skillZip(VERSION));
                return ok('Skill empaquetada en ' + out);
            }
            const sub = flags.claude ? '.claude' : '.agents';
            const base = typeof flags.install === 'string'
                ? path.resolve(flags.install.replace(/^~(?=$|[\\/])/, os.homedir()))
                : path.join(flags.user ? os.homedir() : (findRoot() ?? process.cwd()), sub, 'skills');
            const dir = path.join(base, 'necodemicon');
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, 'SKILL.md'), skillMarkdown(VERSION));
            ok('Skill instalada en ' + dir);
        },
    },
    demo: {
        group: 'Necodemicon',
        usage: 'neco demo [carpeta]',
        help: 'Crea un proyecto de ejemplo y lo abre.',
        run: () => {
            const root = createDemo(args[0] ?? 'ludocon-demo');
            register(root, { name: 'Ludocon' });
            ok('Proyecto de ejemplo creado en ' + root);
            return serve(root);
        },
    },
    update: {
        group: 'Necodemicon',
        usage: 'neco update [--check]',
        help: 'Actualiza Necodemicon a la última versión publicada.',
        aliases: ['upgrade'],
        run: () => update(),
    },
    install: {
        group: 'Necodemicon',
        usage: 'neco install | neco uninstall',
        help: 'Solo para una copia de desarrollo: añade o quita el comando «neco» del PATH.',
        run: () => devShim(true),
    },
    uninstall: { group: '', usage: '', help: '', run: () => devShim(false) },
    version: { group: '', usage: '', help: '', run: () => console.log(VERSION) },
    help: {
        group: '',
        usage: 'neco help [comando]',
        help: '',
        run: () => usage(args[0]),
    },
};
function usage(name) {
    const cmd = name ? resolve(name) : undefined;
    if (name && !cmd)
        die(`Comando desconocido: ${name}`);
    if (cmd) {
        const x = commands[cmd];
        console.log(`${c.bold(x.usage)}\n\n${x.help}${x.aliases ? c.dim(`\nTambién: ${x.aliases.join(', ')}`) : ''}${x.more ? '\n\n' + x.more : ''}`);
        return;
    }
    console.log(`${c.bold('Necodemicon')} ${VERSION} ${c.dim('· gestor de proyectos estilo Jira sobre Markdown')}\n`);
    const groups = [...new Set(Object.values(commands).map((x) => x.group))].filter(Boolean);
    for (const g of groups) {
        console.log(c.bold(g));
        for (const [k, x] of Object.entries(commands))
            if (x.group === g)
                console.log('  ' + pad(c.cyan(k), 14) + x.help);
        console.log();
    }
    console.log(c.dim('Los ID se pueden abreviar: «neco show 12» = «neco show ' + (findRoot() ? project().config().key : 'CLAVE') + '-12».'));
    console.log(c.dim('Más detalle: neco help COMANDO   ·   Salida para scripts: --json'));
}
function resolve(name) {
    return Object.keys(commands).find((k) => k === name || commands[k].aliases?.includes(name));
}
function devShim(add) {
    const cli = fileURLToPath(import.meta.url);
    if (process.platform === 'win32') {
        const bin = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Necodemicon', 'bin');
        const q = bin.replace(/'/g, "''");
        if (!add) {
            for (const n of ['neco', 'necodemicon'])
                fs.rmSync(path.join(bin, n + '.cmd'), { force: true });
            spawnSync('powershell', ['-NoProfile', '-Command', `$b='${q}';$p=[Environment]::GetEnvironmentVariable('Path','User');[Environment]::SetEnvironmentVariable('Path',((($p+'') -split ';') | Where-Object { $_ -and $_ -ne $b }) -join ';','User')`]);
            return ok('Quitado el atajo de ' + bin + ' y su entrada del PATH.');
        }
        fs.mkdirSync(bin, { recursive: true });
        for (const n of ['neco', 'necodemicon'])
            fs.writeFileSync(path.join(bin, n + '.cmd'), `@echo off\r\n"${process.execPath}" "${cli}" %*\r\n`);
        const ps = `$b='${q}';$p=[Environment]::GetEnvironmentVariable('Path','User');if(-not(($p -split ';') -contains $b)){[Environment]::SetEnvironmentVariable('Path',(($p+'').TrimEnd(';')+';'+$b),'User');'nuevo'}`;
        const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8' });
        if (r.error || r.status !== 0)
            console.error('No se pudo modificar el PATH: ' + (r.stderr || r.error?.message));
        ok(`Comando «neco» instalado en ${bin}`);
        console.log(String(r.stdout).includes('nuevo') ? 'Añadido al PATH. Abre una terminal NUEVA para usarlo.' : 'Ya estaba en el PATH.');
    }
    else {
        const bin = path.join(os.homedir(), '.local', 'bin');
        for (const n of ['neco', 'necodemicon']) {
            const f = path.join(bin, n);
            if (!add) {
                if (fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes('cli.js'))
                    fs.rmSync(f);
                continue;
            }
            fs.mkdirSync(bin, { recursive: true });
            fs.writeFileSync(f, `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`, { mode: 0o755 });
        }
        if (!add)
            return ok('Quitado el atajo de ' + bin + '.');
        ok(`Comando «neco» instalado en ${bin}`);
        if (!(process.env.PATH ?? '').split(path.delimiter).includes(bin))
            console.log(`Añade ${bin} a tu PATH (por ejemplo en ~/.bashrc: export PATH="$HOME/.local/bin:$PATH").`);
    }
}
// ───────────── Entrada ─────────────
try {
    if (flags.version && !args.length)
        console.log(VERSION);
    else {
        const name = args[0] && resolve(args[0]);
        if (name)
            args.shift();
        else if (args[0] && !fs.existsSync(args[0]) && !/^\d+$/.test(args[0]) && !/^[a-z][a-z0-9]*-\d+$/i.test(args[0])) {
            const near = Object.keys(commands).filter((k) => commands[k].group && (k.startsWith(args[0].slice(0, 2)) || args[0].startsWith(k.slice(0, 2))));
            die(`Comando desconocido: «${args[0]}».${near.length ? ' ¿Querías decir ' + near.map((k) => c.bold(k)).join(' o ') + '?' : ''} Mira «neco help».`);
        }
        const cmd = name || 'open';
        // Los comandos de consulta usan el índice: si nadie lo mantiene al día, se pone al día ahora (solo lo que cambió).
        if (!flags.help && ['status', 'ls', 'mine', 'sprint', 'show', 'log', 'activity'].includes(cmd) && findRoot()) {
            let shown = false;
            await project().ready({
                onProgress: (pr) => {
                    if (pr.phase === 'done' || !process.stderr.isTTY || pr.total < 5000)
                        return;
                    shown = true;
                    process.stderr.write(`\r${c.dim(`Indexando ${pr.phase === 'scan' ? 'archivos' : pr.phase === 'parse' ? 'issues' : 'historial'}: ${pr.done} de ${pr.total}…`)}   `);
                },
            });
            if (shown)
                process.stderr.write('\r' + ' '.repeat(60) + '\r');
        }
        if (flags.help)
            usage(cmd === 'open' && !name ? undefined : cmd);
        else
            await commands[cmd].run();
        // Cada escritura se guarda como su propio commit (en segundo plano): hay que esperar a que terminen antes de salir.
        const errs = await flushCommits();
        if (errs.length)
            console.error(c.yellow('⚠ ') + 'Guardado en disco, pero no se pudo hacer commit: ' + errs[0]);
    }
}
catch (e) {
    await flushCommits().catch(() => []);
    die(e.message);
}
/** Actualiza la instalación global con la última versión compilada publicada en GitHub (sin usar git). */
async function update() {
    const read = () => {
        try {
            return JSON.parse(fs.readFileSync(path.join(HOME, 'dist', 'build.json'), 'utf8'));
        }
        catch {
            return undefined;
        }
    };
    const local = read();
    if (fs.existsSync(path.join(HOME, '.git')) || !local) {
        console.log(`Estás usando una copia de desarrollo de Necodemicon (${HOME}).`);
        console.log(`Para la versión publicada, instálala con:\n  pnpm add -g ${SOURCE}\n(o npm install -g ${SOURCE}); después «neco update» la mantendrá al día.`);
        process.exit(1);
    }
    process.stdout.write(`Necodemicon ${local.version} (${local.commit.slice(0, 7)}) · buscando novedades… `);
    let remote;
    try {
        // Primero la API (sin caché: lo recién publicado se ve al momento); si se agota su límite, el CDN de raw (puede tardar ~5 min).
        let r = await fetch(`https://api.github.com/repos/${REPO}/contents/dist/build.json?ref=${CHANNEL}`, {
            headers: { Accept: 'application/vnd.github.raw+json' },
            signal: AbortSignal.timeout(15_000),
        }).catch(() => undefined);
        if (!r || (!r.ok && r.status !== 404))
            r = await fetch(`https://raw.githubusercontent.com/${REPO}/${CHANNEL}/dist/build.json?t=${Date.now()}`, { signal: AbortSignal.timeout(15_000) });
        if (r.status === 404) {
            console.error(`\nTodavía no hay ninguna versión publicada en la rama «${CHANNEL}» de ${REPO}.`);
            process.exit(1);
        }
        if (!r.ok)
            throw new Error('HTTP ' + r.status);
        remote = (await r.json());
    }
    catch (e) {
        console.error(`\nNo se pudo consultar GitHub (${e.message}). ¿Hay conexión a internet?`);
        process.exit(1);
    }
    if (remote.commit === local.commit) {
        // ¿Hay algo subido a main que todavía se está compilando? (la rama «release» se genera en 1-2 minutos)
        const building = await fetch(`https://api.github.com/repos/${REPO}/actions/runs?branch=main&per_page=1`, {
            headers: { Accept: 'application/vnd.github+json' },
            signal: AbortSignal.timeout(8_000),
        })
            .then((x) => (x.ok ? x.json() : undefined))
            .then((d) => d?.workflow_runs?.[0])
            .catch(() => undefined);
        if (building && building.status !== 'completed' && building.head_sha !== local.commit)
            console.log(`ya tienes la última versión publicada, pero se está publicando una nueva (${building.head_sha.slice(0, 7)}). Prueba otra vez en un par de minutos.`);
        else
            console.log('ya tienes la última versión.');
        return;
    }
    console.log(`hay una versión nueva: ${remote.version} (${remote.commit.slice(0, 7)}, ${remote.date.slice(0, 10)}).`);
    try {
        const r = await fetch(`https://api.github.com/repos/${REPO}/compare/${local.commit}...${remote.commit}`, {
            headers: { Accept: 'application/vnd.github+json' },
            signal: AbortSignal.timeout(10_000),
        });
        if (r.ok) {
            const d = (await r.json());
            const msgs = (d.commits ?? []).map((c) => c.commit.message.split('\n')[0]).reverse();
            if (msgs.length)
                console.log(msgs.slice(0, 12).map((m) => '  · ' + m).join('\n') + (msgs.length > 12 ? `\n  … y ${msgs.length - 12} más` : ''));
        }
    }
    catch { }
    if (flags.check)
        return;
    // Se reinstala con el mismo gestor con el que se instaló (pnpm guarda sus paquetes globales en una carpeta «pnpm»).
    const pm = /[\\/](\.?pnpm)[\\/]/i.test(HOME) ? 'pnpm' : 'npm';
    const args = pm === 'pnpm' ? ['add', '-g', SOURCE] : ['install', '-g', SOURCE];
    console.log(`\n» ${pm} ${args.join(' ')}`);
    const r = spawnSync(pm, args, { stdio: 'inherit', shell: process.platform === 'win32' });
    if (r.status !== 0) {
        console.error(`\nLa actualización ha fallado. Prueba a mano: ${pm} ${args.join(' ')}`);
        process.exit(1);
    }
    const now = read();
    console.log(`\nActualizado a ${now?.version ?? remote.version} (${(now?.commit ?? remote.commit).slice(0, 7)}). Si tienes el dashboard abierto, vuelve a lanzarlo.`);
}
