---
title: Comandos de neco
description: Todo lo que se puede hacer desde la terminal, por temas.
---

# Comandos de neco

```bash
neco <comando> [opciones]
neco help                     # la lista completa, en la terminal
neco help memory              # solo un comando
```

`neco` a secas abre el dashboard. Dentro de un proyecto, el de ese proyecto; fuera, el de todos. Los comandos funcionan desde cualquier subcarpeta: `neco` busca el proyecto subiendo desde donde estés.

| Opción | Para |
|---|---|
| `--json` | Salida en JSON, en los comandos que la admiten |
| `-h, --help` · `--version` | Ayuda y versión |

Los mensajes salen en el [idioma](../guias/consola-web.md#idioma) de tus ajustes. Para cambiarlo en un comando, la variable `NECO_LANG` (`es_ES` o `en_GB`).

## Abrir Necodemicon

| Comando | Qué hace |
|---|---|
| `dashboard [--port P] [--no-open]` | El [dashboard](../guias/consola-web.md) de todos los proyectos, en el puerto 4666 |
| `start [carpeta] [--port P] [--no-open]` | Solo el de un proyecto, en el 4667 o el siguiente libre |
| `code [--no-open]` | [VS Code](../guias/terminal.md#vs-code) en el navegador para el proyecto |
| `planner [comando]` | El [planner](../guias/planner.md); sin comando abre el tablero. `neco planner help` lista los suyos |
| `projects [list \| clean \| forget <carpeta>]` | Los proyectos de este ordenador |
| `update [--check] [--yes]` | Instala la última versión; con `--check` solo consulta |
| `version [--changelog] [--limit N]` | La versión y sus novedades |

## Crear e invocar

| Comando | Qué hace |
|---|---|
| `init [nombre] [--folder carpeta] [--assistants a,b] [--template t] [--memory facts\|karpathy\|graph \| --no-memory] [--docs] [--no-planner] [--no-git]` | Crea el proyecto en su carpeta o, sin nombre, en la actual |
| `adopt [carpeta] [--only a,b] [--keep] [--name N] [--assistants a,b] [--yes] [--dry-run]` | [Con el código que ya tienes](../guias/workspaces-repos.md#con-el-código-que-ya-tienes): cada proyecto de la carpeta pasa a ser una app del workspace |
| `summon <repositorio> [carpeta] [--yes] [--no-install]` | [Recrea un proyecto entero](../guias/invocar.md) desde el repositorio de su manifiesto |
| `summon .` | Lo mismo en un clon del manifiesto. En un proyecto, completa lo que le falte |
| `blueprint` | De qué repositorio sale cada parte y qué se perdería al recrearlo |
| `create [show] <plantilla> <carpeta> [var=valor…] [--from m] [--git] [--neco] [--install] [--force] [--dry-run] [--yes]` | [App nueva desde una plantilla](../guias/plantillas-apps.md), también fuera de un proyecto. Sin nada, las lista |

### neco summon

Un solo verbo para invocar cualquier cosa, sin acordarte del comando de cada una:

| Ejemplo | Qué invoca |
|---|---|
| `summon app api-node` | Una app desde su plantilla |
| `summon service postgres redis` · `summon service pagos --own` | Servicios del catálogo, o uno propio en `service/` |
| `summon component data-table src/ui` · `summon snippet debounce src/lib` | Una pieza del [catálogo](../guias/catalogo.md) |
| `summon doc rfc "Pagos"` · `summon doc "Guía rápida"` | Una página, desde una plantilla o en blanco |
| `summon note "Ideas"` · `summon ticket "Falla el pago" --type bug` · `summon site https://…` | Notebook, planner y Pocket |
| `summon api "Pagos"` | Una especificación OpenAPI de partida |
| `summon agent code-reviewer` · `summon prompt review-pr` · `summon skill write-tests` · `summon template fullstack` | Agentes, prompts y recursos |
| `summon claude` · `summon postgres` · `summon dev` | También por el nombre directo de un asistente, un servicio, una pieza, un script o un agente |

`neco summon` sin nada enseña todo lo que se puede invocar.

## El proyecto

| Comando | Qué hace |
|---|---|
| `status` | Resumen del proyecto |
| `install [--dry-run] [--skip-repos] [--keep-edited]` | Genera los [ficheros de los asistentes](ficheros-generados.md) y descarga las apps que falten. Solo escribe lo que cambia |
| `config` | El [manifiesto](manifiesto.md) ya resuelto, en YAML |
| `doctor [--deep]` | Comprueba el proyecto; con `--deep`, conecta con los MCP y prueba los componentes |
| `health` | [En qué estado está Necodemicon](../guias/salud.md) en este ordenador |
| `paths` | Dónde está cada cosa y qué se versiona |
| `profile [show] \| set <campo> "texto"` | El [perfil del proyecto](../guias/perfil.md#el-perfil-del-proyecto) |
| `migrate [--dry-run]` | Pasa un proyecto antiguo a la estructura de ahora |

## Tú

| Comando | Qué hace |
|---|---|
| `me [show]` | Tu [perfil](../guias/perfil.md) y tu [memoria personal](../guias/memoria.md#tu-memoria-personal) |
| `me set <campo> "texto"` | Cambia un dato |
| `me remember "frase" [--kind k]` · `me forget <id>` | Apunta o borra algo que la IA debe saber de ti |
| `me share on\|off` · `me learn on\|off` | Si la IA lo lee y si puede apuntar cosas |

## La IA

| Comando | Qué hace |
|---|---|
| `assistants [list] \| set a,b \| add <a> \| remove <a> \| default <a>` | Los [asistentes](../guias/asistentes.md) del proyecto |
| `run <asistente> [--here]` | Lo abre en una terminal nueva o en la actual |
| `agent list` · `agent run <n> [tarea] [--assistant id] [--issue ID] [--dry-run]` | [Lanzar un agente](../guias/agentes-prompts.md) |
| `prompt list` · `prompt run <n> [args] [--assistant id] [--dry-run]` | Lanzar un prompt |
| `activity [--days N] [--assistant id]` · `activity live` · `activity code [--days N]` · `activity on\|off` | [Qué hacen los asistentes](../guias/actividad.md) y cuánto código ha escrito la IA |
| `usage [--issue ID] [--since 7d]` | [Tokens y coste](../guias/uso-coste.md) |
| `eval list` · `new <n> --target agent:<a>\|prompt:<p> [--example e]` · `run <n> [--case c] [--assistant id]` · `compare <n>` | [Evaluar agentes y prompts](../guias/evaluacion.md) |

## Tickets y pull requests

| Comando | Qué hace |
|---|---|
| `work <TICKET> [indicación] [--assistant id] [--agent n] [--worktree] [--pr] [--no-branch] [--dry-run]` | [Trabajar en un ticket](../guias/ticket-pr.md) con la IA, en su branch |
| `pr <TICKET> [--draft]` · `pr status [TICKET]` | Su pull request |
| `review [TICKET] [--staged] [--base branch] [--assistant id] [--comment-pr]` | [Revisión con IA](../guias/revision.md) |
| `session list [--issue ID]` · `session end <id>` | [Sesiones de IA](../guias/sesiones-ia.md) y su ticket |
| `planner import <carpeta>` | Trae un tablero de Necodemicon 1.x |

## Recursos

Tipos: `agents`, `skills`, `rules`, `hooks`, `prompts`, `mcps`, `tools` y `components`, en singular o plural.

| Comando | Qué hace |
|---|---|
| `list [tipo]` | Los [recursos](../guias/recursos.md) activos, con su origen |
| `add <tipo> <nombre> [--from origen]` · `remove <tipo> <nombre>` | Añadir y quitar |
| `new <tipo> <nombre> [--description D]` | Uno propio, en `manifest/resources` |
| `template list \| add <ref> \| remove <ref>` | [Plantillas](../guias/plantillas-marketplace.md#plantillas) |
| `marketplace [búsqueda] [--kind tipo] [--refresh]` · `marketplace show <tipo> <nombre>` | Buscar y ver |
| `marketplace add\|remove <ref> [--global]` | De dónde salen: `builtin`, una ruta, `github:org/repo` o una URL de git |
| `collection [list] \| new "Nombre" [--description D] \| add <colección> <tipo> <nombre>` | [Colecciones propias](../guias/plantillas-marketplace.md#colecciones-propias) |
| `mcp verify [nombre]` | Comprueba que [los MCP](../guias/mcp.md) conectan |
| `tools [list] \| info \| goals \| health <n>` · `tools install\|update\|uninstall <n>` · `tools run <n> <goal> [input=valor…]` · `tools config <n> [clave=valor…]` | [Herramientas](../guias/herramientas.md) |

## Apps y Git

| Comando | Qué hace |
|---|---|
| `repo list` · `repo changes <n>` · `repo remove <n>` | Las [apps](../guias/workspaces-repos.md) del proyecto |
| `repo new <nombre> [--template T] [--folder ruta] [--var k=v]` | App nueva, con su git |
| `repo add <origen> [--name N] [--ref R] [--mode clone\|worktree] [--depth D]` · `clone <origen>` | Una que ya está en otro repositorio |
| `git [status]` | [Todos los repositorios](../guias/git.md) del proyecto y si están al día |
| `git fetch\|pull\|push [repositorio…]` | En todos los que tienen remoto, o solo en esos |
| `scripts [list]` · `scripts run <nombre> [--app A] [--secrets]` | [Los comandos](../guias/scripts.md) de cada app. Devuelve su código de salida |
| `api [list]` · `check [fichero]` · `new [fichero] "Título"` · `rename` · `copy` · `remove … --yes` | [Especificaciones OpenAPI](../guias/api.md). `check` falla si hay errores: sirve en CI |

## Compartir

| Comando | Qué hace |
|---|---|
| `sync [status] [--no-fetch]` · `sync diff` | Estado del [repositorio del manifiesto](../guias/config-sync.md) y lo que falta por publicar |
| `sync setup <remoto> [--branch B] [--mode push\|pull-request]` | La primera vez |
| `sync pull` · `sync publish [-m mensaje]` | Recibir y publicar |
| `sync resolve [--strategy merge\|ours\|theirs] [--continue \| --abort]` | Resolver conflictos |
| `sync save-branches` | Guarda en el manifiesto la branch actual de cada app |
| `remote [list]` | A qué repositorio está conectado el planner, el notebook, Pocket, el catálogo y la memoria |
| `remote connect <carpeta> <repositorio>` · `--create nombre [--public]` | Conecta uno (o lo descarga, en el segundo ordenador), o lo crea en GitHub |
| `remote sync [carpeta]` · `remote disconnect <carpeta>` | Commit, pull y push; si hay conflictos, se quedan las dos versiones |

## Conocimiento

| Comando | Qué hace |
|---|---|
| `notebook [list]` · `search <texto>` · `new "Título" [--parent P] [--db]` | [Notebook](../guias/notebook.md) |
| `pocket [list] [texto] [--tag T] [--folder F]` · `add <url> [--title T] [--folder F] [--tags a,b] [--notes N]` · `import <fichero>` · `export [--json]` | [Pocket](../guias/pocket.md) |
| `doc [list]` · `search <texto>` · `show <página>` · `new "Título" [--in carpeta] [--template T]` | Las páginas de la [documentación](../guias/documentacion.md) |
| `docs list` · `docs start\|build [carpeta] [--port 3000]` · `docs init` · `docs move` | Todas las documentaciones y sus webs |
| `decide "título" ["decisión"] [--why C] [--repos a,b] [--supersedes id]` · `decide list` | [Decisiones](../guias/decisiones.md) |
| `media [list] [texto] [--kind image\|video\|audio\|diagram\|doc]` · `diagram new "Nombre" [--in carpeta]` | [Medios](../guias/medios.md) |
| `catalog [texto] [--kind K]` · `show` · `use <pieza> [carpeta]` · `new` · `save <nombre> --files a,b` · `release <pieza> --notes "…" [--minor \| --major]` · `uses` · `update [pieza]` · `doc <plantilla> "Título"` | [Catálogo](../guias/catalogo.md) de piezas |

### Memoria

| Comando | Qué hace |
|---|---|
| `memory [list]` · `memory status` · `memory systems` | La [memoria](../guias/memoria.md) del proyecto, su estado y los tipos que hay |
| `memory add facts\|karpathy\|graph` · `memory remove` | Crearla y desactivarla (los ficheros se conservan) |
| `memory search <texto>` · `memory lint` | Buscar y revisar |
| `memory now` | Dónde lo dejamos |
| `memory note "texto" [--title T] [--type usuario\|feedback\|proyecto\|referencia] [--why P]` | Apuntar algo |
| `memory ingest <fichero>` | Añadir un documento a la Wiki |
| `memory log` · `memory commit "mensaje"` | Su historial |
| `memory convert` | Pasa a la Memoria una de [un tipo que ya no se usa](../guias/memoria.md#si-tu-proyecto-usaba-otro-tipo) |

## Servicios, tecnologías y secretos

| Comando | Qué hace |
|---|---|
| `service catalog \| list` · `logs [servicio] [--follow]` | [Servicios](../guias/servicios.md) |
| `service up\|add\|stop\|down\|remove <servicio…> [--private \| --global]` | Añadir, arrancar, parar y quitar |
| `service install` · `service share\|unshare <servicio…>` | Los comunes que te faltan, y pasar de privado a común |
| `service new <nombre> [--from servicio] [--dockerfile]` | Uno propio, en `service/<nombre>/` |
| `runtimes [list]` · `versions <tec>` · `install\|uninstall node@22` | [Tecnologías](../guias/tecnologias.md): Node, Java, Python… |
| `runtimes use java@temurin-21 [--app carpeta \| --global]` · `unuse java` · `setup` | Fijar la versión del proyecto, de una app o del ordenador |
| `secrets list \| set NOMBRE [valor] [--description D] \| rm NOMBRE [--global]` | [Secretos](../guias/secretos.md). Sin valor, lo pide sin enseñarlo |
| `secrets exec [--only A,B] -- <comando>` | Ejecuta algo con los secretos en el entorno |
| `secrets where` · `secrets use <almacén> [--migrate]` | Dónde se guardan |
| `secrets scan [--staged] [ficheros]` · `secrets protect` | Que no lleguen a git |

## El MCP de Necodemicon

| Comando | Qué hace |
|---|---|
| `mcp serve [--read-only] [--no-planner] [--dir carpeta]` | [El MCP](../guias/mcp-necodemicon.md) para los asistentes y otras apps |
| `mcp log [texto] [--tool T] [--client C] [--errors] [--limit N]` · `mcp log --clear [--before AAAA-MM-DD]` | El registro de llamadas |
| `mcp remote [status]` · `on [--write] [--port N] [--url https://…]` · `off` · `serve` | Acceso desde ChatGPT, Claude o Gemini |
| `mcp remote approve\|reject <CÓDIGO> [--write]` · `mcp remote token "nombre" [--write]` | Conexiones y tokens |
