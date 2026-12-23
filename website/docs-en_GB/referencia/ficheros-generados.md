---
title: Generated files
description: What Necodemicon writes in workspace/ so that each assistant works in its own way.
---

# Generated files

From the manifest, Necodemicon writes in `workspace/` what each assistant expects to find. That's what `neco install` does, and the dashboard by itself every time you change something.

A project with OpenCode, Claude Code, Codex and Gemini, the `basic` template and the `context7` MCP:

```text
workspace/
├── AGENTS.md                      apps, rules, memory and tools (shared by all)
├── CLAUDE.md                      @AGENTS.md
├── GEMINI.md                      @./AGENTS.md
├── .mcp.json                      Claude Code's MCPs
├── opencode.json                  OpenCode's MCPs and permissions
├── .neco-generated.json           what has been generated, to know what has changed
├── .claude/
│   ├── settings.json              hooks, permissions and access to the memory
│   ├── skills/                    conventional-commits, memory-hechos, necodemicon
│   └── commands/                  hechos-remember, hechos-handoff
├── .opencode/
│   ├── plugins/neco-hooks.js
│   ├── skills/
│   └── commands/
├── .codex/
│   ├── config.toml                Codex's MCPs and permissions
│   └── hooks.json
├── .agents/skills/                Codex's skills, and its prompts as prompt-<name>
├── .gemini/
│   ├── settings.json              Gemini's MCPs and hooks
│   ├── skills/
│   └── commands/
├── .memory/hechos  →  .necodemicon/memory/hechos      a link
└── web/  api/ …                   the apps, each with its git
```

What is generated for each assistant is in [Assistants](../guias/asistentes.md#what-each-one-gets).

## What AGENTS.md contains

It's the shared file: some assistants read it directly and others import it from their own. It has, in this order:

1. The **apps** and where they are.
2. The **rules**, each with its title.
3. The **memory**: where it is and how to use it.
4. The **tools**, the services, the catalogue and the tickets, if there are any.

These texts are written in Spanish, whatever your language, because the whole team shares them.

## Seeing it before and after

```bash
neco install --dry-run       # what would change, without writing anything
neco install                 # “3 new · 2 updated · 9 unchanged · 1 deleted”
```

In the dashboard, **Settings → Generated files** lists them with their content.

:::caution[Don't edit them by hand]
The next installation overwrites them and deletes the ones that no longer apply. Change the manifest or the resources. If you've touched one anyway, Settings warns you, and `neco install --keep-edited` respects it.
:::

They don't go in git: they're generated again on any computer from the manifest.
