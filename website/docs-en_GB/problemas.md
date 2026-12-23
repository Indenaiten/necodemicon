---
title: Troubleshooting
description: What usually goes wrong and how to fix it.
---

# Troubleshooting

First of all, open **Health** (on the projects screen) or run `neco health` and, inside a project, `neco doctor`. They tell you what's wrong and how to fix it. See [Health](guias/salud.md).

## Getting started

### “neco: command not found” or it isn't recognised

The folder where the installer put it isn't in that terminal's `PATH`. Open it again; if nothing changes, repeat the [installation](instalacion.mdx). Inside the dashboard's terminal, `neco` always works.

### “There's no neco project here”

You're outside the project. `neco` looks for it upwards from the current folder. Go into it, or create one with `neco init`.

### The port is taken

`neco dashboard` uses 4666. If there's already a Necodemicon open, use that one. For another port: `neco dashboard --port 4700`.

### Necodemicon asks me to move folders

The project is from an earlier version: with everything inside `.necodemicon/`, or with the apps in `workspace/main/`. Press **Update** in **Health**, or see what it would move with `neco migrate --dry-run` and do it with `neco migrate`. It doesn't delete anything.

Each assistant keeps its conversations by folder, so you won't be able to continue the earlier ones. The memory, the tickets and their sessions are kept.

## AI

### The assistant can't see the changes

Most of them only read their configuration when they open: close it and launch it again. If you've edited the manifest by hand, run `neco install` first.

### A resource can't be found

Check its name with `neco marketplace <text>` and that its collection is in `marketplace:`. If it comes from a repository, `neco marketplace --refresh` downloads it again.

### The hooks don't run

Some assistants ask you to accept them the first time they open the project: in Codex, type `/hooks`; in Grok Build, `/hooks-trust`; in Claude Code and GitHub Copilot, say yes when they ask whether you trust the folder.

### An MCP shows an error

`neco mcp verify <name>` gives the detail. With the ones that run on your computer, it's usually the program that's missing (`npx`, `uvx`…) or a [secret](guias/secretos.md); with remote ones, the address or the account (`AUTH`).

### “That assistant (or that memory) is no longer used”

Necodemicon works with six [assistants](guias/asistentes.md#the-ones-no-longer-here) and three [types of memory](guias/memoria.md#if-your-project-used-another-type). The retired ones are ignored, without uninstalling or deleting anything. The memory is moved to the new one with a button or with `neco memory convert`.

### The memory doesn't show up

`neco install` creates the `.memory/<name>` link the assistants read. On Windows it doesn't need administrator permissions.

## Terminal and VS Code

### “Basic mode (no PTY)”

`@lydell/node-pty` couldn't be installed. Reinstall Necodemicon and see whether it gives an error. Meanwhile, open the assistants in a system terminal (**Settings for this computer → Where assistants open → Another window**).

### From my phone, the terminal is empty

It happens if you come in through a proxy that doesn't let WebSockets through, or if `--allowed-origin` is missing. It's explained in [Getting in from another device](guias/otro-dispositivo.md).

## Services

### A service won't start

Look at its **Logs**. The most common cause is a port that's taken: the card says by whom. To use another one, copy it to `service/` (**⋯ → Copy to service/ to change it**) and change it in the compose file.

### “Docker isn't running”

Open Docker Desktop and wait for it to finish starting. On Linux, `sudo systemctl start docker`; if it only works with `sudo`, log out and back in.

## Sharing

### “Invalid YAML in the manifest”

It has conflict markers from an unfinished merge. Resolve it in **Settings → Share**, or edit the file and run `neco sync resolve --continue` (`--abort` leaves it as it was).

### `sync publish` rejected

The repository has changes you don't: `neco sync pull`, or `neco sync resolve` if you've both changed things, and publish again.

### A “(conflicto …)” file appears

Two computers changed the same note, bookmark or ticket. Both versions are kept: combine what you want to keep and delete the one left over.

## How much it uses

Open and idle, the dashboard uses about 60 MB of memory and no processor: there are no background tasks, and the pages that refresh themselves (Services, Office) do so while you're looking at them.

On disk, only the project's logs grow, and they trim themselves when you open it:

| What | Where | How long it's kept |
|---|---|---|
| The assistants' activity | `.necodemicon/logs/activity/` | 60 days |
| Calls to the MCP | `.necodemicon/logs/mcp/` | 6 months |
| Bin (deleted resources and pages) | `.necodemicon/cache/papelera/` | 90 days |

Docker's space is shown and cleaned up in **Services → Docker**. `neco paths` shows where everything else is.
