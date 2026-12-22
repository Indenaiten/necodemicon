// neco init -i: las preguntas iniciales de un proyecto nuevo (nombre, carpeta, asistentes, memoria, planner,
// documentación, permisos y repositorio). Sin -i, `neco init` usa los valores por defecto y no pregunta nada.
//
// Cada pregunta enseña su valor por defecto entre paréntesis: Intro lo acepta. En las listas se responde con el
// número o el nombre; en las de varias opciones, separados por comas.
import path from 'node:path';
import readline from 'node:readline/promises';
import { ASSISTANTS } from './assistants.js';
import { ASSISTANT_IDS } from './manifest.js';
import { DEFAULT_SYSTEM, listSystems } from './memory/index.js';

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = { b: paint(1), d: paint(2), c: paint(36), g: paint(32), y: paint(33), m: paint(35) };

export const PROFILE_OPTIONS = [
  { id: 'strict', label: 'Prudente', hint: 'pregunta antes de editar, ejecutar comandos o ir a internet' },
  { id: 'standard', label: 'Normal', hint: 'lo que trae cada asistente de fábrica' },
  { id: 'open', label: 'Sin preguntas', hint: 'edita y ejecuta sin pedir permiso; solo en entornos aislados' },
];

/** Carpeta a partir del nombre: «Mi Tienda» → mi-tienda. */
export const slugify = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'proyecto';

/** Elige de una lista por número o por id (sin distinguir mayúsculas). → id o null. */
export function choose(answer, options) {
  const a = String(answer).trim().toLowerCase();
  if (/^\d+$/.test(a)) return options[Number(a) - 1]?.id ?? null;
  return options.find((o) => o.id.toLowerCase() === a || o.label.toLowerCase() === a)?.id ?? null;
}

/**
 * Hace las preguntas y devuelve los ajustes, o null si se cancela.
 *   defaults: { name, folder, git }   installed(id): si el asistente está instalado (para señalarlo en la lista)
 */
export async function initWizard(defaults = {}, { input = process.stdin, output = process.stdout, installed = () => false } = {}) {
  const rl = readline.createInterface({ input, output, terminal: !!output.isTTY });
  const say = (s = '') => output.write(`${s}\n`);
  const ask = async (q, def = '') => (await rl.question(`${c.b('?')} ${q}${def ? c.d(` (${def})`) : ''}: `)).trim() || def;
  const yes = async (q, def) => {
    for (;;) {
      const a = (await rl.question(`${c.b('?')} ${q} ${c.d(def ? '[S/n]' : '[s/N]')}: `)).trim().toLowerCase();
      if (!a) return def;
      if (/^(s|si|sí|y|yes)$/.test(a)) return true;
      if (/^(n|no)$/.test(a)) return false;
      say(c.y('  Responde «s» o «n».'));
    }
  };
  const list = (options) => options.forEach((o, i) => say(`  ${c.c(String(i + 1).padStart(2))}  ${o.label}${o.hint ? c.d(` · ${o.hint}`) : ''}`));
  const pick = async (q, options, def) => {
    say(`${c.b('?')} ${q}`);
    list(options);
    for (;;) {
      const id = choose(await ask('  Elige', options.find((o) => o.id === def)?.label ?? ''), options);
      if (id) return id;
      say(c.y('  Escribe el número o el nombre de una de las opciones.'));
    }
  };
  const many = async (q, options, defs) => {
    say(`${c.b('?')} ${q}`);
    list(options);
    for (;;) {
      const raw = await ask('  Elige (separados por comas)', defs.map((d) => options.find((o) => o.id === d)?.label).join(', '));
      const ids = raw.split(',').map((s) => s.trim()).filter(Boolean).map((s) => choose(s, options));
      if (ids.length && ids.every(Boolean)) return [...new Set(ids)];
      say(c.y('  Alguna no está en la lista: escribe sus números o sus nombres.'));
    }
  };

  try {
    say(`\n  ${c.m('Necodemicon')} · proyecto nuevo ${c.d('(Intro acepta lo que va entre paréntesis; Ctrl+C cancela)')}\n`);
    const name = await ask('Nombre del proyecto', defaults.name || 'mi-proyecto');
    const folder = await ask('Carpeta', defaults.folder || slugify(name));
    const assistants = await many('Asistentes de IA que trabajarán en él', ASSISTANT_IDS.map((id) => ({ id, label: ASSISTANTS[id].name, hint: installed(id) ? 'instalado' : '' })), ['opencode']);
    const main = assistants.length > 1 ? await pick('Asistente por defecto (el de las revisiones, las evaluaciones y los tickets)', assistants.map((id) => ({ id, label: ASSISTANTS[id].name })), assistants[0]) : assistants[0];
    const systems = listSystems().map((s) => ({ id: s.id, label: s.name, hint: s.engine ? 'motor que se instala en este ordenador' : s.id === DEFAULT_SYSTEM ? 'recomendada' : '' }));
    const memory = await pick('Memoria de la IA', [...systems, { id: 'none', label: 'Sin memoria' }], DEFAULT_SYSTEM);
    const planner = await yes('¿Planner (tablero de tickets del proyecto)?', true);
    const docs = await yes('¿Documentación (carpeta docs/ con su web)?', false);
    const profile = await pick('Qué pueden hacer los asistentes sin preguntar', PROFILE_OPTIONS, 'standard');
    const git = await yes('¿Repositorio git?', defaults.git !== false);
    const remote = git ? await ask('Repositorio remoto (URL; vacío para ninguno)') : '';

    const order = [main, ...assistants.filter((a) => a !== main)];
    say(`\n  ${c.b('Resumen')}`);
    const row = (k, v) => say(`  ${c.d(k.padEnd(12))} ${v}`);
    row('Proyecto', name);
    row('Carpeta', path.resolve(folder));
    row('Asistentes', order.map((a, i) => `${ASSISTANTS[a].name}${i === 0 && order.length > 1 ? ' (por defecto)' : ''}`).join(', '));
    row('Memoria', memory === 'none' ? 'sin memoria' : systems.find((s) => s.id === memory).label);
    row('Planner', planner ? 'sí' : 'no');
    row('Docs', docs ? 'sí' : 'no');
    row('Permisos', PROFILE_OPTIONS.find((p) => p.id === profile).label);
    row('Git', git ? (remote ? `sí, con remoto ${remote}` : 'sí') : 'no');
    say();
    if (!(await yes('¿Crear el proyecto?', true))) return null;
    return { name, folder, assistants: order, memory: memory === 'none' ? undefined : memory, planner, docs, permissions: profile, git, remote: remote || null };
  } catch (e) {
    // Ctrl+C o fin de la entrada: se cancela sin crear nada.
    if (e?.code === 'ABORT_ERR' || /closed/i.test(e?.message || '')) return null;
    throw e;
  } finally {
    rl.close();
  }
}
