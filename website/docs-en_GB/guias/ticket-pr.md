---
title: From ticket to pull request
description: One branch per ticket, in its own folder if you like, the pull request opened for you and the ticket that moves along with it.
---

# From ticket to pull request

`neco work`, or **Work with AI** on a ticket, doesn't just open the assistant: it leaves the work on **its own branch** and takes it all the way to the pull request.

```bash
neco work SHOP-1                 # branch feature/shop-1-<title> in the ticket's repos
neco work SHOP-1 --worktree      # in a separate folder: doesn't touch what you have half done
neco work SHOP-1 --pr            # opens the pull request when the session closes
neco work SHOP-1 --no-branch     # works on the current branch
```

## In which repositories

The ones in the ticket's **Repos** field, looked up among the workspace's apps. If it has none, the project's root, if it has git.

## Branch or worktree

- **Branch** (the default): it creates it in each repo or switches to it if it already exists. It follows [Conventional Branch](https://conventionalbranch.org/): `feature/shop-1-…`, or `bugfix/shop-7-…` if the ticket is a bug. If you have changes that prevent it, it tells you: commit or stash, or use a worktree.
- **Worktree**: the branch opens in `workspace/worktrees/SHOP-1/<repo>` and the assistant works there. That way you can have several tickets at once, each with its own AI.

The next session on the same ticket carries on on the same branch.

## Opening the pull request

```bash
neco pr SHOP-1            # pushes and opens the pull request
neco pr SHOP-1 --draft
```

It pushes each repo's branch and opens the pull request with the ticket's title and description. It uses [GitHub CLI](https://cli.github.com); without it, it gives you the **link to open it** in the browser. The link is commented on the ticket, which moves to **In review**.

For a branch that doesn't belong to a ticket, the [Git](git.md) page has **Open a pull request** in each one's menu.

## When it's merged

```bash
neco pr status            # all the tickets with a branch
neco pr status SHOP-1
```

If all the ticket's pull requests are merged, the ticket moves to **Done** and its worktrees are removed. In the dashboard it's **Activity → Pull requests → Check on GitHub**; GitHub isn't asked in the background.

`neco doctor` reports the worktrees left behind on disk.

## Before asking for the merge

An [AI review](revision.md) of the branch, with the result commented on the pull request itself:

```bash
neco review SHOP-1 --comment-pr
```
