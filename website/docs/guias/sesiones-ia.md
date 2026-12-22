---
title: Sesiones de IA y tickets
description: Trabaja en un ticket con un asistente y deja el rastro de la sesión en el ticket.
---

# Sesiones de IA y tickets

Una **sesión** es un asistente trabajando sobre un ticket del [planner](planner.md). Necodemicon la enlaza con el ticket de principio a fin.

```bash
neco work TIEN-12
neco work TIEN-12 "empieza por los tests" --assistant opencode --agent architect
```

## Qué pasa

**Al empezar**

1. El ticket pasa a **en curso** (si estaba por hacer).
2. Se añade al ticket un comentario con el asistente, el agente, la indicación y **el comando para reanudar** la sesión (Claude Code y OpenCode).
3. El asistente arranca en `workspace/main` con el ticket como primer mensaje y las variables `NECO_ISSUE`, `NECO_SESSION` y `NECO_AGENT`.

**Durante**

Con el [MCP de Necodemicon](mcp-necodemicon.md), la IA lee el ticket, marca su checklist y comenta. Todo queda firmado con su nombre.

**Al cerrar el asistente**

Se registra en el ticket un **trabajo realizado** con la duración, el código de salida y los **commits** hechos durante la sesión (en el proyecto y en sus apps).

## Desde el planner y el dashboard

- En el **planner**, el botón **Trabajar con IA** de cada ticket.
- En el **dashboard**, **Oficina → Trabajar en un ticket**. Se abre en la terminal integrada.
- **Actividad → Sesiones** las lista todas, con buscador y filtros, y **Seguir** retoma una. Por dentro se ven en la [Oficina](actividad.md#ver-lo-que-hace).

## Comandos

| Comando | Descripción |
|---|---|
| `work <TICKET> [indicación] [--assistant id] [--agent n] [--worktree] [--pr] [--no-branch] [--dry-run]` | Abre la sesión en la [branch del ticket](ticket-pr.md); con `--dry-run` solo muestra el comando |
| `agent run <agente> [tarea] --issue <TICKET>` | Lo mismo, partiendo del agente |
| `session list [--issue ID]` | Sesiones (las 50 últimas) |
| `session end <id> [--code N]` | Cierra a mano una sesión que quedó abierta |

Al cerrar, el comentario del ticket incluye también los [tokens y el coste](uso-coste.md) de la sesión.

Los registros están en `.necodemicon/sessions/` (no se versionan; lo importante queda en el ticket).

## Reanudar

| Asistente | Cómo |
|---|---|
| Claude Code | `claude --resume <uuid>` (Necodemicon fija el id con `--session-id`) |
| OpenCode | `opencode --session ses_…` |
| Codex, Gemini, Copilot | Sus propios comandos de historial; el ticket guarda el resto |
