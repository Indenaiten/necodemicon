import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { initProject, Project } from '../dist/store.js'

function setup(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-s-'))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  const root = initProject(path.join(d, 'p'), { name: 'Demo', user: 'Ana' })
  const p = new Project(root, 'Ana')
  const c = p.config()
  p.saveConfig({
    ...c,
    members: [...c.members, { id: 'marta', name: 'Marta Gómez', email: 'marta@ejemplo.es' }],
    fields: [...(c.fields ?? []), { id: 'cliente', name: 'Cliente', type: 'text' }],
  })
  const a = p.create({ title: 'Validar el email del registro', body: 'El formulario acepta direcciones sin arroba.' })
  const b = p.create({ title: 'Pantalla de pagos', body: 'Rediseño completo.', tasks: [{ text: 'Probar con tarjeta caducada', done: false }] })
  const cc = p.create({ title: 'Exportar informes', fields: { cliente: 'Acme Logística' }, assignee: 'marta' })
  const d2 = p.create({ title: 'Migración de la base de datos' })
  p.addComment(d2.id, 'Ojo: la migración rompe los índices de búsqueda en producción.')
  p.addComment(a.id, 'Hablado con Marta, lo revisamos el lunes.')
  return { root, p, ids: { a: a.id, b: b.id, c: cc.id, d: d2.id } }
}

function checks(p, ids) {
  const s = (q) => p.searchAll(q)
  const issueIds = (q) => s(q).issues.items.map((i) => i.id)
  // Título (sin tildes ni mayúsculas, por prefijo)
  assert.equal(issueIds('validar')[0], ids.a)
  assert.equal(issueIds('MIGRACION')[0], ids.d)
  assert.equal(issueIds('pag')[0], ids.b)
  // Descripción
  assert.ok(issueIds('arroba').includes(ids.a))
  // Checklist
  assert.ok(issueIds('caducada').includes(ids.b))
  // Campo personalizado
  assert.ok(issueIds('acme').includes(ids.c))
  assert.ok(issueIds('logistica').includes(ids.c))
  // Comentarios: la issue aparece y el comentario también
  assert.ok(issueIds('indices produccion').includes(ids.d))
  const r = s('índices producción')
  assert.equal(r.comments.total, 1)
  assert.equal(r.comments.items[0].issue, ids.d)
  assert.match(r.comments.items[0].snippet, /índices de búsqueda/)
  // Varias palabras: todas tienen que estar
  assert.equal(s('migración pagos').issues.total, 0)
  // Personas
  const m = s('marta')
  assert.deepEqual(m.people.map((x) => x.id), ['marta'])
  assert.equal(m.people[0].open, 1)
  assert.equal(m.comments.items[0].issue, ids.a)
  assert.equal(s('ejemplo.es').people.length, 1)
  // Clave y número
  assert.equal(issueIds(ids.c)[0], ids.c)
  assert.equal(issueIds(ids.c.split('-')[1])[0], ids.c)
  // El título pesa más que la descripción
  const t2 = p.create({ title: 'Arroba en el login', body: '' })
  assert.equal(issueIds('arroba')[0], t2.id)
  // Filtros + texto
  assert.deepEqual(issueIds('acme assignee:marta'), [ids.c])
  assert.deepEqual(issueIds('acme assignee:me'), [])
}

test('búsqueda general en memoria', (t) => {
  const { p, ids } = setup(t)
  checks(p, ids)
})

test('búsqueda general con índice', async (t) => {
  const { root, ids } = setup(t)
  const q = new Project(root, 'Ana')
  if (!q.useIndex()) return t.skip('sin node:sqlite')
  await q.ready()
  t.after(() => q.index?.close?.())
  checks(q, ids)
  // Un comentario nuevo se encuentra al momento
  q.addComment(ids.b, 'Falla con Visa electrón')
  assert.equal(q.searchAll('electron').comments.total, 1)
  assert.ok(q.searchAll('electron').issues.items.some((i) => i.id === ids.b))
  // Un campo cambiado también
  q.update(ids.c, { fields: { cliente: 'Globex' } })
  assert.equal(q.searchAll('acme').issues.total, 0)
  assert.equal(q.searchAll('globex').issues.items[0].id, ids.c)
})

