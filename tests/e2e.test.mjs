import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDemo } from '../dist/demo.js'
import { createServer } from '../dist/server.js'
import { Project, readFrontmatter } from '../dist/store.js'

const chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((c) => fs.existsSync(c))
const assets = fileURLToPath(new URL('../dist/web/', import.meta.url))

test('flujo completo en el navegador', { skip: !chrome && 'Sin Chrome' }, async (t) => {
  const { chromium } = await import('playwright-core')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-e2e-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  process.env.NECO_HOME = path.join(dir, 'home')
  process.env.NECO_USER = 'angel'
  const root = createDemo(path.join(dir, 'ludocon'))
  const server = createServer({ root, assets })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const meta = (id) => readFrontmatter(fs.readFileSync(path.join(root, 'issues', id + '.md'), 'utf8')).meta

  // Tablero: arrastrar una tarjeta a «En curso»
  await page.goto(base + '/board')
  await page.locator('.card[data-id="LUDO-14"]').dragTo(page.locator('.col[aria-label="En curso"]').first())
  await page.waitForFunction(() => document.querySelector('.col[aria-label="En curso"] .card[data-id="LUDO-14"]'))
  await t.test('drag & drop guarda el estado', async () => {
    for (let i = 0; i < 20 && meta('LUDO-14').status !== 'progress'; i++) await page.waitForTimeout(100)
    assert.equal(meta('LUDO-14').status, 'progress')
  })

  // Arrastre lento con el ratón (pasos intermedios, como una persona) y teclado
  {
    const card = page.locator('.card[data-id="LUDO-14"]')
    const box = await card.boundingBox()
    const target = await page.locator('.col[aria-label="En revisión"]').first().boundingBox()
    await page.mouse.move(box.x + 20, box.y + 15)
    await page.mouse.down()
    await page.mouse.move(box.x + 60, box.y + 40, { steps: 5 })
    await page.waitForSelector('.drag-ghost')
    await page.mouse.move(target.x + 40, target.y + 60, { steps: 10 })
    await page.mouse.up()
    await page.waitForFunction(() => document.querySelector('.col[aria-label="En revisión"] .card[data-id="LUDO-14"]'))
    await t.test('el arrastre con pasos mueve la tarjeta y quita el fantasma', async () => {
      for (let i = 0; i < 20 && meta('LUDO-14').status !== 'review'; i++) await page.waitForTimeout(100)
      assert.equal(meta('LUDO-14').status, 'review')
      assert.equal(await page.locator('.drag-ghost').count(), 0)
    })
    await page.locator('.card[data-id="LUDO-14"]').focus()
    await page.keyboard.press('Alt+Shift+ArrowLeft')
    await t.test('Alt+Mayús+← mueve la tarjeta de columna', async () => {
      for (let i = 0; i < 20 && meta('LUDO-14').status !== 'progress'; i++) await page.waitForTimeout(100)
      assert.equal(meta('LUDO-14').status, 'progress')
    })
  }

  // Filtro con sintaxis
  await page.getByLabel('Buscar o filtrar issues').fill('type:bug')
  await page.waitForFunction(() => document.querySelectorAll('.card').length === 2)
  await page.getByRole('button', { name: /Limpiar/ }).click()

  // Crear con el atajo «c»
  await page.locator('body').press('c')
  await page.locator('.modal').getByLabel('Título', { exact: true }).fill('Probar la creación rápida')
  await page.locator('.modal').getByRole('button', { name: 'Crear', exact: true }).click()
  await page.getByText('LUDO-27 creada.').waitFor()
  assert.equal(meta('LUDO-27').title, 'Probar la creación rápida')

  // Panel de detalle: descripción con checklist, comentario, adjunto y estado
  await page.goto(base + '/board?selected=LUDO-27')
  const panel = page.locator('.side-panel')
  await panel.getByRole('button', { name: 'Añade una descripción…' }).click()
  // Modo Markdown: el texto tal cual
  const desc = panel.locator('.md-editor').first()
  await desc.getByRole('button', { name: 'Markdown', exact: true }).click()
  await desc.locator('textarea').fill('Pasos:\n- [ ] Uno\n- [ ] Dos')
  await panel.getByRole('button', { name: 'Guardar', exact: true }).click()
  await panel.locator('.markdown input[type=checkbox]').first().check()
  await page.waitForTimeout(400)
  assert.match(fs.readFileSync(path.join(root, 'issues', 'LUDO-27.md'), 'utf8'), /- \[x\] Uno/)
  // Modo visual (estilo Notion): «/» abre el menú de bloques
  const note = panel.locator('.comment-new')
  await note.getByRole('button', { name: 'Visual', exact: true }).click()
  await note.locator('.ProseMirror').click()
  await page.keyboard.type('Comentario de prueba con LUDO-2 ')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/cita')
  await page.locator('.ed-menu').waitFor()
  await page.keyboard.press('Enter')
  await page.keyboard.type('una cita')
  await panel.getByRole('button', { name: 'Comentar' }).click()
  await panel.locator('.comment .issue-ref').waitFor()
  await t.test('el editor visual guarda Markdown (cita incluida)', async () => {
    const dir = path.join(root, 'issues', 'LUDO-27', 'comments')
    const all = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n')
    assert.match(all, /Comentario de prueba con LUDO-2/)
    assert.match(all, /^> una cita/m)
  })
  await panel
    .locator('.iv-quick input[type=file]')
    .setInputFiles({ name: 'captura.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex') })
  await panel.locator('.att-card.kind-image').waitFor()
  assert.ok(fs.existsSync(path.join(root, 'issues', 'LUDO-27', 'attachments', 'captura.png')))
  await panel.getByRole('button', { name: 'Cambiar estado' }).click()
  await page.getByRole('option', { name: 'En revisión' }).click()
  await page.waitForTimeout(400)
  assert.equal(meta('LUDO-27').status, 'review')
  await panel.getByRole('tab', { name: /Historial/ }).click()
  await panel.getByText('cambió el estado').waitFor()

  // Backlog: completar el sprint moviendo lo pendiente al siguiente
  await page.goto(base + '/backlog')
  await page.locator('.bl-section.active').getByRole('button', { name: 'Completar sprint' }).click()
  await page.getByLabel('Sprint 4').check()
  await page.getByRole('button', { name: 'Completar sprint', exact: true }).last().click()
  await page.waitForURL(/\/reports/)
  const p = new Project(root, 'angel')
  assert.equal(p.sprint('S-3').state, 'closed')
  assert.equal(p.issue('LUDO-14').sprint, 'S-4')

  // Ajustes: nueva etiqueta
  await page.goto(base + '/settings/labels')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await page.getByLabel('Etiqueta').last().fill('seguridad')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.getByText('Ajustes guardados.').waitFor()
  assert.ok(p.config().labels.some((l) => l.id === 'seguridad'))

  // Paleta de comandos
  await page.goto(base + '/issues')
  await page.locator('.issue-table').waitFor()
  await page.keyboard.press('Control+k')
  await page.locator('.palette-input').fill('LUDO-9')
  await page.locator('.palette-list [role=option]').filter({ hasText: 'LUDO-9' }).first().waitFor()
  await page.keyboard.press('Enter')
  await page.locator('.side-panel .iv-title').waitFor()
  assert.equal(await page.locator('.side-panel .iv-title').inputValue(), 'Crear quedada (fecha, lugar, juego, plazas)')

  // Cambios hechos fuera de la app aparecen solos
  fs.writeFileSync(path.join(root, 'issues', 'LUDO-28.md'), '---\ntitle: Escrita en otro editor\nstatus: todo\ntype: task\npriority: low\n---\n')
  await page.getByText('Escrita en otro editor').waitFor({ timeout: 5000 })

  assert.deepEqual(errors, [])
})
