// Diario de sesiones (memoria episódica): qué se hizo cada día y dónde se quedó el trabajo, para que la siguiente
// sesión siga sin preguntar.
//   NOW.md                  -> el estado actual (se reescribe al terminar cada sesión): en qué estamos, siguiente paso, bloqueos
//   journal/YYYY-MM-DD.md   -> una entrada por sesión o por trozo de trabajo: «## HH:MM · título» (no se reescribe)
//   journal/YYYY-MM.md      -> resumen de un mes antiguo, cuando ya hay muchos días
import fs from 'node:fs';
import path from 'node:path';
import { NecoError, readText, writeText, exists, listDir, today } from '../util.js';

const NOW = 'NOW.md';
const DAY = /^\d{4}-\d{2}(-\d{2})?\.md$/;
const NOW_TEMPLATE = `# Ahora

> Dónde se quedó el trabajo, para la próxima sesión. Se reescribe al terminar cada una; el historial está en journal/.

## En qué estamos

## Siguiente paso

## Bloqueos y dudas abiertas
`;
const days = (dir) => listDir(path.join(dir, 'journal')).filter((e) => e.isFile() && DAY.test(e.name)).map((e) => `journal/${e.name}`).sort().reverse();
const recentOf = (store) => Math.max(1, Math.min(30, Number(store.options?.recent) || 3));
const hhmm = () => new Date().toTimeString().slice(0, 5);

export default {
  id: 'journal',
  name: 'Diario de sesiones',
  description: 'Memoria episódica: una entrada por sesión (qué se hizo, qué se aprendió, qué queda) y un NOW.md con dónde se quedó el trabajo. La siguiente sesión sigue sin preguntar.',
  fields: [{ name: 'recent', label: 'Días que repasa al empezar', placeholder: '3', hint: 'Cuántos días del diario lee la IA al empezar una sesión, además de NOW.md' }],
  entry: {
    title: 'Nueva entrada del diario', icon: 'history', submit: 'Apuntar', saved: 'Entrada apuntada',
    intro: 'Se añade al diario de hoy con la hora. Lo que la IA deba retomar mañana, ponlo también en «Ahora».',
    fields: [
      { name: 'title', label: 'Título', required: true, placeholder: 'Migración de la base de datos' },
      { name: 'text', label: 'Qué pasó', type: 'textarea', rows: 7, required: true, placeholder: 'Qué se hizo, qué se aprendió y qué queda pendiente' },
    ],
  },

  init(store) {
    const f = path.join(store.dir, NOW);
    if (!exists(f)) writeText(f, NOW_TEMPLATE);
    fs.mkdirSync(path.join(store.dir, 'journal'), { recursive: true });
  },

  pages(store) { return [NOW, ...days(store.dir)]; },
  raw() { return []; },

  status(store) {
    const list = days(store.dir);
    const entries = list.flatMap((f) => readText(path.join(store.dir, f), '').split(/\r?\n/).filter((l) => l.startsWith('## ')).map((l) => ({ date: f.slice(8, 18), op: 'sesión', title: l.slice(3) })));
    return { pages: list.length + 1, raw: 0, pending: [], days: list.length, entries: entries.length, lastEntries: entries.slice(0, 8) };
  },

  addSource(store, { text, title }) {
    if (!String(text || '').trim()) throw new NecoError('Falta qué pasó');
    const rel = `journal/${today()}.md`, f = path.join(store.dir, rel);
    const cur = readText(f, `# ${today()}\n`);
    writeText(f, `${cur.replace(/\s*$/, '\n')}\n## ${hhmm()} · ${String(title || 'Sesión').trim()}\n\n${String(text).trim()}\n`);
    return rel;
  },

  lint(store) {
    const issues = [];
    const now = readText(path.join(store.dir, NOW), '');
    const list = days(store.dir);
    if (list.length && now.replace(/\s+/g, '') === NOW_TEMPLATE.replace(/\s+/g, '')) issues.push({ level: 'warn', page: NOW, message: 'NOW.md está sin rellenar: la próxima sesión no sabrá por dónde seguir' });
    const last = list.find((f) => /\d{2}\.md$/.test(f));
    if (last) {
      const nowTime = fs.statSync(path.join(store.dir, NOW), { throwIfNoEntry: false })?.mtimeMs || 0;
      const lastTime = fs.statSync(path.join(store.dir, last)).mtimeMs;
      if (lastTime - nowTime > 36e5) issues.push({ level: 'warn', page: NOW, message: `El diario tiene entradas posteriores a NOW.md (${last.slice(8, 18)}): puede estar desfasado` });
    }
    for (const f of list) if (!readText(path.join(store.dir, f), '').split(/\r?\n/).some((l) => l.startsWith('## '))) issues.push({ level: 'info', page: f, message: 'Día sin entradas' });
    const daily = list.filter((f) => /\d{2}\.md$/.test(f));
    if (daily.length > 90) issues.push({ level: 'warn', page: 'journal/', message: `${daily.length} días en el diario: resume los meses antiguos en journal/AAAA-MM.md` });
    return issues;
  },

  instructions(store, rel) {
    const n = recentOf(store);
    return `### Memoria "${store.name}" — diario de sesiones (\`${rel}/\`)
- Al empezar, lee \`${rel}/${NOW}\` (dónde se quedó el trabajo) y ${n === 1 ? 'el día más reciente' : `los ${n} días más recientes`} de \`${rel}/journal/\` (un fichero por día, \`AAAA-MM-DD.md\`).
- Al terminar una sesión, o al cerrar una parte del trabajo:
  1. Añade al diario de hoy (\`${rel}/journal/<fecha de hoy>.md\`; créalo con \`# <fecha>\` si no existe) una entrada \`## HH:MM · título\` con qué se hizo, qué se aprendió que no se vea en el código y qué queda pendiente.
  2. Reescribe \`${rel}/${NOW}\` para que la próxima sesión siga sin preguntar: en qué estamos, siguiente paso, bloqueos y dudas abiertas.
- No reescribas las entradas de otros días. Cuando haya muchos, resume cada mes antiguo en \`${rel}/journal/AAAA-MM.md\` y borra sus días.
- No guardes secretos ni datos personales.`;
  },

  prompts(store, rel) {
    return [{ name: `${store.name}-handoff`, description: `Cierra la sesión en el diario ${store.name}: qué se hizo y dónde se queda`,
      body: `Cierra esta sesión en el diario de \`${rel}/\`: añade al diario de hoy una entrada \`## HH:MM · título\` con qué se hizo, qué se aprendió y qué queda pendiente, y reescribe \`${rel}/${NOW}\` con dónde se queda el trabajo. $ARGUMENTS` }];
  },

  search(store, q) {
    const n = q.toLowerCase();
    return this.pages(store).flatMap((f) => readText(path.join(store.dir, f), '').split(/\r?\n/)
      .map((t, i) => ({ file: f, line: i + 1, text: t.trim() })).filter((h) => h.text && h.text.toLowerCase().includes(n)));
  },
};
