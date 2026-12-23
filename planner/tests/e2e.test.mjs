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

async function closeFixture(browser, server, dir) {
  await browser.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  fs.rmSync(dir, { recursive: true, force: true })
}

test('flujo completo en el navegador', { skip: !chrome && 'Sin Chrome' }, async (t) => {
  const { chromium } = await import('playwright-core')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-e2e-'))
  process.env.NECO_HOME = path.join(dir, 'home')
  process.env.NECO_USER = 'angel'
  const root = createDemo(path.join(dir, 'ludocon'))
  const server = createServer({ root, assets })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
  t.after(() => closeFixture(browser, server, dir))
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
    // Que el tablero termine de recolocarse tras el arrastre anterior antes de medir (con la máquina cargada tarda más).
    await page.waitForTimeout(400)
    await card.scrollIntoViewIfNeeded()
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
  await panel.getByRole('button', { name: 'Comentar', exact: true }).click()
  await panel.locator('.comment .issue-ref').waitFor()
  await t.test('el editor visual guarda Markdown (cita incluida)', async () => {
    const dir = path.join(root, 'issues', 'LUDO-27', 'comments')
    const all = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n')
    assert.match(all, /Comentario de prueba con LUDO-2/)
    assert.match(all, /^> una cita/m)
  })
  await t.test('registra una jornada, horas y minutos desde el ticket', async () => {
    await note.getByRole('button', { name: 'Trabajo realizado' }).click()
    await note.getByLabel('días', { exact: true }).fill('1')
    await note.getByLabel('horas', { exact: true }).fill('2')
    await note.getByLabel('minutos', { exact: true }).fill('15')
    await note.locator('.ProseMirror').fill('Revisión de la importación')
    await note.getByRole('button', { name: 'Registrar trabajo' }).click()
    await panel.getByText('Trabajo realizado · 1 d 2 h 15 min', { exact: true }).waitFor()
    const saved = new Project(root).comments('LUDO-27').find(c => c.kind === 'work')
    assert.equal(saved.minutes, 615)
    assert.equal(saved.body.trim(), 'Revisión de la importación')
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

test('páginas del proyecto, subida en el editor y Git sin remoto', { skip: !chrome && 'Sin Chrome' }, async (t) => {
  const { chromium } = await import('playwright-core')
  const { execFileSync } = await import('node:child_process')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-e2e2-'))
  process.env.NECO_HOME = path.join(dir, 'home')
  process.env.NECO_USER = 'angel'
  const root = createDemo(path.join(dir, 'ludocon'))
  const sh = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim()
  sh('init', '-q', '-b', 'main')
  sh('add', '-A')
  // Identidad propia del repositorio: el commit desde el panel de Git no depende de cómo esté configurado el equipo.
  sh('config', 'user.name', 'a')
  sh('config', 'user.email', 'a@a')
  sh('commit', '-qm', 'base')
  const server = createServer({ root, assets })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
  t.after(() => closeFixture(browser, server, dir))
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const p = new Project(root, 'angel')
  const meta = (id) => readFrontmatter(fs.readFileSync(path.join(root, 'issues', id + '.md'), 'utf8')).meta

  // Dos tableros no comparten tarjetas. Una pregunta conserva el voto al recargar.
  await page.goto(base + '/board')
  assert.equal(await page.getByRole('button', {name:'Nuevo tablero'}).count(), 0)
  // Con un solo tablero no hay nada que elegir ni página en el menú.
  assert.equal(await page.getByRole('button', {name:'Elegir tableros (Todos)'}).count(), 0)
  assert.equal(await page.getByRole('link', {name:'Tableros', exact:true}).count(), 0)
  await page.goto(base + '/workspaces')
  const projectName = p.config().name
  await page.locator('.workspace-card').first().getByRole('button', {name:'Editar tablero'}).click()
  await page.getByRole('dialog', {name:'Editar tablero'}).getByLabel('Nombre', {exact:true}).fill('General')
  await page.getByRole('button', {name:'Guardar tablero'}).click()
  await page.getByRole('heading', {name:'General', exact:true}).waitFor()
  assert.equal(p.config().mainWorkspace.name,'General')
  assert.equal(p.config().name,projectName)
  await page.getByRole('button', {name:'Nuevo tablero'}).click()
  const boardForm = page.locator('.modal')
  await boardForm.getByLabel('Nombre', {exact:true}).fill('Soporte')
  await boardForm.getByLabel('Clave de los tickets').fill('SOP')
  await boardForm.getByLabel('Descripción').fill('Consultas de soporte')
  await boardForm.getByRole('button', {name:'Guardar tablero'}).click()
  await page.getByText('Consultas de soporte', {exact:true}).waitFor()
  await page.locator('article').filter({ hasText: 'Consultas de soporte' }).getByRole('link', { name:'Abrir tablero' }).click()
  await page.getByRole('heading', { name:'Tablero Kanban' }).waitFor()
  await page.getByRole('button', {name:'Elegir tableros (Soporte)'}).waitFor()
  assert.equal(await page.locator('.card[data-id]').count(),0)
  const ticket = await page.request.post(base + '/api/issues', {data:{
    board:'SOP',title:'¿Qué turno prefieres?',type:'question',question:{format:'single',options:['Mañana','Tarde']}
  }})
  assert.equal((await ticket.json()).id,'SOP-1')
  await page.getByRole('link', {name:'Tableros', exact:true}).click()
  await page.getByRole('button', {name:'Nuevo tablero'}).click()
  await boardForm.getByLabel('Nombre', {exact:true}).fill('Diseño')
  await boardForm.getByLabel('Clave de los tickets').fill('DIS')
  await boardForm.getByRole('button', {name:'Guardar tablero'}).click()
  const selector = page.getByRole('dialog', {name:'Elegir tableros'})
  await page.getByRole('button', {name:'Elegir tableros (Soporte)'}).click()
  await selector.getByRole('checkbox', {name:'Diseño', exact:true}).check()
  await selector.getByRole('button', {name:'Aplicar'}).click()
  await page.getByRole('link', {name:'Issues', exact:true}).click()
  await page.waitForURL(/board=SOP%2CDIS/)
  await page.reload()
  await page.getByRole('button', {name:'Elegir tableros (Soporte +1)'}).click()
  await selector.getByRole('checkbox', {name:'Soporte'}).uncheck()
  await selector.getByRole('checkbox', {name:'Diseño'}).uncheck()
  await page.keyboard.press('Escape')
  await page.getByRole('button', {name:'Elegir tableros (Todos)'}).waitFor()
  assert.equal(new URL(page.url()).searchParams.get('board'), null)
  await page.goto(base + '/issue/SOP-1')
  await page.getByRole('radio',{name:'Tarde'}).check()
  await page.getByRole('button',{name:'Enviar respuesta'}).click()
  await page.getByText('Tarde · 1 votos',{exact:true}).waitFor()
  await page.reload()
  await page.getByRole('button',{name:'Actualizar respuesta'}).waitFor()
  assert.ok(await page.getByRole('radio',{name:'Tarde'}).isChecked())

  // Sprints: crear uno desde su página
  await page.goto(base + '/sprints')
  await page.locator('.sprint-card.state-active').waitFor()
  await page.getByRole('button', { name: 'Nuevo sprint' }).click()
  assert.match(await page.locator('.modal input').first().inputValue(), /^SPRINT-\d+$/)
  await page.locator('.modal input').first().fill('Sprint de prueba')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.locator('.sprint-card', { hasText: 'Sprint de prueba' }).waitFor()
  assert.ok(p.sprints().some((s) => s.name === 'Sprint de prueba'))

  // Equipo: las cifras llevan a sus issues
  await page.goto(base + '/team')
  await page.waitForURL(/\/settings\/members$/)
  await page.locator('.person-card', { hasText: 'Leo' }).locator('.stat', { hasText: 'abiertas' }).click()
  await page.waitForURL(/\/issues\?q=assignee%3Aleo/)

  // Equipo, Repositorios, Plantillas y Vistas viven en Ajustes (las rutas cortas llevan ahí)
  await page.waitForURL(/\/issues\?q=/)
  await page.goto(base + '/repos')
  await page.waitForURL(/\/settings\/repos$/)
  assert.equal(await page.locator('.sidebar .nav-group').count(), 0)
  assert.ok(await page.locator('.sidebar nav a[href="/sprints"]').count())

  // Plantillas: crear una issue desde una
  await page.goto(base + '/templates')
  await page.locator('.row-edit', { hasText: 'Bug' }).getByRole('button', { name: 'Crear issue' }).click()
  await page.locator('.modal').waitFor()
  await page.locator('.modal .ProseMirror, .modal textarea').first().waitFor()

  // Vistas: todas en su página y se abren desde ahí
  await page.goto(base + '/views')
  await page.locator('.view-card', { hasText: 'Bugs abiertos' }).getByRole('button', { name: 'Abrir' }).click()
  await page.waitForURL(/\/issues\?q=/)
  await page.locator('.issue-table').waitFor()

  // Roadmap: fila de sprints e issues sin épica
  await page.goto(base + '/roadmap')
  await page.locator('.rm-sprint').first().waitFor()

  // Editor: botón de subida en el modo visual
  await page.goto(base + '/board?selected=LUDO-9')
  const panel = page.locator('.side-panel')
  await panel.getByRole('button', { name: 'Editar descripción' }).click()
  await panel.locator('.ProseMirror').first().waitFor()
  await panel
    .locator('.md-attach input')
    .first()
    .setInputFiles({ name: 'subida.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })
  await panel.locator('.ProseMirror img').first().waitFor()
  assert.ok(fs.existsSync(path.join(root, 'issues', 'LUDO-9', 'attachments', 'subida.png')))

  // Adjuntos plegados por defecto; se despliegan al pulsar
  await page.goto(base + '/board?selected=LUDO-9')
  await panel.locator('.iv-section.attachments.collapsed').waitFor()
  assert.equal(await panel.locator('.att-card').count(), 0)
  await panel.getByRole('button', { name: /Adjuntos/ }).click()
  await panel.locator('.att-card').first().waitFor()

  // Barra de la issue: Adjuntar, Subtarea, Checklist y Vincular (con tipos como en Jira, en los dos sentidos)
  assert.equal(await panel.locator('.iv-quick').getByRole('button', { name: /Nota de voz/ }).count(), 0)
  await panel.locator('.iv-quick').getByRole('button', { name: 'Vincular' }).click()
  await panel.getByLabel('Tipo de vínculo').selectOption('~causes')
  await panel.getByRole('button', { name: 'Elegir issue a vincular' }).click()
  await page.locator('.picker-search').first().fill('LUDO-17')
  await page.getByRole('option', { name: /LUDO-17/ }).first().click()
  await panel.getByText('causada por').waitFor()
  for (let i = 0; i < 20 && !meta('LUDO-17').links?.some((l) => l.type === 'causes' && l.id === 'LUDO-9'); i++) await page.waitForTimeout(100)
  assert.ok(meta('LUDO-17').links.some((l) => l.type === 'causes' && l.id === 'LUDO-9'))

  // Campo personalizado creado desde la issue (queda en la configuración del proyecto)
  await panel.getByRole('button', { name: 'Añadir campo' }).click()
  await panel.getByLabel('Nombre del campo').fill('Entorno')
  await panel.getByRole('button', { name: 'Añadir', exact: true }).click()
  await panel.locator('.props dt', { hasText: 'Entorno' }).waitFor()
  assert.ok(p.config().fields.some((f) => f.id === 'entorno'))

  // Checklist de la issue: añadir, marcar y ver el porcentaje (también en la tarjeta)
  await page.goto(base + '/board?selected=LUDO-14')
  await panel.getByRole('button', { name: 'Checklist', exact: true }).click()
  const addTask = panel.locator('.task-add input')
  await addTask.fill('Primera tarea')
  await addTask.press('Enter')
  await addTask.fill('Segunda tarea')
  await addTask.press('Enter')
  await panel.locator('.task').nth(1).waitFor()
  await panel.getByRole('checkbox', { name: /Primera tarea/ }).check()
  await panel.locator('.tasks h3', { hasText: '1/2 · 50 %' }).waitFor()
  await page.locator('.card[data-id="LUDO-14"] .task-progress', { hasText: '50 %' }).waitFor()
  for (let i = 0; i < 20 && !/\[x\] Primera tarea/.test(fs.readFileSync(path.join(root, 'issues', 'LUDO-14.md'), 'utf8')); i++) await page.waitForTimeout(100)
  assert.match(fs.readFileSync(path.join(root, 'issues', 'LUDO-14.md'), 'utf8'), /\[x\] Primera tarea[\s\S]*\[ \] Segunda tarea/)

  // Avisos personalizables (Ajustes → Avisos)
  await page.goto(base + '/settings/callouts')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await page.getByLabel('Emoji').last().fill('🚀')
  await page.getByLabel('Nombre del aviso').last().fill('Lanzamiento')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.getByText('Ajustes guardados.').waitFor()
  assert.ok(p.config().callouts.some((c) => c.emoji === '🚀' && c.label === 'Lanzamiento'))

  // Changelog de Necodemicon y enlaces del pie (el del repo del proyecto, deshabilitado sin remoto)
  // Todo está en el menú del avatar del pie
  await page.locator('.foot-user').click()
  assert.ok(await page.getByRole('menuitem', { name: /Repositorio del proyecto/ }).isDisabled())
  assert.equal(await page.getByRole('menuitem', { name: /Necodemicon en GitHub/ }).getAttribute('href'), 'https://github.com/Indenaiten/necodemicon')
  await page.getByRole('menuitem', { name: 'Novedades de Necodemicon' }).click()
  await page.waitForURL(/\/changelog$/)
  await page.getByRole('heading', { name: 'Novedades de Necodemicon' }).waitFor()
  // Buscador con pestañas: encuentra por la descripción, por comentarios y personas
  await page.keyboard.press('Control+k')
  await page.locator('.palette-input').fill('zzqx')
  await page.getByText('Sin resultados.').waitFor()
  await page.keyboard.press('Escape')

  // Git: lo editado fuera se guarda con «Guardar N»; Sync sin remoto avisa
  fs.writeFileSync(path.join(root, 'notas-fuera.md'), 'x')
  await page.goto(base + '/sprints')
  await page.locator('.sync-save').click()
  await page.locator('.sync-save').waitFor({ state: 'detached' })
  assert.match(sh('log', '-1', '--format=%s'), /^chore: guardar cambios hechos fuera de la app/)
  await page.locator('.sync-main').click()
  await page.getByText(/No hay remoto «origin»/).waitFor()

  assert.deepEqual(errors, [])
})

test('buscador: tickets, comentarios y personas en pestañas', { skip: !chrome && 'Sin Chrome' }, async (t) => {
  const { chromium } = await import('playwright-core')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-e2e-s-'))
  process.env.NECO_HOME = path.join(dir, 'home')
  process.env.NECO_USER = 'angel'
  const root = createDemo(path.join(dir, 'ludocon'))
  const p = new Project(root, 'angel')
  p.update('LUDO-3', { tasks: [{ text: 'Revisar el zorropato del menú', done: false }] })
  p.addComment('LUDO-5', 'Creo que el zorropato también falla en Safari.')
  const server = createServer({ root, assets })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
  t.after(() => closeFixture(browser, server, dir))
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base + '/board')
  await page.locator('.card').first().waitFor()
  await page.keyboard.press('Control+k')
  const input = page.locator('.palette-input')
  await input.fill('ZORROPATO')
  const tab = (n) => page.locator('.palette-tabs [role=tab]').filter({ hasText: n })
  // Por checklist (LUDO-3) y por comentario (LUDO-5)
  await page.waitForFunction(() => /Tickets\s*2/.test(document.querySelector('.palette-tabs')?.textContent ?? ''))
  assert.match(await tab('Comentarios').textContent(), /1/)
  assert.ok(await page.locator('.pal-item mark').first().isVisible())
  // Tab cambia de pestaña; Enter abre la issue del comentario
  await input.press('Tab')
  await input.press('Tab')
  assert.equal(await tab('Comentarios').getAttribute('aria-selected'), 'true')
  await page.locator('.pal-comments').first().getByText('Safari').waitFor()
  await input.press('Enter')
  await page.locator('.side-panel .iv-title').filter({ hasText: p.issue('LUDO-5').title }).waitFor()
  await page.keyboard.press('Escape')
  // Personas
  await page.keyboard.press('Control+k')
  const name = p.config().members.find((m) => m.id !== 'angel')
  await input.fill(name.name.split(' ')[0])
  await tab('Personas').click()
  await page.locator('.pal-people').first().waitFor()
  assert.match(await page.locator('.pal-people').first().textContent(), /asignadas?/)
  await page.locator('.pal-people').first().click()
  await page.waitForURL(new RegExp('/people/' + name.id + '$'))
  await page.locator('.profile-head h1', { hasText: name.name }).waitFor()
  assert.deepEqual(errors, [])
})

test('propiedades de la issue reordenables arrastrando', { skip: !chrome && 'Sin Chrome' }, async (t) => {
  const { chromium } = await import('playwright-core')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-e2e-p-'))
  process.env.NECO_HOME = path.join(dir, 'home')
  process.env.NECO_USER = 'angel'
  const root = createDemo(path.join(dir, 'ludocon'))
  const server = createServer({ root, assets })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
  t.after(() => closeFixture(browser, server, dir))
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base + '/issue/LUDO-12')
  await page.locator('.prop-row').first().waitFor()
  const a = await page.locator('.prop-row[data-prop="reporter"] dt').boundingBox()
  const b = await page.locator('.prop-row[data-prop="assignee"]').boundingBox()
  await page.mouse.move(a.x + 20, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + 20, a.y - 20, { steps: 5 })
  await page.mouse.move(b.x + 30, b.y + 4, { steps: 12 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector('.prop-row')?.getAttribute('data-prop') === 'reporter')
  for (let i = 0; i < 30 && !new Project(root, 'angel').config().propOrder; i++) await page.waitForTimeout(100)
  assert.deepEqual(new Project(root, 'angel').config().propOrder.slice(0, 2), ['reporter', 'assignee'])
  // El orden se aplica también en otra issue
  await page.goto(base + '/issue/LUDO-3')
  await page.locator('.prop-row').first().waitFor()
  assert.equal(await page.locator('.prop-row').first().getAttribute('data-prop'), 'reporter')
  assert.deepEqual(errors, [])
})

test('checklist deprisa: una lectura atrasada no deshace lo que se acaba de hacer', { skip: !chrome && 'Sin Chrome' }, async () => {
  const { chromium } = await import('playwright-core')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-checklist-'))
  process.env.NECO_HOME = path.join(dir, 'home')
  process.env.NECO_USER = 'angel'
  const root = createDemo(path.join(dir, 'ludocon'))
  const server = createServer({ root, assets })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.address().port}/board?selected=LUDO-14`)
    const panel = page.locator('.side-panel')
    await panel.getByRole('button', { name: 'Checklist', exact: true }).click()
    // Las lecturas de la issue tardan en llegar, con lo que había al pedirlas.
    await page.route(/\/api\/issues\/LUDO-14$/, async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const response = await route.fetch().catch(() => null)
      await new Promise((r) => setTimeout(r, 300))
      if (response) await route.fulfill({ response }).catch(() => {})
    })
    // Cuántas tareas hay en pantalla en cada momento: solo puede subir.
    await page.evaluate(() => { window.seen = [0]; new MutationObserver(() => { const n = document.querySelectorAll('.side-panel .task').length; if (n !== window.seen.at(-1)) window.seen.push(n) }).observe(document.body, { childList: true, subtree: true }) })
    const add = panel.locator('.task-add input')
    for (const t of ['Una', 'Dos', 'Tres', 'Cuatro']) { await add.fill(t); await add.press('Enter'); await page.waitForTimeout(170) }
    await panel.getByRole('checkbox', { name: /Una/ }).check()
    await page.waitForTimeout(900)
    assert.deepEqual(await page.evaluate(() => window.seen), [0, 1, 2, 3, 4])
    assert.match(fs.readFileSync(path.join(root, 'issues', 'LUDO-14.md'), 'utf8'), /\[x\] Una"\s+- "\[ \] Dos"\s+- "\[ \] Tres"\s+- "\[ \] Cuatro"/)
  } finally { await closeFixture(browser, server, dir) }
})
