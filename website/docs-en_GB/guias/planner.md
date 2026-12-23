---
title: Planner
description: The project's board, sprints and tickets, in Markdown.
---

# Planner

Each project has its planner: tickets, epics, sprints, comments and history, kept as **Markdown** in `planner/`, in the root, with **its own git**.

![The sprint board](/img/guias/en/tablero.webp)

`neco init` creates it unless you use `--no-planner`. If the project doesn't have it, `neco planner status` creates it.

## Opening it

```bash
neco planner              # web board (http://127.0.0.1:4647, or a free port)
neco planner --no-open    # without opening the browser
```

From the [dashboard](consola-web.md), **Planner** in the side menu opens it inside, with the same theme, and any link to a ticket takes you to it. To have it apart, **In a new tab**, at the top, takes it to its own tab right where you were. You can also create tickets from any page, with **Create → Ticket**.

The **people** are the ones in the [project's team](equipo.md): there's no need to add them again.

When opened by Necodemicon, each ticket has a **Work with AI** button: see [AI sessions](sesiones-ia.md).

## Linking a ticket to the project

A ticket is hardly ever on its own: there's a proposal in the documentation, some notes, the app it touches, the API, the design… The
ticket's **Project** button opens a search with all of that: documentation pages, [Notebook](notebook.md) notes, apps,
[API](api.md) specifications, [services](servicios.md), [catalogue](catalogo.md) pieces, skills, agents, [Pocket](pocket.md)
bookmarks and media. You can also paste an address, such as a Penpot or Figma design.

What's linked appears in **From the project**, and it's good for three things:

- With one click it opens in the dashboard.
- When you press **Work with AI**, the assistant knows what it has to read before starting.
- Each page, note, app, API or piece has a **Tickets** button with the ones about it, and from there you create a new one already
  linked.

In the ticket's Markdown it's a `refs` list of `type:id` texts, so it can also be read and changed by hand or from the terminal:

```yaml
refs:
  - doc:docs/rfc/payments.md
  - app:web
  - url:https://design.penpot.app/#/workspace/…
```

```bash
neco planner link 12 doc:docs/rfc/payments.md
neco planner unlink 12 app:web
```

| Type | Example |
|---|---|
| `doc`, `note` | `doc:docs/guide.md`, `note:Architecture/Database` |
| `app`, `api`, `service` | `app:web`, `api:workspace/api/openapi.yaml`, `service:postgres` |
| `piece`, `skill`, `agent` | `piece:component:data-table`, `skill:write-tests`, `agent:architect` |
| `site`, `media`, `url` | `site:payments-guide`, `media:manifest/media/screen.png`, `url:https://…` |

## From the terminal

`neco planner <command>` hands over to the planner's command line (`neco planner help` lists them all):

```bash
neco planner new "Payment screen"         # creates a ticket
neco planner ls                           # open tickets
neco planner show SHOP-1                  # detail with comments
neco planner move SHOP-1 "in progress"
neco planner comment SHOP-1 "Form done"
neco planner check SHOP-1                 # checklist
neco planner done SHOP-1
```

Each change creates a `type(ID): …` commit in `planner/`'s git.

## Private tickets

A ticket can be **yours alone**: it's kept in `.necodemicon/private/` with the key `PRIV-1`, `PRIV-2`…, it doesn't go to any repository and neither the team nor the AI can see it. It appears on your board with a padlock. See [What's private](privado.md).

## Sharing it with the team

Connect `planner/` to a repository in **Settings → Share** (or with `neco remote connect planner org/my-planner`) and it syncs by itself. Whoever [recreates the project](invocar.md) gets it too. See [Sharing the project](config-sync.md).

## For the assistants (MCP)

The [Necodemicon MCP](mcp-necodemicon.md), which the assistants already have, includes the planner's tools: search, read, create and move tickets, comment, tick off the to-do list… The generated `AGENTS.md` includes a **Tickets** section that explains to the AI how to use it. Changes made by the AI are signed with its name (Claude Code, Codex…) on behalf of the person.

## Bringing in a Necodemicon 1.x board

```bash
neco planner import ../my-old-board
```
