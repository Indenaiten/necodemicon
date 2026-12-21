---
title: Asistentes
description: Activar asistentes, lanzarlos y qué genera neco para cada uno.
---

# Asistentes

Necodemicon soporta **Claude Code**, **OpenCode**, **Codex CLI**, **Gemini CLI**, **Qwen Code** y **GitHub Copilot** (CLI y VS Code).

## Activar y desactivar

```bash
neco assistants                       # lista: activo, disponible en el PATH
neco assistants set claude,gemini     # sustituye la lista
neco assistants add codex
neco assistants remove opencode
neco assistants default claude        # el que usan work, review, eval y los agentes
neco install                          # aplica los cambios al runtime
```

Los proyectos nuevos empiezan con **OpenCode** (por defecto) y **Claude Code**. En el dashboard, «Hacer por defecto» en la tarjeta de cada asistente.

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

| Recurso | Claude Code | OpenCode | Codex CLI | Gemini CLI | Qwen Code | GitHub Copilot |
|---|---|---|---|---|---|---|
| Reglas y memoria | `AGENTS.md` importado desde `CLAUDE.md` (`@AGENTS.md`) | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` importado desde `GEMINI.md` (`@./AGENTS.md`) | `AGENTS.md` importado desde `QWEN.md` | `AGENTS.md` (y `.github/copilot-instructions.md` que lo señala) |
| Agentes | `.claude/agents/` | `.opencode/agents/` (modo subagent) | `.codex/agents/` + sección en `AGENTS.md` | `.gemini/agents/` | `.qwen/agents/` | `.github/agents/*.agent.md` |
| Skills | `.claude/skills/` | `.opencode/skills/` (o `.agents/skills/` si Codex está activo) | `.agents/skills/` | `.gemini/skills/` | `.qwen/skills/` | `.github/skills/` (o `.claude/skills/` si Claude está activo) |
| Prompts | `.claude/commands/` | `.opencode/commands/` | skills `prompt-<nombre>` | `.gemini/commands/*.toml` | `.qwen/commands/*.toml` | `.github/prompts/*.prompt.md` |
| MCPs | `.mcp.json` | `opencode.json` | `.codex/config.toml` | `.gemini/settings.json` | `.qwen/settings.json` | `.vscode/mcp.json` y `.copilot/mcp-config.json` |
| Hooks | `.claude/settings.json` | plugin `.opencode/plugins/neco-hooks.js` | no soportado (aviso) | `.gemini/settings.json` | no soportado (aviso) | no soportado (aviso) |

Detalles por asistente:

- **Claude Code**: `.claude/settings.json` activa los MCPs del proyecto (`enableAllProjectMcpServers`) y añade a `permissions.additionalDirectories` las carpetas de memoria, para que pueda escribir en ellas.
- **OpenCode**: el plugin de hooks es compatible con OpenCode 2 (formato `id` + `setup`) y con OpenCode 1.
- **Codex CLI**: no tiene comandos de proyecto, así que cada prompt se publica como una skill `prompt-<nombre>`. Tampoco tiene hooks: `neco install` lo avisa.
- **Gemini CLI**: los prompts se convierten a TOML y `$ARGUMENTS` pasa a `{{args}}`.
- **Qwen Code** (derivado de Gemini CLI): lee `QWEN.md`, que importa `AGENTS.md`; prompts en TOML con `{{args}}`, como Gemini. Se instala con `npm i -g @qwen-code/qwen-code` y se entra con la cuenta de Qwen o con la clave de un proveedor compatible con OpenAI.
- **GitHub Copilot**: en los prompts `$ARGUMENTS` pasa a `${input:args}`. `neco run copilot` añade `--additional-mcp-config @.copilot/mcp-config.json`; VS Code lee `.vscode/mcp.json` al abrir el runtime.

La lista exacta de ficheros de cada instalación está en [Ficheros generados](../referencia/ficheros-generados.md).
