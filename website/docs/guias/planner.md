---
title: Planner
description: Tablero, sprints y tickets del proyecto en Markdown.
---

# Planner

Cada proyecto tiene su planner en `.necodemicon/planner/`: tickets, épicas, sprints, comentarios e historial guardados como **Markdown versionado**. Es el antiguo Necodemicon 1.x convertido en módulo.

`neco init` lo crea salvo con `--no-planner`. Si el proyecto no lo tiene, `neco planner status` lo crea.

## Abrirlo

```bash
neco planner              # tablero web (http://127.0.0.1:4647, o un puerto libre)
neco planner --no-open    # sin abrir el navegador
```

Desde el [dashboard](consola-web.md), **Planner** en el menú lateral lo abre **en una pestaña nueva**, con el mismo tema que el dashboard y un enlace arriba a la izquierda (**‹ Necodemicon**) para volver. Cualquier enlace del dashboard a un ticket abre también esa pestaña, directamente en el ticket.

La página **Planner** del dashboard (si llegas a ella con su dirección) resume el tablero: tickets por estado, los últimos tickets y el botón **Abrir el planner**. Si prefieres el tablero dentro del dashboard, **Ábrelo aquí** lo incrusta.

Abierto por Necodemicon, cada ticket tiene un botón **Trabajar con IA**: ver [sesiones de IA](sesiones-ia.md).

## Desde la terminal

`neco planner <comando>` delega en la CLI del planner (`neco planner help` los lista todos):

```bash
neco planner new "Pantalla de pago"       # crea un ticket
neco planner ls                           # tickets abiertos
neco planner show TIEN-1                  # detalle con comentarios
neco planner move TIEN-1 "en curso"
neco planner comment TIEN-1 "Hecho el formulario"
neco planner check TIEN-1                 # checklist
neco planner done TIEN-1
```

Cada cambio crea un commit `tipo(ID): …` en el repositorio del proyecto, así el historial del planner viaja con el código.

## Para los asistentes (MCP)

El MCP `planner` (en el marketplace integrado) da a los asistentes herramientas para leer y actualizar tickets:

```bash
neco add mcp planner
neco install
```

El `AGENTS.md` generado incluye una sección **Tickets** que explica a la IA cómo usarlo. Los cambios que hace la IA quedan firmados con su nombre (Claude Code, Codex…) en nombre de la persona.

## Traer un tablero de Necodemicon 1.x

```bash
neco planner import ../mi-tablero-antiguo
```
