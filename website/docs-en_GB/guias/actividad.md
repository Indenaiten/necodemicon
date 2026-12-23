---
title: AI activity and office
description: What the assistants are doing live, the log of everything the AI and people have done, and how much code each has written.
---

# AI activity and office

Necodemicon records what the assistants do in the project. From that log there are three views:

![The Office, with what each assistant is doing right now](/img/guias/en/oficina.webp)

- **Office**: who's working now and on what, live.
- **Activity → Log**: what the AI and people have done, day by day.
- **Activity → Code**: how many lines the AI has written (with which assistant and model) and how many people have.

## How it's recorded

When the configuration is applied, Necodemicon adds hooks to the assistants that support them. Each event launches
`neco-hook <assistant> <event>`, which writes a line in `.necodemicon/logs/activity/YYYY-MM-DD.jsonl`.

| Assistant | How it reports |
|---|---|
| Claude Code, Codex, Gemini CLI, Copilot, Grok Build | Project hooks: at the start, on each message, before each tool, when asking for permission and at the end |
| OpenCode | Its plugin `.opencode/plugins/neco-hooks.js` writes the line from inside, without launching processes |

Each line holds the time, the assistant, the session, the event and a summary: the tool and the file, command or pattern it
acts on. **It never stores the contents** of the files or the replies. Of the messages, it keeps the first 200 characters.

`neco-hook` is separate from `neco` so that it starts quickly: it only uses `fs` and `path`. It never fails or writes anything
to the output, so it can't block the assistant. It only hooks in at the start of each tool, not at the end, so that the
assistant waits half as long.

The logs are in the project, outside git (`.necodemicon/logs/` is in the `.gitignore`). Days more than 60 days old are deleted
by themselves when the dashboard opens.

To remove the hooks:

```bash
neco activity off      # and neco activity on to put them back
```

Or, in the manifest:

```yaml
# manifest/manifest.yaml
activity: false
```

:::note[The first time]
Codex asks you to review the project's hooks (`/hooks`) and Grok Build, to trust them (`/hooks-trust`). Claude Code and Copilot
run them once you say you trust the folder.
:::

## Office

Each assistant session takes a desk, with its avatar. You can search them, filter them by state or assistant and sort them (first,
the ones waiting for you):

| State | When | What you see |
|---|---|---|
| Working | It's using a tool or thinking after a message | The screen writes, reads or runs depending on the tool, and the desk says on which file or command |
| Waiting for you | It asks for permission or an answer | A “?” above its head and the desk highlighted: you need to go to its terminal |
| Paused | It finished its turn | The screen dimmed and some “z”s |

A session leaves the office when it's closed or after 30 minutes without doing anything.

In the **reception** are the AIs from outside (ChatGPT, Claude, Gemini) that have used the [Necodemicon MCP](mcp-necodemicon.md)
in the last 10 minutes.

### Seeing what it's doing

**See what it's doing** opens the session from the inside, live: your messages, the files it has changed and how many times, the
commands and tools it has used, with search and a filter. From there:

- **Open its terminal**, if it was launched from the dashboard, to see it as it is.
- **Reply** to an assistant that's waiting for you, without leaving the page.
- **Continue the session** where it left off, if it has already closed. **Copy the command** does the same from your terminal.

### History

The sessions from the last 30 days, to look again at what they did or continue one. You can search them by what you asked for.

### Avatars

Each assistant and each agent has its own. In **Avatars** you can change it piece by piece (hair, eyes, clothes, colours…), ask for
**another random one** or hand them out **all at random**. They're saved in the manifest: the whole team sees the same ones.

The office refreshes every 2.5 seconds while it's in view. The server only reads what's new in the logs, not the whole day. If
the system asks for reduced motion, there are no animations.

## Log

**Activity → Log** brings together in a timeline, by day:

- what the assistants have done: each tool, message, wait, end of turn and session;
- the commits of the period, by AI or by people, with the lines added and removed.

You can search (in files, commands, messages and commits), filter by who (AI or people), by assistant and by type, and choose the
period (today, 7 or 30 days).

## Code: AI versus people

**Activity → Code** counts the lines added in the project and in its repositories, in two ways:

1. **Exact, with [Git AI](https://usegitai.com)**. If it's installed, Git AI records in `refs/notes/ai` which lines of each
   commit the AI wrote, with which tool and with which model. Necodemicon reads those notes with a single call to git: the program
   doesn't need to be open.
2. **Estimated**, without Git AI. The whole commit is attributed to the AI when:
   - it was made by an assistant session launched from the planner;
   - it carries a `Co-Authored-By` from an assistant (Claude, Copilot, Gemini, Codex…);
   - its author is an AI bot.

   The rest counts as people's.

The view shows:

- the total for each, with the percentage;
- the lines per day;
- the split by assistant and model, and by person;
- the files with the most AI code;
- the latest commits, with where each figure comes from.

Git AI is installed from the [Services](servicios.md#programs) catalogue. Bear two things in mind:

- It adds global hooks to `~/.claude/settings.json` and `~/.gemini/settings.json`.
- Its telemetry is on by default. You can turn it off in its configuration.

## From the terminal

```bash
neco activity                 # today's
neco activity --days 7 --assistant claude
neco activity live            # who's working now (the same as the office)
neco activity code --days 30  # lines by AI and by people
neco activity code --json     # to process it with another tool
```
