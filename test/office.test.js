// Oficina por dentro: lo que pasa en una sesión, según lo que guarda cada asistente, y los avatares.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-office-home-')), root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-office-'));
let act, tr, av;
const now = Date.now(), at = (s) => new Date(now - 60e3 + s * 1000).toISOString();
const put = (file, lines) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n'); };
before(async () => {
  Object.assign(process.env, { NECO_HOME: path.join(HOME, 'neco'), NECO_USAGE_HOME: HOME });
  [act, tr, av] = await Promise.all(['activity', 'transcript', 'avatars'].map((x) => import(`../src/${x}.js`)));
  (await import('../src/manifest.js')).initProject(root, { name: 'Demo', assistants: ['claude'] });
  put(path.join(act.activityDir(root), `${act.dayOf(new Date(now))}.jsonl`), [
    { at: at(0), assistant: 'claude', event: 'session-start', session: 'ses-claude', terminal: 'abc' }, { at: at(1), assistant: 'claude', event: 'prompt', session: 'ses-claude', text: 'Hola' },
    { at: at(2), assistant: 'claude', event: 'tool', session: 'ses-claude', tool: 'Task', target: 'Revisar', agent: 'revisor' },
    { at: at(3), assistant: 'gemini', event: 'prompt', session: 'ses-gemini', text: 'Arregla' }, { at: at(4), assistant: 'gemini', event: 'tool', session: 'ses-gemini', tool: 'write_file', target: 'src/a.js' }, { at: at(5), assistant: 'gemini', event: 'tool-end', session: 'ses-gemini', tool: 'write_file', failed: true },
    { at: at(6), assistant: 'claude', event: 'tool', session: 'ses-ajena', tool: 'Read', target: 'x' },
  ]);
});
after(() => { for (const d of [HOME, root]) fs.rmSync(d, { recursive: true, force: true }); });

const line = (type, content, extra) => ({ type, cwd: root, timestamp: at(1), message: { role: type, content, ...extra } });
const file = (s) => path.join(HOME, '.claude', 'projects', 'demo', `${s}.jsonl`);

test('oficina: las sesiones vivas dicen su terminal y qué subagentes trabajan', () => {
  const s = act.liveSessions(root, { now }).find((x) => x.session === 'ses-claude');
  assert.deepEqual([s.terminal, s.helpers, s.kind], ['abc', ['revisor'], 'delegate']);
  const past = act.pastSessions(root);
  assert.deepEqual(past.map((x) => x.session).sort(), ['ses-ajena', 'ses-claude', 'ses-gemini']);
  assert.deepEqual([past.find((x) => x.session === 'ses-gemini').files, past.find((x) => x.session === 'ses-gemini').failed], [1, 1]);
});

test('oficina: una sesión de Claude Code se lee de su registro, y solo lo nuevo', async () => {
  put(file('ses-claude'), [
    line('user', 'Hola, ¿qué tal? ñ'), { ...line('user', '<command-name>/clear</command-name>') }, { ...line('user', 'oculto'), isMeta: true },
    line('assistant', [{ type: 'text', text: 'Lo miro' }, { type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: path.join(root, 'src', 'a.js'), old_string: 'a', new_string: 'b' } }], { id: 'm1', model: 'claude-x', usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 90 } }),
    line('user', [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: 'hecho' }], is_error: false }]),
  ]);
  const t = await tr.transcript(root, { assistant: 'claude', session: 'ses-claude' });
  assert.equal(t.source, 'claude');
  assert.deepEqual(t.items.map((x) => [x.who, x.type]), [['you', 'text'], ['ai', 'text'], ['ai', 'tool']]);
  assert.deepEqual([t.items[2].file, t.items[2].input, t.items[2].output, t.items[2].done], ['src/a.js', '- a\n+ b', 'hecho', true]);
  assert.deepEqual([t.files[0].path, t.files[0].inside, t.model, t.tokens, t.context], ['src/a.js', true, 'claude-x', { input: 100, output: 5 }, 100]);
  assert.deepEqual(await tr.transcript(root, { assistant: 'claude', session: 'ses-claude', rev: t.rev }), { same: true });

  // Una línea que llega a medias, partida dentro de una «ñ», se junta con el resto.
  const buf = Buffer.from(`${JSON.stringify(line('assistant', [{ type: 'text', text: 'Mañana' }], { id: 'm2' }))}\n`), cutAt = buf.indexOf(0xc3) + 1;
  fs.appendFileSync(file('ses-claude'), buf.subarray(0, cutAt));
  assert.equal((await tr.transcript(root, { assistant: 'claude', session: 'ses-claude' })).items.length, 3);
  fs.appendFileSync(file('ses-claude'), buf.subarray(cutAt));
  assert.equal((await tr.transcript(root, { assistant: 'claude', session: 'ses-claude' })).items.at(-1).text, 'Mañana');
});

