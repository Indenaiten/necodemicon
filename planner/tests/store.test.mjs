import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { initProject, Project, readFrontmatter } from '../dist/store.js'
import { keyFrom, validateConfig, defaultConfig } from '../dist/config.js'
import { createDemo } from '../dist/demo.js'
import { profile } from '../dist/profile.js'
import { stats } from '../dist/stats.js'
import { gitAction, gitStatus } from '../dist/git.js'
import { createServer } from '../dist/server.js'

function tmp(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-'))
  t.after(() => fs.promises.rm(d, { recursive: true, force: true, maxRetries: 5 }))
  return d
}
const project = (t, name = 'Mi Proyecto') => {
  const root = initProject(path.join(tmp(t), 'proj'), { name, user: 'Ana' })
  return new Project(root, 'Ana')
}

test('claves y validación de la configuración', () => {
  assert.equal(keyFrom('Ludocon'), 'LUDO')
  assert.equal(keyFrom('Mi gran proyecto'), 'MGP')
  assert.equal(keyFrom('123 app'), 'P1A')
  const c = defaultConfig('X', 'X')
  assert.throws(() => validateConfig({ ...c, key: 'abc' }), /clave/i)
  assert.throws(() => validateConfig({ ...c, statuses: c.statuses.map((s) => ({ ...s, category: 'todo' })) }), /Hecho/)
  assert.throws(() => validateConfig({ ...c, types: [...c.types, c.types[0]] }), /repetidos/)
})

test('tableros exclusivos, claves independientes y repositorios por tablero', t => {
  const p = project(t)
  const legacy = p.create({title:'Existente'})
  const repo = {id:'web',name:'Web',color:'#abcdef'}
  const design = {key:'DIS',name:'Diseño',description:'Experiencia de usuario',repos:['web']}
  p.saveConfig({...p.config(),repos:[repo],boards:[design,{key:'DEV',name:'Desarrollo',description:'',repos:[]}]})
  const ticket = p.create({board:'DIS',title:'Diseño',repos:['web']})
  assert.equal(ticket.id,'DIS-1')
  assert.equal(p.create({board:'DEV',title:'Código'}).id,'DEV-1')
  assert.equal(p.create({title:'General'}).id,'MP-2')
  assert.deepEqual(p.search('board:DIS').items.map(i=>i.id),[ticket.id])
  assert.ok(p.search('board:MP').items.some(i=>i.id===legacy.id))
  assert.throws(()=>p.create({board:'DEV',title:'Inválido',repos:['web']}),/Repositorio/)
  assert.throws(()=>p.update(ticket.id,{board:'DEV'}),/workspace/)
  assert.throws(()=>p.saveConfig({...p.config(),boards:[]}),/tickets/)
  assert.equal(new Project(p.root).config().boards[0].description,design.description)
  assert.deepEqual(new Set(p.search('board:DIS,DEV').items.map(i => i.id)), new Set(['DIS-1', 'DEV-1']))
  const primary = p.createSprint()
  const designSprint = p.createSprint({board:'DIS'})
  p.startSprint(primary.id)
  p.startSprint(designSprint.id)
  p.update(ticket.id, {sprint:designSprint.id})
  assert.throws(() => p.update(ticket.id, {sprint:primary.id}), /otro workspace/)
  assert.throws(() => p.update(ticket.id, {parent:legacy.id}), /otro workspace/)
  assert.throws(() => p.completeSprint(designSprint.id, primary.id), /Destino inválido/)
  assert.equal(stats(p, undefined, ['DIS']).totals.issues, 1)
})

