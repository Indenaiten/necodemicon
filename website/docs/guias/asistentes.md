---
title: Asistentes
description: Instalar OpenCode, Claude Code, Codex, Gemini y los demás, elegir cuáles usa el proyecto, abrirlos y qué se genera para cada uno.
---

# Asistentes

Necodemicon no es otra IA: prepara el proyecto para la que uses. Funciona con **OpenCode** (el que viene por defecto), **Claude Code**, **Codex CLI**, **Gemini CLI**, **Qwen Code**, **GitHub Copilot** (CLI y VS Code), **Grok Build** (que incluye el antiguo Cursor CLI), **Kilo Code**, **Kiro CLI**, **Kimi Code**, **Mistral Vibe**, **Muse Code** y **OpenHarness**. Puedes tener varios activos a la vez: todos ven las mismas reglas, la misma memoria y los mismos tickets.

## Instalarlos

En el dashboard, **Asistentes → Instalar**. Cada uno se instala para todo el ordenador con su paquete o su instalador oficial. Lo que va haciendo se ve en un panel; si lo cierras, sigue y vuelve a abrirse desde **En marcha**, en la cabecera.

| Asistente | Cómo se instala | Cuenta |
|---|---|---|
| Claude Code, OpenCode, Codex CLI, Gemini CLI, Qwen Code, GitHub Copilot, Kilo Code | npm (su paquete oficial) | al abrirlo o con su comando de inicio de sesión |
| Kimi Code | npm (`@moonshot-ai/kimi-code`), con Node 22.19 o superior | `kimi login` |
| Grok Build | instalador oficial de xAI (PowerShell en Windows, `curl` en macOS y Linux); se actualiza con `grok update` | `grok login` o `XAI_API_KEY` |
| Kiro CLI | instalador oficial en macOS y Linux; en Windows, **Descargar** abre su página de descargas | `kiro-cli login` |
| Mistral Vibe | en Windows, `uv tool install` (instala uv si no está); en macOS y Linux, su instalador | `vibe --setup` o `MISTRAL_API_KEY` |
| Muse Code | instalador oficial de Meta. Es de pago | al abrirlo, o `META_API_KEY` |
| OpenHarness | instalador oficial de HKUDS | `oh setup` (`openh setup` en PowerShell) |

Tus cuentas y claves las guarda cada asistente; Necodemicon no las ve. Al terminar recarga el `PATH`, así que no hace falta reiniciar. Desinstalar solo se ofrece cuando el asistente documenta cómo hacerlo (Grok Build, Muse Code y OpenHarness no lo documentan).

## Activar y desactivar

```bash
neco assistants                       # lista: activo, disponible en el PATH
neco assistants set claude,gemini     # sustituye la lista
neco assistants add codex
neco assistants remove opencode
neco assistants default claude        # el que usan work, review, eval y los agentes
neco install                          # aplica los cambios
```

Los proyectos nuevos empiezan con **OpenCode** (por defecto) y **Claude Code**. En el dashboard, «Hacer por defecto» en la tarjeta de cada asistente.

Al desactivar un asistente, la siguiente instalación elimina los ficheros que había generado para él.

## Lanzar

```bash
neco run claude            # en una terminal nueva
neco run gemini --here     # en la terminal actual
neco run codex -w frontend # en otro workspace
```

