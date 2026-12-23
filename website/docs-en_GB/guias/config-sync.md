---
title: Sharing the project
description: Publish the manifest in its own repository so that the whole team has the same agents, rules and services, and can recreate the project.
---

# Sharing the project

A project isn't one repository: it's several. Each app's code has its own, and so do the planner, the notes and the memory. The
**manifest** is the one that ties them together: it says where each one comes from, and with it
[everything is set up](invocar.md#getting-a-project-that-already-exists) on another computer.

All of this is in **Settings → Share**.

## Publishing the manifest

`manifest/` is a git repository separate from the code. That way, a project that clones other repositories inside it doesn't mix
them with its configuration.

```bash
neco sync setup git@github.com:org/shop-manifest.git
neco sync setup org/shop-manifest --mode pull-request
```

- If that repository is **empty**, yours is published.
- If it **already has** a manifest, it's downloaded and replaces yours. A copy of what you had is saved first.

From the dashboard, the **Publish** button can also create the repository, private, with your GitHub CLI account.

| Mode | When publishing |
|---|---|
| `push` (the default) | Commit and push straight to the branch. If the remote is ahead, you have to integrate first |
| `pull-request` | Pushes to a separate branch and opens a pull request, so that someone reviews it |

## Day to day

```bash
neco sync                              # how it is
neco sync pull                         # gets the team's changes
neco sync diff                         # yours, unpublished
neco sync publish -m "Logging rule"
```

| Status | What it means | What to do |
|---|---|---|
| `IN SYNC` | Same as the remote | Nothing |
| `AHEAD` · `LOCAL CHANGES` | You have unpublished things | `neco sync publish` |
| `BEHIND` | The team has published changes | `neco sync pull` |
| `DIVERGED` | There are changes on both sides | `neco sync resolve` |
| `CONFLICT` | An unfinished merge | Fix the files and `neco sync resolve --continue` |
| `NOT CONFIGURED` | It has no repository yet | `neco sync setup <remote>` |

### If both sides have changed

```bash
neco sync resolve                     # merges the team's changes
neco sync resolve --strategy ours     # in a conflict, yours wins
neco sync resolve --strategy theirs   # in a conflict, the team's wins
neco sync resolve --continue          # once you've removed the conflict markers
neco sync resolve --abort             # or discards the merge
```

The dashboard offers the same with three buttons (**Mine**, **The team's** and **Combine both**) and an editor for the conflicts.

## The rest: planner, notes, bookmarks, catalogue and memory

Each of these folders has its git and is connected to its repository whenever you need it:

```bash
neco remote                                         # how each one is
neco remote connect planner org/shop-planner
neco remote connect notebook --create org/shop-notes   # creates the repository first, private
neco remote sync                                    # commit, pull and push of all of them
neco remote disconnect pocket                       # stops syncing; deletes nothing
```

From then on they sync by themselves when you open their page and a little while after something changes. If two people have
touched the same thing, **nothing is lost**: the repository's version stays, and the other one is saved next to it with
“(conflicto …)” in its name.

The address is noted in the manifest. For the rest of the team it appears in **Get what's missing**.

## The code

The project's root and the apps are ordinary repositories: use the [Git](git.md) page or your usual way of working. When you
publish the manifest, each one's address is noted down.

An app with no remote stays on your computer. `neco blueprint` lets you know.

### Each app's branch

If the team has to work on another branch, save it in the manifest:

```bash
neco sync save-branches
neco sync publish
```

Whoever recreates the project will start on it.

## What is never shared

- The [secrets](secretos.md), unless you choose a shared store.
- Your [profile](perfil.md), your personal memory and your passwords.
- What's [private](privado.md): notes, bookmarks, tickets and services you've marked that way.
- The sessions with the AI and their logs, which stay in `.necodemicon/`.

## Projects from before 2.5

The configuration used to be published on a `necodemicon` branch of the application's repository. It still works. To move to the new
structure: `neco migrate`, and then publish the manifest in its own repository.
