---
title: Services and programs
description: Databases, Penpot, test email and whatever else you need with Docker, and your computer's programs (Git, GitHub CLI, Docker…), installed and managed from the same place.
---

# Services and programs

The **Services** page (Operations group) brings together what your project needs and isn't your code:

![The services catalogue](/img/guias/en/servicios.webp)

- **Services**: they run in **Docker**. Databases, queues, test email, Penpot, Excalidraw… They're started and stopped as you use them.
- **Programs**: they're installed on your computer. Git, GitHub CLI, Docker, Tailscale, ShareX…

The same page, on the projects screen, shows what's **global**: what they all share.

Services need Docker Desktop (Windows and macOS) or Docker Engine (Linux) running. If you don't have it, it's installed from right here. Programs don't need it. Languages (Node, Java, Python…) have their own page: [Technologies](tecnologias.md).

| Tab | What it has |
|---|---|
| **In use** | What the project already has: services from the catalogue, your own, the apps' ones and programs |
| **Catalogue** | Everything that can be added, with search, categories and sorting |
| **Docker** | All the computer's containers and the space they take up |

## Who each service is for

You choose when adding it:

| | Who sees it | Where it's kept |
|---|---|---|
| **Shared with the project** | The whole team: whoever doesn't have it is offered it to install | In the manifest |
| **Private** | Only you, in this project | In `.necodemicon/private/`, outside git |
| **Global** | Only you, in all your projects, with a single copy running | In `~/.necodemicon/services/` |

Change it whenever you like in **⋯ → Share it with the project** or **Make it private**, without touching its data.

Programs are always global, because there's only one per computer. With **⋯ → Noted in the project's manifest**, whoever [recreates the project](invocar.md) will know it's needed.

## Installing without sitting there watching

The installation shows in a side panel with what it's doing. You can close it: it carries on in the background and is opened again from **Running**, in the header. The terminals, services and documentation websites that are running are there too, to open them or stop them.

## Each card

It shows the status (running, partly running, stopped, with errors), the ports, how to connect and the user to log in with.

- **Open** takes you to its website, when it has one.
- **Start** and **Stop**.
- **Logs**: live, with a filter and with errors highlighted.
- **⋯**: restart, download the new images, build the image, edit the compose file, copy it to `service/` to change it, create a ticket or remove it.

Removing a service deletes its containers, **not its data**: the volumes stay.

The ones with several containers (Penpot has six) say how many are running. Jobs that run only once, such as a migration, don't count as stopped when they finish well.

### Opening its terminal

**⋯ → Open its terminal** opens a shell inside the container, in the [integrated terminal](terminal.md). If the service has several containers, you choose which one. The **Terminal** button in the page's header lets you choose any service, and has **Log in as root** for whatever needs it.

## Services catalogue

| Category | Services |
|---|---|
| Databases | PostgreSQL, MySQL, MongoDB, Redis, Valkey |
| Search and AI | Qdrant, Meilisearch, Crawl4AI |
| Queues and messaging | RabbitMQ |
| Email | Mailpit |
| Storage | MinIO (S3) |
| Identity | Keycloak |
| Observability | Grafana LGTM (Grafana, Loki, Tempo, Mimir, OpenTelemetry), Graylog |
| Design | Penpot (with its MCP server), draw.io, Excalidraw, GIMP, Inkscape, Krita |
| Notes and knowledge | AFFiNE |
| Translation | Tolgee, Weblate |
| Automation | Activepieces |
| Remote desktop | RustDesk Server |

Each one says how much it downloads the first time and which ports it uses. If one is already taken, it tells you what's using it before you add it.

:::note[Supabase]
It's more than ten containers with files of their own. The easiest way is its CLI, which manages its own Docker: `npx supabase init` and `npx supabase start` in the app's folder.
:::

### Passwords

No compose file has passwords written in it. Services that need them use a **secret** (for example `POSTGRES_PASSWORD`) with a default development value, and the card warns you while you're using that one. Set yours in [Secrets](secretos.md) and it's passed on when starting. In your own, write `${NAME}` in the compose file and save `NAME` in Secrets.

### Only on your computer

