---
title: Resources
description: Add, create and remove agents, skills, rules, hooks, prompts, MCPs and tools.
---

# Resources

A **resource** is something you give the AI so that it works better. You set it once and Necodemicon prepares it for each assistant.

| Type | What it is | Example |
|---|---|---|
| **Agents** (`agents`) | A specialist to delegate to | A code reviewer |
| **Skills** (`skills`) | How something is done, step by step. Only read when needed | Writing tests |
| **Rules** (`rules`) | What always applies | Conventional commits |
| **Prompts** (`prompts`) | An assignment with a name, so you don't have to write it again | `/review-pr` |
| **Hooks** (`hooks`) | A command that runs by itself at a certain moment | Running the linter after editing |
| **MCP** (`mcps`) | A connection with another tool | GitHub, Figma, a database |
| **Tools** (`tools`) | A script with actions the AI can launch | Counting the context's tokens |
| **Components** (`components`) | Proven code to reuse | A data table |

In the dashboard they're in **Resources**, with search, a filter by source and sorting, and they're added from the [Marketplace](plantillas-marketplace.md). In the commands, types are accepted in singular or plural (`rule` or `rules`).

## Seeing the active resources

```bash
neco list            # all of them, grouped by type
neco list skills
```

```
SKILLS
  conventional-commits [TEMPLATE] · basic  Writes commit messages following Conventional Commits…
RULES
  coding-standards [TEMPLATE] · basic  The team's general code conventions.
MCPS
  context7 · builtin  Up-to-date documentation for libraries and frameworks (Context7).
```

`[TEMPLATE]` means the resource comes from a template; its source is shown after the dot.

## Adding from the marketplace

```bash
neco add agent code-reviewer
neco add prompt review-pr
neco add mcp playwright --from github:org/team-marketplace
```

`--from` sets the marketplace the resource is taken from; without it, it's looked up in the local resources and then in the marketplaces in order.

## Creating a resource of your own

```bash
neco new rule api-conventions --description "Conventions of the REST API"
neco new skill db-migrations
neco new tool report
```

A template of the resource is created in `manifest/resources/<type>/` and added to the manifest. Edit it and run `neco install`. Local resources **take priority** over the marketplace's with the same name, so they're also good for overriding one: in the dashboard, **⋯ → Make your own copy**.

To have several together and use them in more projects, create a [collection](plantillas-marketplace.md#your-own-collections).

The formats are in [Resource formats](../referencia/formato-recursos.md).

## Removing

```bash
neco remove rule language-es
```

A resource that comes from a template can't be removed on its own: remove the template or create a local resource to replace it.

## Applying the changes

The dashboard applies them straight away. From the terminal, `neco install`. The assistants you have open will see them when they're opened again.
