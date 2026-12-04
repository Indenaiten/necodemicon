import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-cred-'))
process.env.NECO_HOME = path.join(tmp, 'home')
const C = await import('../dist/credentials.js')

test('las credenciales se guardan cifradas, fuera del repo, y se recuperan', () => {
  const root = path.join(tmp, 'p')
  fs.mkdirSync(root)
  C.saveCredentials(root, { https: { username: 'ana', token: 'ghp_supersecreto' } })
  const raw = fs.readFileSync(path.join(root, '.neco', 'credentials.json'), 'utf8')
  assert.ok(!raw.includes('supersecreto'))
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\.neco\/$/m)
  assert.equal(C.loadCredentials(root).https.token, 'ghp_supersecreto')
  assert.deepEqual(C.credentialsInfo(root).https, { username: 'ana' })
  C.saveCredentials(root, { ssh: { passphrase: 'frase' } })
  assert.equal(C.loadCredentials(root).https.username, 'ana')
  C.forgetCredentials(root, 'https')
  assert.equal(C.loadCredentials(root).https, undefined)
  assert.equal(C.loadCredentials(root).ssh.passphrase, 'frase')
  // Con otra clave de equipo no se pueden leer
  fs.writeFileSync(path.join(process.env.NECO_HOME, 'secret.key'), Buffer.alloc(32, 7).toString('base64'))
  assert.equal(C.loadCredentials(root), undefined)
})

test('git recibe el acceso por askpass y reconoce los fallos de autenticación', () => {
  const root = path.join(tmp, 'q')
  fs.mkdirSync(root)
  assert.match(C.gitAuth(root, 'ssh').env.GIT_SSH_COMMAND, /BatchMode=yes/)
  C.saveCredentials(root, { https: { username: 'ana', token: 't' }, ssh: { passphrase: 'f', key: '/k/id' } })
  const a = C.gitAuth(root, 'ssh')
  assert.ok(a.env.GIT_ASKPASS && a.env.SSH_ASKPASS)
  assert.equal(a.env.NECO_ASK_PASS, 't')
  assert.match(a.env.GIT_SSH_COMMAND, /-i '\/k\/id'/)
  assert.deepEqual(a.config, ['-c', 'credential.helper='])
  assert.deepEqual(C.authProblem('git@github.com: Permission denied (publickey).', 'git@github.com:a/b.git'), { kind: 'ssh', host: 'github.com' })
  assert.deepEqual(C.authProblem("fatal: Authentication failed for 'https://github.com/a/b.git/'", 'https://github.com/a/b.git'), { kind: 'https', host: 'github.com' })
  assert.equal(C.authProblem('error: failed to push some refs', 'https://github.com/a/b.git'), undefined)
})
