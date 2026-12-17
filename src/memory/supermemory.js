// Memoria en Supermemory (https://github.com/supermemoryai/supermemory, MIT): memoria semántica fuera
// del repositorio, compartida entre asistentes, sesiones y equipos.
//
// Dos modos (options.mode):
//   cloud (por defecto) → los asistentes usan el MCP remoto https://mcp.supermemory.ai/mcp (OAuth: la primera
//                         vez el asistente abre el navegador para entrar). Necodemicon lo añade a su configuración.
//   local               → servidor propio (`npx supermemory local`, http://localhost:6767). No tiene MCP
//                         documentado: los asistentes usan `neco memory search|note <nombre>`.
// En los dos, `neco memory note|search` y el dashboard usan la API REST v5 (/ns/{namespace}/…) con
// SUPERMEMORY_API_KEY (o la variable que diga options.apiKeyEnv). Las rutas v3/v4 y containerTag no se usan:
// Supermemory las apaga el 31-12-2026.
//
// Todo lo del proyecto va a un namespace (options.namespace, por defecto neco:<proyecto>), para no mezclarlo
// con otras memorias de la cuenta.
import path from 'node:path';
import { NecoError, exists, writeText, slug } from '../util.js';

export const CLOUD_API = 'https://api.supermemory.ai';
export const LOCAL_API = 'http://localhost:6767';
export const MCP_URL = 'https://mcp.supermemory.ai/mcp';
const NS_RE = /^[a-zA-Z0-9_:-]{1,100}$/;

/** Configuración efectiva de una memoria (namespace, modo, URL de la API y variable de la clave). */
export function config(store) {
  const o = store.options || {};
  const mode = o.mode === 'local' ? 'local' : 'cloud';
  const project = slug(o.project || path.basename(store.root || path.resolve(store.dir, '..', '..', '..'))) || 'proyecto';
  return {
    mode,
    namespace: String(o.namespace || `neco:${project}`),
    api: String(o.url || (mode === 'local' ? LOCAL_API : CLOUD_API)).replace(/\/+$/, ''),
    apiKeyEnv: String(o.apiKeyEnv || 'SUPERMEMORY_API_KEY'),
    mcp: mode === 'cloud' && o.mcp !== false,
  };
}

