// Temas: validación de lo que se sube, guardado en NECO_HOME y el CSS que se genera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NECO_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-th-home-'));
const { BUILTIN, cleanTheme, getTheme, listThemes, removeTheme, saveTheme, themeCss } = await import('../src/themes.js');
const { saveSettings, settings } = await import('../src/home.js');

test('temas: los incluidos son válidos y el arcano no cambia nada', () => {
  for (const t of BUILTIN) assert.doesNotThrow(() => t.id === 'arcano' || cleanTheme(t), t.id);
  assert.equal(themeCss(getTheme('arcano')), '');
  const css = themeCss(getTheme('oceano'));
  assert.match(css, /^html:root:not\(\[data-theme='dark'\]\)\{--accent:#0b6fb0;/);
  assert.match(css, /html\[data-theme='dark'\]\{--accent:#4cc3f0;/);
  assert.match(css, /--accent-soft:color-mix\(in srgb, #4cc3f0 14%, transparent\)/, 'los tonos suaves salen del acento');
  assert.match(css, /--field:color-mix/, 'el fondo de los campos sigue al tema en oscuro');
});

test('temas: un tema subido no puede meter CSS por su cuenta', () => {
  assert.throws(() => cleanTheme({ name: 'x', dark: { accent: 'red;} body{display:none' } }), /no vale/);
  assert.throws(() => cleanTheme({ name: 'x', dark: { bg: 'url(https://evil.example/a.png)' } }), /no vale/);
  assert.throws(() => cleanTheme({ name: 'x', dark: { bg: 'var(--x)' } }), /no vale/);
  assert.throws(() => cleanTheme({ name: 'x', dark: { 'font-family': 'Comic Sans' } }), /no es una variable/);
  assert.throws(() => cleanTheme({ name: 'x', light: {}, dark: {} }), /no cambia ningún color/);
  assert.throws(() => cleanTheme({ dark: { accent: '#fff' } }), /nombre/);
  assert.deepEqual(cleanTheme({ name: ' Mío ', dark: { '--accent': 'hsl(200 80% 50% / .9)', bg: '' } }).dark, { accent: 'hsl(200 80% 50% / .9)' });
});

test('temas: los propios se guardan, se sustituyen y se borran; el elegido vuelve al arcano', () => {
  const a = saveTheme({ name: 'Noche azul', dark: { accent: '#3bc9db' } });
  assert.equal(a.id, 'noche-azul');
  assert.equal(saveTheme({ name: 'Noche azul', dark: { accent: '#000000' } }).id, 'noche-azul-2', 'un nombre repetido no pisa al otro');
  saveTheme({ name: 'Noche azul', dark: { accent: '#228be6' } }, 'noche-azul');
  assert.equal(getTheme('noche-azul').dark.accent, '#228be6');
  assert.ok(fs.existsSync(path.join(process.env.NECO_HOME, 'themes', 'noche-azul.json')));
  assert.throws(() => saveTheme({ name: 'x', dark: { accent: '#fff' } }, 'oceano'), /incluidos no se cambian/);

  fs.writeFileSync(path.join(process.env.NECO_HOME, 'themes', 'roto.json'), '{ no es json');
  assert.match(listThemes().find((t) => t.id === 'roto').error, /JSON/);

  saveSettings({ skin: 'noche-azul' });
  assert.equal(settings().skin, 'noche-azul');
  saveSettings({ skin: '../fuera' });
  assert.equal(settings().skin, 'noche-azul', 'un id raro no se guarda');
  removeTheme('noche-azul');
  assert.equal(getTheme('noche-azul'), null);
  assert.throws(() => removeTheme('oceano'), /incluidos/);
});
