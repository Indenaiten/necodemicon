---
title: First steps
description: From an empty folder to the AI working on your first ticket, in five minutes.
---

# First steps

This walkthrough creates a project, gives the AI some judgement and sets it to work on a ticket. Each step can be done from
the dashboard or from the terminal: it's the same thing.

Don't have it yet? [Install it with one command](instalacion.mdx).

## 1. Open the dashboard

```bash
neco
```

The first time there are no projects. If you don't have any assistant, the page itself offers to install **OpenCode**, which
is open source and works with any model. The others are in **Assistants**.

## 2. Create the project

Press **New project** and choose where it comes from:

| Option | What for |
|---|---|
| **From scratch** | A new folder |
| **With code I already have** | Adds Necodemicon to a folder, with your projects as apps |
| **Cloning a repository** | From GitHub, GitLab or any git |
| **From an app template** | With starter code that already runs |
| **Summon an existing one** | Your team's project, [set up in full](guias/invocar.md) |

From the terminal, the defaults are fine to begin with:

```bash
neco init shop
```

```
· Creating manifest/…
· Git repository created (main branch)
· Planner created
· Memory created
· Generating the assistants' configuration…
· Commits are checked so they don't contain secrets
✔ Project shop ready
```

With `neco init -i` it asks you for the name, assistants, memory, permissions and repository.

Already have the code in a folder? `neco adopt` creates the project with whatever is in it: see
[With the code you already have](guias/workspaces-repos.md#with-the-code-you-already-have).

## 3. Give it some judgement

A freshly installed assistant doesn't know how you work. In **Marketplace** there are rules, skills, agents and MCPs to add
with one click. A **template** brings several at once:

```bash
neco template add basic        # code and security rules
neco add agent code-reviewer   # an agent that reviews changes
neco add mcp playwright        # so it can open and test pages
```

From the dashboard, changes reach the assistants by themselves. From the terminal, apply them:

```bash
neco install
```

```
· Workspace → workspace
· Memory hechos (Memory) → .memory/hechos
· Generating OpenCode…
· Generating Claude Code…
✔ Done: 2 new · 3 updated · 9 unchanged · 0 deleted.
```

New projects already come with the conventions for commits, branches, changelog and versions.

The result is in `workspace/`, which is where the assistants open. Don't edit those files: they come from the
[manifest](referencia/manifiesto.md).

## 4. Add the code

In **Workspace → New app** you choose a repository that already exists, a template or an empty folder. From the terminal:

```bash
neco repo add github:org/web         # one that already exists
neco repo new api --template api-node  # a new one, from a template
```

Each app ends up in `workspace/<name>`, with its own git. See [Workspace](guias/workspace.md).

## 5. Set the AI to work

Create a ticket and open it with the AI:

```bash
neco planner new "Payment screen"
neco work SHOP-1
```

Or, in the [Planner](guias/planner.md), open the ticket and press **Work with AI**. This happens:

1. The ticket's branch is created and it moves to **In progress**.
2. The assistant starts with the ticket, the project's rules and whatever is in memory.
3. In the [Office](guias/actividad.md) you see what it's doing.
4. When you close it, the ticket gets the time, the commits and what it cost.

When it's ready, `neco pr SHOP-1` pushes and opens the pull request.

## 6. Share it

In **Settings → Share** you publish the manifest to a repository. From then on, anyone on the team sets up the whole project
with one command:

```bash
neco summon org/shop-manifest
```

See [Sharing the project](guias/config-sync.md).

## What next

- [Concepts](conceptos.md): what the manifest, the workspace or a resource is.
- [The dashboard](guias/consola-web.md), page by page.
- [Memory](guias/memoria.md): what the AI remembers about the project between sessions.
- [Your personal memory](guias/memoria.md#your-personal-memory): how you want to be spoken to, in all your projects.
