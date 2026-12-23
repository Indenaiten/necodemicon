---
title: Pocket, the project's websites
description: Save the project's documentation, references, inspiration and web tools, with folders, tags, status, rating and notes, in pocket/ with its own git.
---

# Pocket

**Pocket** is the project's library of websites: the documentation you look up, the design references,
the online tools, what's left to read… Each bookmark has its notes, folder, tags, a status and a
rating. The AI can also search Pocket and save what it finds, with the Necodemicon MCP.

It opens inside the dashboard and, with **In a new tab**, in its own one, as a separate application.

![The bookmarks saved in Pocket](/img/guias/en/pocket.webp)

## Where it's kept

In `pocket/`, in the project's root, with **its own git**: each change is a commit and nothing is lost. The project's
git doesn't include this folder (`/pocket/` is added to the `.gitignore`). Each bookmark is a Markdown file, with its details in the
frontmatter and your notes in the body, and the folders are real folders:

```markdown title="pocket/Design/Icons/lucide-icons.md"
---
url: https://lucide.dev/
title: Lucide Icons
status: reference
tags: [icons, svg]
rating: 4.5
favorite: true
added: 2026-12-22T10:00:00.000Z
---
The dashboard's icons. ISC licence.
```

| Field | What it is |
|---|---|
| `status` | `pending` (to see), `exploring`, `seen` or `reference` |
| `rating` | From 0 to 5, in half stars |
| `visited`, `visits` | The last time it was opened from the dashboard and how many times |
| `trashed` | Since when it's been in the trash |
| `image`, `icon` | The website's preview and icon |

A bookmark can be **private**: it's kept in `.necodemicon/private/`, it doesn't go to git and neither the team nor the AI can see it. See
[What's private](privado.md).

Previews and icons are downloaded the first time they're seen and kept in `.necodemicon/cache/pocket/`:
they don't take up space in `pocket/` or get downloaded over and over.

## The Pocket page

- **Add bookmark**: type the address and, on leaving the field, the title and description are filled in with the
  website's (or press **Read from the website**). `Ctrl+Enter` saves.
- **Library**: all, favourites, no folder, trash and statistics. Below, the **folders** (up to three
  levels, with `Design/Icons`) and the cloud of **tags** (press one to filter; its menu renames them or removes them from
  all the bookmarks).
- **Search** (`/`) in the title, the address, the notes, the tags and the folder. **Filters** by status and
  minimum rating, and sorting by date, name, rating or last visit.
- Four **views**: cards (with or without a preview), list, kanban by status (drag a bookmark to another column) and
  compact. The view, the order and the bookmarks per page are remembered.
- Each bookmark opens in a new tab (and goes from “To see” to “Exploring”). Its menu edits it, moves it, changes the
  status, copies the link or the Markdown (`[title](url) — note`) for the documentation or the AI, and sends it to the
  trash. From the trash it can be recovered or deleted for good (although it stays in `pocket/`'s git history).
- **History**, in each bookmark's menu: what changed in each version (status, tags, notes…) and **Go back to this one**.
  The history of [private](privado.md#history) bookmarks is only on your computer.
- **Statistics**: bookmarks, favourites, average rating, visits, breakdown by status, folder and tag, what was saved
  each month and the most visited and best rated.

## Importing and exporting

**Import or export → Import bookmarks** reads the HTML file any browser exports (Chrome, Edge,
Firefox, Safari…), with its folders, or a JSON (`[{ "url", "title", "tags", "folder" … }]`). What's already in Pocket,
with the same address, isn't duplicated. **Export as bookmarks** generates that same HTML, to take Pocket to a
browser, and **Export as JSON**, everything with its fields.

## From the terminal

```bash
neco pocket                         # all the bookmarks
neco pocket icons --tag svg         # searches
neco pocket add https://lucide.dev --folder Design/Icons --tags icons,svg --notes "The dashboard's icons"
neco pocket import bookmarks.html --folder Browser
neco pocket export > bookmarks.html
```

## For the AI

The Necodemicon MCP has two tools:

- `pocket_search`: searches by text, tag, folder or status.
- `pocket_save`: saves a bookmark (if it isn't given a title, it reads it from the website). That way the AI notes down the documentation it
  looks up and next time finds it in Pocket.

## Having it on several computers

Pocket has its own git in `pocket/`. The cloud button connects it to a repository: one you already have or a new one on
GitHub, private. On the second computer, connect it to the same one and it's downloaded.

From then on it syncs by itself when you open the page and a little while after something changes, or when you press **Sync
now**. If two computers have changed the same thing, nothing is lost: the repository's version stays and the other one is saved
next to it, with “(conflicto …)” in its name.

```bash
neco remote connect pocket your-user/bookmarks
neco remote sync                # all the ones connected
```

In **Settings → Share** you'll find Notebook, Pocket, Catalogue and Memory together, with their status.
