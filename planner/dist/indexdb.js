import fs from 'node:fs';
import { journalFor } from './commits.js';
import os from 'node:os';
import path from 'node:path';
import { fieldByKey, parseQuery } from './query.js';
import { fieldMatches, fieldsSearchText } from './fields.js';
import { isPrivateId, PRIVATE_KEY } from './boards.js';
import { snippet } from './snippet.js';
/** El módulo node:sqlite (Node 22.5+), o undefined si este Node no lo tiene. */
export function sqlite() {
    try {
        const get = process.getBuiltinModule;
        return get?.('node:sqlite') ?? undefined;
    }
    catch {
        return undefined;
    }
}
const SCHEMA_VERSION = 6;
/** Por encima de este número de coincidencias no se cuentan exactamente (se muestra «10.000+»). */
const CAP = 10_000;
const now = () => Date.now();
const norm = (s) => s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
export class IssueIndex {
    project;
    db;
    st = {};
    /** Este Node permite funciones SQL propias (filtros de campos personalizados completos). */
    fieldFn = false;
    meForFields() {
        return this.project.agent ? this.project.human() : this.project.me();
    }
    /** Indexando por primera vez (las consultas devuelven lo que haya hasta ahora). */
    building = false;
    progress = { phase: 'done', done: 0, total: 0 };
    /** Número de archivos de issue vistos en la última sincronización. */
    files = 0;
    onProgress;
    constructor(project, file = path.join(project.root, '.neco', 'index.sqlite')) {
        this.project = project;
        const S = sqlite();
        if (!S)
            throw new Error('Este Node no incluye SQLite (node:sqlite): actualiza a Node 22 o posterior para proyectos grandes.');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        ensureIgnored(project.root);
        let db = new S.DatabaseSync(file);
        db.exec('create table if not exists meta (k text primary key, v text)');
        const version = Number(db.prepare("select v from meta where k = 'schema'").get()?.v ?? 0) || 0;
        if (version !== SCHEMA_VERSION && version !== 0) {
            db.close();
            for (const f of [file, file + '-wal', file + '-shm'])
                fs.rmSync(f, { force: true });
            db = new S.DatabaseSync(file);
        }
        this.db = db;
        // neco_field(fields, id, op, valor): filtro de campo personalizado (campo:valor) con las mismas reglas que sin índice.
        const fn = this.db.function;
        this.fieldFn = typeof fn === 'function';
        if (this.fieldFn)
            fn.call(this.db, 'neco_field', { deterministic: false }, (json, id, op, want) => {
                const c = this.project.config();
                const f = c.fields.find((x) => x.id === id);
                if (!f)
                    return 0;
                let v;
                try {
                    v = JSON.parse(String(json || '{}'))[String(id)];
                }
                catch { }
                return fieldMatches(f, v, String(op ?? ''), String(want ?? ''), c, this.meForFields()) ? 1 : 0;
            });
        this.db.exec(`
      pragma busy_timeout = 5000;
      pragma journal_mode = wal;
      pragma synchronous = normal;
      pragma temp_store = memory;
      pragma cache_size = -65536;
      pragma mmap_size = 268435456;
      create table if not exists meta (k text primary key, v text);
      create table if not exists issues (
        rid integer primary key,
        id text not null unique,
        num integer, title text, type text, status text, priority text, assignee text, reporter text,
        sprint text, parent text, points real, start text, due text, created text, updated text, resolved text,
        rank real, labels text, repos text, links text, fields text, ck_done integer, ck_total integer, tasks text,
        comments integer, attachments integer, mtime real, size integer, dmtime real, file text
      );
      create index if not exists i_status on issues(status, rank);
      create index if not exists i_assignee on issues(assignee);
      create index if not exists i_sprint on issues(sprint, rank);
      create index if not exists i_parent on issues(parent);
      create index if not exists i_type on issues(type);
      create index if not exists i_priority on issues(priority);
      drop index if exists i_rank;
      drop index if exists i_updated;
      create index if not exists i_rank_num on issues(rank, num);
      create index if not exists i_updated_num on issues(updated, num);
      create index if not exists i_due on issues(due);
      create index if not exists i_num on issues(num);
      create table if not exists labels (rid integer not null, label text not null);
      create index if not exists l_label on labels(label, rid);
      create index if not exists l_rid on labels(rid);
      create table if not exists links (rid integer not null, type text not null, target text not null);
      create index if not exists k_target on links(target, type);
      create index if not exists k_rid on links(rid);
      create virtual table if not exists fts using fts5(
        id, title, body, labels,
        content = '', contentless_delete = 1,
        tokenize = "unicode61 remove_diacritics 2 tokenchars '-'",
        prefix = '2 3'
      );
      create table if not exists cmts (
        cid integer primary key, issue text not null, id text not null, author text, created text, body text
      );
      create index if not exists c_issue on cmts(issue);
      create virtual table if not exists cfts using fts5(
        body, author,
        content = '', contentless_delete = 1,
        tokenize = "unicode61 remove_diacritics 2 tokenchars '-'",
        prefix = '2 3'
      );
      create table if not exists history (
        hid integer primary key, issue text, seq integer, at text, by text, field text,
        frm text, too text, agent text, fr text
      );
      create index if not exists h_at on history(at desc, hid desc);
      create index if not exists h_issue on history(issue, at);
      create index if not exists h_field on history(field, at);
      create table if not exists history_files (issue text primary key, size integer);
      insert or replace into meta values ('schema', '${SCHEMA_VERSION}');
    `);
        const q = (k, sql) => (this.st[k] = this.db.prepare(sql));
        q('get', 'select * from issues where id = ?');
        q('rid', 'select rid, mtime, size, dmtime from issues where id = ?');
        q('insert', `insert into issues (id, num, title, type, status, priority, assignee, reporter, sprint, parent, points, start, due, created, updated, resolved,
      rank, labels, repos, links, fields, ck_done, ck_total, tasks, comments, attachments, mtime, size, dmtime, file)
      values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      on conflict(id) do update set num=excluded.num, title=excluded.title, type=excluded.type, status=excluded.status, priority=excluded.priority,
      assignee=excluded.assignee, reporter=excluded.reporter, sprint=excluded.sprint, parent=excluded.parent, points=excluded.points, start=excluded.start,
      due=excluded.due, created=excluded.created, updated=excluded.updated, resolved=excluded.resolved, rank=excluded.rank, labels=excluded.labels, repos=excluded.repos,
      links=excluded.links, fields=excluded.fields, ck_done=excluded.ck_done, ck_total=excluded.ck_total, tasks=excluded.tasks, comments=excluded.comments,
      attachments=excluded.attachments, mtime=excluded.mtime, size=excluded.size, dmtime=excluded.dmtime, file=excluded.file
      returning rid`);
        q('delLabels', 'delete from labels where rid = ?');
        q('delLinks', 'delete from links where rid = ?');
        q('delFts', 'delete from fts where rowid = ?');
        q('addLabel', 'insert into labels values (?, ?)');
        q('addLink', 'insert into links values (?, ?, ?)');
        q('addFts', 'insert into fts (rowid, id, title, body, labels) values (?, ?, ?, ?, ?)');
        q('cmtIds', 'select cid from cmts where issue = ?');
        q('cmtDelFts', 'delete from cfts where rowid = ?');
        q('cmtDel', 'delete from cmts where issue = ?');
        q('cmtAdd', 'insert into cmts (issue, id, author, created, body) values (?, ?, ?, ?, ?) returning cid');
        q('cmtAddFts', 'insert into cfts (rowid, body, author) values (?, ?, ?)');
        q('delIssue', 'delete from issues where rid = ?');
        q('histSize', 'select size from history_files where issue = ?');
        q('histSetSize', 'insert or replace into history_files values (?, ?)');
        q('histAdd', 'insert into history (issue, seq, at, by, field, frm, too, agent, fr) values (?,?,?,?,?,?,?,?,?)');
        q('histDel', 'delete from history where issue = ?');
        q('histDelFile', 'delete from history_files where issue = ?');
        q('count', 'select count(*) n from issues');
    }
    close() {
        try {
            this.db.close();
        }
        catch { }
    }
    tx(fn) {
        this.db.exec('begin');
        try {
            const r = fn();
            this.db.exec('commit');
            return r;
        }
        catch (e) {
            this.db.exec('rollback');
            throw e;
        }
    }
    /** Marca el índice como al día (lo hace el servidor mientras vigila los archivos). */
    markFresh() {
        this.db.prepare("insert or replace into meta values ('fresh', ?)").run(String(Date.now()));
    }
    /** ¿Lo ha puesto al día alguien (el servidor) hace menos de `ms`? */
    isFresh(ms = 120_000) {
        const v = Number(this.db.prepare("select v from meta where k = 'fresh'").get()?.v ?? 0);
        return Date.now() - v < ms;
    }
    /**
     * ¿Puede usarse sin recorrer el disco? Sí si nadie ha añadido, borrado ni renombrado archivos en issues/ desde la
     * última sincronización (lo que Necodemicon y Git hacen al escribir cambia la fecha de la carpeta).
     */
    unchangedOnDisk() {
        const v = Number(this.db.prepare("select v from meta where k = 'dirmtime'").get()?.v ?? -1);
        const now = fs.statSync(path.join(this.project.root, 'issues'), { throwIfNoEntry: false })?.mtimeMs ?? 0;
        // Solo compensa en proyectos grandes: en uno pequeño recorrer el disco cuesta milisegundos y además detecta
        // ediciones hechas a mano en un archivo ya existente (que no cambian la fecha de la carpeta).
        return v === now && this.count() >= 20_000;
    }
    count() {
        return Number(this.st.count.get().n);
    }
    // ───────────── Escritura ─────────────
    put(i, mtime, size, dmtime) {
        const num = Number(/-(\d+)$/.exec(i.id)?.[1] ?? 0);
        const { rid } = this.st.insert.get(i.id, num, i.title, i.type, i.status, i.priority, i.assignee ?? null, i.reporter ?? null, i.sprint ?? null, i.parent ?? null, i.points ?? null, i.start ?? null, i.due ?? null, i.created, i.updated, i.resolved ?? null, i.rank, JSON.stringify(i.labels), JSON.stringify(i.repos ?? []), JSON.stringify(i.links), JSON.stringify(i.fields ?? {}), i.checklist.done, i.checklist.total, i.tasks?.length ? JSON.stringify(i.tasks) : null, i.comments, i.attachments, mtime, size, dmtime, i.file);
        this.st.delLabels.run(rid);
        this.st.delLinks.run(rid);
        this.st.delFts.run(rid);
        for (const l of new Set(i.labels.map(norm)))
            this.st.addLabel.run(rid, l);
        // Los repositorios comparten la tabla de etiquetas con el prefijo «@» (no puede aparecer en una etiqueta normal).
        for (const r of new Set((i.repos ?? []).map(norm)))
            this.st.addLabel.run(rid, '@' + r);
        for (const l of i.links)
            this.st.addLink.run(rid, l.type, l.id);
        // El texto buscable de una issue: descripción, checklist y los valores de sus campos personalizados.
        const fieldText = fieldsSearchText(this.project.config(), i.fields ?? {});
        this.st.addFts.run(rid, i.id, i.title, i.body + (i.tasks?.length ? '\n' + i.tasks.map((t) => t.text).join('\n') : '') + (fieldText ? '\n' + fieldText : ''), [...i.labels, ...(i.repos ?? [])].join(' '));
        this.putComments(i.id, i.comments);
    }
    dropComments(id) {
        for (const r of this.st.cmtIds.all(id))
            this.st.cmtDelFts.run(r.cid);
        this.st.cmtDel.run(id);
    }
    putComments(id, count) {
        this.dropComments(id);
        if (!count)
            return;
        let list = [];
        try {
            list = this.project.comments(id);
        }
        catch { }
        for (const c of list) {
            const { cid } = this.st.cmtAdd.get(id, c.id, c.author, c.created, c.body);
            this.st.cmtAddFts.run(cid, c.body, c.author);
        }
    }
    drop(id) {
        const r = this.st.rid.get(id);
        if (!r)
            return;
        this.st.delLabels.run(r.rid);
        this.st.delLinks.run(r.rid);
        this.st.delFts.run(r.rid);
        this.dropComments(id);
        this.st.delIssue.run(r.rid);
        this.st.histDel.run(id);
        this.st.histDelFile.run(id);
    }
    /** Vuelve a leer una issue concreta (tras guardarla, o porque cambió en disco). */
    refresh(id) {
        const dir = this.project.issuesDir(id);
        const file = path.join(dir, id + '.md');
        const stat = fs.statSync(file, { throwIfNoEntry: false });
        this.tx(() => {
            if (!stat?.isFile())
                return this.drop(id);
            const i = this.project.readIssueFile(file, { stat });
            if (!i)
                return;
            this.put(i, stat.mtimeMs, stat.size, dirMtime(path.join(dir, id)));
            this.syncHistory(id);
        });
    }
    remove(id) {
        this.tx(() => this.drop(id));
    }
    /** Rutas cambiadas (relativas a la raíz) → issues a releer. */
    refreshPaths(paths) {
        const ids = new Set();
        for (const p of paths) {
            const m = /^issues\/([A-Z][A-Z0-9]*-\d+)(?:\.md$|\/)/.exec(p.split(path.sep).join('/'));
            if (m)
                ids.add(m[1]);
        }
        for (const id of ids)
            this.refresh(id);
        return ids.size;
    }
    /** Historial de una issue: solo se leen las líneas añadidas desde la última vez (es un archivo que solo crece). */
    syncHistory(id) {
        const file = path.join(this.project.issuesDir(id), id, 'history.jsonl');
        const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;
        const known = Number(this.st.histSize.get(id)?.size ?? 0);
        if (size === known)
            return;
        let from = known;
        if (size < known) {
            // Se reescribió (p. ej. un merge): se vuelve a leer entero.
            this.st.histDel.run(id);
            from = 0;
        }
        if (size) {
            const fd = fs.openSync(file, 'r');
            const buf = Buffer.alloc(size - from);
            fs.readSync(fd, buf, 0, buf.length, from);
            fs.closeSync(fd);
            const text = buf.toString('utf8');
            const end = text.lastIndexOf('\n') + 1; // una línea a medio escribir se leerá la próxima vez
            let seq = Date.now() * 1000;
            for (const line of text.slice(0, end).split('\n')) {
                if (!line.trim())
                    continue;
                try {
                    const e = JSON.parse(line);
                    this.st.histAdd.run(id, seq++, e.at, e.by, e.field, e.from === undefined ? null : JSON.stringify(e.from), e.to === undefined ? null : JSON.stringify(e.to), e.agent ?? null, e.for ?? null);
                }
                catch { }
            }
            this.st.histSetSize.run(id, from + Buffer.byteLength(text.slice(0, end)));
        }
        else
            this.st.histSetSize.run(id, 0);
    }
    /**
     * Pone el índice al día con el disco: añade, actualiza y borra solo lo que cambió.
     * La primera vez de un proyecto grande reparte la lectura entre varios hilos.
     */
    async sync() {
        const t0 = now();
        const root = this.project.issuesDir();
        // El índice es de este ordenador y lo usan la persona y sus agentes: guarda también los privados, y las consultas los
        // filtran cuando pregunta un agente (ver compile).
        const { hidePrivate } = this.project;
        this.project.hidePrivate = false;
        const entries = this.project.issueEntries();
        this.project.hidePrivate = hidePrivate;
        const dirs = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name));
        const md = entries.filter((e) => e.isFile() && /^[A-Z][A-Z0-9]*-\d+\.md$/.test(e.name)).map((e) => e.name.slice(0, -3));
        const known = new Map();
        for (const r of this.db.prepare('select id, mtime, size, dmtime from issues').iterate())
            known.set(r.id, { mtime: r.mtime, size: r.size, dmtime: r.dmtime });
        this.building = known.size === 0 && md.length > 0;
        const report = (p) => {
            this.progress = p;
            this.onProgress?.(p);
        };
        // Se sabe cuántas issues hay antes de empezar (la web decide con esto si pedirlas todas o por partes).
        this.files = md.length;
        report({ phase: 'scan', done: 0, total: md.length });
        // 1. Qué ha cambiado
        const changed = [];
        let k = 0;
        for (const id of md) {
            if (++k % 20000 === 0) {
                report({ phase: 'scan', done: k, total: md.length });
                await tick();
            }
            const at = this.project.issuesDir(id);
            const stat = fs.statSync(path.join(at, id + '.md'), { throwIfNoEntry: false });
            if (!stat)
                continue;
            const dm = dirs.has(id) ? dirMtime(path.join(at, id)) : 0;
            const old = known.get(id);
            if (!old || old.mtime !== stat.mtimeMs || old.size !== stat.size || old.dmtime !== dm)
                changed.push({ id, mtime: stat.mtimeMs, size: stat.size, dmtime: dm });
        }
        const present = new Set(md);
        const gone = [...known.keys()].filter((id) => !present.has(id));
        // 2. Leer lo cambiado (en paralelo si es mucho)
        const parse = async (list) => {
            const total = list.length;
            const batch = 5000;
            const write = (items) => this.tx(() => {
                for (const it of items)
                    this.put(it.issue, it.mtime, it.size, it.dmtime);
            });
            if (total > 4000 && os.availableParallelism?.() > 1) {
                const { parseInWorkers } = await import('./index-workers.js');
                const meta = new Map(list.map((c) => [c.id, c]));
                await parseInWorkers(this.project.root, list.map((c) => ({ id: c.id, hasDir: dirs.has(c.id) })), (items, done) => {
                    write(items.map((issue) => ({ issue, mtime: meta.get(issue.id).mtime, size: meta.get(issue.id).size, dmtime: meta.get(issue.id).dmtime })));
                    report({ phase: 'parse', done, total });
                });
                return;
            }
            for (let s = 0; s < total; s += batch) {
                const items = [];
                for (const c of list.slice(s, s + batch)) {
                    try {
                        const issue = this.project.readIssueFile(path.join(this.project.issuesDir(c.id), c.id + '.md'), { hasDir: dirs.has(c.id) });
                        if (issue)
                            items.push({ issue, mtime: c.mtime, size: c.size, dmtime: c.dmtime });
                    }
                    catch { }
                }
                write(items);
                report({ phase: 'parse', done: Math.min(total, s + batch), total });
                await tick();
            }
        };
        await parse(changed);
        if (gone.length)
            this.tx(() => gone.forEach((id) => this.drop(id)));
        // 3. Historiales (solo los que crecieron)
        const withDir = md.filter((id) => dirs.has(id));
        for (let s = 0; s < withDir.length; s += 2000) {
            this.tx(() => withDir.slice(s, s + 2000).forEach((id) => this.syncHistory(id)));
            report({ phase: 'history', done: Math.min(withDir.length, s + 2000), total: withDir.length });
            await tick();
        }
        if (changed.length > 1000 || gone.length > 1000)
            this.db.exec("insert into fts(fts) values('optimize'); pragma optimize;");
        this.building = false;
        this.db.prepare("insert or replace into meta values ('dirmtime', ?)").run(String(fs.statSync(root, { throwIfNoEntry: false })?.mtimeMs ?? 0));
        this.markFresh();
        report({ phase: 'done', done: md.length, total: md.length });
        return { changed: changed.length, removed: gone.length, total: md.length, ms: now() - t0 };
    }
    // ───────────── Lectura ─────────────
    lite(r) {
        return {
            id: r.id,
            ...(isPrivateId(r.id) ? { private: true } : {}),
            title: r.title,
            type: r.type,
            status: r.status,
            priority: r.priority,
            assignee: r.assignee ?? undefined,
            reporter: r.reporter ?? undefined,
            labels: JSON.parse(r.labels || '[]'),
            repos: JSON.parse(r.repos || '[]'),
            sprint: r.sprint ?? undefined,
            parent: r.parent ?? undefined,
            points: r.points ?? undefined,
            start: r.start ?? undefined,
            due: r.due ?? undefined,
            links: JSON.parse(r.links || '[]'),
            rank: r.rank,
            created: r.created,
            updated: r.updated,
            resolved: r.resolved ?? undefined,
            fields: JSON.parse(r.fields || '{}'),
            body: '',
            checklist: { done: Number(r.ck_done ?? 0), total: Number(r.ck_total ?? 0) },
            tasks: r.tasks ? JSON.parse(r.tasks) : [],
            comments: Number(r.comments ?? 0),
            attachments: Number(r.attachments ?? 0),
            file: r.file,
        };
    }
    get(id) {
        const r = this.st.get.get(id);
        return r ? this.lite(r) : undefined;
    }
    has(id) {
        return !!this.st.rid.get(id);
    }
    maxNum(key) {
        return Number(this.db.prepare('select max(num) n from issues where id glob ?').get(key + '-*').n ?? 0);
    }
    maxRank() {
        return Number(this.db.prepare('select max(rank) n from issues').get().n ?? 0);
    }
    ids(where, ...params) {
        return this.db.prepare(`select id from issues where ${where}`).all(...params).map((r) => r.id);
    }
    /** Quita los privados cuando pregunta un agente. */
    only(col = 'id') {
        return this.project.hidePrivate ? ` and ${VISIBLE.replace('id', col)}` : '';
    }
    lookup(ids) {
        if (!ids.length)
            return [];
        const out = [];
        for (let s = 0; s < ids.length; s += 500) {
            const part = ids.slice(s, s + 500);
            const rows = this.db.prepare(`select * from issues where id in (${part.map(() => '?').join(',')})${this.only()}`).all(...part);
            out.push(...rows.map((r) => this.lite(r)));
        }
        return this.markBlocked(out);
    }
    children(id) {
        return this.db.prepare(`select * from issues where parent = ?${this.only()} order by rank`).all(id).map((r) => this.lite(r));
    }
    /** Issues que tienen un vínculo hacia `id`. */
    linkingTo(id) {
        return this.db.prepare(`select i.*, l.type as ltype from links l join issues i on i.rid = l.rid where l.target = ?${this.only('i.id')}`).all(id).map((r) => ({ type: r.ltype, issue: this.lite(r) }));
    }
    openStatuses() {
        return this.project
            .config()
            .statuses.filter((s) => s.category !== 'done')
            .map((s) => s.id);
    }
    /** Marca las que están bloqueadas por otra issue abierta. */
    markBlocked(list) {
        if (!list.length)
            return list;
        const open = this.openStatuses();
        const ids = list.map((i) => i.id);
        const blocked = new Set();
        for (let s = 0; s < ids.length; s += 500) {
            const part = ids.slice(s, s + 500);
            const rows = this.db
                .prepare(`select distinct l.target t from links l join issues s on s.rid = l.rid
           where l.type = 'blocks' and l.target in (${part.map(() => '?').join(',')}) and s.status in (${open.map(() => '?').join(',') || "''"})`)
                .all(...part, ...open);
            rows.forEach((r) => blocked.add(r.t));
        }
        for (const i of list)
            i.blocked = blocked.has(i.id);
        return list;
    }
    /** Traduce el lenguaje de búsqueda a SQL, con el mismo significado que el filtro de la web. */
    compile(q, sprints = this.project.sprints()) {
        const c = this.project.config();
        const terms = parseQuery((q ?? '').trim());
        const me = this.project.agent ? this.project.human() : this.project.me();
        const conds = [];
        const params = [];
        const byName = (list, v) => list.find((x) => x.id === v || norm(x.name ?? '') === norm(v))?.id ?? v;
        const multi = (v) => v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        const inList = (col, vals) => {
            if (!vals.length)
                return '0';
            params.push(...vals);
            return `${col} in (${vals.map(() => '?').join(',')})`;
        };
        const cat = (k) => c.statuses.filter((s) => s.category === k).map((s) => s.id);
        const open = c.statuses.filter((s) => s.category !== 'done').map((s) => s.id);
        const active = sprints.filter((s) => s.state === 'active').map(s => s.id);
        const today = new Date().toISOString().slice(0, 10);
        const ops = { '<': '<', '>': '>', '<=': '<=', '>=': '>=', '': '=', '=': '=' };
        const dateOf = (v) => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(v))
                return v;
            if (v === 'today' || v === 'hoy')
                return today;
            const m = /^([+-]?\d+)([dwm])$/.exec(v);
            if (!m)
                return null;
            const n = Number(m[1]) * (m[2] === 'w' ? 7 : m[2] === 'm' ? 30 : 1);
            return new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
        };
        const fts = (v) => {
            const toks = norm(v)
                .split(/[^\p{L}\p{N}-]+/u)
                .filter(Boolean);
            if (!toks.length)
                return '1';
            const match = toks.map((t) => `"${t.replace(/"/g, '')}"*`).join(' AND ');
            params.push(match, match);
            const idLike = /^[a-z][a-z0-9]*-\d+$/i.test(v.trim());
            if (idLike)
                params.push(v.trim().toUpperCase());
            // Coincide por su texto (título, descripción, checklist, campos, etiquetas) o por alguno de sus comentarios.
            return `(rid in (select rowid from fts where fts match ?) or id in (select c.issue from cfts join cmts c on c.cid = cfts.rowid where cfts match ?)${idLike ? ' or id = ?' : ''})`;
        };
        const one = (t) => {
            const v = t.value;
            switch (t.key) {
                case 'text':
                    return fts(v);
                case 'board': {
                    const selected = multi(v).map(key => key.toUpperCase());
                    const prefix = "substr(id,1,instr(id,'-')-1)";
                    const keys = (c.boards ?? []).map(b => b.key);
                    if (selected.includes(c.key)) {
                        const excluded = keys.filter(key => !selected.includes(key));
                        return excluded.length ? 'not (' + inList(prefix, excluded) + ')' : '1';
                    }
                    const included = keys.filter(key => selected.includes(key));
                    return included.length ? inList(prefix, included) : '0';
                }
                case 'status':
                case 'estado':
                    return inList('status', [...new Set(multi(v).flatMap((x) => (['todo', 'doing', 'done'].includes(x) && !c.statuses.some((s) => s.id === x) ? cat(x) : [byName(c.statuses, x)])))]);
                case 'type':
                case 'tipo':
                    return inList('type', multi(v).map((x) => byName(c.types, x)));
                case 'priority':
                case 'prioridad':
                    return inList('priority', multi(v).map((x) => byName(c.priorities, x)));
                case 'assignee':
                case 'asignada': {
                    const vs = multi(v);
                    const none = vs.some((x) => x === 'none' || x === 'nadie');
                    const named = vs.filter((x) => x !== 'none' && x !== 'nadie').map((x) => (x === 'me' || x === 'yo' ? me : byName(c.members, x)));
                    return '(' + [none && 'assignee is null', named.length && inList('assignee', named)].filter(Boolean).join(' or ') + ')';
                }
                case 'reporter':
                    params.push(v === 'me' ? me : byName(c.members, v));
                    return 'reporter = ?';
                case 'label':
                case 'etiqueta':
                    return `rid in (select rid from labels where ${inList('label', multi(v).map(norm))})`;
                case 'repo':
                case 'repos':
                case 'repositorio': {
                    const xs = multi(v).map(norm);
                    const none = xs.includes('none') || xs.includes('ninguno');
                    const ids = xs.filter((x) => x !== 'none' && x !== 'ninguno').map((x) => '@' + norm(c.repos.find((r) => norm(r.id) === x || norm(r.name) === x)?.id ?? x));
                    const parts = [
                        ...(ids.length ? [`rid in (select rid from labels where ${inList('label', ids)})`] : []),
                        ...(none ? ["rid not in (select rid from labels where label >= '@' and label < 'A')"] : []),
                    ];
                    return '(' + (parts.join(' or ') || '0') + ')';
                }
                case 'sprint': {
                    const parts = multi(v).map((x) => {
                        if (x === 'none' || x === 'backlog')
                            return 'sprint is null';
                        if (x === 'active' || x === 'activo') {
                            return active.length ? inList('sprint', active) : '0';
                        }
                        params.push(sprints.find((s) => s.id === x || norm(s.name) === norm(x))?.id ?? x);
                        return 'sprint = ?';
                    });
                    return '(' + (parts.join(' or ') || '0') + ')';
                }
                case 'epic':
                case 'parent': {
                    const parts = multi(v).map((x) => {
                        if (x === 'none')
                            return 'parent is null';
                        params.push(x.toUpperCase());
                        return 'parent = ?';
                    });
                    return '(' + (parts.join(' or ') || '0') + ')';
                }
                case 'is':
                    switch (v) {
                        case 'open':
                        case 'abierta':
                            return inList('status', open);
                        case 'done':
                        case 'hecha':
                            return inList('status', cat('done'));
                        case 'doing':
                            return inList('status', cat('doing'));
                        case 'overdue':
                        case 'vencida':
                            params.push(today);
                            return `(due is not null and due < ? and ${inList('status', open)})`;
                        case 'blocked':
                        case 'bloqueada':
                            return `id in (select l.target from links l join issues s on s.rid = l.rid where l.type = 'blocks' and ${inList('s.status', open)})`;
                        case 'unassigned':
                            return 'assignee is null';
                        case 'epic':
                            return inList('type', c.types.filter((x) => x.kind === 'epic').map((x) => x.id));
                        case 'private':
                        case 'privada':
                            return `not (${VISIBLE})`;
                        case 'estimated':
                            return 'points is not null';
                    }
                    return '0';
                case 'due':
                case 'start': {
                    const d = dateOf(v);
                    if (!d)
                        return '0';
                    params.push(d);
                    return `(${t.key} is not null and ${t.key} ${ops[t.op] ?? '='} ?)`;
                }
                case 'updated':
                case 'created':
                case 'resolved': {
                    const d = dateOf(v);
                    if (!d)
                        return '0';
                    params.push(d);
                    return `(${t.key} is not null and substr(${t.key}, 1, 10) ${ops[t.op] ?? '='} ?)`;
                }
                case 'points':
                    params.push(Number(v));
                    return `(points is not null and points ${ops[t.op] ?? '='} ?)`;
                default: {
                    const f = fieldByKey(c.fields, t.key);
                    if (f) {
                        // Comparación en JS (listas, personas, sí/no, > <…), la misma que sin índice.
                        if (!this.fieldFn) {
                            params.push('$.' + JSON.stringify(f.id), norm(v));
                            return `lower(coalesce(json_extract(fields, ?), '')) = ?`;
                        }
                        params.push(f.id, t.op, v);
                        return `neco_field(fields, ?, ?, ?)`;
                    }
                    return fts(t.key + ' ' + v);
                }
            }
        };
        for (const t of terms) {
            const sql = one(t);
            conds.push(t.neg ? `not coalesce((${sql}), 0)` : sql);
        }
        if (this.project.hidePrivate)
            conds.push(VISIBLE);
        return { where: conds.length ? conds.join(' and ') : '1', params };
    }
    orderBy(sort = 'rank', order) {
        const c = this.project.config();
        const caseOf = (col, list) => `case ${col} ${list.map((x, k) => `when '${x.id.replace(/'/g, "''")}' then ${k}`).join(' ')} else 999 end`;
        const dir = order === 'desc' ? 'desc' : order === 'asc' ? 'asc' : undefined;
        switch (sort) {
            case 'updated':
            case 'created':
            case 'resolved':
                return `${sort} ${dir ?? 'desc'}, num desc`;
            case 'due':
            case 'start':
                return `${sort} is null, ${sort} ${dir ?? 'asc'}, rank`;
            case 'priority':
                return `${caseOf('priority', c.priorities)} ${dir ?? 'asc'}, rank`;
            case 'status':
                return `${caseOf('status', c.statuses)} ${dir ?? 'asc'}, rank`;
            case 'id':
            case 'key':
                return `num ${dir ?? 'desc'}`;
            case 'title':
                return `title collate nocase ${dir ?? 'asc'}`;
            case 'points':
                return `points is null, points ${dir ?? 'desc'}, rank`;
            case 'assignee':
                return `assignee is null, assignee ${dir ?? 'asc'}, rank`;
            default:
                return `rank ${dir ?? 'asc'}, num`;
        }
    }
    /** Consulta paginada: total y la página pedida. */
    /** Comentarios que contienen el texto (todas las palabras, la última como prefijo), los más recientes primero. */
    searchComments(text, limit = 30) {
        const toks = norm(text)
            .split(/[^\p{L}\p{N}-]+/u)
            .filter(Boolean);
        if (!toks.length)
            return { total: 0, items: [] };
        const match = toks.map((t) => `"${t.replace(/"/g, '')}"*`).join(' AND ');
        const total = Number(this.db.prepare(`select count(*) n from cfts join cmts c on c.cid = cfts.rowid where cfts match ?${this.only('c.issue')}`).get(match).n);
        const rows = this.db
            .prepare(`select c.issue, c.id, c.author, c.created, c.body, i.title
         from cfts join cmts c on c.cid = cfts.rowid join issues i on i.id = c.issue
         where cfts match ?${this.only('c.issue')} order by c.created desc limit ?`)
            .all(match, limit);
        return { total, items: rows.map((r) => ({ issue: r.issue, title: r.title, id: r.id, author: r.author, created: r.created, snippet: snippet(r.body, toks) })) };
    }
    query(o = {}) {
        const { where, params } = this.compile(o.q ?? '');
        const limit = Math.min(Math.max(o.limit ?? 100, 0), 5000);
        const offset = Math.max(o.offset ?? 0, 0);
        // Contar cientos de miles de coincidencias cuesta más que traerlas: por encima del tope basta con «10.000+».
        const cap = o.exact ? 0 : Math.max(CAP, offset + limit + 1);
        const n = Number(this.db.prepare(cap ? `select count(*) n from (select 1 from issues where ${where} limit ${cap})` : `select count(*) n from issues where ${where}`).get(...params).n);
        const capped = !!cap && n >= cap;
        const total = n;
        // Si coinciden muchísimas, recorrer en el orden pedido y parar al llenar la página es mucho más rápido que
        // ordenarlas todas (SQLite no lo intuye por sí solo).
        const sort = o.sort ?? 'rank';
        const hint = capped && !o.order ? { rank: ' indexed by i_rank_num', updated: ' indexed by i_updated_num' }[sort] ?? '' : '';
        const rows = limit ? this.db.prepare(`select * from issues${hint} where ${where} order by ${this.orderBy(o.sort, o.order)} limit ? offset ?`).all(...params, limit, offset) : [];
        return { total, capped: capped || undefined, items: this.markBlocked(rows.map((r) => this.lite(r))), indexing: this.building || undefined };
    }
    /** Recuentos agrupados por un campo (status, assignee, sprint, type, priority, parent) para la consulta. */
    counts(q, by, withPoints = false) {
        const col = { status: 'status', assignee: 'assignee', sprint: 'sprint', type: 'type', priority: 'priority', parent: 'parent', epic: 'parent' }[by];
        if (!col)
            throw new Error('Agrupación desconocida: ' + by);
        const { where, params } = this.compile(q);
        // Sin puntos, el recuento sale solo del índice del campo (no lee las filas).
        const extra = col === 'parent' ? ' and parent is not null' : '';
        const rows = this.db.prepare(`select ${col} k, count(*) n${withPoints ? ', sum(coalesce(points, 0)) p' : ''} from issues where ${where}${extra} group by ${col}`).all(...params);
        return Object.fromEntries(rows.map((r) => [r.k ?? '', { count: Number(r.n), points: Number(r.p ?? 0) }]));
    }
    /** Actividad reciente de todas las issues (lo más nuevo primero). */
    activity(limit = 200, issue, boards = []) {
        const scope = boards.length ? this.compile('board:' + boards.join(',')) : null;
        const where = (issue ? 'where issue = ?' : scope ? `where issue in (select id from issues where ${scope.where})` : 'where 1') + this.only('issue');
        const params = issue ? [issue] : scope?.params ?? [];
        const rows = this.db.prepare(`select * from history ${where} order by at desc, hid desc limit ?`).all(...params, limit);
        return rows.map((r) => {
            const e = { at: r.at, by: r.by, field: r.field, issue: r.issue };
            if (r.frm !== null)
                e.from = JSON.parse(r.frm);
            if (r.too !== null)
                e.to = JSON.parse(r.too);
            if (r.agent)
                e.agent = r.agent;
            if (r.fr)
                e.for = r.fr;
            return e;
        });
    }
    /** Cambios de un campo desde una fecha (para reconstruir el pasado en los informes). */
    changesSince(field, since) {
        return this.db.prepare('select issue, at, frm, too from history where field = ? and at >= ? order by at').all(field, since).map((r) => ({
            issue: r.issue,
            at: r.at,
            from: r.frm === null ? undefined : JSON.parse(r.frm),
            to: r.too === null ? undefined : JSON.parse(r.too),
        }));
    }
}
/** Condición de lo que ve todo el mundo (ver boards.ts). */
const VISIBLE = `id not like '${PRIVATE_KEY}-%'`;
const tick = () => new Promise((r) => setImmediate(r));
/** Fecha de modificación más reciente de la carpeta de una issue y sus subcarpetas (comentarios, adjuntos). */
function dirMtime(dir) {
    let m = 0;
    for (const d of [dir, path.join(dir, 'comments'), path.join(dir, 'attachments')]) {
        const s = fs.statSync(d, { throwIfNoEntry: false });
        if (s && s.mtimeMs > m)
            m = s.mtimeMs;
    }
    return m;
}
/** .neco/ guarda datos locales de este equipo (índice, credenciales): nunca debe ir al repositorio. */
export function ensureIgnored(root) {
    const f = path.join(root, '.gitignore');
    try {
        const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
        if (!/^\/?\.neco\/?$/m.test(cur)) {
            fs.writeFileSync(f, cur + (cur && !cur.endsWith('\n') ? '\n' : '') + '.neco/\n');
            // Es un cambio que hace la app: se guarda también como commit (si la carpeta es un repositorio).
            journalFor(root).add(['.gitignore'], { type: 'chore', scope: 'config', subject: 'ignorar .neco/ (índice y credenciales locales)' });
        }
    }
    catch { }
}