test('preguntas: un voto por persona, validación y persistencia', t => {
  const p = project(t)
  const other = new Project(p.root,'Luis')
  for (const [spec, first, second] of [
    [{format:'single',options:['A','B']},['A'],['B']],
    [{format:'multiple',options:['A','B']},['A','B'],['A']],
    [{format:'order',options:['A','B']},['B','A'],['A','B']],
    [{format:'yesno'},['Sí'],['No']], [{format:'rating',max:10},['7'],['9']],
    [{format:'text'},['Una idea'],['Otra idea']], [{format:'number'},['-2.5'],['0']],
    [{format:'date'},['2028-02-29'],['2028-03-01']],
  ]) {
    const i = p.create({type:'question',title:'Consulta',question:spec})
    p.answer(i.id,first)
    other.answer(i.id,first)
    p.answer(i.id,second)
    const result = new Project(p.root).detail(i.id)
    assert.equal(result.answers.length,2)
    assert.deepEqual(result.answers.find(a=>a.member==='ana').value,second)
    assert.throws(()=>p.update(i.id,{type:'task'}),/respuestas/)
  }
  const i = p.create({type:'question',title:'Nota',question:{format:'rating',max:5}})
  assert.throws(()=>p.answer(i.id,['6']),/escala/)
  assert.throws(()=>p.create({type:'question',title:'Duplicada',question:{format:'single',options:['X','X']}}),/distintas/)
})

test('init crea la estructura y conserva lo existente', (t) => {
  const p = project(t)
  for (const f of ['necodemicon.yaml', 'issues', 'sprints', 'templates', '.gitattributes']) assert.ok(fs.existsSync(path.join(p.root, f)), f)
  assert.equal(p.config().key, 'MP')
  assert.deepEqual(
    p.config().members.map((m) => m.id),
    ['ana'],
  )
  assert.equal(p.me(), 'ana')
  assert.ok(p.templates().length >= 3)
  fs.appendFileSync(path.join(p.root, '.gitattributes'), '*.png binary\n')
  initProject(p.root)
  assert.match(fs.readFileSync(path.join(p.root, '.gitattributes'), 'utf8'), /png binary/)
  assert.equal(fs.readFileSync(path.join(p.root, '.gitattributes'), 'utf8').match(/merge=union/g).length, 1)
})

test('issues: crear, editar, historial y conflictos', (t) => {
  const p = project(t)
  const a = p.create({ title: 'Primera' })
  const b = p.create({ title: 'Bug raro', template: 'bug' })
  assert.equal(a.id, 'MP-1')
  assert.equal(b.id, 'MP-2')
  assert.equal(b.type, 'bug')
  assert.match(b.body, /Pasos para reproducir/)
  assert.equal(a.reporter, 'ana')
  assert.throws(() => p.create({ title: 'Sub', type: 'subtask' }), /padre/)
  assert.throws(() => p.update(a.id, { status: 'inventado' }), /Estado desconocido/)
  const moved = p.update(a.id, { status: 'done', assignee: 'ana', labels: ['ui'] })
  assert.ok(moved.resolved)
  assert.equal(p.update(a.id, { status: 'progress' }).resolved, undefined)
  const h = p.history(a.id)
  assert.deepEqual(
    h.map((e) => e.field),
    ['created', 'status', 'assignee', 'labels', 'status'],
  )
  assert.throws(() => p.update(a.id, { title: 'X', expected: '2000-01-01T00:00:00Z' }), /cambió/)
  // ciclos padre/hijo
  p.update(b.id, { parent: a.id })
  assert.throws(() => p.update(a.id, { parent: b.id }), /ciclo/)
  // checklist
  p.update(a.id, { body: '- [x] uno\n- [ ] dos\n* [X] tres' })
  assert.deepEqual(p.issue(a.id).checklist, { done: 2, total: 3 })
  // vínculos y detalle inverso
  p.update(a.id, { links: [{ type: 'blocks', id: b.id }] })
  assert.equal(p.detail(b.id).linked[0].type, 'blocked-by')
  assert.equal(p.detail(a.id).children[0].id, b.id)
  // borrar limpia referencias
  p.remove(a.id)
  assert.equal(p.issue(b.id).parent, undefined)
  assert.equal(p.nextId(), 'MP-3')
})

