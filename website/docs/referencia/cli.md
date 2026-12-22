---
title: Referencia de la CLI
description: Todos los comandos de Necodemicon.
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

`neco` sin argumentos, dentro de un proyecto, abre el dashboard. Busca el proyecto subiendo desde la carpeta actual hasta encontrar `.necodemicon/`, así que los comandos funcionan desde cualquier subcarpeta, incluido el runtime.

## Necodemicon

| Comando | Descripción |
|---|---|
| `dashboard [--port P] [--no-open]` | [Dashboard](../guias/consola-web.md) (alias `console`, `web`, `ui`) |
| `start [carpeta] [--port P] [--no-open]` | Dashboard de un solo proyecto |
| `projects [list \| clean \| forget <carpeta>]` | Los proyectos de este equipo |
| `paths` | Dónde guarda Necodemicon cada cosa y qué se versiona |
| `code [--no-open]` | VS Code en el navegador para el proyecto |
| `summon <qué> [nombre] [dir]` | Invoca cualquier pieza: `planner`, `app`, `service`, `component`, `agent`, `mcp`, `memory`… (`neco summon` las lista) |
| `doctor [--deep]` | Comprueba el equipo y el proyecto (también fuera de un proyecto): runtime desactualizado, versiones de los harness, gh, Docker, pre-commit de secretos, memoria por ingerir, worktrees de tickets fusionados, evals que fallan. `--deep` conecta con los MCP y prueba los componentes |
| `version [--changelog] [--limit N]` | Versión de Necodemicon; con `--changelog`, sus novedades (en el dashboard: **Versión y novedades**) |
| `planner [comando]` | [Planner](../guias/planner.md); sin comando abre el tablero web (`--no-open`) |
| `planner import <carpeta>` | Trae un tablero de Necodemicon 1.x |
| `work <TICKET> [indicación] [--assistant id] [--agent n] [--worktree] [--pr] [--no-branch] [--dry-run]` | [Sesión de IA](../guias/sesiones-ia.md) sobre un ticket, en [su rama](../guias/ticket-pr.md) |
| `pr <TICKET> [--draft]` · `pr status [TICKET]` | [PR del ticket](../guias/ticket-pr.md) y su estado |
| `review [TICKET] [--staged] [--base rama] [--assistant id] [--comment-pr]` | [Revisión con IA](../guias/revision.md) |
| `usage [--issue ID] [--since 7d]` | [Tokens y coste](../guias/uso-coste.md) de las sesiones |
| `eval list` · `new <n> --target agent:<a>\|prompt:<p> [--example e]` · `run <n> [--case c] [--assistant id]` · `compare <n>` | [Evaluar agentes y prompts](../guias/evaluacion.md) |
| `session list [--issue ID]` · `session end <id> [--code N]` | Sesiones de IA |
| `agent list` · `agent run <n> [tarea] [--assistant id] [--issue ID] [--dry-run]` | [Invocar agentes](../guias/agentes-prompts.md) |
| `prompt list` · `prompt run <n> [args] [--assistant id] [--dry-run]` | Invocar prompts |
| `component list` · `show <n>` · `new <n> [--snippet] [--stack a,b] [--design URL]` · `use <n> [carpeta] [--force]` · `test [n] [--verbose]` | [Componentes](../guias/catalogo.md): lo mismo que `catalog`, solo para interfaz y snippets |
| `decide "título" ["decisión"] [--why C] [--repos a,b] [--supersedes id] [--memory n]` | [Registrar una decisión](../guias/decisiones.md) |
| `clone <origen> [--name N] [--ref R]` | Clona un repositorio dentro del proyecto |
| `doc [list]` · `search <texto>` · `show <página>` · `new "Título" [--in carpeta] [--template T]` | Las páginas de la [documentación](../guias/documentacion.md) |
| `docs init` · `docs start` · `docs build` | [Documentación](../guias/documentacion.md) con Docusaurus |
| `create` · `create show <plantilla>` · `create <plantilla> <carpeta> [var=valor…] [--var v=x] [--from m] [--yes] [--dry-run] [--force] [--git] [--neco] [--install] [--json]` | [App nueva desde una plantilla](../guias/plantillas-apps.md); funciona fuera de un proyecto (alias `new-app`) |

### neco summon

Un solo verbo para invocar cualquier cosa, sin acordarte del comando de cada una:

| | |
|---|---|
| `summon app api-node apps/api` | App nueva desde una plantilla. Dentro de un proyecto, queda como app suya, con su git |
| `summon service postgres redis` · `summon service pagos --own` | Servicios del catálogo, o uno propio en `service/` |
| `summon component data-table src/ui` · `summon snippet debounce src/lib` | Una pieza del [catálogo](../guias/catalogo.md) |
| `summon doc rfc "Pagos"` · `summon doc "Guía rápida"` | Página de documentación, desde una plantilla o en blanco |
| `summon note "Ideas"` · `summon ticket "Falla el pago" --type bug` · `summon site https://…` | Notebook, planner y Pocket |
| `summon api "Pagos"` | Especificación OpenAPI de partida |
| `summon agent code-reviewer` · `summon prompt review-pr` · `summon skill write-tests` · `summon template fullstack` | Agentes, prompts y recursos |
| `summon claude` · `summon postgres` · `summon dev` | También por el nombre directo de un asistente, un servicio, una pieza, un script o un agente |

