// El equipo del proyecto: uno solo para Necodemicon, el planner, el notebook y Pocket.
//
// Lo forman quienes están en el perfil (manifest/profile.yaml) y quienes han hecho commits en el proyecto o en sus apps,
// que se añaden solos. El usuario de GitHub sale de su correo de commits (12345+ana@users.noreply.github.com) o se escribe
// en el perfil. Quien haya hecho commits pero no sea del equipo se quita desde el perfil (queda apuntado como oculto).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { configDir, listWorkspaces } from './manifest.js';
import { allRepoDirs } from './repos.js';
import { NecoError, exists, git, readYaml, slug } from './util.js';
import { hasPlanner, openPlanner } from './planner.js';
import { saveProfile } from './profile.js';
import { settings } from './home.js';
import { getMe } from './me.js';

const BOT = /\[bot\]|^(necodemicon|dependabot|renovate|github-actions|semantic-release)/i;
const NOREPLY = /^(?:\d+\+)?([a-z\d][a-z\d-]*)@users\.noreply\.github\.com$/i;
const COLORS = ['#2f6fed', '#8b5cf6', '#0ea5a4', '#e0573e', '#d97706', '#16a34a', '#db2777', '#0891b2', '#64748b'];
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Quién hace los commits en este ordenador: la identidad de git de la persona. */
export function whoami(root) {
  const name = git(root, ['config', 'user.name']).out.trim(), email = git(root, ['config', 'user.email']).out.trim();
  const github = NOREPLY.exec(email)?.[1] || git(root, ['config', 'github.user']).out.trim();
  return { name, email, github };
}

// Contar commits de un repositorio grande cuesta: vale mientras no cambien sus ramas.
const counted = new Map();
function committers(dir) {
  const head = git(dir, ['rev-parse', 'HEAD']);
  if (!head.ok) return [];
  const hit = counted.get(dir);
  if (hit?.head === head.out) return hit.list;
  const r = spawnSync('git', ['shortlog', '-sne', 'HEAD'], { cwd: dir, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, windowsHide: true, timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] });
  const list = (r.stdout || '').split('\n').map((l) => /^\s*(\d+)\s+(.*?)\s*<([^>]*)>\s*$/.exec(l)).filter(Boolean).map(([, n, name, email]) => ({ name, email, commits: Number(n) })).filter((x) => !BOT.test(x.name) && !BOT.test(x.email));
  counted.set(dir, { head: head.out, list });
  return list;
}

const same = (a, b) => {
  const mails = (x) => [x.email, ...(x.emails || [])].filter(Boolean).map(fold);
  return (a.github && b.github && fold(a.github) === fold(b.github)) || mails(a).some((m) => mails(b).includes(m)) || (a.name && fold(a.name) === fold(b.name));
};

/**
 * Las personas del proyecto → [{ id, name, role, github, email, commits, me, listed, hidden }], quien usa este ordenador primero.
 * `listed`: está escrita en el perfil. `hidden`: ha hecho commits pero se ha quitado del equipo (solo con `all`).
 */
export function getTeam(root, { all = false } = {}) {
  const people = (readYaml(configDir(root, 'profile.yaml'), {})?.team || []).map((t) => ({ ...t, commits: 0, listed: !t.hidden, emails: t.emails || [] }));
  const dirs = [root, ...allRepoDirs(root, listWorkspaces(root)).filter((d) => exists(d))];
  const add = (p) => {
    const hit = people.find((x) => same(x, p));
    if (!hit) { people.push({ ...p, emails: [p.email].filter(Boolean), listed: false }); return; }
    hit.commits += p.commits || 0;
    if (!hit.github && p.github) hit.github = p.github;
    if (!hit.email && p.email && !NOREPLY.test(p.email)) hit.email = p.email;
    if (p.email) hit.emails.push(p.email);
  };
  for (const d of new Set(dirs.map((x) => path.resolve(x)))) for (const c of committers(d)) add({ ...c, github: NOREPLY.exec(c.email)?.[1] });
  const mine = whoami(root);
  if (mine.name) add({ ...mine, commits: 0 });
  const used = new Set();
  return people.map((p) => {
    let id = slug(p.name) || 'persona';
    for (let i = 2; used.has(id); i++) id = `${slug(p.name)}-${i}`;
    used.add(id);
    return { id, name: p.name, role: p.role, github: p.github || undefined, email: p.email || undefined, emails: [...new Set(p.emails)], commits: p.commits, me: !!mine.name && same(p, mine), listed: p.listed, hidden: !!p.hidden };
  }).filter((p) => all || !p.hidden).sort((a, b) => Number(b.me) - Number(a.me) || Number(b.listed) - Number(a.listed) || b.commits - a.commits || a.name.localeCompare(b.name, 'es'));
}

/**
 * Cambia a una persona del equipo. `id` es el de getTeam; sin él, se añade. Al tocar a alguien que solo se había detectado
 * por sus commits, queda escrito en el perfil.
 */