async function api(store, op, body) {
  const cfg = config(store);
  if (!NS_RE.test(cfg.namespace)) throw new NecoError(`Namespace de Supermemory inválido: «${cfg.namespace}» (letras, números, _, - y :, hasta 100).`);
  const key = process.env[cfg.apiKeyEnv];
  if (!key) throw new NecoError(`Falta la clave de Supermemory: define ${cfg.apiKeyEnv} (${cfg.mode === 'local' ? 'la imprime el servidor local al arrancar' : 'console.supermemory.ai → API Keys'}). Los asistentes no la necesitan: el MCP usa OAuth.`);
  let res;
  try {
    res = await fetch(`${cfg.api}/ns/${encodeURIComponent(cfg.namespace)}/${op}`, {
      method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    throw new NecoError(`No se pudo conectar con Supermemory en ${cfg.api} (${e.cause?.code || e.name || e.message})${cfg.mode === 'local' ? '. ¿Está arrancado `npx supermemory local`?' : ''}`);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* no es JSON */ }
  if (!res.ok) {
    const why = data?.error?.message || data?.error || data?.message || text.slice(0, 200) || res.statusText;
    throw new NecoError(`Supermemory respondió ${res.status} en ${op}: ${typeof why === 'string' ? why : JSON.stringify(why)}${res.status === 401 ? ` (revisa ${cfg.apiKeyEnv})` : ''}`);
  }
  return data;
}

const LEEME = (store, cfg) => `# Memoria "${store.name}" en Supermemory

Esta memoria no vive en esta carpeta: está en Supermemory (${cfg.mode === 'local' ? `servidor propio en ${cfg.api}` : 'nube'}),
en el namespace **\`${cfg.namespace}\`**.

- Asistentes: ${cfg.mcp ? `usan el MCP \`supermemory\` (${MCP_URL}); la primera vez piden entrar con OAuth.` : 'usan `neco memory search|note ' + store.name + '`.'}
- Terminal: \`neco memory search ${store.name} "consulta"\` y \`neco memory note ${store.name} "hecho"\` (necesitan \`${cfg.apiKeyEnv}\`).
- Cambiar namespace, modo o URL: \`options\` de la memoria en el manifiesto (\`namespace\`, \`mode: local\`, \`url\`, \`apiKeyEnv\`, \`mcp: false\`).

No guardes aquí secretos ni datos personales: Supermemory los indexa${cfg.mode === 'local' ? '' : ' en un servicio externo'}.
`;

export default {
  id: 'supermemory',
  name: 'Supermemory',
  description: 'Memoria semántica en Supermemory (nube con MCP y OAuth, o servidor propio): búsqueda por significado, compartida entre asistentes y sesiones, separada por namespace.',

  init(store) {
    const f = path.join(store.dir, 'SUPERMEMORY.md');
    if (!exists(f)) writeText(f, LEEME(store, config(store)));
  },

  pages() { return ['SUPERMEMORY.md']; },
  raw() { return []; },

  status(store) {
    const cfg = config(store);
    return { pages: 0, raw: 0, pending: [], mode: cfg.mode, namespace: cfg.namespace, api: cfg.api, mcp: cfg.mcp, apiKey: !!process.env[cfg.apiKeyEnv], lastEntries: [] };
  },

  /** MCP que se añade a la configuración de los asistentes (solo en la nube). */
  mcps(store) {
    const cfg = config(store);
    return cfg.mcp ? [{ name: 'supermemory', data: { description: `Supermemory (namespace ${cfg.namespace})`, transport: 'http', url: MCP_URL } }] : [];
  },

  /** Guarda un texto o un archivo. Devuelve el id del documento en Supermemory. */
  async addSource(store, { text, title, file }) {
    let content = (text || '').trim();
    if (file) {
      const fs = await import('node:fs');
      content = fs.readFileSync(file, 'utf8');
      title ||= path.basename(file);
    }
    if (!content) throw new NecoError('No hay nada que guardar');
    const r = await api(store, 'document', { content: title ? `${title}\n\n${content}` : content, metadata: { source: 'necodemicon', memory: store.name, ...(title ? { title } : {}) } });
    return `supermemory:${config(store).namespace}/${r?.id || '?'}${r?.status ? ` (${r.status})` : ''}`;
  },

  async search(store, q) {
    if (!q.trim()) return [];
    const r = await api(store, 'search', { query: q, limit: 10 });
    return (r?.results || []).map((h) => ({
      file: 'supermemory', line: 0, id: h.id, score: h.similarity,
      text: String(h.memory ?? h.chunk ?? '').replace(/\s+/g, ' ').trim(),
    }));
  },

  lint(store) {
    const cfg = config(store);
    const issues = [];
    if (!NS_RE.test(cfg.namespace)) issues.push({ level: 'error', page: 'options.namespace', message: `«${cfg.namespace}» no vale como namespace (letras, números, _, - y :, hasta 100)` });
    if (!process.env[cfg.apiKeyEnv]) issues.push({ level: cfg.mcp ? 'info' : 'warn', page: cfg.apiKeyEnv, message: `Sin ${cfg.apiKeyEnv}: \`neco memory search|note\` no funcionarán${cfg.mcp ? ' (los asistentes sí, por MCP con OAuth)' : ' y los asistentes dependen de ellos'}` });
    if (/\/v[34](\/|$)/.test(cfg.api)) issues.push({ level: 'error', page: 'options.url', message: 'Las rutas v3/v4 de Supermemory se apagan el 31-12-2026: usa la URL base del servidor' });
    return issues;
  },

  instructions(store) {
    const cfg = config(store);
    const how = cfg.mcp
      ? `- Usa las herramientas del MCP \`supermemory\` **siempre con \`namespace: "${cfg.namespace}"\`**: \`search_memory\` para recordar, \`add_memory\` para guardar, \`forget_memory\` para borrar lo que ya no es cierto.
- Si el MCP no está conectado (pide OAuth la primera vez), usa \`neco memory search ${store.name} "consulta"\` y \`neco memory note ${store.name} "hecho"\`.`
      : `- Busca con \`neco memory search ${store.name} "consulta"\` y guarda con \`neco memory note ${store.name} "hecho" --title "tema"\`.`;
    return `### Memoria "${store.name}" — Supermemory (namespace \`${cfg.namespace}\`)
${how}
- Al empezar una tarea, busca lo relacionado (decisiones, convenciones, problemas conocidos) antes de leer mucho código.
- Cuando aprendas algo duradero, guárdalo como una frase autocontenida (qué, por qué y fecha). Corrige lo obsoleto en vez de duplicarlo.
- Nunca guardes secretos, claves ni datos personales: van a ${cfg.mode === 'local' ? 'un servidor' : 'un servicio externo'}.`;
  },

  prompts(store) {
    const cfg = config(store);
    const save = cfg.mcp ? `con la herramienta \`add_memory\` del MCP supermemory (namespace "${cfg.namespace}")` : `con \`neco memory note ${store.name} "<hecho>"\``;
    const find = cfg.mcp ? `con \`search_memory\` del MCP supermemory (namespace "${cfg.namespace}")` : `con \`neco memory search ${store.name} "<consulta>"\``;
    return [
      { name: `${store.name}-remember`, description: `Guarda un hecho en Supermemory (${cfg.namespace})`,
        body: `Guarda ${save} lo siguiente, como una frase autocontenida con fecha de hoy (o lo duradero aprendido en esta sesión si está vacío): $ARGUMENTS` },
      { name: `${store.name}-recall`, description: `Busca en Supermemory (${cfg.namespace})`,
        body: `Busca ${find}: $ARGUMENTS. Resume lo encontrado e indica si algo parece obsoleto.` },
    ];
  },
};
