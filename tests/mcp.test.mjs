import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url))

test('el servidor MCP gestiona issues y firma como el agente', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-mcp-'))
  const env = { ...process.env, NECO_HOME: path.join(dir, '.home'), NECO_USER: 'Ana' }
  await new Promise((r) => spawn(process.execPath, [cli, 'summon', 'p', '--key', 'MC'], { cwd: dir, env, stdio: 'ignore' }).on('exit', r))
  const p = spawn(process.execPath, [cli, 'mcp'], { cwd: path.join(dir, 'p'), env })
  let buf = ''
  let id = 0
  const waiting = new Map()
  p.stdout.on('data', (d) => {
    buf += d
    for (let i; (i = buf.indexOf('\n')) >= 0; ) {
      const m = JSON.parse(buf.slice(0, i))
      buf = buf.slice(i + 1)
      waiting.get(m.id)?.(m)
    }
  })
  const call = (method, params) =>
    new Promise((r) => {
      const k = ++id
      waiting.set(k, r)
      p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: k, method, params }) + '\n')
    })
  const tool = async (name, args) => {
    const r = await call('tools/call', { name, arguments: args })
    return { error: !!r.result.isError, data: r.result.isError ? r.result.content[0].text : JSON.parse(r.result.content[0].text) }
  }
  try {
    const init = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex', version: '1' } })
    assert.equal(init.result.serverInfo.name, 'necodemicon')
    const list = await call('tools/list', {})
    assert.ok(list.result.tools.some((t) => t.name === 'create_issue'))
    const created = await tool('create_issue', { title: 'Hecho por la IA', type: 'bug', status: 'en curso' })
    assert.equal(created.error, false)
    assert.equal(created.data.id, 'MC-1')
    assert.equal(created.data.status, 'En curso')
    const found = await tool('search_issues', { query: 'type:bug' })
    assert.equal(found.data.total, 1)
    const bad = await tool('move_issue', { id: '99', status: 'hecho' })
    assert.equal(bad.error, true)
    await tool('add_comment', { id: '1', body: 'Avance' })
    const hist = fs.readFileSync(path.join(dir, 'p', 'issues', 'MC-1', 'history.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    assert.ok(hist.every((e) => e.by === 'ia-codex' && e.agent === 'Codex' && e.for === 'ana'))
  } finally {
    p.stdin.end()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
