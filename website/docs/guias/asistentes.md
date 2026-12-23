---
title: Asistentes
description: Instalar OpenCode, Claude Code, Codex, Gemini, Copilot o Grok, elegir cuáles usa el proyecto, abrirlos y qué recibe cada uno.
---

# Asistentes

Necodemicon no es otra IA: prepara el proyecto para la que uses. Funciona con seis asistentes, y puedes tener varios
activos a la vez: todos ven las mismas reglas, la misma memoria y los mismos tickets.

| Asistente | De quién | Con qué cuenta |
|---|---|---|
| **OpenCode** (el de por defecto) | Código abierto | La de cualquier modelo, también en tu ordenador |
| **Claude Code** | Anthropic | Claude, o una clave de la API |
| **Codex CLI** | OpenAI | ChatGPT, o una clave de la API |
| **Gemini CLI** | Google | Una clave de AI Studio |
| **GitHub Copilot** (terminal y VS Code) | GitHub | Copilot |
| **Grok Build** (incluye el antiguo Cursor CLI) | xAI | Grok, o una clave de la API |

## Instalarlos

En el dashboard, **IA → Asistentes → Instalar**. Se instalan para todo el ordenador con su paquete oficial de npm; Grok
Build, con el instalador de xAI. Lo que va haciendo se ve en un panel: si lo cierras, sigue, y vuelve a abrirse desde
**En marcha**, en la cabecera.

Al terminar, **Conectar cuenta** abre su inicio de sesión. Tus cuentas y claves las guarda cada asistente; Necodemicon
no las ve.

## Elegir los del proyecto

```bash
neco assistants                       # cuáles están activos y cuáles, instalados
neco assistants set claude,gemini     # sustituye la lista
neco assistants add codex
neco assistants remove opencode
neco assistants default claude        # el que se propone siempre
```

Los proyectos nuevos empiezan con **OpenCode** y **Claude Code**. En el dashboard, los demás están en la misma página, con
**Usar en el proyecto**; **Usar por defecto** y **Dejar de usarlo aquí** están en el menú de cada uno. Al quitar uno se borran los ficheros que Necodemicon había escrito para él; el
programa sigue instalado.

## Abrirlos

En la página **Asistentes** o en el inicio del proyecto, **Abrir** lo lanza en la [terminal del dashboard](terminal.md), o en
otra ventana si lo prefieres. Desde la terminal:

```bash
neco run claude            # en una terminal nueva
neco run gemini --here     # en la terminal actual
```

Se abre en `workspace/`, donde están sus ficheros y tus apps. Mientras trabaja, lo ves en la [Oficina](actividad.md#oficina).

### El chat de OpenCode

**Asistentes → Chat de OpenCode** abre la web del propio OpenCode dentro del dashboard, con los agentes, las skills y las
conexiones del proyecto. Solo se puede abrir en el ordenador donde está Necodemicon.

## Qué pueden hacer solos

En **Asistentes → Permisos** eliges un perfil para todos (**Prudente**, **Normal** o **Sin preguntas**) y lo que permites o
prohíbes siempre. Ver [Permisos](permisos.md).

## Qué genera cada uno

Todo sale de lo mismo, el manifiesto del proyecto, escrito como lo espera cada uno:

| | Claude Code | OpenCode | Codex CLI | Gemini CLI | GitHub Copilot | Grok Build |
|---|---|---|---|---|---|---|
| Reglas y memoria | `CLAUDE.md`, que importa `AGENTS.md` | `AGENTS.md` | `AGENTS.md` | `GEMINI.md`, que importa `AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| Agentes | `.claude/agents/` | `.opencode/agents/` | `.codex/agents/*.toml` | `.gemini/agents/` | `.github/agents/` | `.grok/agents/` |
| Skills | `.claude/skills/` | `.opencode/skills/` | `.agents/skills/` | `.gemini/skills/` | `.github/skills/` | `.grok/skills/` |
| Prompts | `.claude/commands/` | `.opencode/commands/` | skills `prompt-<nombre>` | `.gemini/commands/` | `.github/prompts/` | skills `prompt-<nombre>` |
| MCP | `.mcp.json` | `opencode.json` | `.codex/config.toml` | `.gemini/settings.json` | `.vscode/mcp.json` y `.copilot/mcp-config.json` | `.grok/config.toml` |
| Hooks | `.claude/settings.json` | `.opencode/plugins/` | `.codex/hooks.json` | `.gemini/settings.json` | `.github/hooks/` | `.grok/hooks/` |

Si dos asistentes leen la misma carpeta de skills, se escriben una sola vez. La lista completa está en
[Ficheros generados](../referencia/ficheros-generados.md).

## La primera vez

Algunos piden permiso antes de usar lo que trae un proyecto. Es una sola vez en cada carpeta:

| Asistente | Qué pide |
|---|---|
| **Claude Code**, **GitHub Copilot** | Confiar en la carpeta |
| **Codex CLI** | Confiar en la carpeta y aceptar los hooks: escribe `/hooks` y revísalos |
| **Grok Build** | Confiar en la carpeta y en los hooks (`/hooks-trust`) |

Hasta que aceptas los hooks, el asistente funciona, pero no sale en la [Actividad](actividad.md) ni en la Oficina.

## Detalles de cada uno

- **OpenCode**: se instala la versión 2. Los hooks son un plugin que también vale para la 1.
- **Codex CLI**: no tiene comandos de proyecto, así que cada prompt es una skill `prompt-<nombre>`.
- **Gemini CLI**: entra con una clave de AI Studio (`GEMINI_API_KEY`).
- **GitHub Copilot**: ábrelo desde Necodemicon o con `neco run copilot`, que le pasa las conexiones MCP y los permisos.
  VS Code las lee de `.vscode/mcp.json` al abrir `workspace/`.
- **Grok Build**: se actualiza con `grok update`. xAI no documenta cómo desinstalarlo, así que Necodemicon no lo ofrece.

## Los que ya no están

Qwen Code, Kilo Code, Kiro, Kimi Code, Mistral Vibe, Muse Code y OpenHarness se han retirado para cuidar mejor los seis que quedan:
a casi todos les faltaban las conexiones, los hooks o los permisos del proyecto.

Si tu proyecto tenía alguno, Necodemicon lo ignora y quita lo que había generado para él. **No lo desinstala**: puedes seguir
abriéndolo por tu cuenta en `workspace/`, y casi todos leen `AGENTS.md`.

Los modelos de esas marcas (Qwen, Kimi, Mistral, GLM…) se pueden usar en **OpenCode**, conectando su cuenta.
