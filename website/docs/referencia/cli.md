---
title: Referencia de la CLI
description: Todos los comandos de necodemicon.
---

# Referencia de la CLI

```
neco <comando> [opciones]
```

**Opciones globales**

| Opción | Descripción |
|---|---|
| `-w, --workspace <ws>` | Workspace sobre el que actuar (por defecto `root`) |
| `--json` | Salida en JSON (en los comandos que la admiten) |
| `-h, --help` | Ayuda |
| `--version` | Versión |

neco busca el proyecto subiendo desde la carpeta actual hasta encontrar `.necodemicon/`, así que los comandos funcionan desde cualquier subcarpeta, incluido el runtime.

## Proyecto

| Comando | Descripción |
|---|---|
| `init [--name N] [--assistants a,b]` | Crea `.necodemicon/manifest.yaml` |
| `status` | Resumen del workspace |
| `config` | Manifiesto resuelto (YAML) |
| `install [--dry-run] [--skip-repos]` | Genera el runtime para los asistentes activos |
| `console [--port P] [--host H] [--no-open] [--allowed-origin URL]` | Consola web |
| `workspace list` · `workspace create <ws>` | Workspaces |

## Asistentes

| Comando | Descripción |
|---|---|
| `assistants [list]` | Asistentes, activos y disponibles |
| `assistants set a,b` · `add <a>` · `remove <a>` | Cambiar la lista |
| `run <asistente> [--here]` | Lanzar en el runtime (terminal nueva, o la actual con `--here`) |

## Recursos

Tipos: `agents`, `skills`, `rules`, `hooks`, `prompts`, `mcps`, `tools` (singular o plural).

| Comando | Descripción |
|---|---|
| `list [tipo]` | Recursos resueltos (plantillas incluidas) |
| `add <tipo> <nombre> [--from origen]` | Añadir |
| `remove <tipo> <nombre>` | Quitar |
| `new <tipo> <nombre> [--description D]` | Crear un recurso local en `.necodemicon/resources` |
| `marketplace [búsqueda] [--kind tipo] [--refresh]` | Buscar |
| `marketplace show <tipo> <nombre> [--from origen]` | Vista previa |
| `marketplace add\|remove <ref>` | `builtin`, ruta, `github:org/repo` o URL git |
| `template list` · `template add <ref>` · `template remove <ref>` | Plantillas |

## Repositorios

| Comando | Descripción |
|---|---|
| `repo list` | Estado de los repos del workspace |
| `repo add <origen> [--name N] [--ref R] [--mode clone\|worktree] [--depth D]` | Añadir |
| `repo remove <nombre>` | Quitar del manifiesto |
| `repo changes <nombre>` | Ficheros modificados |

## Memoria

| Comando | Descripción |
|---|---|
| `memory systems` | Sistemas disponibles |
| `memory list` | Memorias del workspace |
| `memory add <sistema> [--name N] [--path P]` | Crear |
| `memory remove <nombre>` | Desactivar (conserva los ficheros) |
| `memory status <nombre>` | Páginas, fuentes y últimas operaciones |
| `memory ingest <nombre> <fichero>` | Copiar una fuente a `raw/` |
| `memory note <nombre> "texto" [--title T]` | Añadir una nota |
| `memory lint <nombre>` | Revisar la salud |
| `memory search <nombre> <texto>` | Buscar |

## Herramientas

| Comando | Descripción |
|---|---|
| `tools [list]` | Estado, health y alcance |
| `tools info <n>` | Descriptor, comandos y goals |
| `tools install\|update\|uninstall <n>` | Ciclo de vida |
| `tools health <n>` | Health check |
| `tools goals <n>` | Goals e inputs |
| `tools run <n> <goal> [input=valor ...]` | Ejecutar un goal |
| `tools config <n> [clave=valor ...]` | Ver o cambiar la configuración |

## MCP

| Comando | Descripción |
|---|---|
| `mcp verify [nombre]` | Comprueba la conexión (`CONNECTED`, `AUTH`, `ERROR`) |

## Config sync

| Comando | Descripción |
|---|---|
| `sync [status] [--no-fetch]` | Estado |
| `sync setup <remoto> [--branch B] [--mode push\|pull-request]` | Configurar (PUBLISH o PULL inicial) |
| `sync pull` | Fetch y fast-forward |
| `sync publish [-m mensaje]` | Commit + push, o rama + PR |
| `sync resolve [--strategy merge\|ours\|theirs]` | Integrar el remoto |
| `sync resolve --continue\|--abort` | Cerrar o descartar un merge con conflictos |
| `sync save-branches` | Guardar la rama actual de cada repo |
| `sync diff` | Cambios sin publicar |
