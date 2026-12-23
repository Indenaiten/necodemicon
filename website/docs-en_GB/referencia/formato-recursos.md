---
title: Resource formats
description: How each type of resource is written.
---

# Resource formats

Your own resources go in `manifest/resources/<type>/`; in a marketplace, in `<type>/` from its root. `neco new <type> <name>` creates the skeleton of any of them.

## Agents — `agents/<name>.md`

```markdown
---
description: Reviews changes looking for bugs and security problems.
tools: Read, Grep, Glob, Bash      # Claude Code
model: sonnet                      # optional
claude: { color: blue }            # extra fields just for Claude Code
opencode: { temperature: 0.1 }     # extra fields just for OpenCode
gemini: {}                         # extra fields just for Gemini CLI
---
You are a senior code reviewer…
```

The body is the agent's prompt. `description` is required: the assistants use it to decide when to delegate. In OpenCode they're generated in `subagent` mode unless you give another `mode`.

## Skills — `skills/<name>/SKILL.md`

```markdown
---
name: conventional-commits
description: Writes commit messages following Conventional Commits. Use it when the user asks for a commit.
---
# Conventional Commits
…
```

The whole folder is copied, so it can include scripts or reference files next to `SKILL.md`.

## Rules — `rules/<name>.md`

```markdown
---
description: Answer and document in British English.
title: Language
---
Answer the user in British English…
```

All the rules are put together in `AGENTS.md`, each under a heading with its `title` (or its name).

## Prompts — `prompts/<name>.md`

```markdown
---
description: Reviews the current branch's pending changes
argument-hint: "[base branch]"
---
Review the changes in the current branch against `$ARGUMENTS` (by default `main`).
```

They become slash commands (`/review-pr`). `$ARGUMENTS` is what the user types after the command; in Gemini it's translated to `{{args}}`.

## Hooks — `hooks/<name>.yaml`

```yaml
description: Runs the linter after editing files.
event: post-tool            # session-start | pre-tool | post-tool | prompt-submit | stop
matcher: edit               # optional: alias or name of a tool (regex)
command: npm run lint --if-present --silent
commands:                   # optional: a different command per assistant
  opencode: npm run lint --silent
timeout: 60                 # seconds
```

`matcher` aliases that are translated to each assistant's tool name: `shell`, `edit`, `read`. A `pre-tool` hook that ends with an error blocks the tool. Not all assistants support hooks: see [Assistants](../guias/asistentes.md#what-each-one-gets).

## MCPs — `mcps/<name>.yaml`

```yaml
description: Library documentation
transport: http             # stdio | http | sse
url: https://mcp.context7.com/mcp
headers: {}                 # only http/sse
```

```yaml
transport: stdio
command: npx
args: ["-y", "@playwright/mcp@latest"]
env: {}                     # with {{secret:NAME}} for what shouldn't be seen
```

## Tools — `tools/<name>/tool.yaml`

See the full format in [Tools](../guias/herramientas.md#creating-a-tool).

## Components — `components/<name>/component.yaml`

See [Catalogue](../guias/catalogo.md#the-files).

## Services — `services/<name>.yaml`

Only in a marketplace. See [Services](../guias/servicios.md#your-service-in-a-marketplace).

## Templates — `templates/<name>/template.yaml`

The same lists as the manifest (`agents`, `skills`, `rules`, `hooks`, `prompts`, `mcps`, `tools`, `components`, `memory`) plus `name` and `description`. See [Templates and marketplace](../guias/plantillas-marketplace.md#templates).
