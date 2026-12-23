import { clip, flushCommits, journalFor } from './commits.js';
import { boardKey, boardRepos, isPrivateId, PRIVATE_KEY } from './boards.js';
import { answerValue, questionSpec } from './questions.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parse, stringify } from 'yaml';
import { inverseLink, LINK_TYPES, linkLabel } from './links.js';
import { defaultConfig, fail, keyFrom, normalizeConfig, slug, sprintName, validateConfig, validateEstimation } from './config.js';
import { IssueIndex, sqlite } from './indexdb.js';
import { matcher, parseQuery } from './query.js';
import { emptyValue, fieldText, normalizeFieldValue } from './fields.js';
import { snippet } from './snippet.js';
import { TEMPLATE_GALLERY } from './templates-gallery.js';
/*
 Formato en disco (todo texto, pensado para Git):

   necodemicon.yaml                 configuración del proyecto
   issues/KEY-12.md                 una issue: frontmatter YAML + descripción Markdown
   issues/KEY-12/comments/*.md      un archivo por comentario (sin conflictos al fusionar)
   issues/KEY-12/attachments/*      adjuntos
   issues/KEY-12/history.jsonl      registro de cambios (merge=union en .gitattributes)
   sprints/S-3.md                   sprint: frontmatter + notas
   sprints/history.jsonl            registro de cambios de los sprints
   templates/bug.md                 plantillas de issue
*/
export const CONFIG_FILE = 'necodemicon.yaml';
const FM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
/**
 * Lector rápido del YAML que escribe Necodemicon (claves con escalares, listas, listas de mapas planos y un nivel de
 * mapa). Es ~10 veces más rápido que el lector completo, lo que importa al indexar cientos de miles de issues.
 * Ante cualquier construcción que no reconozca devuelve undefined y se usa el lector YAML completo.
 */
