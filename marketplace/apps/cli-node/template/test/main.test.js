import { test } from 'node:test';
import assert from 'node:assert/strict';
import { main } from '../src/main.js';

const correr = async (...argv) => {
  const fuera = [], fallos = [];
  const codigo = await main(argv, { log: (t) => fuera.push(t), error: (t) => fallos.push(t) });
  return { codigo, fuera: fuera.join('\n'), fallos: fallos.join('\n') };
};

test('comando con opciones y en JSON', async () => {
  assert.deepEqual(await correr('saluda', 'Ana'), { codigo: 0, fuera: 'Hola, Ana', fallos: '' });
  assert.equal((await correr('saluda', '-m')).fuera, 'HOLA, MUNDO');
  assert.deepEqual(JSON.parse((await correr('saluda', 'Ana', '--json')).fuera), { saludo: 'Hola, Ana' });
});

test('ayuda y errores con su código', async () => {
  assert.match((await correr()).fuera, /saluda \[nombre\]/);
  assert.equal((await correr('nada')).codigo, 2);
  assert.equal((await correr('toString')).codigo, 2);
  assert.equal((await correr('saluda', '--rara')).codigo, 2);
});