export function saveMember(root, id, patch) {
  const list = readYaml(configDir(root, 'profile.yaml'), {})?.team || [], p = id && getTeam(root, { all: true }).find((x) => x.id === id);
  if (id && !p) throw new NecoError('Esa persona ya no está en el equipo');
  const at = p ? list.findIndex((t) => same(t, p)) : -1;
  const next = { ...(at >= 0 ? list[at] : p ? { name: p.name, github: p.github, email: p.email } : {}), ...patch };
  if (!p && list.some((t) => same(t, next))) throw new NecoError(`${next.name} ya está en el equipo`);
  saveProfile(root, { team: at >= 0 ? list.map((t, i) => (i === at ? next : t)) : [...list, next] });
  return getTeam(root, { all: true });
}
/** La saca del equipo. Si ha hecho commits se apunta como oculta, para que no vuelva a aparecer sola. */
export function removeMember(root, id) {
  const p = getTeam(root, { all: true }).find((x) => x.id === id);
  if (!p) throw new NecoError('Esa persona ya no está en el equipo');
  if (p.commits || p.me) return saveMember(root, id, { hidden: true });
  saveProfile(root, { team: (readYaml(configDir(root, 'profile.yaml'), {})?.team || []).filter((t) => !same(t, p)) });
  return getTeam(root, { all: true });
}
/** Dos entradas que son la misma persona (commits con otro nombre u otro correo): se queda `into`. */
export function mergeMembers(root, id, into) {
  const all = getTeam(root, { all: true }), a = all.find((x) => x.id === id), b = all.find((x) => x.id === into);
  if (!a || !b || a === b) throw new NecoError('Elige a otra persona del equipo');
  saveProfile(root, { team: (readYaml(configDir(root, 'profile.yaml'), {})?.team || []).filter((t) => !same(t, a)) });
  return saveMember(root, getTeam(root, { all: true }).find((x) => same(x, b)).id, { emails: [...new Set([...b.emails, ...a.emails, a.email].filter(Boolean))], ...(!b.github && a.github ? { github: a.github } : {}), hidden: false });
}

/** Los commits del proyecto y de sus apps: { days, total, people: [{ name, email, commits }], repos, recent }. */
export function projectActivity(root, { weeks = 26 } = {}) {
  const days = {}, repos = {}, people = {}, recent = [], seen = new Set();
  for (const d of new Set([root, ...allRepoDirs(root, listWorkspaces(root)).filter((x) => exists(x))].map((x) => path.resolve(x)))) {
    if (!exists(path.join(d, '.git'))) continue;
    const r = spawnSync('git', ['log', '--all', '--no-merges', `--since=${weeks} weeks ago`, '--format=%H%x09%aI%x09%an%x09%ae%x09%s'], { cwd: d, encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 32 << 20 });
    for (const l of (r.stdout || '').split('\n')) {
      const [hash, at, name, email, ...s] = l.split('\t');
      if (!at || seen.has(hash) || BOT.test(name) || BOT.test(email)) continue;
      seen.add(hash);
      const day = at.slice(0, 10), repo = d === path.resolve(root) ? 'Proyecto' : path.basename(d);
      days[day] = (days[day] || 0) + 1; repos[repo] = (repos[repo] || 0) + 1; people[email] = (people[email] || 0) + 1;
      recent.push({ hash: hash.slice(0, 9), at, name, subject: s.join('\t').slice(0, 160), repo });
    }
  }
  recent.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { days, total: seen.size, people, repos: Object.entries(repos).map(([name, commits]) => ({ name, commits })).sort((a, b) => b.commits - a.commits), recent: recent.slice(0, 20) };
}

const hue = (n) => [...String(n)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 11);
/** Los colores que tiene en el dashboard quien no tiene foto (los mismos que .pf-person). */
const ink = (name) => { const h = hue(name); return `linear-gradient(135deg, hsl(${h} 58% 52%), hsl(${h + 40} 56% 40%))`; };
/**
 * Las personas del tablero, como se ven en Necodemicon: con su nombre, su papel y su foto (la de «Mi perfil» para quien usa
 * este ordenador). `out`: tiene tickets pero no está en el equipo, o es otro nombre de alguien que sí. `fresh`: aún no está
 * en el tablero (ver syncPlannerTeam). La foto es la parte final de su dirección: `me?v=…` o el usuario de GitHub.
 */
export function plannerMembers(root, members) {
  const mine = getMe(), github = settings().githubPhotos, left = new Set(members), out = [];
  for (const t of getTeam(root)) {
    const mails = t.emails.map(fold), names = members.filter((m) => m.id === t.id || fold(m.name) === fold(t.name) || (m.email && mails.includes(fold(m.email))));
    const user = t.github || (t.me && mine.github) || undefined, main = names.find((m) => m.id === t.id) || names[0];
    const look = { name: t.name, email: t.email, role: t.role, github: user, color: ink(t.name), ...(t.me ? { me: true } : {}), photo: t.me && mine.photo ? `me?v=${mine.photo}` : github && user ? encodeURIComponent(user) : undefined };
    out.push({ id: main?.id || t.id, ...look, ...(main ? {} : { fresh: true }) });
    for (const m of names) { left.delete(m); if (m !== main) out.push({ id: m.id, ...look, me: undefined, out: true }); }
  }
  for (const m of left) out.push({ id: m.id, name: m.name, email: m.email, color: ink(m.name), out: true });
  return out;
}

/** Pasa el equipo a las personas del planner. No quita a quien ya esté: puede tener tickets asignados. */
export async function syncPlannerTeam(root) {
  if (!hasPlanner(root)) return false;
  const { p, flush } = await openPlanner(root);
  try {
    const c = p.config(), team = getTeam(root), out = c.members.map((m) => ({ ...m }));
    let changed = false;
    for (const t of team) {
      const hit = out.find((m) => m.id === t.id || fold(m.name) === fold(t.name) || (m.email && t.emails.map(fold).includes(fold(m.email))));
      if (!hit) { out.push({ id: t.id, name: t.name, color: COLORS[out.length % COLORS.length], ...(t.email ? { email: t.email } : {}) }); changed = true; } else if (t.listed && (hit.name !== t.name || (t.email && hit.email !== t.email))) { hit.name = t.name; if (t.email) hit.email = t.email; changed = true; }
    }
    if (changed) { p.saveConfig({ ...c, members: out }); await flush(); }
    return changed;
  } finally { p.index?.close?.(); }
}

