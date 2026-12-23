---
name: necodemicon
description: Cómo se trabaja en un proyecto de Necodemicon - dónde va cada cosa y qué comando neco la crea, la busca o la arregla. Úsala al crear apps, servicios, documentos, notas, tickets, piezas del catálogo o APIs, al configurar el proyecto y cuando algo de Necodemicon falle.
---
# Trabajar con Necodemicon

El MCP `necodemicon` sirve para **leer y anotar** (proyecto, código, docs, memoria, decisiones, notebook, Pocket, catálogo, tickets). El comando `neco` sirve para **crear y configurar**. Los dos valen desde cualquier carpeta del proyecto. Con `--json`, `neco` responde en JSON.

## Dónde está cada cosa

| Carpeta | Qué es | Su git |
| --- | --- | --- |
| `manifest/` | La configuración: asistentes, recursos, servicios, apps y de dónde sale cada una | propio |
| `workspace/` | Las apps, y lo que se genera para los asistentes | una por app |
| `planner/` `notebook/` `pocket/` `catalog/` | Tickets, notas, sitios guardados y piezas probadas | propio cada una |
| `docs/` | La documentación y las decisiones | el del proyecto |
| `service/<nombre>/` | Servicios propios con Docker | el del proyecto |
| `.necodemicon/` | Lo privado de esta persona en este ordenador | ninguno |

- No edites a mano `manifest/`, `planner/` ni los ficheros generados (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.opencode/`…): usa `neco` y, si has cambiado recursos, termina con `neco install`.
- No abras `.necodemicon/private`: son notas, sitios y tickets privados.
- Haz commit en el repositorio que toca. `neco git` enseña el estado de todos.

## Antes de crear, mira si ya existe

1. `catalog_search`: piezas probadas del proyecto. Cópialas con `catalog_use`, no las reescribas.
2. `neco marketplace <texto>` o `marketplace_search`: agentes, skills, reglas, MCP y plantillas.
3. `neco service catalog`: servicios con Docker listos para usar.

## Crear

| Quieres | Comando |
| --- | --- |
| Una app nueva | `neco repo new <nombre> [--template <plantilla>]` (plantillas: `neco create`) |
| Traer una app de su repositorio | `neco clone <url> [--name N]` |
| Meter en el proyecto código que ya está en la carpeta | `neco adopt --dry-run`, y sin `--dry-run` cuando el usuario lo vea bien |
| Una base de datos u otro servicio | `neco service up postgres` (`--private`: solo aquí; `--global`: para todos los proyectos) |
| Una página de documentación | `neco doc new "Título" [--template rfc]` |
| Una nota / un sitio / un ticket | `notebook_write` / `pocket_add` / `planner_create_issue` |
| Una decisión | `decision_add` |
| Algo que recordar en otras sesiones | `memory_save`; al terminar, `memory_handoff` con por dónde seguir |
| Una especificación OpenAPI | `neco api new workspace/x/openapi.yaml "Título"` y después `neco api check` |
| Un diagrama | `neco diagram new "Nombre"` (`.drawio.svg`, se edita en Medios) |
| Un agente, una skill, una regla… | `neco new <tipo> <nombre>` y `neco install` |
| Guardar código que se puede reutilizar | `catalog_save`, y con cada mejora `neco catalog release <pieza> --notes "…"` |

`neco summon` sin nada más enseña todo lo que se puede invocar con un solo verbo, y `neco help <comando>`, las opciones de uno.

## Ejecutar

- `scripts_list` dice qué comandos tiene cada app. Lánzalos con `neco scripts run <nombre> --app <app>` (`--secrets` si los necesitan).
- `runtimes_list` (o `neco runtimes`) dice qué versión de Node, Java, Python… pide cada app y si está. En las terminales de Necodemicon ya se usa la que toca según la carpeta; se fija con `neco runtimes use node@22 --app <carpeta>`.
- Secretos: solo existen por su nombre. Para usarlos, `neco secrets exec -- <comando>`. Nunca los pidas, los imprimas ni los escribas en un fichero.

## Si algo no va

1. `project_health` o `neco doctor`: qué falla en el proyecto y cómo se arregla. `neco health`: Necodemicon y este ordenador.
2. `neco summon .`: completa lo que falte (apps sin clonar, servicios, programas).
3. «Los asistentes no ven lo nuevo»: falta `neco install`.

## Pide permiso antes de

Hacer push, abrir un pull request, publicar el manifiesto, borrar recursos o servicios, parar contenedores, instalar programas en el ordenador y cambiar los permisos de los asistentes.
