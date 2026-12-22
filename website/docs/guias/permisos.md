---
title: Permisos de los agentes
description: Qué pueden hacer los asistentes sin preguntarte, con un perfil y unas pocas reglas que valen para todos.
---

# Permisos de los agentes

Dices una vez qué pueden hacer los asistentes y Necodemicon lo traduce al formato de cada uno. En el dashboard está en **Asistentes → Permisos**; en el manifiesto queda así:

```yaml
# manifest/manifest.yaml
permissions:
  profile: standard          # strict | standard | open
  allow: [shell:npm test, shell:git status]
  deny: [shell:rm -rf, web, mcp:github]
```

## Perfiles

| Perfil | En el dashboard | Qué hace |
|---|---|---|
| `strict` | Prudente | Pregunta antes de ejecutar, editar o ir a la web |
| `standard` | Normal | El comportamiento de cada asistente (por defecto) |
| `open` | Sin preguntas | Edita y ejecuta sin pedir permiso. Solo en entornos aislados |

## Reglas

`herramienta[:patrón]`, con herramienta `shell`, `edit`, `read`, `web` o `mcp`. `deny` siempre gana a `allow`.

## Cómo se traduce

| | Claude Code | OpenCode | Codex CLI | Gemini CLI | Qwen Code | Copilot |
|---|---|---|---|---|---|---|
| Dónde | `.claude/settings.json` (`permissions`) | `opencode.json` (`permission`) | `.codex/config.toml` | `.gemini/settings.json` (`tools`) | `.qwen/settings.json` (`tools`) | argumentos al lanzarlo |
| `shell:npm test` | `Bash(npm test:*)` | `bash: {"npm test*": allow}` | — | `run_shell_command(npm test)` | `run_shell_command(npm test)` | `--allow-tool 'shell(npm test)'` |
| `web` | `WebFetch`, `WebSearch` | `webfetch` | `network_access` | `web_fetch`, `google_web_search` | `web_fetch`, `web_search` | — |
| `mcp:github` | `mcp__github` | `github_*` | — | `mcp.excluded` | `mcp.excluded` | `--deny-tool github` |
| perfil | `ask` / `defaultMode` | `ask` / `allow` | `approval_policy`, `sandbox_mode` | `tools.allowed` | `tools.allowed` | `--allow-all-tools` |

Y en los demás:

| | Grok Build | Kilo Code | Mistral Vibe | Kiro CLI, Kimi Code, Muse Code, OpenHarness |
|---|---|---|---|---|
| Dónde | `.grok/config.toml` (`[permission]`) | `kilo.json` (`permission`) | `.vibe/config.toml` | argumentos al lanzarlo |
| `shell:npm test` | `Bash(npm test*)` | `bash: {"npm test*": allow}` | `[tools.bash] allowlist_extra` | — |
| `web` | `WebFetch`, `WebSearch` | `webfetch` | — | — |
| `mcp:github` | `MCPTool(github__*)` | `github_*` | — | — |
| perfil | `ask` / `permission_mode = "always-approve"` | `ask` / `allow` | `default_approval_policy` | solo «Sin preguntas»: `--trust-all-tools`, `--yolo`, `--disable-approval`, `--permission-mode auto` |

Lo que un asistente no puede expresar se avisa en `neco install` (Codex, por ejemplo, solo entiende el perfil). Grok Build, además, nunca lee los `.env` ni los secretos de Necodemicon, igual que Claude Code.

## Por agente

En el frontmatter de un agente:

```markdown
---
name: docs-writer
permissions: { profile: strict, deny: [shell] }
---
```

Claude Code lo convierte en `permissionMode` y `disallowedTools`; OpenCode, en el `permission` del agente.

Las reglas que impiden leer los secretos (`.env`, `~/.necodemicon/secrets`) se añaden siempre.
