---
title: Memoria
description: Memoria persistente para los asistentes con sistemas enchufables (LLM Wiki de Karpathy y notas).
---

# Memoria

La memoria permite que el conocimiento del proyecto **sobreviva entre sesiones y entre asistentes**: decisiones, arquitectura, glosario, incidencias… Se guarda como markdown en `.necodemicon/memory/<nombre>/`, se versiona con el proyecto y se enlaza a cada runtime en `.memory/<nombre>`.

Un proyecto puede tener **varias memorias**, cada una gestionada por un **sistema**.

```bash
neco memory systems
```

```
  karpathy   LLM Wiki (Karpathy)
             Wiki markdown mantenida por el LLM: fuentes inmutables en raw/, páginas en wiki/, index.md y log.md…
  notes      Notas (MEMORY.md)
             Un único fichero MEMORY.md con hechos breves y fechados, agrupados por tema…
```

## Crear y gestionar memorias

```bash
neco memory add karpathy --name wiki       # crea .necodemicon/memory/wiki
neco memory add notes --name decisiones
neco memory list
neco memory status wiki
neco memory remove decisiones              # la desactiva; los ficheros se conservan
neco install                               # genera instrucciones, skills y comandos
```

`--path` permite guardar la memoria en otra carpeta del proyecto.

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

## Memoria desde la consola web

La sección **Memoria** muestra una tarjeta por memoria con su estado (páginas, fuentes, pendientes). El explorador permite navegar páginas y fuentes, editar páginas, añadir fuentes, ejecutar el lint y buscar.

## Memorias en plantillas

Las plantillas pueden declarar memorias (`basic` trae `wiki`). Se crean al instalar como cualquier otra.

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
  addSource(store, src) {},  // ingest / note
  lint(store) {},            // problemas detectados
  instructions(store) {},    // texto para AGENTS.md
  prompts(store) {},         // comandos de barra que se generan
  search(store, q) {},
};
```

La CLI, la consola web y los generadores lo usan automáticamente.
