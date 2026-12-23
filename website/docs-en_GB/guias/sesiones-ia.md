---
title: AI sessions and tickets
description: Work on a ticket with an assistant and leave the session's trail on the ticket.
---

# AI sessions and tickets

A **session** is an assistant working on a [planner](planner.md) ticket. Necodemicon links it to the ticket from start to finish.

```bash
neco work SHOP-12
neco work SHOP-12 "start with the tests" --assistant opencode --agent architect
```

## What happens

**At the start**

1. The ticket moves to **in progress** (if it was to do).
2. A comment is added to the ticket with the assistant, the agent, the instruction and **the command to resume** the session (Claude Code and OpenCode).
3. The assistant starts in `workspace` with the ticket as its first message and the variables `NECO_ISSUE`, `NECO_SESSION` and `NECO_AGENT`.

**During**

With the [Necodemicon MCP](mcp-necodemicon.md), the AI reads the ticket, ticks off its checklist and comments. Everything is signed with its name.

**When the assistant closes**

A **work done** entry is recorded on the ticket with the duration, the exit code and the **commits** made during the session (in the project and in its apps).

## From the planner and the dashboard

- In the **planner**, the **Work with AI** button on each ticket.
- In the **dashboard**, **Office → Work on a ticket**. It opens in the integrated terminal.
- **Activity → Sessions** lists them all, with search and filters, and **Continue** picks one up again. You can see them from the inside in the [Office](actividad.md#seeing-what-its-doing).

## Commands

| Command | Description |
|---|---|
| `work <TICKET> [instruction] [--assistant id] [--agent n] [--worktree] [--pr] [--no-branch] [--dry-run]` | Opens the session on the [ticket's branch](ticket-pr.md); with `--dry-run` it only shows the command |
| `agent run <agent> [task] --issue <TICKET>` | The same, starting from the agent |
| `session list [--issue ID]` | Sessions (the last 50) |
| `session end <id> [--code N]` | Closes by hand a session that was left open |

When it closes, the ticket's comment also includes the session's [tokens and cost](uso-coste.md).

The logs are in `.necodemicon/sessions/` (they aren't versioned; what matters stays on the ticket).

## Resuming

| Assistant | How |
|---|---|
| Claude Code | `claude --resume <uuid>` (Necodemicon sets the id with `--session-id`) |
| OpenCode | `opencode --session ses_…` |
| Codex, Gemini, Copilot | Their own history commands; the ticket keeps the rest |
