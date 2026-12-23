---
title: MCP servers
description: Declare the connections to other tools (GitHub, Figma, a database…) once for all the assistants, and check that they work.
---

# MCP servers

An **MCP** server gives the AI access to something outside: GitHub, Linear, a database, the browser… You add it once and Necodemicon writes it in each assistant's format.

There are more than 70 in the marketplace: GitHub, GitLab, Linear, Atlassian, Sentry, Supabase, Cloudflare, Stripe, Playwright, Context7… They're added from **Marketplace → MCP** or with:

```bash
neco add mcp context7
neco add mcp playwright
```

:::tip[And Necodemicon's own?]
That one is already there. It lets the AI read and manage the project: [The Necodemicon MCP](mcp-necodemicon.md).
:::

## With passwords or tokens

The manifest's files are shared, so never put a value in them. Quote a [secret](secretos.md):

```yaml title="manifest/resources/mcps/internal.yaml"
description: Internal API
transport: http          # http | sse
url: https://mcp.company.com/mcp
headers:
  Authorization: "Bearer {{secret:MCP_INTERNAL}}"
```

The generated file, which the AI can read, doesn't carry the value either: it's added at launch.

## One of your own

The one above is remote. One that runs on your computer (stdio) says which program to launch:

```yaml title="manifest/resources/mcps/sales.yaml"
description: Read-only queries to the sales database
transport: stdio
command: npx
args: ["-y", "my-postgres-mcp"]
env:
  DATABASE_URL: "{{secret:SALES_URL}}"
```

`neco new mcp <name>` creates the skeleton.

## Checking that they work

In **Resources → MCP**, **Test connection** checks one and **Test all**, the rest. From the terminal:

```bash
neco mcp verify            # all
neco mcp verify context7
```

| Result | What it means |
|---|---|
| `CONNECTED` | It responds well |
| `AUTH` | It asks for an account. You connect it from the assistant itself (`/mcp` in Claude Code) |
| `ERROR` | It doesn't start or doesn't respond. The detail is shown |

The protocol's handshake is performed: the ones that run on your computer are started and closed, and remote ones are sent the request.

## Where it's written

| Assistant | File in `workspace` |
|---|---|
| Claude Code | `.mcp.json` |
| OpenCode | `opencode.json` |
| Codex CLI | `.codex/config.toml` |
| Gemini CLI | `.gemini/settings.json` |
| GitHub Copilot | `.vscode/mcp.json` and `.copilot/mcp-config.json` |
| Grok Build | `.grok/config.toml` |
