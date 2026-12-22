// Hindsight (de Vectorize, MIT): motor de memoria que corre en el ordenador con Docker. Retiene hechos, experiencias y
// observaciones consolidadas y los recupera combinando búsqueda semántica, por palabras, por grafo y temporal.
// Un único contenedor para todo el equipo (neco-hindsight) y un banco por proyecto, que la IA usa por MCP
// (http://localhost:8888/mcp/<banco>/). Necesita un modelo para extraer y consolidar: local (Ollama, LM Studio) o
// de un proveedor con su clave (que se guarda en Secretos, nunca en el manifiesto).
import crypto from 'node:crypto';
import path from 'node:path';
import { NecoError, exists, slug, writeText } from '../util.js';

const API = 8888, UI = 9999;
const LOCAL = { ollama: 'http://host.docker.internal:11434/v1', lmstudio: 'http://host.docker.internal:1234/v1' };
const PROVIDERS = [
  { value: 'ollama', label: 'Ollama, en este ordenador (sin claves)' }, { value: 'lmstudio', label: 'LM Studio, en este ordenador' },
  { value: 'openai', label: 'OpenAI' }, { value: 'anthropic', label: 'Anthropic' }, { value: 'gemini', label: 'Gemini' }, { value: 'groq', label: 'Groq' },
];
const KEY = 'HINDSIGHT_LLM_API_KEY';

/** Banco del proyecto: el que se indique o uno estable a partir de su carpeta. */
export const bankOf = (store) => slug(store.options?.bank || '') || `${slug(path.basename(store.root)).slice(0, 32) || 'proyecto'}-${crypto.createHash('sha1').update(path.resolve(store.root).toLowerCase()).digest('hex').slice(0, 6)}`;
const mcpName = (store) => `memory-${store.name}`;

export default {
  id: 'hindsight',
  name: 'Hindsight',
  description: 'Motor de memoria de código abierto (Vectorize) que corre en tu ordenador con Docker. Guarda hechos, experiencias y observaciones consolidadas, y las recupera combinando búsqueda semántica, por palabras, por grafo y temporal. Cada proyecto tiene su banco.',
  fields: [
    { name: 'provider', label: 'Modelo que extrae y consolida los recuerdos', type: 'select', options: PROVIDERS, hint: `Con un proveedor de pago, guarda su clave en Secretos como ${KEY}` },
    { name: 'model', label: 'Modelo', placeholder: 'El de Hindsight por defecto (gemma3:12b con Ollama)' },
    { name: 'bank', label: 'Banco', placeholder: 'Uno para este proyecto', hint: 'Dos proyectos con el mismo banco comparten la memoria' },
  ],
  engine: {
    kind: 'docker', name: 'Hindsight', container: 'neco-hindsight', image: 'images.hindsight.ai/hindsight:latest',
    ports: [`${API}:8888`, `${UI}:9999`], volumes: ['neco-hindsight:/home/hindsight/.pg0'],
    // host.docker.internal: Ollama o LM Studio en el propio PC (en Linux hace falta el host-gateway).
    args: ['--shm-size=1g', '--stop-timeout', '75', '--add-host=host.docker.internal:host-gateway'],
    ui: `http://localhost:${UI}`,
    env: ({ options = {} }) => {
      const provider = options.provider || 'ollama';
      return {
        env: { HINDSIGHT_API_LLM_PROVIDER: provider, ...(LOCAL[provider] ? { HINDSIGHT_API_LLM_BASE_URL: LOCAL[provider] } : {}), ...(options.model ? { HINDSIGHT_API_LLM_MODEL: options.model } : {}) },
        secrets: LOCAL[provider] ? [] : [{ name: KEY, as: 'HINDSIGHT_API_LLM_API_KEY', required: true, description: `la clave de ${provider} para Hindsight` }],
      };
    },
    notes: 'Un solo contenedor para todo el ordenador (neco-hindsight). Los datos están en el volumen neco-hindsight y se conservan al recrearlo.',
  },

  init(store) {
    const f = path.join(store.dir, 'README.md');
    if (!exists(f)) writeText(f, `# Memoria "${store.name}" (Hindsight)\n\nEsta memoria no está en esta carpeta: vive en el servicio Hindsight de tu ordenador (contenedor \`neco-hindsight\`), en el banco **${bankOf(store)}**.\n\n- Panel: http://localhost:${UI}\n- MCP para los asistentes: http://localhost:${API}/mcp/${bankOf(store)}/\n\nSe arranca y se para desde Memoria, en el dashboard, o con \`neco memory engine start\`.\n`);
  },
  pages() { return ['README.md']; },
  raw() { return []; },
  status(store) { return { pages: 1, raw: 0, pending: [], bank: bankOf(store) }; },
  addSource() { throw new NecoError('A Hindsight se le añaden recuerdos desde la IA (retain) o desde su panel: http://localhost:9999'); },
  lint() { return []; },
  search() { return []; },

  mcps(store) { return [{ name: mcpName(store), url: `http://localhost:${API}/mcp/${bankOf(store)}/`, transport: 'http' }]; },

  instructions(store) {
    return `### Memoria "${store.name}" — Hindsight (servicio de tu ordenador, banco \`${bankOf(store)}\`)
- La memoria es un servicio local (Hindsight, en Docker) y la usas con las herramientas del MCP \`${mcpName(store)}\`: \`recall\` para recuperar, \`retain\` para guardar y \`reflect\` para preguntas que necesitan razonar sobre lo guardado.
- Al empezar una tarea, haz \`recall\` con su tema.
- Cuando aprendas algo duradero (decisiones, preferencias, cómo funciona algo, un error y su solución), haz \`retain\` con una frase clara que se entienda sola.
- Si el MCP no responde, el servicio está parado: díselo al usuario (se arranca en Memoria, en el dashboard, o con \`neco memory engine start\`).
- No guardes secretos ni datos personales.`;
  },
  prompts(store) {
    return [{ name: `${store.name}-remember`, description: `Guarda en Hindsight lo aprendido`,
      body: `Guarda en la memoria (MCP \`${mcpName(store)}\`, herramienta retain) lo siguiente o, si está vacío, lo que hayas aprendido en esta sesión que valga para el futuro, en frases que se entiendan solas: $ARGUMENTS` }];
  },
};
