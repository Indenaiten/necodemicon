---
title: Manifiesto
description: Referencia de manifest/manifest.yaml, el fichero que describe el proyecto entero.
---

# Manifiesto

`manifest/` es la configuración del proyecto, con su propio git. Todo lo que cambias en el dashboard acaba aquí, y con esto se puede [recrear el proyecto](../guias/invocar.md) en otra carpeta u otro ordenador.

```text
manifest/
├── manifest.yaml              asistentes, recursos, apps, servicios, versiones… (esta página)
├── profile.yaml               el perfil: lema, web, licencia, tecnologías, enlaces y personas
├── avatars.yaml               los avatares de la Oficina
├── resources/                 agentes, skills, reglas, MCP… propios
├── collections/               tus colecciones de recursos
├── services/                  el compose de los servicios comunes, sin contraseñas
├── evals/  reviews/           evaluaciones e informes de revisión
├── docs/                      la web de la documentación (el contenido va en docs/)
├── media/  diagrams/          donde se guarda lo nuevo de Medios si no eliges otra carpeta
└── workspaces/<ws>/manifest.yaml   los demás workspaces
```

Se edita en **Ajustes → Manifiesto** o con cualquier editor. Después, `neco install` aplica los cambios (el dashboard lo hace solo).

## Ejemplo completo

```yaml title="manifest/manifest.yaml"
name: checkout
version: 1.0.0
description: La plataforma de pagos
assistants: [opencode, claude, codex, gemini]
default: opencode
permissions: { profile: standard, allow: [shell:npm test], deny: [shell:rm -rf] }
runtime: workspace/{workspace}
gitignore: auto

marketplace:
  - builtin
  - manifest/collections/equipo-de-pagos
  - github:org/marketplace-equipo
templates:
  - builtin#templates/basic

repos:
  - { name: web, source: github:org/web@main, mode: clone, depth: 1, docs: docs/web }
  - { name: api, source: workspace/main/api, mode: local }

agents: [code-reviewer]
skills: [write-tests]
rules: [language-es, { name: api-guidelines, from: github:org/marketplace-equipo }]
hooks: [lint-after-edit]
prompts: [review-pr]
mcps: [context7]
tools:
  git-stats: { repos: all }
memory:
  - { name: hechos, system: facts }

services: [postgres, mailpit]
programs: [git, gh, docker]
runtimes: { node: "22", java: temurin-21 }
scripts:
  - { name: Arrancar todo, command: pnpm dev, dir: workspace/main/web, secrets: true }

remotes:                   # lo escribe el dashboard al conectar cada carpeta
  planner: https://github.com/org/checkout-planner.git
  notebook: https://github.com/org/checkout-notas.git
sync:                      # lo escribe `neco sync setup`
  remote: https://github.com/org/checkout-manifiesto.git
  branch: main
  mode: push
```

## El proyecto

| Campo | Tipo | Descripción |
|---|---|---|
| `name` | texto | Nombre del proyecto |
| `version`, `description` | texto | Informativos |
| `runtime` | ruta | Carpeta de cada workspace. `{workspace}` se sustituye por su nombre (`main` en el principal) |
| `gitignore` | `auto` | Con `auto`, añade al `.gitignore` de la raíz lo que no debe ir en ese git: `.necodemicon/`, `manifest/`, `workspace/`, `planner/`, los `.env`… |
| `extends` | texto | Solo en los demás workspaces: `root`, el principal |

## La IA

| Campo | Tipo | Descripción |
|---|---|---|
| `assistants` | lista | Los [asistentes](../guias/asistentes.md) activos. Los proyectos nuevos empiezan con `[opencode, claude]` |
| `default` | texto | El que se usa si no se indica otro (por defecto, el primero de `assistants`) |
| `permissions` | objeto o texto | [Permisos](../guias/permisos.md): `profile` (`strict`, `standard`, `open`), `allow` y `deny` |
| `marketplace` | lista | De dónde salen los recursos: `builtin`, una ruta, `github:org/repo` o una URL de git. El orden es la prioridad |
| `templates` | lista | `<marketplace>#templates/<nombre>`; sin `#` se busca en `builtin` |
| `agents`, `skills`, `rules`, `hooks`, `prompts`, `mcps`, `components` | lista | [Recursos](../guias/recursos.md) (ver abajo) |
| `tools` | lista o mapa | [Herramientas](../guias/herramientas.md); con mapa, además su configuración |
| `memory` | lista | La [memoria](../guias/memoria.md) del proyecto: `{ name, system }` |
| `necodemicon_mcp` | `false` | Quita el [MCP de Necodemicon](../guias/mcp-necodemicon.md) de los asistentes (por defecto lo llevan) |
| `activity` | `false` | Quita los hooks del [registro de actividad](../guias/actividad.md) |
| `pricing` | mapa | Precios por millón de tokens que sustituyen a los del catálogo ([Uso y coste](../guias/uso-coste.md)) |

## Lo que hace falta para trabajar

| Campo | Tipo | Descripción |
|---|---|---|
| `repos` | lista | Las apps (ver abajo) |
| `services` | lista | Los [servicios](../guias/servicios.md) comunes, del catálogo |
| `programs` | lista | Los programas que hay que tener instalados |
| `runtimes` | mapa | La versión de cada [tecnología](../guias/tecnologias.md) |
| `scripts` | lista | [Scripts](../guias/scripts.md) propios: `name`, `command`, `dir`, `description`, `secrets` |

## Dónde se comparte

| Campo | Tipo | Descripción |
|---|---|---|
| `sync` | objeto | El repositorio del manifiesto: `remote`, `branch` y `mode` (`push` o `pull-request`). Ver [Compartir el proyecto](../guias/config-sync.md) |
| `remotes` | mapa | Los de `planner`, `notebook`, `pocket`, `catalog` y `memory` |

## Entradas de recursos

Cada una es un nombre o un objeto:

```yaml
rules:
  - language-es                                    # se busca en el proyecto y en los marketplaces
  - { name: api-guidelines, from: github:org/mk }  # de un marketplace concreto
```

También se admite el formato mapa, útil cuando llevan configuración:

```yaml
tools:
  git-stats: { repos: web,api }
  context-size: {}
```

Si un recurso está en una plantilla y también puesto directamente, gana el directo.

## Apps y repositorios

| Campo | Descripción |
|---|---|
| `name` | Su nombre y su carpeta: `workspace/<ws>/<name>` |
| `source` | `github:org/repo[@ref]`, una URL de git o una ruta local |
| `mode` | `clone`, `worktree` (solo con origen local) o `local` (una app creada en el proyecto) |
| `ref` | Branch, tag o commit |
| `depth` | Clon superficial |
| `docs` | La carpeta de documentación relacionada con la app |

## Workspaces

```yaml title="manifest/workspaces/frontend/manifest.yaml"
extends: root
description: Solo la web
repos:
  - { name: web, source: github:org/web }
skills: [storybook]
rules: []
```

Las listas se suman a las del principal, combinadas por nombre. Ver [Workspaces](../guias/workspaces-repos.md).