## Proyecto

| Comando | Descripción |
|---|---|
| `init [nombre] [--folder carpeta] [--assistants a,b] [--template t] [--memory sistema \| --no-memory] [--no-planner]` | Crea la carpeta (con el nombre del proyecto o la de `--folder`) y el proyecto dentro; sin nombre, en la carpeta actual. Trae la memoria de agente salvo que elijas otra o `--no-memory` |
| `update [--check] [--yes]` | Instala la última versión publicada; `--check` solo consulta |
| `status` | Resumen del workspace |
| `config` | Manifiesto resuelto (YAML) |
| `install [--dry-run] [--skip-repos] [--keep-edited]` | Genera el runtime para los asistentes activos. Solo escribe lo que cambia («N nuevos · M actualizados · K sin cambios · R eliminados»); `--dry-run` lista qué cambiaría; `--keep-edited` no pisa los ficheros editados a mano |
| `workspace list` · `workspace create <ws>` | Workspaces |

## Asistentes

| Comando | Descripción |
|---|---|
| `assistants [list]` | Asistentes, activos y disponibles |
| `assistants set a,b` · `add <a>` · `remove <a>` | Cambiar la lista |
| `assistants default <a>` | Asistente por defecto (campo `default` del manifiesto) |
| `run <asistente> [--here]` | Lanzar en el runtime (terminal nueva, o la actual con `--here`) |

## Recursos

Tipos: `agents`, `skills`, `rules`, `hooks`, `prompts`, `mcps`, `tools`, `components` (singular o plural).

| Comando | Descripción |
|---|---|
| `list [tipo]` | Recursos resueltos (plantillas incluidas) |
| `add <tipo> <nombre> [--from origen]` | Añadir |
| `remove <tipo> <nombre>` | Quitar |
| `new <tipo> <nombre> [--description D]` | Crear un recurso local en `.necodemicon/resources` |
| `marketplace [búsqueda] [--kind tipo] [--refresh]` | Buscar |
| `marketplace show <tipo> <nombre> [--from origen]` | Vista previa |
| `marketplace add\|remove <ref> [--global]` | `builtin`, ruta, `github:org/repo` o URL git; con `--global`, en `~/.necodemicon/marketplaces.yaml` (para `neco create` fuera de un proyecto) |
| `template list` · `template add <ref>` · `template remove <ref>` | Plantillas |

## Repositorios

