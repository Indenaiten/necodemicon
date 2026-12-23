---
title: Notebook, the project's notes
description: Nested pages with a Notion-style block editor, databases with table and board, links between pages, graph and history, all in Markdown in notebook/ with its own git.
---

# Notebook

The **Notebook** is where the project's notes go: decisions, guides, meeting minutes, ideas, to-do lists…
It opens inside the dashboard and, with **In a new tab**, in its own one, as a separate application.

It works like Notion (pages inside pages, blocks, databases), but everything is kept in **ordinary Markdown**, so
it reads the same in Obsidian, in VS Code or on GitHub, and the AI can read and write it.

![The notebook's pages](/img/guias/en/notebook.webp)

## Where it's kept

In `notebook/`, in the project's root, with **its own git**. The project's git doesn't include this folder
(`/notebook/` is added to the `.gitignore`).

```text
notebook/
├── Architecture.md               a page: the file's name is its title
├── Architecture/
│   └── Database.md               its subpages, in the folder of the same name
├── Tasks.md                      a database (its columns and views, in the frontmatter)
├── Tasks/
│   └── Prepare the demo.md       each row is a page, with its values in the frontmatter
└── adjuntos/                     the images and files pasted into the pages
```

### Private notes

**New private page** creates it in `.necodemicon/private/`: it doesn't go to git, and neither the rest of the team nor the AI can see it. In the index
they appear separately, with a padlock. See [What's private](privado.md).

What you write is saved by itself, less than a second after you stop (or with `Ctrl+S`), and gathered into a commit a few
seconds later, so the history doesn't have a change per keystroke.

## The editor

Each line is a **block**. Move the mouse over the left of one to see `+` (add below) and `⋮⋮` (drag to
move it, or press to convert, duplicate or delete it).

| Type | For |
|---|---|
| `/` | The block menu: headings, lists, tasks, quote, callout, code, divider, table, image, subpage, link to a page, database |
| `#`, `##`, `###` and space | Heading 1, 2 or 3 |
| `-` and space | List (`Tab` and `Shift+Tab` indent) |
| `1.` and space | Numbered list |
| `[]` and space | Task with a checkbox |
| `>` and space | Quote |
| ` ``` ` and space | Code block, with its language |
| `---` | Divider |
| `[[` | Link another page (or create it) |

Selecting text brings up a bar with **bold** (`Ctrl+B`), *italic* (`Ctrl+I`), strikethrough, `code` (`Ctrl+E`) and
link (`Ctrl+K`). `Ctrl+Z` and `Ctrl+Y` undo and redo; `Alt+↑` and `Alt+↓` move the block.

**Images** are pasted (`Ctrl+V`), dragged onto the page or uploaded with `/image`: they go to
`notebook/adjuntos/`. Pasting several lines of Markdown turns them into blocks. Tables and HTML are shown as they are and
edited as Markdown when pressed.

**Callouts** are saved like GitHub's and Obsidian's (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`,
`[!CAUTION]`); press the icon to change the type.

An empty page offers templates: meeting notes, decision (ADR), step-by-step guide and task list.

## Links, graph and search

Links between pages are `[[Title]]`, as in Obsidian. Pressing them opens the page (or creates it if it doesn't exist). When you
**rename** a page they're changed in all the others. At the end of each page you can see which ones link to it.

The **graph** shows all the pages with their links and subpages (and, as hollow dots, the linked ones that don't exist
yet). **Search the contents** searches the titles and text of all the pages, including the rows of the
databases.

## Databases

A database is a page whose subpages are **rows**, with **columns** of type text, number, select,
multi-select, date, checkbox or link. It's created with `/database`, with the “Tasks” template or with **⋯ →
Turn into a database** (its subpages become rows).

- **Table**: edit each cell in place; a column's header renames it, changes its type, sorts by it,
  hides it in that view or deletes it. `+` adds columns.
- **Board**: groups the rows by a select column (for example, Status). Drag a card to another column
  to change its value.
- Each database can have several **views** (`+` next to the tabs), each with its own order and hidden
  columns.
- Opening a row shows its values at the top and lets you write below, like any page.

The values are kept in each row's frontmatter (`Status: Done`), which is what Obsidian and its
Dataview plugin use.

## History

**History** (the clock at the top) lists the page's versions and shows what each one was like. **Go back to this
version** recovers it as a new change: what came later isn't lost. What's deleted also stays in
`notebook/`'s git.

[Private](privado.md#history) pages have theirs, only on your computer.

If the page changes outside the dashboard while you have it open (the AI, Obsidian, another tab), it isn't overwritten:
“It has changed outside here” appears with **Load the outside version** or **Save mine**.

## From the terminal and for the AI

```bash
neco notebook                          # the pages, nested
neco notebook search deployment        # searches titles and content
neco notebook new "Monday meeting" --parent Meetings
neco notebook new "Bugs" --db          # a database
```

The Necodemicon MCP has `notebook_search`, `notebook_read` and `notebook_write`, for the AI to look up the notes and
write down whatever's needed (decisions, summaries, tasks…).

:::tip Obsidian
Open `notebook/` as an Obsidian vault and you'll see the same pages, links and graph. What you change there appears here.
:::

## Having it on several computers

The notebook has its own git in `notebook/`. The cloud button connects it to a repository: one you already have or a new one on
GitHub, private. On the second computer, connect it to the same one and it's downloaded.

From then on it syncs by itself when you open the page and a little while after something changes, or when you press **Sync
now**. If two computers have changed the same thing, nothing is lost: the repository's version stays and the other one is saved
next to it, with “(conflicto …)” in its name.

```bash
neco remote connect notebook your-user/notes
neco remote sync                # all the ones connected
```

In **Settings → Share** you'll find Notebook, Pocket, Catalogue and Memory together, with their status.
