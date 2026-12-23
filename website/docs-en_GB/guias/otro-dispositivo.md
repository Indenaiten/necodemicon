---
title: From another device
description: Get into your Necodemicon from your phone or another computer, what works and what doesn't, and how to do it without opening a door to the whole world.
---

# From another device

Necodemicon lives on your computer and only listens there. To use it from your phone or from another computer you need something
in between that publishes it and **asks people to identify themselves**.

![A project's home page on a phone](/img/guias/en/movil.webp)

:::danger[First, the door]
Whoever gets into the dashboard has a terminal on your computer, with your user. Never publish an address that doesn't
ask for a login, even if nobody knows it.
:::

## What options there are

| Option | When |
|---|---|
| **A private network** (Tailscale, WireGuard) | The simplest: only your devices see the computer |
| **A tunnel with access control** (Cloudflare Tunnel with Access) | An address of yours that asks for a login before you get there |
| **Your own proxy** (Caddy, nginx, Traefik) with authentication | If you already have a server at home |

If you only want **ChatGPT, Claude or Gemini** to read the project, you don't need this. The
[Necodemicon MCP](mcp-necodemicon.md#remote-access-chatgpt-claude-and-gemini) has its own remote access, which doesn't
publish the dashboard.

## What the proxy has to do

Necodemicon only answers local addresses. The proxy has to:

1. change the `Host` header to `localhost:4666`;
2. change the `Origin` header, when there is one, to `http://localhost:4666`;
3. let **WebSockets** through, which the terminal and the planner use;
4. ask for a username and password, or better still a second factor.

With [Caddy](https://caddyserver.com/), for example:

```
neco.mydomain.com {
  basic_auth {
    ana $2a$14$…            # caddy hash-password
  }
  reverse_proxy 127.0.0.1:4666 {
    header_up Host localhost:4666
    header_up Origin http://localhost:4666
  }
}
```

Caddy sets up the https certificate and lets WebSockets through with nothing else to do. Change the address and the password for your own.

## What works

Almost everything: the dashboard, the planner, the notebook, Pocket, the diagrams, the terminal with the assistants and VS Code. The
pages adapt to the phone's width, and the terminal opens full screen. VS Code works, but it isn't designed
for a small screen: use it from a laptop or a tablet.

What **doesn't** work, because it runs on addresses that only exist on the computer at home:

| Doesn't work | Instead |
|---|---|
| A service's **Open** button, such as Penpot's website | Publish that port too, or use it from the computer |
| **OpenCode's web chat** | OpenCode in the terminal |
| The view of a running **documentation website** | Read the pages in **Documentation** |
| Opening folders or programs on the computer | They open there, not on your phone |

The page itself says so when you come in from outside.

## The terminal, from your phone

- Press **Terminal**: it opens full screen. The button next to the one that hides it puts it at the **Bottom**, at the **Top** or
  **In a new tab**; with the phone turned sideways, also **In a column on the right**.
- Drag with your finger to see what came before, and pinch to change the font size.
- Below are the keys a phone's keyboard doesn't have: Esc, Tab, Ctrl (it applies to the next one you type), arrows,
  `^C` and **Paste**. Pasting requires coming in over `https`.
- To copy, **Copy what's on screen** in that same menu.
- If you also have it open on the computer, it fits the screen you're using.
- The terminals live on the computer: if you lose the connection, they're where they were when you come back.
- A long session with the AI can be left working and looked at later in the [Office](actividad.md).

## If the terminal comes up empty

It's almost always the proxy: it doesn't let WebSockets through, or it doesn't change the `Origin` header. Check it in this order:

1. On the computer, the same terminal works at `http://localhost:4666`.
2. In the browser's tools, the connection to `/api/terminal/…` answers `101`. If it answers `403`, `Origin` or `Host` is
   missing; if it gives `400` or `502`, WebSockets aren't getting through.
3. `neco update`: up to version 2.5.0, neither the terminal nor VS Code worked over https.
