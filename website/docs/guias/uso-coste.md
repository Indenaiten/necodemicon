---
title: Uso y coste de la IA
description: Tokens y coste de cada sesión, por ticket, asistente y día.
---

# Uso y coste de la IA

Al cerrar una sesión de `neco work`, Necodemicon lee cuántos tokens ha gastado y lo deja en la sesión y en el comentario final del ticket:

```
42 min · 3 commits · 182 k entrada · 21 k salida · 640 k caché · $1.23 (estimado) · claude-sonnet-5-6
```

## De dónde sale

| Asistente | Fuente | Coste |
|---|---|---|
| Claude Code | `~/.claude/projects/*/<sesión>.jsonl` | estimado con los precios |
| OpenCode | `opencode export <sesión>` | el que da OpenCode |
| Codex CLI | `~/.codex/sessions/**/rollout-*.jsonl` | estimado con los precios |
| Gemini CLI, Copilot, Grok Build | — | solo minutos |

Todo se lee en local: no se llama a ninguna API.

## Precios

Los precios por millón de tokens están en `marketplace/catalog/pricing.yaml` (aproximados). Cámbialos para tu proyecto en el manifiesto:

```yaml
pricing:
  claude-sonnet: { input: 3, output: 15, cache_read: 0.3, cache_write: 3.75 }
  mi-modelo: { input: 1, output: 2 }
```

Se usa la clave más larga contenida en el id del modelo (`claude-sonnet-5-6` → `claude-sonnet`).

## Consultarlo

```bash
neco usage                 # totales, por asistente y por ticket
neco usage --since 7d
neco usage --issue TIEN-1
```

En el dashboard está en **Actividad → Uso y coste**, por asistente, ticket y día, con el periodo que elijas. **Actividad → Sesiones** enseña el de cada una.
