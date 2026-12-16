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
  await t.test('edición, tablas y gráficos táctiles en pantallas pequeñas', { skip: !chrome }, async () => {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
    try {
      const page = await browser.newPage({ hasTouch: true, viewport: { width: 360, height: 740 } })
      await page.goto(base + '/board')
      const search = page.getByRole('button', { name: 'Buscar tickets, comentarios y personas' })
      await search.getByText('Buscar', { exact: true }).waitFor()
      await search.tap()
      await page.locator('.palette input').waitFor()
      await page.keyboard.press('Escape')
      const menu = page.getByRole('button', { name: 'Abrir menú' })
      const sections = page.getByRole('dialog', { name: 'Menú de navegación' })
      const navigate = async path => {
        await menu.tap()
        await sections.locator('a[href="' + path + '"]').first().tap()
        await sections.waitFor({ state: 'hidden' })
      }
      await menu.tap()
      await sections.waitFor()
      assert.equal(await menu.getAttribute('aria-expanded'), 'true')
      assert.equal(await sections.locator('a[href="/projects"]').count(), 0)
      assert.equal(await sections.locator('a[href="/board"]').getAttribute('aria-current'), 'page')
      await page.keyboard.press('Escape')
      await sections.waitFor({ state: 'hidden' })
      assert.ok(await menu.evaluate(el => document.activeElement === el))
      await menu.tap()
      await sections.getByRole('button', { name: 'Seleccionar workspaces (Todos)' }).tap()
      const workspaceSelector = page.getByRole('dialog', { name: 'Seleccionar workspaces' })
      await workspaceSelector.getByRole('button', { name: 'Aplicar' }).tap()
      await workspaceSelector.waitFor({ state: 'hidden' })
      await sections.getByRole('link', { name: 'Gestionar workspaces' }).tap()
      await page.getByRole('heading', { name: 'Workspaces', exact: true }).waitFor()
      await sections.waitFor({ state: 'hidden' })
      await menu.tap()
      await page.touchscreen.tap(355, 80)
      await sections.waitFor({ state: 'hidden' })
      await navigate('/brief')
      await page.getByRole('heading', { name: 'Adjuntos' }).waitFor()
      assert.equal(await page.getByText('Notas y acuerdos', { exact: true }).count(), 0)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 360))
      await page.getByRole('button', { name: 'Editar descripción' }).click()
      const description = page.locator('.project-brief > section').first()
      await description.getByRole('button', { name: 'Markdown', exact: true }).click()
      await description.locator('textarea').fill('## Objetivo del proyecto')
      await description.getByRole('button', { name: 'Guardar descripción' }).click()
      await description.getByRole('heading', { name: 'Objetivo del proyecto' }).waitFor()
      await page.reload()
      await page.getByRole('heading', { name: 'Objetivo del proyecto' }).waitFor()

      await navigate('/sprints')
      await page.locator('.sprint-card').first().waitFor()
      assert.equal(await page.getByText('Comentarios y acuerdos', { exact: true }).count(), 0)
      await page.getByRole('button', { name: 'Nuevo sprint' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('Nombre', { exact: true }).fill('Sprint de detalle')
      assert.equal(await dialog.getByText('Objetivo del sprint').count(), 0)
      await dialog.locator('.sprint-description textarea').fill('## Entregables del sprint')
      await dialog.getByRole('button', { name: 'Vista previa' }).click()
      await dialog.getByRole('heading', { name: 'Entregables del sprint' }).waitFor()
      await dialog.getByRole('button', { name: 'Guardar', exact: true }).click()
      await page.getByRole('button', { name: 'Sprint de detalle', exact: true }).click()
      await page.getByRole('heading', { name: 'Entregables del sprint' }).waitFor()
      await page.reload()
      await page.getByRole('heading', { name: 'Entregables del sprint' }).waitFor()
      const overflows = []
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 700 })
        const title = page.locator('.mobile-project-name')
        assert.ok(await title.evaluate(el => el.scrollWidth <= el.clientWidth))
        const searchBox = await search.boundingBox()
        const titleBox = await title.boundingBox()
        assert.ok(searchBox.y >= titleBox.y + titleBox.height)
        assert.ok(searchBox.height >= 44)
        assert.ok(await page.locator('.topbar').evaluate(el => el.scrollWidth <= el.clientWidth))
        for (const path of ['/issues', '/backlog', '/reports', '/brief', '/sprints', '/files', '/activity', '/profile', '/settings', '/changelog', '/roadmap', '/board']) {
          await navigate(path)
          const view = page.locator('.view').first()
          await view.waitFor()
          if (path === '/issues') {
            const table = page.getByRole('region', { name: 'Tabla de issues' })
            await table.waitFor()
            assert.ok(await table.evaluate(el => { el.scrollLeft = el.scrollWidth; return el.scrollLeft > 0 }))
          }
          if (path === '/reports') {
            const chart = page.locator('.chart svg[role="img"]').first()
            await chart.tap({ position: { x: 30, y: 30 } })
            const tip = page.locator('.chart-tip').first()
            await tip.waitFor()
            const box = await tip.boundingBox()
            assert.ok(box.x >= 0 && box.x + box.width <= width + 1, 'Ayuda del gráfico a ' + width)
            const tableToggle = page.getByRole('button', { name: 'Ver tabla' }).first()
            await tableToggle.click()
            await page.locator('.small-table table').first().waitFor()
          }
          if (path === '/board') continue // El tablero permite recorrer las columnas horizontalmente.
          const dimensions = await view.evaluate(el => [el.scrollWidth, el.clientWidth])
          if (dimensions[0] > dimensions[1] + 1) {
            const elements = await view.evaluate(el => [...el.querySelectorAll('*')].filter(n => n.getBoundingClientRect().right > el.clientWidth + 1).slice(0, 6).map(n => n.className))
            overflows.push({path, width, dimensions, elements})
          }
        }
      }
      assert.deepEqual(overflows, [])
    } finally { await browser.close() }
  })
})
