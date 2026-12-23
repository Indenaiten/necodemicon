---
title: Tools (scripts)
description: Scripts with an installer, a health check and goals that the team and the assistants can run.
---

# Tools (scripts)

A tool is a script or program the team declares once, with its **life cycle** (check, install, update, uninstall), a **health check** and **goals**: named actions with inputs. They're one more type of resource (`tools`), so they come from the marketplace, from templates or from `manifest/resources/tools/<name>/`.

To launch the commands your apps already have (`npm run dev`, `make test`…) there's nothing to declare: they're in [Scripts](scripts.md). To install programs such as Git or Docker, [Services](servicios.md#programs).

## Basic use

```bash
neco add tool git-stats
neco tools                          # status, health and scope
neco tools info git-stats           # descriptor, commands and goals
neco tools goals git-stats
neco tools run git-stats summary days=7
```

`neco tools` shows for each tool:

| Column | Values |
|---|---|
| Status | `INSTALLED` / `MISSING` |
| Health | `HEALTHY` / `UNHEALTHY` |
| Scope | `WORKSPACE` (in the project) / `GLOBAL` (once per computer) |

## Life cycle

```bash
neco tools install ripgrep
neco tools update ripgrep
neco tools uninstall ripgrep
neco tools health ripgrep
```

:::warning[You run the installers]
`neco install` **never** runs tool installers. Installing, updating or uninstalling is always an explicit action (`neco tools install …` or the dashboard's button, which shows the exact command and asks for confirmation).
:::

## Configuration

The descriptor's default values can be overridden per project:

```bash
neco tools config git-stats                 # see
neco tools config git-stats repos=app,api   # change
```

They're saved in the manifest in map format:

```yaml
tools:
  git-stats: { repos: app,api }
  context-size: {}
```

## Tools in the built-in marketplace

| Tool | Scope | Goals |
|---|---|---|
| `context-size` | workspace | Approximate tokens of the context neco generates for each assistant |
| `git-stats` | workspace | `summary` (commits, authors and files per repo), `authors` (ranking) |
| `ripgrep` | global | `search` (looks for a pattern). Installed with winget, brew or apt |

## Use by the assistants

`neco install` adds to `AGENTS.md` a **project tools** section with each tool, its goals and the command to run them (`neco tools run <tool> <goal> input=value`). That way the assistant can use them on its own. It works from any of the project's folders, including the assistants'.

It needs `neco` to be in the `PATH` (`npm link`). In the [integrated terminal](terminal.md) it always is.

## Creating a tool

```bash
neco new tool report
```

It creates `manifest/resources/tools/report/tool.yaml`. The full format:

```yaml
description: Code search
version: 14.x
scope: global                 # global | workspace
check: rg --version           # exit 0 => INSTALLED (without check, necodemicon's own record is used)
install:                      # text, or { windows: …, posix: … }
  windows: winget install --id BurntSushi.ripgrep.MSVC -e
  posix: brew install ripgrep
update: …
uninstall: …
health: rg --version          # exit 0 => HEALTHY
config: { repos: all }        # default values
goals:
  - name: search
    description: Looks for a pattern
    inputs:
      - { name: pattern, required: true }
      - { name: path, default: repos, enum: [repos, .] }
    run: rg -n {{input.pattern}} {{input.path}}
```

### Variables

| Variable | Value |
|---|---|
| `{{toolDir}}` | The tool's folder |
| `{{root}}` | The project's root |
| `{{runtime}}` | The assistants' folder (`workspace/`) |
| `{{config.X}}` | Configuration value `X` |
| `{{input.X}}` | The goal's input `X` |

They're substituted **already quoted** for the shell: don't put them in quotes. They're also in the process's environment: `NECO_TOOL_DIR`, `NECO_ROOT`, `NECO_RUNTIME`, `NECO_WORKSPACE`, `NECO_TOOL`, `NECO_CONFIG_<X>`, `NECO_INPUT_<X>`. For values that come from outside, reading them from the environment inside the script is the safest option.

### Where it runs

- `workspace` scope: in the workspace's folder. The installation record is in `.necodemicon/cache/tools-root.json`.
- `global` scope: in the tool's folder. The record is in `~/.necodemicon/tools.json` (change the folder with `NECO_HOME`).

Inputs are validated before running: required ones, `enum` values and unknown inputs.

## In the dashboard

**Resources → Tools** shows status, health and scope. Each row's **⋯** menu lets you install, update, uninstall, check the health, see details and edit the configuration. **Goals** opens a form with the inputs and shows the output live.
