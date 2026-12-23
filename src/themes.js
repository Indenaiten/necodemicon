// Temas del dashboard: una paleta de colores para el modo claro y otra para el oscuro, encima de la piel arcana.
// Los incluidos viven aquí; los propios, en <NECO_HOME>/themes/<id>.json, con este formato:
//   { "name": "Mi tema", "author": "Ana", "light": { "accent": "#0b7285", "bg": "#f3f8f9" }, "dark": { "accent": "#3bc9db" } }
// Solo se admiten las variables de VARS y valores de color o medida (nada de url(), ni llaves ni puntos y coma): un
// tema subido no puede meter CSS por su cuenta. Lo que no diga un tema sale de la piel arcana o se deriva del acento.
import fs from 'node:fs';
import path from 'node:path';
import { necoHome } from './home.js';
import { NecoError, exists } from './util.js';

/** Variables que puede cambiar un tema, con lo que significan (el editor del dashboard las enseña así). */
export const VARS = {
  accent: 'Acento', 'accent-text': 'Texto de acento', 'on-accent': 'Texto sobre el acento',
  bg: 'Fondo', field: 'Campos de texto', surface: 'Tarjetas', 'surface-2': 'Tarjetas (hover)', 'surface-3': 'Etiquetas y huecos', sidebar: 'Barra lateral',
  border: 'Bordes', 'border-strong': 'Bordes marcados', text: 'Texto', 'text-2': 'Texto secundario', 'text-3': 'Texto apagado',
  ok: 'Correcto', warn: 'Aviso', danger: 'Peligro', brand: 'Marca', 'logo-bg': 'Fondo del logo', 'logo-fg': 'Logo',
  'accent-soft': 'Acento suave', 'accent-strong': 'Acento fuerte', hover: 'Hover', active: 'Seleccionado', glow: 'Brillo',
  'lane-0': 'Serie 1', 'lane-1': 'Serie 2', 'lane-2': 'Serie 3', 'lane-3': 'Serie 4', 'lane-4': 'Serie 5', 'lane-5': 'Serie 6',
  radius: 'Redondeo', 'radius-sm': 'Redondeo pequeño', 'radius-lg': 'Redondeo grande',
};
const VALUE = /^[#\w\s.,%()+\-/]+$/;
const BAD = /url\s*\(|expression|\/\*|\*\/|image-set|attr\s*\(|var\s*\(/i;
const MODES = ['light', 'dark'];

/** Los incluidos. «arcano» es la piel original: no cambia nada. */
export const BUILTIN = [
  { id: 'arcano', name: 'Arcano', description: 'La piel del cultista: violeta de día, verde runa de noche', light: {}, dark: {} },
  { id: 'bosque', name: 'Bosque', description: 'Verdes de musgo y madera',
    light: { accent: '#2f7d4f', 'accent-text': '#236640', bg: '#f3f7f2', surface: '#ffffff', 'surface-2': '#eef4ec', 'surface-3': '#e1ebde', sidebar: '#f8fbf7', border: '#dbe6d7', 'border-strong': '#c3d5bd', text: '#16241a', 'text-2': '#3f5446', 'text-3': '#6a7d6f', 'logo-bg': '#16241a' },
    dark: { accent: '#7fd49a', 'accent-text': '#9be3b1', bg: '#0e1410', surface: '#151d17', 'surface-2': '#1b251e', 'surface-3': '#243127', sidebar: '#111813', border: '#253328', 'border-strong': '#34473a', text: '#e5efe7', 'text-2': '#b3c4b8', 'text-3': '#879b8d', 'logo-bg': '#1b251e', 'on-accent': '#0b130d' } },
  { id: 'oceano', name: 'Océano', description: 'Azules profundos y turquesa',
    light: { accent: '#0b6fb0', 'accent-text': '#095d94', bg: '#f2f6fa', surface: '#ffffff', 'surface-2': '#ecf2f8', 'surface-3': '#dfe8f2', sidebar: '#f8fafd', border: '#d8e2ee', 'border-strong': '#bfcfe2', text: '#0f1d2b', 'text-2': '#3c4f63', 'text-3': '#67798c', 'logo-bg': '#0f1d2b', 'logo-fg': '#5cc8ff' },
    dark: { accent: '#4cc3f0', 'accent-text': '#7dd5f5', bg: '#0a111a', surface: '#111a25', 'surface-2': '#16212f', 'surface-3': '#1f2c3d', sidebar: '#0d151f', border: '#1f2d3e', 'border-strong': '#2d4158', text: '#e3edf7', 'text-2': '#adbfd2', 'text-3': '#8196ab', 'logo-bg': '#16212f', 'logo-fg': '#5cc8ff', 'on-accent': '#06101a' } },
  { id: 'ambar', name: 'Ámbar', description: 'Cálido, como una vela en el grimorio',
    light: { accent: '#b45309', 'accent-text': '#9a4507', bg: '#faf6f0', surface: '#ffffff', 'surface-2': '#f6efe5', 'surface-3': '#eee3d3', sidebar: '#fcf9f5', border: '#eadfcf', 'border-strong': '#dccab0', text: '#2a1d10', 'text-2': '#5c4a37', 'text-3': '#86735e', 'logo-bg': '#2a1d10', 'logo-fg': '#f0b04a' },
    dark: { accent: '#f0b04a', 'accent-text': '#f5c576', bg: '#14100b', surface: '#1d1711', 'surface-2': '#251e16', 'surface-3': '#30271d', sidebar: '#18130e', border: '#30271d', 'border-strong': '#463929', text: '#f4ebdf', 'text-2': '#cdbca6', 'text-3': '#a08e78', 'logo-bg': '#251e16', 'logo-fg': '#f0b04a', 'on-accent': '#1a1206' } },
  { id: 'sakura', name: 'Sakura', description: 'Rosa y ciruela',
    light: { accent: '#c2266d', 'accent-text': '#a51d5b', bg: '#fbf4f7', surface: '#ffffff', 'surface-2': '#f8edf2', 'surface-3': '#f1dfe8', sidebar: '#fdf8fa', border: '#efdce5', 'border-strong': '#e2c3d2', text: '#2a1220', 'text-2': '#5e3d4e', 'text-3': '#896a7a', 'logo-bg': '#2a1220', 'logo-fg': '#ff7ab8' },
    dark: { accent: '#ff7ab8', 'accent-text': '#ff9dca', bg: '#140c11', surface: '#1e131a', 'surface-2': '#271a22', 'surface-3': '#33222d', sidebar: '#180f15', border: '#33222d', 'border-strong': '#4a3242', text: '#f6e8ef', 'text-2': '#d1b5c3', 'text-3': '#a88a99', 'logo-bg': '#271a22', 'logo-fg': '#ff7ab8', 'on-accent': '#1a0a12' } },
  { id: 'grafito', name: 'Grafito', description: 'Neutro y con más contraste, para concentrarse',
    light: { accent: '#1f2937', 'accent-text': '#111827', 'on-accent': '#ffffff', bg: '#f5f5f5', surface: '#ffffff', 'surface-2': '#f1f1f1', 'surface-3': '#e5e5e5', sidebar: '#fafafa', border: '#dedede', 'border-strong': '#c4c4c4', text: '#0a0a0a', 'text-2': '#3a3a3a', 'text-3': '#666666', 'logo-bg': '#0a0a0a', 'logo-fg': '#ffffff' },
    dark: { accent: '#f5f5f5', 'accent-text': '#ffffff', 'on-accent': '#0a0a0a', bg: '#0b0b0b', surface: '#151515', 'surface-2': '#1c1c1c', 'surface-3': '#262626', sidebar: '#101010', border: '#2a2a2a', 'border-strong': '#3d3d3d', text: '#f2f2f2', 'text-2': '#c2c2c2', 'text-3': '#9a9a9a', 'logo-bg': '#1c1c1c', 'logo-fg': '#ffffff' } },
];

const dir = () => path.join(necoHome(), 'themes');
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Comprueba y limpia un tema (el que llega del editor o de un fichero subido). */
export function cleanTheme(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) throw new NecoError('Un tema es un objeto JSON con name, light y dark');
  const name = String(t.name || '').trim().slice(0, 40);
  if (!name) throw new NecoError('El tema necesita un nombre («name»)');
  const out = { name, description: String(t.description || '').trim().slice(0, 140), author: String(t.author || '').trim().slice(0, 60) };
  for (const mode of MODES) {
    const vars = t[mode] ?? {};
    if (typeof vars !== 'object' || Array.isArray(vars)) throw new NecoError(`«${mode}» tiene que ser un objeto de variables`);
    out[mode] = {};
    for (const [k0, v0] of Object.entries(vars)) {
      const k = k0.replace(/^--/, ''), v = String(v0 ?? '').trim();
      if (!v) continue;
      if (!VARS[k]) throw new NecoError(`«${k0}» no es una variable que pueda cambiar un tema`);
      if (v.length > 120 || !VALUE.test(v) || BAD.test(v)) throw new NecoError(`El valor de «${k0}» en ${mode} no vale: usa un color (#7c3aed, rgb(…), hsl(…)) o una medida`);
      out[mode][k] = v;
    }
  }
  if (!Object.keys(out.light).length && !Object.keys(out.dark).length) throw new NecoError('El tema no cambia ningún color');
  return out;
}

/** Los propios, del más nuevo al más viejo. Uno roto sale con su error en vez de romper la lista. */
function custom() {
  if (!exists(dir())) return [];
  return fs.readdirSync(dir()).filter((f) => f.endsWith('.json')).map((f) => {
    const id = f.slice(0, -5), file = path.join(dir(), f);
    try { return { id, custom: true, ...cleanTheme(JSON.parse(fs.readFileSync(file, 'utf8'))), updated: fs.statSync(file).mtimeMs }; }
    catch (e) { return { id, custom: true, name: id, error: e.message, light: {}, dark: {}, updated: 0 }; }
  }).sort((a, b) => b.updated - a.updated);
}

export const listThemes = () => [...BUILTIN, ...custom()];
export const getTheme = (id) => listThemes().find((t) => t.id === id) || null;

/** Guarda un tema propio. Con `id` sustituye a ese; sin él, crea uno nuevo con un id libre. Devuelve el tema. */
export function saveTheme(input, id) {
  const t = cleanTheme(input);
  let key = id && slug(id);
  if (key && BUILTIN.some((b) => b.id === key)) throw new NecoError('Los temas incluidos no se cambian: duplícalo y cambia la copia');
  if (!key) {
    const base = slug(t.name) || 'tema';
    key = base;
    for (let i = 2; BUILTIN.some((b) => b.id === key) || exists(path.join(dir(), `${key}.json`)); i++) key = `${base}-${i}`;
  }
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(path.join(dir(), `${key}.json`), `${JSON.stringify(t, null, 2)}\n`);
  return { id: key, custom: true, ...t };
}

export function removeTheme(id) {
  const f = path.join(dir(), `${slug(id)}.json`);
  if (!exists(f)) throw new NecoError('Ese tema no existe o es de los incluidos');
  fs.rmSync(f);
}

/** El CSS de un tema: gana a app.css (más específico) y deriva del acento lo que el tema no diga. */
export function themeCss(t) {
  if (!t) return '';
  const block = (vars, dark) => {
    const v = { ...vars }, a = v.accent;
    // El fondo de los campos (solo lo tiene el modo oscuro) sigue al fondo y a las tarjetas del tema.
    if (dark && v.bg && !v.field) v.field = `color-mix(in srgb, ${v.bg} 55%, ${v.surface || v.bg})`;
    if (a) {
      const mix = (pct) => `color-mix(in srgb, ${a} ${pct}%, transparent)`;
      v['accent-soft'] ??= mix(14); v.active ??= mix(13); v.glow ??= mix(26); v['accent-strong'] ??= v['accent-text'] || a; v['accent-text'] ??= a;
      v.focus = `0 0 0 2px var(--surface), 0 0 0 4px ${mix(50)}`;
      v.page = `radial-gradient(900px 400px at 85% -10%, ${mix(16)}, transparent 70%), radial-gradient(700px 360px at 0% 110%, ${mix(7)}, transparent 70%), var(--bg)`;
      if (!dark) v['cover-fg'] = 'var(--text-2)';
      v.cover = `radial-gradient(420px 130px at 78% 0%, ${mix(28)}, transparent 70%), radial-gradient(520px 170px at 24% -20%, ${mix(48)}, transparent 70%), linear-gradient(110deg, var(--surface-3), var(--surface) 55%, var(--surface-2))`;
    }
    return Object.entries(v).map(([k, x]) => `--${k}:${x}`).join(';');
  };
  const light = block(t.light || {}), dark = block(t.dark || {}, true);
  // :not() para que los colores claros no se cuelen en el modo oscuro (html:root ganaría a [data-theme=dark]).
  return `${light ? `html:root:not([data-theme='dark']){${light}}` : ''}${dark ? `html[data-theme='dark']{${dark}}` : ''}`;
}
