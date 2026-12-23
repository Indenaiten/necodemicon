---
title: Decision log
description: What was decided and why, so that neither the team nor the AI suggests again what was ruled out.
---

# Decision log

Each important decision is kept in a file, with its context, what was decided and its consequences. It's what's known as an **ADR**. The assistants check them before suggesting changes.

They go in `docs/decisions/NNNN-title.md`, next to the documentation and in its git. Each one has a status: `propuesta` (proposed), `vigente` (in force), `sustituida` (superseded) or `descartada` (discarded).

## Noting one down

From the dashboard, in **Memory → Decisions → New decision**. From the terminal:

```bash
neco decide "Use Vite" "We migrate from webpack to Vite" --why "Builds take 4 minutes" --repos web
neco decide "Use Rspack" "…" --supersedes 0001     # 0001 becomes superseded
neco decide list
```

The AI can do it too, with `decision_add` from the [Necodemicon MCP](mcp-necodemicon.md). Ask it to when you agree on something: “note down this decision”.

## Changing your mind

Don't edit the old one: **Replace** creates a new one linked to it. The previous one stays in the history, under *No longer apply*, and that way it's clear why it changed.

## With any memory

Decisions are separate from the project's [memory](memoria.md): they're kept the same whatever its type, and also if it has none.
