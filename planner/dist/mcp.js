import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { gitAction, gitLog, gitStatus } from './git.js';
import { register, summaries } from './registry.js';
import * as R from './resolve.js';
import { isProject, Project } from './store.js';
import { LINK_TYPES, linkLabel } from './links.js';
import { sprintName } from './config.js';
const str = { type: 'string' };
const S = (description, extra = {}) => ({ ...str, description, ...extra });
const fieldProps = {
    title: S('Título'),
    body: S('Descripción en Markdown (admite listas de tareas «- [ ]»)'),
    type: S('Tipo: id o nombre (p. ej. bug, historia, tarea, épica)'),
    priority: S('Prioridad: id o nombre'),
    status: S('Estado: id, nombre o categoría («por hacer», «en curso», «hecho»)'),
    assignee: S('Persona: id, nombre, «me» (la persona que usa la IA) o «none»'),
    sprint: S('Sprint: S-3, nombre, «actual» o «none» (backlog)'),
    labels: { type: 'array', items: str, description: 'Etiquetas (sustituye las que haya)' },
    repos: { type: 'array', items: str, description: 'Repositorios afectados: id o nombre de los de project_overview.repos (sustituye los que haya)' },
    refs: { type: 'array', items: str, description: 'Lo que enlaza del proyecto (sustituye lo que haya), como «tipo:id»: doc:docs/guia.md, note:Página del notebook, app:web, api:ruta/openapi.yaml, service:postgres, piece:component:data-table, skill:nombre, url:https://…' },
    parent: S('Épica o issue padre'),
    points: { type: ['number', 'null'], description: 'Puntos de historia' },
    due: S('Vencimiento AAAA-MM-DD (vacío para quitarlo)'),
    start: S('Inicio AAAA-MM-DD'),
    fields: {
        type: 'object',
        description: 'Campos personalizados del proyecto (ver project_overview.fields), por id o nombre: { "cliente": "Acme", "entrega": "2026-12-20" }. Listas múltiples y personas: array o texto separado por comas. Sí/no: true/false. Valor vacío lo quita. Solo cambia los que indiques.',
        additionalProperties: true,
    },
    tasks: {
        type: 'array',
        items: str,
        description: 'Checklist de la issue (casillas; no son issues, para eso están las subtareas con parent). Cada una «[ ] texto» o «[x] texto». Sustituye la lista entera: para marcar una, reenvía todas con su estado.',
    },
};
export async function serveMcp(o) {
    let project;
    let agent = o.agent;
    const open = (dir) => {
        if (!isProject(dir))
            throw new Error(`${dir} no es un proyecto de Necodemicon.`);
        project?.index?.close();
        project = new Project(dir).enableCommits();
        project.hidePrivate = true;
        if (agent)
            project.asAgent(agent);
        register(project.root);
        return project;
    };
    const ready = async () => {
        if (project)
            await project.ready();
    };
    const find = (start) => {
        for (let d = path.resolve(start);; d = path.dirname(d)) {
            if (isProject(d))
                return d;
            if (path.dirname(d) === d)
                return undefined;
        }
    };
    const initial = o.dir ?? process.env.NECO_PROJECT ?? find(process.cwd());
    if (initial && isProject(initial))
        open(initial);
    const P = () => project ?? (() => {
        throw new Error('No hay proyecto abierto. Usa list_projects y use_project, o arranca el servidor dentro de la carpeta del proyecto.');
    })();
    const detail = (id) => {
        const p = P();
        const d = p.detail(R.issueId(p, id));
        return {
            ...R.brief(p, d.issue),
            body: d.issue.body,
            board: d.issue.board,
            ...(d.issue.type === 'question' ? { question: d.issue.question ?? { format: 'text' }, answers: d.answers } : {}),
            checklist: (d.issue.tasks ?? []).map((t, k) => ({ n: k + 1, done: t.done, text: t.text })),
            links: d.issue.links.map((l) => ({ ...l, label: linkLabel(l.type) })),
            ...(d.issue.refs?.length ? { refs: d.issue.refs } : {}),
            file: path.relative(p.root, d.issue.file),
            children: d.children.map((c) => R.brief(p, c)),
            comments: d.comments.map((c) => ({ author: c.author, ...(c.agent ? { agent: c.agent } : {}), created: c.created, body: c.body })),
            attachments: d.attachments.map((a) => ({ name: a.name, kind: a.kind, size: a.size })),
            history: d.history.slice(-20),
        };
    };
    const tools = [
        {
            name: 'read_brief',
            description: 'Lee la descripción, los enlaces, los acuerdos y los nombres de adjuntos del proyecto o del sprint.',
            inputSchema: { type: 'object', properties: { sprint: S('Identificador del sprint, opcional') } },
            run: a => {
                const scope = a.sprint ? String(a.sprint) : 'project';
                const p = P();
                const brief = p.brief(scope);
                return { ...brief, body: scope === 'project' ? brief.body : p.sprint(scope).body };
            },
        },
        {
            name: 'add_brief_note',
            description: 'Registra una propuesta o un acuerdo en el proyecto o sprint con su autor y fecha.',
            inputSchema: { type: 'object', properties: { sprint: S('Identificador del sprint, opcional'), body: S('Texto Markdown') }, required: ['body'] },
            run: a => P().saveBrief(a.sprint ? String(a.sprint) : 'project', String(a.body ?? ''), '', true).notes.at(-1),
        },
        {
            name: 'project_overview',
            description: 'Resumen del proyecto: estados, tipos, prioridades, personas, etiquetas, sprints, recuento de issues y el trabajo abierto de la persona. Llámalo primero para conocer los valores válidos.',
            inputSchema: { type: 'object', properties: {} },
            run: () => {
                const p = P();
                const c = p.config();
                const cat = (s) => c.statuses.find((x) => x.id === s)?.category;
                const byStatus = p.countBy('', 'status');
                const total = Object.values(byStatus).reduce((n, x) => n + x.count, 0);
                const openN = Object.entries(byStatus).reduce((n, [k, x]) => n + (cat(k) !== 'done' ? x.count : 0), 0);
                return {
                    name: c.name,
                    key: c.key,
                    description: c.description,
                    root: p.root,
                    you: { person: p.human(), agent: p.agent?.name ?? null },
                    statuses: c.statuses.map((s) => ({ id: s.id, name: s.name, category: s.category })),
                    types: c.types.map((t) => ({ id: t.id, name: t.name, kind: t.kind ?? 'standard' })),
                    priorities: c.priorities.map((x) => ({ id: x.id, name: x.name })),
                    members: c.members.map((m) => ({ id: m.id, name: m.name })),
                    labels: c.labels.map((l) => l.id),
                    repos: c.repos.map((r) => ({ id: r.id, name: r.name, url: r.url, description: r.description })),
                    sprints: p.sprints().filter((s) => s.state !== 'closed').map((s) => ({ id: s.id, board: s.board ?? c.key, name: s.name, state: s.state, start: s.start, end: s.end, goal: s.goal })),
                    counts: { total, open: openN, byStatus: Object.fromEntries(Object.entries(byStatus).map(([k, v]) => [k, v.count])) },
                    yourOpenIssues: p.search('assignee:me is:open', { sort: 'status', limit: 50 }).items.map((i) => R.brief(p, i)),
                    fields: c.fields.map((f) => ({ id: f.id, name: f.name, type: f.type, ...(f.options ? { options: f.options } : {}), ...(f.description ? { description: f.description } : {}) })),
                    linkTypes: LINK_TYPES.map((l) => ({ id: l.id, from: l.out, to: l.in })),
                    sprintNames: `Los sprints nuevos se llaman ${sprintName(c, 1).replace(/1$/, 'n')} (no hace falta dar nombre al crearlos)`,
                    searchSyntax: 'texto libre (busca en título, descripción, checklist, campos y comentarios), status:progress, assignee:me|none, type:bug, priority:high, label:x, repo:api|none, sprint:active|none|S-3, epic:KEY-2, is:open|done|overdue|blocked|unassigned, due:<+7d, updated:>-7d, -label:x (negación). Campos personalizados: <id>:valor, <id>:none, números y fechas con > <, sí/no con <id>:si',
                    markdown: 'Descripciones y comentarios en Markdown. Además: listas de tareas «- [ ]», avisos «> 💡 **Consejo:** …» (o «> [!TIP]»), bloques de código con lenguaje (```ts), desplegables <details><summary>Título</summary>…</details> y columnas <div class="columns"><div class="column">…</div><div class="column">…</div></div> (con líneas en blanco dentro).',
                };
            },
            needsProject: true,
        },
        {
            name: 'search_issues',
            description: 'Busca issues con el lenguaje de búsqueda del proyecto (el mismo que la web). Sin consulta devuelve las abiertas. Ordenadas por estado y prioridad del backlog.',
            inputSchema: {
                type: 'object',
                properties: {
                    query: S('Consulta, p. ej. «assignee:me is:open», «type:bug login», «sprint:active»'),
                    sort: S('Orden: status (por defecto), rank, updated, created, priority, due, id'),
                    include_done: { type: 'boolean', description: 'Incluir terminadas si la consulta no dice nada de estado' },
                    limit: { type: 'number', description: 'Máximo (50 por defecto, 500 como mucho)' },
                    offset: { type: 'number' },
                },
            },
            run: (a) => {
                const p = P();
                let q = String(a.query ?? '');
                if (!a.include_done && !/\bis:(open|done)\b|status:/.test(q))
                    q = 'is:open ' + q;
                const limit = Math.min(Number(a.limit) || 50, 500);
                const offset = Number(a.offset) || 0;
                const r = p.search(q, { sort: a.sort ? String(a.sort) : 'status', limit, offset });
                return { total: r.total, ...(r.capped ? { totalIsLowerBound: true } : {}), offset, issues: r.items.map((i) => R.brief(p, i)) };
            },
            needsProject: true,
        },
        {
            name: 'search',
            description: 'Búsqueda general, como el buscador de la web: issues (por título, descripción, checklist, campos personalizados y comentarios, las más relevantes primero), comentarios que contienen el texto y personas del equipo. Si el texto es el nombre de una persona, también trae sus tickets (asignados, que informa, que comentó o en los que aparece en un campo), con el motivo en «why». Úsala para encontrar algo por lo que dice; para listar con filtros usa search_issues.',
            inputSchema: { type: 'object', properties: { query: S('Texto (y filtros opcionales), p. ej. «login safari» o «error pago assignee:me»'), limit: { type: 'number', description: 'Máximo por grupo (20 por defecto)' } }, required: ['query'] },
            run: (a) => {
                const p = P();
                const r = p.searchAll(String(a.query ?? ''), { limit: Math.min(Number(a.limit) || 20, 100) });
                return { issues: { total: r.issues.total, items: r.issues.items.map((i) => ({ ...R.brief(p, i), ...(r.why?.[i.id] ? { why: r.why[i.id] } : {}) })) }, comments: r.comments, people: r.people };
            },
            needsProject: true,
        },
        {
            name: 'checklist',
            description: 'Checklist de una issue (casillas con porcentaje; no son issues). list la muestra numerada; add añade (text, puede llevar varias líneas = varios elementos); done/undo marca o desmarca el número n; remove lo quita.',
            inputSchema: {
                type: 'object',
                properties: { id: S('ID'), action: { type: 'string', enum: ['list', 'add', 'done', 'undo', 'remove'] }, text: S('Texto a añadir (add)'), n: { type: 'number', description: 'Número del elemento, desde 1 (done/undo/remove)' } },
                required: ['id', 'action'],
            },
            run: (a) => {
                const p = P();
                const id = R.issueId(p, String(a.id));
                const tasks = [...(p.issue(id).tasks ?? [])];
                const act = String(a.action);
                const nth = () => {
                    const n = Number(a.n);
                    if (!Number.isInteger(n) || n < 1 || n > tasks.length)
                        throw new Error(`Indica n entre 1 y ${tasks.length}.`);
                    return n - 1;
                };
                if (act === 'add') {
                    const lines = String(a.text ?? '')
                        .split('\n')
                        .map((x) => x.replace(/^\s*[-*]\s*(\[[ xX]\]\s*)?/, '').trim())
                        .filter(Boolean);
                    if (!lines.length)
                        throw new Error('Falta el texto.');
                    tasks.push(...lines.map((text) => ({ text, done: false })));
                }
                else if (act === 'done' || act === 'undo') {
                    const k = nth();
                    tasks[k] = { ...tasks[k], done: act === 'done' };
                }
                else if (act === 'remove')
                    tasks.splice(nth(), 1);
                else if (act !== 'list')
                    throw new Error('Acción desconocida.');
                const i = act === 'list' ? p.issue(id) : p.update(id, { tasks });
                const done = i.tasks.filter((t) => t.done).length;
                return { id, progress: i.tasks.length ? `${done}/${i.tasks.length} (${Math.round((done / i.tasks.length) * 100)} %)` : '0/0', items: i.tasks.map((t, k) => ({ n: k + 1, done: t.done, text: t.text })) };
            },
            needsProject: true,
        },
        {
            name: 'get_issue',
            description: 'Detalle completo de una issue: descripción, vínculos, hijas, comentarios, adjuntos y los últimos cambios.',
            inputSchema: { type: 'object', properties: { id: S('ID, p. ej. LUDO-12 o solo 12') }, required: ['id'] },
            run: (a) => detail(String(a.id)),
            needsProject: true,
        },
        {
            name: 'create_issue',
            description: 'Crea una issue. Los valores se pueden dar por id o por nombre.',
            inputSchema: { type: 'object', properties: { ...fieldProps, board: S('Clave del workspace'), question: { type: 'object', properties: { format: { type: 'string', enum: ['text', 'single', 'multiple', 'yesno', 'rating', 'number', 'date', 'order'] }, options: { type: 'array', items: { type: 'string' } }, max: { type: 'integer' } }, required: ['format'] }, template: S('Plantilla de templates/') }, required: ['title'] },
            run: (a) => {
                const p = P();
                const i = p.create({ ...R.fieldsFrom(p, a), title: String(a.title), board: a.board, question: a.question, template: a.template ? String(a.template) : undefined });
                return detail(i.id);
            },
            needsProject: true,
        },
        {
            name: 'update_issue',
            description: 'Cambia campos de una issue (solo los que se indiquen).',
            inputSchema: { type: 'object', properties: { id: S('ID de la issue'), ...fieldProps }, required: ['id'] },
            run: (a) => {
                const p = P();
                const id = R.issueId(p, String(a.id));
                const { id: _, ...rest } = a;
                const patch = R.fieldsFrom(p, rest, p.issue(id).fields);
                if (!Object.keys(patch).length)
                    throw new Error('No has indicado ningún campo que cambiar.');
                p.update(id, patch);
                return detail(id);
            },
            needsProject: true,
        },
        {
            name: 'move_issue',
            description: 'Cambia el estado de una issue (por id, nombre o categoría: «por hacer», «en curso», «hecho»).',
            inputSchema: { type: 'object', properties: { id: S('ID'), status: S('Estado destino') }, required: ['id', 'status'] },
            run: (a) => {
                const p = P();
                const i = p.update(R.issueId(p, String(a.id)), { status: R.statusOf(p, String(a.status)) });
                return R.brief(p, i);
            },
            needsProject: true,
        },
        {
            name: 'add_comment',
            description: 'Añade un comentario en Markdown a una issue. Úsalo para contar avances, decisiones o dudas.',
            inputSchema: { type: 'object', properties: { id: S('ID'), body: S('Texto en Markdown'), minutes: { type: 'integer', minimum: 0, description: 'Duración del trabajo en minutos' }, kind: { type: 'string', enum: ['comment', 'work'], description: 'Usa work para registrar el trabajo realizado.' } }, required: ['id', 'body'] },
            run: (a) => {
                const p = P();
                const c = p.addComment(R.issueId(p, String(a.id)), String(a.body), a.kind, a.minutes);
                return { ok: true, comment: c.id };
            },
            needsProject: true,
        },
        {
            name: 'link_issues',
            description: 'Vincula dos issues como en Jira: «bloquea» (id bloquea a target), «causa» (id causa target), «relacionada», «duplica», «clona» o «implementa». Con remove=true quita el vínculo.',
            inputSchema: {
                type: 'object',
                properties: { id: S('Issue origen'), type: S('bloquea | causa | relacionada | duplica | clona | implementa'), target: S('Issue destino'), remove: { type: 'boolean' } },
                required: ['id', 'target'],
            },
            run: (a) => {
                const p = P();
                const id = R.issueId(p, String(a.id));
                const target = R.issueId(p, String(a.target));
                const cur = p.issue(id);
                const links = cur.links.filter((l) => l.id !== target);
                if (!a.remove)
                    links.push({ type: R.linkTypeOf(String(a.type ?? 'relates')), id: target });
                p.update(id, { links });
                return { ok: true, links };
            },
            needsProject: true,
        },
        {
            name: 'attach_file',
            description: 'Adjunta a una issue un archivo del disco (ruta absoluta o relativa a la carpeta del proyecto). Devuelve el Markdown para enlazarlo en la descripción.',
            inputSchema: { type: 'object', properties: { id: S('ID'), path: S('Ruta del archivo'), name: S('Nombre con el que guardarlo (opcional)') }, required: ['id', 'path'] },
            run: (a) => {
                const p = P();
                const id = R.issueId(p, String(a.id));
                const src = path.resolve(p.root, String(a.path));
                if (!fs.statSync(src, { throwIfNoEntry: false })?.isFile())
                    throw new Error('No existe el archivo ' + src);
                const { file, name } = p.attachmentTarget(id, String(a.name ?? path.basename(src)));
                fs.copyFileSync(src, file, fs.constants.COPYFILE_EXCL);
                p.attached(id, name);
                const rel = `${id}/attachments/${encodeURIComponent(name)}`;
                return { ok: true, name, markdown: /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|mp3|wav|ogg|m4a)$/i.test(name) ? `![${name}](${rel})` : `[${name}](${rel})` };
            },
            needsProject: true,
        },
        {
            name: 'manage_sprint',
            description: 'Sprints: list (lista), create (nombre, objetivo, fechas), start (inicia uno planificado) o complete (lo cierra; lo pendiente pasa a move_to o al backlog).',
            inputSchema: {
                type: 'object',
                properties: {
                    action: { type: 'string', enum: ['list', 'create', 'start', 'complete'] },
                    board: S('Clave del workspace (create)'),
                    sprint: S('Sprint al que se refiere (start/complete)'),
                    name: S('Nombre (create)'),
                    goal: S('Objetivo'),
                    start: S('Inicio AAAA-MM-DD'),
                    end: S('Fin AAAA-MM-DD'),
                    move_to: S('Al completar: sprint destino de lo pendiente (o «backlog»)'),
                },
                required: ['action'],
            },
            run: (a) => {
                const p = P();
                const act = String(a.action);
                if (act === 'list')
                    return p.sprints().map((s) => ({ ...s, issues: p.search('sprint:' + s.id, { limit: 0 }).total }));
                if (act === 'create')
                    return p.createSprint({ board: a.board, name: a.name ? String(a.name) : undefined, goal: a.goal ? String(a.goal) : undefined, start: a.start, end: a.end });
                const id = R.sprintOf(p, String(a.sprint ?? 'actual'));
                if (act === 'start')
                    return p.startSprint(id, { start: a.start, end: a.end, goal: a.goal });
                if (act === 'complete')
                    return p.completeSprint(id, a.move_to ? R.sprintOf(p, String(a.move_to)) || undefined : undefined);
                throw new Error('Acción desconocida.');
            },
            needsProject: true,
        },
        {
            name: 'recent_activity',
            description: 'Últimos cambios del proyecto (quién, qué y cuándo; marca los hechos por agentes de IA).',
            inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
            run: (a) => P().activity(Math.min(Number(a.limit) || 50, 500)),
            needsProject: true,
        },
        {
            name: 'git',
            description: 'Git del proyecto: status (cambios, rama, por enviar/recibir), log (commits; con issue, solo los que la tocan) o sync (pull + push de la rama actual; cada cambio que haces ya se guarda como su propio commit, en formato Conventional Commits).',
            inputSchema: {
                type: 'object',
                properties: { action: { type: 'string', enum: ['status', 'log', 'sync'] }, issue: S('Para log: limitar a una issue'), limit: { type: 'number' } },
                required: ['action'],
            },
            run: async (a) => {
                const p = P();
                if (a.action === 'status')
                    return gitStatus(p.root);
                if (a.action === 'sync') {
                    const s = await gitStatus(p.root);
                    return gitAction(p.root, s.repo ? 'sync' : 'init', { commitPending: p.config().git?.autoCommit === false });
                }
                let paths;
                if (a.issue) {
                    const i = p.issue(R.issueId(p, String(a.issue)));
                    paths = [path.relative(p.root, i.file).split(path.sep).join('/'), `issues/${i.id}/`];
                }
                return gitLog(p.root, { paths, limit: Math.min(Number(a.limit) || 20, 200) });
            },
            needsProject: true,
        },
        {
            name: 'list_projects',
            description: 'Proyectos de Necodemicon de este equipo, con su estado.',
            inputSchema: { type: 'object', properties: {} },
            run: async () => (await summaries()).map((s) => ({ name: s.name, key: s.key, path: s.path, open: s.open, missing: s.missing ?? false, current: project?.root === s.path })),
        },
        {
            name: 'use_project',
            description: 'Cambia el proyecto con el que trabajan las demás herramientas.',
            inputSchema: { type: 'object', properties: { path: S('Carpeta del proyecto') }, required: ['path'] },
            run: (a) => {
                const p = open(path.resolve(String(a.path)));
                return { ok: true, name: p.config().name, root: p.root };
            },
        },
    ];
    // ───────────── Protocolo ─────────────
    const write = (msg) => void process.stdout.write(JSON.stringify(msg) + "\n");
    const reply = (id, result) => write({ jsonrpc: '2.0', id, result });
    const error = (id, code, message) => write({ jsonrpc: '2.0', id, error: { code, message } });
    const nice = (s) => ({ 'claude-code': 'Claude Code', 'claude-ai': 'Claude', claude: 'Claude', codex: 'Codex', 'codex-mcp-client': 'Codex', cursor: 'Cursor', 'cursor-vscode': 'Cursor', windsurf: 'Windsurf', vscode: 'VS Code', gemini: 'Gemini' })[s.toLowerCase()] ??
        s;
    const handle = async (m) => {
        const { id, method } = m;
        const params = (m.params ?? {});
        if (id === undefined)
            return; // notificación
        try {
            if (method === 'initialize') {
                if (!agent) {
                    agent = nice(String(params.clientInfo?.name ?? 'IA'));
                    project?.asAgent(agent);
                }
                return reply(id, {
                    protocolVersion: String(params.protocolVersion ?? '2025-06-18'),
                    capabilities: { tools: { listChanged: false } },
                    serverInfo: { name: 'necodemicon', title: 'Necodemicon', version: o.version },
                    instructions: 'Necodemicon es un gestor de proyectos estilo Jira sobre archivos Markdown. Empieza con project_overview para conocer estados, tipos y personas válidos. ' +
                        'Busca antes de crear para no duplicar. Al trabajar en una issue: muévela a «en curso», comenta los avances y decisiones con add_comment y, al terminar, muévela a «hecho». ' +
                        'Cita la clave (p. ej. LUDO-12) en los mensajes de commit del código. Todo lo que hagas queda firmado como hecho por ti, en nombre de la persona.',
                });
            }
            if (method === 'ping')
                return reply(id, {});
            if (method === 'tools/list')
                return reply(id, { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
            if (method === 'tools/call') {
                await ready();
                const t = tools.find((x) => x.name === params.name);
                if (!t)
                    return error(id, -32602, 'Herramienta desconocida: ' + String(params.name));
                try {
                    const out = await t.run((params.arguments ?? {}));
                    return reply(id, { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 2) }] });
                }
                catch (e) {
                    return reply(id, { content: [{ type: 'text', text: e.message }], isError: true });
                }
            }
            if (method === 'resources/list')
                return reply(id, { resources: [] });
            if (method === 'prompts/list')
                return reply(id, { prompts: [] });
            return error(id, -32601, 'Método no soportado: ' + String(method));
        }
        catch (e) {
            return error(id, -32603, e.message);
        }
    };
    const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
    let queue = Promise.resolve();
    rl.on('line', (line) => {
        if (!line.trim())
            return;
        let msg;
        try {
            msg = JSON.parse(line);
        }
        catch {
            return error(null, -32700, 'JSON inválido.');
        }
        // En orden, una tras otra (las escrituras en disco no deben cruzarse).
        queue = queue.then(async () => {
            if (Array.isArray(msg))
                for (const m of msg)
                    await handle(m);
            else
                await handle(msg);
        });
    });
    await new Promise((r) => rl.on('close', () => r()));
    await queue;
}