| Comando | Descripción |
|---|---|
| `repo list` | Estado de los repos del workspace |
| `repo add <origen> [--name N] [--ref R] [--mode clone\|worktree] [--depth D]` | Añadir |
| `repo new <nombre> [--folder workspace/x] [--template T] [--var k=v]` | [App nueva](../guias/workspaces-repos.md#apps-nuevas-dentro-del-proyecto) dentro del proyecto, con su propio git (vacía o desde una plantilla) |
| `repo remove <nombre>` | Quitar del manifiesto |
| `repo changes <nombre>` | Ficheros modificados |

## Memoria

| Comando | Descripción |
|---|---|
| `memory systems` | Sistemas disponibles |
| `memory list` | Memorias del workspace |
| `memory add <sistema> [--campo valor]` | Crear la memoria del proyecto (una sola, con su propio git) |
| `memory log`, `memory commit "mensaje"` | Historial de la memoria y guardar una versión |
| `memory remove <nombre>` | Desactivar (conserva los ficheros) |
| `memory status <nombre>` | Páginas, fuentes y últimas operaciones |
| `memory ingest <nombre> <fichero>` | Copiar una fuente a `raw/` |
| `memory note <nombre> "texto" [--title T]` | Añadir una nota |
| `memory lint <nombre>` | Revisar la salud |
| `memory search <nombre> <texto>` | Buscar |
| `memory engine [start\|stop\|recreate\|install\|setup]` | [Motor de la memoria](../guias/memoria.md#motores-de-memoria-en-tu-pc) (Hindsight, Engram, Beads): estado, arrancar, parar, instalar o preparar el proyecto |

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
| `mcp serve [--read-only] [--no-planner] [--dir carpeta]` | El [MCP de Necodemicon](../guias/mcp-necodemicon.md) por stdio (lo usan los asistentes y otras apps) |
| `mcp log [texto] [--tool x] [--client x] [--errors] [--limit N] [--json]` | Las llamadas que han hecho las IA a través del MCP |
| `mcp log --clear [--before AAAA-MM-DD]` | Borra el registro, entero o lo anterior a una fecha |
| `mcp remote [status]` | Acceso remoto (ChatGPT, Claude, Gemini): estado, URL y solicitudes pendientes |
| `mcp remote on [--write] [--port N] [--url https://…]` / `off` | Enciende o apaga el acceso remoto y comparte el proyecto |
| `mcp remote serve` | Mantiene abierta la puerta del MCP sin el dashboard |
| `mcp remote approve <CÓDIGO> [--write]` / `reject <CÓDIGO>` | Aprueba o rechaza una conexión nueva |
| `mcp remote token "nombre" [--write]` | Token personal para clientes sin OAuth (se enseña una sola vez) |

## Actividad

| Comando | Descripción |
|---|---|
| `activity [--days N] [--assistant id] [--json]` | Lo que han hecho los asistentes ([Actividad de la IA](../guias/actividad.md)) |
| `activity live` | Quién trabaja ahora y en qué |
| `activity code [--days N] [--json]` | Líneas escritas por la IA y por personas |
| `activity on` / `off` | Pone o quita los hooks de actividad de los asistentes |

## Catálogo

| Comando | Descripción |
|---|---|
| `catalog [texto] [--kind component\|snippet\|app\|document]` · `show <pieza>` | [Las piezas](../guias/catalogo.md) que se pueden reutilizar |
| `catalog use <pieza> [carpeta] [--force]` | Copia una pieza y apunta dónde |
| `catalog save <nombre> --files a.js,b.css [--snippet] [--description D] [--stack a,b]` | Guarda código tuyo como pieza |
| `catalog new <nombre> [--kind K] [--description D]` | Pieza nueva con un ejemplo |
| `catalog release <pieza> --notes "…" [--minor \| --major]` | Publica una versión |
| `catalog uses` · `catalog update [pieza] [--replace \| --conflicts]` | Dónde se usa cada una, y actualizar las copias fusionando tus cambios |
| `catalog doc [plantilla] ["Título"] [--dest fichero.md] [--var k=v]` | Documento desde una plantilla |

## Servicios, scripts y secretos

| Comando | Descripción |
|---|---|
| `service catalog` · `list` | [Servicios](../guias/servicios.md) del catálogo y los del proyecto, con su estado |
| `service add\|up\|down\|remove <servicio…>` · `logs [servicio] [--follow]` | Añadir, arrancar, parar, quitar y ver los registros |
| `service new <nombre> [--from servicio] [--dockerfile]` | Servicio propio en `service/<nombre>/` |
| `scripts [list]` | [Los comandos](../guias/scripts.md) de cada app y los del proyecto |
| `scripts run <nombre> [--app A] [--secrets]` | Lanza uno en esta terminal; devuelve su código de salida |
| `secrets list` · `set NOMBRE [valor] [--description D]` · `rm NOMBRE` | [Secretos](../guias/secretos.md): nombres, guardar (sin valor, lo pide sin enseñarlo) y borrar; con `--global`, los de todos tus proyectos |
| `secrets exec [--only A,B] -- <comando>` | Ejecuta con los secretos en el entorno |
| `secrets where` · `secrets use <almacén> [--migrate]` | Dónde se guardan: `necodemicon`, `sops`, `pass`, `infisical` u `openbao` |
| `secrets scan [--staged] [ficheros]` · `secrets protect` | Busca claves antes de versionar e instala el hook que lo hace en cada commit |

## Conocimiento y API

| Comando | Descripción |
|---|---|
| `notebook [list]` · `search <texto>` · `new "Título" [--parent P] [--db]` | Las notas del [Notebook](../guias/notebook.md) |
| `pocket [list] [texto] [--tag T] [--folder F]` · `pocket add <url> [--title T] [--folder F] [--tags a,b]` | Los sitios guardados en [Pocket](../guias/pocket.md) |
| `pocket import <fichero>` · `pocket export [--json]` | Marcadores del navegador, de ida y vuelta |
| `api [list]` · `api check [fichero]` · `api new [fichero.yaml] "Título"` | Las especificaciones [OpenAPI y Swagger](../guias/api.md); `check` falla si hay errores (sirve en CI) |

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

### Notebook, Pocket, Catálogo y Memoria

Cada uno tiene su propio git, que se sincroniza con su propio repositorio:

| Comando | Descripción |
|---|---|
| `remote [list]` | A qué repositorio está conectado cada uno y si está al día |
| `remote connect <notebook\|pocket\|catalog\|memory> <repositorio>` | Lo conecta o, en el segundo equipo, lo descarga. Con `--create nombre`, crea antes un repositorio privado en GitHub (`--public`: público) |
| `remote sync [carpeta]` | Guarda, trae, junta y sube. Si hay choques, se quedan las dos versiones |
| `remote disconnect <carpeta>` | Deja de sincronizar, sin borrar nada |