Desde el [dashboard](consola-web.md), **Abrir** lo lanza en la [terminal integrada](terminal.md), o en otra ventana si lo prefieres. Se abre en `workspace/main`, donde están sus ficheros y tus apps. Mientras trabaja, lo ves en la [Oficina](actividad.md#oficina).

### El chat de OpenCode

**Asistentes → Chat de OpenCode** abre la interfaz web del propio OpenCode dentro del dashboard, con los agentes, las skills y las conexiones del proyecto. Solo se puede abrir en el ordenador donde está Necodemicon.

## Qué pueden hacer solos

En **Asistentes → Permisos** eliges un perfil para todos (**Prudente**, **Normal** o **Sin preguntas**) y lo que permites o prohíbes siempre. Ver [Permisos](permisos.md).

## Qué genera cada uno

| Recurso | Claude Code | OpenCode | Codex CLI | Gemini CLI | Qwen Code | GitHub Copilot |
|---|---|---|---|---|---|---|
| Reglas y memoria | `AGENTS.md` importado desde `CLAUDE.md` (`@AGENTS.md`) | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` importado desde `GEMINI.md` (`@./AGENTS.md`) | `AGENTS.md` importado desde `QWEN.md` | `AGENTS.md` (y `.github/copilot-instructions.md` que lo señala) |
| Agentes | `.claude/agents/` | `.opencode/agents/` (modo subagent) | `.codex/agents/` + sección en `AGENTS.md` | `.gemini/agents/` | `.qwen/agents/` | `.github/agents/*.agent.md` |
| Skills | `.claude/skills/` | `.opencode/skills/` (o `.agents/skills/` si otro asistente ya las escribe ahí) | `.agents/skills/` | `.gemini/skills/` | `.qwen/skills/` | `.github/skills/` (o `.claude/skills/` si Claude está activo) |
| Prompts | `.claude/commands/` | `.opencode/commands/` | skills `prompt-<nombre>` | `.gemini/commands/*.toml` | `.qwen/commands/*.toml` | `.github/prompts/*.prompt.md` |
| MCPs | `.mcp.json` | `opencode.json` | `.codex/config.toml` | `.gemini/settings.json` | `.qwen/settings.json` | `.vscode/mcp.json` y `.copilot/mcp-config.json` |
| Hooks | `.claude/settings.json` | plugin `.opencode/plugins/neco-hooks.js` | no soportado (aviso) | `.gemini/settings.json` | no soportado (aviso) | no soportado (aviso) |

Y para los demás:

| Recurso | Grok Build | Kilo Code | Kiro CLI | Kimi Code | Mistral Vibe | Muse Code | OpenHarness |
|---|---|---|---|---|---|---|---|
| Reglas y memoria | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` importado desde `CLAUDE.md` |
| Agentes | `.grok/agents/` | `.kilo/agents/` | `.kiro/agents/*.json` | `.kimi-code/agents/` | roles en `.agents/roles/` + sección en `AGENTS.md` | `.agents/agents/` | roles en `.agents/roles/` + sección en `AGENTS.md` |
| Skills | `.grok/skills/` | `.agents/skills/` | `.kiro/skills/` | `.agents/skills/` | `.agents/skills/` | `.agents/skills/` | `.agents/skills/` |
| Prompts | skills `prompt-<nombre>` (`user-invocable`) | `.kilo/commands/` | `.kiro/prompts/` | skills `prompt-<nombre>` | skills `prompt-<nombre>` | skills `prompt-<nombre>` | skills `prompt-<nombre>` |
| MCPs | `.grok/config.toml` | `kilo.json` | `.kiro/settings/mcp.json` | `.kimi-code/mcp.json` | `.vibe/config.toml` | no (aviso) | no (aviso) |
| Hooks | `.grok/hooks/necodemicon.json` | no (aviso) | `.kiro/hooks/` (solo antes de una herramienta y al terminar) | no (aviso) | no (aviso) | no (aviso) | no (aviso) |

`.agents/skills/` es una carpeta compartida: Codex, Kilo Code, Kimi Code, Mistral Vibe, Muse Code y OpenHarness la leen, así que se escribe una sola vez para todos (y OpenCode, que también la lee, no duplica las suyas).

Detalles por asistente:

- **Claude Code**: `.claude/settings.json` activa los MCPs del proyecto (`enableAllProjectMcpServers`) y añade a `permissions.additionalDirectories` las carpetas de memoria, para que pueda escribir en ellas.
- **OpenCode**: el plugin de hooks es compatible con OpenCode 2 (formato `id` + `setup`) y con OpenCode 1.
- **Codex CLI**: no tiene comandos de proyecto, así que cada prompt se publica como una skill `prompt-<nombre>`. Tampoco tiene hooks: `neco install` lo avisa.
- **Gemini CLI**: entra con una clave de AI Studio (`GEMINI_API_KEY`). Google también ofrece Antigravity, con su propio programa. Los prompts se convierten a TOML y `$ARGUMENTS` pasa a `{{args}}`.
- **Qwen Code** (derivado de Gemini CLI): lee `QWEN.md`, que importa `AGENTS.md`; prompts en TOML con `{{args}}`, como Gemini. Se instala con `npm i -g @qwen-code/qwen-code` y se entra con la cuenta de Qwen o con la clave de un proveedor compatible con OpenAI.
- **GitHub Copilot**: en los prompts `$ARGUMENTS` pasa a `${input:args}`. `neco run copilot` añade `--additional-mcp-config @.copilot/mcp-config.json`; VS Code lee `.vscode/mcp.json` al abrir `workspace/main`.
- **Grok Build**: Cursor pasó a formar parte de xAI y su CLI ahora es Grok Build (la documentación de Cursor CLI redirige a la de Grok Build). Lee `AGENTS.md` y también `.cursor/rules/`. Sus comandos son las skills con `user-invocable`, así que cada prompt es `/prompt-<nombre>`. La primera vez pide confiar en la carpeta y en los hooks del proyecto (`/hooks-trust`).
- **Kilo Code**: derivado de OpenCode, con su mismo formato (`kilo.json`, permisos y MCP). Se le da acceso a la carpeta del proyecto con `external_directory`.
- **Kiro CLI**: se abre con `kiro-cli chat`. Sus agentes no leen `AGENTS.md` por su cuenta: el agente generado lo lleva como recurso. Solo entiende el perfil «Sin preguntas» (`--trust-all-tools`).
- **Kimi Code**: los MCP del proyecto solo se cargan si confías en la carpeta. Arranca con `--add-dir` hacia la carpeta del proyecto.
- **Mistral Vibe**: `.vibe/config.toml` solo se carga si confías en la carpeta. Arranca con `--add-dir` hacia la carpeta del proyecto.
- **Muse Code**: solo lee los MCP de su configuración personal (`~/.config/muse/settings.json`); Necodemicon no toca tu carpeta personal, así que añádelos tú allí.
- **OpenHarness**: el de HKUDS (hay otros proyectos con el mismo nombre). No documenta el formato de sus MCP, así que no se generan.

Kimi Code, Mistral Vibe, Muse Code y OpenHarness no aceptan un primer mensaje al abrirse. Cuando lanzas uno con un ticket, un agente o un prompt, Necodemicon escribe ese mensaje en su terminal en cuanto su interfaz está lista. Desde la terminal del sistema (`neco agent run`, por ejemplo) te muestra el mensaje para que lo pegues.

## Los que no están, y por qué

| Pedido | Qué pasa |
|---|---|
| **Cursor CLI** | Ahora es Grok Build: usa ese. |
| **DeepSeek Harness** (`dsh`) | Está en vista previa para desarrolladores. Se usa sobre todo desde su interfaz web y no documenta qué ficheros de instrucciones lee ni dónde se configuran sus MCP, así que Necodemicon no puede prepararlo. |
| **GLM (Z.ai)** | Z.ai no tiene un asistente propio: recomienda usar sus modelos con otros. En OpenCode, elige «Z.AI Coding Plan» al conectar la cuenta. |
| **OpenClaw** | No es un asistente de programación para una carpeta: es una pasarela que conecta apps de chat (Telegram, Slack, WhatsApp…) con agentes. |
| **harness2** (Google Research) | Es un marco de investigación para medir agentes con benchmarks, no un asistente para el día a día. |

La lista exacta de ficheros de cada instalación está en [Ficheros generados](../referencia/ficheros-generados.md).
