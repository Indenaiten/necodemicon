import { fail } from './config.js';
import { flushCommits } from './commits.js';
import { authProblem, gitAuth } from './credentials.js';
import { git } from './gitexec.js';
/** Integración ligera con Git: estado, pull y push de la carpeta del proyecto (los commits los hace cada acción de escritura: ver commits.ts). */
const sshBase = new Map();
/** El ssh que usaría Git (respeta GIT_SSH_COMMAND y core.sshCommand, p. ej. el OpenSSH de Windows). */
async function sshCommand(root) {
    if (process.env.GIT_SSH_COMMAND)
        return process.env.GIT_SSH_COMMAND;
    let s = sshBase.get(root);
    if (s === undefined) {
        s = (await git(root, ['config', '--get', 'core.sshCommand']).catch(() => '')).trim() || 'ssh';
        if (/^[A-Za-z]:\\\S*$/.test(s))
            s = s.replace(/\\/g, '/');
        sshBase.set(root, s);
    }
    return s;
}
/**
 * Comando de Git que habla con el remoto: usa las credenciales guardadas y, si falla por autenticación, lanza un
 * error 401 que indica qué pedir (token o contraseña de la clave SSH).
 */
async function gitRemote(root, args, timeout, remote) {
    const a = gitAuth(root, await sshCommand(root));
    try {
        return await git(root, [...a.config, ...args], timeout, a.env);
    }
    catch (e) {
        const need = authProblem(e.message, remote);
        if (need)
            fail(401, e.message, {
                auth: need.kind,
                host: need.host,
                remote,
            });
        throw e;
    }
}
export async function gitStatus(root) {
    try {
        const top = (await git(root, ['rev-parse', '--show-toplevel'])).trim();
        void top;
    }
    catch (e) {
        if (e.code === 'ENOENT')
            return { repo: false, ahead: 0, behind: 0, changes: [] };
        return { repo: false, ahead: 0, behind: 0, changes: [] };
    }
    const out = await git(root, ['status', '--porcelain=v1', '-b', '-uall', '--', '.']);
    const lines = out.split('\n').filter(Boolean);
    const head = lines[0]?.startsWith('## ') ? lines.shift().slice(3) : '';
    const m = /^(.+?)(?:\.\.\.(\S+))?(?: \[(?:ahead (\d+))?(?:, )?(?:behind (\d+))?\])?$/.exec(head);
    let remote;
    try {
        remote = (await git(root, ['remote', 'get-url', 'origin'])).trim() || undefined;
    }
    catch { }
    return {
        repo: true,
        branch: m?.[1]?.replace(/^No commits yet on /, ''),
        upstream: m?.[2],
        ahead: Number(m?.[3] ?? 0),
        behind: Number(m?.[4] ?? 0),
        changes: lines.map((l) => ({ state: l.slice(0, 2).trim() || '?', path: l.slice(3).replace(/^"|"$/g, '') })),
        remote,
    };
}
const lastFetch = new Map();
/** Olvida cuándo fue el último fetch de una carpeta (pruebas). */
export const forgetFetch = (root) => void lastFetch.delete(root);
/** Trae las novedades del remoto sin tocar el árbol de trabajo. Como mucho una vez cada 30 s por carpeta. */
async function fetchRemote(root, remote) {
    const f = lastFetch.get(root) ?? { at: 0 };
    lastFetch.set(root, f);
    if (f.run)
        return f.run;
    if (Date.now() - f.at < 30_000)
        return;
    f.run = gitRemote(root, ['fetch', '--quiet', '--prune'], 30_000, remote)
        .then(() => void 0)
        .finally(() => {
        f.at = Date.now();
        f.run = undefined;
    });
    return f.run;
}
export async function gitAction(root, action, o = {}) {
    // Los commits de las acciones de la app van en cola: que terminen antes de mirar el estado, hacer pull o cambiar de rama.
    await flushCommits(root);
    const s = await gitStatus(root);
    switch (action) {
        case 'init': {
            if (s.repo)
                fail(409, 'La carpeta ya está en un repositorio Git.');
            await git(root, ['init', '-b', 'main']);
            return { ok: true, output: 'Repositorio creado.' };
        }
        case 'commit': {
            if (!s.repo)
                fail(409, 'La carpeta no está en un repositorio Git.');
            // Para lo editado fuera de la app (a mano o con otra herramienta); lo que hace la app ya se guarda solo, acción a acción.
            const msg = o.message?.trim() || 'chore: guardar cambios hechos fuera de la app';
            await git(root, ['add', '-A', '--', '.']);
            try {
                const out = await git(root, ['commit', '-m', msg]);
                return { ok: true, output: out.trim().split('\n')[0] };
            }
            catch (e) {
                const t = e.message;
                if (/nothing to commit|nothing added/i.test(t))
                    return { ok: true, output: 'No hay cambios que guardar.' };
                if (/Please tell me who you are|user\.email/i.test(t))
                    fail(400, 'Git no sabe quién eres. Configúralo con:\ngit config --global user.name "Tu nombre"\ngit config --global user.email tu@email');
                throw e;
            }
        }
        case 'fetch': {
            if (!s.repo || !s.remote)
                return { ok: true, output: '' };
            await fetchRemote(root, s.remote);
            return { ok: true, output: '' };
        }
        case 'autopull': {
            // Recibir solo (al abrir la app y cada pocos minutos): fetch ligero y, si hay novedades, pull --rebase.
            // No envía nada. Si el rebase choca con algo local, se deshace y se deja para el Sync manual.
            if (!s.repo || !s.remote || !s.upstream)
                return { ok: true, output: '', pulled: 0 };
            await fetchRemote(root, s.remote);
            const now = await gitStatus(root);
            if (!now.behind)
                return { ok: true, output: '', pulled: 0 };
            try {
                await gitRemote(root, ['pull', '--rebase', '--autostash'], 120_000, s.remote);
            }
            catch {
                await git(root, ['rebase', '--abort']).catch(() => { });
                return { ok: true, output: '', pulled: 0, conflict: true };
            }
            return { ok: true, output: '', pulled: now.behind };
        }
        case 'pull': {
            if (!s.repo)
                fail(409, 'La carpeta no está en un repositorio Git.');
            if (!s.upstream)
                fail(409, 'La rama no tiene remoto configurado.');
            const out = await gitRemote(root, ['pull', '--rebase', '--autostash'], 120_000, s.remote);
            return { ok: true, output: out.trim() };
        }
        case 'push': {
            if (!s.repo)
                fail(409, 'La carpeta no está en un repositorio Git.');
            if (!s.remote)
                fail(409, 'No hay remoto «origin». Añádelo en Ajustes → Git.');
            const out = await gitRemote(root, s.upstream ? ['push'] : ['push', '-u', 'origin', 'HEAD'], 120_000, s.remote);
            return { ok: true, output: out.trim() || 'Cambios enviados.' };
        }
        case 'sync': {
            const steps = [];
            // Sync solo sincroniza: los commits los hace cada acción. Salvo que se haya desactivado el guardado automático.
            if (s.changes.length && o.commitPending)
                steps.push((await gitAction(root, 'commit', o)).output);
            if (s.remote)
                await fetchRemote(root, s.remote).catch((e) => {
                    // Si falla por autenticación, mejor pedirla ya que intentar pull/push y fallar igual.
                    if (e.status === 401)
                        throw e;
                });
            if (s.upstream)
                steps.push((await gitAction(root, 'pull')).output);
            if (s.remote)
                steps.push((await gitAction(root, 'push')).output);
            if (!s.remote)
                fail(409, 'No hay remoto «origin», así que no hay nada que sincronizar. Añádelo en Ajustes → Git.' + (s.changes.length ? ` (Hay ${s.changes.length} archivos sin commit: guárdalos con «Guardar».)` : ''));
            return { ok: true, output: steps.filter(Boolean).join('\n') || 'Todo al día.' };
        }
        case 'check':
            return gitCheckAccess(root);
        case 'checkout': {
            if (!s.repo)
                fail(409, 'La carpeta no está en un repositorio Git.');
            const name = o.branch?.trim() ?? '';
            if (!/^[\w./-]+$/.test(name) || name.startsWith('-') || name.includes('..'))
                fail(400, 'Nombre de rama inválido.');
            if (name === s.branch)
                return { ok: true, output: 'Ya estás en ' + name + '.' };
            if (s.changes.length)
                fail(409, 'Tienes archivos sin commit. Guárdalos antes de cambiar de rama.');
            // `git switch rama` crea la rama local siguiendo a origin/rama si solo existe en el remoto.
            await git(root, ['switch', name.replace(/^origin\//, '')]);
            return { ok: true, output: 'Ahora estás en ' + name.replace(/^origin\//, '') + '.' };
        }
        case 'remote': {
            if (!s.repo)
                fail(409, 'La carpeta no está en un repositorio Git.');
            const url = o.remote?.trim();
            if (!url || !/^(https?:\/\/|git@|ssh:\/\/)/.test(url))
                fail(400, 'URL de remoto inválida.');
            await git(root, s.remote ? ['remote', 'set-url', 'origin', url] : ['remote', 'add', 'origin', url]);
            return { ok: true, output: 'Remoto configurado.' };
        }
    }
    return fail(400, 'Acción de Git desconocida.');
}
const issueOf = (f) => /^issues\/([A-Z][A-Z0-9]*-\d+)(?:\.md$|\/)/.exec(f)?.[1];
/** Historial de commits del proyecto (o de unas rutas concretas), con los archivos y las issues que toca cada uno. */
export async function gitLog(root, o = {}) {
    const limit = Math.min(Math.max(o.limit ?? 50, 1), 200);
    let out = '';
    try {
        out = await git(root, [
            'log',
            '-n',
            String(limit),
            '--skip',
            String(Math.max(o.skip ?? 0, 0)),
            '--format=%x1e%H%x09%h%x09%an%x09%ae%x09%aI%x09%s',
            '--name-only',
            '--relative',
            '--',
            ...(o.paths?.length ? o.paths : ['.']),
        ]);
    }
    catch {
        return [];
    }
    return out
        .split('\x1e')
        .filter((b) => b.trim())
        .map((b) => {
        const [head, ...rest] = b.split('\n');
        const [hash, short, author, email, at, ...subject] = head.split('\t');
        const files = rest.map((l) => l.trim()).filter(Boolean);
        return { hash, short, author, email, at, subject: subject.join('\t'), files, issues: [...new Set(files.map(issueOf).filter((x) => !!x))] };
    });
}
/** Cambios de un commit (limitados a unas rutas si se indican), como parche unificado. */
export async function gitShow(root, hash, paths = []) {
    if (!/^[0-9a-f]{4,40}$/i.test(hash))
        fail(400, 'Commit inválido.');
    const out = await git(root, ['show', '--format=', '--patch', '--no-color', '--relative', '--find-renames', hash, '--', ...(paths.length ? paths : ['.'])]);
    const max = 200_000;
    return { patch: out.length > max ? out.slice(0, max) + '\n… (recortado)' : out, truncated: out.length > max };
}
/** Ramas locales y remotas (las remotas solo si no tienen ya una local con el mismo nombre). */
export async function gitBranches(root) {
    try {
        const out = await git(root, ['for-each-ref', '--sort=-committerdate', '--format=%(refname)%09%(refname:short)%09%(committerdate:iso-strict)', 'refs/heads', 'refs/remotes']);
        const local = [];
        const remote = [];
        for (const l of out.split('\n').filter(Boolean)) {
            const [ref, name, at] = l.split('\t');
            if (ref.startsWith('refs/heads/'))
                local.push({ name, at });
            else if (!ref.endsWith('/HEAD') && name.includes('/'))
                remote.push({ name, at });
        }
        const names = new Set(local.map((b) => b.name));
        return { local, remote: remote.filter((r) => !names.has(r.name.replace(/^[^/]+\//, ''))) };
    }
    catch {
        return { local: [], remote: [] };
    }
}
/** Comprueba que las credenciales guardadas sirven, sin traer nada (ls-remote). */
export async function gitCheckAccess(root) {
    const s = await gitStatus(root);
    if (!s.remote)
        fail(409, 'No hay remoto «origin».');
    await gitRemote(root, ['ls-remote', '--heads', 'origin'], 30_000, s.remote);
    return { ok: true, output: 'Acceso correcto a ' + s.remote + '.' };
}
