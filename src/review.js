// `neco review`: revisión con IA de un cambio (la rama de un ticket, lo que está en el stage o el último commit).
// Lanza el agente code-reviewer sin interfaz, guarda el informe en .necodemicon/reviews/ y lo comenta en el ticket
// (y, con --comment-pr, en su PR).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { configDir } from './manifest.js';
import { prepare } from './launch.js';
import { resolveResources, loadResource, BUILTIN_MARKETPLACE } from './resources.js';
import { runHeadless } from './headless.js';
import { getRecord, workDirFor, defaultBase } from './branches.js';
import { NecoError, exists, git, writeText, today } from './util.js';

const MAX_DIFF = 150_000;

/** Diffs a revisar: [{ repo, label, diff }]. */
export function collectDiffs(root, ws, { key, base, staged = false } = {}) {
  if (key) {
    const rec = getRecord(root, key);
    if (!rec) throw new NecoError(`${key} no tiene branch. Empieza con \`neco work ${key}\` o revisa con --staged.`);
    return rec.repos.map((r) => {
      const dir = workDirFor(root, ws, key, r.name);
      const b = base || rec.base?.[r.name] || defaultBase(dir);
      return { repo: r.name, label: `${b}...${rec.branch}`, diff: git(dir, ['diff', '--no-color', `${b}...${rec.branch}`]).raw };
    }).filter((d) => d.diff.trim());
  }
  if (!git(root, ['rev-parse', '--is-inside-work-tree']).ok) throw new NecoError('La raíz del proyecto no es un repositorio git: indica un ticket con branch.');
  if (staged) return [{ repo: '.', label: 'stage', diff: git(root, ['diff', '--staged', '--no-color']).raw }].filter((d) => d.diff.trim());
  if (base) return [{ repo: '.', label: `${base}...HEAD`, diff: git(root, ['diff', '--no-color', `${base}...HEAD`]).raw }].filter((d) => d.diff.trim());
  return [{ repo: '.', label: 'último commit', diff: git(root, ['show', '--no-color', 'HEAD']).raw }].filter((d) => d.diff.trim());
}

/** Instrucciones del revisor: el agente del proyecto si existe; si no, el del marketplace integrado. */
function reviewer(root, m) {
  const local = resolveResources(root, m).resources.agents.find((a) => a.name === 'code-reviewer' && !a.missing);
  if (local) return { agent: 'code-reviewer', instructions: null };
  const builtin = loadResource(BUILTIN_MARKETPLACE, 'agents', 'code-reviewer');
  return { agent: null, instructions: builtin?.body || 'Eres un revisor de código senior.' };
}

export function buildTask(diffs, { key, title, instructions }) {
  let budget = MAX_DIFF;
  const parts = diffs.map((d) => {
    const body = d.diff.length > budget ? `${d.diff.slice(0, Math.max(0, budget))}\n… (diff recortado)` : d.diff;
    budget -= body.length;
    return `### ${d.repo} (${d.label})\n\n\`\`\`diff\n${body}\n\`\`\``;
  });
  return [
    instructions ? `${instructions.trim()}\n` : null,
    `Revisa este cambio${key ? ` del ticket ${key}${title ? ` «${title}»` : ''}` : ''}. Puedes leer los ficheros del proyecto si necesitas contexto, pero no modifiques nada.`,
    'Responde en Markdown: un resumen de una línea con el veredicto (✅ listo, ⚠️ con cambios menores o ❌ necesita cambios) y después los hallazgos ordenados por severidad, cada uno con fichero:línea, el problema y la propuesta.',
    '', ...parts,
  ].filter((x) => x !== null).join('\n');
}

/**
 * Revisa el cambio. Devuelve { file, report, code, usage }.
 * onOutput(stream, línea) recibe la salida en vivo.
 */
export async function review(root, ws, { key, base, staged = false, assistant, commentPr = false, onOutput = () => {}, plannerFn } = {}) {
  key = key ? String(key).toUpperCase() : null;
  const { m, id, cwd } = prepare(root, ws, assistant);
  if (!exists(path.join(cwd, 'AGENTS.md'))) throw new NecoError('El runtime no está instalado. Ejecuta `neco install` primero.');
  let title = null, pl = null;
  if (key && plannerFn) {
    pl = await plannerFn(root);
    if (!pl.p.exists(key)) throw new NecoError(`No existe el ticket ${key}`);
    title = pl.p.issue(key).title;
  }
  const diffs = collectDiffs(root, ws, { key, base, staged });
  if (!diffs.length) throw new NecoError('No hay cambios que revisar.');
  const { agent, instructions } = reviewer(root, m);
  const task = buildTask(diffs, { key, title, instructions });
  onOutput('stdout', `Revisando ${diffs.map((d) => `${d.repo} (${d.label})`).join(', ')} con ${id}…`);
  const r = await runHeadless({ assistant: id, cwd, task, agent, auto: false, onOutput });
  if (r.code !== 0 && !r.text) throw new NecoError(`El asistente terminó con código ${r.code}: ${r.stderr.trim().split('\n').slice(-3).join(' ')}`);

  const report = `# Revisión${key ? ` de ${key}` : ''}\n\n${today()} · ${id}${agent ? ' · agente code-reviewer' : ''} · ${diffs.map((d) => `${d.repo} (${d.label})`).join(', ')}\n\n${r.text.trim()}\n`;
  const file = configDir(root, 'reviews', `${today()}-${key || (staged ? 'stage' : 'head')}-${Date.now().toString(36)}.md`);
  writeText(file, report);

  if (pl) {
    pl.p.addComment(key, `**Revisión con IA** (${id})\n\n${r.text.trim().slice(0, 20000)}`);
    await pl.flush();
  }
  const prComments = [];
  if (commentPr && key) {
    for (const p of getRecord(root, key)?.prs || []) {
      if (!p.url || !/\/pull\/\d+/.test(p.url)) continue;
      const tmp = path.join(os.tmpdir(), `neco-review-${process.pid}.md`);
      fs.writeFileSync(tmp, report);
      const g = spawnSync('gh', ['pr', 'comment', p.url, '--body-file', tmp], { encoding: 'utf8', windowsHide: true });
      fs.rmSync(tmp, { force: true });
      prComments.push({ url: p.url, ok: g.status === 0 });
    }
  }
  return { file, report, code: r.code, usage: r.usage, prComments };
}
