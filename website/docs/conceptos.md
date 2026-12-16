---
title: Conceptos
description: Manifiesto, workspaces, runtime, recursos, plantillas y marketplace.
---

# Conceptos

## Manifiesto

`.necodemicon/manifest.yaml` es la **fuente de verdad**: qué asistentes, qué recursos, qué repositorios y qué memoria usa el proyecto. Se edita con la CLI, con la consola web o a mano. Referencia completa en [Manifiesto](referencia/manifiesto.md).

```yaml
name: checkout-platform
assistants: [claude, opencode, codex, gemini]
runtime: runtimes/{workspace}
marketplace: [builtin]
templates: ["builtin#templates/basic"]
rules: [language-es]
mcps: [context7]
memory:
  - { name: wiki, system: karpathy }
```

## Workspaces

Un proyecto tiene siempre el workspace **`root`**. Puedes crear más (`neco workspace create frontend`): cada uno tiene su manifiesto en `.necodemicon/workspaces/<ws>/manifest.yaml`, **hereda del root** (`extends: root`) y añade sus propios recursos y repositorios. Las listas se combinan por nombre: lo del workspace se suma a lo del root.

Casi todos los comandos aceptan `-w <workspace>`.

## Runtime

El **runtime** es la carpeta que genera `neco install` para un workspace (por defecto `runtimes/<workspace>/`). Contiene la configuración nativa de cada asistente, los repositorios montados en `repos/` y la memoria enlazada en `.memory/`. Es donde **se lanza el asistente**.

- Se regenera siempre desde el manifiesto: no edites sus ficheros a mano.
- neco guarda la lista de ficheros que generó (`.neco-generated.json`) y borra los que ya no correspondan en la siguiente instalación.
- Con `runtime: "."` se genera en la raíz del proyecto, si prefieres no usar una carpeta aparte.

## Recursos

Siete tipos, todos declarados por nombre en el manifiesto:

| Tipo | Qué es | Formato |
|---|---|---|
| `agents` | Subagentes especializados | `agents/<n>.md` |
| `skills` | Capacidades que el asistente carga cuando las necesita | `skills/<n>/SKILL.md` |
| `rules` | Instrucciones que van a `AGENTS.md` | `rules/<n>.md` |
| `hooks` | Comandos que se ejecutan en eventos del asistente | `hooks/<n>.yaml` |
| `prompts` | Comandos de barra (`/review-pr`) | `prompts/<n>.md` |
| `mcps` | Servidores MCP | `mcps/<n>.yaml` |
| `tools` | Scripts con ciclo de vida y goals | `tools/<n>/tool.yaml` |

Se buscan, por orden, en los **recursos locales** (`.necodemicon/resources/<tipo>/`) y después en los **marketplaces** configurados. Detalle de cada formato en [Formato de recursos](referencia/formato-recursos.md).

## Plantillas

Una plantilla es un conjunto de recursos (y memoria) con nombre. Activarla equivale a añadir todos sus recursos; en la consola y en `neco list` aparecen con la etiqueta `TEMPLATE`.

## Marketplace

Una carpeta o repositorio git con la estructura de recursos. `builtin` es el que trae necodemicon; puedes añadir carpetas locales o repos (`github:org/repo`). Ver [Plantillas y marketplace](guias/plantillas-marketplace.md).

## Memoria

Almacenes de conocimiento persistente en `.necodemicon/memory/<nombre>/`, cada uno gestionado por un **sistema** (`karpathy`, `notes`…). Se enlazan al runtime y se generan instrucciones, skills y comandos para que el asistente los use. Ver [Memoria](guias/memoria.md).
