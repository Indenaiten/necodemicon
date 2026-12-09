import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createDemo } from '../dist/demo.js'
import { createServer } from '../dist/server.js'

test('planner independiente, ficha persistente y navegación móvil', async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-standalone-'))
  process.env.NECO_HOME = path.join(temp, 'home')
  const root = createDemo(path.join(temp, 'demo'))
  const server = createServer({ root, standalone: true })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const base = 'http://127.0.0.1:' + server.address().port
  const get = (route, options) => fetch(base + route, options)
  const brief = '/api/brief/project'
  const write = (route, method, data) => get(route, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  })
  assert.equal((await (await get('/api/instance')).json()).standalone, true)
  assert.equal((await get('/launcher', { redirect: 'manual' })).headers.get('location'), '/board')
  for (const route of ['launcher', 'hub', 'browse', 'open']) assert.equal((await get('/api/' + route)).status, 404)
  assert.equal((await write(brief, 'PUT', { body: 'Documentación oficial', previous: '' })).status, 200)
  assert.equal((await write(brief, 'PUT', { body: 'Otro texto', previous: '' })).status, 409)
  assert.equal((await write(brief + '/notes', 'POST', { body: 'Alcance acordado' })).status, 200)
  const file = brief + '/attachments/plan.txt'
  assert.equal((await get(file, { method: 'PUT', body: 'detalle' })).status, 201)
  assert.equal(await (await get(file)).text(), 'detalle')
  const saved = await (await get(brief)).json()
  assert.equal(saved.notes[0].body.trim(), 'Alcance acordado')
  assert.equal(saved.body, 'Documentación oficial')

  const chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(fs.existsSync)
  await t.test('navegar a la ficha con 360 píxeles', { skip: !chrome }, async () => {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
    try {
      const page = await browser.newPage({ viewport: { width: 360, height: 740 } })
      await page.goto(base + '/board')
      const sections = page.getByLabel('Ir a sección')
      await sections.selectOption('/brief', { timeout: 10000 })
      await page.getByText('Alcance acordado').waitFor()
      assert.equal(await sections.locator('option[value="/projects"]').count(), 0)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 360))
    } finally { await browser.close() }
  })
})
