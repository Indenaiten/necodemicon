---
title: Invocar agentes y prompts
description: Lanzar un agente o un prompt con el asistente que elijas.
---

# Invocar agentes y prompts

Los agentes y prompts del proyecto se pueden lanzar directamente, sin recordar la sintaxis de cada asistente.

```bash
neco agent list
neco agent run architect "revisa el diseño del checkout" --assistant claude
neco prompt list
neco prompt run review-pr --assistant opencode
neco agent run architect --dry-run        # muestra el comando sin ejecutarlo
```

`--assistant` es opcional: por defecto usa el primer asistente activo. `prompt list` incluye los prompts de los sistemas de memoria (por ejemplo `wiki-ingest` o `decisiones-decide`).

## Cómo se traduce

| Asistente | Agente | Prompt |
|---|---|---|
| Claude Code | `claude --agent a "tarea"` | `claude "/nombre args"` |
| OpenCode | `opencode --prompt "Usa el agente «a»…"` | `--prompt` con las instrucciones de `.opencode/commands/` |
| Codex CLI | primer mensaje | la skill `prompt-nombre` |
| Gemini CLI | `gemini -i "…"` | `gemini -i "/nombre args"` |
| Qwen Code | `qwen -i "…"` | `qwen -i "/nombre args"` |
| GitHub Copilot | `copilot --agent a -i "tarea"` | `-i` con `.github/prompts/nombre.prompt.md` |
| Grok Build | primer mensaje | primer mensaje con `.grok/skills/prompt-nombre/SKILL.md` |
| Kilo Code | `kilo --agent a --prompt "tarea"` | `--prompt` con las instrucciones de `.kilo/commands/` |
| Kiro CLI | `kiro-cli chat --agent a "tarea"` | primer mensaje con `.kiro/prompts/nombre.md` |
| Kimi Code | `kimi --agent a` y la tarea escrita en su terminal | escrito en su terminal |
| Mistral Vibe, Muse Code, OpenHarness | escrito en su terminal | escrito en su terminal, con la skill `prompt-nombre` |

## Desde el dashboard

En las listas de agentes y prompts, **Invocar** / **Lanzar** abre un diálogo para elegir asistente y escribir la tarea. Se abre en la terminal integrada. El asistente elegido se recuerda.

Para trabajar sobre un ticket, usa [sesiones de IA](sesiones-ia.md).
