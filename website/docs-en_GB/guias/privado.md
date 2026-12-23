---
title: What's private
description: Notes, bookmarks, tickets and services that are yours alone. They don't go to git, the team can't see them and the AI doesn't read them.
---

# What's private

In a shared project there are things that are yours alone: a draft, a to-do list, a link that's beside the point. Mark them as
**private** and they stay on your computer.

| What | How to create it |
|---|---|
| A **note** | In the [Notebook](notebook.md), **Private page**, or the `+` in the **Private** section |
| A **bookmark** | In [Pocket](pocket.md), the **Private** box when saving it |
| A **ticket** | In the [Planner](planner.md), the **Private** box when creating it. It's called `PRIV-1`, `PRIV-2`… |
| A **service** | In [Services](servicios.md), choosing **Private** when adding it |

You can recognise them by the padlock, and filter them.

## What private means

- **It doesn't go to any repository.** It's in `.necodemicon/private/`, which git ignores.
- **The team can't see it**, not when syncing nor when recreating the project.
- **The AI doesn't read it.** The [Necodemicon MCP](mcp-necodemicon.md) doesn't show it, locally or remotely.

:::caution[It isn't a safe]
They're ordinary files on your disk. An assistant allowed to read any file could open them if you ask it to. For passwords use
the [encrypted vault](perfil.md#passwords) or the [secrets](secretos.md).
:::

## Sharing something private

**Share with the team**, in its menu, moves it to the project's folder with its subpages and its attachments. From then on the
team and the AI can see it, and it stays in git's history. The versions from when it was private aren't shared: they're
deleted.

It can't be done the other way round: something shared would stay in the history even if you deleted it. If you need to, create
a private one and copy the content into it.

## History

Private notes and bookmarks also have a **History**, in their menu, to see how they were and go back to a version. It's only on
your computer, in `.necodemicon/private/history/`: they're copies, not a repository, so there's no way to upload it by mistake.
The team can't see it and the AI doesn't read it.

- Notes save a version a few seconds after you stop typing; bookmarks, with each change.
- The last 60 versions are kept and, of the earlier ones, the last of each day.
- When you delete a note, or a bookmark for good, its history is deleted too. No trace is left, so it can't be recovered.

Private tickets carry their activity inside, like the others.

## Make a backup

Since it doesn't go to any repository, what's private only exists on your computer. Include `.necodemicon/private/` in your backup.
