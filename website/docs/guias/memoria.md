---
title: Memoria
description: Memoria persistente para los asistentes con sistemas enchufables (LLM Wiki de Karpathy y notas).
---

# Memoria

La memoria permite que el conocimiento del proyecto **sobreviva entre sesiones y entre asistentes**: decisiones, arquitectura, glosario, incidencias… Se guarda como markdown en `.necodemicon/memory/<nombre>/`, con **su propio repositorio git** (independiente del del proyecto), y se enlaza a cada runtime en `.memory/<nombre>`. Todo es local: no depende de ningún servicio externo.

Cada proyecto tiene **una sola memoria**, gestionada por uno de estos **sistemas**:

```bash
neco memory systems
```

```
  karpathy   LLM Wiki (Karpathy)
             Wiki markdown mantenida por el LLM: fuentes inmutables en raw/, páginas en wiki/, index.md y log.md…
  facts      Memoria de agente
             Un hecho por fichero, con su tipo (usuario, feedback, proyecto o referencia), y un índice…
  notes      Notas (MEMORY.md)
             Un único fichero MEMORY.md con hechos breves y fechados, agrupados por tema…
  journal    Diario de sesiones
             Memoria episódica: una entrada por sesión y un NOW.md con dónde se quedó el trabajo…
  lessons    Lecciones aprendidas
             Reglas que la IA saca de sus errores y de tus correcciones…
  graph      Grafo de conocimiento
             Entidades, relaciones y observaciones con un servidor MCP local…
  decisions  Solo decisiones
             Registro de decisiones (ADR): una por fichero, con contexto, consecuencias y a cuál sustituye…
```

¿Cuál elegir?

| Si quieres… | Usa |
|---|---|
| Que la IA estudie documentos (actas, artículos, correos) y mantenga una base de conocimiento | `karpathy` |
| Que recuerde preferencias, correcciones y contexto del trabajo sin llenar el contexto | `facts` |
| Lo mínimo: unos cuantos hechos en un fichero | `notes` |
| Retomar cada sesión donde se quedó la anterior | `journal` |
| Que no repita errores | `lessons` |
| Un sistema con muchas piezas relacionadas (servicios, equipos, dependencias) | `graph` |
| Solo dejar constancia de las decisiones | `decisions` |

## Crear y gestionar la memoria

```bash
neco memory add facts                      # la recomendada: crea .necodemicon/memory/hechos con su git
neco memory add karpathy                   # o la wiki: .necodemicon/memory/wiki
neco memory status
neco memory log                            # historial de versiones
neco memory commit "qué cambió"            # guarda lo que haya escrito el asistente
neco memory remove                         # la desactiva; los ficheros se conservan
neco install                               # genera instrucciones, skills y comandos
```

Si un sistema necesita datos extra, el formulario del dashboard los pide y la CLI los acepta como `--campo valor`.

Al instalar, para cada memoria se genera:

- una sección en `AGENTS.md` que explica al asistente cómo usarla;
- una skill `memory-<nombre>`;
- comandos de barra según el sistema (ver abajo).

## `karpathy`: LLM Wiki

Basado en el patrón *LLM Wiki* propuesto por Andrej Karpathy: en lugar de recuperar fragmentos con RAG, **el LLM mantiene una wiki markdown** que lee y actualiza como haría una persona.

```
.necodemicon/memory/wiki/
  SCHEMA.md        convenciones y flujos (ingest / query / lint)
  index.md         catálogo: lo primero que lee el asistente
  log.md           registro: ## [YYYY-MM-DD] operación | título
  raw/             fuentes originales, inmutables
  wiki/
    sources/       una página resumen por fuente
    entities/      sistemas, servicios, personas, equipos…
    concepts/      decisiones, patrones, glosario…
```

### Flujo de trabajo

1. **Añadir fuentes**. Desde la CLI o la consola web:

   ```bash
   neco memory ingest wiki docs/adr-012-postgres.md   # copia a raw/ (pendiente de ingest)
   neco memory note wiki "Usamos colas SQS para los pagos" --title "Reunión 12/03"
   ```

2. **Ingest**: dentro del asistente ejecuta `/wiki-ingest`. El LLM lee las fuentes pendientes de `raw/`, crea o actualiza páginas en `wiki/`, enlaza entidades y conceptos, actualiza `index.md` y anota la operación en `log.md`.
3. **Consulta**: `/wiki-query ¿por qué elegimos Postgres?` responde a partir de la wiki citando las páginas.
4. **Guardar lo aprendido**: `/wiki-save` al final de una sesión vuelca a la wiki lo descubierto en la conversación.
5. **Mantenimiento**: `/wiki-lint` o `neco memory lint wiki`.

| Comando del asistente | Qué hace |
|---|---|
| `/<nombre>-ingest` | Procesa las fuentes pendientes de `raw/` |
| `/<nombre>-query` | Responde usando la wiki |
| `/<nombre>-save` | Guarda lo aprendido en la sesión |
| `/<nombre>-lint` | Revisa la salud de la wiki |

En Codex, que no tiene comandos, están disponibles como skills `prompt-<nombre>-ingest`, etc.

### Lint y búsqueda

```bash
neco memory lint wiki
neco memory search wiki postgres
```

El lint detecta enlaces rotos, páginas huérfanas (no enlazadas desde ningún sitio), frontmatter incompleto y fuentes de `raw/` aún sin ingest.

:::info[raw/ es inmutable]
Las fuentes de `raw/` no se editan: son la evidencia original. La consola web no permite modificarlas; las páginas de `wiki/` sí.
:::

## `notes`: MEMORY.md

Un único fichero `MEMORY.md` con hechos breves y fechados, agrupados por tema. Es simple y barato en tokens, adecuado para decisiones o preferencias del equipo.

