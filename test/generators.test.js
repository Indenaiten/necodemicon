// Snapshots de lo que genera `neco install` para cada asistente. Si un cambio en los generadores es intencionado,
// regenera las instantáneas con:  UPDATE_SNAPSHOTS=1 npm test   (y revisa el diff de test/snapshots/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initProject, updateRaw } from '../src/manifest.js';
import { install } from '../src/install.js';
import * as ops from '../src/ops.js';

const SNAP = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), 'snapshots');
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';
// Las instantáneas son las de Linux y macOS: en Windows, los MCP que lanzan «neco» irían a través de cmd /c.
process.env.NECO_PLATFORM = 'linux';
const ASSISTANTS = ['claude', 'opencode', 'codex', 'gemini', 'qwen', 'copilot', 'grok', 'kilo', 'kiro', 'kimi', 'vibe', 'muse', 'openharness'];

function walk(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  });
}

/** Proyecto con un recurso de cada tipo y permisos a medida, instalado para un asistente. */
function generate(assistant) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `neco-gen-${assistant}-`));
  initProject(root, { name: 'snap', assistants: [assistant] });
  for (const [kind, name] of [['agent', 'architect'], ['prompt', 'review-pr'], ['skill', 'write-tests'], ['rule', 'testing'], ['hook', 'git-status-on-stop'], ['mcp', 'context7']]) {
    ops.addResource(root, 'root', kind, name);
  }
  updateRaw(root, 'root', (m) => { m.permissions = { profile: 'standard', allow: ['shell:npm test'], deny: ['shell:rm -rf', 'web'] }; });
  install(root, 'root', { skipRepos: true });
  const rt = path.join(root, 'workspace', 'main');
  const files = {}, here = [];
  for (const rel of walk(rt).filter((f) => !f.startsWith('.git/') && !f.startsWith('repos/') && !f.includes('.neco-backup')).sort()) {
    files[rel] = fs.readFileSync(path.join(rt, rel), 'utf8')
      .split(root).join('<ROOT>').split(root.replace(/\\/g, '/')).join('<ROOT>').split(root.replace(/\\/g, '\\\\')).join('<ROOT>')
      .replace(/\r\n/g, '\n')
      .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, '<FECHA>');
    if (files[rel].includes('<ROOT>')) here.push(rel);
  }
  // La huella de lo que lleva la ruta del proyecto cambia en cada ejecución.
  const track = '.neco-generated.json';
  for (const rel of here) files[track] = files[track].replace(new RegExp(`("${rel.replace(/[.]/g, '\\.')}": )"\\w+"`), '$1"<HUELLA>"');
  fs.rmSync(root, { recursive: true, force: true });
  return files;
}

for (const a of ASSISTANTS) {
  test(`generador ${a}: coincide con la instantánea`, () => {
    const files = generate(a);
    const dir = path.join(SNAP, a);
    if (UPDATE || !fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
      for (const [rel, body] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), body);
      }
      return;
    }
    assert.deepEqual(Object.keys(files), walk(dir).sort(), `ficheros generados para ${a} (UPDATE_SNAPSHOTS=1 si el cambio es intencionado)`);
    for (const [rel, body] of Object.entries(files)) {
      assert.equal(body, fs.readFileSync(path.join(dir, rel), 'utf8').replace(/\r\n/g, '\n'), `${a}: ${rel} cambió (UPDATE_SNAPSHOTS=1 si es intencionado)`);
    }
  });
}
