// Campos personalizados: tipos, cómo se guardan en el frontmatter y cómo se leen, buscan y filtran.
// Lo usan el servidor, la CLI, el MCP y la web (por eso no importa nada de Node).
export const FIELD_TYPES = [
    { id: 'text', label: 'Texto', hint: 'Una línea de texto' },
    { id: 'textarea', label: 'Texto largo', hint: 'Varias líneas' },
    { id: 'number', label: 'Número', hint: 'Admite decimales; se filtra con > y <' },
    { id: 'select', label: 'Lista', hint: 'Una opción de una lista', options: true },
    { id: 'multiselect', label: 'Lista múltiple', hint: 'Varias opciones de una lista', options: true },
    { id: 'user', label: 'Persona', hint: 'Alguien del equipo' },
    { id: 'users', label: 'Personas', hint: 'Varias personas del equipo' },
    { id: 'date', label: 'Fecha', hint: 'AAAA-MM-DD' },
    { id: 'datetime', label: 'Fecha y hora', hint: 'AAAA-MM-DDTHH:MM' },
    { id: 'time', label: 'Hora', hint: 'HH:MM' },
    { id: 'checkbox', label: 'Sí / no', hint: 'Una casilla' },
    { id: 'url', label: 'Enlace', hint: 'Una dirección web' },
    { id: 'email', label: 'Email', hint: 'Una dirección de correo' },
    { id: 'rating', label: 'Valoración', hint: 'De 1 a 5 estrellas' },
];
export const FIELD_TYPE_IDS = FIELD_TYPES.map((t) => t.id);
export const fieldTypeLabel = (t) => FIELD_TYPES.find((x) => x.id === t)?.label ?? t;
export const hasOptions = (t) => t === 'select' || t === 'multiselect';
export const isMulti = (t) => t === 'multiselect' || t === 'users';
const fold = (s) => s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
const YES = new Set(['si', 'yes', 'true', '1', 'x', 'on', 'verdadero']);
const NO = new Set(['no', 'false', '0', '', 'off', 'falso']);
/** ¿El valor está vacío? (se quita del frontmatter) */
export const emptyValue = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
const pad = (n) => String(n).padStart(2, '0');
/**
 * Convierte lo que llega (de la web, la CLI o una IA) al valor que se guarda.
 * Acepta nombres de persona u opción sin tildes ni mayúsculas; si no encaja, lanza un error que se puede enseñar.
 */