test('campos personalizados de todos los tipos: guardar, filtrar y buscar', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-f-'))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  const root = initProject(path.join(d, 'p'), { name: 'Demo', user: 'Ana' })
  const p = new Project(root, 'Ana')
  const c = p.config()
  const me = p.me()
  p.saveConfig({
    ...c,
    members: [...c.members, { id: 'marta', name: 'Marta Gómez' }, { id: 'luis', name: 'Luis' }],
    fields: [
      { id: 'cliente', name: 'Cliente', type: 'select', options: ['Acme', 'Globex'] },
      { id: 'plataformas', name: 'Plataformas', type: 'multiselect', options: ['iOS', 'Android', 'Web'] },
      { id: 'revisor', name: 'Revisor', type: 'user' },
      { id: 'testers', name: 'Testers', type: 'users' },
      { id: 'entrega', name: 'Entrega', type: 'date' },
      { id: 'demo', name: 'Demo', type: 'datetime' },
      { id: 'hora', name: 'Hora', type: 'time' },
      { id: 'urgente', name: 'Urgente', type: 'checkbox' },
      { id: 'coste', name: 'Coste', type: 'number' },
      { id: 'nota', name: 'Nota', type: 'rating' },
      { id: 'contacto', name: 'Contacto', type: 'email' },
      { id: 'notas', name: 'Notas', type: 'textarea' },
    ],
  })
  assert.throws(() => p.saveConfig({ ...p.config(), fields: [{ id: 'x', name: 'X', type: 'select' }] }), /opción/)
  assert.throws(() => p.saveConfig({ ...p.config(), fields: [{ id: 'x', name: 'X', type: 'raro' }] }), /Tipo inválido/)
  const a = p.create({
    title: 'Con todo',
    fields: {
      cliente: 'acme',
      plataformas: 'ios, web',
      revisor: 'marta',
      testers: ['Luis', 'me'],
      entrega: '2026-12-20',
      demo: '2026-12-18 9:30',
      hora: '9.05',
      urgente: 'sí',
      coste: '12,5',
      nota: 4,
      contacto: 'ana@acme.io',
      notas: 'Pedir el logotipo en SVG',
    },
  })
  const b = p.create({ title: 'Sin nada', fields: { cliente: 'Globex', urgente: false, coste: 3 } })
  const f = p.issue(a.id).fields
  assert.deepEqual(f, {
    cliente: 'Acme',
    plataformas: ['iOS', 'Web'],
    revisor: 'marta',
    testers: ['luis', me],
    entrega: '2026-12-20',
    demo: '2026-12-18T09:30',
    hora: '09:05',
    urgente: true,
    coste: 12.5,
    nota: 4,
    contacto: 'ana@acme.io',
    notas: 'Pedir el logotipo en SVG',
  })
  assert.equal(p.issue(b.id).fields.urgente, undefined)
  assert.throws(() => p.update(a.id, { fields: { ...f, cliente: 'Initech' } }), /no es una opción/)
  assert.throws(() => p.update(a.id, { fields: { ...f, revisor: 'nadie-asi' } }), /no es nadie/)
  assert.throws(() => p.update(a.id, { fields: { ...f, entrega: 'mañana' } }), /AAAA-MM-DD/)
  const check = (x) => {
    const ids = (q) => x.search(q, { limit: 50 }).items.map((i) => i.id).sort()
    assert.deepEqual(ids('cliente:acme'), [a.id])
    assert.deepEqual(ids('plataformas:web'), [a.id])
    assert.deepEqual(ids('plataformas:android'), [])
    assert.deepEqual(ids('revisor:marta'), [a.id])
    assert.deepEqual(ids('revisor:"Marta Gómez"'), [a.id])
    assert.deepEqual(ids('testers:me'), [a.id])
    assert.deepEqual(ids('revisor:none'), [b.id])
    assert.deepEqual(ids('urgente:si'), [a.id])
    assert.deepEqual(ids('urgente:no'), [b.id])
    assert.deepEqual(ids('coste:>10'), [a.id])
    assert.deepEqual(ids('coste:<=3'), [b.id])
    assert.deepEqual(ids('entrega:<2026-12-31'), [a.id])
    assert.deepEqual(ids('demo:2026-12-18'), [a.id])
    assert.deepEqual(ids('nota:>=4'), [a.id])
    assert.deepEqual(ids('-cliente:acme'), [b.id])
    // Texto libre: valores y nombres de personas
    assert.deepEqual(ids('logotipo'), [a.id])
    assert.deepEqual(ids('gomez'), [a.id])
    assert.deepEqual(ids('globex'), [b.id])
  }
  check(p)
  const q = new Project(root, 'Ana')
  if (q.useIndex()) {
    await q.ready()
    check(q)
    q.index?.close?.()
  }
})
