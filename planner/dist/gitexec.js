import { execFile } from 'node:child_process';
/** Ejecuta git en una carpeta y devuelve su salida; el error lleva el mensaje de git. */
export function git(cwd, args, timeout = 60_000, extraEnv = {}) {
    return new Promise((resolve, reject) => execFile('git', args, { cwd, timeout, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', ...extraEnv }, windowsHide: true }, (err, stdout, stderr) => err ? reject(Object.assign(new Error((stderr || err.message).trim()), { code: err.code })) : resolve(stdout)));
}
