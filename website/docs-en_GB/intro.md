---
title: What is Necodemicon?
description: An AI development framework that brings together, on your computer, each project's assistants, planner, code, notes and services.
---

# What is Necodemicon?

**Necodemicon** is an AI development framework. You install it on your computer and it organises everything around a
project: what the assistants know, what they can do, which ticket they work on, where the code is and which services it
needs to run.

It works with **OpenCode**, **Claude Code**, **Codex CLI**, **Gemini CLI**, **GitHub Copilot** and **Grok Build**. You
declare things once and each one gets them in its own format. It's in Spanish and English, and it adapts to your phone.

## What it solves

| Without Necodemicon | With Necodemicon |
|---|---|
| Each assistant has its own instructions file, and they drift apart | One [manifest](referencia/manifiesto.md) that all of them come from |
| The AI starts from scratch in every session | [Memory](guias/memoria.md) and [decisions](guias/decisiones.md) it reads when it starts |
| Nobody knows what the AI did, or why | Each [session](guias/sesiones-ia.md) is kept in its ticket, with commits, time and [cost](guias/uso-coste.md) |
| Setting up the project on another computer takes a day | [`neco summon`](guias/invocar.md) recreates it from its repository |
| Notes, links and tasks live on five websites | [Notebook](guias/notebook.md), [Pocket](guias/pocket.md) and [Planner](guias/planner.md), in Markdown and on your disk |

## The pieces

- **[Dashboard](guias/consola-web.md)**: everything from the browser, on your computer and with no account.
- **[Assistants](guias/asistentes.md)**: installed with one click, they share agents, skills, rules, prompts, hooks and MCPs.
- **[Planner](guias/planner.md)**: board, sprints and tickets in Markdown. **Work with AI** opens the assistant with the ticket in front of it, on its branch, and [ends in a pull request](guias/ticket-pr.md).
- **[Office](guias/actividad.md)**: who's working now, on which file, and whether they're waiting for you.
- **[Workspace](guias/workspace.md)** and **[Git](guias/git.md)**: the project's apps with their README and changelog, and all the branches of all the repositories on one page.
- **[Catalogue](guias/catalogo.md)**: proven pieces the AI copies instead of rewriting.
- **[Services](guias/servicios.md)** and **[Technologies](guias/tecnologias.md)**: PostgreSQL, Penpot, Node 22 or Java 21, installed from the same screen.
- **[Necodemicon MCP](guias/mcp-necodemicon.md)**: the whole project as tools, for your assistants or for ChatGPT, Claude and Gemini.

## How it works

```
shop/
├─ manifest/          the project's configuration, with its own repository
│  ├─ manifest.yaml     assistants, resources, apps and permissions
│  └─ resources/        your agents, skills and rules
├─ planner/           tickets and sprints
├─ notebook/          the notes
├─ pocket/            the saved websites
├─ workspace/         the apps, and where each assistant opens
├─ docs/              the project's documentation
└─ .necodemicon/      what's yours alone: memory, sessions and private content
```

1. **You create** the project with `neco init` or from the dashboard. If you already have the code, [`neco adopt`](guias/workspaces-repos.md#with-the-code-you-already-have) sets it up with your projects as apps.
2. **You declare** assistants, resources and apps. It all ends up in `manifest/manifest.yaml`.
3. **It generates** each assistant's configuration in `workspace/`.
4. **You work**: you open a ticket with the AI, and what it does is recorded in it.

They're ordinary files. You can read them without Necodemicon, they're versioned with git and they don't depend on any
cloud.

## Where to start

1. [Install it](instalacion.mdx): one command, and it brings whatever is missing.
2. [Create your first project](primeros-pasos.md) in five minutes.
3. [Learn the concepts](conceptos.md): manifest, workspace and resources.

Does your team already use it? Go straight to [getting their project](guias/invocar.md#getting-a-project-that-already-exists).
