// neco init -i: las preguntas, sus valores por defecto y lo que devuelve.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough, Writable } from 'node:stream';
import { choose, initWizard, slugify } from '../src/init-wizard.js';

/** Responde a cada pregunta (las que acaban en «: ») con la siguiente respuesta de la lista. */
function scripted(answers) {
  const input = new PassThrough();
  const queue = [...answers];
  let text = '';
  const output = new Writable({
    write(chunk, _, done) {
      text += chunk;
      if (String(chunk).endsWith(': ')) setImmediate(() => input.write(`${queue.shift() ?? ''}\n`));
      done();
    },
  });
  return { input, output, text: () => text, left: () => queue.length };
}

test('init -i: pregunta, acepta los valores por defecto con Intro y devuelve los ajustes', async () => {
  const io = scripted(['Mi Tienda', '', '2, claude', '2', 'zzz', '', 'n', 's', 'open', '', 'https://example.com/tienda.git', '']);
  const w = await initWizard({}, { input: io.input, output: io.output, installed: (id) => id === 'opencode' });
  assert.deepEqual(w, {
    name: 'Mi Tienda', folder: 'mi-tienda', assistants: ['claude', 'opencode'], memory: 'facts',
    planner: false, docs: true, permissions: 'open', git: true, remote: 'https://example.com/tienda.git',
  });
  assert.equal(io.left(), 0);
  assert.match(io.text(), /OpenCode · instalado/);
  assert.match(io.text(), /Escribe el número o el nombre/, 'una respuesta que no está en la lista se vuelve a preguntar');
});

test('init -i: cancelar al final no crea nada', async () => {
  const io = scripted(['demo', '.', '', '', '', '', '', 'n', 'n']);
  assert.equal(await initWizard({}, { input: io.input, output: io.output }), null);
});

test('init -i: utilidades', () => {
  assert.equal(slugify('Mi Tienda Ñandú'), 'mi-tienda-nandu');
  const opts = [{ id: 'strict', label: 'Prudente' }, { id: 'open', label: 'Sin preguntas' }];
  assert.equal(choose('2', opts), 'open');
  assert.equal(choose('prudente', opts), 'strict');
  assert.equal(choose('9', opts), null);
});
