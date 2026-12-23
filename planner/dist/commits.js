import fs from 'node:fs';
import path from 'node:path';
import { git } from './gitexec.js';
const MAX_SUBJECT = 72;
export const clip = (s, n) => {
    const t = s.replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, Math.max(1, n - 1)).trimEnd() + '…' : t;
};
/** Las líneas del mensaje, de la cabecera a los trailers (cada elemento es un párrafo). */
export function formatCommit(c) {
    const head = `${c.type}${c.scope ? `(${c.scope})` : ''}: `;
    const out = [head + clip(c.subject, Math.max(20, MAX_SUBJECT - head.length))];
    if (c.body?.trim())
        out.push(c.body.trim());
    const trailers = [c.by && `Neco-By: ${c.by}`, c.agent && `Neco-Agent: ${c.agent}`].filter(Boolean);
    if (trailers.length)
        out.push(trailers.join('\n'));
    return out;
}
/** Interpreta la primera línea de un commit (para mostrar el tipo y el ámbito en el historial). */
export function parseCommit(subject) {
    const m = /^(\w+)(?:\(([^)]+)\))?(!)?: (.+)$/.exec(subject);
    return m ? { type: m[1], scope: m[2], breaking: !!m[3], subject: m[4] } : undefined;
}
/** Cola de commits de un proyecto: se ejecutan de uno en uno y sin bloquear a quien escribe. */
export class Journal {
    root;
    chain = Promise.resolve();
    repo;
    identity;
    errors = [];
    pending = 0;
    constructor(root) {
        this.root = root;
    }
    /** Añade un commit a la cola. `paths` son rutas absolutas o relativas a la carpeta del proyecto. */
    add(paths, commit) {
        const rel = [...new Set(paths.map((p) => path.relative(this.root, path.resolve(this.root, p)).split(path.sep).join('/')))].filter((p) => p && !p.startsWith('..') && !p.startsWith('.neco/') && !path.isAbsolute(p));
        if (!rel.length)
            return;
        this.pending++;
        this.chain = this.chain
            .then(() => this.run({ paths: rel, commit }))
            .catch((e) => {
            const msg = e.message.split('\n')[0];
            if (!this.errors.includes(msg))
                this.errors.push(msg);
        })
            .finally(() => {
            this.pending--;
        });
    }
    flush() {
        return this.chain;
    }
    async inRepo() {
        const t = Date.now();
        // Si no es un repositorio, se vuelve a mirar de vez en cuando (por si se hace `git init` después).
        if (this.repo && (this.repo.ok || t - this.repo.at < 15_000))
            return this.repo.ok;
        const ok = await git(this.root, ['rev-parse', '--is-inside-work-tree']).then((o) => o.trim() === 'true', () => false);
        this.repo = { ok, at: t };
        return ok;
    }
    /** Si git no tiene identidad configurada, firma como la persona del proyecto en vez de fallar. */
    async ids(commit) {
        if (this.identity)
            return this.identity;
        const has = async (k) => (await git(this.root, ['config', k]).catch(() => '')).trim();
        const env = {};
        if (!(await has('user.email')) || !(await has('user.name'))) {
            const name = commit.by || 'Necodemicon';
            Object.assign(env, { GIT_AUTHOR_NAME: name, GIT_COMMITTER_NAME: name, GIT_AUTHOR_EMAIL: `${name.toLowerCase().replace(/\W+/g, '.')}@necodemicon.local`, GIT_COMMITTER_EMAIL: `${name.toLowerCase().replace(/\W+/g, '.')}@necodemicon.local` });
        }
        return (this.identity = env);
    }
    async run({ paths, commit }) {
        if (!(await this.inRepo()))
            return;
        const here = (p) => fs.existsSync(path.join(this.root, p));
        const present = paths.filter(here);
        const gone = paths.filter((p) => !here(p));
        // Solo se prepara lo que ha tocado esta acción: lo que la persona tenga a medias en otros archivos no se mezcla.
        if (present.length)
            await git(this.root, ['add', '-A', '--', ...present]).catch(() => this.addOneByOne(present));
        if (gone.length)
            await git(this.root, ['rm', '-r', '-q', '--cached', '--ignore-unmatch', '--', ...gone]).catch(() => { });
        const staged = (await git(this.root, ['diff', '--cached', '--name-only', '--relative', '-z', '--', ...paths])).split('\0').filter(Boolean);
        if (!staged.length)
            return;
        const msg = formatCommit(commit).flatMap((p) => ['-m', p]);
        // --no-verify: los hooks de la persona (lint, tests…) no deben ejecutarse en cada arrastre de una tarjeta.
        await git(this.root, ['commit', '-q', '--no-verify', ...msg, '--', ...staged], 30_000, await this.ids(commit));
    }
    async addOneByOne(paths) {
        for (const p of paths)
            await git(this.root, ['add', '-A', '--', p]).catch(() => { });
    }
}
const journals = new Map();
export function journalFor(root) {
    const k = path.resolve(root);
    let j = journals.get(k);
    if (!j)
        journals.set(k, (j = new Journal(k)));
    return j;
}
/** Espera a que terminen los commits pendientes (de todos los proyectos, o de uno) y devuelve los errores nuevos. */
export async function flushCommits(root) {
    const js = root ? [journalFor(root)] : [...journals.values()];
    await Promise.all(js.map((j) => j.flush()));
    return js.flatMap((j) => j.errors.splice(0));
}
