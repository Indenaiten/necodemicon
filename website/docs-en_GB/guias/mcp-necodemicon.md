---
title: The Necodemicon MCP
description: Give any AI (the project's assistants, Claude Desktop, ChatGPT, Claude or Gemini) access to the project with tools, and record every call.
---

# The Necodemicon MCP

Necodemicon comes with its own MCP server. With it, an AI can read and manage the whole project with typed tools: the code, the documentation, the memory, the decisions, the planner, the services, the APIs, the media and Git. Every call is recorded: who made it, with which arguments, what it returned and how long it took.

![The MCP log](/img/guias/en/mcp.webp)

There are three ways of using it:

| Who | How it connects | What you have to do |
|---|---|---|
| The project's assistants (Claude Code, OpenCode, Codex, Gemini…) | stdio | Nothing: they come with it set up as `necodemicon` |
| Other apps on this computer (Claude Desktop, Cursor, LM Studio…) | stdio | Paste its configuration (**MCP → Connect** page) |
| ChatGPT, Claude or Gemini on the web | HTTPS with OAuth | Turn on remote access and publish it with a tunnel |

## Tools

| Tool | What it does | Changes the project |
|---|---|---|
| `project_overview` | Summary: profile (tagline, website, repository, licence, technologies, links and team), assistants, repositories, memory, planner, documentation, services and latest commits | No |
| `list_files`, `read_file`, `search_code` | Go through, read and search the code (with ripgrep if installed) | No |
| `docs_list`, `docs_read` | The project's documentation sets and their pages | No |
| `memory_search`, `memory_read` | The project's [memory](memoria.md), with where the work has got to | No |
| `memory_save` | Saves something to remember in it | Yes |
| `memory_handoff` | Notes down where the work is left, for the next session | Yes |
| `decisions_list` | The architecture decisions and their status | No |
| `services_status` | The project's Docker services and whether they're running | No |
| `secrets_list` | The **names** of the secrets, never their values | No |
| `git_status`, `git_log` | Branch, changes and commits of the project or of a repository | No |
| `git_repos` | All the project's repositories: branch, changes and whether they're up to date | No |
| `api_list`, `api_read` | The [OpenAPI specifications](api.md) and their operations | No |
| `scripts_list` | Each app's commands and the project's | No |
| `runtimes_list` | The versions of Node, Java, Python… installed and the ones the project asks for | No |
| `media_list` | The images, videos, documents and diagrams | No |
| `marketplace_search` | What can be added to the project | No |
| `project_health` | The same as `neco doctor`. Only on this computer | No |
| `user_memory` | Your profile and your [personal memory](memoria.md#your-personal-memory). Only on this computer | No |
| `user_remember`, `user_forget` | Notes down or deletes something in your personal memory. Only on this computer | Your memory |
| `write_file` | Creates or replaces a text file | Yes |
| `decision_add` | Records a decision | Yes |
| `notebook_search` | Searches the notebook or lists its pages | No |
| `notebook_read` | Reads a notebook page (and the rows, if it's a database) | No |
| `notebook_write` | Creates a notebook page or changes its content | Yes |
| `catalog_search`, `catalog_read` | Searches the [catalogue](catalogo.md) and reads a whole piece: usage, code, changes and where it's used | No |
| `catalog_use` | Copies a piece to a folder or creates a document from its template (doesn't overwrite files) | Yes |
| `catalog_save` | Saves the project's code as a catalogue piece | Yes |
| `pocket_search` | Searches Pocket, the project's saved websites | No |
| `pocket_save` | Saves a website in Pocket (reads the title from the website if you don't give it one) | Yes |
| `planner_*` | The planner's: search, read, create and move tickets, comment, sprints… | The ones that write |

The **Tools** tab of the MCP page lists them all, marking the ones that change the project.

There are things the MCP never does, whoever connects:

- It doesn't read or write `.env` files, private keys (`.pem`, `id_rsa`…), `.npmrc`, `.netrc`, the `.git` folder or the secrets store.
- It doesn't leave the project's folder.
- It doesn't show what's [private](privado.md): neither notes, nor bookmarks, nor private tickets, nor your personal passwords.
- Through the remote connection, nothing of yours or your computer's is offered (`user_*`, `project_health`).
- It doesn't change Necodemicon's configuration (`manifest/` and `.necodemicon/`) or the generated files: that's done from the dashboard or with `neco`.
- If the value of one of the project's secrets appears in an answer, it hides it with `***`.

## Modes: read-only or read and write

A **read-only** connection doesn't see the tools that change the project, and if it tries to use them it gets an error. The project's assistants use read and write. For other apps:

```bash
neco mcp serve --read-only
```

With remote access, each shared project has a maximum permission, and each approved connection or token has its own. The stricter of the two applies: if you change the project to read-only, all its connections become read-only straight away.

## The project's assistants

When the configuration is applied, Necodemicon adds the `necodemicon` MCP to all the project's assistants, planner tools included. Their context (`AGENTS.md`) explains when to use each one.

To remove it, turn off the switch in **MCP → Connect → Assistants in this project**, or put this in the manifest:

```yaml
# manifest/manifest.yaml
necodemicon_mcp: false
```

If the project also has the planner's MCP (`neco add mcp planner`), Necodemicon's doesn't repeat its tools.

## Other apps on this computer

In **MCP → Connect → Other apps on this computer** is the configuration ready to copy. For example, for Claude Desktop:

```json
{
  "mcpServers": {
    "necodemicon": {
      "command": "neco",
      "args": ["mcp", "serve", "--dir", "D:/projects/my-shop"]
    }
  }
}
```

`--dir` tells it which project to open, because those apps don't start in its folder. The `NECO_PROJECT` environment variable works too.

## The log

Every call is kept in the project, outside git, in `.necodemicon/logs/mcp/YYYY-MM.jsonl` (one file per month). Each entry has:

- the client (ChatGPT, Claude Code…) with its version and, for remote ones, the name of the approved connection and the IP;
- the tool and its arguments;
- whether it went well or the error;
- how long it took;
- an excerpt of the answer (up to 4,000 characters) and its size.

Before saving, arguments named like a password, token or key are hidden, and so are the values of the project's secrets.

In the dashboard, **MCP → Log** has:

- a summary of the last 30 days: calls, errors, average time and calls per day;
- a search that looks in tools, arguments, answers and errors;
- filters by client, tool, connection (local or remote) and result;
- sorting by date, client, tool or duration;
- the detail of each call, with the saved answer, to copy it as JSON or delete it;
- deleting what's more than 7 or 30 days old, or the whole log.

From the terminal:

```bash
neco mcp log                        # the last 50
neco mcp log readme --tool read_file
neco mcp log --client ChatGPT --errors
neco mcp log --json --limit 500     # to process it with another tool
neco mcp log --clear --before 2026-11-01
```

## Remote access: ChatGPT, Claude and Gemini

AIs on the web can't start a program on your computer: they need an https URL. Remote access works like this:

1. **The door.** Necodemicon opens a separate server on `127.0.0.1:47290`. It only serves the MCP and its OAuth, never the dashboard.
2. **The tunnel.** A tunnel or a proxy publishes that door at an https URL.
3. **Each project's URL.** Each shared project has its own: `https://<your-url>/p/<project>/mcp`.
4. **The approval.** When you add the connector, the app opens a page with a 6-letter code. That connection gets in once you approve it in the dashboard, with the same code.

### Turning it on

In **MCP → Connect → Remote access**, press **Turn on remote access**. The project is shared as read-only. From there you can:

- change the project's maximum permission (only read, or read and change);
- stop sharing it: its connections and tokens stop working;
- publish it with a tunnel;
- see the approved connections and the tokens, and revoke them.

The door lives with the dashboard: it opens when you start it and closes when you quit. On a server without a dashboard, `neco mcp remote serve` keeps it open.

### Publishing it with a tunnel

| Tunnel | URL | Needs | How |
|---|---|---|---|
| Cloudflare Quick Tunnel | Changes on every start (`*.trycloudflare.com`) | `cloudflared`, no account | **Start** button: Necodemicon starts it, stops it and notes down the URL |
| Tailscale Funnel | Fixed (`*.ts.net`) | A Tailscale account with Funnel turned on | **Open in the terminal** (`tailscale funnel 47290`) and **Detect the URL** |
| ngrok | Fixed (a free domain) | An ngrok account and its token | **Open in the terminal** (`ngrok http 47290`) and **Detect the URL** |
| Your own URL | Yours | A proxy or a named tunnel to `127.0.0.1:47290` | Type the base URL (`https://mcp.mydomain.com`) |

`cloudflared`, Tailscale and ngrok are installed from the [Services](servicios.md#programs) catalogue.

With the Quick Tunnel the URL changes every time it's started, so you have to add the connector to the app again. For everyday use a fixed URL is better.

### Adding it to each app

- **ChatGPT**:
  1. Go to Plugins → **Add custom MCP server**.
  2. Paste the MCP's URL, `/mcp` included, and choose OAuth.
  3. Approve the request in the dashboard.

  OpenAI documents these connectors for the Business, Enterprise and Edu plans, on the web. ChatGPT asks for confirmation before using the tools that change the project; the reading ones are marked as such and don't ask.
- **Claude**:
  1. Go to Settings → Connectors → **Add custom connector**.
  2. Paste the URL. Claude opens the authorisation page.
  3. Approve the request in the dashboard.

  It works on all plans; on Free, with a single custom connector. Claude also accepts a personal token as an “API key”.

  Claude's Research mode uses the tools without asking: if you're going to use it, share the project as read-only.
- **Gemini CLI**: `gemini mcp add --transport http necodemicon <URL>`. It does OAuth; it also accepts a personal token in `headers`.
- **Gemini (app)**: Settings → Connected apps. For now Google limits it to personal accounts in the US and in English.
- **Any other client** with “Streamable HTTP”: the URL and OAuth, or the `Authorization: Bearer <token>` header with a personal token.

### Personal tokens

They're for clients that don't do OAuth and send an `Authorization` header. They're created in **Remote access → Personal tokens**, each with its own permission. The token is only shown when it's created: Necodemicon keeps its fingerprint, not the token. Revoking it cuts it off straight away.

### Security

- **OAuth 2.1 with PKCE (S256).** Clients register themselves (dynamic registration, RFC 7591) and the door publishes its discovery (RFC 8414 and RFC 9728).
- **Expiry.** Access tokens expire after an hour. Refresh tokens change on every use, and if someone reuses an old one the whole connection is revoked.
- **Approval.** No connection gets in without you approving it on this computer. The public page can't be embedded in another website, and the request expires after 10 minutes.
- **What's kept.** `~/.necodemicon/mcp/remote.json` only has SHA-256 fingerprints of the tokens.
- **Rebinding.** The door only answers its own addresses (127.0.0.1 and the public URL), against DNS rebinding attacks.
- **Limits.** 240 calls per minute per connection and 30 OAuth requests per minute per IP.
- **Switch.** **Turn off** closes all remote access straight away. The approved connections are kept for when you turn it on again.

### From the terminal

```bash
neco mcp remote                      # status, URL and pending requests
neco mcp remote on --url https://mcp.mydomain.com
neco mcp remote on --write           # shares the project with write permission
neco mcp remote approve QA2-MJL      # approves a request (with --write, for writing)
neco mcp remote reject QA2-MJL
neco mcp remote token "Gemini CLI"   # read-only personal token
neco mcp remote serve                # the door without the dashboard
neco mcp remote off
```
