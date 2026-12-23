---
title: Catalogue
description: The project's proven pieces (interface, snippets, starter apps and document templates), with versions, so that you and the AI reuse them instead of writing them again.
---

# Catalogue

The **Catalogue** page (Code group) brings together what's already made and tested:

| | What it is | When you use it |
| --- | --- | --- |
| **Interface** | Elements such as a table, a dialog or a field with suggestions, with a preview | Its code is copied to the folder you say |
| **Snippets** | Small functions with their test | The same |
| **Starter apps** | Starting projects that run and pass their tests | A [new app](plantillas-apps.md) is created with its own git |
| **Documents** | Templates for proposals, minutes, incidents, test plans… | A `.md` is created in the documentation or a page in the notebook |

Code is copied, a dependency isn't installed: it's yours and you can change it. Even so, each copy is noted down, and when
the piece improves it can be updated without losing what you've changed.

You'll see the **project's** (in `catalog/`), the ones that come with **Necodemicon** and the ones you add from the
[Marketplace](plantillas-marketplace.md). They can be searched, filtered by type, technology and source, and sorted.

## A piece's page

- **Preview**, as in Storybook: its variants, the attributes you can play with in **Try it**, three widths
  (desktop, tablet and phone) and a light or dark background. It runs in an isolated frame, with no access to the dashboard.
- **How it's used** and **Code**, which for the project's ones is edited right there.
- **In use**: which folders it's in, in which version and whether you've changed it.
- **Changes**: its CHANGELOG, on a timeline from newest to oldest.
- **Test** runs its test.

## Creating a piece

- **Save code** turns something that already works into a piece: choose its files (with the test, if it has one), give it
  a name and a sentence saying what it does. The original stays linked to it.
- **New piece** creates one from scratch with an example that works.
- **⋯ → Make your own copy** brings one from Necodemicon or from a marketplace into the project so you can change it.

The sentence matters: the AI reads it to decide whether it's any use.

## Versions

When you change a piece, **Publish version** asks what kind of change it is and what has changed, and takes care of the number, the
CHANGELOG and the git tag:

| Kind | From 1.2.3 to | When |
| --- | --- | --- |
| A fix | 1.2.4 | It's used the same way |
| Something new | 1.3.0 | What was there still works |
| It breaks something | 2.0.0 | The code that uses it has to change |

In **In use**, old copies have an **Update** button that shows the diff before touching anything. If you had changed
yours, you can **keep your changes** (they're merged with the new ones, as in git) or **discard them**. If both touch the
same lines, they're left marked in the file for you to choose.

## How the AI uses it

The assistants see the list in their `AGENTS.md` and have four tools in the [Necodemicon MCP](mcp-necodemicon.md):
`catalog_search`, `catalog_read`, `catalog_use` and `catalog_save`. With them they search before writing, copy the piece and
save anything new that's worth reusing.

## Sharing it between projects

`catalog/` has its own git and the same shape as a marketplace. Connect it to a repository with the cloud button (or
`neco remote connect catalog your-org/your-catalogue`) and, in another project:

```bash
neco marketplace add github:your-org/your-catalogue
```

## The files

```
catalog/
  components/price-table/
    component.yaml      the details
    price-table.js      the code
    price-table.test.mjs
    CHANGELOG.md
  apps/internal-api/    app.yaml and template/
  documents/monthly-report.md
manifest/uses/          what was copied, where and in which version
```

```yaml title="component.yaml"
description: Price table with offer and period.   # what it does and when to use it
version: 1.2.0
type: component                 # component | snippet
stack: [web-component, html]
tags: [ui, prices]
files: [price-table.js]         # what is copied when it's used
test: node --test
usage: |
  import './price-table.js'
stories:                        # variants in the preview
  - name: With offer
    description: Crosses out the previous price.
    html: <price-table price="20" before="30"></price-table>
controls:                       # attributes to try
  - { name: price, label: Price, type: number, default: 20 }
  - { name: color, label: Colour, type: select, options: [blue, green], default: blue }
design: https://www.figma.com/design/…   # optional: shown in the Design tab
```

The variants load the `.js` and `.css` files in `files`, so they work for web components and JavaScript without a build step. If the
piece needs something else, add a `preview.html` and set it in `preview:`.

A document template is a Markdown file with its details at the top:

```markdown title="catalog/documents/monthly-report.md"
---
title: Monthly report
description: Summary of the month for management.
version: 1.0.0
dest: docs/reports/{{neco.fecha}}-{{neco.titulo~slug}}.md
variables:
  - { name: author, description: Who writes it, default: "" }
---

# {{neco.titulo}}

{{neco.fecha}} · {{neco.author}}
```

`titulo` (title), `fecha` (date) and `anio` (year) are always there. The filters are the ones for [app templates](plantillas-apps.md).

## From the terminal

```bash
neco catalog                                   # everything; add some text to search
neco catalog show data-table
neco catalog use data-table src/ui             # copy
neco catalog save card --files src/ui/card.js,src/ui/card.test.js --description "…"
neco catalog release card --minor --notes "Accepts an icon"
neco catalog uses                              # where each one is used
neco catalog update                            # updates the copies, merging your changes
neco catalog doc rfc "Card payments"           # document from a template
```

`neco doctor` warns about pieces without a test; `neco doctor --deep` runs them.

## What comes with Necodemicon

- **Interface**: `data-table`, `combobox`, `file-drop`, `modal`, `dropdown`, `tabs`, `toast` and `copy-to-clipboard`.
- **Snippets**: `debounce`, `fetch-json`, `retry`, `storage`, `format-date` and `form-validation`.
- **Starter apps**: `api-node`, `web-estatica` and `cli-node`, with no dependencies.
- **Documents**: proposal (RFC), requirements, minutes, incident, runbook, test plan and release notes.

The interface ones and the snippets are added from the Marketplace; the starter apps and the documents are always there.
