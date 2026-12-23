---
title: Health
description: What state the project and Necodemicon are in, what's failing and how to fix each thing.
---

# Health

The **Health** page checks that everything needed is in its place. Each warning says **how to fix it**, and many
have a button that does it.

There are two tabs:

| | What it looks at | In the terminal |
|---|---|---|
| **This project** | What the project needs to work here | `neco doctor` |
| **Necodemicon** | The program and this computer | `neco health` |

## This project

- The generated configuration: whether it's up to date with the manifest and whether someone has changed a file by hand.
- The assistants, programs, technologies and services it uses that aren't here.
- The secrets that are missing, and whether commits are checked.
- The memory: errors, or sources waiting to be added.
- The planner, the worktrees of finished tickets and the evaluations that fail.
- The folder structure: if it's a previous version's, a button updates it.

**Thorough check** also does what takes time: it connects to each MCP and runs the components' tests.

```bash
neco doctor
neco doctor --deep
```

```
This computer
  ✔ Node 22.21.1
  ✔ git available
Generated configuration
  ! There are changes not applied to the assistants: 4 files  → neco install
Secrets
  ✔ Secrets pre-commit installed
```

## Necodemicon

The version, the programs it depends on, the installed assistants, where your data is and how much it takes up, and how
each project on the list is. At the end, the **recent failures** of Necodemicon itself, if there have been any.

**Copy the report** leaves the versions and the problems on the clipboard, **without paths or names of your projects**.
Paste it if you open an issue.

## What it uses

Open and idle, the dashboard uses about 60 MB of memory and no processor at all. The pages that refresh by themselves
(Services, Office) only do so while you're looking at them.

On disk, the logs grow, and they're trimmed by themselves:

| What | How much is kept |
|---|---|
| The assistants' activity | 60 days |
| Calls to the MCP | 6 months |
| Trash of resources and pages | 90 days |

Docker's space can be seen and cleaned in **Services → Docker**.

Can't see what's happening to you? Look at [Common problems](../problemas.md).
