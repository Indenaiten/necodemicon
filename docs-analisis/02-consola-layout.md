# 02 · Consola web: layout

Se lanza con `aicontext console [--port N] [--workspace W] [--host H] [--no-open] [--allowed-origin URL]`. Servidor HTTP local (por defecto `127.0.0.1`, puerto automático) que sirve una SPA y una API sobre el manifiesto. `--allowed-origin` permite embeberla en un iframe (CORS + CSP `frame-ancestors`); así la usa AI Studio en "Configure context".

## Rutas
| Ruta | Vista |
|---|---|
| `/workspace/<ws>` | Configuración del workspace (vista principal) |
| `/workspace/<ws>/changes` | "Workspace changes" (diffs de repos) |

Título de pestaña: `AIContext · <ws> · <proyecto>`.

## Cabecera (banner)
- Botón **Go to home** + texto "AI Context".
- Combobox **Switch workspace** (root y demás workspaces).
- Ruta del proyecto en disco y versión (`v2.7.0`).
- Botón **Config sync** con estado (checking, in sync, **DIVERGED**…).
- Enlace **Open documentation**.
- Botón **User configuration** (menú; incluye **Dark theme**).

## Cuerpo
Secciones apiladas: **Assistants**, **Repositories**, **Recursos** (Active Templates, Available Agents, Skills, Rules, Hooks, Prompts, MCP Servers, Tools (Scripts)). Tablas con columnas redimensionables ("Redimensionar tabla"). Estados vacíos tipo "No rules · Add rules from the marketplace to configure your workspace."

## Navegación lateral ("Section navigation")
Anclas: Assistants, Repositories, Resources → Templates, Agents, Skills, Rules, Hooks, Prompts, MCPs, Tools.

## Barra de acciones ("View and actions")
- **Terminal** (terminal integrada *(supuesto)*).
- **Diagnostics** (deshabilitado si no hay problemas *(supuesto)*).
- **Marketplace** (explorar y añadir recursos/plantillas).
- **View config** (ver el YAML resuelto *(supuesto)*).
- **Configure** (asistente guiado de configuración *(supuesto)*).

## Pie
Botón principal **Install configuration** (equivale a `aicontext install`: genera el runtime).

## Estilo
Minimalista, etiquetas en mayúsculas, tema claro/oscuro, mezcla de textos en inglés y español (i18n parcial).
