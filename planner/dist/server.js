import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { DEFAULT_ATTACHMENT_LIMIT_MB } from './types.js';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail, Problem } from './config.js';
import { createDemo } from './demo.js';
import { gitAction, gitBranches, gitCheckAccess, gitLog, gitShow, gitStatus } from './git.js';
import { credentialsInfo, forgetCredentials, loadCredentials, saveCredentials } from './credentials.js';
import { hubSettings, pin, projectAsset, register, registry, saveHubSettings, scan, summaries, unregister } from './registry.js';
import { profile } from './profile.js';
import { agentsBlock, MCP_FILES, mcpConfig, skillDirs, skillMarkdown, skillVersionOf, skillZip } from './skill.js';
import { stats } from './stats.js';
import { initProject, isProject, mimeOf, Project, whoami } from './store.js';
const VERSION = (() => {
    try {
        return JSON.parse(fs.readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')).version;
    }
    catch {
        return '?';
    }
})();
/** Proyectos recientes (los abiertos alguna vez), del registro del equipo. */
export function recentProjects() {
    return registry()
        .filter((r) => r.opened && isProject(r.path))
        .sort((x, y) => (y.opened ?? '').localeCompare(x.opened ?? ''))
        .slice(0, 15)
        .map((r) => ({ path: r.path, name: r.name, opened: r.opened }));
}
const remember = (p) => register(p.root, { opened: true, name: p.config().name });
/** Servidor local: API JSON, eventos de cambios (SSE) y la interfaz web. */
/** A partir de cuántas issues la web deja de cargarlas todas y pide solo lo que muestra. */
export const LARGE = Number(process.env.NECO_LARGE ?? 3000);
async function receiveAttachment(req, project, save) {
    const mb = project.config().attachmentLimitMB ?? DEFAULT_ATTACHMENT_LIMIT_MB;
    const limit = mb * 1024 * 1024;
    const checkSize = (size) => {
        if (size > limit)
            fail(413, `El archivo supera el límite de ${mb} MB.`);
    };
    checkSize(Number(req.headers['content-length'] ?? 0));
    const temporary = path.join(project.root, '.neco-upload-' + randomUUID() + '.tmp');
    const file = await fs.promises.open(temporary, 'wx', 0o600);
    try {
        try {
            let size = 0;
            for await (const chunk of req.iterator({ destroyOnReturn: false })) {
                size += chunk.length;
                if (size <= limit)
                    await file.writeFile(chunk);
            }
            checkSize(size);
        }
        finally {
            await file.close();
        }
        return save(temporary);
    }
    finally {
        await fs.promises.rm(temporary, { force: true });
    }
}
const NAMED = ['statuses', 'types', 'priorities', 'views'];
export function createServer(o = {}) {
    let project = o.root && isProject(o.root) ? new Project(o.root).enableCommits() : undefined;
    // Dentro de un proyecto de Necodemicon 2 la lista de proyectos la lleva él.
    if (project && !o.standalone)
        remember(project);
    /** Abre el índice del proyecto y lo pone al día en segundo plano (avisando del progreso). */
    const index = (p) => {
        const ix = p.useIndex();
        if (!ix) {
            console.warn('Aviso: este Node no incluye SQLite (node:sqlite). Funciona igual, pero con proyectos grandes será lento: usa Node 22 o posterior.');
            return;
        }
        ix.onProgress = (pr) => broadcast('index', pr);
        void ix
            .sync()
            .then((r) => {
            ix.markFresh();
            if (r.changed || r.removed)
                broadcast('change', ['issues/']);
        })
            .catch((e) => console.error('Índice:', e.message));
    };
    const assets = o.assets ?? fileURLToPath(new URL('./web/', import.meta.url));
    const clients = new Set();
    let watcher;
    let pending;
    const changed = new Set();
    const broadcast = (event, data) => {
        for (const c of clients)
            c.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n');
    };
    let privateWatcher;
    const note = (f) => {
        const name = f.split(path.sep).join('/');
        if (!name || name.startsWith('.neco/') || name.startsWith('.git/') || name === '.git' || name.includes('node_modules') || name.endsWith('.tmp'))
            return;
        changed.add(name);
        clearTimeout(pending);
        pending = setTimeout(() => {
            const list = [...changed];
            changed.clear();
            try {
                project?.index?.refreshPaths(list);
            }
            catch { }
            broadcast('change', list);
        }, 120);
    };
    const watch = () => {
        watcher?.close();
        privateWatcher?.close();
        watcher = privateWatcher = undefined;
        if (!project)
            return;
        try {
            watcher = fs.watch(project.root, { recursive: true }, (_e, f) => note(String(f ?? '')));
            watcher.on('error', () => { });
            const mine = project.privateRoot;
            if (!mine.startsWith(project.root + path.sep)) {
                fs.mkdirSync(path.join(mine, 'issues'), { recursive: true });
                privateWatcher = fs.watch(mine, { recursive: true }, (_e, f) => note(String(f ?? '')));
                privateWatcher.on('error', () => { });
            }
        }
        catch {
            // Sin vigilancia recursiva: la interfaz recarga tras cada acción propia.
        }
    };
    watch();
    if (project)
        index(project);
    // Mientras el servidor vigila, el índice está al día: el CLI y el MCP pueden usarlo sin volver a recorrer el disco.
    const fresh = setInterval(() => project?.index?.markFresh(), 30_000);
    fresh.unref();
    const open = (dir, create) => {
        const root = path.resolve(dir);
        if (create)
            initProject(root, create);
        project?.index?.close();
        project = new Project(root).enableCommits();
        remember(project);
        index(project);
        watch();
        broadcast('project', { root });
        return project;
    };
    const need = () => project ?? fail(409, 'No hay ningún proyecto abierto.');
    // El equipo es el de Necodemicon: se le pregunta como mucho cada 15 segundos, o cuando avisa de que ha cambiado.
    let team;
    const withTeam = async (p) => {
        const config = p.config();
        if (!o.ai?.members)
            return { config, mine: undefined };
        const key = JSON.stringify(config.members);
        if (team?.key !== key || Date.now() - team.at > 15_000)
            team = { key, at: Date.now(), list: Promise.resolve(o.ai.members(config.members)).catch(() => null) };
        const members = await team.list;
        const mine = members?.find((m) => m.me);
        if (mine && !process.env.NECO_USER)
            p.as = mine.id;
        return { config: members ? { ...config, members } : config, mine };
    };
    /** La configuración con los nombres de serie en el idioma de la interfaz. En el fichero siguen como estaban: lo comparte el equipo. */
    const named = (config) => {
        const lang = o.speech?.current()?.lang;
        return lang ? { ...config, ...Object.fromEntries(NAMED.map((k) => [k, config[k]?.map((x) => ({ ...x, name: o.speech.name(x.name, lang) }))])) } : config;
    };
    /** Al guardar, los nombres que no se han tocado vuelven a ser los del fichero. */
    const unnamed = (config, before) => {
        const shown = named(before);
        if (shown !== before)
            for (const k of NAMED)
                config[k]?.forEach((x) => { const i = before[k]?.findIndex((y) => y.id === x.id) ?? -1; if (i >= 0 && shown[k][i].name === x.name)
                    x.name = before[k][i].name; });
        return config;
    };
    const server = http.createServer(async (req, res) => {
        const send = (status, body) => {
            res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify(body));
        };
        try {
            // Solo se aceptan peticiones locales (evita DNS rebinding y CSRF).
            const host = (req.headers.host ?? '').replace(/:\d+$/, '');
            if (!['127.0.0.1', 'localhost', '[::1]'].includes(host))
                fail(403, 'Host no permitido.');
            const origin = req.headers.origin;
            if (req.method !== 'GET' && req.method !== 'HEAD' && origin && !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(origin))
                fail(403, 'Origen no permitido.');
            const url = new URL(req.url ?? '/', 'http://localhost');
            if (o.standalone && ['/launcher', '/projects', '/dashboard'].includes(url.pathname)) {
                res.writeHead(302, { Location: '/board' }).end();
                return;
            }
            const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
            /** Imagen guardada con nombre único: se puede cachear para siempre. */
            const sendImage = (file) => {
                res.writeHead(200, {
                    'Content-Type': mimeOf(file),
                    'Content-Length': fs.statSync(file).size,
                    'Cache-Control': 'public, max-age=31536000, immutable',
                    'X-Content-Type-Options': 'nosniff',
                    'Content-Security-Policy': "default-src 'none'; sandbox",
                });
                if (req.method === 'HEAD')
                    return res.end();
                return fs.createReadStream(file).pipe(res);
            };
            const raw = async (limit) => {
                const chunks = [];
                let size = 0;
                for await (const ch of req) {
                    size += ch.length;
                    if (size > limit)
                        fail(413, `El archivo supera ${Math.round(limit / 1048576)} MB.`);
                    chunks.push(ch);
                }
                return Buffer.concat(chunks);
            };
            const body = async () => {
                const chunks = [];
                let size = 0;
                for await (const c of req) {
                    size += c.length;
                    if (size > 4 * 1024 * 1024)
                        fail(413, 'Petición demasiado grande.');
                    chunks.push(c);
                }
                const text = Buffer.concat(chunks).toString('utf8');
                if (!text)
                    return {};
                try {
                    return JSON.parse(text);
                }
                catch {
                    return fail(400, 'JSON inválido.');
                }
            };
            if (parts[0] === 'api') {
                const [, a, b, c, d] = parts;
                const m = req.method;
                if (a === 'instance' && m === 'GET')
                    return send(200, { current: project?.root ?? null, standalone: !!o.standalone });
                if (a === 'ai') {
                    if (!o.ai)
                        fail(404, 'La IA solo está disponible al abrir el planner desde Necodemicon.');
                    if (!b && m === 'GET')
                        return send(200, await o.ai.info());
                    if (b === 'work' && m === 'POST') {
                        const w = await body();
                        if (typeof w.issue !== 'string' || !need().exists(w.issue))
                            fail(400, 'Ticket desconocido.');
                        return send(200, await o.ai.work(w));
                    }
                    fail(404, 'Ruta desconocida.');
                }
                if (a === 'refs') {
                    if (!o.ai?.searchRefs || !o.ai.resolveRefs)
                        fail(404, 'Los enlaces al proyecto se buscan al abrir el planner desde Necodemicon.');
                    if (!b && m === 'GET')
                        return send(200, await o.ai.searchRefs(url.searchParams.get('q') ?? '', url.searchParams.get('kind') ?? ''));
                    if (b === 'resolve' && m === 'POST')
                        return send(200, await o.ai.resolveRefs(((await body()).ids ?? []).map(String).slice(0, 200)));
                    fail(404, 'Ruta desconocida.');
                }
                if (o.standalone && ['launcher', 'hub', 'open', 'browse'].includes(a))
                    fail(404, 'Esta instancia sirve únicamente el Planner del proyecto.');
                // Eventos en vivo
                if (a === 'events') {
                    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
                    res.write('retry: 2000\n\n');
                    clients.add(res);
                    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
                    req.on('close', () => {
                        clearInterval(ping);
                        clients.delete(res);
                    });
                    return;
                }
                // Changelog de Necodemicon (generado al compilar a partir de su historial de Git)
                if (a === 'changelog' && m === 'GET') {
                    let data = { releases: [] };
                    try {
                        data = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./changelog.json', import.meta.url)), 'utf8'));
                    }
                    catch { }
                    return send(200, { version: VERSION, repo: 'https://github.com/Indenaiten/necodemicon', ...data });
                }
                // Selector de proyectos (estilo «abrir bóveda»)
                if (a === 'launcher' && m === 'GET')
                    return send(200, { current: project?.root ?? null, recent: recentProjects(), home: os.homedir(), user: whoami() });
                // Panel de todos los proyectos del equipo
                if (a === 'hub' && !b && m === 'GET')
                    return send(200, { current: project?.root ?? null, home: os.homedir(), user: whoami(), settings: hubSettings(), projects: await summaries() });
                if (a === 'hub' && b === 'settings' && m === 'PUT')
                    return send(200, saveHubSettings(await body()));
                if (a === 'hub' && b === 'asset' && m === 'GET') {
                    const file = projectAsset(url.searchParams.get('project') ?? '', url.searchParams.get('file') ?? '') ?? fail(404, 'Proyecto desconocido.');
                    return sendImage(file);
                }
                if (a === 'hub' && !b && m === 'POST') {
                    const input = await body();
                    const { action, path: dir, pinned, depth } = input;
                    if (action === 'scan')
                        return send(200, scan(typeof dir === 'string' && dir ? dir : os.homedir(), Math.min(Number(depth) || 4, 6)));
                    if (typeof dir !== 'string' || !dir)
                        fail(400, 'Indica una carpeta.');
                    if (action === 'add') {
                        if (!isProject(dir))
                            fail(404, 'Esa carpeta no es un proyecto de Necodemicon.');
                        register(dir, { name: new Project(dir).config().name });
                        return send(200, { ok: true });
                    }
                    if (action === 'remove') {
                        if (project && path.resolve(project.root) === path.resolve(dir))
                            fail(409, 'Es el proyecto abierto: abre otro antes de quitarlo de la lista.');
                        unregister(dir);
                        return send(200, { ok: true });
                    }
                    if (action === 'pin') {
                        pin(dir, !!pinned);
                        return send(200, { ok: true });
                    }
                    if (action === 'edit') {
                        // Nombre, descripción y repositorios de un proyecto, desde el panel general.
                        if (!isProject(dir))
                            fail(404, 'Esa carpeta no es un proyecto de Necodemicon.');
                        const same = project && path.resolve(project.root).toLowerCase() === path.resolve(dir).toLowerCase();
                        const target = same ? project : new Project(dir).enableCommits();
                        const cfg = target.config();
                        const next = {
                            ...cfg,
                            ...(typeof input.name === 'string' ? { name: input.name.trim() } : {}),
                            ...(typeof input.description === 'string' ? { description: input.description.trim() || undefined } : {}),
                            ...(Array.isArray(input.repos) ? { repos: input.repos } : {}),
                        };
                        target.saveConfig(next);
                        register(dir, { name: next.name });
                        return send(200, { ok: true });
                    }
                    fail(400, 'Acción desconocida.');
                }
                if (a === 'browse' && m === 'GET') {
                    const dir = path.resolve(url.searchParams.get('path') || os.homedir());
                    let entries = [];
                    try {
                        entries = fs.readdirSync(dir, { withFileTypes: true });
                    }
                    catch {
                        fail(404, 'No se puede leer la carpeta.');
                    }
                    const roots = process.platform === 'win32'
                        ? 'CDEFGHIJKLMNOPQRSTUVWXYZ'
                            .split('')
                            .map((l) => l + ':\\')
                            .filter((r) => fs.existsSync(r))
                        : ['/'];
                    return send(200, {
                        path: dir,
                        parent: path.dirname(dir) === dir ? null : path.dirname(dir),
                        isProject: isProject(dir),
                        roots,
                        dirs: entries
                            .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
                            .map((e) => ({ name: e.name, project: isProject(path.join(dir, e.name)) }))
                            .sort((x, y) => Number(y.project) - Number(x.project) || x.name.localeCompare(y.name)),
                    });
                }
                if (a === 'open' && m === 'POST') {
                    const { path: dir, create, name, key, demo } = await body();
                    if (typeof dir !== 'string' || !dir)
                        fail(400, 'Indica una carpeta.');
                    if (demo) {
                        if (isProject(dir))
                            fail(409, 'Ya hay un proyecto en esa carpeta.');
                        createDemo(dir);
                    }
                    else if (!create && !isProject(dir))
                        fail(404, 'Esa carpeta no es un proyecto. Puedes crearlo.');
                    const p = open(dir, create ? { name, key } : undefined);
                    return send(200, { root: p.root });
                }
                const p = need();
                const boards = (url.searchParams.get('boards') ?? '').split(',').filter(k => /^[A-Z][A-Z0-9]*$/.test(k));
                if (a === 'brief' && b) {
                    if (!c && m === 'GET')
                        return send(200, p.brief(b));
                    if ((!c && m === 'PUT') || (c === 'notes' && m === 'POST')) {
                        const input = await body();
                        return send(200, p.saveBrief(b, input.body, input.previous, c === 'notes'));
                    }
                    if (c === 'attachments' && d && m === 'PUT') {
                        await receiveAttachment(req, p, temporary => p.briefAttachment(b, d, temporary));
                        return send(201, { ok: true });
                    }
                    if (c === 'attachments' && d && m === 'GET') {
                        const file = p.briefAttachment(b, d);
                        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(path.basename(file)), 'X-Content-Type-Options': 'nosniff' });
                        return fs.createReadStream(file).pipe(res);
                    }
                }
                if (a === 'project' && m === 'GET') {
                    const count = p.index ? Math.max(p.index.count(), p.index.files) : undefined;
                    const { config, mine } = await withTeam(p);
                    return send(200, {
                        root: p.root,
                        config: named(config),
                        me: p.me(),
                        user: mine?.name ?? p.user,
                        count,
                        large: !!p.index && (count ?? 0) > LARGE,
                        indexing: p.index?.building ? p.index.progress : undefined,
                    });
                }
                if (a === 'config' && m === 'PUT') {
                    const { config, renames } = await body();
                    // Las personas se cambian en Necodemicon; lo que manda la web lleva además su foto y su papel.
                    if (o.ai?.members)
                        config.members = p.config().members;
                    p.saveConfig(unnamed(config, p.config()), renames);
                    return send(200, named((await withTeam(p)).config));
                }
                if (a === 'profile' && m === 'GET') {
                    try {
                        return send(200, profile(p, b || p.me()));
                    }
                    catch (e) {
                        return fail(e.status ?? 500, e.message);
                    }
                }
                if (a === 'search' && m === 'GET')
                    return send(200, p.searchAll(url.searchParams.get('q') ?? '', { limit: Math.min(100, Number(url.searchParams.get('limit')) || 30) }));
                if (a === 'issues') {
                    if (!b && m === 'GET') {
                        const sp = url.searchParams;
                        // Consulta paginada (índice): ?q=&sort=&order=&limit=&offset=
                        if (p.index && (sp.has('q') || sp.has('limit') || sp.has('offset') || sp.has('sort')))
                            return send(200, p.index.query({ q: sp.get('q') ?? '', sort: sp.get('sort') ?? undefined, order: sp.get('order') ?? undefined, limit: Number(sp.get('limit') ?? 100), offset: Number(sp.get('offset') ?? 0) }));
                        return send(200, p.issues());
                    }
                    if (b === '_counts' && m === 'GET') {
                        if (!p.index)
                            fail(501, 'Sin índice.');
                        return send(200, p.index.counts(url.searchParams.get('q') ?? '', url.searchParams.get('by') ?? 'status', url.searchParams.has('points')));
                    }
                    if (b === '_lookup' && m === 'GET') {
                        const ids = (url.searchParams.get('ids') ?? '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean).slice(0, 2000);
                        return send(200, p.index ? p.index.lookup(ids) : p.issues().filter((i) => ids.includes(i.id)));
                    }
                    if (!b && m === 'POST')
                        return send(201, p.create(await body()));
                    if (b && !c && m === 'GET')
                        return send(200, p.detail(b));
                    if (b && !c && m === 'PATCH')
                        return send(200, p.update(b, await body()));
                    if (b && !c && m === 'DELETE')
                        return send(200, p.remove(b));
                    if (b && c === 'publish' && m === 'POST')
                        return send(200, p.publish(b));
                    if (b && c === 'answer' && m === 'PUT')
                        return send(200, p.answer(b, (await body()).value));
                    if (b && c === 'comments') {
                        if (!d && m === 'POST') {
                            const input = await body();
                            return send(201, p.addComment(b, input.body, input.kind, input.minutes));
                        }
                        if (d && m === 'PATCH')
                            return send(200, p.editComment(b, d, (await body()).body));
                        if (d && m === 'DELETE')
                            return send(200, p.deleteComment(b, d));
                    }
                    if (b && c === 'commits' && m === 'GET') {
                        const i = p.issue(b);
                        const rel = (f) => path.relative(p.root, f).split(path.sep).join('/');
                        const paths = [rel(i.file), 'issues/' + i.id + '/'];
                        if (d)
                            return send(200, await gitShow(p.root, d, paths));
                        return send(200, await gitLog(p.root, { paths, limit: 100 }));
                    }
                    if (b && c === 'attachments' && d) {
                        if (m === 'GET' || m === 'HEAD') {
                            const file = p.attachmentPath(b, d);
                            const size = fs.statSync(file).size;
                            const type = mimeOf(file);
                            const headers = {
                                'Content-Type': type,
                                'Accept-Ranges': 'bytes',
                                'Cache-Control': 'no-cache',
                                'X-Content-Type-Options': 'nosniff',
                                'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox",
                                'Content-Disposition': (type.startsWith('image/svg') || !/^(image|video|audio)\/|^application\/pdf$|^text\/plain/.test(type) || url.searchParams.has('download')
                                    ? 'attachment'
                                    : 'inline') +
                                    "; filename*=UTF-8''" +
                                    encodeURIComponent(path.basename(file)),
                            };
                            const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
                            if (range && size) {
                                let start = range[1] ? Number(range[1]) : size - Number(range[2]);
                                let end = range[1] && range[2] ? Number(range[2]) : size - 1;
                                start = Math.max(0, start);
                                end = Math.min(end, size - 1);
                                if (start > end) {
                                    res.writeHead(416, { 'Content-Range': 'bytes */' + size });
                                    return res.end();
                                }
                                res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
                                if (m === 'HEAD')
                                    return res.end();
                                return fs.createReadStream(file, { start, end }).pipe(res);
                            }
                            res.writeHead(200, { ...headers, 'Content-Length': size });
                            if (m === 'HEAD')
                                return res.end();
                            return fs.createReadStream(file).pipe(res);
                        }
                        if (m === 'PUT') {
                            p.issue(b);
                            const attachment = await receiveAttachment(req, p, temporary => {
                                const { file, name } = p.attachmentTarget(b, d);
                                fs.renameSync(temporary, file);
                                return p.attached(b, name);
                            });
                            return send(201, attachment);
                        }
                        if (m === 'DELETE')
                            return send(200, p.deleteAttachment(b, d));
                    }
                }
                if (a === 'sprints') {
                    if (b === 'rankings' && m === 'GET')
                        return send(200, p.closedRankings());
                    if (!b && m === 'GET')
                        return send(200, p.sprints());
                    if (!b && m === 'POST')
                        return send(201, p.createSprint(await body()));
                    if (b && !c && m === 'PATCH')
                        return send(200, p.updateSprint(b, await body()));
                    if (b && !c && m === 'DELETE')
                        return send(200, p.deleteSprint(b));
                    if (b && c === 'start' && m === 'POST')
                        return send(200, p.startSprint(b, await body()));
                    if (b && c === 'complete' && m === 'POST')
                        return send(200, p.completeSprint(b, (await body()).moveTo));
                    if (b && c === 'history' && m === 'GET')
                        return send(200, p.sprintLog(b));
                }
                if (a === 'templates') {
                    if (!b && m === 'GET')
                        return send(200, p.templates());
                    if (b === '_gallery' && m === 'GET')
                        return send(200, p.templateGallery());
                    if (b === '_gallery' && m === 'POST')
                        return send(200, { added: p.addGalleryTemplates((await body()).slugs) });
                    if (m === 'PUT')
                        return send(200, p.saveTemplate(await body(), b));
                    if (!b && m === 'POST')
                        return send(201, p.saveTemplate(await body()));
                    if (b && m === 'DELETE')
                        return send(200, p.deleteTemplate(b));
                }
                if (a === 'activity' && m === 'GET')
                    return send(200, p.activity(Number(url.searchParams.get('limit')) || 200, boards));
                if (a === 'stats' && m === 'GET')
                    return send(200, stats(p, url.searchParams.get('sprint') ?? undefined, boards));
                if (a === 'git') {
                    if (b === 'branches' && m === 'GET')
                        return send(200, await gitBranches(p.root));
                    // Credenciales guardadas (cifradas en .neco/, fuera del repositorio)
                    if (b === 'auth' && m === 'GET')
                        return send(200, credentialsInfo(p.root));
                    if (b === 'auth' && m === 'DELETE') {
                        const k = url.searchParams.get('kind');
                        return send(200, forgetCredentials(p.root, k === 'https' || k === 'ssh' ? k : undefined));
                    }
                    if (b === 'auth' && m === 'PUT') {
                        const x = (await body());
                        const patch = {};
                        if (x.https) {
                            const username = String(x.https.username ?? '').trim();
                            const token = String(x.https.token ?? '');
                            if (!token)
                                fail(400, 'Falta el token o la contraseña.');
                            patch.https = { username: username || 'git', token };
                        }
                        if (x.ssh)
                            patch.ssh = { passphrase: x.ssh.passphrase ? String(x.ssh.passphrase) : undefined, key: x.ssh.key ? String(x.ssh.key).trim() : undefined };
                        if (patch.ssh?.key && !fs.existsSync(patch.ssh.key))
                            fail(400, 'No encuentro la clave ' + patch.ssh.key + '.');
                        const before = loadCredentials(p.root);
                        const info = saveCredentials(p.root, patch);
                        if (x.check) {
                            try {
                                await gitCheckAccess(p.root);
                            }
                            catch (e) {
                                // Como IntelliJ: lo que no funciona no se guarda.
                                forgetCredentials(p.root);
                                if (before)
                                    saveCredentials(p.root, before);
                                throw e;
                            }
                        }
                        return send(200, info);
                    }
                    if (b === 'log' && !c && m === 'GET')
                        return send(200, await gitLog(p.root, { limit: Number(url.searchParams.get('limit')) || 50, skip: Number(url.searchParams.get('skip')) || 0 }));
                    if (b === 'log' && c && m === 'GET')
                        return send(200, await gitShow(p.root, c));
                    if (!b && m === 'GET')
                        return send(200, await gitStatus(p.root));
                    if (!b && m === 'POST') {
                        const { action, message, remote, branch } = await body();
                        return send(200, await gitAction(p.root, action, { message, remote, branch, commitPending: p.config().git?.autoCommit === false }));
                    }
                }
                if (a === 'assets' && b && (m === 'GET' || m === 'HEAD'))
                    return sendImage(p.assetPath(b));
                // IA: skill (estándar Agent Skills), MCP e instrucciones para agentes (AGENTS.md / CLAUDE.md / GEMINI.md)
                if (a === 'ai' && !b && m === 'GET') {
                    const read = (f) => {
                        try {
                            return fs.readFileSync(f, 'utf8');
                        }
                        catch {
                            return null;
                        }
                    };
                    const skillAt = (base) => {
                        const md = read(path.join(base, 'necodemicon', 'SKILL.md'));
                        return md === null ? null : (skillVersionOf(md) ?? '?');
                    };
                    const win = process.platform === 'win32';
                    const cfg = mcpConfig('neco', p.root);
                    const c = p.config();
                    const block = agentsBlock({ name: c.name, key: c.key, root: p.root, here: true });
                    const agentsFile = (f) => {
                        const t = read(path.join(p.root, f));
                        if (t === null)
                            return { file: f, exists: false, block: false, current: false };
                        const m = /<!-- necodemicon:start -->[\s\S]*?<!-- necodemicon:end -->\n?/.exec(t);
                        return { file: f, exists: true, block: !!m, current: !!m && m[0].trim() === block.trim() };
                    };
                    const mcpFile = (client) => {
                        const t = MCP_FILES[client] && read(path.join(p.root, MCP_FILES[client].file));
                        if (!t)
                            return false;
                        try {
                            return !!JSON.parse(t)[MCP_FILES[client].key]?.necodemicon;
                        }
                        catch {
                            return false;
                        }
                    };
                    return send(200, {
                        version: VERSION,
                        os: process.platform,
                        skills: Object.fromEntries(Object.entries(skillDirs(p.root)).map(([k, d]) => [k, { dir: d.shown, version: skillAt(d.base) }])),
                        skill: skillMarkdown(VERSION),
                        claudeCode: cfg.claudeCode,
                        codex: cfg.codex,
                        claudeCodeGlobal: cfg.claudeCodeGlobal,
                        codexGlobal: cfg.codexGlobal,
                        gemini: `gemini mcp add necodemicon neco mcp`,
                        geminiGlobal: `gemini mcp add --scope user necodemicon neco mcp --dir "${p.root}"`,
                        root: p.root,
                        json: win ? { mcpServers: { necodemicon: { command: 'cmd', args: ['/c', 'neco', 'mcp', '--dir', p.root] } } } : { mcpServers: { necodemicon: { command: 'neco', args: ['mcp', '--dir', p.root] } } },
                        mcpFiles: Object.fromEntries(Object.keys(MCP_FILES).map((k) => [k, { file: MCP_FILES[k].file, done: mcpFile(k) }])),
                        agents: { block, elsewhere: agentsBlock({ name: c.name, key: c.key, root: p.root, here: false }), files: ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'].map(agentsFile) },
                    });
                }
                if (a === 'ai' && b === 'skill.zip' && m === 'GET') {
                    const zipped = skillZip(VERSION);
                    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': zipped.length, 'Content-Disposition': 'attachment; filename="necodemicon-skill.zip"', 'Cache-Control': 'no-store' });
                    return res.end(zipped);
                }
                if (a === 'ai' && b === 'install' && m === 'POST') {
                    // where: agents-project (.agents/skills: Codex, Cursor, Gemini CLI, Copilot) · claude-project (.claude/skills: Claude Code)
                    //        agents-user (~/.agents/skills) · claude-user (~/.claude/skills)
                    const { where = 'agents-project' } = (await body());
                    const d = skillDirs(p.root)[where];
                    if (!d)
                        fail(400, 'Destino desconocido.');
                    if (where.endsWith('-user')) {
                        const dir = path.join(d.base, 'necodemicon');
                        fs.mkdirSync(dir, { recursive: true });
                        fs.writeFileSync(path.join(dir, 'SKILL.md'), skillMarkdown(VERSION));
                        return send(200, { ok: true, dir });
                    }
                    // En el proyecto: va al repositorio, con su commit (así el resto del equipo la tiene al hacer pull).
                    const rel = path.relative(p.root, path.join(d.base, 'necodemicon', 'SKILL.md')).split(path.sep).join('/');
                    p.writeProjectFiles({ [rel]: skillMarkdown(VERSION) }, { type: 'chore', scope: 'ia', subject: `skill de Necodemicon v${VERSION} en ${d.shown}` });
                    return send(200, { ok: true, dir: path.join(d.base, 'necodemicon') });
                }
                if (a === 'ai' && b === 'mcp' && m === 'POST') {
                    // Añade el servidor MCP a la configuración del proyecto de Cursor, VS Code (Copilot) o Gemini CLI.
                    const { client } = (await body());
                    const f = client ? MCP_FILES[client] : undefined;
                    if (!f)
                        fail(400, 'Cliente desconocido.');
                    const file = path.join(p.root, f.file);
                    let json = {};
                    try {
                        const t = fs.readFileSync(file, 'utf8');
                        if (t.trim())
                            json = JSON.parse(t);
                    }
                    catch (e) {
                        if (e.code !== 'ENOENT')
                            fail(400, `${f.file} no es un JSON válido (¿tiene comentarios?): añade el servidor a mano.`);
                    }
                    const win = process.platform === 'win32';
                    const server = { ...(f.key === 'servers' ? { type: 'stdio' } : {}), command: win ? 'cmd' : 'neco', args: win ? ['/c', 'neco', 'mcp'] : ['mcp'] };
                    json[f.key] = { ...(json[f.key] ?? {}), necodemicon: server };
                    p.writeProjectFiles({ [f.file]: JSON.stringify(json, null, 2) + '\n' }, { type: 'chore', scope: 'ia', subject: `servidor MCP de Necodemicon en ${f.file}` });
                    return send(200, { ok: true, file: f.file });
                }
                if (a === 'ai' && b === 'agents' && m === 'POST') {
                    // Añade (o pone al día) el bloque de Necodemicon en AGENTS.md (Codex, Cursor, Copilot…), CLAUDE.md o GEMINI.md.
                    const { files = ['AGENTS.md', 'CLAUDE.md'] } = (await body());
                    const c = p.config();
                    const block = agentsBlock({ name: c.name, key: c.key, root: p.root, here: true });
                    const out = {};
                    for (const f of files.filter((x) => x === 'AGENTS.md' || x === 'CLAUDE.md' || x === 'GEMINI.md')) {
                        let t = '';
                        try {
                            t = fs.readFileSync(path.join(p.root, f), 'utf8');
                        }
                        catch { }
                        const re = /<!-- necodemicon:start -->[\s\S]*?<!-- necodemicon:end -->\n?/;
                        out[f] = re.test(t) ? t.replace(re, block) : (t.trimEnd() ? t.trimEnd() + '\n\n' : '') + block;
                    }
                    if (!Object.keys(out).length)
                        fail(400, 'Indica AGENTS.md, CLAUDE.md o GEMINI.md.');
                    p.writeProjectFiles(out, { type: 'docs', scope: 'ia', subject: 'instrucciones para agentes de IA en ' + Object.keys(out).join(' y ') });
                    return send(200, { ok: true, files: Object.keys(out) });
                }
                if (a === 'files' && m === 'GET')
                    return send(200, p.library({
                        boards,
                        kind: url.searchParams.get('kind') ?? undefined,
                        q: url.searchParams.get('q') ?? undefined,
                        limit: Number(url.searchParams.get('limit')) || undefined,
                        offset: Number(url.searchParams.get('offset')) || undefined,
                    }));
                if (a === 'appearance' && (b === 'icon' || b === 'cover')) {
                    if (m === 'PUT')
                        return send(200, p.setAppearanceImage(b, await raw(4 * 1024 * 1024)));
                    if (m === 'DELETE')
                        return send(200, p.setAppearanceImage(b, null));
                }
                if (a === 'people' && b && (m === 'GET' || m === 'HEAD')) {
                    const photo = await o.ai?.photo?.(b);
                    return photo ? sendImage(photo) : fail(404, 'Sin foto.');
                }
                if (a === 'avatars') {
                    if (o.ai?.members && m !== 'GET' && m !== 'HEAD')
                        fail(409, 'La foto de cada persona es la que tiene en Necodemicon.');
                    if (b && (m === 'GET' || m === 'HEAD'))
                        return sendImage(p.avatarPath(b));
                    if (b && m === 'PUT')
                        return send(200, p.setAvatar(b, await raw(2 * 1024 * 1024)));
                    if (b && m === 'DELETE')
                        return send(200, p.setAvatar(b, null));
                }
                return fail(404, 'Ruta desconocida.');
            }
            // Interfaz web (aplicación de una sola página)
            if (req.method !== 'GET' && req.method !== 'HEAD')
                fail(405, 'Método no permitido.');
            // ./assets/en_GB~marca/x.js es ./assets/x.js en ese idioma: con otra dirección, el navegador no mezcla lo que guardó.
            const spoken = /^\/assets\/(\w+)~[\w-]+\//.exec(url.pathname);
            let file = path.resolve(assets, '.' + (spoken ? '/assets/' + url.pathname.slice(spoken[0].length) : url.pathname));
            if (!file.startsWith(path.resolve(assets)) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile())
                file = path.join(assets, 'index.html');
            if (!fs.existsSync(file))
                fail(500, 'Falta la interfaz compilada: ejecuta npm run build.');
            const types = {
                '.html': 'text/html; charset=utf-8',
                '.js': 'text/javascript; charset=utf-8',
                '.css': 'text/css; charset=utf-8',
                '.svg': 'image/svg+xml',
                '.png': 'image/png',
                '.ico': 'image/x-icon',
                '.woff2': 'font/woff2',
            };
            res.writeHead(200, {
                'Content-Type': types[path.extname(file)] ?? 'application/octet-stream',
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': file.includes(path.sep + 'assets' + path.sep) ? 'public, max-age=31536000, immutable' : 'no-cache',
                'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors ${o.standalone ? "'self' http://127.0.0.1:* http://localhost:*" : "'none'"}`,
            });
            if (req.method === 'HEAD')
                return res.end();
            if (file === path.join(assets, 'index.html')) {
                // Las direcciones de la página son relativas (./assets/…): se les pone el prefijo con el que la sirve Necodemicon.
                const given = String(req.headers['x-neco-base'] ?? ''), base = /^(\/[\w.-]+)+$/.test(given) ? given : '';
                const now = o.speech?.current(), html = (now && o.speech?.file(file, now.lang)?.body) || fs.readFileSync(file, 'utf8');
                res.end((now ? html.replaceAll('"./assets/', `"./assets/${now.lang}~${now.stamp}/`) : html).replace('<html ', `<html ${o.standalone ? 'data-standalone="true" ' : ''}data-base="${base}" `).replace(/(src|href)="\.\//g, `$1="${base}/`));
                return;
            }
            const words = spoken && o.speech?.file(file, spoken[1]);
            if (words)
                return res.end(words.body);
            fs.createReadStream(file).pipe(res);
        }
        catch (e) {
            const status = e instanceof Problem ? e.status : 500;
            if (status === 500)
                console.error(e);
            if (!res.headersSent)
                send(status, { ...(e instanceof Problem ? e.extra : {}), error: e.message });
            else
                res.end();
        }
    });
    server.on('team', () => {
        team = undefined;
        broadcast('change', ['necodemicon.yaml']);
    });
    server.on('close', () => {
        watcher?.close();
        clearInterval(fresh);
        clearTimeout(pending);
        project?.index?.close();
        for (const c of clients)
            c.end();
    });
    return server;
}
