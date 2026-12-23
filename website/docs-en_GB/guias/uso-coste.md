---
title: AI usage and cost
description: Tokens and cost of each session, by ticket, assistant and day.
---

# AI usage and cost

When a `neco work` session closes, Necodemicon reads how many tokens it used and leaves it in the session and in the ticket's final comment:

```
42 min · 3 commits · 182 k input · 21 k output · 640 k cache · $1.23 (estimated) · claude-sonnet-5-6
```

## Where it comes from

| Assistant | Source | Cost |
|---|---|---|
| Claude Code | `~/.claude/projects/*/<session>.jsonl` | estimated with the prices |
| OpenCode | `opencode export <session>` | the one OpenCode gives |
| Codex CLI | `~/.codex/sessions/**/rollout-*.jsonl` | estimated with the prices |
| Gemini CLI, Copilot, Grok Build | — | minutes only |

Everything is read locally: no API is called.

## Prices

The prices per million tokens are in `marketplace/catalog/pricing.yaml` (approximate). Change them for your project in the manifest:

```yaml
pricing:
  claude-sonnet: { input: 3, output: 15, cache_read: 0.3, cache_write: 3.75 }
  my-model: { input: 1, output: 2 }
```

The longest key contained in the model's id is used (`claude-sonnet-5-6` → `claude-sonnet`).

## Looking it up

```bash
neco usage                 # totals, by assistant and by ticket
neco usage --since 7d
neco usage --issue SHOP-1
```

In the dashboard it's in **Activity → Usage and cost**, by assistant, ticket and day, with the period you choose. **Activity → Sessions** shows each one's.
