# 03 · Secciones y funcionalidades

## Assistants
- Texto: "These assistants are set in your personal preferences." + botón **Assistant preferences**.
- Una tarjeta por asistente activo (ej. Claude Code, OpenCode); clic lo lanza y un botón secundario **Choose how to launch <asistente>** abre opciones de lanzamiento *(supuesto: terminal integrada/externa)*.

## Repositories ("Source code linked to the workspace")
- Acciones: **Refresh repositories**, **Sync state**, combobox **Download repositories** (`Worktree` | `Clone`), **Add repository**, **Review changes**.
- Tabla: Name · Tags (WORKTREE, FULL = profundidad) · Branch · Commit · Status (Clean / Local changes) · Sync (↑n commits por subir, —). Bajo el estado: "Save branches: local <rama>". Cada fila tiene **Open <repo> details**.

### Workspace changes (`/changes`)
- Botón Back, selector **Repository** con anterior/siguiente.
- Panel izquierdo "File changes" (lista de ficheros o "No changes"), redimensionable.
- Panel principal: visor de diff lado a lado (repo | ruta de fichero).

## Recursos ("Habilidades, reglas y herramientas disponibles para el LLM")
| Bloque | Columnas / contenido | Acciones |
|---|---|---|
| **Active Templates** | Tarjetas: nombre, Repo, Path (`templates/x`), Resources | Remove template (solo las propias), Add template |
| **Available Agents** | Name, Description, Origin | Remove, Add agent |
| **Skills** | Name (+ etiqueta TEMPLATE), Description, Origin (plantilla o repo) | Remove, Add skill |
| **Rules** | idem | Add rule |
| **Hooks** | idem | Add hook |
| **Prompts** | idem | Add prompt |
| **MCP Servers** | Name, Description, Origin, Status (CONNECTED / ERROR) | **Verify** conexiones, Add MCP |
| **Tools (Scripts)** | Name, Description, Origin, Status (INSTALLED), Health (HEALTHY), Scope (GLOBAL) | Add tool |

Los recursos heredados de plantillas no se pueden eliminar sueltos; los añadidos directamente sí.

## Config sync (panel desde la cabecera)
Muestra: estado (DIVERGED…), Path (`.aicontext`), Remote (repo de la app), Branch (`aicontext`), Mode (`push`/`pull-request`), Ahead/Behind (ej. 0/40).
- **Repository branch backup**: compara ramas guardadas en la config con las actuales por repo (`saved origin/main → current origin/feature/X`).
- Acciones: **UPDATE SAVED BRANCHES**, **FETCH AND FAST-FORWARD**, **RESOLVE CONFLICTS** (y PUBLISH/PULL en la primera configuración).

## Primera configuración (según la documentación)
1. Añadir el repositorio de la aplicación (URL). Si no existe la rama `aicontext` → configurar y **PUBLISH**; si existe → **PULL**.
2. Elegir asistentes (Copilot, OpenCode, Claude Code).
3. Añadir repos, plantillas y recursos.
4. **Install** y verificar.
