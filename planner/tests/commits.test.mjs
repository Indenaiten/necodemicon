import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { initProject, Project } from '../dist/store.js'
import { flushCommits } from '../dist/commits.js'
import { forgetFetch, gitAction } from '../dist/git.js'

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

test('checklist de una issue: se guarda legible y cada cambio tiene su commit', async (t) => {
  const root = repo(t)
  const p = new Project(root, 'Ana').enableCommits()
  const i = p.create({ title: 'Con tareas', tasks: ['Diseñar', '[x] Pensar'] })
  await flushCommits(root)
  assert.deepEqual(i.tasks, [
    { text: 'Diseñar', done: false },
    { text: 'Pensar', done: true },
  ])
  const raw = fs.readFileSync(path.join(root, 'issues', i.id + '.md'), 'utf8')
  assert.match(raw, /tasks:\n\s+- "?\[ \] Diseñar"?\n\s+- "?\[x\] Pensar"?/)
  p.update(i.id, { tasks: [{ text: 'Diseñar', done: true }, { text: 'Pensar', done: true }] })
  await flushCommits(root)
  assert.match(subjects(root)[0], /^chore\(.+\): marcar «Diseñar» en el checklist/)
  p.update(i.id, { tasks: [{ text: 'Diseñar', done: true }, { text: 'Pensar', done: true }, { text: 'Probar', done: false }] })
  await flushCommits(root)
  assert.match(subjects(root)[0], /añadir «Probar» al checklist/)
  assert.deepEqual(new Project(root, 'Ana').issue(i.id).tasks.map((x) => x.done), [true, true, false])
  assert.throws(() => p.update(i.id, { tasks: 'no' }), /lista/)
})

test('nombre por defecto de los sprints: SPRINT-n o el código configurado', (t) => {
  const root = repo(t)
  const p = new Project(root, 'Ana')
  assert.equal(p.createSprint().name, 'SPRINT-1')
  p.saveConfig({ ...p.config(), sprintPrefix: 'SP' })
  assert.equal(p.createSprint().name, 'SP-2')
  assert.equal(p.createSprint({ name: 'Mío' }).name, 'Mío')
  assert.throws(() => p.saveConfig({ ...p.config(), sprintPrefix: 'con espacios' }), /código de los sprints/)
})

test('vínculos como en Jira: causa / causada por y demás tipos', async () => {
  const { findLinkType, linkLabel, inverseLink } = await import('../dist/links.js')
  assert.equal(findLinkType('causa'), 'causes')
  assert.equal(findLinkType('Implementa'), 'implements')
  assert.equal(linkLabel(inverseLink('causes')), 'causada por')
  assert.equal(linkLabel('blocked-by'), 'bloqueada por')
})

test('un vínculo «causa» se ve como «causada por» en la otra issue', (t) => {
  const root = repo(t)
  const p = new Project(root, 'Ana')
  const a = p.create({ title: 'Fallo en producción' })
  const b = p.create({ title: 'Despliegue con error' })
  p.update(b.id, { links: [{ type: 'causes', id: a.id }] })
  assert.deepEqual(p.detail(a.id).linked.map((l) => l.type), ['causes-by'])
  assert.throws(() => p.update(b.id, { links: [{ type: 'rompe', id: a.id }] }), /vínculo inválido/)
})

test('avisos personalizados: se validan y se guardan en la configuración', (t) => {
  const root = repo(t)
  const p = new Project(root, 'Ana')
  p.saveConfig({ ...p.config(), callouts: [{ id: 'idea', emoji: '💡', label: 'Idea', color: '#22aa66' }] })
  assert.equal(new Project(root, 'Ana').config().callouts[0].label, 'Idea')
  assert.throws(() => p.saveConfig({ ...p.config(), callouts: [{ id: 'a', emoji: '💡', label: 'A', color: '#111111' }, { id: 'b', emoji: '💡', label: 'B', color: '#222222' }] }), /mismo emoji/)
})

test('recibir automáticamente: trae lo nuevo del remoto y, si choca, no toca nada', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-pull-'))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  const bare = path.join(d, 'remote.git')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare])
  const a = initProject(path.join(d, 'a'), { name: 'Demo', user: 'Ana' })
  sh(a, 'init', '-q', '-b', 'main')
  sh(a, 'config', 'user.name', 'Ana'); sh(a, 'config', 'user.email', 'a@x.io')
  sh(a, 'add', '-A'); sh(a, 'commit', '-qm', 'base')
  sh(a, 'remote', 'add', 'origin', bare); sh(a, 'push', '-q', '-u', 'origin', 'main')
  const b = path.join(d, 'b')
  execFileSync('git', ['clone', '-q', bare, b])
  sh(b, 'config', 'user.name', 'Bea'); sh(b, 'config', 'user.email', 'b@x.io')
  // Nada nuevo todavía
  assert.equal((await gitAction(a, 'autopull')).pulled, 0)
  // Bea crea una issue y la sube
  const pb = new Project(b, 'Bea').enableCommits()
  const i = pb.create({ title: 'Hecha por Bea' })
  await flushCommits(b)
  sh(b, 'push', '-q')
  forgetFetch(a)
  const r = await gitAction(a, 'autopull')
  assert.equal(r.pulled, 1)
  assert.equal(new Project(a, 'Ana').issue(i.id).title, 'Hecha por Bea')
  // Choque: las dos cambian el título de la misma issue
  const pa = new Project(a, 'Ana').enableCommits()
  pa.update(i.id, { title: 'Título de Ana' })
  await flushCommits(a)
  pb.update(i.id, { title: 'Título de Bea' })
  await flushCommits(b)
  sh(b, 'push', '-q')
  const before = sh(a, 'rev-parse', 'HEAD')
  forgetFetch(a) // el fetch se limita a uno cada 30 s por carpeta
  const c = await gitAction(a, 'autopull')
  assert.equal(c.conflict, true)
  assert.equal(sh(a, 'rev-parse', 'HEAD'), before)
  assert.equal(new Project(a, 'Ana').issue(i.id).title, 'Título de Ana')
  assert.equal(sh(a, 'status', '--porcelain'), '')
})
