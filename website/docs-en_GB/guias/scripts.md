---
title: Scripts
description: The commands of each of the project's apps (package.json, Makefile, justfile, Taskfile…) and your own, to launch with one click in an integrated terminal, with the secrets if needed.
---

# Scripts

The **Scripts** page (Operations group) brings together the commands your project already has, with nothing to set up, and launches
them in an **integrated terminal**: you see what they do and stop them with `Ctrl+C`, like any other.

## Where they come from

From the project's root and from each app in the [workspace](workspace.md):

| File | Launched with |
| --- | --- |
| `package.json` (`scripts`) | The project's package manager: the one in `packageManager` or the one of its lock file (pnpm, Yarn, Bun or npm) |
| `Makefile` | `make`; the description is the target's `## …` comment |
| `justfile` | `just`; the description is the comment above |
| `Taskfile.yml` | `task`, without the internal tasks |
| `composer.json`, `deno.json` | `composer run-script` and `deno task` |
| `scripts/` folder | `.sh`, `.ps1`, `.js`, `.mjs`, `.ts` and `.py`; the description is its first comment |
| `Cargo.toml`, `go.mod`, `pom.xml`, `build.gradle` | The usual commands, only if the app doesn't bring any of the ones above |

npm's lifecycle hooks (`postinstall`, `prebuild`…) don't appear: they aren't launched by hand.

## Launching them

- **Launch** opens a terminal in the app's folder with the command typed and running.
- **⋯ → Launch with secrets** passes it the project's [secrets](secretos.md) as environment variables, without writing them in the
  terminal or in a `.env`.
- **⋯ → Pin to the top** leaves it in *Pinned* (in this browser).
- The ones that seem to publish something (`deploy`, `release`, `publish`) ask for confirmation.
- The **long-running** label marks the ones that don't end by themselves (`dev`, `watch`…).

## The project's own

**New script** saves a command with its name, its folder and, if you like, always with secrets. They go in the project's manifest, so
the whole team sees them:

```yaml title="manifest/manifest.yaml"
scripts:
  - name: Start everything
    command: docker compose up -d && pnpm dev
    dir: workspace/web
    description: Database and website
    secrets: true
```

## From the terminal

```bash
neco scripts                              # all of them, by app
neco scripts run dev --app web            # in this terminal, in the app's folder
neco scripts run "Start everything" --secrets
```

`neco scripts run` returns the command's exit code, so it's also good for CI.