export function normalizeFieldValue(f, raw, config, me) {
    if (emptyValue(raw))
        return undefined;
    const list = (x) => (Array.isArray(x) ? x : String(x).split(',')).map((s) => String(s).trim()).filter(Boolean);
    const option = (x) => {
        const o = (f.options ?? []).find((o) => fold(o) === fold(x));
        if (!o)
            throw new Error(`«${x}» no es una opción de ${f.name} (${(f.options ?? []).join(', ') || 'sin opciones'}).`);
        return o;
    };
    const person = (x) => {
        const k = fold(x);
        if ((k === 'me' || k === 'yo') && me)
            return me;
        const m = config.members.find((m) => fold(m.id) === k || fold(m.name) === k) ?? config.members.find((m) => fold(m.name).split(/\s+/)[0] === k);
        if (!m)
            throw new Error(`«${x}» no es nadie del equipo (${f.name}).`);
        return m.id;
    };
    const s = String(raw).trim();
    switch (f.type) {
        case 'number': {
            const n = typeof raw === 'number' ? raw : Number(s.replace(',', '.'));
            if (!Number.isFinite(n))
                throw new Error(`${f.name}: «${s}» no es un número.`);
            return n;
        }
        case 'rating': {
            const n = Math.round(Number(raw));
            if (!Number.isFinite(n) || n < 0 || n > 5)
                throw new Error(`${f.name}: la valoración va de 1 a 5.`);
            return n || undefined;
        }
        case 'checkbox':
            if (typeof raw === 'boolean')
                return raw || undefined;
            if (YES.has(fold(s)))
                return true;
            if (NO.has(fold(s)))
                return undefined;
            throw new Error(`${f.name}: usa sí o no.`);
        case 'select':
            return option(s);
        case 'multiselect':
            return [...new Set(list(raw).map(option))];
        case 'user':
            return person(s);
        case 'users':
            return [...new Set(list(raw).map(person))];
        case 'date': {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(s))
                throw new Error(`${f.name}: la fecha va como AAAA-MM-DD.`);
            return s;
        }
        case 'datetime': {
            const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})/.exec(s);
            if (!m)
                throw new Error(`${f.name}: la fecha y hora va como AAAA-MM-DD HH:MM.`);
            return `${m[1]}T${pad(Number(m[2]))}:${m[3]}`;
        }
        case 'time': {
            const m = /^(\d{1,2})[:.h](\d{2})$/.exec(s);
            if (!m || Number(m[1]) > 23 || Number(m[2]) > 59)
                throw new Error(`${f.name}: la hora va como HH:MM.`);
            return `${pad(Number(m[1]))}:${m[2]}`;
        }
        case 'email':
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
                throw new Error(`${f.name}: «${s}» no parece un email.`);
            return s;
        default:
            return typeof raw === 'string' ? raw : s;
    }
}
/** Texto legible de un valor (lista, CLI, historial). */
export function fieldText(f, v, config) {
    if (emptyValue(v))
        return '';
    const name = (id) => config.members.find((m) => m.id === id)?.name ?? String(id);
    switch (f.type) {
        case 'checkbox':
            return v ? 'Sí' : '';
        case 'user':
            return name(v);
        case 'users':
            return (Array.isArray(v) ? v : [v]).map(name).join(', ');
        case 'multiselect':
            return (Array.isArray(v) ? v : [v]).join(', ');
        case 'rating':
            return '★'.repeat(Number(v)) + '☆'.repeat(Math.max(0, 5 - Number(v)));
        case 'datetime':
            return String(v).replace('T', ' ');
        default:
            return String(v);
    }
}
/** Texto que se indexa para la búsqueda libre (con los nombres de las personas, no solo su id). */
export function fieldsSearchText(config, values) {
    const out = [];
    for (const [k, v] of Object.entries(values ?? {})) {
        if (emptyValue(v))
            continue;
        const f = config.fields.find((x) => x.id === k);
        if (!f)
            out.push(Array.isArray(v) ? v.join(' ') : String(v));
        else if (f.type === 'checkbox')
            out.push(f.name);
        else if (f.type === 'rating')
            out.push(`${v} estrellas`);
        else
            out.push(fieldText(f, v, config));
    }
    return out.join('\n');
}
/**
 * ¿Cumple el valor el filtro `campo:valor` (con operador opcional: > < >= <=)?
 * Listas y personas: basta con que contenga el valor. «none» = vacío. Sí/no: «sí» o «no».
 */
export function fieldMatches(f, v, op, want, config, me) {
    const w = fold(want);
    if (w === 'none' || w === 'vacio' || w === 'nadie')
        return emptyValue(v);
    if (w === 'any' || w === 'cualquiera')
        return !emptyValue(v);
    if (f.type === 'checkbox')
        return YES.has(w) ? v === true : NO.has(w) ? !v : false;
    const ids = (x) => {
        if ((x === 'me' || x === 'yo') && me)
            return [me];
        return config.members.filter((m) => fold(m.id) === x || fold(m.name) === x || fold(m.name).split(/\s+/)[0] === x).map((m) => m.id);
    };
    if (f.type === 'user' || f.type === 'users') {
        const have = (Array.isArray(v) ? v : emptyValue(v) ? [] : [v]).map(String);
        const targets = ids(w);
        return targets.length ? targets.some((t) => have.includes(t)) : have.some((h) => fold(h) === w);
    }
    if (f.type === 'multiselect')
        return (Array.isArray(v) ? v : emptyValue(v) ? [] : [v]).some((x) => fold(String(x)) === w);
    if (emptyValue(v))
        return false;
    const cmp = op && op !== '=' ? op : '';
    if (cmp && (f.type === 'number' || f.type === 'rating')) {
        const a = Number(v);
        const b = Number(want.replace(',', '.'));
        return cmp === '>' ? a > b : cmp === '<' ? a < b : cmp === '>=' ? a >= b : a <= b;
    }
    if (cmp && (f.type === 'date' || f.type === 'datetime' || f.type === 'time')) {
        const a = String(v);
        const b = want;
        return cmp === '>' ? a > b : cmp === '<' ? a < b : cmp === '>=' ? a >= b : a <= b;
    }
    if (f.type === 'number' || f.type === 'rating')
        return Number(v) === Number(want.replace(',', '.'));
    if (f.type === 'datetime')
        return String(v).startsWith(want.replace(' ', 'T'));
    return fold(String(v)) === w;
}