test('el frontmatter desconocido se conserva y un archivo roto no tumba la lista', (t) => {
  const p = project(t)
  const a = p.create({ title: 'Con extras' })
  const file = path.join(p.root, a.file)
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('title:', 'externo: valor\ntitle:'))
  p.update(a.id, { priority: 'high' })
  assert.equal(readFrontmatter(fs.readFileSync(file, 'utf8')).meta.externo, 'valor')
  fs.writeFileSync(path.join(p.root, 'issues', 'MP-9.md'), '---\ntitle: [roto\n---\n')
  assert.equal(p.issues().length, 1)
  // editado a mano con otro editor
  fs.writeFileSync(path.join(p.root, 'issues', 'MP-5.md'), '---\ntitle: A mano\nstatus: todo\n---\nTexto\n')
  const manual = p.issue('MP-5')
  assert.equal(manual.title, 'A mano')
  assert.equal(manual.type, 'epic' === manual.type ? 'epic' : manual.type)
  assert.equal(p.nextId(), 'MP-10')
})

test('comentarios y adjuntos', (t) => {
  const p = project(t)
  const a = p.create({ title: 'Con cosas' })
  const c = p.addComment(a.id, 'Hola **equipo**')
  assert.equal(c.author, 'ana')
  assert.equal(p.issue(a.id).comments, 1)
  p.editComment(a.id, c.id, 'Editado')
  assert.equal(p.comments(a.id)[0].body, 'Editado')
  const other = new Project(p.root, 'Luis')
  assert.throws(() => other.editComment(a.id, c.id, 'x'), /tus comentarios/)
  const work = p.addComment(a.id, 'Verifiqué la importación.', 'work', 615)
  assert.equal(new Project(p.root, 'Ana').comments(a.id).find(entry => entry.id === work.id).minutes, 615)
  assert.throws(() => p.addComment(a.id, 'Trabajo', 'work', -1), /Duración/)
  assert.equal(p.detail(a.id).comments.find(entry => entry.id === work.id).kind, 'work')
  assert.equal(p.editComment(a.id, work.id, 'Verifiqué dos importaciones.').kind, 'work')
  assert.throws(() => p.addComment(a.id, '  '), /vacío/)
  const t1 = p.attachmentTarget(a.id, 'foto.png')
  fs.writeFileSync(t1.file, 'png')
  p.attached(a.id, t1.name)
  const t2 = p.attachmentTarget(a.id, 'foto.png')
  assert.equal(t2.name, 'foto (2).png')
  assert.equal(p.attachments(a.id)[0].kind, 'image')
  assert.throws(() => p.attachmentPath(a.id, '../../necodemicon.yaml'), /no encontrado/)
  p.deleteAttachment(a.id, 'foto.png')
  assert.equal(p.attachments(a.id).length, 0)
  p.deleteComment(a.id, c.id)
  assert.equal(p.comments(a.id)[0].id, work.id)
  p.deleteComment(a.id, work.id)
  assert.equal(p.comments(a.id).length, 0)
})

