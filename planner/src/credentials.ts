import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { journalFor } from './commits.js'

/**
 * Credenciales de Git de un proyecto, al estilo de IntelliJ: se piden una vez y se recuerdan.
 *
 * - Se guardan en `.neco/credentials.json` (la carpeta .neco/ está en .gitignore, así que nunca se suben).
 * - Van cifradas con AES-256-GCM con una clave aleatoria de este usuario y este equipo
 *   (`~/.necodemicon/secret.key`): copiar la carpeta del proyecto a otro equipo no copia el acceso.
 * - Git las recibe mediante GIT_ASKPASS / SSH_ASKPASS, sin escribirlas en la URL del remoto ni en la configuración.
 */

export type Credentials = {
  /** Remotos https://: usuario y token (o contraseña). */
  https?: { username: string; token: string }
  /** Remotos SSH: contraseña de la clave y, opcionalmente, qué clave usar. */
  ssh?: { passphrase?: string; key?: string }
  saved?: string
}

export type CredentialsInfo = {
  https?: { username: string }
  ssh?: { key?: string; passphrase: boolean }
  saved?: string
}

const home = () => process.env.NECO_HOME ?? path.join(os.homedir(), '.necodemicon')
const file = (root: string) => path.join(root, '.neco', 'credentials.json')

function secret(): Buffer {
  const f = path.join(home(), 'secret.key')
  try {
    const b = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64')
    if (b.length === 32) return b
  } catch {}
  const b = crypto.randomBytes(32)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, b.toString('base64') + '\n', { mode: 0o600 })
  return b
}

export function loadCredentials(root: string): Credentials | undefined {
  try {
    const box = JSON.parse(fs.readFileSync(file(root), 'utf8')) as { v: number; iv: string; tag: string; data: string }
    const d = crypto.createDecipheriv('aes-256-gcm', secret(), Buffer.from(box.iv, 'base64'))
    d.setAuthTag(Buffer.from(box.tag, 'base64'))
    return JSON.parse(Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]).toString('utf8')) as Credentials
  } catch {
    // No hay, o se cifraron en otro equipo: como si no hubiera.
    return undefined
  }
}

export function saveCredentials(root: string, patch: Credentials): CredentialsInfo {
  const now = loadCredentials(root) ?? {}
  const next: Credentials = { ...now, ...patch, saved: new Date().toISOString() }
  if (next.https && !next.https.token) delete next.https
  if (next.ssh && !next.ssh.passphrase && !next.ssh.key) delete next.ssh
  if (!next.https && !next.ssh) return forgetCredentials(root)
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', secret(), iv)
  const data = Buffer.concat([c.update(JSON.stringify(next), 'utf8'), c.final()])
  const f = file(root)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  ensureIgnored(root)
  fs.writeFileSync(f, JSON.stringify({ v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }) + '\n', { mode: 0o600 })
  return credentialsInfo(root)
}

export function forgetCredentials(root: string, kind?: 'https' | 'ssh'): CredentialsInfo {
  if (kind) {
    const now = loadCredentials(root)
    if (now) {
      delete now[kind]
      fs.rmSync(file(root), { force: true })
      if (now.https || now.ssh) return saveCredentials(root, now)
    }
  }
  fs.rmSync(file(root), { force: true })
  return credentialsInfo(root)
}

/** Lo que se puede enseñar (nunca el token ni la contraseña). */
export function credentialsInfo(root: string): CredentialsInfo {
  const c = loadCredentials(root)
  return {
    https: c?.https ? { username: c.https.username } : undefined,
    ssh: c?.ssh ? { key: c.ssh.key, passphrase: !!c.ssh.passphrase } : undefined,
    saved: c?.saved,
  }
}

function ensureIgnored(root: string) {
  const g = path.join(root, '.gitignore')
  let s = ''
  try {
    s = fs.readFileSync(g, 'utf8')
  } catch {}
  if (!/^\/?\.neco\/?\s*$/m.test(s)) {
    fs.writeFileSync(g, s + (s && !s.endsWith('\n') ? '\n' : '') + '.neco/\n')
    journalFor(root).add(['.gitignore'], { type: 'chore', scope: 'config', subject: 'ignorar .neco/ (índice y credenciales locales)' })
  }
}