test('oficina: lo de otro proyecto no se enseña, y sin registro se usa lo que apuntaron los hooks', async () => {
  put(file('ses-ajena'), [{ ...line('user', 'secreto de otro sitio'), cwd: os.tmpdir() }]);
  const other = await tr.transcript(root, { assistant: 'claude', session: 'ses-ajena' });
  assert.equal(other.source, 'hooks');
  assert.ok(!JSON.stringify(other).includes('secreto'));
  put(file('ses-perdida'), [{ ...line('user', 'secreto'), cwd: os.tmpdir() }]);
  await assert.rejects(tr.transcript(root, { assistant: 'claude', session: 'ses-perdida' }), /No se ha encontrado/);
  await assert.rejects(tr.transcript(root, { assistant: 'claude', session: '../../x' }), /inválida/);
  const g = await tr.transcript(root, { assistant: 'gemini', session: 'ses-gemini' });
  assert.deepEqual([g.source, g.items.length, g.items[1].failed, g.files.length], ['hooks', 2, true, 1]);
});

test('oficina: una sesión de OpenCode, de la versión 2 y de la 1', () => {
  const v2 = tr.opencodeReel({ info: { title: 'T', location: { directory: root } }, messages: [{ type: 'user', text: 'Hola', time: { created: 1 } }, { type: 'assistant', model: { id: 'm' }, tokens: { input: 5, output: 2, cache: { read: 3 } }, content: [{ type: 'text', text: 'Voy' }, { type: 'tool', id: 'a', name: 'edit', state: { status: 'error', input: { filePath: 'x.js' }, content: [{ type: 'text', text: 'mal' }] } }] }] });
  assert.deepEqual(v2.items.map((x) => x.type), ['text', 'text', 'tool']);
  assert.deepEqual([v2.items[2].failed, v2.items[2].output, v2.files.size, v2.tokens.input], [true, 'mal', 1, 8]);
  const v1 = tr.opencodeReel({ info: { directory: root }, messages: [{ info: { role: 'user', time: { created: 1 } }, parts: [{ type: 'text', text: 'Hola' }] }, { info: { role: 'assistant', modelID: 'm' }, parts: [{ type: 'tool', callID: 'b', tool: 'bash', state: { status: 'completed', input: { command: 'ls' }, output: 'ok' } }] }] });
  assert.deepEqual([v1.items[0].who, v1.items[1].target, v1.items[1].output], ['you', 'ls', 'ok']);
});

test('avatares: se guardan en el manifiesto, siempre con valores que existen', () => {
  av.saveAvatar(root, 'agent:revisor', { kind: 2, skin: 99, hair: -4, color: 'x', raro: 1 });
  assert.deepEqual(av.avatars(root)['agent:revisor'], { kind: 2, skin: 6, hair: 0, hairColor: 0, top: 0, color: 0, extra: 0, face: 0 });
  assert.ok(fs.existsSync(path.join(root, 'manifest', 'avatars.yaml')));
  assert.throws(() => av.saveAvatar(root, '../x', {}), /inválido/);
  assert.deepEqual(av.saveAvatar(root, 'agent:revisor', null), {});
});
