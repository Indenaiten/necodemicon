---
title: Memory
description: What the AI remembers about the project between sessions and between assistants, where to pick up, what was decided and what it knows about you.
---

# Memory

What the AI learns while working on the project **isn't lost when the session closes**, and it works for all the
assistants: what Claude Code notes down, OpenCode or Codex reads later.

It's kept in text files in `.necodemicon/memory/`, with **its own git** and its history. Everything is on your computer: it
doesn't depend on any service.

![The memory graph](/img/guias/en/grafo.webp)

:::tip[It's the project's, not yours]
What the AI knows **about you** (how you like to work, what you're good at) is kept apart, in your
[personal memory](#your-personal-memory), which isn't shared with anyone.
:::

## The three types

Each project has **one memory**, of one of these types:

| Type | How it works | For which project |
|---|---|---|
| **Memory** (`facts`) | Separate facts and lessons, with a short index the AI always reads | The recommended one: almost all of them |
| **Wiki** (`karpathy`) | Linked pages the AI writes from the documents you give it | With a lot to study: minutes, regulations, articles |
| **Graph** (`graph`) | The pieces of the system and how they relate | With many parts: services, teams, dependencies |

You choose it when creating the project, or later on the **Memory** page. From the terminal:

```bash
neco memory add facts          # creates the project's memory, with its git
neco memory                    # the one there is
neco memory search "payments"  # searches it
neco memory lint               # reviews it: broken links, facts missing from the index…
```

### Changing type

In **Memory → ⋯ → Change type**. The new one is created and, if you like, an assistant moves whatever still applies. The
previous one's files stay in their folder.

## Where we left off

All three memories keep in `NOW.md` how the work is going: **what we're on**, the **next step** and the **blockers and
doubts**. The AI reads it when it starts, so the next session carries on without you having to explain it again, even with
another assistant.

It's written when the session closes:

- In the assistant, with `/<name>-handoff` (in Memory, `/hechos-handoff`).
- In the dashboard, with **Memory → ⋯ → Close the session with AI**.
- By hand, with **Edit** in that same box.

You can see it at the top of the **Memory** page and on the project's home. In the terminal, with `neco memory now`.

## Memory (`facts`)

One fact per file and an index, `MEMORY.md`, with one line per fact. The AI only reads the index when it starts and opens the
facts related to the task, so the memory grows without using up context.

| Type of fact | What it holds |
|---|---|
| **Project** (`proyecto`) | Goals, deadlines and constraints that aren't in the code |
| **Lessons** (`feedback`) | How to work here: corrections, mistakes not to repeat and what worked, with the reason |
| **User** (`usuario`) | Who the AI works with: their role, what they know and what they prefer |
| **References** (`referencia`) | Where something is outside the repository: panels, tickets, documents |

The AI notes down lessons by itself when you correct it or something goes wrong. You can also ask it to in the assistant,
with `/hechos-remember`, or note things down yourself:

```bash
neco memory note "Deploy from main, never on a Friday" --type feedback --why "Nobody is on call on Fridays"
```

In **What it knows**, the first tab, are all the facts: you can search them, filter them by type, sort them and see them as
cards or as a list. Opening one shows it in full, with the ones related to it, and you can edit it or forget it.

## Wiki (`karpathy`)

It follows Andrej Karpathy's *LLM Wiki* pattern: you provide the documents and **the AI writes and maintains a wiki** with
them.

```text
.necodemicon/memory/wiki/
  index.md         the catalogue: the first thing the AI reads
  log.md           what has been done and when
  SCHEMA.md        how it's organised
  raw/             your documents, just as they are
  wiki/
    sources/       one summary per document
    entities/      the pieces: systems, services, people…
    concepts/      decisions, patterns, glossary…
```

1. **Add documents.** In **Memory → Sources**, by dragging them in, or with `neco memory ingest docs/minutes.md`.
2. **Have the AI take them in.** The **Take in** button, or `/wiki-ingest` in the assistant: it reads the new ones, writes
   their summary, updates the related pages and links them.
3. **Ask it.** `/wiki-query why did we choose Postgres?` answers quoting the pages.
4. **Save what you learn** in a conversation with `/wiki-save`, and review the wiki now and then with `/wiki-lint`.

:::info[The documents aren't touched]
What's in `raw/` is the original evidence: neither the AI nor the dashboard changes it. The pages in `wiki/`, they do.
:::

## Graph (`graph`)

It holds **entities** (people, modules, services, concepts), what is known about each one and **how they relate**. The AI
queries and extends it with the reference [memory MCP server](https://github.com/modelcontextprotocol/servers/tree/main/src/memory),
which Necodemicon adds to all the assistants and which runs on your computer.

In the **Entities** tab you can search them, also by what is known about them, and sort them by the most connected. When you
open one you can note down something else, relate it to another, rename it or delete it. In the assistant, `/grafo-remember`.

## The graph

All three types have a **Graph** tab, with each fact, page or entity and its links:

- Drag the background to move around and use the wheel (or two fingers) to zoom in. A click opens whatever you touch.
- The most linked ones are bigger. The dotted ones are links to something that doesn't exist yet: a click offers to create it.
- The legend hides each group, and you can remove the unlinked ones.

## Decisions

What is decided and **why** is kept apart, in `docs/decisions/`, versioned with the project. It works with any type of
memory, and also if there is none.

```bash
neco decide "Use Postgres" "A single database for everything" --why "The team already knows it"
neco decide list
neco decide "Use SQLite" --supersedes 0001      # replaces another one
```

In the **Decisions** tab you write them, search them and see which ones no longer apply. More in [Decisions](decisiones.md).

## History

The **History** tab shows what the AI has changed, version by version, with its differences and **Go back to this version**.
When each AI session ends, a version is saved by itself; also with `neco memory commit "what has changed"`.

To have it on several computers or share it with the team, [connect it to a repository](config-sync.md).

## Your personal memory

What the AI knows **about you**, and not about a project: how you want to be spoken to, what personality you like, what you
prefer. It reads it at the start of each session, in all your projects. It's in **Memory → Personal** and, outside the projects,
on the **Memory** page in the menu. It's kept on this computer, in `~/.necodemicon/me`, and isn't shared.

It has two parts:

- **What you tell it**: how you want to be spoken to, what personality you want it to have, and what you like and don't.
- **The notes**: separate sentences, yours or ones the AI keeps when it discovers something that will last. You can search them,
  correct them and delete them.

Two switches decide what it can do: **read it** and **note down new things**. If you turn off the first, the assistants know
nothing about you.

```bash
neco me                                           # what the AI reads
neco me set style "Brief and to the point."
neco me remember "I prefer pnpm to npm" --kind gustos
neco me forget a1b2
neco me share off                                 # so that the AI doesn't read it
neco me learn off                                 # so that it doesn't note down anything new
```

| `me set` field | What it is |
|---|---|
| `name`, `github`, `headline` | Name, GitHub username and what you do |
| `about` | Who you are |
| `style` | How you want to be spoken to |
| `persona` | What personality you want it to have |
| `likes` | What you like and don't |

:::note[Where it reaches and where it doesn't]
The assistants in your projects read it, on your computer. The [remote connections](mcp-necodemicon.md) (ChatGPT, Claude or Gemini
on the web) never see it, and neither does the rest of the team.
:::

## If your project used another type

Notes, the session journal, lessons, decisions as a memory and the Hindsight, Engram and Beads engines **are no longer
used**: they did the same as Memory, or the part of “Where we left off”.

Your project still works: the AI reads whatever was there, but doesn't write. To move it, use **Move it to Memory** on the
Memory page, or:

```bash
neco memory convert
```

Notes and lessons become facts; the journal leaves its “Where we left off”, and decisions go to `docs/decisions/`. The old
files aren't deleted. What the three engines stored can't be read: it stays in their own database.

## For those who extend Necodemicon

Templates can bring a memory (`memory: [{ name: hechos, system: facts }]`). A new type is a module in `src/memory/`,
registered in `src/memory/index.js`, with the same interface as the three there are.