/** Programa que Git y SSH ejecutan para pedir usuario, token o contraseña: responde con lo guardado. */
function askpass(): string {
  const dir = home()
  const js = path.join(dir, 'askpass.cjs')
  const sh = path.join(dir, 'askpass.sh')
  const jsCode = `const p = (process.argv[2] || '').toLowerCase()
const e = process.env
process.stdout.write((/passphrase|enter pin/.test(p) ? e.NECO_ASK_SSH : /^username/.test(p) ? e.NECO_ASK_USER : /^password/.test(p) ? e.NECO_ASK_PASS : '') || '')
process.stdout.write('\\n')
`
  const shCode = `#!/bin/sh\nexec "$NECO_ASK_NODE" "$NECO_ASK_JS" "$@"\n`
  fs.mkdirSync(dir, { recursive: true })
  for (const [f, code] of [
    [js, jsCode],
    [sh, shCode],
  ] as const)
    if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== code) fs.writeFileSync(f, code, { mode: 0o700 })
  return sh
}

const shq = (s: string) => "'" + s.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'"

/**
 * Variables de entorno y opciones para que Git use las credenciales guardadas. Sin credenciales, SSH funciona en
 * modo no interactivo (falla rápido en vez de quedarse esperando una contraseña que nadie va a escribir).
 */
export function gitAuth(root: string, sshBase: string): { env: Record<string, string>; config: string[] } {
  const c = loadCredentials(root)
  const env: Record<string, string> = { GIT_TERMINAL_PROMPT: '0' }
  const config: string[] = []
  // accept-new: la primera vez acepta la huella del servidor (como hace GitHub Desktop); si luego cambia, falla.
  let ssh = sshBase + ' -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new'
  if (c?.https || c?.ssh?.passphrase) {
    const sh = askpass()
    Object.assign(env, { NECO_ASK_NODE: process.execPath, NECO_ASK_JS: path.join(path.dirname(sh), 'askpass.cjs') })
    if (c.https) {
      Object.assign(env, { GIT_ASKPASS: sh, NECO_ASK_USER: c.https.username, NECO_ASK_PASS: c.https.token })
      // Que no se adelante el gestor de credenciales del sistema con sus propias ventanas.
      config.push('-c', 'credential.helper=')
    }
    if (c.ssh?.passphrase) {
      Object.assign(env, { SSH_ASKPASS: sh, SSH_ASKPASS_REQUIRE: 'force', DISPLAY: process.env.DISPLAY ?? ':0', NECO_ASK_SSH: c.ssh.passphrase })
      ssh += ' -o NumberOfPasswordPrompts=1'
    } else ssh += ' -o BatchMode=yes'
  } else ssh += ' -o BatchMode=yes'
  if (c?.ssh?.key) ssh += ' -i ' + shq(c.ssh.key) + ' -o IdentitiesOnly=yes'
  env.GIT_SSH_COMMAND = ssh
  return { env, config }
}

/** ¿Este error de Git es de autenticación? Devuelve qué hay que pedir. */
export function authProblem(message: string, remote?: string): { kind: 'https' | 'ssh'; host?: string } | undefined {
  const auth =
    /permission denied \(publickey|authentication failed|could not read (username|password)|terminal prompts disabled|invalid username or password|bad passphrase|incorrect passphrase|repository not found|returned error: 40[13]|access denied|host key verification failed|no such identity|load key .*: (invalid format|incorrect passphrase)/i
  if (!auth.test(message)) return undefined
  const url = remote ?? ''
  const kind = /^https?:\/\//i.test(url) ? 'https' : 'ssh'
  const host = /^https?:\/\/(?:[^@/]+@)?([^/:]+)/i.exec(url)?.[1] ?? /^(?:ssh:\/\/)?(?:[^@]+@)?([^/:]+)/.exec(url)?.[1]
  return { kind, host }
}