Ports open on `127.0.0.1`: nobody on your network can reach them. The exception is RustDesk, which only makes sense from other computers; its card marks it with **local network**.

## Your own services

**Your own service** creates `service/<name>/compose.yaml` in the project, inside its git, in three ways:

- **An image**: a compose file with an example image.
- **A Dockerfile**: your own image, built from that folder.
- **One from the catalogue**: its compose file as it is, for you to change ports, versions or whatever you need.

**⋯ → Edit the compose file** opens the `compose.yaml`, the `Dockerfile` and the `.env.example` with line numbers. On saving, Docker checks it; if it doesn't accept it, it says why and marks the line. Broken YAML isn't saved.

The `compose.yaml` or `docker-compose.yml` that the project or one of its apps already has also appears in **In use**, and is started just as with `docker compose up -d` in its folder.

## Programs

They're installed, updated and removed with your system's package manager: **winget** on Windows, **Homebrew** on macOS and **apt**, **dnf**, **pacman** or **zypper** on Linux.

| Group | Programs |
|---|---|
| The basics | Git, GitHub CLI, Docker, Homebrew (macOS) |
| Languages | Node.js, nvm, mise, pnpm, Python, uv, Java (Temurin), Maven, Go |
| Code authorship | Git AI |
| Tunnels and network | cloudflared, Tailscale, ngrok |
| Secrets | SOPS, age, gopass, Infisical, OpenBao |
| Screenshots and images | Flameshot, ShareX (Windows), Upscayl |

**⋯ → View the commands** shows exactly what is run on your system, in case you'd rather do it by hand. GitHub CLI, Infisical and OpenBao also have **Connect account**.

### Administrator permissions

- **Windows**: the installer that needs them asks for them with the usual window. Accept it and it carries on.
- **macOS and Linux**: anything with `sudo` opens in the [integrated terminal](terminal.md), where you type your password. Necodemicon doesn't see it.

### What isn't touched

- **Node.js** can be updated, but not uninstalled from here: Necodemicon runs on it.
- A Java from another distribution or a Maven unzipped by hand are neither updated nor removed. You can install Temurin alongside.
- **Python**: each version is a different package. To have several at once, better [Technologies](tecnologias.md).
- **Docker Desktop** may ask you to restart the computer and accept its terms the first time. On Linux, to use it without `sudo`, log out and back in.

## Docker

The **Docker** tab is a panel for all of Docker on the computer:

- The engine's version, memory and CPUs.
- How much images, containers, volumes and cache take up, and how much can be recovered. **Clean up** only deletes what isn't used. Volumes, which are the data, aren't cleaned from here.
- All the containers, to start them, stop them, restart them, open their terminal, see their logs or delete them. With the ones that aren't the project's, it asks for confirmation.

## From the terminal

```bash
neco service catalog                   # the catalogue
neco service up postgres penpot        # adds them (shared) and starts them
neco service up mailpit --private      # just for you
neco service up postgres --global      # for all your projects
neco service install                   # the shared ones you're missing
neco service share mailpit             # from private to shared (unshare, the other way round)
neco service list                      # their status
neco service logs penpot --follow
neco service stop penpot
neco service remove penpot             # removes its containers; the data stays
neco service new api --dockerfile      # service/api/ with compose.yaml and Dockerfile
neco service new pg --from postgres    # copies the catalogue's one to change it
```

## Your service in a marketplace

It's a `services/<name>.yaml`. For one container, `image`, `ports`, `env` and `volumes` are enough; for several, `compose:` with its services (with names starting with the service's own, such as `penpot-backend`) and its volumes. See [Templates and marketplace](plantillas-marketplace.md).

```yaml title="services/my-tool.yaml"
description: My tool (what it is and what it's for)
category: Automatización
url: http://localhost:8090
login: "admin / admin (or the secret MY_PASSWORD)"
download: ~300 MB
image: myorg/my-tool:1.2
ports: ["8090:8080"]
env:
  ADMIN_PASSWORD: "{{secret:MY_PASSWORD|admin}}"
volumes: ["data:/data"]
secrets: [MY_PASSWORD]
```
