---
title: Concepts
description: Manifest, workspace, resources, collections, and what is shared and what is yours alone.
---

# Concepts

## The manifest

`manifest/manifest.yaml` is the project's **source of truth**: which assistants use it, which agents, rules and MCPs they
have, which apps it's made of and what they can do on their own. You change it from the dashboard, with the command line
or by hand; all three write the same file.

```yaml
name: shop
assistants: [opencode, claude]
default: opencode
marketplace: [builtin]
rules: [conventional-commits]
mcps: [context7]
memory:
  - { name: hechos, system: facts }
```

The `manifest/` folder has **its own repository**, separate from the code. The whole project is recreated from it on
another computer. The full reference is in [Manifest](referencia/manifiesto.md).

## What is shared and what is yours alone

| Folder | What it holds | Repository |
|---|---|---|
| `manifest/` | The configuration | Its own |
| `planner/`, `notebook/`, `pocket/`, `catalog/` | Tickets, notes, bookmarks and pieces | One each |
| `workspace/<app>` | Each app's code | Each app's |
| `docs/`, `service/`, `README.md` | What's in the root | The project's |
| `.necodemicon/memory` | What the AI learns about the project | Its own |
| `.necodemicon/private` | Your [private](guias/privado.md) notes, bookmarks and tickets | None |
| `~/.necodemicon` | Your [profile](guias/perfil.md), secrets, passwords and settings | None |

Each folder with its own git is connected to a repository whenever you like, and the ones you don't connect stay on your
computer. `neco paths` shows where each thing is and whether it's versioned.

## The workspace

`workspace/` is where the work happens: it holds **the project's apps**, each in its folder and with its own git, and it's
where the assistants open. That way they see all the code at once. See [Workspace](guias/workspace.md) and
[Apps and repositories](guias/workspaces-repos.md).

Next to the apps is what each assistant knows how to read: `AGENTS.md`, `CLAUDE.md`, `.claude/`, `.opencode/`,
`.mcp.json`… `neco install` generates it from the manifest, so:

- it isn't edited by hand or versioned;
- if you change it, `neco status` and the [Health](guias/salud.md) page let you know;
- whatever no longer belongs is deleted by itself the next time it's generated.

See [Generated files](referencia/ficheros-generados.md).

## Resources

They're what makes the assistants better. They're declared by name in the manifest:

| Type | What it is |
|---|---|
| **Agents** | Specialists to delegate to: architecture, review, testing |
| **Skills** | Abilities the assistant loads when it needs them |
| **Rules** | Standards it always follows; they go in `AGENTS.md` |
| **Prompts** | Slash commands, such as `/review-pr` |
| **Hooks** | Commands that run when the assistant does something |
| **MCP** | Connections to other programs and services |
| **Tools** | Scripts with an installer and actions the AI can run |

They're looked up first in `manifest/resources/` and then in the marketplaces, in order. So one of your own with the same
name replaces the marketplace's. See [Resources](guias/recursos.md) and their [format](referencia/formato-recursos.md).

## Templates, collections and marketplaces

- A **template** is a named set of resources. Adding it turns them all on.
- A **marketplace** is a folder or a repository with resources. `builtin` comes with Necodemicon.
- A **collection** is a marketplace of your own, created inside the project to share what you make.

See [Templates and marketplace](guias/plantillas-marketplace.md).

## Memory

What the AI learns and has to remember in the next session. There are three, and they don't mix:

- The **project's**: facts, lessons and where to pick up, in `.necodemicon/memory`. See [Memory](guias/memoria.md).
- The **personal** one: who you are and how you want to be spoken to. It works in all your projects and isn't shared. See
  [Your personal memory](guias/memoria.md#your-personal-memory).
- The architecture **decisions**, with their reasons. See [Decision log](guias/decisiones.md).

## Services, technologies and programs

- A **service** is a Docker container: PostgreSQL, Redis, Penpot. It can be shared with the whole team, private to you or
  global for all your projects. See [Services](guias/servicios.md).
- A **technology** is a language or a utility with versions: Node 22, Java 21. Each project sets its own. See
  [Technologies](guias/tecnologias.md).
- A **program** is something on the computer, such as Docker or GitHub CLI. It's installed from **Services → Catalogue**.
