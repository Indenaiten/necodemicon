---
title: Agent permissions
description: What the assistants can do without asking you, with a profile and a few rules that apply to all of them.
---

# Agent permissions

You say once what the assistants can do and Necodemicon translates it into each one's format. In the dashboard it's in **Assistants → Permissions**; in the manifest it looks like this:

```yaml
# manifest/manifest.yaml
permissions:
  profile: standard          # strict | standard | open
  allow: [shell:npm test, shell:git status]
  deny: [shell:rm -rf, web, mcp:github]
```

## Profiles

| Profile | In the dashboard | What it does |
|---|---|---|
| `strict` | Careful | Asks before running, editing or going to the web |
| `standard` | Normal | Each assistant's own behaviour (the default) |
| `open` | No questions | Edits and runs without asking for permission. Only in isolated environments |

## Rules

`tool[:pattern]`, where the tool is `shell`, `edit`, `read`, `web` or `mcp`. `deny` always wins over `allow`.

## How it translates

| | Claude Code | OpenCode | Codex CLI | Gemini CLI | Copilot | Grok Build |
|---|---|---|---|---|---|---|
| Where | `.claude/settings.json` (`permissions`) | `opencode.json` (`permission`) | `.codex/config.toml` | `.gemini/settings.json` (`tools`) | arguments when launching it | `.grok/config.toml` (`[permission]`) |
| `shell:npm test` | `Bash(npm test:*)` | `bash: {"npm test*": allow}` | — | `run_shell_command(npm test)` | `--allow-tool 'shell(npm test)'` | `Bash(npm test*)` |
| `web` | `WebFetch`, `WebSearch` | `webfetch` | `network_access` | `web_fetch`, `google_web_search` | — | `WebFetch`, `WebSearch` |
| `mcp:github` | `mcp__github` | `github_*` | — | `mcp.excluded` | `--deny-tool github` | `MCPTool(github__*)` |
| profile | `ask` / `defaultMode` | `ask` / `allow` | `approval_policy`, `sandbox_mode` | `tools.allowed` | `--allow-all-tools` | `ask` / `permission_mode` |

Whatever an assistant can't express is reported by `neco install` (Codex, for example, only understands the profile). Grok Build, moreover, never reads the `.env` files or Necodemicon's secrets, just like Claude Code.

## Per agent

In an agent's frontmatter:

```markdown
---
name: docs-writer
permissions: { profile: strict, deny: [shell] }
---
```

Claude Code turns it into `permissionMode` and `disallowedTools`; OpenCode, into the agent's `permission`.

The rules that prevent reading the secrets (`.env`, `~/.necodemicon/secrets`) are always added.
