// Tipos de memoria que ya no existen. Un proyecto que los use sigue funcionando en solo lectura hasta que se pase
// a la Memoria (`neco memory convert`): la IA lee lo que haya y nadie borra sus ficheros.
import fs from 'node:fs';
import path from 'node:path';
import { NecoError, exists, readText, walk } from '../util.js';
import decisions from './decisions.js';
import facts from './facts.js';
import { NOW } from './now.js';

export const OLD_SYSTEMS = { notes: 'Notas', journal: 'Diario de sesiones', lessons: 'Lecciones aprendidas', decisions: 'Decisiones', hindsight: 'Hindsight', engram: 'Engram', beads: 'Beads' };
const ENGINE = { hindsight: 'Hindsight', engram: 'Engram', beads: 'Beads' };
const START = { notes: ['MEMORY.md'], journal: [NOW], lessons: ['LESSONS.md'], decisions: ['INDEX.md'] };
const pages = (store) => (exists(store.dir) ? [...walk(store.dir)].filter((f) => f.endsWith('.md') && !f.startsWith('.git/')).sort((a, b) => (START[store.system]?.includes(b) || 0) - (START[store.system]?.includes(a) || 0) || a.localeCompare(b)) : []);

/** Un sistema retirado: se lee y se busca, pero no se escribe. */
export const legacySystem = (id) => ({
  id, name: OLD_SYSTEMS[id], old: true, description: 'Ya no se usa: pásala a la Memoria.',
  init() {}, pages, raw: () => [], lint: () => [], prompts: () => [],
  status: (store) => { const n = pages(store).length; return { pages: n, raw: 0, pending: [], facts: n, lastEntries: [] }; },
  addSource() { throw new NecoError(`La memoria de tipo ${OLD_SYSTEMS[id]} ya no se usa. Pásala a la Memoria con \`neco memory convert\` o desde la página Memoria.`); },
  instructions: (store, rel) => (ENGINE[id] ? `### Memoria "${store.name}"\n- El proyecto usaba ${ENGINE[id]}, que Necodemicon ya no gestiona. Ahora mismo no hay memoria: díselo al usuario si te pide recordar algo.`
    : `### Memoria "${store.name}" (\`${rel}/\`, solo lectura)\n- Lee \`${rel}/${START[id][0]}\` al empezar. Es de un tipo que ya no se usa: no escribas en ella.`),
  search: (store, q) => { const n = q.toLowerCase(); return pages(store).flatMap((f) => readText(path.join(store.dir, f), '').split(/\r?\n/).map((t, i) => ({ file: f, line: i + 1, text: t.trim() })).filter((h) => h.text && h.text.toLowerCase().includes(n))); },
});

const bullets = (file) => { let area = ''; return readText(file, '').split(/\r?\n/).flatMap((l) => { const h = /^##+\s+(.+)/.exec(l); if (h) { area = h[1].trim(); return []; } const m = /^\s*[-*]\s+(?:\[(\d{4}-\d{2}-\d{2})\]\s*)?(\S.*)$/.exec(l); return m ? [{ area, date: m[1], text: m[2].trim() }] : []; }); };

/** Pasa lo que haya en una memoria antigua a la Memoria (`to`) o, las decisiones, a `docs` (la carpeta docs/decisions). */
export function importOld(from, to, docs) {
  const out = { facts: 0, decisions: 0, now: false, left: null };
  const add = (x) => { facts.addSource(to, x); out.facts++; };
  if (from.system === 'notes') for (const b of bullets(path.join(from.dir, 'MEMORY.md'))) {
    const [, topic, text] = /^\*\*(.+?)\*\*:?\s*(.+)$/.exec(b.text) || [null, '', b.text];
    add({ type: /convenci/i.test(b.area) ? 'feedback' : 'proyecto', title: topic, text: b.date ? `${text} (${b.date})` : text });
  }
  if (from.system === 'lessons') for (const b of bullets(path.join(from.dir, 'LESSONS.md'))) {
    const [rule, why] = b.text.split(/\s*Por qué:\s*/i), [when, what] = rule.split(/\s*(?:→|->)\s*/);
    add({ type: 'feedback', title: when.slice(0, 80), text: what ? `${when}: ${what}` : when, why });
  }
  if (from.system === 'journal') {
    const now = path.join(from.dir, NOW);
    // La plantilla sin rellenar no aporta nada: solo se copia si alguien escribió algo bajo sus títulos.
    if (readText(now, '').split(/\r?\n/).some((l) => l.trim() && !/^[#>]/.test(l.trim())) && !exists(path.join(to.dir, NOW))) { fs.copyFileSync(now, path.join(to.dir, NOW)); out.now = true; }
    const days = pages(from).filter((f) => f.startsWith('journal/'));
    if (days.length) add({ type: 'referencia', title: 'Diario de sesiones anterior', text: `El diario de las sesiones hasta ${days.at(-1).slice(8, -3)} está en \`${from.path}/journal/\`, un fichero por día. Ábrelo solo si hace falta saber qué se hizo un día concreto.` });
  }
  if (from.system === 'decisions') {
    fs.mkdirSync(docs.dir, { recursive: true });
    for (const f of pages(from).filter((x) => x.startsWith('decisions/'))) { const dest = path.join(docs.dir, path.basename(f)); if (!exists(dest)) { fs.copyFileSync(path.join(from.dir, f), dest); out.decisions++; } }
    decisions.init(docs);
  }
  if (ENGINE[from.system]) out.left = from.system === 'beads' ? 'Lo de Beads sigue en la carpeta .beads/ del proyecto.' : `Lo que guardó ${ENGINE[from.system]} sigue en su propia base de datos: Necodemicon no puede leerlo ni lo ha tocado.`;
  return out;
}
