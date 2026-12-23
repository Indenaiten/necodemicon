---
title: Templates and marketplace
description: Resources ready to add, templates that bring them all at once and collections of your own to share them with your team or between projects.
---

# Templates and marketplace

The **Marketplace** is where you find what can be added to a project: agents, skills, rules, prompts, hooks, MCP connections, tools and components. Everything can be searched, filtered by type, category and collection, and seen from the inside before adding it.

![The Marketplace](/img/guias/en/marketplace.webp)

```bash
neco marketplace                            # everything
neco marketplace review                     # search
neco marketplace --kind mcps
neco marketplace show agent code-reviewer   # its content
neco add agent code-reviewer
```

## What comes with Necodemicon

| Type | Resources |
|---|---|
| **Agents** | `architect`, `code-reviewer`, `debugger`, `docs-writer`, `refactorer`, `security-auditor`, `test-writer`, `ticket-groomer` |
| **Skills** | `accessibility`, `api-design`, `cli-ux`, `conventional-commits`, `debugging`, `docs-writing`, `frontend-design`, `react-patterns`, `write-tests` |
| **Rules** | `accessibility`, `coding-standards`, `conventional-branch`, `conventional-commits`, `git-workflow`, `keep-a-changelog`, `language-es`, `security-basics`, `semver`, `testing` |
| **Prompts** | `bug-to-ticket`, `commit-message`, `explain-code`, `explain-error`, `release-notes`, `review-pr`, `write-adr` |
| **Hooks** | `git-status-on-stop`, `lint-after-edit` |
| **MCP** | More than 70: `context7`, `github`, `linear`, `playwright`, `sentry`, `supabase`, `drawio`… |
| **Tools** | `context-size`, `git-stats`, `ripgrep`, `k6`, `bruno`, `duckdb`, `pandoc`, `ollama`, `oxlint`, `react-doctor`… |
| **Components** | The ones in the [Catalogue](catalogo.md#what-comes-with-necodemicon) |

## Templates

A template adds at once what a kind of project asks for. If it's updated, so is your project.

| Template | For | Brings |
|---|---|---|
| `basic` | Any project | Code style, security, conventional commits and the Memory |
| `fullstack` | A website with a server | Reviewer, architect, tests and library documentation |
| `api-node` | An API in Node.js | API design, tests, security auditor, k6 and Bruno |
| `react-spa` | A website in React | React patterns, accessibility, components, Playwright and Chrome DevTools |
| `cli` | A terminal tool | CLI design, tests, documentation and release notes |
| `docs` | Documentation | Technical writing, ADRs, Pandoc, Quarto and the Wiki |

```bash
neco template list
neco template add react-spa
neco template add github:org/team-marketplace#templates/backend
neco template remove react-spa
```

They can also be chosen when creating the project. On the inside, a template is a `template.yaml` with the same lists as the [manifest](../referencia/manifiesto.md):

```yaml title="templates/backend/template.yaml"
name: backend
description: Node services with Postgres
agents: [code-reviewer]
rules: [coding-standards, security-basics]
mcps: [context7]
memory:
  - { name: hechos, system: facts }
tools:
  git-stats: { repos: all }
```

## Your own collections

A **collection** is a marketplace of yours. In **Marketplace → Collections → New collection** you create one for the project, and add new resources to it or ones you already have in it. It goes in `manifest/collections/<name>/`, so the whole team has it, and its resources appear in the Marketplace like the rest.

```bash
neco collection new "Payments team" --description "What we use in all the payment services"
neco collection add payments-team agent contract-reviewer
neco collection                       # all the ones the project uses
```

**Use in all my projects** adds it to the others on this computer.

## Sharing it between projects

Any folder or repository with this structure works as a marketplace. All the folders are optional:

```text
marketplace.yaml               name and description (optional)
agents/<n>.md
rules/<n>.md
prompts/<n>.md
skills/<n>/SKILL.md
hooks/<n>.yaml
mcps/<n>.yaml
tools/<n>/tool.yaml
components/<n>/component.yaml
services/<n>.yaml              they appear in the Services catalogue
apps/<n>/app.yaml              app templates
documents/<n>.md               document templates
templates/<t>/template.yaml
```

It's added with **Add an existing one** or with:

```bash
neco marketplace add ../team-marketplace             # a folder
neco marketplace add github:org/team-marketplace     # a repository
neco marketplace add github:org/team-marketplace --global   # for all your projects
neco marketplace remove github:org/team-marketplace
```

The ones from a repository are downloaded just once for all the projects, and `neco marketplace --refresh` updates them. If two have a resource with the same name, the one that comes first in `marketplace:` wins; and what you have in the project (`manifest/resources`) wins over all of them.

Each resource's format is in [Resource formats](../referencia/formato-recursos.md).
