---
title: Apps and repositories
description: Turn the code you already have into a project, and add apps that are in another repository or create new ones.
---

# Apps and repositories

A project has **one workspace**, the `workspace/` folder, and in it all its apps: the website, the API, a library… Each one is
in its folder, with **its own git**, and the assistants see them all at once.

```text
shop/
└─ workspace/
   ├─ web/       a repository
   ├─ api/       another one
   └─ AGENTS.md, .claude/, opencode.json…    what the assistants read
```

## With the code you already have

`neco adopt` creates a Necodemicon project with whatever is in a folder. Go into it and run it:

```bash
cd D:/develop/shop
neco adopt
```

```
I've found 2 projects in D:\develop\shop: they'll be the apps of a Necodemicon one
  api                  api → workspace/api  git github.com/org/api · Java, Spring Boot
  web                  web → workspace/web  git github.com/org/web · TypeScript, React
  Anything else in the folder isn't touched. With --keep, the apps aren't moved either
```

Before doing anything, it shows what it has found and asks. What it does depends on the folder:

| If the folder… | What it does |
|---|---|
| Has **several projects** inside | Each one becomes an app |
| **Is a project** | That one is the app: its code goes to `workspace/<name>` and the folder becomes the Necodemicon project's |
| **Is already a Necodemicon one** | Adds the projects in it that aren't there yet |

The folders are moved with their git, their history and their uncommitted changes. If something fails halfway, everything goes
back where it was. A monorepo is a single app.

| Option | What for |
|---|---|
| `[folder]` | Another folder, without going into it |
| `--only web,api` | Only those |
| `--keep` | Move nothing: the apps are used from where they are |
| `--name "Shop"` | The project's name (by default, the folder's) |
| `--assistants opencode,codex` | Which [assistants](asistentes.md) it uses |
| `--dry-run` | See what it would do, without doing it |
| `--yes` | Without asking |

In the dashboard it's **New project → With code I already have**: when you choose the folder, it shows the projects in it.

:::tip[Before moving them]
Close the editors and terminals that have those folders open: Windows won't let you move a folder that's in use.
:::

## Apps from another repository

```bash
neco repo add github:org/web@develop
neco repo add https://git.company.com/api.git --name api --depth 1
neco repo add ../payments-service --mode worktree --ref feature/x
```

It's cloned into `workspace/<name>/` and noted in the manifest, so the rest of the team will have it too.

| Option | Meaning |
|---|---|
| source | `github:org/repo[@branch]`, a git address or a repository's folder |
| `--ref` | Branch, tag or commit |
| `--mode clone` | An independent clone (the default) |
| `--mode worktree` | A `git worktree` of a local repository: it shares the history, without cloning again |
| `--depth N` | Only the last N commits |
| `--name` | The name of its folder |

`neco install` clones the missing ones. With `--skip-repos` that step is skipped.

## New apps

In the dashboard, **Workspace → New app** asks how it starts: from a repository, from a template or empty. From the terminal:

```bash
neco repo new web                               # empty, with a README
neco repo new api --template api-node           # from a template
neco repo new "Admin panel" --folder packages/admin
```

The app is born with its git and a first commit, and it's recorded in the manifest:

```yaml
repos:
  - { name: web, source: workspace/web, mode: local }
```

When you give it a remote, its address is noted in the manifest and the rest of the team will be able to get it.

## Day to day

```bash
neco repo list            # branch, commit, changes and whether they're up to date
neco repo changes web     # which files have changed
neco repo remove api      # it stops being part of the project; the folder isn't deleted
```

In the dashboard, each app has its own page in [Workspace](workspace.md), and all their branches together are in
[Git](git.md).

## If your project had several workspaces

Earlier versions let you have several in a project, and the apps were in `workspace/main/`. Now there's only one. When you open
a project like that, **Health** offers to update it; from the terminal, `neco migrate` (`--dry-run` shows what it will do
first). All the apps end up in `workspace/`, with their git, and whatever each workspace had is brought together in the manifest.
