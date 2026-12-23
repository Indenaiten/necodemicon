---
title: The team
description: The project's people, the same ones in Necodemicon, the planner, the notebook and Pocket, recognised by their commits.
---

# The team

A project's team is **a single one**: the same in Necodemicon, the [Planner](planner.md), the [Notebook](notebook.md) and
[Pocket](pocket.md). It's in the [project profile](perfil.md#the-project-profile).

## Who's in it

There's no need to sign up. **Whoever makes a commit** in the project or in one of its apps appears by themselves, with their
name, their GitHub username and how many commits they have. You can also add by hand people who don't code.

For each person you can note down their **role** (Frontend, Design, Product…). The AI reads it, so it knows whom to ask or whom
to assign a ticket to.

| If… | Do this |
|---|---|
| Someone appears twice, from signing with two emails | **It's the same person as…**, in their menu |
| Someone is no longer there, or isn't on the team | **Remove from the team**. They don't appear again |
| Their account isn't recognised | Type their GitHub username |

Bots (Dependabot, Renovate, GitHub Actions…) don't count.

## Who you are

Necodemicon uses your git identity: `user.name` and `user.email`. It's the one you sign commits, planner comments and notebook
changes with. If your computer doesn't have one, **My profile** asks for it:

```bash
git config --global user.name "Ana Ruiz"
git config --global user.email ana@example.com
```

## The photos

Yours is the one in [My profile](perfil.md). To see everyone else's, turn on **My profile → GitHub photos**: github.com is asked
for each user's public photo and it's kept for a week on your computer. It's off by default, because it's a request to the
internet.

## Sharing the work

- The profile and the roles go in the manifest: [publish it](config-sync.md) and the whole team will have them.
- Tickets, notes and bookmarks are shared by connecting their folder to a repository. See
  [Sharing the project](config-sync.md#the-rest-planner-notes-bookmarks-catalogue-and-memory).
- Whatever you want just for yourself, mark it as [private](privado.md).
