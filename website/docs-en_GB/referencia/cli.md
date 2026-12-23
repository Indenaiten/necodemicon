---
title: neco commands
description: Everything you can do from the terminal, by topic.
---

# neco commands

```bash
neco <command> [options]
neco help                     # the full list, in the terminal
neco help memory              # just one command
```

`neco` on its own opens the dashboard. Inside a project, that project's; outside, the one for all of them. The commands work from any subfolder: `neco` looks for the project upwards from where you are.

| Option | For |
|---|---|
| `--json` | Output in JSON, in the commands that support it |
| `-h, --help` · `--version` | Help and version |

Messages come out in the [language](../guias/consola-web.md#language) in your settings. To change it for one command, the `NECO_LANG` variable (`es_ES` or `en_GB`).

## Opening Necodemicon

| Command | What it does |
|---|---|
| `dashboard [--port P] [--no-open]` | The [dashboard](../guias/consola-web.md) for all the projects, on port 4666 |
| `start [folder] [--port P] [--no-open]` | Just one project's, on 4667 or the next free one |
| `code [--no-open]` | [VS Code](../guias/terminal.md#vs-code) in the browser for the project |
| `planner [command]` | The [planner](../guias/planner.md); without a command it opens the board. `neco planner help` lists its own |
| `projects [list \| clean \| forget <folder>]` | The projects on this computer |
| `update [--check] [--yes]` | Installs the latest version; with `--check` it only looks |
| `version [--changelog] [--limit N]` | The version and what's new in it |

## Creating and summoning

| Command | What it does |
|---|---|
| `init [name] [--folder folder] [--assistants a,b] [--template t] [--memory facts\|karpathy\|graph \| --no-memory] [--docs] [--no-planner] [--no-git]` | Creates the project in its folder or, without a name, in the current one |
| `adopt [folder] [--only a,b] [--keep] [--name N] [--assistants a,b] [--yes] [--dry-run]` | [With the code you already have](../guias/workspaces-repos.md#with-the-code-you-already-have): each project in the folder becomes an app in the workspace |
| `summon <repository> [folder] [--yes] [--no-install]` | [Recreates a whole project](../guias/invocar.md) from its manifest's repository |
| `summon .` | The same in a clone of the manifest. In a project, it completes what it's missing |
| `blueprint` | Which repository each part comes from and what would be lost when recreating it |
| `create [show] <template> <folder> [var=value…] [--from m] [--git] [--neco] [--install] [--force] [--dry-run] [--yes]` | [A new app from a template](../guias/plantillas-apps.md), outside a project too. With nothing, it lists them |

### neco summon

A single verb to summon anything, without remembering each one's command:

| Example | What it summons |
|---|---|
| `summon app api-node` | An app from its template |
| `summon service postgres redis` · `summon service payments --own` | Services from the catalogue, or one of your own in `service/` |
| `summon component data-table src/ui` · `summon snippet debounce src/lib` | A piece from the [catalogue](../guias/catalogo.md) |
| `summon doc rfc "Payments"` · `summon doc "Quick guide"` | A page, from a template or blank |
| `summon note "Ideas"` · `summon ticket "Payment fails" --type bug` · `summon site https://…` | Notebook, planner and Pocket |
| `summon api "Payments"` | A starting OpenAPI specification |
| `summon agent code-reviewer` · `summon prompt review-pr` · `summon skill write-tests` · `summon template fullstack` | Agents, prompts and resources |
| `summon claude` · `summon postgres` · `summon dev` | Also by the direct name of an assistant, a service, a piece, a script or an agent |

`neco summon` with nothing else shows everything that can be summoned.

## The project

| Command | What it does |
|---|---|
| `status` | Summary of the project |
| `install [--dry-run] [--skip-repos] [--keep-edited]` | Generates the [assistants' files](ficheros-generados.md) and downloads the missing apps. It only writes what changes |
| `config` | The [manifest](manifiesto.md) already resolved, in YAML |
| `doctor [--deep]` | Checks the project; with `--deep`, it connects to the MCPs and tests the components |
| `health` | [The state Necodemicon is in](../guias/salud.md) on this computer |
| `paths` | Where each thing is and what is versioned |
| `profile [show] \| set <field> "text"` | The [project's profile](../guias/perfil.md#the-project-profile) |
| `migrate [--dry-run]` | Moves an old project to the current structure |

## You

| Command | What it does |
|---|---|
| `me [show]` | Your [profile](../guias/perfil.md) and your [personal memory](../guias/memoria.md#your-personal-memory) |
| `me set <field> "text"` | Changes a detail |
| `me remember "sentence" [--kind k]` · `me forget <id>` | Notes down or deletes something the AI should know about you |
| `me share on\|off` · `me learn on\|off` | Whether the AI reads it and whether it can note things down |

## The AI

| Command | What it does |
|---|---|
| `assistants [list] \| set a,b \| add <a> \| remove <a> \| default <a>` | The project's [assistants](../guias/asistentes.md) |
| `run <assistant> [--here]` | Opens it in a new terminal or in the current one |
| `agent list` · `agent run <n> [task] [--assistant id] [--issue ID] [--dry-run]` | [Launching an agent](../guias/agentes-prompts.md) |
| `prompt list` · `prompt run <n> [args] [--assistant id] [--dry-run]` | Launching a prompt |
| `activity [--days N] [--assistant id]` · `activity live` · `activity code [--days N]` · `activity on\|off` | [What the assistants do](../guias/actividad.md) and how much code the AI has written |
| `usage [--issue ID] [--since 7d]` | [Tokens and cost](../guias/uso-coste.md) |
| `eval list` · `new <n> --target agent:<a>\|prompt:<p> [--example e]` · `run <n> [--case c] [--assistant id]` · `compare <n>` | [Evaluating agents and prompts](../guias/evaluacion.md) |

## Tickets and pull requests

| Command | What it does |
|---|---|
| `work <TICKET> [instruction] [--assistant id] [--agent n] [--worktree] [--pr] [--no-branch] [--dry-run]` | [Working on a ticket](../guias/ticket-pr.md) with the AI, on its branch |
| `pr <TICKET> [--draft]` · `pr status [TICKET]` | Its pull request |
| `review [TICKET] [--staged] [--base branch] [--assistant id] [--comment-pr]` | [AI review](../guias/revision.md) |
| `session list [--issue ID]` · `session end <id>` | [AI sessions](../guias/sesiones-ia.md) and their ticket |
| `planner import <folder>` | Brings in a Necodemicon 1.x board |

## Resources

Types: `agents`, `skills`, `rules`, `hooks`, `prompts`, `mcps`, `tools` and `components`, in singular or plural.

| Command | What it does |
|---|---|
| `list [type]` | The active [resources](../guias/recursos.md), with their source |
| `add <type> <name> [--from source]` · `remove <type> <name>` | Adding and removing |
| `new <type> <name> [--description D]` | One of your own, in `manifest/resources` |
| `template list \| add <ref> \| remove <ref>` | [Templates](../guias/plantillas-marketplace.md#templates) |
| `marketplace [search] [--kind type] [--refresh]` · `marketplace show <type> <name>` | Searching and viewing |
| `marketplace add\|remove <ref> [--global]` | Where they come from: `builtin`, a path, `github:org/repo` or a git URL |
| `collection [list] \| new "Name" [--description D] \| add <collection> <type> <name>` | [Your own collections](../guias/plantillas-marketplace.md#your-own-collections) |
| `mcp verify [name]` | Checks that [the MCPs](../guias/mcp.md) connect |
| `tools [list] \| info \| goals \| health <n>` · `tools install\|update\|uninstall <n>` · `tools run <n> <goal> [input=value…]` · `tools config <n> [key=value…]` | [Tools](../guias/herramientas.md) |

## Apps and Git

| Command | What it does |
|---|---|
| `repo list` · `repo changes <n>` · `repo remove <n>` | The project's [apps](../guias/workspaces-repos.md) |
| `repo new <name> [--template T] [--folder path] [--var k=v]` | A new app, with its git |
| `repo add <source> [--name N] [--ref R] [--mode clone\|worktree] [--depth D]` · `clone <source>` | One that's already in another repository |
| `git [status]` | [All the repositories](../guias/git.md) of the project and whether they're up to date |
| `git fetch\|pull\|push [repository…]` | On all the ones with a remote, or only on those |
| `scripts [list]` · `scripts run <name> [--app A] [--secrets]` | Each app's [commands](../guias/scripts.md). It returns their exit code |
| `api [list]` · `check [file]` · `new [file] "Title"` · `rename` · `copy` · `remove … --yes` | [OpenAPI specifications](../guias/api.md). `check` fails if there are errors: useful in CI |

## Sharing

| Command | What it does |
|---|---|
| `sync [status] [--no-fetch]` · `sync diff` | Status of the [manifest's repository](../guias/config-sync.md) and what's left to publish |
| `sync setup <remote> [--branch B] [--mode push\|pull-request]` | The first time |
| `sync pull` · `sync publish [-m message]` | Receiving and publishing |
| `sync resolve [--strategy merge\|ours\|theirs] [--continue \| --abort]` | Resolving conflicts |
| `sync save-branches` | Saves each app's current branch in the manifest |
| `remote [list]` | Which repository the planner, the notebook, Pocket, the catalogue and the memory are connected to |
| `remote connect <folder> <repository>` · `--create name [--public]` | Connects one (or downloads it, on the second computer), or creates it on GitHub |
| `remote sync [folder]` · `remote disconnect <folder>` | Commit, pull and push; if there are conflicts, both versions are kept |

## Knowledge

| Command | What it does |
|---|---|
| `notebook [list]` · `search <text>` · `new "Title" [--parent P] [--db]` | [Notebook](../guias/notebook.md) |
| `pocket [list] [text] [--tag T] [--folder F]` · `add <url> [--title T] [--folder F] [--tags a,b] [--notes N]` · `import <file>` · `export [--json]` | [Pocket](../guias/pocket.md) |
| `doc [list]` · `search <text>` · `show <page>` · `new "Title" [--in folder] [--template T]` | The [documentation's](../guias/documentacion.md) pages |
| `docs list` · `docs start\|build [folder] [--port 3000]` · `docs init` · `docs move` | All the documentation sets and their websites |
| `decide "title" ["decision"] [--why C] [--repos a,b] [--supersedes id]` · `decide list` | [Decisions](../guias/decisiones.md) |
| `media [list] [text] [--kind image\|video\|audio\|diagram\|doc]` · `diagram new "Name" [--in folder]` | [Media](../guias/medios.md) |
| `catalog [text] [--kind K]` · `show` · `use <piece> [folder]` · `new` · `save <name> --files a,b` · `release <piece> --notes "…" [--minor \| --major]` · `uses` · `update [piece]` · `doc <template> "Title"` | [Catalogue](../guias/catalogo.md) of pieces |

### Memory

| Command | What it does |
|---|---|
| `memory [list]` · `memory status` · `memory systems` | The project's [memory](../guias/memoria.md), its status and the types there are |
| `memory add facts\|karpathy\|graph` · `memory remove` | Creating it and turning it off (the files are kept) |
| `memory search <text>` · `memory lint` | Searching and checking |
| `memory now` | Where we left off |
| `memory note "text" [--title T] [--type usuario\|feedback\|proyecto\|referencia] [--why P]` | Noting something down |
| `memory ingest <file>` | Adding a document to the Wiki |
| `memory log` · `memory commit "message"` | Its history |
| `memory convert` | Moves one of [a type no longer used](../guias/memoria.md#if-your-project-used-another-type) to the Memory |

## Services, technologies and secrets

| Command | What it does |
|---|---|
| `service catalog \| list` · `logs [service] [--follow]` | [Services](../guias/servicios.md) |
| `service up\|add\|stop\|down\|remove <service…> [--private \| --global]` | Adding, starting, stopping and removing |
| `service install` · `service share\|unshare <service…>` | The shared ones you're missing, and going from private to shared |
| `service new <name> [--from service] [--dockerfile]` | One of your own, in `service/<name>/` |
| `runtimes [list]` · `versions <tech>` · `install\|uninstall node@22` | [Technologies](../guias/tecnologias.md): Node, Java, Python… |
| `runtimes use java@temurin-21 [--app folder \| --global]` · `unuse java` · `setup` | Setting the version for the project, an app or the computer |
| `secrets list \| set NAME [value] [--description D] \| rm NAME [--global]` | [Secrets](../guias/secretos.md). Without a value, it asks for it without showing it |
| `secrets exec [--only A,B] -- <command>` | Runs something with the secrets in the environment |
| `secrets where` · `secrets use <store> [--migrate]` | Where they're kept |
| `secrets scan [--staged] [files]` · `secrets protect` | Keeping them out of git |

## The Necodemicon MCP

| Command | What it does |
|---|---|
| `mcp serve [--read-only] [--no-planner] [--dir folder]` | [The MCP](../guias/mcp-necodemicon.md) for the assistants and other apps |
| `mcp log [text] [--tool T] [--client C] [--errors] [--limit N]` · `mcp log --clear [--before YYYY-MM-DD]` | The log of calls |
| `mcp remote [status]` · `on [--write] [--port N] [--url https://…]` · `off` · `serve` | Access from ChatGPT, Claude or Gemini |
| `mcp remote approve\|reject <CODE> [--write]` · `mcp remote token "name" [--write]` | Connections and tokens |
