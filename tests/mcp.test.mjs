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
    const note = await tool('add_brief_note', { body: 'Acuerdo de alcance' })
    assert.equal(note.data.author, 'ia-codex')
    const brief = await tool('read_brief', {})
    assert.equal(brief.data.notes[0].body.trim(), 'Acuerdo de alcance')
    const created = await tool('create_issue', { title: 'Hecho por la IA', type: 'bug', status: 'en curso' })
    assert.equal(created.error, false)
    assert.equal(created.data.id, 'MC-1')
    assert.equal(created.data.status, 'En curso')
    const found = await tool('search_issues', { query: 'type:bug' })
    assert.equal(found.data.total, 1)
    const bad = await tool('move_issue', { id: '99', status: 'hecho' })
    assert.equal(bad.error, true)
    await tool('add_comment', { id: '1', body: 'Avance con el zorropato' })
    // Búsqueda general (issues por comentarios, comentarios y personas)
    const all = await tool('search', { query: 'zorropato' })
    assert.equal(all.data.issues.items[0].id, 'MC-1')
    assert.equal(all.data.comments.total, 1)
    // Checklist
    const ck = await tool('checklist', { id: '1', action: 'add', text: '- [ ] Paso uno\n- [ ] Paso dos' })
    assert.equal(ck.data.items.length, 2)
    const ck2 = await tool('checklist', { id: '1', action: 'done', n: 2 })
    assert.equal(ck2.data.progress, '1/2 (50 %)')
    // Resumen con campos, tipos de vínculo y formato
    const ov = await tool('project_overview', {})
    assert.ok(Array.isArray(ov.data.fields) && ov.data.linkTypes.some((l) => l.id === 'blocks') && /details/.test(ov.data.markdown))
    const det = await tool('get_issue', { id: '1' })
    assert.equal(det.data.checklist[1].done, true)
    // Campos personalizados desde la IA
    const cfgFile = path.join(dir, 'p', 'necodemicon.yaml')
    const yaml = fs.readFileSync(cfgFile, 'utf8').replace(/^fields:.*$/m, '').trimEnd()
    fs.writeFileSync(cfgFile, yaml + '\nfields:\n  - id: cliente\n    name: Cliente\n    type: select\n    options: [Acme, Globex]\n')
    const upd = await tool('update_issue', { id: '1', fields: { Cliente: 'acme' } })
    assert.deepEqual(upd.data.fields, { cliente: 'Acme' })
    const badField = await tool('update_issue', { id: '1', fields: { cliente: 'Initech' } })
    assert.equal(badField.error, true)
    const hist = fs.readFileSync(path.join(dir, 'p', 'issues', 'MC-1', 'history.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    assert.ok(hist.every((e) => e.by === 'ia-codex' && e.agent === 'Codex' && e.for === 'ana'))
  } finally {
    const closed = new Promise(resolve => p.once('close', resolve))
    p.stdin.end()
    await closed
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
