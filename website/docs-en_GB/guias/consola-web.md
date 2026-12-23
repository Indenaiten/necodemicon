---
title: The dashboard
description: All of Necodemicon from the browser, on your computer. What each page has, on a phone, shortcuts, language and themes.
---

# The dashboard

```bash
neco                         # inside a project, that project; outside, all of them
neco dashboard               # all the projects on this computer
neco start D:/develop/shop   # just that project
```

- `neco dashboard` is the one for the whole computer. It's on port **4666** and there's only one: if it's already open, that one is used.
- `neco start` opens another process for a single project, on **4667** or the next free one. The others can't be seen from
  it.

| Option | Use |
|---|---|
| `--port 8765` | Another port |
| `--no-open` | Don't open the browser |

To close it, `Ctrl+C` in its terminal or **Settings → Close Necodemicon**.

## The projects screen

![The projects on this computer](/img/guias/en/proyectos.webp)

It's the first thing you see: your projects, with their branch, their uncommitted changes and their pending tickets, to search,
filter and sort. **New project** creates them, **Open** adds a folder that already is one and **Summon** sets up your
team's [from its repository](invocar.md).

Its menu has what applies to the whole computer:

| Page | What for |
|---|---|
| **Assistants** | Installing and updating OpenCode, Claude Code, Codex, Gemini… |
| **Memory** | What the AI knows [about you](memoria.md#your-personal-memory), in all your projects |
| **Services** | Global [programs and services](servicios.md): Docker, GitHub CLI, a PostgreSQL for all your projects |
| **Technologies** | [Node, Java, Python…](tecnologias.md) with several versions |
| **Marketplaces** | The [collections of resources](plantillas-marketplace.md) offered in all your projects, with a search of what each one brings |
| **My profile** | Who you are and your passwords. See [Your profile](perfil.md) |
| **Health** | [The state Necodemicon is in](salud.md) |
| **Settings** | Appearance, language, where assistants open and other preferences |
| **What's new** | What each version brings, and updating |

## Inside a project

![A project's home page: tickets, sessions, assistants and health](/img/guias/en/inicio.webp)

**Home** sums up how it's going: tickets by status, the latest sessions with AI, health, the assistants and what the
project knows. While there's something left to set up, it shows the first steps.

| Group | Pages |
|---|---|
| | [Planner](planner.md), [Notebook](notebook.md) and [Pocket](pocket.md). They open right here; the **↗** icon takes them to a browser tab, as separate applications |
| **AI** | [Assistants](asistentes.md), [Office](actividad.md), [Resources](recursos.md), [Marketplace](plantillas-marketplace.md), [Memory](memoria.md) and [MCP](mcp-necodemicon.md) |
| **Code** | [Workspace](workspace.md), [Git](git.md), [Catalogue](catalogo.md), [TODOs](workspace.md#todos), [Editor](terminal.md#vs-code) and [API](api.md) |
| **Knowledge** | [Documentation](documentacion.md) and [Media](medios.md) |
| **Operations** | [Services](servicios.md), [Technologies](tecnologias.md), [Scripts](scripts.md), [Secrets](secretos.md), [Activity](actividad.md), [Health](salud.md) and Settings |

The project is at the top left, and from there you switch to another. Almost every list can be searched, filtered and sorted, and
shown as cards or as a list; what you choose is remembered.

## The bar at the top

- **Search or go to…** (`Ctrl+K`) takes you to any page, opens an assistant, creates things or launches actions. It's the
  quickest way to get around.
- **Up to date** / **Apply changes** says whether the assistants have the latest configuration.
- **Running** brings together the installations, terminals, services and documentation websites. You can close
  any installation panel and come back to it from here.
- **Terminal** (`Ctrl+J`) opens the [integrated terminal](terminal.md).
- **Create** makes something new: a ticket, a note, an app, a service, an API, a diagram…
- **Summon** brings something that's [already made](invocar.md#summoning-pieces): a starter app, PostgreSQL, a component, some minutes.
- The assistant's button opens it in the project's folder. Its arrow offers the others.
- Your photo opens your profile, your passwords and the settings.

| Shortcut | Does |
|---|---|
| `Ctrl+K` | Search or go to… |
| `Ctrl+J` | Show or hide the terminal |
| `Esc` | Close the panel or the window |

## On small screens

On a phone or in a narrow window, what you use most is in a bar at the bottom, within reach of your thumb:

| | Inside a project | On the projects screen |
|---|---|---|
| **Menu** | All the pages, and switching project | This computer's pages |
| **Search** | Go anywhere | Go anywhere |
| In the centre | **AI**: open an assistant | **New** project |
| | **Create** a ticket, a note, an app… | **Open** a folder or summon a project |
| **Terminal** | The [terminal](otro-dispositivo.md#the-terminal-from-your-phone), with the keys a phone is missing | The same |

Panels and windows come up from the bottom, and lists with a detail page show the list first.

### As an application

The dashboard can be installed: it opens in its own window, with its icon and without the browser's bar.

- **On a computer** (Chrome or Edge), with the install icon that appears at the end of the address bar.
- **On Android**, with **Install app** in Chrome's menu.
- **On iPhone and iPad**, with **Share → Add to Home Screen** in Safari.

From another device you need to come in over `https`: see [From another device](otro-dispositivo.md). Necodemicon has
to be running on your computer.

## Help

The **?** next to each page's title opens its guide at the side, without leaving where you are. The whole documentation
(this one) is in **Help**, in its own tab, with a search. It comes with Necodemicon: it works without the internet and always matches
the version you have.

## Language

Necodemicon is in **Spanish** and in **English** (British). You choose it in **Settings → Appearance → Language**, and it applies to the
dashboard, the planner, the notebook, Pocket, this help and the terminal.

- The dashboard changes straight away. Commands and system notifications, the next time you open Necodemicon.
- What you, your team and the AI write stays as it is, and so do the files generated in the project, because you all
  share them. These are in Spanish.
- For a single command, or on a server, the `NECO_LANG` variable overrides the setting: `en_GB` or `es_ES`.

## Themes

In **Settings → Appearance** you choose the mode (dark, light or the system's) and the theme. There are six: **Arcane**,
**Forest**, **Ocean**, **Amber**, **Sakura** and **Graphite**.

- **Create theme** opens a colour editor. The changes show on the whole page as you edit.
- **Duplicate and change** starts from one that already exists.
- **Upload theme** and **Download** use a JSON like this one:

```json
{
  "name": "Blue night",
  "description": "For coding at night",
  "author": "Ana",
  "light": { "accent": "#0b7285", "bg": "#f3f8f9" },
  "dark":  { "accent": "#3bc9db", "bg": "#0b1416", "surface": "#111d20", "text": "#e3f1f3" }
}
```

Whatever a theme doesn't say comes from Arcane. You can change `accent`, `accent-text`, `on-accent`, `bg`, `field`,
`surface`, `surface-2`, `surface-3`, `sidebar`, `border`, `border-strong`, `text`, `text-2`, `text-3`, `ok`, `warn`,
`danger`, `brand`, `logo-bg`, `logo-fg`, `accent-soft`, `accent-strong`, `hover`, `active`, `glow`, `lane-0` to `lane-5`
(the colours of the charts), `radius`, `radius-sm` and `radius-lg`. Only colours and measurements are allowed, so a theme
someone gives you can't change anything else.

Yours are kept in `~/.necodemicon/themes/`: they belong to this computer, not to the project.

## Security

The dashboard can change files and run commands, so no outside website can use it:

- It only listens on `127.0.0.1`: nobody on your network can reach it.
- It rejects requests with a `Host` header that isn't local (against *DNS rebinding*).
- The ones that change something require the `X-Neco` header, which another website can't send.
- The terminal also requires its own origin and a token that changes on every start.

:::danger[Don't open it to the internet]
Whoever reaches the dashboard has a terminal on your computer. Don't use `--host 0.0.0.0`. To get in from your phone or from
another computer, see [From another device](otro-dispositivo.md).
:::
