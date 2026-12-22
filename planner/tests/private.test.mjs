import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { initProject, Project } from '../dist/store.js'
import { flushCommits } from '../dist/commits.js'

const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim()
function board(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-priv-'))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  fs.mkdirSync(path.join(d, '.necodemicon'))
  const root = initProject(path.join(d, 'planner'), { name: 'Demo', user: 'Ana' })
  sh(root, 'init', '-q'); sh(root, 'config', 'user.name', 'Ana'); sh(root, 'config', 'user.email', 'a@x.io')
  sh(root, 'add', '-A'); sh(root, 'commit', '-qm', 'base')
  return { d, root }
}

test('un ticket privado se guarda fuera del tablero, no se versiona y no lo ve un agente', async (t) => {
  const { d, root } = board(t)
  const p = new Project(root, 'Ana').enableCommits()
  await p.ready()
  const open = p.create({ title: 'Del equipo' })
  const mine = p.create({ title: 'Asunto delicado', private: true })
  assert.match(mine.id, /^PRIV-1$/)
  assert.equal(mine.private, true)
  p.addComment(mine.id, 'Solo para mí')
  assert.ok(fs.existsSync(path.join(d, '.necodemicon', 'private', 'planner', 'issues', 'PRIV-1.md')))
  assert.ok(!fs.existsSync(path.join(root, 'issues', 'PRIV-1.md')))
  const sub = p.create({ title: 'Paso', parent: mine.id, type: p.config().types.find((x) => x.kind === 'subtask').id })
  assert.equal(sub.private, true)
  await flushCommits(root)
  assert.ok(!/delicado|PRIV/.test(sh(root, 'log', '--format=%B')))
  assert.equal(sh(root, 'status', '--porcelain', '--', 'issues'), '')
  assert.deepEqual(p.search('is:private').items.map((i) => i.id).sort(), ['PRIV-1', 'PRIV-2'])
  assert.equal(p.search('').total, 3)

  const bot = new Project(root, 'Ana').asAgent('claude')
  await bot.ready()
  assert.deepEqual(bot.search('').items.map((i) => i.id), [open.id])
  assert.equal(bot.search('delicado').total, 0)
  assert.throws(() => bot.issue('PRIV-1'), /privado/)
  assert.throws(() => bot.create({ title: 'x', private: true }), /agente/)
  assert.ok(!JSON.stringify(bot.activity()).includes('PRIV-'))
  bot.index?.close(); p.index?.close()
})

test('compartirlo le da un número del tablero y se lleva comentarios y vínculos', async (t) => {
  const { d, root } = board(t)
  const p = new Project(root, 'Ana').enableCommits()
  await p.ready()
  const other = p.create({ title: 'Otra' })
  const mine = p.create({ title: 'Idea', body: 'Texto', private: true })
  p.addComment(mine.id, 'Un apunte')
  p.update(other.id, { links: [{ type: 'blocks', id: mine.id }] })
  const shared = p.publish(mine.id)
  assert.ok(!shared.id.startsWith('PRIV-'))
  assert.ok(!shared.private)
  assert.equal(p.detail(shared.id).comments.length, 1)
  assert.deepEqual(p.issue(other.id).links, [{ type: 'blocks', id: shared.id }])
  assert.ok(!fs.existsSync(path.join(d, '.necodemicon', 'private', 'planner', 'issues', 'PRIV-1.md')))
  await flushCommits(root)
  assert.equal(sh(root, 'status', '--porcelain', '--', 'issues'), '')
  assert.throws(() => p.publish(shared.id), /todo el equipo/)
  p.index?.close()
})
