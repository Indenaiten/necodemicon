export class Problem extends Error {
    status;
    extra;
    constructor(status, message, 
    /** Datos extra que acompañan al error en la respuesta de la API. */
    extra) {
        super(message);
        this.status = status;
        this.extra = extra;
    }
}
export const fail = (status, message, extra) => {
    throw new Problem(status, message, extra);
};
export const defaultStatuses = [
    { id: 'backlog', name: 'Backlog', category: 'todo', color: '#8590a2' },
    { id: 'todo', name: 'Por hacer', category: 'todo', color: '#6b7a99' },
    { id: 'progress', name: 'En curso', category: 'doing', color: '#2f6fed' },
    { id: 'review', name: 'En revisión', category: 'doing', color: '#8b5cf6' },
    { id: 'done', name: 'Hecho', category: 'done', color: '#1f9d6b' },
];
export function defaultConfig(name, key) {
    return {
        name,
        key,
        description: '',
        statuses: defaultStatuses,
        types: [
            { id: 'epic', name: 'Épica', icon: 'epic', color: '#8b5cf6', kind: 'epic' },
            { id: 'story', name: 'Historia', icon: 'story', color: '#22a06b' },
            { id: 'task', name: 'Tarea', icon: 'task', color: '#2f6fed' },
            { id: 'bug', name: 'Bug', icon: 'bug', color: '#e2483d' },
            { id: 'subtask', name: 'Subtarea', icon: 'subtask', color: '#5e7ba8', kind: 'subtask' },
        ],
        priorities: [
            { id: 'highest', name: 'Crítica', color: '#d63b2f', icon: 'highest' },
            { id: 'high', name: 'Alta', color: '#e8692c', icon: 'high' },
            { id: 'medium', name: 'Media', color: '#d99a0b', icon: 'medium' },
            { id: 'low', name: 'Baja', color: '#2f6fed', icon: 'low' },
            { id: 'lowest', name: 'Mínima', color: '#6b7a99', icon: 'lowest' },
        ],
        labels: [],
        repos: [],
        members: [],
        fields: [],
        views: [
            { id: 'mias', name: 'Mis issues abiertas', query: 'assignee:me is:open' },
            { id: 'bugs', name: 'Bugs abiertos', query: 'type:bug is:open' },
            { id: 'recientes', name: 'Actualizadas esta semana', query: 'updated:>-7d' },
        ],
        points: [0, 1, 2, 3, 5, 8, 13, 21],
        appearance: {},
    };
}
const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const KEY = /^[A-Z][A-Z0-9]{0,9}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const str = (v, d = '') => (typeof v === 'string' ? v : d);
/** Deriva una clave de proyecto (p. ej. LUDO) a partir de un nombre. */
export function keyFrom(name) {
    const clean = name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, ' ')
        .trim();
    const words = clean.split(' ').filter(Boolean);
    const k = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? 'PRJ').slice(0, 4);
    return /^[A-Z]/.test(k) ? k.slice(0, 10) : ('P' + k).slice(0, 10);
}
/** Completa y valida la configuración leída de necodemicon.yaml. */
export function normalizeConfig(raw, fallbackName) {
    const r = (raw ?? {});
    const name = str(r.name, fallbackName) || fallbackName;
    const key = str(r.key, keyFrom(name)).toUpperCase();
    const base = defaultConfig(name, key);
    const list = (v, d) => (Array.isArray(v) && v.length ? v : d);
    const c = {
        name,
        key,
        description: str(r.description),
        statuses: list(r.statuses, base.statuses),
        types: list(r.types, base.types),
        priorities: list(r.priorities, base.priorities),
        labels: Array.isArray(r.labels) ? r.labels : [],
        repos: Array.isArray(r.repos) ? r.repos.filter((x) => x && typeof x.id === 'string').map((x) => ({ ...x, name: x.name || x.id, color: x.color || '#5e7ba8' })) : [],
        members: Array.isArray(r.members) ? r.members : [],
        fields: Array.isArray(r.fields) ? r.fields : [],
        views: Array.isArray(r.views) ? r.views : base.views,
        points: Array.isArray(r.points) && r.points.length ? r.points : base.points,
        appearance: normalizeAppearance(r.appearance),
        ...(r.git && typeof r.git === 'object' && r.git.autoCommit === false ? { git: { autoCommit: false } } : {}),
    };
    return c;
}
/** Validación estricta antes de guardar la configuración desde la interfaz. */
export function validateConfig(c) {
    if (!c.name?.trim())
        fail(400, 'El proyecto necesita un nombre.');
    if (!KEY.test(c.key ?? ''))
        fail(400, 'La clave debe ser 1-10 letras mayúsculas o números, empezando por letra (p. ej. LUDO).');
    const unique = (what, ids) => {
        for (const id of ids)
            if (!ID.test(id))
                fail(400, `Identificador inválido en ${what}: «${id}» (minúsculas, números, - y _).`);
        if (new Set(ids).size !== ids.length)
            fail(400, `Hay identificadores repetidos en ${what}.`);
    };
    if (!c.statuses?.length)
        fail(400, 'Define al menos un estado.');
    unique('estados', c.statuses.map((s) => s.id));
    for (const s of c.statuses) {
        if (!s.name?.trim())
            fail(400, 'Todos los estados necesitan nombre.');
        if (!['todo', 'doing', 'done'].includes(s.category))
            fail(400, `Categoría inválida en el estado ${s.name}.`);
        if (s.color && !COLOR.test(s.color))
            fail(400, `Color inválido en el estado ${s.name}.`);
        if (s.wip !== undefined && s.wip !== null && !(Number.isInteger(s.wip) && s.wip >= 0))
            fail(400, `Límite WIP inválido en ${s.name}.`);
    }
    if (!c.statuses.some((s) => s.category === 'done'))
        fail(400, 'Al menos un estado debe ser de categoría «Hecho».');
    if (!c.types?.length)
        fail(400, 'Define al menos un tipo de issue.');
    unique('tipos', c.types.map((t) => t.id));
    for (const t of c.types)
        if (!COLOR.test(t.color ?? ''))
            fail(400, `Color inválido en el tipo ${t.name}.`);
    if (!c.priorities?.length)
        fail(400, 'Define al menos una prioridad.');
    unique('prioridades', c.priorities.map((p) => p.id));
    unique('etiquetas', (c.labels ?? []).map((l) => l.id));
    for (const l of c.labels ?? [])
        if (!COLOR.test(l.color ?? ''))
            fail(400, `Color inválido en la etiqueta ${l.id}.`);
    unique('repositorios', (c.repos ?? []).map((r) => r.id));
    for (const r of c.repos ?? []) {
        if (!r.name?.trim())
            fail(400, `El repositorio ${r.id} necesita nombre.`);
        if (!COLOR.test(r.color ?? ''))
            fail(400, `Color inválido en el repositorio ${r.name}.`);
        if (r.url && !/^(https?:\/\/|git@|ssh:\/\/)\S+$/.test(r.url.trim()))
            fail(400, `URL inválida en el repositorio ${r.name}.`);
    }
    unique('miembros', (c.members ?? []).map((m) => m.id));
    unique('campos', (c.fields ?? []).map((f) => f.id));
    for (const f of c.fields ?? [])
        if (!['text', 'number', 'select', 'date', 'url'].includes(f.type))
            fail(400, `Tipo inválido en el campo ${f.name}.`);
    unique('vistas', (c.views ?? []).map((v) => v.id));
    return {
        ...c,
        labels: c.labels ?? [],
        repos: (c.repos ?? []).map((r) => ({ id: r.id, name: r.name.trim(), color: r.color, url: r.url?.trim() || undefined, description: r.description?.trim() || undefined })),
        members: c.members ?? [],
        fields: c.fields ?? [],
        views: c.views ?? [],
        points: (c.points ?? []).filter((n) => Number.isFinite(n) && n >= 0),
        appearance: normalizeAppearance(c.appearance),
        ...(c.git?.autoCommit === false ? { git: { autoCommit: false } } : { git: undefined }),
    };
}
export const slug = (s) => s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'item';
/** Deja solo valores válidos de apariencia (lo que no se entiende se ignora). */
export function normalizeAppearance(raw) {
    const r = (raw && typeof raw === 'object' ? raw : {});
    const a = {};
    if (r.skin === 'arcane' || r.skin === 'classic')
        a.skin = r.skin;
    if (r.mode === 'auto' || r.mode === 'light' || r.mode === 'dark')
        a.mode = r.mode;
    if (typeof r.accent === 'string' && /^#[0-9a-f]{6}$/i.test(r.accent))
        a.accent = r.accent.toLowerCase();
    if (typeof r.icon === 'string' && /^(initials|emblem|emoji:.{1,16}|img:[\w.-]+)$/u.test(r.icon))
        a.icon = r.icon;
    if (typeof r.cover === 'string' && /^(none|runes|stars|grad:#[0-9a-f]{6},#[0-9a-f]{6}|img:[\w.-]+)$/i.test(r.cover))
        a.cover = r.cover;
    if (typeof r.mascot === 'boolean')
        a.mascot = r.mascot;
    return a;
}