export function fastYaml(src) {
    const scalar = (raw) => {
        let v = raw.trim();
        if (v === '')
            return null;
        const q = v[0];
        if (q === '"') {
            const m = /^"((?:[^"\\]|\\.)*)"\s*(#.*)?$/.exec(v);
            if (!m)
                throw 0;
            try {
                return JSON.parse('"' + m[1].replace(/\\'/g, "'") + '"');
            }
            catch {
                throw 0;
            }
        }
        if (q === "'") {
            const m = /^'((?:[^']|'')*)'\s*(#.*)?$/.exec(v);
            if (!m)
                throw 0;
            return m[1].replace(/''/g, "'");
        }
        if ('&*!|>{%@`'.includes(q))
            throw 0;
        if (q === '[') {
            const m = /^\[(.*)\]\s*(#.*)?$/.exec(v);
            if (!m || /[[\]{}"']/.test(m[1]))
                throw 0;
            return m[1].trim() === '' ? [] : m[1].split(',').map((x) => scalar(x));
        }
        const c = v.indexOf(' #');
        if (c >= 0)
            v = v.slice(0, c).trimEnd();
        if (v.includes(': ') || v.endsWith(':') || v.startsWith('- ') || v === '-')
            throw 0;
        if (v === 'null' || v === '~' || v === 'Null' || v === 'NULL')
            return null;
        if (v === 'true' || v === 'True' || v === 'TRUE')
            return true;
        if (v === 'false' || v === 'False' || v === 'FALSE')
            return false;
        if (/^[-+]?(0|[1-9][0-9]*)$/.test(v))
            return Number(v);
        if (/^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/.test(v))
            return Number(v);
        if (/^(0o[0-7]+|0x[0-9a-fA-F]+|[-+]?\.(inf|Inf|INF)|\.(nan|NaN|NAN))$/.test(v))
            throw 0;
        return v;
    };
    try {
        const out = {};
        const lines = src.split(/\r?\n/);
        let i = 0;
        const keyRe = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/;
        while (i < lines.length) {
            const line = lines[i];
            if (!line.trim() || line.trimStart().startsWith('#')) {
                i++;
                continue;
            }
            const m = keyRe.exec(line);
            if (!m)
                return undefined;
            const [, key, rest] = m;
            i++;
            if (rest !== undefined && rest.trim() !== '' && !rest.trim().startsWith('#')) {
                out[key] = scalar(rest);
                continue;
            }
            // Bloque: lista («  - …») o mapa («  clave: …»)
            const block = [];
            while (i < lines.length && (lines[i].startsWith(' ') || lines[i].trim() === ''))
                block.push(lines[i++]);
            while (block.length && !block[block.length - 1].trim())
                block.pop();
            if (!block.length) {
                out[key] = null;
                continue;
            }
            if (/^\s+- /.test(block[0]) || /^\s+-$/.test(block[0])) {
                const ind = block[0].indexOf('-');
                const items = [];
                for (let k = 0; k < block.length; k++) {
                    const b = block[k];
                    if (!b.trim())
                        continue;
                    if (b.indexOf('-') !== ind || b[ind + 1] !== ' ')
                        return undefined;
                    const body = b.slice(ind + 2);
                    const km = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/.exec(body);
                    if (!km) {
                        items.push(scalar(body));
                        continue;
                    }
                    // Mapa plano dentro de la lista
                    const obj = {};
                    if (km[2] === undefined || km[2].trim() === '')
                        return undefined;
                    obj[km[1]] = scalar(km[2]);
                    while (k + 1 < block.length && block[k + 1].startsWith(' '.repeat(ind + 2)) && !block[k + 1].slice(ind + 2).startsWith(' ')) {
                        const sm = /^([A-Za-z_][\w-]*):\s+(.*)$/.exec(block[++k].slice(ind + 2));
                        if (!sm)
                            return undefined;
                        obj[sm[1]] = scalar(sm[2]);
                    }
                    items.push(obj);
                }
                out[key] = items;
            }
            else {
                const ind = block[0].length - block[0].trimStart().length;
                const obj = {};
                for (const b of block) {
                    if (!b.trim())
                        continue;
                    if (b.length - b.trimStart().length !== ind)
                        return undefined;
                    const sm = /^([^\s:#][^:]*?):\s+(.*)$/.exec(b.slice(ind));
                    if (!sm || /^["'[{]/.test(sm[1]))
                        return undefined;
                    obj[sm[1]] = scalar(sm[2]);
                }
                out[key] = obj;
            }
        }
        return out;
    }
    catch {
        return undefined;
    }
}
export function readFrontmatter(text) {
    const m = FM.exec(text);
    if (!m)
        return { meta: {}, body: text };
    let meta = {};
    try {
        meta = fastYaml(m[1]) ?? parse(m[1]) ?? {};
    }
    catch (e) {
        fail(422, 'Frontmatter YAML inválido: ' + e.message);
    }
    return { meta, body: text.slice(m[0].length) };
}
export function writeFrontmatter(meta, body) {
    const clean = Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined &&
        v !== null &&
        v !== '' &&
        !(Array.isArray(v) && v.length === 0) &&
        !(typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0)));
    const b = body.replace(/^\s*\n/, '').replace(/\s*$/, '');
    return '---\n' + stringify(clean, { lineWidth: 0 }) + '---\n' + (b ? '\n' + b + '\n' : '');
}
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
/** Milisegundos siempre crecientes: `created` solo llega al segundo y el orden de los comentarios lo decide su id. */
let lastStamp = 0;
const stamp = () => new Date((lastStamp = Math.max(Date.now(), lastStamp + 1))).toISOString();
const str = (v) => (v === undefined || v === null ? undefined : String(v));
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = (v) => {
    if (v instanceof Date)
        return v.toISOString().slice(0, 10);
    const s = str(v);
    return s && DATE.test(s) ? s : undefined;
};
const iso = (v) => (v instanceof Date ? v.toISOString().replace(/\.\d{3}Z$/, 'Z') : str(v));
/** Atributos de Git para que los registros se fusionen sin conflictos. */
const gitattributes = '**/history.jsonl merge=union\n';
const mimeTypes = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.svg': 'image/svg+xml',
    '.bmp': 'image/bmp',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.oga': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.weba': 'audio/webm',
    '.flac': 'audio/flac',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.json': 'application/json',
    '.zip': 'application/zip',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
export const mimeOf = (file) => mimeTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
const kindOf = (mime) => mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : mime === 'application/pdf' ? 'pdf' : 'file';
/** Nombre de usuario: NECO_USER, el user.name de Git o el usuario del sistema. */
export function whoami(cwd) {
    if (process.env.NECO_USER)
        return process.env.NECO_USER;
    try {
        const n = execFileSync('git', ['config', 'user.name'], {
            cwd,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 3000,
        }).trim();
        if (n)
            return n;
    }
    catch { }
    return os.userInfo().username;
}
/** Dónde van los tickets privados: en .necodemicon/private del proyecto (que no se versiona) o, si el tablero va suelto, en su .neco/. */
export function privateRootOf(root) {
    const up = path.dirname(root);
    const neco = path.basename(up) === '.necodemicon' ? up : path.join(up, '.necodemicon');
    return fs.existsSync(neco) ? path.join(neco, 'private', 'planner') : path.join(root, '.neco', 'private');
}
/** El correo con el que se firman los commits, en minúsculas. */
function gitEmail(cwd) {
    try {
        return execFileSync('git', ['config', 'user.email'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).trim().toLowerCase();
    }
    catch {
        return '';
    }
}
export const isProject = (dir) => fs.existsSync(path.join(dir, CONFIG_FILE));
/** Crea un proyecto en la carpeta (conserva lo que ya exista). */
export function initProject(dir, o = {}) {
    const root = path.resolve(dir);
    fs.mkdirSync(root, { recursive: true });
    if (!isProject(root)) {
        const name = o.name || path.basename(root);
        const c = defaultConfig(name, (o.key || keyFrom(name)).toUpperCase());
        const user = o.user ?? whoami(root);
        if (user)
            c.members = [{ id: slug(user), name: user, color: '#2f6fed' }];
        validateConfig(c);
        fs.writeFileSync(path.join(root, CONFIG_FILE), configText(c));
    }
    for (const d of ['issues', 'sprints', 'templates'])
        fs.mkdirSync(path.join(root, d), { recursive: true });
    const attrs = path.join(root, '.gitattributes');
    const current = fs.existsSync(attrs) ? fs.readFileSync(attrs, 'utf8') : '';
    if (!current.includes('history.jsonl merge=union'))
        fs.writeFileSync(attrs, current + (current && !current.endsWith('\n') ? '\n' : '') + gitattributes);
    const tdir = path.join(root, 'templates');
    if (!fs.readdirSync(tdir).length)
        for (const t of TEMPLATE_GALLERY)
            fs.writeFileSync(path.join(tdir, t.slug + '.md'), templateText(t));
    return root;
}
/** Extensión de una imagen según su cabecera (no se fía del nombre). */
export function imageExt(data) {
    const h = data.subarray(0, 12);
    if (h[0] === 0x89 && h.toString('latin1', 1, 4) === 'PNG')
        return 'png';
    if (h[0] === 0xff && h[1] === 0xd8)
        return 'jpg';
    if (h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP')
        return 'webp';
    if (h.toString('latin1', 0, 3) === 'GIF')
        return 'gif';
    return fail(415, 'Formato no admitido: usa PNG, JPG, WebP o GIF.');
}
/** Una plantilla como archivo (frontmatter + descripción). */
function templateText(t) {
    return writeFrontmatter({
        name: t.name,
        description: t.description?.trim() || undefined,
        type: t.type,
        priority: t.priority,
        labels: t.labels?.length ? t.labels : undefined,
        title: t.title,
        points: typeof t.points === 'number' ? t.points : undefined,
        tasks: t.tasks?.length ? writeTasks(readTasks(t.tasks)) : undefined,
        fields: t.fields && Object.keys(t.fields).length ? t.fields : undefined,
        propOrder: t.propOrder?.length ? t.propOrder : undefined,
    }, t.body ?? '');
}
function configText(c) {
    return '# Proyecto de Necodemicon. Edítalo aquí o desde Ajustes en la aplicación.\n' + stringify(c, { lineWidth: 0 });
}
const safeName = (n) => {
    const base = path
        .basename(n.normalize('NFC'))
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
        .replace(/^\.+/, '_')
        .trim();
    if (!base)
        fail(400, 'Nombre de archivo inválido.');
    return base.slice(0, 120);
};
// ───────────── Checklist de una issue (campo «tasks») ─────────────
/**
 * En el frontmatter van como lista de textos «[ ] Hacer algo» / «[x] Hecho» (legible y con diffs claros en Git).
 * También se aceptan objetos { text, done }.
 */
export function readTasks(v) {
    if (!Array.isArray(v))
        return [];
    const out = [];
    for (const x of v) {
        if (typeof x === 'string') {
            const m = /^\s*\[( |x|X)\]\s*(.*)$/.exec(x);
            out.push(m ? { done: m[1] !== ' ', text: m[2].trim() } : { done: false, text: x.trim() });
        }
        else if (x && typeof x === 'object' && typeof x.text === 'string')
            out.push({ text: x.text.trim(), done: !!x.done });
    }
    return out.filter((t) => t.text);
}
const writeTasks = (ts) => (ts.length ? ts.map((t) => `[${t.done ? 'x' : ' '}] ${t.text}`) : undefined);
function cleanTasks(v) {
    if (v == null)
        return [];
    if (!Array.isArray(v))
        fail(400, 'Las tareas deben ser una lista.');
    return readTasks(v).map((t) => ({ text: t.text.replace(/\s+/g, ' ').slice(0, 500), done: t.done }));
}
/** «marcar «x» en el checklist», «añadir «x» al checklist»… o un resumen si cambian varios. */
function describeTasks(a, b) {
    const key = (t) => t.text;
    const before = new Map(a.map((t) => [key(t), t]));
    const after = new Map(b.map((t) => [key(t), t]));
    const added = b.filter((t) => !before.has(key(t)));
    const removed = a.filter((t) => !after.has(key(t)));
    const toggled = b.filter((t) => before.has(key(t)) && before.get(key(t)).done !== t.done);
    const n = added.length + removed.length + toggled.length;
    if (n === 1) {
        if (added.length)
            return `añadir «${clip(added[0].text, 40)}» al checklist`;
        if (removed.length)
            return `quitar «${clip(removed[0].text, 40)}» del checklist`;
        return toggled[0].done ? `marcar «${clip(toggled[0].text, 40)}» en el checklist` : `desmarcar «${clip(toggled[0].text, 40)}» en el checklist`;
    }
    if (!n)
        return 'reordenar el checklist';
    return `actualizar el checklist (${b.filter((t) => t.done).length}/${b.length} hechos)`;
}
// ───────────── Mensajes de commit (Conventional Commits) ─────────────
const nameIn = (xs, id) => xs?.find((x) => x.id === id)?.name ?? (id == null || id === '' ? '' : String(id));
/** Enlace de una issue con algo del proyecto: «tipo:id». */
const REF = /^[a-z]+:\S.{0,499}$/;
const FIELD_ES = {
    title: 'Título',
    body: 'Descripción',
    status: 'Estado',
    type: 'Tipo',
    priority: 'Prioridad',
    assignee: 'Asignada a',
    reporter: 'Informador',
    labels: 'Etiquetas',
    repos: 'Repositorios',
    sprint: 'Sprint',
    parent: 'Padre',
    points: 'Puntos',
    start: 'Inicio',
    due: 'Vence',
    links: 'Vínculos',
    refs: 'Del proyecto',
    fields: 'Campos',
    tasks: 'Checklist',
};
const CONFIG_ES = {
    name: 'el nombre',
    key: 'la clave',
    description: 'la descripción',
    statuses: 'los estados',
    types: 'los tipos',
    priorities: 'las prioridades',
    labels: 'las etiquetas',
    repos: 'los repositorios',
    members: 'las personas',
    fields: 'los campos',
    views: 'las vistas',
    points: 'los puntos',
    appearance: 'la apariencia',
    sprintPrefix: 'el código de los sprints',
    propOrder: 'el orden de las propiedades',
    callouts: 'los avisos',
    git: 'los ajustes de Git',
};
const joinEs = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1]);
function fieldValue(c, field, v) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length))
        return '—';
    if (field === 'tasks')
        return `${v.filter((t) => t.done).length}/${v.length} hechos`;
    if (field === 'status')
        return nameIn(c.statuses, v);
    if (field === 'type')
        return nameIn(c.types, v);
    if (field === 'priority')
        return nameIn(c.priorities, v);
    if (field === 'assignee' || field === 'reporter')
        return nameIn(c.members, v);
    if (field === 'repos')
        return v.map((r) => nameIn(c.repos, r)).join(', ');
    if (field === 'links')
        return v.map((l) => `${linkLabel(l.type)} ${l.id}`).join(', ');
    if (Array.isArray(v))
        return v.join(', ');
    if (typeof v === 'object')
        return clip(JSON.stringify(v), 60);
    return clip(String(v), 80);
}
/** Resumen de una edición de issue: qué campos cambian y, en el cuerpo, de qué a qué. */
function describeUpdate(c, u) {
    const { issue, entries } = u;
    if (!entries.length)
        return { type: 'chore', scope: issue.id, subject: 'reordenar' };
    const phrases = [];
    const add = (text, doc = false) => phrases.push({ text, doc });
    for (const e of entries) {
        const to = e.to;
        switch (e.field) {
            case 'title':
                add(`renombrar a «${clip(String(to), 40)}»`, true);
                break;
            case 'body':
                add('editar la descripción', true);
                break;
            case 'status':
                add(`mover a «${nameIn(c.statuses, to)}»`);
                break;
            case 'assignee':
                add(to ? `asignar a ${nameIn(c.members, to)}` : 'quitar la asignación');
                break;
            case 'priority':
                add(`cambiar la prioridad a «${nameIn(c.priorities, to)}»`);
                break;
            case 'type':
                add(`cambiar el tipo a «${nameIn(c.types, to)}»`);
                break;
            case 'sprint':
                add(to ? `mover al sprint ${to}` : 'sacar del sprint');
                break;
            case 'parent':
                add(to ? `colgar de ${to}` : 'quitar el padre');
                break;
            case 'points':
                add(to == null ? 'quitar la estimación' : `estimar en ${to} pts`);
                break;
            case 'start':
            case 'due':
                add(e.field === 'start' ? 'cambiar la fecha de inicio' : 'cambiar la fecha de vencimiento');
                break;
            case 'labels':
                add('actualizar las etiquetas');
                break;
            case 'repos':
                add('actualizar los repositorios');
                break;
            case 'links': {
                const a = e.from ?? [];
                const b = e.to ?? [];
                const added = b.filter((l) => !a.some((x) => x.id === l.id && x.type === l.type));
                const removed = a.filter((l) => !b.some((x) => x.id === l.id && x.type === l.type));
                if (added.length === 1 && !removed.length)
                    add(`vincular: ${linkLabel(added[0].type)} ${added[0].id}`);
                else if (removed.length === 1 && !added.length)
                    add(`quitar el vínculo con ${removed[0].id}`);
                else
                    add('actualizar los vínculos');
                break;
            }
            case 'fields': {
                const a = e.from ?? {};
                const b = e.to ?? {};
                const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
                const def = (k) => c.fields.find((f) => f.id === k);
                if (keys.length === 1) {
                    const f = def(keys[0]);
                    const name = f?.name ?? keys[0];
                    const text = f ? fieldText(f, b[keys[0]], c) : String(b[keys[0]] ?? '');
                    add(emptyValue(b[keys[0]]) ? `vaciar ${name}` : `${name}: «${clip(text, 60)}»`);
                }
                else
                    add('actualizar ' + (keys.length ? keys.map((k) => def(k)?.name ?? k).join(', ') : 'los campos'));
                break;
            }
            case 'refs': {
                const a = e.from ?? [];
                const b = e.to ?? [];
                const added = b.filter((r) => !a.includes(r));
                const removed = a.filter((r) => !b.includes(r));
                if (added.length === 1 && !removed.length)
                    add(`enlazar con ${clip(added[0], 60)}`);
                else if (removed.length === 1 && !added.length)
                    add(`quitar el enlace con ${clip(removed[0], 60)}`);
                else
                    add('actualizar los enlaces al proyecto');
                break;
            }
            case 'reporter':
                add('cambiar el informador');
                break;
            case 'tasks':
                add(describeTasks(e.from ?? [], e.to ?? []));
                break;
        }
    }
    const uniq = [...new Set(phrases.map((p) => p.text))];
    const subject = uniq.length > 3 ? `actualizar ${uniq.length} campos` : joinEs(uniq);
    const lines = entries
        .filter((e) => e.field !== 'body')
        .map((e) => `- ${FIELD_ES[e.field] ?? e.field}: ${fieldValue(c, e.field, e.from)} → ${fieldValue(c, e.field, e.to)}`);
    return {
        type: phrases.every((p) => p.doc) ? 'docs' : 'chore',
        scope: issue.id,
        subject,
        body: [`«${clip(issue.title, 80)}»`, ...(lines.length ? ['', ...lines] : [])].join('\n'),
    };
}
export class Project {
    root;
    user;
    configCache;
    issueCache = new Map();
    /** Si está activo, cada acción de escritura se guarda como su propio commit (ver commits.ts). */
    commitsOn = false;
    txDepth = 0;
    touched = new Set();
    /** Activa los commits automáticos (la app, la CLI y el MCP lo hacen; se puede desactivar en Ajustes → Git). */
    enableCommits(on = true) {
        this.commitsOn = on;
        return this;
    }
    /** Espera a que terminen los commits pendientes y devuelve los errores (p. ej. «git no sabe quién eres»). */
    flushCommits() {
        return flushCommits(this.root);
    }
    /** Escribe archivos del proyecto (fuera de issues/) como una acción con su propio commit. */
    writeProjectFiles(files, commit) {
        return this.tx(() => {
            for (const [rel, text] of Object.entries(files)) {
                const f = path.resolve(this.root, rel);
                if (!f.startsWith(path.resolve(this.root) + path.sep))
                    fail(400, 'Ruta fuera del proyecto: ' + rel);
                fs.mkdirSync(path.dirname(f), { recursive: true });
                fs.writeFileSync(f, text);
                this.mark(f);
            }
            return Object.keys(files);
        }, () => commit);
    }
    mark(...paths) {
        if (this.commitsOn)
            for (const p of paths)
                this.touched.add(p);
    }
    /**
     * Una acción de escritura: lo que toque (marcado con `mark`) se guarda en un solo commit al terminar. Si una acción
     * llama a otras (borrar una issue limpia sus hijas), el commit es el de la más externa.
     */
    tx(fn, describe) {
        this.txDepth++;
        let r;
        try {
            r = fn();
        }
        catch (e) {
            if (--this.txDepth === 0)
                this.touched.clear();
            throw e;
        }
        if (--this.txDepth === 0) {
            const paths = [...this.touched];
            this.touched.clear();
            if (paths.length && this.commitsOn && this.config().git?.autoCommit !== false) {
                const c = describe(r);
                if (c) {
                    const me = this.config().members.find((m) => m.id === this.human())?.name ?? this.user;
                    journalFor(this.root).add(paths, { by: me, agent: this.agent?.name, ...c });
                }
            }
        }
        return r;
    }
    /** Índice SQLite (proyectos grandes): si está, las búsquedas y recuentos no leen todos los archivos. */
    index;
    /** Abre (o crea) el índice local si este Node tiene SQLite. Devuelve undefined si no. */
    useIndex() {
        if (this.index)
            return this.index;
        if (!sqlite())
            return undefined;
        try {
            this.index = new IssueIndex(this);
        }
        catch {
            this.index = undefined;
        }
        return this.index;
    }
    /** Prepara el proyecto para consultar: abre el índice y, si nadie lo mantiene al día, lo sincroniza (solo lo que cambió). */
    async ready(o = {}) {
        const ix = this.useIndex();
        if (ix && !ix.isFresh() && !ix.unchangedOnDisk()) {
            ix.onProgress = o.onProgress;
            await ix.sync();
        }
        return this;
    }
    /** Busca con el lenguaje de búsqueda (índice si lo hay; si no, en memoria). */
    search(q = '', o = {}) {
        if (this.index)
            return this.index.query({ q, ...o });
        const all = this.issues();
        const c = this.config();
        const test = matcher(q, { config: c, me: this.agent ? this.human() : this.me(), sprints: this.sprints(), issues: all });
        const list = all.filter(test);
        const pos = (arr, id) => {
            const k = arr.findIndex((x) => x.id === id);
            return k < 0 ? 999 : k;
        };
        const num = (i) => Number(i.id.split('-')[1]);
        const desc = o.order === 'desc';
        const by = {
            updated: (a, b) => b.updated.localeCompare(a.updated),
            created: (a, b) => b.created.localeCompare(a.created),
            priority: (a, b) => pos(c.priorities, a.priority) - pos(c.priorities, b.priority) || a.rank - b.rank,
            status: (a, b) => pos(c.statuses, a.status) - pos(c.statuses, b.status) || a.rank - b.rank,
            id: (a, b) => num(b) - num(a),
            due: (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.rank - b.rank,
            title: (a, b) => a.title.localeCompare(b.title),
            rank: (a, b) => a.rank - b.rank,
        };
        const cmp = by[o.sort ?? 'rank'] ?? by.rank;
        list.sort(desc && o.sort !== 'updated' && o.sort !== 'created' && o.sort !== 'id' ? (a, b) => cmp(b, a) : cmp);
        const offset = o.offset ?? 0;
        return { total: list.length, items: list.slice(offset, offset + (o.limit ?? list.length)) };
    }
    /**
     * Búsqueda general: issues (título, descripción, checklist, campos, etiquetas y comentarios), comentarios y personas.
     * Los filtros del lenguaje de búsqueda (`status:`, `assignee:`…) solo afectan a las issues; el texto libre se busca en todo.
     */
    searchAll(q = '', o = {}) {
        const norm = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const limit = o.limit ?? 30;
        const text = parseQuery(q)
            .filter((t) => t.key === 'text' && !t.neg)
            .map((t) => t.value)
            .join(' ')
            .trim();
        if (!text) {
            const r = this.search(q, { sort: q.trim() ? 'rank' : 'updated', limit });
            return { issues: { total: r.total, items: r.items }, comments: { total: 0, items: [] }, people: [] };
        }
        const toks = norm(text)
            .split(/[^\p{L}\p{N}-]+/u)
            .filter(Boolean);
        // Personas: las que coinciden con alguna palabra (por el principio de su nombre, id o email).
        const c = this.config();
        const filters = parseQuery(q)
            .filter((t) => t.key !== 'text')
            .map((t) => (t.neg ? '-' : '') + t.key + ':' + (t.op === '=' ? '' : t.op) + (/\s/.test(t.value) ? `"${t.value}"` : t.value))
            .join(' ');
        const wordsOf = (x) => norm(x).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
        const matchedBy = c.members
            .map((m) => {
            const words = [...wordsOf(m.name), ...wordsOf(m.id), norm(m.id), ...(m.email ? [norm(m.email), ...wordsOf(m.email)] : [])];
            const hit = toks.filter((t) => words.some((w) => w === t || (t.length >= 3 && w.startsWith(t))));
            return { m, hit, rest: toks.filter((t) => !hit.includes(t)) };
        })
            .filter((x) => x.hit.length)
            .sort((a, b) => b.hit.length - a.hit.length || a.m.name.localeCompare(b.m.name));
        const best = matchedBy.length ? matchedBy[0].hit.length : 0;
        const focus = matchedBy.filter((x) => x.hit.length === best).slice(0, 3);
        const commentedBy = (id) => {
            if (this.index)
                return this.index.db.prepare('select c.issue, c.id, c.author, c.created, c.body from cmts c where c.author = ? order by c.created desc').all(id).map((r) => ({ ...r, issue: r.issue }));
            const out = [];
            for (const i of this.issues())
                if (i.comments)
                    for (const x of this.comments(i.id))
                        if (x.author === id)
                            out.push({ ...x, issue: i.id });
            return out.sort((a, b) => b.created.localeCompare(a.created));
        };
        const authored = new Map(focus.map((x) => [x.m.id, commentedBy(x.m.id)]));
        let comments;
        if (this.index)
            comments = this.index.searchComments(text, limit);
        else {
            const hits = [];
            for (const i of this.issues())
                if (i.comments)
                    for (const c of this.comments(i.id)) {
                        const hay = norm(c.body + ' ' + c.author);
                        if (toks.every((t) => hay.includes(t)))
                            hits.push({ issue: i.id, title: i.title, id: c.id, author: c.author, created: c.created, snippet: snippet(c.body, toks) });
                    }
            hits.sort((a, b) => b.created.localeCompare(a.created));
            comments = { total: hits.length, items: hits.slice(0, limit), all: hits };
        }
        // Comentarios escritos por la persona buscada (con el resto de palabras, si las hay, en el texto).
        {
            const have = new Set(comments.items.map((x) => x.issue + '/' + x.id));
            const extra = [];
            for (const { m, rest } of focus)
                for (const x of authored.get(m.id) ?? []) {
                    if (have.has(x.issue + '/' + x.id) || !rest.every((t) => norm(x.body).includes(t)))
                        continue;
                    have.add(x.issue + '/' + x.id);
                    extra.push({ issue: x.issue, title: this.exists(x.issue) ? this.issue(x.issue).title : x.issue, id: x.id, author: x.author, created: x.created, snippet: snippet(x.body, rest.length ? rest : toks) });
                }
            if (extra.length) {
                const all = [...comments.items, ...extra].sort((a, b) => b.created.localeCompare(a.created));
                comments = { ...comments, total: comments.total + extra.length, items: all.slice(0, limit) };
            }
        }
        // Relevancia: se piden los candidatos (los más recientes primero) y se ordenan por dónde coincide el texto.
        const cand = this.search(q, { sort: 'updated', limit: 400 });
        const key = this.config().key;
        const phrase = norm(text);
        const wordStart = (hay, t) => hay.startsWith(t) || new RegExp('[^\\p{L}\\p{N}]' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u').test(hay);
        const score = (i) => {
            const id = norm(i.id);
            const title = norm(i.title);
            let n = 0;
            if (id === phrase || id === norm(key) + '-' + phrase)
                n += 1000;
            if (title === phrase)
                n += 300;
            else if (title.startsWith(phrase))
                n += 200;
            else if (title.includes(phrase))
                n += 120;
            for (const t of toks) {
                if (wordStart(title, t))
                    n += 40;
                else if (title.includes(t))
                    n += 15;
                if (i.labels.some((l) => norm(l) === t))
                    n += 10;
                if ((i.tasks ?? []).some((x) => norm(x.text).includes(t)))
                    n += 4;
                if (norm(i.body).includes(t))
                    n += 3;
            }
            const cat = this.config().statuses.find((x) => x.id === i.status)?.category;
            if (cat !== 'done')
                n += 2;
            return n;
        };
        // Sin índice, las issues que coinciden solo por sus comentarios se añaden aquí (si cumplen los filtros).
        const viaComments = comments.all;
        if (viaComments?.length) {
            const filters = (q.match(/(?:^|\s)-?\w+:("[^"]*"|\S+)/g) ?? []).join(' ').trim();
            const ok = new Set(this.search(filters).items.map((i) => i.id));
            const have = new Set(cand.items.map((i) => i.id));
            for (const id of new Set(viaComments.map((c) => c.issue)))
                if (ok.has(id) && !have.has(id)) {
                    cand.items.push(this.issue(id));
                    cand.total++;
                    have.add(id);
                }
            delete comments.all;
        }
        // Tickets relacionados con la persona buscada: los que tiene asignados, informa, comentó o la nombran en un campo.
        const why = {};
        const boost = new Map();
        {
            const have = new Map(cand.items.map((i) => [i.id, i]));
            const note = (i, reason, n) => {
                ;
                (why[i.id] ??= []).includes(reason) || why[i.id].push(reason);
                boost.set(i.id, (boost.get(i.id) ?? 0) + n);
                if (!have.has(i.id)) {
                    have.set(i.id, i);
                    cand.items.push(i);
                    cand.total++;
                }
            };
            const userFields = c.fields.filter((f) => f.type === 'user' || f.type === 'users');
            for (const { m, rest } of focus) {
                const first = m.name.split(/\s+/)[0];
                const scope = (extra) => this.search(`${filters} ${extra} ${rest.join(' ')}`.trim(), { sort: 'updated', limit: 300 }).items;
                for (const i of scope(`assignee:${m.id}`))
                    note(i, `asignada a ${first}`, 60);
                for (const i of scope(`reporter:${m.id}`))
                    note(i, `la informa ${first}`, 30);
                for (const f of userFields)
                    for (const i of scope(`${f.id}:${m.id}`))
                        note(i, `${f.name}: ${first}`, 35);
                const ok = new Set(this.search(`${filters} ${rest.join(' ')}`.trim(), { limit: 5000 }).items.map((i) => i.id));
                for (const id of new Set((authored.get(m.id) ?? []).map((x) => x.issue)))
                    if (ok.has(id) && this.exists(id))
                        note(have.get(id) ?? this.issue(id), `${first} comentó`, 20);
            }
        }
        let ranked = cand.items.map((i, k) => ({ i, n: score(i) + (boost.get(i.id) ?? 0), k })).sort((a, b) => b.n - a.n || a.k - b.k).map((x) => x.i);
        // «12» o «LUDO-12» abren directamente esa issue aunque el texto no aparezca en ella.
        const direct = /^\d+$/.test(text) ? `${key}-${text}` : /^[a-z][a-z0-9]*-\d+$/i.test(text) ? text.toUpperCase() : null;
        let total = cand.total;
        if (direct && !ranked.some((i) => i.id === direct)) {
            try {
                ranked = [this.issue(direct), ...ranked];
                total++;
            }
            catch { }
        }
        const issues = { total, items: ranked.slice(0, limit) };
        const count = (sql, id) => Number(this.index.db.prepare(sql).get(id).n);
        const people = matchedBy.map(({ m }) => ({
            id: m.id,
            name: m.name,
            ...(m.email ? { email: m.email } : {}),
            ...(m.color ? { color: m.color } : {}),
            ...(m.avatar ? { avatar: m.avatar } : {}),
            open: this.search(`assignee:${m.id} is:open`, { limit: 0 }).total,
            total: this.search(`assignee:${m.id}`, { limit: 0 }).total,
            reported: this.search(`reporter:${m.id}`, { limit: 0 }).total,
            commented: authored.get(m.id)?.length ?? (this.index ? count('select count(*) n from cmts where author = ?', m.id) : commentedBy(m.id).length),
        }));
        for (const k of Object.keys(why))
            if (!issues.items.some((i) => i.id === k))
                delete why[k];
        return { issues, comments, people, why };
    }
    /** Recuentos agrupados por un campo para una búsqueda. */
    countBy(q, by) {
        if (this.index)
            return this.index.counts(q, by);
        const out = {};
        for (const i of this.search(q).items) {
            const k = i[by] ?? '';
            out[k] ??= { count: 0, points: 0 };
            out[k].count++;
            out[k].points += i.points ?? 0;
        }
        return out;
    }
    /** ¿Existe la issue? (sin leer todas) */
    exists(id) {
        try {
            return fs.existsSync(this.issueFile(id));
        }
        catch {
            return false;
        }
    }
    /** Issues que cumplen campo = valor (con el índice, sin leer todos los archivos). */
    where(field, value) {
        if (this.index)
            return this.index.lookup(this.index.ids(`${field} = ?`, value));
        return this.issues().filter((i) => i[field] === value);
    }
    constructor(root, user) {
        this.root = path.resolve(root);
        if (!isProject(this.root))
            fail(404, 'La carpeta no es un proyecto de Necodemicon: ' + this.root);
        this.user = user ?? whoami(this.root);
        this.privateRoot = privateRootOf(this.root);
        // Git no guarda carpetas vacías: en un clon recién hecho pueden faltar.
        for (const d of ['issues', 'sprints', 'templates'])
            fs.mkdirSync(path.join(this.root, d), { recursive: true });
    }
    p(...parts) {
        return path.join(this.root, ...parts);
    }
    checkId(id) {
        if (!/^[A-Z][A-Z0-9]*-\d+$/.test(id))
            fail(400, 'Identificador de issue inválido: ' + id);
        return id;
    }
    // ───────────── Configuración ─────────────
    config() {
        const file = this.p(CONFIG_FILE);
        const mtime = fs.statSync(file).mtimeMs;
        if (this.configCache?.mtime === mtime)
            return this.configCache.config;
        let raw;
        try {
            raw = parse(fs.readFileSync(file, 'utf8'));
        }
        catch (e) {
            fail(422, 'necodemicon.yaml no es YAML válido: ' + e.message);
        }
        const config = normalizeConfig(raw, path.basename(this.root));
        this.configCache = { mtime, config };
        return config;
    }
    saveConfig(next, renames = {}) {
        const before = this.config();
        return this.tx(() => this.writeConfig(next, renames), (c) => {
            const keys = Object.keys(CONFIG_ES).filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(c[k] ?? null));
            return { type: 'chore', scope: 'config', subject: keys.length ? 'actualizar ' + joinEs(keys.map((k) => CONFIG_ES[k])) : 'actualizar la configuración' };
        });
    }
    writeConfig(next, renames = {}) {
        const c = validateConfig(next);
        const prev = this.config();
        const files = fs.readdirSync(this.p('issues'));
        const used = (key) => files.some(f => f.startsWith(key + '-'));
        for (const b of c.boards ?? []) {
            if (!prev.boards?.some(old => old.key === b.key) && used(b.key))
                fail(409, 'Esa clave ya tiene tickets.');
        }
        for (const b of prev.boards ?? []) {
            if (!c.boards?.some(next => next.key === b.key) && (used(b.key) || this.sprints().some(s => s.board === b.key)))
                fail(409, 'El workspace todavía tiene tickets o sprints.');
        }
        // La foto de perfil se gestiona aparte (setAvatar): un borrador antiguo de Ajustes no debe perderla.
        for (const m of c.members) {
            const old = prev.members.find((x) => x.id === m.id)?.avatar;
            if (!m.avatar && old)
                m.avatar = old;
            if (m.avatar && !fs.existsSync(this.p('avatars', path.basename(m.avatar))))
                delete m.avatar;
        }
        // Imágenes de apariencia que dejan de usarse: fuera del repositorio.
        for (const k of ['icon', 'cover']) {
            const was = prev.appearance[k];
            const now = c.appearance[k];
            if (now?.startsWith('img:') && !fs.existsSync(this.p('assets', path.basename(now.slice(4)))))
                delete c.appearance[k];
            if (was?.startsWith('img:') && was !== now) {
                this.mark(this.p('assets', path.basename(was.slice(4))));
                fs.rmSync(this.p('assets', path.basename(was.slice(4))), { force: true });
            }
        }
        // Estados eliminados: las issues que los usen se mueven al que se indique.
        const removed = prev.statuses.filter((s) => !c.statuses.some((n) => n.id === s.id));
        for (const s of removed) {
            const using = this.where('status', s.id);
            if (!using.length)
                continue;
            const target = renames.statuses?.[s.id];
            if (!target || !c.statuses.some((n) => n.id === target))
                fail(409, `El estado «${s.name}» tiene ${using.length} issues: elige a qué estado moverlas.`);
            for (const i of using)
                this.update(i.id, { status: target });
        }
        this.mark(this.p(CONFIG_FILE));
        fs.writeFileSync(this.p(CONFIG_FILE), configText(c));
        this.configCache = undefined;
        return this.config();
    }
    // ───────────── Fotos de perfil ─────────────
    avatarPath(file) {
        if (!/^[\w.-]+\.(png|jpe?g|webp|gif)$/i.test(file))
            fail(400, 'Nombre de imagen inválido.');
        const f = this.p('avatars', file);
        if (!fs.existsSync(f))
            fail(404, 'No existe la imagen.');
        return f;
    }
    /** Guarda (o quita, con null) la foto de un miembro en avatars/ y la enlaza en necodemicon.yaml. */
    setAvatar(memberId, data) {
        return this.tx(() => this.writeAvatar(memberId, data), (c) => ({ type: 'chore', scope: 'config', subject: `${data ? 'cambiar' : 'quitar'} la foto de ${nameIn(c.members, memberId) || memberId}` }));
    }
    writeAvatar(memberId, data) {
        this.mark(this.p('avatars'), this.p(CONFIG_FILE));
        const c = this.config();
        let m = c.members.find((x) => x.id === memberId);
        if (!m) {
            if (memberId !== this.me())
                fail(404, 'No existe la persona ' + memberId + '.');
            m = { id: memberId, name: this.user || memberId };
            c.members.push(m);
        }
        const dir = this.p('avatars');
        const ext = data ? imageExt(data) : undefined;
        const safe = slug(memberId) || 'persona';
        if (fs.existsSync(dir))
            for (const f of fs.readdirSync(dir))
                if (f.startsWith(safe + '-'))
                    fs.rmSync(path.join(dir, f), { force: true });
        if (data) {
            fs.mkdirSync(dir, { recursive: true });
            m.avatar = `${safe}-${Date.now().toString(36)}.${ext}`;
            fs.writeFileSync(path.join(dir, m.avatar), data);
        }
        else
            delete m.avatar;
        fs.writeFileSync(this.p(CONFIG_FILE), configText(validateConfig(c)));
        this.configCache = undefined;
        return this.config();
    }
    // ───────────── Apariencia ─────────────
    assetPath(file) {
        if (!/^[\w.-]+\.(png|jpe?g|webp|gif)$/i.test(file))
            fail(400, 'Nombre de imagen inválido.');
        const f = this.p('assets', file);
        if (!fs.existsSync(f))
            fail(404, 'No existe la imagen.');
        return f;
    }
    /** Guarda (o quita, con null) el icono o la portada del proyecto en assets/ y lo enlaza en la apariencia. */
    setAppearanceImage(kind, data) {
        return this.tx(() => this.writeAppearanceImage(kind, data), () => ({ type: 'chore', scope: 'config', subject: `${data ? 'cambiar' : 'quitar'} ${kind === 'icon' ? 'el icono' : 'la portada'} del proyecto` }));
    }
    writeAppearanceImage(kind, data) {
        this.mark(this.p('assets'), this.p(CONFIG_FILE));
        const c = this.config();
        const dir = this.p('assets');
        const prev = c.appearance[kind];
        if (prev?.startsWith('img:'))
            fs.rmSync(path.join(dir, path.basename(prev.slice(4))), { force: true });
        if (data) {
            const name = `${kind}-${Date.now().toString(36)}.${imageExt(data)}`;
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, name), data);
            c.appearance[kind] = 'img:' + name;
        }
        else
            c.appearance[kind] = kind === 'icon' ? 'initials' : 'none';
        fs.writeFileSync(this.p(CONFIG_FILE), configText(validateConfig(c)));
        this.configCache = undefined;
        return this.config();
    }
    /** Miembro que corresponde al usuario actual (por id, nombre o email). */
    /** Agente de IA que actúa sobre el proyecto (sus cambios quedan firmados como suyos, no de la persona). */
    agent;
    /** Quién es esta persona en el equipo, cuando lo dice Necodemicon. */
    as;
    email;
    /** Los tickets privados no se enseñan a los agentes (ni a quien pregunta por el MCP). */
    hidePrivate = false;
    /** Hace que las acciones se registren como del agente `name` (por ejemplo «Claude Code»). */
    asAgent(name) {
        const id = 'ia-' + (slug(name) || 'agente');
        this.agent = { id, name };
        this.hidePrivate = true;
        return this;
    }
    me() {
        if (this.agent)
            return this.agent.id;
        return this.human();
    }
    /** La persona del equipo (aunque actúe un agente en su nombre). */
    human() {
        const members = this.config().members;
        if (this.as && members.some((m) => m.id === this.as))
            return this.as;
        const u = this.user.toLowerCase();
        const m = members.find((m) => m.id === slug(this.user) || m.name.toLowerCase() === u || m.email?.toLowerCase() === u) ?? this.byEmail(members);
        return m?.id ?? slug(this.user);
    }
    /** Con otro nombre en el equipo que en git: el correo de los commits es el mismo. */
    byEmail(members) {
        this.email ??= process.env.NECO_USER ? '' : gitEmail(this.root);
        return this.email ? members.find((m) => m.email?.toLowerCase() === this.email) : undefined;
    }
    // ───────────── Issues ─────────────
    privateRoot;
    /** La carpeta issues/ de un ticket: la compartida o, si es privado, la de este ordenador. */
    issuesDir(id = '') {
        return path.join(isPrivateId(id) ? this.privateRoot : this.root, 'issues');
    }
    /** Los ficheros y carpetas de todos los tickets que puede ver quien usa el tablero. A los agentes no se les enseñan los privados. */
    issueEntries() {
        const list = (dir) => {
            try {
                return fs.readdirSync(dir, { withFileTypes: true });
            }
            catch {
                return [];
            }
        };
        return [...list(this.issuesDir()), ...(this.hidePrivate ? [] : list(this.issuesDir(PRIVATE_KEY + '-')).filter((e) => isPrivateId(e.name)))];
    }
    issueFile(id) {
        if (this.hidePrivate && isPrivateId(id))
            fail(404, 'El ticket ' + id + ' es privado: solo lo ve quien lo escribió.');
        return path.join(this.issuesDir(id), this.checkId(id) + '.md');
    }
    issueDir(id) {
        return path.join(this.issuesDir(id), this.checkId(id));
    }
    /**
     * Lee el archivo de una issue. `hasDir: false` evita mirar su carpeta (comentarios y adjuntos) cuando ya se sabe que no
     * existe: con cientos de miles de issues, esos accesos al disco son lo que más cuesta.
     */
    readIssueFile(file, o = {}) {
        return this.parseIssue(file, { ...o, noCache: true });
    }
    parseIssue(file, o = {}) {
        const stat = o.stat ?? fs.statSync(file, { throwIfNoEntry: false });
        if (!stat?.isFile())
            return;
        const cached = this.issueCache.get(file);
        if (cached && cached.mtime === stat.mtimeMs)
            return cached.issue;
        const { meta, body } = readFrontmatter(fs.readFileSync(file, 'utf8'));
        const id = str(meta.id) ?? path.basename(file, '.md');
        const c = this.config();
        const dir = path.join(path.dirname(file), id);
        const count = (sub) => {
            if (o.hasDir === false)
                return 0;
            try {
                return fs.readdirSync(path.join(dir, sub)).filter((f) => !f.startsWith('.')).length;
            }
            catch {
                return 0;
            }
        };
        const boxes = [...body.matchAll(/^\s*[-*+] \[( |x|X)\] /gm)];
        const links = Array.isArray(meta.links) ? meta.links.filter((l) => l && typeof l.id === 'string' && typeof l.type === 'string') : [];
        const issue = {
            id,
            board: boardKey(c, id),
            ...(isPrivateId(id) ? { private: true } : {}),
            question: meta.question,
            title: str(meta.title) ?? '(sin título)',
            type: str(meta.type) ?? c.types[0].id,
            status: str(meta.status) ?? c.statuses[0].id,
            priority: str(meta.priority) ?? c.priorities[Math.floor(c.priorities.length / 2)].id,
            assignee: str(meta.assignee),
            reporter: str(meta.reporter),
            labels: Array.isArray(meta.labels) ? meta.labels.map(String) : [],
            repos: Array.isArray(meta.repos) ? meta.repos.map(String) : typeof meta.repos === 'string' ? [meta.repos] : [],
            sprint: str(meta.sprint),
            parent: str(meta.parent),
            points: typeof meta.points === 'number' ? meta.points : undefined,
            start: day(meta.start),
            due: day(meta.due),
            links,
            refs: Array.isArray(meta.refs) ? meta.refs.map(String).filter((r) => REF.test(r)) : [],
            rank: typeof meta.rank === 'number' ? meta.rank : Number(id.split('-')[1]) * 1000,
            created: iso(meta.created) ?? new Date(stat.birthtimeMs || stat.mtimeMs).toISOString(),
            updated: iso(meta.updated) ?? new Date(stat.mtimeMs).toISOString(),
            resolved: iso(meta.resolved),
            fields: meta.fields && typeof meta.fields === 'object' ? meta.fields : {},
            ...(str(meta.template) ? { template: str(meta.template) } : {}),
            body: body.replace(/^\s*\n/, ''),
            checklist: {
                done: boxes.filter((b) => b[1] !== ' ').length,
                total: boxes.length,
            },
            tasks: readTasks(meta.tasks),
            comments: count('comments'),
            attachments: count('attachments'),
            file: path.relative(this.root, file).split(path.sep).join('/'),
        };
        if (!o.noCache)
            this.issueCache.set(file, { mtime: stat.mtimeMs, issue });
        return issue;
    }
    issues() {
        const out = [];
        for (const { name: f } of this.issueEntries()) {
            if (!f.endsWith('.md'))
                continue;
            try {
                const i = this.parseIssue(path.join(this.issuesDir(f), f));
                if (i)
                    out.push(i);
            }
            catch {
                // Un archivo mal formado no debe tumbar el tablero.
            }
        }
        return out.sort((a, b) => a.rank - b.rank);
    }
    issue(id) {
        return this.parseIssue(this.issueFile(id)) ?? fail(404, 'No existe la issue ' + id + '.');
    }
    nextId(skip = 0, key = this.config().key) {
        if (this.index)
            return key + '-' + (this.index.maxNum(key) + 1 + skip);
        let max = 0;
        const dir = this.issuesDir(key + '-');
        if (fs.existsSync(dir))
            for (const f of fs.readdirSync(dir)) {
                const m = /^([A-Z][A-Z0-9]*)-(\d+)(\.md)?$/.exec(f);
                if (m?.[1] === key)
                    max = Math.max(max, Number(m[2]));
            }
        return key + '-' + (max + 1 + skip);
    }
    validate(patch, current) {
        const c = this.config();
        if (patch.title !== undefined && !String(patch.title).trim())
            fail(400, 'El título no puede estar vacío.');
        if (patch.status !== undefined && !c.statuses.some((s) => s.id === patch.status))
            fail(400, 'Estado desconocido: ' + patch.status);
        if (patch.type !== undefined && !c.types.some((t) => t.id === patch.type))
            fail(400, 'Tipo desconocido: ' + patch.type);
        if (patch.priority !== undefined && !c.priorities.some((t) => t.id === patch.priority))
            fail(400, 'Prioridad desconocida: ' + patch.priority);
        for (const k of ['start', 'due'])
            if (patch[k] && !DATE.test(patch[k]))
                fail(400, 'Fecha inválida (AAAA-MM-DD).');
        if (patch.points !== undefined && patch.points !== null && !(typeof patch.points === 'number' && patch.points >= 0))
            fail(400, 'Los puntos deben ser un número positivo.');
        const workspace = current ? boardKey(c, current.id) : patch.board ?? c.key;
        if (patch.sprint && (this.sprint(patch.sprint).board ?? c.key) !== workspace)
            fail(400, 'El sprint pertenece a otro workspace.');
        if (patch.parent && boardKey(c, patch.parent) !== workspace)
            fail(400, 'La issue padre pertenece a otro workspace.');
        if (patch.repos) {
            if (!Array.isArray(patch.repos))
                fail(400, 'Los repositorios van en una lista.');
            const available = boardRepos(c, current ? boardKey(c, current.id) : patch.board);
            for (const r of patch.repos)
                if (!available.some((x) => x.id === r))
                    fail(400, 'Repositorio desconocido: ' + r + '. Añádelo en Ajustes → Repositorios.');
            patch.repos = [...new Set(patch.repos)];
        }
        if (patch.parent) {
            if (patch.parent === current?.id)
                fail(400, 'Una issue no puede ser su propio padre.');
            this.issue(patch.parent);
            // Evita ciclos
            let p = patch.parent;
            const seen = new Set();
            while (p) {
                if (p === current?.id)
                    fail(400, 'Esa relación padre/hijo crearía un ciclo.');
                if (seen.has(p))
                    break;
                seen.add(p);
                p = this.parseIssue(this.issueFile(p))?.parent;
            }
        }
        if (patch.refs) {
            if (!Array.isArray(patch.refs) || patch.refs.length > 200)
                fail(400, 'Los enlaces al proyecto van en una lista.');
            for (const r of patch.refs)
                if (typeof r !== 'string' || !REF.test(r))
                    fail(400, 'Enlace no válido: ' + String(r).slice(0, 80) + '. Se escriben «tipo:id», p. ej. doc:docs/guia.md.');
            patch.refs = [...new Set(patch.refs)];
        }
        if (patch.links)
            for (const l of patch.links) {
                if (!LINK_TYPES.some((t) => t.id === l.type))
                    fail(400, 'Tipo de vínculo inválido: ' + l.type);
                if (l.id === current?.id)
                    fail(400, 'Una issue no puede vincularse consigo misma.');
                this.issue(l.id);
            }
    }
    writeIssue(issue, extra = {}) {
        const c = this.config();
        const file = this.issueFile(issue.id);
        // Conserva claves desconocidas del frontmatter (otras herramientas).
        let keep = {};
        if (fs.existsSync(file))
            keep = readFrontmatter(fs.readFileSync(file, 'utf8')).meta;
        const known = new Set([
            'id',
            'title',
            'type',
            'status',
            'priority',
            'assignee',
            'reporter',
            'labels',
            'repos',
            'sprint',
            'parent',
            'points',
            'start',
            'due',
            'links',
            'refs',
            'rank',
            'created',
            'updated',
            'resolved',
            'fields',
            'tasks',
            'template',
            'question',
        ]);
        const meta = {
            id: issue.id,
            title: issue.title,
            question: issue.question,
            type: issue.type,
            status: issue.status,
            priority: issue.priority,
            assignee: issue.assignee,
            reporter: issue.reporter,
            labels: issue.labels,
            repos: issue.repos?.length ? issue.repos : undefined,
            sprint: issue.sprint,
            parent: issue.parent,
            points: issue.points,
            start: issue.start,
            due: issue.due,
            links: issue.links,
            refs: issue.refs?.length ? issue.refs : undefined,
            rank: issue.rank,
            created: issue.created,
            updated: issue.updated,
            resolved: issue.resolved,
            fields: issue.fields,
            tasks: writeTasks(issue.tasks ?? []),
            template: issue.template,
            ...Object.fromEntries(Object.entries(keep).filter(([k]) => !known.has(k))),
            ...extra,
        };
        void c;
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = file + '.' + process.pid + '.tmp';
        fs.writeFileSync(tmp, writeFrontmatter(meta, issue.body));
        fs.renameSync(tmp, file);
        this.mark(file);
        this.issueCache.delete(file);
        this.index?.refresh(issue.id);
        return this.issue(issue.id);
    }
    log(file, entries) {
        if (!entries.length)
            return;
        if (this.agent)
            entries = entries.map((e) => ({ ...e, agent: this.agent.name, for: this.human() }));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.appendFileSync(file, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
        this.mark(file);
    }
    history(id) {
        const file = path.join(this.issueDir(id), 'history.jsonl');
        if (!fs.existsSync(file))
            return [];
        return fs
            .readFileSync(file, 'utf8')
            .split('\n')
            .filter(Boolean)
            .flatMap((l) => {
            try {
                return [JSON.parse(l)];
            }
            catch {
                return [];
            }
        })
            .sort((a, b) => a.at.localeCompare(b.at));
    }
    /** Actividad reciente de todo el proyecto (issues y sprints). */
    activity(limit = 200, boards = []) {
        const config = this.config();
        const sprintIds = boards.length ? new Set(this.sprints().filter(s => boards.includes(s.board ?? config.key)).map(s => s.id)) : null;
        const history = this.sprintHistory().filter(e => !sprintIds || (e.sprint && sprintIds.has(e.sprint)));
        if (this.index) {
            const sprints = history.map((e, n) => ({ ...e, n }));
            return [...this.index.activity(limit, undefined, boards).map((e, n) => ({ ...e, n: -n })), ...sprints]
                .sort((a, b) => b.at.localeCompare(a.at) || b.n - a.n)
                .slice(0, limit)
                .map(({ n: _, ...e }) => e);
        }
        const out = [];
        for (const d of this.issueEntries())
            if (d.isDirectory() && /^[A-Z][A-Z0-9]*-\d+$/.test(d.name) && (!boards.length || boards.includes(boardKey(config, d.name))))
                this.history(d.name).forEach((e, n) => out.push({ ...e, issue: d.name, n }));
        history.forEach((e, n) => out.push({ ...e, n }));
        // Mismo segundo: lo escrito después va antes.
        return out
            .sort((a, b) => b.at.localeCompare(a.at) || b.n - a.n)
            .slice(0, limit)
            .map(({ n: _, ...e }) => e);
    }
    create(input) {
        return this.tx(() => this.createIssue(input), (i) => {
            const c = this.config();
            return {
                type: 'feat',
                scope: i.id,
                subject: `crear «${clip(i.title, 50)}»`,
                body: [`- Tipo: ${nameIn(c.types, i.type)}`, `- Estado: ${nameIn(c.statuses, i.status)}`, `- Prioridad: ${nameIn(c.priorities, i.priority)}`, i.assignee && `- Asignada a: ${nameIn(c.members, i.assignee)}`, i.sprint && `- Sprint: ${i.sprint}`, i.repos?.length && `- Repositorios: ${fieldValue(c, 'repos', i.repos)}`]
                    .filter(Boolean)
                    .join('\n'),
            };
        });
    }
    createIssue(input) {
        const c = this.config();
        // Lo que cuelga de algo privado también lo es.
        if (input.parent && isPrivateId(String(input.parent)))
            input = { ...input, private: true };
        if (input.private && this.agent)
            fail(400, 'Los tickets privados los escribe la persona, no un agente.');
        let tpl;
        if (input.template)
            tpl = this.templates().find((t) => t.slug === input.template) ?? fail(404, 'Plantilla desconocida.');
        const typeId = input.type ?? (tpl?.type && c.types.some((x) => x.id === tpl.type) ? tpl.type : undefined) ?? c.types.find((t) => !t.kind || t.kind === 'standard')?.id ?? c.types[0].id;
        const type = c.types.find((t) => t.id === typeId);
        const draft = {
            ...input,
            title: ((tpl?.title && !input.title?.startsWith(tpl.title) ? tpl.title : '') + (input.title ?? '')).trim(),
            type: typeId,
            priority: input.priority ?? (tpl?.priority && c.priorities.some((x) => x.id === tpl.priority) ? tpl.priority : undefined) ?? c.priorities[Math.floor(c.priorities.length / 2)].id,
            status: input.status ?? c.statuses[0].id,
            labels: input.labels ?? tpl?.labels ?? [],
            ...(tpl ? { template: tpl.slug } : {}),
            ...(input.points === undefined && tpl?.points !== undefined ? { points: tpl.points } : {}),
        };
        if (type?.kind === 'subtask' && !draft.parent)
            fail(400, 'Una subtarea necesita una issue padre.');
        draft.board ??= draft.parent ? boardKey(c, draft.parent) : c.key;
        if (draft.board !== c.key && !c.boards?.some(b => b.key === draft.board))
            fail(400, 'Workspace desconocido.');
        const question = typeId === 'question' ? questionSpec(input.question ?? { format: 'text' }) : undefined;
        this.validate(draft);
        const maxRank = this.index ? this.index.maxRank() : this.issues().reduce((m, i) => Math.max(m, i.rank), 0);
        for (let attempt = 0; attempt < 20; attempt++) {
            const id = this.nextId(attempt, input.private ? PRIVATE_KEY : draft.board);
            const file = this.issueFile(id);
            if (input.private)
                fs.mkdirSync(path.dirname(file), { recursive: true });
            try {
                fs.writeFileSync(file, '', { flag: 'wx' }); // reserva el id
            }
            catch {
                continue;
            }
            const at = now();
            const status = c.statuses.find((s) => s.id === draft.status);
            const issue = {
                id,
                title: draft.title,
                question,
                type: draft.type,
                status: draft.status,
                priority: draft.priority,
                assignee: draft.assignee || undefined,
                reporter: draft.reporter ?? this.me(),
                labels: draft.labels ?? [],
                repos: draft.repos ?? [],
                sprint: draft.sprint || undefined,
                parent: draft.parent || undefined,
                points: draft.points ?? undefined,
                start: draft.start,
                due: draft.due,
                links: draft.links ?? [],
                refs: draft.refs ?? [],
                rank: input.rank ?? maxRank + 1000,
                created: at,
                updated: at,
                resolved: status.category === 'done' ? at : undefined,
                fields: this.cleanFields({ ...(tpl?.fields ?? {}), ...(draft.fields ?? {}) }),
                ...(tpl ? { template: tpl.slug } : {}),
                body: input.body ?? tpl?.body ?? '',
                checklist: { done: 0, total: 0 },
                tasks: input.tasks?.length ? cleanTasks(input.tasks) : tpl?.tasks?.length ? readTasks(tpl.tasks) : [],
                comments: 0,
                attachments: 0,
                file: '',
            };
            this.log(path.join(this.issueDir(id), 'history.jsonl'), [{ at, by: this.me(), field: 'created', to: issue.title }]);
            return this.writeIssue(issue);
        }
        return fail(409, 'No se pudo reservar un identificador nuevo.');
    }
    /** Valores de campos personalizados ya validados y normalizados (los vacíos se quitan). */
    cleanFields(values) {
        const c = this.config();
        const out = {};
        for (const [k, raw] of Object.entries(values ?? {})) {
            const f = c.fields.find((x) => x.id === k);
            let v = raw;
            if (f)
                try {
                    v = normalizeFieldValue(f, raw, c, this.agent ? this.human() : this.me());
                }
                catch (e) {
                    fail(400, e.message);
                }
            if (!emptyValue(v))
                out[k] = v;
        }
        return out;
    }
    update(id, patch) {
        return this.tx(() => this.applyUpdate(id, patch), (u) => describeUpdate(this.config(), u)).issue;
    }
    applyUpdate(id, patch) {
        const current = this.issue(id);
        if (patch.board !== undefined && patch.board !== boardKey(this.config(), id))
            fail(400, 'La clave del ticket identifica su workspace.');
        if (patch.type && patch.type !== 'question' && current.type === 'question' && this.answers(id).length)
            fail(409, 'La pregunta ya tiene respuestas.');
        if (patch.fields)
            patch = { ...patch, fields: this.cleanFields(patch.fields) };
        if (patch.expected && patch.expected !== current.updated)
            fail(409, `La issue ${id} cambió mientras la editabas (quizá en otro editor o tras un git pull). Recarga para ver la última versión.`);
        const allowed = [
            'title',
            'type',
            'status',
            'priority',
            'assignee',
            'reporter',
            'labels',
            'repos',
            'sprint',
            'parent',
            'points',
            'start',
            'due',
            'links',
            'refs',
            'rank',
            'fields',
            'body',
            'tasks',
        ];
        const clean = {};
        for (const k of allowed)
            if (k in patch)
                clean[k] = patch[k] ?? undefined;
        for (const k of ['assignee', 'sprint', 'parent', 'start', 'due'])
            if (k in clean && !clean[k])
                clean[k] = undefined;
        if ('points' in clean && clean.points === '')
            clean.points = undefined;
        if (clean.title !== undefined)
            clean.title = String(clean.title).trim();
        if ('tasks' in clean)
            clean.tasks = cleanTasks(clean.tasks);
        this.validate(clean, current);
        const next = { ...current, ...clean };
        const c = this.config();
        const cat = (s) => c.statuses.find((x) => x.id === s)?.category;
        if (clean.status && clean.status !== current.status) {
            if (cat(clean.status) === 'done' && cat(current.status) !== 'done')
                next.resolved = now();
            if (cat(clean.status) !== 'done')
                next.resolved = undefined;
        }
        const at = now();
        const entries = [];
        for (const k of Object.keys(clean)) {
            if (k === 'rank')
                continue;
            const a = current[k], b = next[k];
            if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null))
                continue;
            entries.push(k === 'body' ? { at, by: this.me(), field: 'body' } : { at, by: this.me(), field: k, from: a, to: b });
        }
        if (!entries.length && clean.rank === undefined)
            return { issue: current, before: current, entries, rank: false };
        if (entries.length)
            next.updated = at;
        this.log(path.join(this.issueDir(id), 'history.jsonl'), entries);
        return { issue: this.writeIssue(next), before: current, entries, rank: clean.rank !== undefined };
    }
    remove(id) {
        const title = this.issue(id).title;
        return this.tx(() => this.removeIssue(id), 
        // El título de un ticket privado no puede acabar en el historial del equipo.
        () => (isPrivateId(id) ? { type: 'chore', subject: 'quitar los vínculos con un ticket que ya no existe' } : { type: 'chore', scope: id, subject: `eliminar «${clip(title, 50)}»` }));
    }
    /** Comparte un ticket privado: pasa a ser uno normal, con el siguiente número, sus comentarios, adjuntos e historial. */
    publish(id) {
        if (!isPrivateId(id))
            fail(400, 'Ese ticket ya lo ve todo el equipo.');
        return this.tx(() => {
            const from = this.issue(id);
            const next = this.nextId(0, from.board);
            const dir = this.issueDir(id);
            if (fs.existsSync(dir)) {
                fs.cpSync(dir, this.issueDir(next), { recursive: true });
                this.mark(this.issueDir(next));
            }
            const issue = this.writeIssue({ ...from, id: next, private: undefined, file: '', updated: now() });
            for (const i of this.issues())
                if (i.parent === id || i.links.some((l) => l.id === id))
                    this.update(i.id, { ...(i.parent === id ? { parent: next } : {}), links: i.links.map((l) => (l.id === id ? { ...l, id: next } : l)) });
            this.removeIssue(id);
            return issue;
        }, (i) => ({ type: 'feat', scope: i.id, subject: `crear «${clip(i.title, 50)}»` }));
    }
    removeIssue(id) {
        this.issue(id);
        // Las hijas y vínculos que apuntan a esta issue se limpian.
        const related = this.index
            ? [...this.index.children(id), ...this.index.linkingTo(id).map((l) => l.issue)]
            : this.issues().filter((i) => i.parent === id || i.links.some((l) => l.id === id));
        for (const r of new Map(related.map((i) => [i.id, i])).values()) {
            const i = this.issue(r.id);
            if (i.parent === id)
                this.update(i.id, { parent: undefined });
            if (i.links.some((l) => l.id === id))
                this.update(i.id, { links: this.issue(i.id).links.filter((l) => l.id !== id) });
        }
        this.mark(this.issueFile(id), this.issueDir(id));
        fs.rmSync(this.issueFile(id), { force: true });
        fs.rmSync(this.issueDir(id), { recursive: true, force: true });
        this.issueCache.delete(this.issueFile(id));
        this.index?.remove(id);
        return { id };
    }
    answers(id) {
        const dir = path.join(this.issueDir(id), 'answers');
        if (!fs.existsSync(dir))
            return [];
        return fs.readdirSync(dir).filter(file => file.endsWith('.json')).map(file => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
    }
    answer(id, value) {
        return this.tx(() => {
            const issue = this.issue(id);
            if (issue.type !== 'question')
                return fail(400, 'Este ticket no es una pregunta.');
            const member = this.me();
            const answer = { member, value: answerValue(issue.question ?? { format: 'text' }, value) };
            const dir = path.join(this.issueDir(id), 'answers');
            fs.mkdirSync(dir, { recursive: true });
            const file = path.join(dir, Buffer.from(member).toString('hex') + '.json');
            const tmp = file + '.' + process.pid + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(answer, null, 2) + '\n');
            fs.renameSync(tmp, file);
            this.mark(file);
            return answer;
        }, () => ({ type: 'feat', scope: id, subject: 'responder a la pregunta' }));
    }
    detail(id) {
        const issue = this.issue(id);
        const inverse = inverseLink;
        const linked = [];
        let children;
        if (this.index) {
            const targets = new Map(this.index.lookup(issue.links.map((l) => l.id)).map((i) => [i.id, i]));
            for (const l of issue.links)
                if (targets.has(l.id))
                    linked.push({ type: l.type, issue: targets.get(l.id) });
            for (const r of this.index.linkingTo(id))
                linked.push({ type: inverse(r.type), issue: r.issue });
            children = this.index.children(id);
        }
        else {
            const all = this.issues();
            const byId = new Map(all.map((i) => [i.id, i]));
            for (const l of issue.links) {
                const t = byId.get(l.id);
                if (t)
                    linked.push({ type: l.type, issue: t });
            }
            // Vínculos inversos: «bloqueada por», «relacionada», «duplicada por».
            for (const o of all)
                for (const l of o.links)
                    if (l.id === id)
                        linked.push({ type: inverse(l.type), issue: o });
            children = all.filter((i) => i.parent === id);
        }
        return {
            issue,
            answers: issue.type === 'question' ? this.answers(id) : undefined,
            comments: this.comments(id),
            attachments: this.attachments(id),
            history: this.history(id),
            children,
            linked,
        };
    }
    // ───────────── Comentarios ─────────────
    comments(id) {
        const dir = path.join(this.issueDir(id), 'comments');
        if (!fs.existsSync(dir))
            return [];
        return fs
            .readdirSync(dir)
            .filter((f) => f.endsWith('.md'))
            .map((f) => {
            const { meta, body } = readFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8'));
            return {
                id: f.slice(0, -3),
                ...(meta.kind === 'work' ? { kind: 'work', minutes: typeof meta.minutes === 'number' ? meta.minutes : undefined } : {}),
                author: str(meta.author) ?? '?',
                created: iso(meta.created) ?? '',
                ...(meta.edited ? { edited: iso(meta.edited) } : {}),
                ...(meta.agent ? { agent: str(meta.agent), for: str(meta.for) } : {}),
                body: body.trim(),
            };
        })
            .sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id));
    }
    addComment(id, body, kind = 'comment', minutes) {
        if (minutes !== undefined && (kind !== 'work' || !Number.isSafeInteger(minutes) || minutes < 0))
            fail(400, 'Duración no válida.');
        if (kind !== 'comment' && kind !== 'work')
            fail(400, 'Tipo de entrada desconocido.');
        return this.tx(() => this.commentOn(id, body, kind, minutes), (c) => ({ type: 'docs', scope: id, subject: kind === 'work' ? 'registrar trabajo' : 'comentar', body: '> ' + clip(c.body, 200) }));
    }
    commentOn(id, body, kind, minutes) {
        this.issue(id);
        if (!body?.trim())
            fail(400, 'El comentario está vacío.');
        const ms = stamp();
        const at = ms.replace(/\.\d{3}Z$/, 'Z');
        const dir = path.join(this.issueDir(id), 'comments');
        fs.mkdirSync(dir, { recursive: true });
        const cid = ms.replace(/[-:.Z]/g, '') + '-' + slug(this.me()).slice(0, 20) + '-' + Math.random().toString(36).slice(2, 6);
        this.mark(path.join(dir, cid + '.md'));
        fs.writeFileSync(path.join(dir, cid + '.md'), writeFrontmatter({ ...(kind === 'work' ? { kind, minutes } : {}), author: this.me(), created: at, ...(this.agent ? { agent: this.agent.name, for: this.human() } : {}) }, body));
        this.log(path.join(this.issueDir(id), 'history.jsonl'), [{ at, by: this.me(), field: 'comment', to: cid }]);
        this.touch(id);
        return this.comments(id).find((c) => c.id === cid);
    }
    editComment(id, cid, body) {
        return this.tx(() => this.rewriteComment(id, cid, body), () => ({ type: 'docs', scope: id, subject: 'editar un comentario' }));
    }
    rewriteComment(id, cid, body) {
        const file = this.commentFile(id, cid);
        this.mark(file);
        const { meta } = readFrontmatter(fs.readFileSync(file, 'utf8'));
        if (String(meta.author) !== this.me())
            fail(403, 'Solo puedes editar tus comentarios.');
        if (!body?.trim())
            fail(400, 'El comentario está vacío.');
        fs.writeFileSync(file, writeFrontmatter({ ...meta, edited: now() }, body));
        return this.comments(id).find((c) => c.id === cid);
    }
    deleteComment(id, cid) {
        return this.tx(() => this.dropComment(id, cid), () => ({ type: 'docs', scope: id, subject: 'borrar un comentario' }));
    }
    dropComment(id, cid) {
        const file = this.commentFile(id, cid);
        this.mark(file);
        const { meta } = readFrontmatter(fs.readFileSync(file, 'utf8'));
        if (String(meta.author) !== this.me())
            fail(403, 'Solo puedes borrar tus comentarios.');
        fs.rmSync(file);
        return { id: cid };
    }
    commentFile(id, cid) {
        if (!/^[\w.-]+$/.test(cid))
            fail(400, 'Comentario inválido.');
        const f = path.join(this.issueDir(id), 'comments', cid + '.md');
        if (!fs.existsSync(f))
            fail(404, 'Comentario no encontrado.');
        return f;
    }
    /** Marca la issue como actualizada sin cambiar sus campos. */
    touch(id) {
        const i = this.issue(id);
        this.writeIssue({ ...i, updated: now() });
    }
    // ───────────── Adjuntos ─────────────
    attachments(id) {
        const dir = path.join(this.issueDir(id), 'attachments');
        if (!fs.existsSync(dir))
            return [];
        return fs
            .readdirSync(dir)
            .filter((f) => !f.startsWith('.'))
            .map((name) => {
            const s = fs.statSync(path.join(dir, name));
            const type = mimeOf(name);
            return { name, size: s.size, type, kind: kindOf(type), modified: s.mtime.toISOString() };
        })
            .sort((a, b) => a.modified.localeCompare(b.modified));
    }
    attachmentPath(id, name) {
        const f = path.join(this.issueDir(id), 'attachments', safeName(name));
        if (!fs.existsSync(f))
            fail(404, 'Adjunto no encontrado.');
        return f;
    }
    /** Reserva un nombre libre para un adjunto nuevo y devuelve su ruta. */
    attachmentTarget(id, name) {
        this.issue(id);
        const dir = path.join(this.issueDir(id), 'attachments');
        fs.mkdirSync(dir, { recursive: true });
        const clean = safeName(name);
        const ext = path.extname(clean);
        const base = clean.slice(0, clean.length - ext.length);
        let n = clean;
        for (let i = 2; fs.existsSync(path.join(dir, n)); i++)
            n = base + ' (' + i + ')' + ext;
        return { file: path.join(dir, n), name: n };
    }
    attached(id, name) {
        return this.tx(() => this.registerAttachment(id, name), () => ({ type: 'feat', scope: id, subject: `adjuntar «${clip(name, 50)}»` }));
    }
    registerAttachment(id, name) {
        this.mark(path.join(this.issueDir(id), 'attachments', name));
        this.log(path.join(this.issueDir(id), 'history.jsonl'), [{ at: now(), by: this.me(), field: 'attachment', to: name }]);
        this.touch(id);
        return this.attachments(id).find((a) => a.name === name);
    }
    /** Todos los adjuntos del proyecto (biblioteca de archivos), los más recientes primero. */
    library(o = {}) {
        const out = [];
        const dirs = this.issueEntries();
        const config = this.config();
        const q = o.q?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        for (const d of dirs) {
            if (!d.isDirectory() || !/^[A-Z][A-Z0-9]*-\d+$/.test(d.name))
                continue;
            if (o.boards?.length && !o.boards.includes(boardKey(config, d.name)))
                continue;
            const dir = path.join(this.issuesDir(d.name), d.name, 'attachments');
            let files = [];
            try {
                files = fs.readdirSync(dir);
            }
            catch {
                continue;
            }
            for (const name of files) {
                if (name.startsWith('.'))
                    continue;
                const type = mimeOf(name);
                const kind = kindOf(type);
                if (o.kind && o.kind !== 'all' && (o.kind === 'doc' ? kind !== 'pdf' && kind !== 'file' : kind !== o.kind))
                    continue;
                if (q && !(d.name + ' ' + name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q))
                    continue;
                const st = fs.statSync(path.join(dir, name), { throwIfNoEntry: false });
                if (st)
                    out.push({ issue: d.name, name, size: st.size, type, kind, modified: st.mtime.toISOString() });
            }
        }
        out.sort((a, b) => b.modified.localeCompare(a.modified));
        const offset = Math.max(0, o.offset ?? 0);
        const limit = Math.min(Math.max(o.limit ?? 200, 1), 1000);
        return { total: out.length, size: out.reduce((n, f) => n + f.size, 0), files: out.slice(offset, offset + limit) };
    }
    deleteAttachment(id, name) {
        return this.tx(() => this.dropAttachment(id, name), () => ({ type: 'chore', scope: id, subject: `quitar el adjunto «${clip(name, 50)}»` }));
    }
    dropAttachment(id, name) {
        const f = this.attachmentPath(id, name);
        this.mark(f);
        fs.rmSync(f);
        this.log(path.join(this.issueDir(id), 'history.jsonl'), [{ at: now(), by: this.me(), field: 'attachment', from: name }]);
        this.touch(id);
        return { name };
    }
    briefDir(scope) {
        if (scope === 'project')
            return this.p('project');
        this.sprint(scope);
        return this.p('sprints', scope);
    }
    brief(scope) {
        const dir = this.briefDir(scope);
        const file = path.join(dir, 'README.md');
        const body = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
        const notesDir = path.join(dir, 'notes');
        const notes = fs.existsSync(notesDir) ? fs.readdirSync(notesDir).filter(n => n.endsWith('.md')).sort().map(n => {
            const { meta, body } = readFrontmatter(fs.readFileSync(path.join(notesDir, n), 'utf8'));
            return { id: n, author: meta.author, created: meta.created, body };
        }) : [];
        const attachments = path.join(dir, 'attachments');
        return { body, notes, files: fs.existsSync(attachments) ? fs.readdirSync(attachments).sort() : [] };
    }
    saveBrief(scope, value, previous, note) {
        const dir = this.briefDir(scope);
        if (typeof value !== 'string' || (note && !value.trim()))
            fail(400, 'Escribe contenido.');
        const created = now();
        return this.tx(() => {
            const file = note ? path.join(dir, 'notes', created.replace(/:/g, '-') + '-' + Math.random().toString(36).slice(2) + '.md') : path.join(dir, 'README.md');
            if (!note && this.brief(scope).body !== previous)
                fail(409, 'La descripción ha cambiado. Recarga antes de guardar.');
            fs.mkdirSync(path.dirname(file), { recursive: true });
            this.mark(file);
            fs.writeFileSync(file, note ? writeFrontmatter({ author: this.me(), created }, value) : value);
            return this.brief(scope);
        }, () => ({ type: 'docs', scope, subject: note ? 'añadir nota' : 'actualizar ficha' }));
    }
    briefAttachment(scope, name, uploadedFile) {
        const dir = path.join(this.briefDir(scope), 'attachments');
        const file = path.join(dir, safeName(name));
        if (uploadedFile)
            this.tx(() => {
                fs.mkdirSync(dir, { recursive: true });
                if (fs.existsSync(file))
                    fail(409, 'Ya existe un adjunto con ese nombre.');
                this.mark(file);
                fs.renameSync(uploadedFile, file);
            }, () => ({ type: 'docs', scope, subject: 'añadir adjunto' }));
        if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile())
            fail(404, 'Adjunto desconocido.');
        return file;
    }
    // ───────────── Sprints ─────────────
    sprints() {
        const dir = this.p('sprints');
        if (!fs.existsSync(dir))
            return [];
        const order = { active: 0, planned: 1, closed: 2 };
        return fs
            .readdirSync(dir)
            .filter((f) => f.endsWith('.md'))
            .map((f) => {
            const { meta, body } = readFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8'));
            const state = (['planned', 'active', 'closed'].includes(String(meta.state)) ? meta.state : 'planned');
            return {
                id: f.slice(0, -3),
                board: str(meta.board) || undefined,
                name: str(meta.name) ?? f.slice(0, -3),
                goal: str(meta.goal),
                estimation: str(meta.estimation) || undefined,
                ranking: Array.isArray(meta.ranking) ? meta.ranking : undefined,
                state,
                start: day(meta.start),
                end: day(meta.end),
                closed: iso(meta.closed),
                body: body.trim(),
            };
        })
            .sort((a, b) => order[a.state] - order[b.state] ||
            (a.state === 'closed' ? (b.closed ?? '').localeCompare(a.closed ?? '') : Number(a.id.split('-')[1]) - Number(b.id.split('-')[1])));
    }
    sprint(id) {
        return this.sprints().find((s) => s.id === id) ?? fail(404, 'Sprint desconocido.');
    }
    sprintHistory() {
        const f = this.p('sprints', 'history.jsonl');
        if (!fs.existsSync(f))
            return [];
        return fs
            .readFileSync(f, 'utf8')
            .split('\n')
            .filter(Boolean)
            .flatMap((l) => {
            try {
                return [JSON.parse(l)];
            }
            catch {
                return [];
            }
        });
    }
    sprintLog(id) {
        return this.sprintHistory()
            .filter((e) => e.sprint === id)
            .sort((a, b) => a.at.localeCompare(b.at));
    }
    writeSprint(s) {
        fs.mkdirSync(this.p('sprints'), { recursive: true });
        this.mark(this.p('sprints', s.id + '.md'));
        fs.writeFileSync(this.p('sprints', s.id + '.md'), writeFrontmatter({ board: s.board, name: s.name, goal: s.goal, ranking: s.ranking, estimation: s.estimation, state: s.state, start: s.start, end: s.end, closed: s.closed }, s.body));
        return this.sprint(s.id);
    }
    createSprint(input = {}) {
        return this.tx(() => this.newSprint(input), (s) => ({ type: 'feat', scope: s.id, subject: `crear el sprint «${clip(s.name, 50)}»` }));
    }
    newSprint(input = {}) {
        validateEstimation(input.estimation);
        let max = 0;
        for (const s of this.sprints())
            max = Math.max(max, Number(s.id.split('-')[1]) || 0);
        const c = this.config();
        if (input.board && input.board !== c.key && !c.boards?.some(b => b.key === input.board))
            fail(400, 'Workspace desconocido.');
        const id = 'S-' + (max + 1);
        const s = {
            id,
            board: input.board === c.key ? undefined : input.board,
            name: input.name?.trim() || sprintName(this.config(), max + 1),
            goal: input.goal,
            estimation: input.estimation || undefined,
            state: 'planned',
            start: input.start,
            end: input.end,
            body: input.body ?? '',
        };
        for (const d of [s.start, s.end])
            if (d && !DATE.test(d))
                fail(400, 'Fecha inválida (AAAA-MM-DD).');
        this.log(this.p('sprints', 'history.jsonl'), [{ at: now(), by: this.me(), sprint: id, field: 'created', to: s.name }]);
        return this.writeSprint(s);
    }
    updateSprint(id, patch) {
        const before = this.sprint(id);
        return this.tx(() => this.editSprint(id, patch), (s) => {
            const ph = [];
            if (s.name !== before.name)
                ph.push(`renombrar a «${clip(s.name, 40)}»`);
            if ((s.goal ?? '') !== (before.goal ?? ''))
                ph.push('cambiar el objetivo');
            if (s.start !== before.start || s.end !== before.end)
                ph.push('cambiar las fechas');
            if (s.body !== before.body)
                ph.push('editar las notas');
            return { type: ph.length && ph.every((x) => x === 'editar las notas') ? 'docs' : 'chore', scope: id, subject: ph.length ? joinEs(ph) + ' del sprint' : 'actualizar el sprint' };
        });
    }
    editSprint(id, patch) {
        validateEstimation(patch.estimation);
        const cur = this.sprint(id);
        const next = { ...cur };
        for (const k of ['name', 'goal', 'start', 'end', 'body', 'estimation'])
            if (k in patch)
                next[k] = (patch[k] || undefined);
        if (!next.name?.trim())
            fail(400, 'El sprint necesita un nombre.');
        for (const d of [next.start, next.end])
            if (d && !DATE.test(d))
                fail(400, 'Fecha inválida (AAAA-MM-DD).');
        if (next.start && next.end && next.end < next.start)
            fail(400, 'La fecha de fin es anterior a la de inicio.');
        const at = now();
        this.log(this.p('sprints', 'history.jsonl'), ['name', 'goal', 'start', 'end']
            .filter((k) => (cur[k] ?? null) !== (next[k] ?? null))
            .map((k) => ({ at, by: this.me(), sprint: id, field: k, from: cur[k], to: next[k] })));
        return this.writeSprint(next);
    }
    startSprint(id, o = {}) {
        return this.tx(() => this.beginSprint(id, o), (s) => ({ type: 'chore', scope: id, subject: `iniciar el sprint «${clip(s.name, 50)}»`, body: s.start && s.end ? `- Del ${s.start} al ${s.end}` : undefined }));
    }
    beginSprint(id, o = {}) {
        const s = this.sprint(id);
        if (s.state !== 'planned')
            fail(409, 'Solo se puede iniciar un sprint planificado.');
        const active = this.sprints().find((x) => x.state === 'active' && x.board === s.board);
        if (active)
            fail(409, `Ya hay un sprint activo (${active.name}). Complétalo antes de iniciar otro.`);
        const today = new Date().toISOString().slice(0, 10);
        const start = o.start || s.start || today;
        const end = o.end || s.end || new Date(Date.parse(start) + 13 * 86400e3).toISOString().slice(0, 10);
        if (end < start)
            fail(400, 'La fecha de fin es anterior a la de inicio.');
        const scope = this.where('sprint', id);
        this.log(this.p('sprints', 'history.jsonl'), [
            {
                at: now(),
                by: this.me(),
                sprint: id,
                field: 'started',
                to: { issues: scope.length, points: scope.reduce((n, i) => n + (i.points ?? 0), 0) },
            },
        ]);
        return this.writeSprint({ ...s, state: 'active', start, end, goal: o.goal ?? s.goal });
    }
    /** Completa el sprint; lo no terminado pasa a otro sprint o al backlog. */
    sprintRanking(issues) {
        const totals = new Map();
        for (const issue of issues) {
            if (issue.assignee && issue.points)
                totals.set(issue.assignee, (totals.get(issue.assignee) ?? 0) + issue.points);
        }
        return [...totals].map(([member, points]) => ({ member, points })).sort((a, b) => b.points - a.points || a.member.localeCompare(b.member));
    }
    closedRankings() {
        const closed = this.sprints().filter(s => s.state === 'closed');
        const done = new Set(this.config().statuses.filter(s => s.category === 'done').map(s => s.id));
        const legacy = closed.some(s => !s.ranking) ? this.issues().filter(i => done.has(i.status)) : [];
        return closed.map(s => ({ id: s.id, reconstructed: !s.ranking, ranking: s.ranking ?? this.sprintRanking(legacy.filter(i => i.sprint === s.id)) }));
    }
    completeSprint(id, moveTo) {
        const c = this.config();
        const before = this.where('sprint', id);
        const done = before.filter((i) => c.statuses.find((x) => x.id === i.status)?.category === 'done').length;
        return this.tx(() => this.finishSprint(id, moveTo), (s) => ({
            type: 'chore',
            scope: id,
            subject: `completar el sprint «${clip(s.name, 50)}»`,
            body: [`- Terminadas: ${done}`, `- Pendientes: ${before.length - done} → ${moveTo ?? 'backlog'}`].join('\n'),
        }));
    }
    finishSprint(id, moveTo) {
        const s = this.sprint(id);
        if (s.state !== 'active')
            fail(409, 'Solo se puede completar el sprint activo.');
        if (moveTo) {
            const t = this.sprint(moveTo);
            if (t.board !== s.board || t.state === 'closed' || t.id === id)
                fail(400, 'Destino inválido para las issues pendientes.');
        }
        const c = this.config();
        const done = (i) => c.statuses.find((x) => x.id === i.status)?.category === 'done';
        const scope = this.where('sprint', id);
        const pending = scope.filter((i) => !done(i));
        for (const i of pending)
            this.update(i.id, { sprint: moveTo });
        this.log(this.p('sprints', 'history.jsonl'), [
            {
                at: now(),
                by: this.me(),
                sprint: id,
                field: 'closed',
                to: {
                    done: scope.length - pending.length,
                    pending: pending.length,
                    points: scope.filter(done).reduce((n, i) => n + (i.points ?? 0), 0),
                    moveTo: moveTo ?? 'backlog',
                },
            },
        ]);
        return this.writeSprint({ ...s, state: 'closed', closed: now(), ranking: this.sprintRanking(scope.filter(done)) });
    }
    deleteSprint(id) {
        const name = this.sprint(id).name;
        return this.tx(() => this.removeSprint(id), () => ({ type: 'chore', scope: id, subject: `eliminar el sprint «${clip(name, 50)}»` }));
    }
    removeSprint(id) {
        const s = this.sprint(id);
        if (s.state === 'active')
            fail(409, 'Completa el sprint activo antes de borrarlo.');
        for (const i of this.where('sprint', id))
            this.update(i.id, { sprint: undefined });
        this.mark(this.p('sprints', id + '.md'));
        this.mark(this.p('sprints', id));
        fs.rmSync(this.p('sprints', id), { recursive: true, force: true });
        fs.rmSync(this.p('sprints', id + '.md'));
        this.log(this.p('sprints', 'history.jsonl'), [{ at: now(), by: this.me(), sprint: id, field: 'deleted', from: s.name }]);
        return { id };
    }
    // ───────────── Plantillas ─────────────
    templates() {
        const dir = this.p('templates');
        if (!fs.existsSync(dir))
            return [];
        return fs
            .readdirSync(dir)
            .filter((f) => f.endsWith('.md'))
            .map((f) => {
            const { meta, body } = readFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8'));
            return {
                slug: f.slice(0, -3),
                name: str(meta.name) ?? f.slice(0, -3),
                type: str(meta.type),
                priority: str(meta.priority),
                labels: Array.isArray(meta.labels) ? meta.labels.map(String) : [],
                title: str(meta.title),
                ...(str(meta.description) ? { description: str(meta.description) } : {}),
                ...(typeof meta.points === 'number' ? { points: meta.points } : {}),
                ...(Array.isArray(meta.tasks) && meta.tasks.length ? { tasks: writeTasks(readTasks(meta.tasks)) } : {}),
                ...(meta.fields && typeof meta.fields === 'object' && !Array.isArray(meta.fields) ? { fields: meta.fields } : {}),
                ...(Array.isArray(meta.propOrder) && meta.propOrder.length ? { propOrder: meta.propOrder.map(String) } : {}),
                body: body.replace(/^\s*\n/, ''),
            };
        })
            .sort((a, b) => a.name.localeCompare(b.name));
    }
    saveTemplate(t, previous) {
        return this.tx(() => this.writeTemplate(t, previous), (r) => ({ type: previous ? 'chore' : 'feat', scope: 'templates', subject: `${previous ? 'actualizar' : 'crear'} la plantilla «${clip(r.name, 50)}»` }));
    }
    writeTemplate(t, previous) {
        if (!t.name?.trim())
            fail(400, 'La plantilla necesita un nombre.');
        const s = previous ?? (t.slug || slug(t.name));
        if (!/^[a-z0-9][a-z0-9-]*$/.test(s))
            fail(400, 'Identificador de plantilla inválido.');
        if (!previous && fs.existsSync(this.p('templates', s + '.md')))
            fail(409, 'Ya existe una plantilla con ese nombre.');
        fs.mkdirSync(this.p('templates'), { recursive: true });
        this.mark(this.p('templates', s + '.md'));
        fs.writeFileSync(this.p('templates', s + '.md'), templateText(t));
        return this.templates().find((x) => x.slug === s);
    }
    /** Plantillas de la galería de Necodemicon y si este proyecto ya las tiene. */
    templateGallery() {
        const have = new Set(this.templates().map((t) => t.slug));
        return TEMPLATE_GALLERY.map((t) => ({ slug: t.slug, name: t.name, description: t.description, type: t.type, installed: have.has(t.slug) }));
    }
    /** Añade plantillas de la galería que falten (todas, o las indicadas), en un solo commit. */
    addGalleryTemplates(slugs) {
        return this.tx(() => {
            const c = this.config();
            const have = new Set(this.templates().map((t) => t.slug));
            const added = [];
            for (const t of TEMPLATE_GALLERY) {
                if (have.has(t.slug) || (slugs && !slugs.includes(t.slug)))
                    continue;
                // Tipos y prioridades que este proyecto no tenga se quitan (se usará el de por defecto).
                const fit = {
                    ...t,
                    type: t.type && c.types.some((x) => x.id === t.type) ? t.type : undefined,
                    priority: t.priority && c.priorities.some((x) => x.id === t.priority) ? t.priority : undefined,
                };
                fs.mkdirSync(this.p('templates'), { recursive: true });
                fs.writeFileSync(this.p('templates', t.slug + '.md'), templateText(fit));
                this.mark(this.p('templates', t.slug + '.md'));
                added.push(t.name);
            }
            return added;
        }, (added) => (added.length ? { type: 'feat', scope: 'templates', subject: added.length === 1 ? `añadir la plantilla «${added[0]}»` : `añadir ${added.length} plantillas de la galería` } : undefined));
    }
    deleteTemplate(s) {
        return this.tx(() => this.dropTemplate(s), () => ({ type: 'chore', scope: 'templates', subject: `eliminar la plantilla «${s}»` }));
    }
    dropTemplate(s) {
        if (!/^[a-z0-9][a-z0-9-]*$/.test(s))
            fail(400, 'Identificador de plantilla inválido.');
        this.mark(this.p('templates', s + '.md'));
        fs.rmSync(this.p('templates', s + '.md'), { force: true });
        return { slug: s };
    }
}