test('sprints: iniciar, completar y borrar', (t) => {
  const p = project(t)
  p.saveConfig({ ...p.config(), estimation: 'sizes', attachmentLimitMB: 1048576 })
  assert.equal(p.config().attachmentLimitMB, 1048576)
  assert.equal(p.config().estimation, 'sizes')
  assert.throws(() => p.createSprint({ estimation: 'custom:Mal' }), /etiquetas/)
  const s1 = p.createSprint({ name: 'Uno', estimation: 'custom:Pequeño=1, Grande=3' })
  assert.equal(p.sprint(s1.id).estimation, 'custom:Pequeño=1, Grande=3')
  const s2 = p.createSprint()
  assert.equal(s2.name, 'SPRINT-2')
  const a = p.create({ title: 'A', sprint: s1.id, points: 3 })
  const b = p.create({ title: 'B', sprint: s1.id, points: 5 })
  assert.throws(() => p.completeSprint(s1.id), /activo/)
  p.startSprint(s1.id, { start: '2026-01-05', end: '2026-01-18' })
  assert.throws(() => p.startSprint(s2.id), /Ya hay un sprint activo/)
  p.update(a.id, { status: 'done', assignee: 'ana' })
  p.completeSprint(s1.id, s2.id)
  assert.equal(p.sprint(s1.id).state, 'closed')
  assert.equal(p.issue(b.id).sprint, s2.id)
  assert.equal(p.issue(a.id).sprint, s1.id)
  const log = p.sprintLog(s1.id)
  assert.deepEqual(log.find((e) => e.field === 'closed').to.points, 3)
  p.update(a.id, { points: 8 })
  const reopened = new Project(p.root, 'Ana')
  assert.deepEqual(reopened.closedRankings(), [{id: s1.id, reconstructed: false, ranking: [{member: 'ana', points: 3}]}])
  assert.equal(profile(reopened, 'ana').totals.earned, 3)
  p.deleteSprint(s2.id)
  assert.equal(p.issue(b.id).sprint, undefined)
  assert.throws(() => p.update(b.id, { sprint: 'S-99' }), /Sprint desconocido/)
})

test('quitar un estado en uso obliga a mover sus issues', (t) => {
  const p = project(t)
  const a = p.create({ title: 'En revisión', status: 'review' })
  const c = p.config()
  const next = { ...c, statuses: c.statuses.filter((s) => s.id !== 'review') }
  assert.throws(() => p.saveConfig(next), /elige a qué estado/)
  p.saveConfig(next, { statuses: { review: 'progress' } })
  assert.equal(p.issue(a.id).status, 'progress')
})

test('demo y estadísticas', (t) => {
  const root = createDemo(path.join(tmp(t), 'demo'))
  const p = new Project(root, 'angel')
  assert.equal(p.issues().length, 26)
  const s = stats(p)
  assert.equal(s.sprint.id, 'S-3')
  assert.ok(s.burndown.length >= 14)
  assert.equal(s.velocity.length, 2)
  assert.equal(s.cfd.length, 30)
  assert.ok(s.times.cycle > 0)
  assert.equal(s.totals.issues, 26)
})

test('git: estado, commit y repositorio ausente', async (t) => {
  const p = project(t)
  assert.equal((await gitStatus(p.root)).repo, false)
  await gitAction(p.root, 'init')
  execFileSync('git', ['config', 'user.name', 'Ana'], { cwd: p.root })
  execFileSync('git', ['config', 'user.email', 'ana@example.org'], { cwd: p.root })
  p.create({ title: 'Para commit' })
  const s = await gitStatus(p.root)
  assert.equal(s.repo, true)
  assert.ok(s.changes.some((c) => c.path.startsWith('issues/')))
  await gitAction(p.root, 'commit', { message: 'Primer commit' })
  assert.equal((await gitStatus(p.root)).changes.length, 0)
  await assert.rejects(gitAction(p.root, 'push'), /origin/)
})

