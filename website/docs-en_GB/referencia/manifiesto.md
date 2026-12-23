---
title: Manifest
description: Reference for manifest/manifest.yaml, the file that describes the whole project.
---

# Manifest

`manifest/` is the project's configuration, with its own git. Everything you change in the dashboard ends up here, and with it you can [recreate the project](../guias/invocar.md) in another folder or on another computer.

```text
manifest/
├── manifest.yaml              assistants, resources, apps, services, versions… (this page)
├── profile.yaml               the profile: tagline, website, licence, technologies, links and people
├── avatars.yaml               the Office's avatars
├── resources/                 your own agents, skills, rules, MCPs…
├── collections/               your collections of resources
├── services/                  the shared services' compose files, without passwords
├── evals/  reviews/           evaluations and review reports
├── docs/                      the documentation's website (the content goes in docs/)
└── media/  diagrams/          where new things from Media are kept if you don't choose another folder
```

It's edited in **Settings → Manifest** or with any editor. Then `neco install` applies the changes (the dashboard does it by itself).

## Full example

```yaml title="manifest/manifest.yaml"
name: checkout
version: 1.0.0
description: The payments platform
assistants: [opencode, claude, codex, gemini]
default: opencode
permissions: { profile: standard, allow: [shell:npm test], deny: [shell:rm -rf] }
runtime: workspace
gitignore: auto

marketplace:
  - builtin
  - manifest/collections/payments-team
  - github:org/team-marketplace
templates:
  - builtin#templates/basic

repos:
  - { name: web, source: github:org/web@main, mode: clone, depth: 1, docs: docs/web }
  - { name: api, source: workspace/api, mode: local }

agents: [code-reviewer]
skills: [write-tests]
rules: [language-es, { name: api-guidelines, from: github:org/team-marketplace }]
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
  - { name: Start everything, command: pnpm dev, dir: workspace/web, secrets: true }

remotes:                   # written by the dashboard when connecting each folder
  planner: https://github.com/org/checkout-planner.git
  notebook: https://github.com/org/checkout-notes.git
sync:                      # written by `neco sync setup`
  remote: https://github.com/org/checkout-manifest.git
  branch: main
  mode: push
```

## The project

| Field | Type | Description |
|---|---|---|
| `name` | text | The project's name |
| `version`, `description` | text | For information |
| `runtime` | path | The workspace's folder: `workspace` |
| `gitignore` | `auto` | With `auto`, it adds to the root's `.gitignore` whatever shouldn't go in that git: `.necodemicon/`, `manifest/`, `workspace/`, `planner/`, the `.env` files… |

## The AI

| Field | Type | Description |
|---|---|---|
| `assistants` | list | The active [assistants](../guias/asistentes.md). New projects start with `[opencode, claude]` |
| `default` | text | The one used if no other is given (by default, the first in `assistants`) |
| `permissions` | object or text | [Permissions](../guias/permisos.md): `profile` (`strict`, `standard`, `open`), `allow` and `deny` |
| `marketplace` | list | Where the resources come from: `builtin`, a path, `github:org/repo` or a git URL. The order is the priority |
| `templates` | list | `<marketplace>#templates/<name>`; without `#` it's looked up in `builtin` |
| `agents`, `skills`, `rules`, `hooks`, `prompts`, `mcps`, `components` | list | [Resources](../guias/recursos.md) (see below) |
| `tools` | list or map | [Tools](../guias/herramientas.md); with a map, their configuration too |
| `memory` | list | The project's [memory](../guias/memoria.md), just one: `{ name, system }`, with `system` being `facts`, `karpathy` or `graph` |
| `necodemicon_mcp` | `false` | Removes the [Necodemicon MCP](../guias/mcp-necodemicon.md) from the assistants (by default they have it) |
| `activity` | `false` | Removes the [activity log](../guias/actividad.md) hooks |
| `pricing` | map | Prices per million tokens that replace the catalogue's ([Usage and cost](../guias/uso-coste.md)) |

## What's needed to work

| Field | Type | Description |
|---|---|---|
| `repos` | list | The apps (see below) |
| `services` | list | The shared [services](../guias/servicios.md), from the catalogue |
| `programs` | list | The programs that have to be installed |
| `runtimes` | map | The version of each [technology](../guias/tecnologias.md) |
| `scripts` | list | Your own [scripts](../guias/scripts.md): `name`, `command`, `dir`, `description`, `secrets` |

## Where it's shared

| Field | Type | Description |
|---|---|---|
| `sync` | object | The manifest's repository: `remote`, `branch` and `mode` (`push` or `pull-request`). See [Sharing the project](../guias/config-sync.md) |
| `remotes` | map | Those of `planner`, `notebook`, `pocket`, `catalog` and `memory` |

## Resource entries

Each one is a name or an object:

```yaml
rules:
  - language-es                                    # looked up in the project and in the marketplaces
  - { name: api-guidelines, from: github:org/mk }  # from a specific marketplace
```

The map format is accepted too, useful when they carry configuration:

```yaml
tools:
  git-stats: { repos: web,api }
  context-size: {}
```

If a resource is in a template and also set directly, the direct one wins.

## Apps and repositories

| Field | Description |
|---|---|
| `name` | Its name and its folder: `workspace/<name>` |
| `source` | `github:org/repo[@ref]`, a git URL or a local path |
| `mode` | `clone`, `worktree` (only with a local source) or `local` (an app created in the project) |
| `ref` | Branch, tag or commit |
| `depth` | Shallow clone |
| `docs` | The documentation folder related to the app |
