---
title: Git
description: All the branches of all the project's repositories on one page, and commit, merge, rebase and stash without leaving the dashboard.
---

# Git

A project has several repositories: each app, the root, the manifest, the planner, the notebook, Pocket, the catalogue and the
memory. The **Git** page brings them together.

![The branches of all the repositories](/img/guias/en/git.webp)

## Branches

All the branches of all the repositories in one list, with their last commit, who made it and what state they're in. You can search
them by branch, repository, commit or person, filter them and sort them.

| Label | Means |
|---|---|
| **current** | The one that repository is on now |
| **not pushed** | It has commits that aren't on the remote |
| **merged** | Its commits are already in the current one: it can be deleted |
| **in conflict** | An unfinished merge or rebase |

In each one's menu: checkout, new branch from here, merge, rebase, rename it, see it on the remote, open a pull request and delete it.

At the top, what's done in several at once:

- **Fetch**, **Pull** and **Push** in all the ones that need it. The push shows first what is going to be uploaded.
- **Create a branch in several**: the same one in the website and in the API.
- **Clear**: deletes from this computer the ones already merged. No commit is lost.

## Repositories

The other tab shows each repository with its changes and whether it's ahead or behind. Open it to work on it:

- **Changes**: each file's diff, stage and unstage, the commit (`Ctrl+Enter`) and adding to the last one.
- **History**: the commits with their graph. In each one's menu: cherry-pick, revert, change the message, squash and reset.
- **Branches** and **Remotes**, GitHub fork included.
- **Stash**: put away unfinished changes and get them back later.

They're the same tabs as on each app's page in [Workspace](workspace.md).

### Conflicts

When a merge or a rebase clashes, the page shows the files in conflict. For each one you can keep your version, the other one, or
open it in the editor and mark it as fixed. **Cancel** leaves everything as it was.

:::note[What can't be undone lets you know]
Discarding changes, a reset that throws away commits or a force push ask for confirmation and say what's lost. The force push is always
`--force-with-lease`: if someone has uploaded something you don't have, git prevents it.
:::

## From the terminal

```bash
neco git                    # how each repository is
neco git fetch              # in all the ones with a remote
neco git pull web api       # only in those
neco git push
```

```
  project          main             up to date  .
  web              feature/payment  2 not pushed · 1 to pull  workspace/web
  api              develop          3 uncommitted  workspace/api
  planner          main             no remote  planner
```

To connect the planner, the notes or the catalogue to a repository, see
[Sharing the project](config-sync.md#the-rest-planner-notes-bookmarks-catalogue-and-memory).

## Keeping secrets out

New projects check each commit and stop it if it carries a key. See [Secrets](secretos.md#keeping-them-out-of-git).
