// Estima los tokens (≈ caracteres / 4) del contexto generado en el runtime.
import fs from 'node:fs';
import path from 'node:path';

const rt = process.env.NECO_RUNTIME;
const track = path.join(rt || '', '.neco-generated.json');
if (process.argv.includes('--health')) {
  if (!rt || !fs.existsSync(track)) { console.error('Runtime sin instalar: ejecuta `neco install`'); process.exit(1); }
  console.log('Runtime instalado'); process.exit(0);
}
if (!fs.existsSync(track)) { console.error('Runtime sin instalar: ejecuta `neco install`'); process.exit(1); }
const top = Number(process.argv[process.argv.indexOf('--top') + 1]) || 10;
const files = JSON.parse(fs.readFileSync(track, 'utf8'));
const groups = {
  'Siempre cargado': (f) => /^(AGENTS|CLAUDE|GEMINI)\.md$/.test(f),
  'Claude Code': (f) => f.startsWith('.claude/') || f === '.mcp.json',
  OpenCode: (f) => f.startsWith('.opencode/') || f === 'opencode.json',
  'Codex / .agents': (f) => f.startsWith('.codex/') || f.startsWith('.agents/'),
  'Gemini CLI': (f) => f.startsWith('.gemini/'),
};
const tok = (f) => Math.ceil(fs.readFileSync(path.join(rt, f), 'utf8').length / 4);
const sizes = files.filter((f) => fs.existsSync(path.join(rt, f))).map((f) => ({ f, t: tok(f) }));
console.log('Tokens aproximados (caracteres/4)\n');
for (const [g, test] of Object.entries(groups)) {
  const s = sizes.filter((x) => test(x.f));
  if (s.length) console.log(`${g.padEnd(18)} ${String(s.reduce((a, b) => a + b.t, 0)).padStart(7)}  (${s.length} ficheros)`);
}
console.log(`\nTop ${top} ficheros:`);
for (const x of sizes.sort((a, b) => b.t - a.t).slice(0, top)) console.log(`${String(x.t).padStart(7)}  ${x.f}`);
console.log('\nNota: skills, agentes y comandos solo se cargan completos cuando se usan; AGENTS.md se carga siempre.');
