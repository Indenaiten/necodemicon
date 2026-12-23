---
title: Assistants
description: Install OpenCode, Claude Code, Codex, Gemini, Copilot or Grok, choose which ones the project uses, open them and what each one gets.
---

# Assistants

Necodemicon isn't another AI: it prepares the project for the one you use. It works with six assistants, and you can have
several active at once: they all see the same rules, the same memory and the same tickets.

| Assistant | Who makes it | With which account |
|---|---|---|
| **OpenCode** (the default) | Open source | Any model's, including one on your computer |
| **Claude Code** | Anthropic | Claude, or an API key |
| **Codex CLI** | OpenAI | ChatGPT, or an API key |
| **Gemini CLI** | Google | An AI Studio key |
| **GitHub Copilot** (terminal and VS Code) | GitHub | Copilot |
| **Grok Build** (includes the old Cursor CLI) | xAI | Grok, or an API key |

## Installing them

In the dashboard, **AI → Assistants → Install**. They're installed for the whole computer with their official npm package;
Grok Build, with xAI's installer. You can see what it's doing in a panel: if you close it, it keeps going, and it opens again
from **Running**, in the header.

When it finishes, **Connect account** opens its sign-in. Each assistant keeps your accounts and keys; Necodemicon doesn't see
them.

## Choosing the project's

```bash
neco assistants                       # which ones are active and which are installed
neco assistants set claude,gemini     # replaces the list
neco assistants add codex
neco assistants remove opencode
neco assistants default claude        # the one always suggested
```

New projects start with **OpenCode** and **Claude Code**. In the dashboard, the others are on the same page, with **Use in the
project**; **Use by default** and **Stop using it here** are in each one's menu. When you remove one, the files Necodemicon had
written for it are deleted; the program stays installed.

## Opening them

On the **Assistants** page or on the project's home, **Open** launches it in the [dashboard's terminal](terminal.md), or in
another window if you prefer. From the terminal:

```bash
neco run claude            # in a new terminal
neco run gemini --here     # in the current terminal
```

It opens in `workspace/`, where its files and your apps are. While it works, you can see it in the
[Office](actividad.md#office).

### OpenCode chat

**Assistants → OpenCode chat** opens OpenCode's own website inside the dashboard, with the project's agents, skills and
connections. It can only be opened on the computer where Necodemicon is.

## What they can do on their own

In **Assistants → Permissions** you choose a profile for all of them (**Careful**, **Normal** or **No questions**) and what you
always allow or forbid. See [Permissions](permisos.md).

## What each one gets

It all comes from the same place, the project's manifest, written the way each one expects it:

| | Claude Code | OpenCode | Codex CLI | Gemini CLI | GitHub Copilot | Grok Build |
|---|---|---|---|---|---|---|
| Rules and memory | `CLAUDE.md`, which imports `AGENTS.md` | `AGENTS.md` | `AGENTS.md` | `GEMINI.md`, which imports `AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| Agents | `.claude/agents/` | `.opencode/agents/` | `.codex/agents/*.toml` | `.gemini/agents/` | `.github/agents/` | `.grok/agents/` |
| Skills | `.claude/skills/` | `.opencode/skills/` | `.agents/skills/` | `.gemini/skills/` | `.github/skills/` | `.grok/skills/` |
| Prompts | `.claude/commands/` | `.opencode/commands/` | `prompt-<name>` skills | `.gemini/commands/` | `.github/prompts/` | `prompt-<name>` skills |
| MCP | `.mcp.json` | `opencode.json` | `.codex/config.toml` | `.gemini/settings.json` | `.vscode/mcp.json` and `.copilot/mcp-config.json` | `.grok/config.toml` |
| Hooks | `.claude/settings.json` | `.opencode/plugins/` | `.codex/hooks.json` | `.gemini/settings.json` | `.github/hooks/` | `.grok/hooks/` |

If two assistants read the same skills folder, they're written only once. The full list is in
[Generated files](../referencia/ficheros-generados.md).

## The first time

Some ask for permission before using what a project brings. It's only once per folder:

| Assistant | What it asks for |
|---|---|
| **Claude Code**, **GitHub Copilot** | Trust the folder |
| **Codex CLI** | Trust the folder and accept the hooks: type `/hooks` and review them |
| **Grok Build** | Trust the folder and the hooks (`/hooks-trust`) |

Until you accept the hooks, the assistant works, but it doesn't show up in [Activity](actividad.md) or in the Office.

## Details of each one

- **OpenCode**: version 2 is installed. The hooks are a plugin that also works with version 1.
- **Codex CLI**: it has no project commands, so each prompt is a `prompt-<name>` skill.
- **Gemini CLI**: you sign in with an AI Studio key (`GEMINI_API_KEY`).
- **GitHub Copilot**: open it from Necodemicon or with `neco run copilot`, which passes it the MCP connections and the
  permissions. VS Code reads them from `.vscode/mcp.json` when you open `workspace/`.
- **Grok Build**: it's updated with `grok update`. xAI doesn't document how to uninstall it, so Necodemicon doesn't offer it.

## The ones no longer here

Qwen Code, Kilo Code, Kiro, Kimi Code, Mistral Vibe, Muse Code and OpenHarness have been retired so that the six that remain
get better care: almost all of them lacked the project's connections, hooks or permissions.

If your project had any of them, Necodemicon ignores it and removes what it had generated for it. **It doesn't uninstall it**:
you can still open it yourself in `workspace/`, and almost all of them read `AGENTS.md`.

Those brands' models (Qwen, Kimi, Mistral, GLM…) can be used in **OpenCode**, by connecting their account.
