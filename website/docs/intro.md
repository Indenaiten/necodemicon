---
title: ¿Qué es Necodemicon?
description: Un framework de desarrollo con IA que reúne en tu ordenador los asistentes, el planner, el código, las notas y los servicios de cada proyecto.
---

# ¿Qué es Necodemicon?

**Necodemicon** es un framework de desarrollo con IA. Se instala en tu ordenador y organiza todo lo que rodea a un
proyecto: qué saben los asistentes, qué pueden hacer, en qué ticket trabajan, dónde está el código y qué servicios
necesita para arrancar.

Funciona con **Claude Code**, **OpenCode**, **Codex CLI**, **Gemini CLI**, **Qwen Code**, **GitHub Copilot**, **Grok
Build**, **Kilo Code**, **Kiro CLI**, **Kimi Code**, **Mistral Vibe**, **Muse Code** y **OpenHarness**. Declaras las
cosas una vez y cada uno las recibe en su formato.

## Qué resuelve

| Sin Necodemicon | Con Necodemicon |
|---|---|
| Cada asistente tiene su fichero de instrucciones, y se desincronizan | Un [manifiesto](referencia/manifiesto.md) del que salen los de todos |
| La IA empieza de cero en cada sesión | [Memoria](guias/memoria.md) y [decisiones](guias/decisiones.md) que lee al arrancar |
| No se sabe qué hizo la IA ni para qué | Cada [sesión](guias/sesiones-ia.md) queda en su ticket, con commits, tiempo y [coste](guias/uso-coste.md) |
| Montar el proyecto en otro ordenador lleva un día | [`neco summon`](guias/invocar.md) lo recrea desde su repositorio |
| Las notas, los enlaces y las tareas están en cinco webs | [Notebook](guias/notebook.md), [Pocket](guias/pocket.md) y [Planner](guias/planner.md), en Markdown y en tu disco |

## Las piezas

- **[Dashboard](guias/consola-web.md)**: todo desde el navegador, en tu ordenador y sin cuenta.
- **[Asistentes](guias/asistentes.md)**: se instalan con un clic y comparten agentes, skills, reglas, prompts, hooks y MCP.
- **[Planner](guias/planner.md)**: tablero, sprints y tickets en Markdown. **Trabajar con IA** abre el asistente con el ticket delante, en su branch, y [termina en una pull request](guias/ticket-pr.md).
- **[Oficina](guias/actividad.md)**: quién está trabajando ahora, sobre qué fichero y si te espera.
- **[Workspace](guias/workspace.md)** y **[Git](guias/git.md)**: las apps del proyecto con su README, su changelog y todas las branches de todos los repositorios en una página.
- **[Catálogo](guias/catalogo.md)**: piezas probadas que la IA copia en vez de reescribir.
- **[Servicios](guias/servicios.md)** y **[Tecnologías](guias/tecnologias.md)**: PostgreSQL, Penpot, Node 22 o Java 21, instalados desde la misma pantalla.
- **[MCP de Necodemicon](guias/mcp-necodemicon.md)**: el proyecto entero como herramientas, para tus asistentes o para ChatGPT, Claude y Gemini.

## Cómo funciona

```
tienda/
├─ manifest/          la configuración del proyecto, con su propio repositorio
│  ├─ manifest.yaml     asistentes, recursos, apps y permisos
│  └─ resources/        tus agentes, skills y reglas
├─ planner/           tickets y sprints
├─ notebook/          las notas
├─ pocket/            los sitios web guardados
├─ workspace/
│  └─ main/           las apps, y donde se abre cada asistente
├─ docs/              la documentación del proyecto
└─ .necodemicon/      lo que es solo tuyo: memoria, sesiones y contenido privado
```

1. **Creas** el proyecto con `neco init` o desde el dashboard. También puedes [añadirlo a una carpeta con código](guias/invocar.md).
2. **Declaras** asistentes, recursos y apps. Todo acaba en `manifest/manifest.yaml`.
3. **Se genera** la configuración de cada asistente en `workspace/main/`.
4. **Trabajas**: abres un ticket con la IA, y lo que hace queda registrado en él.

Son ficheros normales. Se leen sin Necodemicon, se versionan con git y no dependen de ninguna nube.

## Por dónde empezar

1. [Instálalo](instalacion.mdx): un comando, y trae lo que falte.
2. [Crea tu primer proyecto](primeros-pasos.md) en cinco minutos.
3. [Aprende los conceptos](conceptos.md): manifiesto, workspaces y recursos.

¿Tu equipo ya lo usa? Ve directo a [traer su proyecto](guias/invocar.md#traer-un-proyecto-que-ya-existe).
