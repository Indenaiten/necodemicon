---
title: App templates
description: Create a new app in seconds from another proven one, with neco create.
---

# App templates

An **app template** is a proven application turned into a mould: `neco create` copies its files to a new folder and fills in the data (name, domain, dates…) you give it. It works **outside a Necodemicon project** and inside one too: from the dashboard, with **Create → App → From a template**, or with `neco summon app <template>`, and it becomes one more app in the [workspace](workspace.md).

```bash
neco marketplace add D:/develop/neco-componentes --global   # once: where the templates are
neco create                                                 # lists the templates
neco create show web-viaje                                  # what it does and which variables it asks for
neco create web-viaje my-trip nombre="Trip to Wales" destino=Tenby
cd my-trip && npm install && npm run dev
```

If a required variable is missing and you're in a terminal, `neco create` asks for it (with its default value in brackets). With `--yes` it asks nothing and uses the default values.

| Option | What it does |
|---|---|
| `name=value` or `--var name=value` | Gives a variable its value (can be repeated) |
| `--from <marketplace>` | Looks for the template in that marketplace (path, `github:org/repo` or git URL) |
| `--yes` | Doesn't ask: uses the default values |
| `--dry-run` | Shows the files it would create, without writing anything |
| `--force` | Writes even if the folder has content (overwrites the files with the same name) |
| `--git` | `git init` and a first commit |
| `--neco` | Also creates the Necodemicon project in the new app |
| `--install` | Runs the commands in `after` (e.g. `npm install`) |
| `--json` | Result in JSON (for scripts) |

## Where they're looked for

In this order (if two have the same name, the first wins):

1. the marketplace in `--from`;
2. the marketplaces of the project you're in (the ones from `neco marketplace add`);
3. the **global** ones, in `~/.necodemicon/marketplaces.yaml` (`neco marketplace add <ref> --global`, `neco marketplace remove <ref> --global`; the folder is changed with the `NECO_HOME` variable);
4. the built-in marketplace, which brings `api-node`, `web-estatica` and `cli-node`, with no dependencies.

Outside a project, git marketplaces are cloned into `~/.necodemicon`, not into the current folder.

## Making a template

Inside any marketplace:

```
apps/<name>/
  app.yaml
  template/        ← the app's files, with {{neco.variable}} wherever each piece of data goes
```

```yaml
description: "Website for a group trip: itinerary, weather, information and expenses."
stack: [react, typescript, vite]
tags: [travel, events]
origin: trip-landing             # which app it comes from
components: [settle-debts]       # components from the library it already includes
variables:
  - name: name
    description: Name of the trip
    required: true
  - name: brand
    default: "{{neco.name}}"     # default values can use earlier variables
  - name: port
    default: "5173"
after: [npm install, npm run dev]   # what's suggested (or run with --install) afterwards
notes: |
  The trip's data is in src/data/trip.ts.
```

### Variables and filters

In the content **and in the names** of files and folders:

| Mark | Result with `name = My Café & Co` |
|---|---|
| `{{neco.name}}` | `My Café & Co` |
| `{{neco.name\|slug}}` | `my-cafe-co` |
| `{{neco.name\|upper}}`, `\|lower`, `\|title` | upper case, lower case, Each Word |
| `{{neco.name\|json}}` | text that's valid inside a JSON or JS string (without the quotes) |
| `{{neco.name\|html}}` | escaped for HTML: `My Café &amp; Co` |
| `{{neco.name\|lower\|slug}}` | filters can be chained |

In **file names** use `~` instead of `|` (Windows doesn't allow `|` in paths): `src/{{neco.name~slug}}/index.js`.

`{{neco.carpeta}}` (the name of the destination folder), `{{neco.anio}}` (the year) and `{{neco.fecha}}` (the date, YYYY-MM-DD) always exist.

A mark with a variable that isn't in `app.yaml`, or with a filter that doesn't exist, is an **error**: that way no loose `{{neco…}}` is left in the generated app. Braces that don't start with `neco.` (Handlebars, Vue, Jinja…) are left as they are.

### Files

- `_gitignore`, `_npmrc`, `_dockerignore` and `_env.example` are renamed to `.gitignore`, `.npmrc`, `.dockerignore` and `.env.example` (npm and other tools drop files starting with a dot when publishing).
- Binaries (images, fonts…) are copied untouched.
- Everything is filled in **before** anything is written: if something fails, no half-made app is left behind.
- No variable can take files out of the destination folder (`..`, absolute paths or ones with `:` are an error).

### Tips

- Start from an app that works and **remove the real data** (names, domains, keys, photos): the template is shared.
- Leave the example content **in a single place** (a `data.ts`, a `seed/`), so whoever uses it knows what to change.
- Write in `notes` how to start it and what to touch first; `neco create` shows it at the end.
- Try it from start to finish: `neco create <template> /tmp/test … --yes`, install, build and open it.

## Templates in neco-componentes

The `neco-componentes` library brings two, taken from real apps and without their data:

| Template | What it is | Variables |
|---|---|---|
| `web-viaje` | A static website (Vite + React + TS) for a group trip: day-by-day itinerary with a filter by group and export to the calendar, Open-Meteo weather, practical information and shared expenses with “how to settle up”. | nombre, destino, fecha_inicio, grupos, lat, lon |
| `web-cv` | A personal website (cover page + CV with search, dark mode and PDF) served by a Cloudflare Worker, with a back office (Node + SQLite) to edit content, photos and messages and publish with a button. | nombre, nombre_pila, profesion, ciudad, dominio, marca |
