import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { initProject, Project } from '../dist/store.js'
import { flushCommits } from '../dist/commits.js'
import { gitAction } from '../dist/git.js'

const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim()
function repo(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-c-'))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  const root = initProject(path.join(d, 'p'), { name: 'Demo', user: 'Ana' })
  sh(root, 'init', '-q')
  sh(root, 'config', 'user.name', 'Ana'); sh(root, 'config', 'user.email', 'a@x.io')
  sh(root, 'add', '-A'); sh(root, 'commit', '-qm', 'base')
  return root
}
const subjects = (root) => sh(root, 'log', '--format=%s').split('\n')

test('cada acción de escritura hace su propio commit Conventional', async (t) => {
  const root = repo(t)
  const p = new Project(root, 'Ana').enableCommits()
  const i = p.create({ title: 'Primera' })
  await flushCommits(root)
  p.update(i.id, { title: 'Primera bis' })
  await flushCommits(root)
  p.addComment(i.id, 'Hola')
  await flushCommits(root)
  const s = subjects(root)
  assert.match(s[0], /^docs\(.+\): /)
  assert.match(s[1], /^docs\(.+\): /)
  assert.match(s[2], /^feat\(.+\): /)
  assert.equal(sh(root, 'status', '--porcelain', '--', 'issues'), '')
})

test('el agente deja el trailer Neco-Agent y no arrastra cambios ajenos', async (t) => {
  const root = repo(t)
  fs.writeFileSync(path.join(root, 'ajeno.txt'), 'x')
  sh(root, 'add', 'ajeno.txt')
  const p = new Project(root, 'Ana').enableCommits().asAgent('bot')
  p.create({ title: 'Del agente' })
  await flushCommits(root)
  assert.match(sh(root, 'log', '-1', '--format=%B'), /Neco-Agent: bot/)
  assert.ok(!sh(root, 'show', '--name-only', '--format=', 'HEAD').includes('ajeno.txt'))
  assert.match(sh(root, 'status', '--porcelain'), /A\s+ajeno\.txt/)
})

test('con autoCommit desactivado, Sync commitea lo pendiente', async (t) => {
  const root = repo(t)
  const p = new Project(root, 'Ana').enableCommits()
  p.saveConfig({ ...p.config(), git: { autoCommit: false } })
  await flushCommits(root)
  const before = sh(root, 'rev-list', '--count', 'HEAD')
  p.create({ title: 'Sin commit' })
  await flushCommits(root)
  assert.equal(sh(root, 'rev-list', '--count', 'HEAD'), before)
  await gitAction(root, 'sync', { commitPending: true }).catch(() => {})
  assert.equal(Number(sh(root, 'rev-list', '--count', 'HEAD')), Number(before) + 1)
})
