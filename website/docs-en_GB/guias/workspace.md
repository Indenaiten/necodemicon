---
title: Apps, changelogs, README and TODOs
description: The project's apps in a single place, with their Git, their README, their CHANGELOG, their TODOs and their documentation, and the conventions they follow by default.
---

# Workspace

The dashboard's **Workspace** page brings together the project and all its apps (a backend, a website, a library…). They're shown
as cards or as a list, with search, filters by status and source, and sorting. Each one has its page with five tabs:

| Tab | What it has |
|---|---|
| **Summary** | The app's `README.md` with a table of contents at the side, a search that highlights, sections that collapse and a copy button on each code block. Next to it, the version, the branch, the last commit and its scripts to launch them with one click |
| **Changelog** | The `CHANGELOG.md` as a timeline, with search, a filter by type of change and sorting |
| **Git** | Changes with diff and commit, history, branches, remotes and stash. To see them all at once there's the [Git](git.md) page |
| **TODOs** | What's left to do in that app's code |
| **Documentation** | The app's documentation and any related to it |

In the side bar, below **Workspace**, are the apps with the number of uncommitted changes in each one. The
arrow collapses them.

Each app's menu (**⋯**) opens it in [VS Code](terminal.md#vs-code) (inside the dashboard, in another tab or in the
desktop one), opens a terminal or its folder, and takes you to its repository on the web if it has one.

## Where the apps are

| Type | Folder | Git |
|---|---|---|
| New app (empty or from a template) | `workspace/<name>/` | Its own; the project's doesn't include it |
| App from another repository | `workspace/<name>/` | The original repository's |

**New app** (or **Create → App**) asks how it starts: from a repository, from a template or empty. From the
terminal:

```bash
neco repo new web                          # workspace/web, empty
neco repo new store --template shop        # from a template
neco repo add github:org/api --name api    # one that already exists in another repository
```

Do you already have them in a folder? `neco adopt` brings them all at once. Each command's options are in
[Apps and repositories](workspaces-repos.md).

## CHANGELOG (Keep a Changelog 1.1.0)

Each app can have a `CHANGELOG.md` in the [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) format.
The **Changelog** tab shows it like this:

- At the top, the latest version, how many there are, how many changes are waiting in `Unreleased` and whether the format is right.
- Each version on the timeline with its date and the kind of jump according to [SemVer](https://semver.org/)
  (major, minor or patch), worked out from the previous version. Withdrawn ones (`[YANKED]`) are crossed out.
- The changes grouped by type: added, changed, deprecated, removed, fixed and security. It accepts the names
  in English (the format's own) and in Spanish.
- Search in the text and the versions, a filter by type (with how many of each) and sorting by date.
- If something doesn't follow the format, it warns you (without hiding it) and says what it is.

If the app has no CHANGELOG, **Create CHANGELOG.md** writes an empty one with the format's header.

## README

The **Summary** tab opens the app's `README.md` (or `readme.md`, `README.markdown`…):

- **Contents** on the right with the headings; it marks where you are as you scroll.
- **Search** highlights what you type and says how many times it appears. With *Only the sections that contain it*, it hides the others.
- Click a heading to **collapse** its section; *Collapse all* leaves only the main headings.
- Each code block has a **Copy** button.
- Relative images are shown (served from the app's folder) and links to other files open them in the editor.

## TODOs

The **TODOs** page (and each app's tab) looks in the code for `TODO`, `FIXME`, `BUG`, `HACK`,
`XXX` and `NOTE` comments, with an optional author: `// TODO(ana): validate the postcode`. They only count inside a comment
(`//`, `#`, `/*`, `*`, `<!--`, `--`, `;`), so a variable called `TODO` doesn't appear.

- Boxes by type that filter when pressed, search in the text, the file or the author, a filter by app and sorting
  by file, type or author.
- Click a TODO: the file opens **at its line**, in the dashboard's VS Code or in the desktop one (you choose it in
  *Where they open*).
- **Copy** leaves the reference ready for the AI (`workspace/web/src/app.js:8 FIXME(ana): …`); *Copy all* copies the ones
  in the filtered list so you can ask it to sort them all out at once.

It uses `git grep` in the apps with git (fast, and it respects the `.gitignore`) and, in the others, goes through the folder skipping
`node_modules`, `dist`, `build` and the like.

## An app's documentation

The **Documentation** tab shows the documentation inside the app's folder and lets you **relate**
one of the project's to it. The relation is kept in the manifest (the repository's `docs` field) and the assistants
take it into account when they work on that app.

```yaml
repos:
  - { name: web, source: workspace/web, mode: local, docs: docs/web }
```

## Default conventions

New projects come with four rules from the `builtin` marketplace, which the assistants read in their instructions:

| Rule | What it asks for |
|---|---|
| `conventional-commits` | Commits with [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/): `feat(SHOP-12): …`, `fix: …` |
| `conventional-branch` | Branches with [Conventional Branch](https://conventionalbranch.org/): `feature/…`, `bugfix/…`, `hotfix/…`, `release/…`, `chore/…` |
| `keep-a-changelog` | Noting the changes in `CHANGELOG.md` with [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) |
| `semver` | Versions with [SemVer 2.0.0](https://semver.org/) and `v1.2.0` tags |

The branches `neco work` creates also follow Conventional Branch: `feature/shop-12-payment-screen`, and
`bugfix/shop-7-…` if the ticket is a bug. A branch already created for a ticket is reused with its name.

To remove a convention, remove the rule in **Resources → Rules** or with `neco remove rule <name>`. Projects that already
existed don't change: add them with `neco add rule conventional-commits` (and the others) if you want them.
