---
title: The project's documentation
description: All the documentation of the project and its apps in one place, to read it, edit it and start its websites (Docusaurus, VitePress, Starlight, MkDocs, Storybook…).
---

# The project's documentation

The **Documentation** page (Knowledge group) brings together everything there is in the project: its own, each app's and the loose Markdown files in the root. It's ordinary Markdown, versioned with the code, so the assistants read it and write it too.

## Documentation sets

Each one is a card (or a row, if you prefer the list view) with how many pages it has, when it was last touched and which tool it's made with. You can search them by name, folder or page, filter them by whose they are and by tool, and sort them.

They appear by themselves; there's nothing to set up:

| What | Where it's looked for |
|---|---|
| **The project's** | `docs/`, in the root |
| **The root's Markdown files** | README, usage and contribution guides… |
| **Each app's** | Its README and its `docs/`, `doc/`, `documentation/`, `wiki/`, `guias/`… folders, up to two levels deep |

A loose `.md` among the code doesn't count as documentation, nor does whatever is in `node_modules`, `dist`, `build` or hidden folders.

**All the pages** is the other view: every page of every set in a single list, to find one without knowing where it is.

## Reading and editing

Going into one shows its page tree and the open page, with its table of contents. **Edit** opens it in the editor, with a preview; `Ctrl+S` saves. **New page** creates it in the folder you choose, empty or from a template (proposal, minutes, incident…). What's deleted goes to the project's trash (`.necodemicon/cache/papelera`).

## Starting its website

If the documentation has a generator, its card has **Start the site**: it gets it running on your computer and opens it in another tab. It recognises **Docusaurus, VitePress, Starlight, Nextra, MkDocs, mdBook** and **Storybook**.

- If the dependencies are missing, it installs them first. MkDocs and mdBook need their program: if it isn't there, it says how to install it.
- The ones running can also be seen in **Running**, in the header, and are stopped from there or from their card.
- **⋯ → Build the site** leaves it ready to publish, and **Open the built site** shows it.
- If something fails, **What failed** shows the log.

The websites only open on the computer where Necodemicon is. If you come in [from another device](otro-dispositivo.md), the pages can be read just the same, without starting anything.

## A website for the project's one

```bash
neco docs init     # creates docs/ with a cover page, and Docusaurus in manifest/docs
neco docs start    # starts it (the first time it installs what it needs)
neco docs build    # builds it in manifest/docs/build
```

The content stays in `docs/`, in the root. Docusaurus just turns it into a website, and its configuration goes with the manifest. Old projects, with the content next to the configuration, have a button to **move it to docs/** (or `neco docs move`).

## An app's documentation

On an app's page, within [Workspace](workspace.md), the **Documentation** tab shows its own and lets you **relate it** to one of the project's. The assistants have it to hand when they work on that app.

## From the terminal

```bash
neco docs list                              # all the documentation sets
neco docs start workspace/web/docs          # starts an app's one
neco doc list                               # the pages in docs/
neco doc search deployment                  # searches titles and content
neco doc show architecture
neco doc new "Card payments" --template rfc --in proposals
```

The AI looks them up with `docs_list` and `docs_read`, from the [Necodemicon MCP](mcp-necodemicon.md).

:::tip[What about Necodemicon's documentation?]
It's this one. It opens with the **?** button in the header or at `/docs`. It comes inside the installation: it doesn't need the internet and it's always the one for your version.
:::
