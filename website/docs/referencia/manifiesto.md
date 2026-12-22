---
title: Manifiesto
description: Referencia de .necodemicon/manifest.yaml.
---

# Manifiesto

Ruta: `.necodemicon/manifest.yaml` (workspace `root`) y `.necodemicon/workspaces/<ws>/manifest.yaml` (resto de workspaces).

## Ejemplo completo

```yaml
name: checkout-platform
version: 1.0.0
description: Contexto de IA de checkout-platform
assistants: [opencode, claude, codex, gemini]
default: opencode
permissions: { profile: standard, allow: [shell:npm test], deny: [shell:rm -rf] }
runtime: runtimes/{workspace}
gitignore: auto
marketplace:
  - builtin
  - github:org/marketplace-equipo
templates:
  - builtin#templates/basic
repos:
  - { name: spa-checkout, source: github:org/spa-checkout@main, mode: clone, depth: 1 }
  - { name: pagos, source: ../servicio-pagos, mode: worktree, ref: develop }
agents: [code-reviewer]
skills: [write-tests]
rules: [language-es, { name: api-guidelines, from: github:org/marketplace-equipo }]
hooks: [lint-after-edit]
prompts: [review-pr]
mcps: [context7]
tools:
  git-stats: { repos: all }
memory:
  - { name: wiki, system: karpathy }
  - { name: decisiones, system: notes }
sync:                      # lo escribe `neco sync setup`
  remote: https://github.com/org/checkout-platform.git
  branch: necodemicon
  mode: push
```

## Campos

| Campo | Tipo | Descripción |
|---|---|---|
| `name` | texto | Nombre del proyecto |
| `version`, `description` | texto | Informativos |
| `assistants` | lista | `claude`, `opencode`, `codex`, `gemini`, `copilot`. Los proyectos nuevos empiezan con `[opencode, claude]` |
| `default` | texto | Asistente que usan `neco work`, `review`, `eval` y los agentes si no se indica otro (por defecto, el primero de `assistants`) |
| `permissions` | objeto o texto | [Permisos](../guias/permisos.md): `profile` (`strict`, `standard`, `open`), `allow` y `deny` |
| `pricing` | mapa | Precios por millón de tokens que sustituyen a los del catálogo ([Uso y coste](../guias/uso-coste.md)) |
| `runtime` | ruta | Carpeta del runtime. `{workspace}` se sustituye por el nombre del workspace; `"."` genera en la raíz |
| `gitignore` | `auto` | Con `auto`, neco añade `runtimes/` y `.necodemicon/cache/` al `.gitignore` |
| `marketplace` | lista | `builtin`, ruta local, `github:org/repo` o URL git. El orden es la prioridad |
| `templates` | lista | `<marketplace>#templates/<nombre>`; sin `#` se busca en `builtin` |
| `repos` | lista | Ver abajo |
| `agents` … `mcps` | lista | Recursos (ver abajo) |
| `tools` | lista o mapa | Herramientas; el mapa permite configuración |
| `memory` | lista | `{ name, system, path? }` |
| `sync` | objeto | `remote`, `branch` y `mode` de [Config sync](../guias/config-sync.md) |
| `necodemicon_mcp` | `false` | Quita el [MCP de Necodemicon](../guias/mcp-necodemicon.md) de los asistentes (por defecto lo llevan) |
| `activity` | `false` | Quita los hooks del [registro de actividad](../guias/actividad.md) (por defecto están puestos) |
| `extends` | texto | Solo en workspaces: `root` |

## Entradas de recursos

Cada entrada es un nombre o un objeto:

```yaml
rules:
  - language-es                                   # se busca en local y en los marketplaces
  - { name: api-guidelines, from: github:org/mk }  # marketplace concreto
```

También se admite el formato mapa, útil para configuración:

```yaml
tools:
  git-stats: { repos: app,api }
  context-size: {}
```

Si un recurso aparece en una plantilla y también directamente, gana la entrada directa.

## Repositorios

| Campo | Descripción |
|---|---|
| `name` | Carpeta en `repos/` |
| `source` | `github:org/repo[@ref]`, URL git o ruta local |
| `ref` | Rama, tag o commit |
| `mode` | `clone` o `worktree` (solo con origen local) |
| `depth` | Clon superficial |
| `docs` | Carpeta de la documentación relacionada con la app (la pestaña Documentación del [Workspace](../guias/workspace.md)) |

## Workspaces

```yaml
extends: root
description: Workspace frontend
repos:
  - { name: web, source: github:org/web }
skills: [storybook]
rules: []
```

Las listas se suman a las del root, combinadas por nombre.
