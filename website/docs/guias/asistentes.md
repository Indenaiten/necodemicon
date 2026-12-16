---
title: Asistentes
description: Activar asistentes, lanzarlos y qué genera neco para cada uno.
---

# Asistentes

neco soporta **Claude Code**, **OpenCode**, **Codex CLI** y **Gemini CLI**.

## Activar y desactivar

```bash
neco assistants                       # lista: activo, disponible en el PATH
neco assistants set claude,gemini     # sustituye la lista
neco assistants add codex
neco assistants remove opencode
neco install                          # aplica los cambios al runtime
```

Al desactivar un asistente, la siguiente instalación elimina los ficheros que había generado para él.

## Lanzar

```bash
neco run claude            # terminal nueva en el runtime
neco run gemini --here     # en la terminal actual
neco run codex -w frontend # runtime de otro workspace
```

Desde la [consola web](consola-web.md), el botón **Lanzar ▸** de cada asistente lo abre en la [terminal integrada](terminal.md) o en una ventana externa.

:::note
Hay que haber ejecutado `neco install` antes: el asistente necesita el runtime generado.
:::

## Qué genera cada uno

| Recurso | Claude Code | OpenCode | Codex CLI | Gemini CLI |
|---|---|---|---|---|
| Reglas y memoria | `AGENTS.md` importado desde `CLAUDE.md` (`@AGENTS.md`) | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` importado desde `GEMINI.md` (`@./AGENTS.md`) |
| Agentes | `.claude/agents/` | `.opencode/agents/` (modo subagent) | `.codex/agents/` + sección en `AGENTS.md` | `.gemini/agents/` |
| Skills | `.claude/skills/` | `.opencode/skills/` (o `.agents/skills/` si Codex está activo) | `.agents/skills/` | `.gemini/skills/` |
| Prompts | `.claude/commands/` | `.opencode/commands/` | skills `prompt-<nombre>` | `.gemini/commands/*.toml` |
| MCPs | `.mcp.json` | `opencode.json` | `.codex/config.toml` | `.gemini/settings.json` |
| Hooks | `.claude/settings.json` | plugin `.opencode/plugins/neco-hooks.js` | no soportado (aviso) | `.gemini/settings.json` |

Detalles por asistente:

- **Claude Code**: `.claude/settings.json` activa los MCPs del proyecto (`enableAllProjectMcpServers`) y añade a `permissions.additionalDirectories` las carpetas de memoria, para que pueda escribir en ellas.
- **OpenCode**: el plugin de hooks es compatible con OpenCode 2 (formato `id` + `setup`) y con OpenCode 1.
- **Codex CLI**: no tiene comandos de proyecto, así que cada prompt se publica como una skill `prompt-<nombre>`. Tampoco tiene hooks: `neco install` lo avisa.
- **Gemini CLI**: los prompts se convierten a TOML y `$ARGUMENTS` pasa a `{{args}}`.

La lista exacta de ficheros de cada instalación está en [Ficheros generados](../referencia/ficheros-generados.md).
