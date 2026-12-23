---
title: Creating and summoning projects
description: Create a project, set up your team's whole one from its repository and summon ready-made pieces, such as a starter app or a PostgreSQL.
---

# Creating and summoning projects

**Create** makes something new. **Summon** brings something that already exists, set up and ready. It works for a whole project and for each
of its pieces.

## Getting a project that already exists

Someone on the team already has it running and has [published](config-sync.md) it. On your computer all you need is the address
of its **manifest**:

```bash
neco summon org/shop-manifest
```

Or in the dashboard: **Summon**, on the projects screen. A git address (`https://…`, `git@…`) or a GitHub `org/repo` will
do.

It's set up in this order:

1. The manifest is cloned into `manifest/`.
2. The root's code and each app are cloned, from their repository and on their branch.
3. The planner, the notebook, Pocket, the catalogue and the memory are connected, if the team has them published.
4. The assistants' configuration is generated.
5. The secrets check on each commit is turned on.
6. You're shown **what's missing on this computer**, to install it with one click.

```
Missing on this computer
  • Docker                 Containers. The project's services start with it…
  • Node.js 22             The project asks for it (manifest)
  • OpenCode               An assistant the project uses
  • postgres               A shared service of the project (Docker)
  • GITHUB_TOKEN           A secret used by github: neco secrets set GITHUB_TOKEN

Install Docker, Node.js 22, OpenCode, postgres now? [Y/n]
```

Programs, technologies, assistants and services are installed if you say yes. **Secrets** don't travel: ask
whoever has them and save them in [Secrets](secretos.md). With [SOPS](secretos.md#with-sops--age-as-a-team) they do travel, encrypted in
the repository.

| Option | What it does |
|---|---|
| `neco summon <repository> <folder>` | Sets it up in that folder |
| `--no-install` | Installs nothing: only says what's missing |
| `--yes` | Installs what's missing without asking |

### From a clone of the manifest

If you'd rather clone it yourself, do it in an empty folder and summon inside:

```bash
git clone git@github.com:org/shop-manifest.git shop
cd shop
neco summon .
```

The clone moves to `manifest/` and the rest is set up around it.

:::caution[Only repositories you trust]
A project's configuration can launch commands when you open an assistant (hooks and MCPs). Treat it like
any code you're going to run.
:::

## Completing a project

Inside a project, `neco summon .` gets whatever it's missing: an app someone else added, the notebook somebody
connected yesterday. You can repeat it as many times as you like, because it only does what's missing and **never overwrites what you already have**.

In the dashboard it's **Settings → Share → Get what's missing**.

## Could yours be recreated?

```bash
neco blueprint
```

```
  ✔ Manifest             git@github.com:org/shop-manifest.git
  ✔ Project root         git@github.com:org/shop.git
  ✖ Planner              unpublished  It's only on this computer
  ✖ App api              unpublished  Its code is only on this computer

On another computer: neco summon git@github.com:org/shop-manifest.git
```

It says which repository each part comes from and what would be lost. It's the same list as **Settings → Share**, where each row
has its button to publish it.

## Creating a new one

In the dashboard, **New project** asks where it comes from:

- **From scratch**, in a new folder.
- **With code I already have**: it shows the projects in the folder. Each one becomes an app in `workspace/`, with
  its git, or stays where it is. From the terminal, [`neco adopt`](workspaces-repos.md#with-the-code-you-already-have).
- **Cloning a repository**.
- **From an app template**, with code that already runs. See [App templates](plantillas-apps.md).
- **From a 1.x board**: copies the tickets and sprints of the old Necodemicon.

Then you choose the assistants, what it comes with (planner, documentation, git), the memory and a starting point with agents and
rules. Everything can be changed later.

```bash
neco init shop                                    # the shop folder, with the recommended options
neco init                                         # in the current folder
neco init shop --assistants claude,codex --template fullstack --docs
neco init -i                                      # asking about each thing
```

| Option | What it does |
|---|---|
| `--folder <folder>` | A folder other than the name's |
| `--assistants a,b` | Which assistants. All of them: `neco assistants list` |
| `--template basic,fullstack` | Resource templates |
| `--memory facts\|karpathy\|graph` · `--no-memory` | Which [memory](memoria.md) |
| `--docs` | With documentation in `docs/` |
| `--no-planner` · `--no-git` | Without planner or without git |

## Summoning pieces

The **Summon** button in the bar at the top searches everything that's already made: starter apps, services, components,
document templates, agents, skills, rules, MCPs… You choose and it appears in the project.

```bash
neco summon                                  # everything that can be summoned
neco summon app api-node                     # an app, with its git
neco summon service postgres redis           # services with Docker
neco summon component data-table src/ui      # a piece from the catalogue
neco summon doc rfc "Card payments"          # a document from its template
neco summon ticket "Payment fails" --type bug
neco summon agent code-reviewer              # opens the assistant with that agent
```

The name on its own will do too: `neco summon postgres`, `neco summon claude` or `neco summon dev`, if it's one of the
project's scripts.
