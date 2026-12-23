---
title: Technologies
description: Node, Java, Python, Go and twenty more, with several versions at once and the one each project asks for, so that the whole team and the AI use the same one.
---

# Technologies

One project needs Node 18, another Node 22 and another Java 21. The **Technologies** page installs them all and uses the right one
in each folder, without changing anything by hand.

![Technologies, with what each app asks for](/img/guias/en/tecnologias.webp)

Behind it is [mise](https://mise.jdx.dev), an open source version manager. The page offers to install it the first
time.

| Group | Technologies |
|---|---|
| Languages | Node.js, Java, Python, Go, Rust, .NET, PHP, Ruby, Kotlin, Scala, Dart, Flutter, Zig |
| JavaScript | Bun, Deno, pnpm, Yarn |
| Build and packages | Maven, Gradle, uv, Poetry |
| Infrastructure | Terraform, OpenTofu, kubectl, Helm |

## Installing a version

Each card has a selector with its newest lines: choose one and press **Install**. The ones with **long-term support** (LTS) are
marked, because they're the recommended ones to work with. The first version of a technology you install becomes the default on
this computer.

For an exact version, **Another version…**: search all the published ones, or type the one you need (`20.11.1`) even if it isn't
listed. That's also where you choose where it's going to be used: in the project, in an app, on the whole computer or, for now,
nowhere. For Java you also choose the distribution; if your company doesn't ask for one, leave the first.

## Setting the project's one

This is what avoids “it works on my machine”. The version is kept in the manifest, so the rest of the team gets it and
the AI works with it:

```yaml title="manifest/manifest.yaml"
runtimes:
  node: "22"
  java: temurin-21
```

If someone is missing it, the [Health](salud.md) page says so and offers to install it. So does
[recreating the project](invocar.md).

An app can ask for its own. If it already has an `.nvmrc`, a `.java-version`, a `.python-version` or a `.tool-versions`, it's
respected as it is.

### Which one is used

From the closest to the furthest:

1. The app's: its `mise.toml` or the files above.
2. The project's, in the manifest.
3. The one you've set as default on this computer.
4. The one the system already had.

## What you already have isn't touched

Your nvm, Oracle's Java or the Python you installed by hand stay where they were and appear as **From the system**. The
versions from here apply to **what Necodemicon opens**: the integrated terminal, the assistants, the scripts and VS Code.

To have them in your other terminals too, activate mise in them; its
[guide](https://mise.jdx.dev/getting-started.html) says how for each one.

## From the terminal

```bash
neco runtimes                          # what's installed and what each folder asks for
neco runtimes setup                    # installs mise
neco runtimes versions java            # which versions there are
neco runtimes install node@22
neco runtimes use java@temurin-21      # sets it for the project
neco runtimes use node@20 --app web    # just for one app
neco runtimes use python@3.13 --global # for this computer
neco runtimes unuse java               # stops setting it
neco runtimes uninstall node@18.20.4
```

The AI looks it up with `runtimes_list`, from the [Necodemicon MCP](mcp-necodemicon.md).

## If something goes wrong

- **“No version is set”** when launching a command: the technology is installed, but no folder asks for it and the system doesn't
  have another one. Set it as default on this computer.
- **An assistant no longer opens** after changing Node: the ones installed with npm go with the version there was. Reinstall it
  from **Assistants**.
- **Rust on Windows** also needs the Visual Studio Build Tools.