- Comando del asistente: `/<nombre>-remember <hecho>`.
- Desde la CLI: `neco memory note decisiones "Los IDs públicos son UUIDv7"`.

## `facts`: memoria de agente

El patrón de la memoria automática de los asistentes de código. Cada hecho va en su fichero (`<nombre>.md`) con un frontmatter `name`, `description` y `type`, y una línea en el índice `MEMORY.md`, agrupada por tipo. La IA lee el índice al empezar y abre solo los hechos que tienen que ver con la tarea, así que la memoria crece sin llenar el contexto.

| Tipo | Qué guarda |
|---|---|
| `usuario` | Quién es: su papel, lo que sabe y cómo prefiere trabajar |
| `feedback` | Cómo quiere que trabaje la IA: correcciones y lo que funcionó, con **Por qué** y **Cómo aplicarlo** |
| `proyecto` | Objetivos, plazos y restricciones del trabajo en curso que no están en el código |
| `referencia` | Dónde está algo fuera del repositorio: paneles, tickets, documentos |

- Comando del asistente: `/<nombre>-remember <hecho>`.
- La revisión avisa de hechos fuera del índice, sin `description`, con un tipo desconocido o con enlaces `[[nombre]]` rotos, y de un índice demasiado largo.

## `journal`: diario de sesiones

Memoria episódica. `NOW.md` dice dónde se quedó el trabajo (en qué estamos, siguiente paso, bloqueos) y se reescribe al terminar cada sesión; `journal/AAAA-MM-DD.md` guarda una entrada por sesión, `## HH:MM · título`, con lo que se hizo, lo que se aprendió y lo que queda. La IA lee `NOW.md` y los últimos días al empezar.

- Opción: `recent`, cuántos días repasa al empezar (3 por defecto): `neco memory add journal --recent 5`.
- Comando del asistente: `/<nombre>-handoff` para cerrar la sesión. En el dashboard: **Memoria → ⋯ → Cerrar la sesión en el diario**.
- Cuando hay muchos días, la IA resume cada mes antiguo en `journal/AAAA-MM.md`.

## `lessons`: lecciones aprendidas

Un `LESSONS.md` con reglas por área (código, herramientas y comandos, proceso y equipo): `- [AAAA-MM-DD] Cuando <situación> → <qué hacer>. Por qué: <motivo>`. La IA las repasa antes de cada tarea y añade una cuando la corriges o algo le sale mal.

- Comando del asistente: `/<nombre>-learn`, que repasa la sesión y saca las lecciones. En el dashboard: **Memoria → ⋯ → Sacar lecciones de la sesión**.

## `graph`: grafo de conocimiento

Entidades (personas, módulos, servicios, conceptos), sus relaciones y observaciones, en `graph.jsonl`. La IA lo maneja con el servidor MCP de memoria de referencia ([`@modelcontextprotocol/server-memory`](https://github.com/modelcontextprotocol/servers/tree/main/src/memory)), que Necodemicon añade a todos los asistentes como `memory-<nombre>`: corre en local con `npx` y guarda en ese fichero, sin ningún servicio externo. `GRAFO.md` es una vista legible que se regenera sola.

- Herramientas para la IA: `search_nodes`, `open_nodes`, `create_entities`, `add_observations`, `create_relations`, `delete_observations`…
- Desde el dashboard se pueden añadir observaciones a mano; la revisión avisa de líneas que no se entienden, entidades repetidas y relaciones que apuntan a entidades que no existen.

## `decisions`: solo decisiones

Un registro de decisiones (ADR) en `decisions/NNNN-titulo.md` con un `INDEX.md` que se rehace solo. Cada decisión guarda el contexto, la decisión, las consecuencias y, si la hay, a cuál sustituye.

- Comando del asistente: `/<nombre>-decide`.
- Desde la CLI: `neco decide "Usar Vite" --context "…" --supersedes 0002`.

Sin una memoria de decisiones, `neco decide` las guarda en `docs/decisions/`, junto a la documentación.

## Memoria desde la consola web

La sección **Memoria** del dashboard tiene pestañas de páginas (con editor, enlaces entre páginas y búsqueda; cada tipo añade lo suyo con su propio formulario: una nota, un hecho, una entrada del diario, una lección o una observación), fuentes por incorporar (arrastrar ficheros y pedir a la IA que las incorpore), decisiones (con «Sustituir») e **historial**: cambios pendientes, versiones con su diff y «Volver a esta versión». Desde su menú se revisa (lint, con «Arreglar con IA»), se pregunta a la memoria o se quita.

## Memoria en plantillas

Las plantillas pueden declarar la memoria (`basic` y `react-spa` traen la memoria de agente, `hechos`; `docs`, la wiki). Se crea al instalar, con su git.

## Añadir un sistema de memoria nuevo

Crea `src/memory/<id>.js` con esta interfaz y regístralo en `src/memory/index.js`:

```js
export default {
  id: 'mi-sistema',
  name: 'Mi sistema',
  description: '…',
  init(store) {},            // crea la estructura inicial
  pages(store) {},           // páginas editables
  raw(store) {},             // fuentes
  status(store) {},          // resumen para status y consola
  addSource(store, src) {},  // ingest / note (puede ser async)
  lint(store) {},            // problemas detectados
  instructions(store) {},    // texto para AGENTS.md
  prompts(store) {},         // comandos de barra que se generan
  search(store, q) {},       // puede ser async
  mcps(store) {},            // opcional: servidores MCP que se añaden a los asistentes
  fields: [],                // opcional: opciones al crearla ({ name, label, placeholder, hint })
  entry: {},                 // opcional: formulario para añadir desde el dashboard ({ title, intro, fields… })
};
```

La CLI, la consola web y los generadores lo usan automáticamente.
