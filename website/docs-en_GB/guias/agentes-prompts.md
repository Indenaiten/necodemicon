---
title: Launching agents and prompts
description: Launch an agent or a prompt with the assistant you choose.
---

# Launching agents and prompts

The project's agents and prompts can be launched directly, without remembering each assistant's syntax.

```bash
neco agent list
neco agent run architect "review the checkout design" --assistant claude
neco prompt list
neco prompt run review-pr --assistant opencode
neco agent run architect --dry-run        # shows the command without running it
```

`--assistant` is optional: by default it uses the project's default assistant. `prompt list` includes the memory's prompts (for example `hechos-handoff` or `wiki-ingest`).

## How it translates

| Assistant | Agent | Prompt |
|---|---|---|
| Claude Code | `claude --agent a "task"` | `claude "/name args"` |
| OpenCode | `opencode --prompt "Use the «a» agent…"` | `--prompt` with the instructions from `.opencode/commands/` |
| Codex CLI | first message | the `prompt-name` skill |
| Gemini CLI | `gemini -i "…"` | `gemini -i "/name args"` |
| GitHub Copilot | `copilot --agent a -i "task"` | `-i` with `.github/prompts/name.prompt.md` |
| Grok Build | first message | first message with `.grok/skills/prompt-name/SKILL.md` |

## From the dashboard

In **Resources → Agents** and **Resources → Prompts**, **Launch** asks which assistant to use and what it has to do, and opens it in the [integrated terminal](terminal.md). The assistant you choose is remembered.

To work on a ticket, use [AI sessions](sesiones-ia.md).
