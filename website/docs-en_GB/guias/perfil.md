---
title: Your profile and the project's
description: Who you are on this computer, what the AI remembers about you, your encrypted passwords and what introduces the project.
---

# Your profile and the project's

They're two different things:

- **My profile** is yours. It lives on this computer, in `~/.necodemicon/me`, and doesn't go to any repository.
- The **project profile** introduces the project to people and to the AI. It goes in the manifest and the team shares it.

You get to both by pressing your photo, at the top right.

## My profile

Your photo, your name, what you do and your GitHub username. With it and your git email you're recognised in each project's team,
and your photo appears in the planner, the notebook and Pocket.

Below it is your activity: your commits in this computer's projects over the last 26 weeks and where you work the most.

## Personal memory

What the AI knows **about you**, and not about a project: how you want to be spoken to, what personality you like, what you
prefer. It reads it at the start of each session, in all your projects.

It has two parts:

- **What you tell it**: how you want to be spoken to, what personality you want it to have, and what you like and don't.
- **The notes**: separate sentences, yours or ones the AI keeps when it discovers something that will last. You can search them,
  correct them and delete them.

Two switches decide what it can do: **read it** and **note down new things**. If you turn off the first, the assistants know
nothing about you.

```bash
neco me                                           # what the AI reads
neco me set style "Brief and to the point."
neco me remember "I prefer pnpm to npm" --kind gustos
neco me forget a1b2
neco me share off                                 # so that the AI doesn't read it
neco me learn off                                 # so that it doesn't note down anything new
```

| `me set` field | What it is |
|---|---|
| `name`, `github`, `headline` | Name, GitHub username and what you do |
| `about` | Who you are |
| `style` | How you want to be spoken to |
| `persona` | What personality you want it to have |
| `likes` | What you like and don't |

:::note[Where it reaches and where it doesn't]
The assistants in your projects read it, on your computer. The [remote connections](mcp-necodemicon.md) (ChatGPT, Claude or Gemini
on the web) never see it, and neither does the rest of the team.
:::

## Passwords

A vault for your **personal** logins: email, the bank, a forum. They're not the [project's secrets](secretos.md), which are used by
the services and the scripts.

1. Choose a **master password** of at least 10 characters. A sentence of four or five words is long and easy to remember.
2. Save logins with username, password, website, notes and tags, or import them from Chrome, Edge, Firefox or Bitwarden with a
   CSV.
3. Copy them when you need them. It can also generate two-step verification codes.

It warns you about the ones that are easy to guess or repeated, and creates new passwords.

:::warning[If you forget the master password, it can't be recovered]
It isn't stored anywhere, so nobody can open the vault without it. **Download an encrypted copy** now and then and keep it off the
computer.
:::

**How they're protected**: everything is encrypted in `~/.necodemicon/me/vault.json` with AES-256-GCM, and the key comes from your
master password with scrypt. The vault locks itself after a few minutes without use and when Necodemicon closes. It isn't in the MCP
or in the command line: **the AI can't read it**.

## The project profile

Image, name, tagline, description, website, repository, licence, technologies, links and [team](equipo.md). The AI reads it to know
what the project is about, so it's worth completing. The page says what's missing and suggests the technologies it has found in your
apps.

```bash
neco profile
neco profile set name "Workshop 3"
neco profile set description "Custom-made furniture, to order"
neco profile set tagline "The workshop's online shop"
neco profile set website https://workshop3.example
```

It's saved in `manifest/profile.yaml`:

```yaml title="manifest/profile.yaml"
tagline: The workshop's online shop
website: https://workshop3.example
repository: https://github.com/org/shop   # if you don't set it, git's remote is used
license: MIT
stack: [TypeScript, React, PostgreSQL]
links:
  - { label: Design in Penpot, url: https://design.penpot.app/… }
team:
  - { name: Ana Ruiz, role: Frontend, github: anaruiz }
```
