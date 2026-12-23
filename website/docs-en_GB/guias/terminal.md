---
title: Terminal and VS Code
description: Real terminals and VS Code inside the dashboard, wherever suits you best (bottom, top, to one side, full screen or in their own tab).
---

# Terminal and VS Code

The dashboard has a real terminal and the VS Code editor, so you don't have to keep switching windows. Both carry on running even if you reload the page or close it.

## Terminal

It's opened with the **Terminal** button or with `Ctrl+J`. On Windows it's PowerShell; on macOS and Linux, your usual shell.

**New terminal** (`+`) asks where:

| Option | Folder |
|---|---|
| **In the project** | The root, with the code |
| **In the assistants' folder** | `workspace`, where OpenCode, Claude… open |
| **In your folder** | Your user's one |
| **Inside a service…** | A container from [Services](servicios.md#opening-its-terminal) |

From an app's page, **Terminal here** opens it in its folder. They also open by themselves when launching an [assistant](asistentes.md), a [script](scripts.md) or a ticket.

### Where it's shown

With the layout button you choose:

- **Bottom** or **top**, as a panel. Drag its edge to change the height.
- **In a column** on the right, with its own width.
- **Full screen**.
- **In a new tab** of the browser, to take it to another monitor.

On a narrow screen, these buttons move into a menu. The **T** button (or that same menu) changes the font size and
copies what's on screen.

It's remembered for next time. Hiding it doesn't close anything: the terminals carry on, and can be seen in **Running**, in the header.

### Useful details

- **Double-click** a tab to rename it. Closing it ends whatever it's running (and asks first).
- `Ctrl+C` copies if something is selected; if not, it interrupts the program. `Ctrl+V` pastes.
- `neco` works inside even if you don't have it in the `PATH`, and so do the [Technologies](tecnologias.md) versions.
- Up to 32 open at once. When Necodemicon stops they all close.
- The same terminal can be open on several screens. It fits the last one you use; on the others **Fit here** appears.
- On a phone it has its own keys (Esc, Tab, Ctrl, arrows…) and you use it with your finger. See [The terminal, from your phone](otro-dispositivo.md#the-terminal-from-your-phone).

:::note[Basic mode]
The terminal uses a pseudo-terminal (`@lydell/node-pty`), needed for the assistants' full-screen interfaces. If it couldn't be installed, the panel says “basic mode (no PTY)”: it's fine for simple commands, and assistants are better opened in a system terminal.
:::

### Security

A terminal open in the browser is a door to your computer, so the connection requires three things: that the request arrives as local, that it comes from the dashboard itself and a random code that changes on every start. Another page open in your browser can't use it.

## VS Code

**Editor** (Code group), or `neco code`, opens VS Code inside the dashboard with the project, in full: explorer, search, Git, extensions and conflict editor.

- The first time it asks before downloading the official VS Code server (about 10 MB) to `~/.necodemicon/vscode`, unless you already have VS Code installed.
- It only listens on your computer and you get in through Necodemicon.
- Each **app** has in its menu **Open in VS Code here**, **in another tab** or in **desktop** VS Code.

### Several folders at once

At the top there's a tab per open folder. **Open another folder** (`+`) offers the project, its apps or any folder on your computer. Each one is a different VS Code, and you can take it out to its own browser tab: **Bring it here** is left in its place.

Closing one unloads it from the browser. VS Code keeps running until you close the last one; then it stays closed until you go into **Editor** again.
