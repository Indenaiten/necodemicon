---
title: Conceptos
description: Manifiesto, workspaces, recursos, colecciones y qué se comparte y qué es solo tuyo.
---

# Conceptos

## El manifiesto

`manifest/manifest.yaml` es la **fuente de verdad** del proyecto: qué asistentes lo usan, qué agentes, reglas y MCP
tienen, qué apps lo forman y qué pueden hacer solos. Se cambia desde el dashboard, con la CLI o a mano; los tres
escriben el mismo fichero.

```yaml
name: tienda
assistants: [opencode, claude]
default: opencode
marketplace: [builtin]
rules: [conventional-commits, language-es]
mcps: [context7]
memory:
  - { name: hechos, system: facts }
```

La carpeta `manifest/` tiene **su propio repositorio**, aparte del código. Con él se recrea todo el proyecto en otro
ordenador. La referencia completa está en [Manifiesto](referencia/manifiesto.md).

## Qué se comparte y qué es solo tuyo

| Carpeta | Qué tiene | Repositorio |
|---|---|---|
| `manifest/` | La configuración | El suyo |
| `planner/`, `notebook/`, `pocket/`, `catalog/` | Tickets, notas, sitios y piezas | Uno cada una |
| `workspace/<ws>/<app>` | El código de cada app | El de cada app |
| `docs/`, `service/`, `README.md` | Lo que está en la raíz | El del proyecto |
| `.necodemicon/memory` | Lo que la IA aprende del proyecto | El suyo |
| `.necodemicon/private` | Tus notas, sitios y tickets [privados](guias/privado.md) | Ninguno |
| `~/.necodemicon` | Tu [perfil](guias/perfil.md), secretos, contraseñas y ajustes | Ninguno |

Cada carpeta con su git se conecta a un repositorio cuando quieras, y las que no conectes se quedan en tu ordenador.
`neco paths` enseña dónde está cada cosa y si se versiona.

## Workspaces

Un workspace es un espacio dentro del proyecto con sus propios asistentes, apps y recursos. Siempre hay uno, **`main`**.
Crea más cuando una parte necesite algo distinto: el frontend con sus skills de React, el backend con las suyas.

Los demás **heredan de `main`** y añaden lo suyo. Cada uno vive en `workspace/<nombre>/`. Ver
[Workspaces y repositorios](guias/workspaces-repos.md).

## La carpeta de los asistentes

Los asistentes se abren en `workspace/<ws>/`. Ahí está lo que cada uno sabe leer: `AGENTS.md`, `CLAUDE.md`,
`.claude/`, `.opencode/`, `.mcp.json`… Lo genera `neco install` a partir del manifiesto, así que:

- no se edita a mano ni se versiona;
- si lo cambias, `neco status` y la página [Salud](guias/salud.md) avisan;
- lo que ya no toque se borra solo en la siguiente generación.

Ver [Ficheros generados](referencia/ficheros-generados.md).

## Recursos

Son lo que hace mejores a los asistentes. Se declaran por su nombre en el manifiesto:

| Tipo | Qué es |
|---|---|
| **Agentes** | Especialistas a los que delegar: arquitectura, revisión, pruebas |
| **Skills** | Capacidades que el asistente carga cuando las necesita |
| **Reglas** | Normas que sigue siempre; van a `AGENTS.md` |
| **Prompts** | Comandos de barra, como `/review-pr` |
| **Hooks** | Comandos que se lanzan cuando el asistente hace algo |
| **MCP** | Conexiones con otros programas y servicios |
| **Herramientas** | Scripts con instalación y acciones que la IA puede ejecutar |

Se buscan primero en `manifest/resources/` y después en los marketplaces, por orden. Así, uno propio con el mismo
nombre sustituye al del marketplace. Ver [Recursos](guias/recursos.md) y su [formato](referencia/formato-recursos.md).

## Plantillas, colecciones y marketplaces

- Una **plantilla** es un conjunto de recursos con nombre. Añadirla los activa todos.
- Un **marketplace** es una carpeta o un repositorio con recursos. `builtin` viene con Necodemicon.
- Una **colección** es un marketplace tuyo, creado dentro del proyecto para compartir lo que hacéis.

Ver [Plantillas y marketplace](guias/plantillas-marketplace.md).

## Memoria

Lo que la IA aprende y tiene que recordar en la siguiente sesión. Hay tres, y no se mezclan:

- La **del proyecto**: hechos, decisiones y lecciones, en `.necodemicon/memory`. Ver [Memoria](guias/memoria.md).
- La **personal**: quién eres y cómo quieres que te hable. Sirve en todos tus proyectos y no se comparte. Ver
  [Tu perfil](guias/perfil.md#la-memoria-personal).
- Las **decisiones** de arquitectura, con su porqué. Ver [Registro de decisiones](guias/decisiones.md).

## Servicios, tecnologías y programas

- Un **servicio** es un contenedor de Docker: PostgreSQL, Redis, Penpot. Puede ser común a todo el equipo, privado tuyo o
  global para todos tus proyectos. Ver [Servicios](guias/servicios.md).
- Una **tecnología** es un lenguaje o una utilidad con versiones: Node 22, Java 21. Cada proyecto fija la suya. Ver
  [Tecnologías](guias/tecnologias.md).
- Un **programa** es algo del ordenador, como Docker o GitHub CLI. Se instala desde **Servicios → Catálogo**.