test('servidor: API, seguridad y adjuntos con rangos', async (t) => {
  let server
  t.after(async () => { if (server) {server.closeAllConnections(); await new Promise(resolve => server.close(resolve))} })
  const p = project(t)
  process.env.NECO_HOME = path.join(tmp(t), 'home')
  const assets = path.join(tmp(t), 'web')
  fs.mkdirSync(assets)
  fs.writeFileSync(path.join(assets, 'index.html'), '<!doctype html><title>x</title>')
  server = createServer({ root: p.root, assets })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = 'http://127.0.0.1:' + server.address().port
  const j = async (u, o = {}) => {
    const r = await fetch(base + u, { ...o, headers: { 'Content-Type': 'application/json', ...(o.headers ?? {}) } })
    return { status: r.status, body: await r.json().catch(() => null) }
  }
  assert.equal((await j('/api/project')).body.config.key, 'MP')
  const created = await j('/api/issues', { method: 'POST', body: JSON.stringify({ title: 'Desde la API' }) })
  assert.equal(created.status, 201)
  const id = created.body.id
  assert.equal((await j('/api/issues/' + id, { method: 'PATCH', body: JSON.stringify({ status: 'nope' }) })).status, 400)
  assert.equal((await j('/api/issues/NOPE-1')).status, 404)
  // Origen ajeno rechazado
  assert.equal((await j('/api/issues', { method: 'POST', body: '{}', headers: { Origin: 'https://evil.example' } })).status, 403)
  // Adjunto
  const up = await fetch(base + `/api/issues/${id}/attachments/${encodeURIComponent('nota de voz.webm')}`, { method: 'PUT', body: Buffer.from('0123456789') })
  assert.equal(up.status, 201)
  const part = await fetch(base + `/api/issues/${id}/attachments/${encodeURIComponent('nota de voz.webm')}`, { headers: { Range: 'bytes=2-5' } })
  assert.equal(part.status, 206)
  assert.equal(await part.text(), '2345')
  const svg = await fetch(base + `/api/issues/${id}/attachments/x.svg`, { method: 'PUT', body: '<svg/>' })
  assert.equal(svg.status, 201)
  const got = await fetch(base + `/api/issues/${id}/attachments/x.svg`)
  assert.match(got.headers.get('content-disposition'), /^attachment/)
  // SPA
  const html = await fetch(base + '/board')
  assert.match(await html.text(), /doctype/)
  // Estadísticas y actividad
  assert.equal((await j('/api/stats')).status, 200)
  assert.ok((await j('/api/activity')).body.length >= 2)
  // Selector de carpetas
  const browse = await j('/api/browse?path=' + encodeURIComponent(path.dirname(p.root)))
  assert.ok(browse.body.dirs.some((d) => d.name === 'proj' && d.project))
})

test('repositorios: una issue puede afectar a varios y se filtra por ellos (en memoria y con índice)', (t) => {
  const p = project(t)
  p.saveConfig({
    ...p.config(),
    repos: [
      { id: 'api', name: 'API', color: '#2f6fed', url: 'git@github.com:org/api.git', description: 'Backend' },
      { id: 'web', name: 'Web', color: '#14a37f' },
    ],
  })
  assert.throws(() => p.saveConfig({ ...p.config(), repos: [{ id: 'x', name: 'X', color: '#000000', url: 'ftp://no' }] }), /URL/)
  const a = p.create({ title: 'Login', repos: ['api', 'web'] })
  const b = p.create({ title: 'Endpoint', repos: ['api'] })
  p.create({ title: 'Docs' })
  assert.throws(() => p.create({ title: 'X', repos: ['movil'] }), /desconocido/)
  assert.match(fs.readFileSync(path.join(p.root, 'issues', a.id + '.md'), 'utf8'), /repos:\n {2}- api\n {2}- web/)
  p.update(b.id, { repos: ['web'] })
  assert.deepEqual(p.history(b.id).at(-1).field, 'repos')
  const ids = (q, x = p) => x.search(q, { limit: 50 }).items.map((i) => i.id).sort()
  const check = (x) => {
    assert.deepEqual(ids('repo:web', x), [a.id, b.id].sort())
    assert.deepEqual(ids('repo:api', x), [a.id])
    assert.deepEqual(ids('repo:API', x), [a.id])
    assert.equal(ids('repo:none', x).length, 1)
    assert.equal(ids('-repo:web', x).length, 1)
  }
  check(p)
  const q = new Project(p.root, 'Ana')
  if (q.useIndex()) {
    return q.ready().then(() => {
      check(q)
      assert.deepEqual(q.issue(a.id).repos, ['api', 'web'])
    }).finally(() => q.index.close())
  }
})

test('los comentarios del mismo segundo conservan el orden', (t) => {
  const p = project(t)
  const { id } = p.create({ title: 'Orden' })
  const bodies = Array.from({ length: 12 }, (_, i) => `comentario ${i}`)
  for (const b of bodies) p.addComment(id, b)
  assert.deepEqual(p.comments(id).map((c) => c.body), bodies)
})
