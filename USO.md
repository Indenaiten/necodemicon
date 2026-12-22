# Necodemicon — guía de uso

> Documentación completa (Docusaurus) en [`website/`](website/README.md): `npm run docs` la abre en local.

Framework de desarrollo con IA: una CLI y un dashboard local para **declarar una vez el contexto de IA** de un proyecto e instalarlo para **Claude Code, OpenCode, Codex CLI, Gemini CLI, Qwen Code y GitHub Copilot**, con **planner** (tickets y sprints), **sesiones de IA enlazadas a los tickets**, **componentes probados**, **memoria** y **decisiones**.

## Instalación

```bash
pnpm add -g github:Indenaiten/necodemicon#release   # versión publicada (o npm install -g …)
neco update --check                                 # ¿hay versión nueva? `neco update` la instala
```
Desde el código fuente: `npm run setup` y `npm link`. Requiere Node ≥ 20 y git.

## Flujo rápido

```bash
neco init mi-proyecto            # crea la carpeta y el proyecto (OpenCode por defecto, con planner)
# neco init -i                   # o preguntando asistentes, memoria, planner, docs, permisos y remoto
cd mi-proyecto
neco template add basic          # reglas + commits convencionales + memoria LLM Wiki
neco add mcp context7            # recursos sueltos del marketplace
neco memory add notes              # una sola memoria por proyecto
neco install                     # genera runtimes/root/
neco run claude                  # lanza el asistente dentro del runtime
neco planner new "Pantalla de pago"
neco work TIEN-1                 # la IA trabaja en el ticket, en su rama, y deja en él tiempo, commits y coste
neco review TIEN-1               # revisión con IA del diff del ticket
neco pr TIEN-1                   # PR del ticket; el ticket pasa a «En revisión»
neco                             # dashboard en http://127.0.0.1:<puerto>
```

## Estructura

```
mi-proyecto/
  .necodemicon/
    manifest.yaml                  # manifiesto root (fuente de verdad, versionar en git)
    workspaces/<ws>/manifest.yaml  # hereda del root (extends: root)
    resources/                     # recursos locales (prioridad sobre el marketplace)
    memory/<sistema>/              # la memoria del proyecto, con su propio git
    planner/                       # tickets, sprints y tablero (versionar en git)
    sessions/                      # sesiones de IA (ignorado)
    site/                          # web de la documentación con Docusaurus (opcional)
    cache/                         # cachés (ignorado)
  docs/                            # documentación en Markdown, en la raíz (y docs/decisions/)
  runtimes/<ws>/                   # generado por `neco install` (ignorado)
    AGENTS.md  CLAUDE.md  GEMINI.md  opencode.json  .mcp.json
    .claude/  .opencode/  .agents/skills/  .codex/  .gemini/  .qwen/
    .memory/<nombre> -> ../../.necodemicon/memory/<nombre>   (junction/symlink)
    repos/<repo>/                  # clone o worktree
```

Manifiesto de ejemplo:

```yaml
name: checkout-platform
assistants: [claude, opencode, codex, gemini]
runtime: runtimes/{workspace}      # usa "." para generar en la raíz del proyecto
marketplace: [builtin, github:org/marketplace-repo]
templates: ["builtin#templates/basic"]
repos:
  - { name: spa-checkout, source: github:org/spa-checkout@main, mode: clone, depth: 1 }
rules: [language-es]
mcps: [context7, { name: interno, from: github:org/marketplace-repo }]
memory: { name: wiki, system: karpathy }
```

## Qué genera cada asistente

| Recurso | Claude Code | OpenCode | Codex CLI | Gemini CLI | Qwen Code | GitHub Copilot |
|---|---|---|---|---|---|---|
| Reglas + memoria | `AGENTS.md` vía `CLAUDE.md` (`@AGENTS.md`) | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` vía `GEMINI.md` (`@./AGENTS.md`) | `AGENTS.md` vía `QWEN.md` | `AGENTS.md` + `.github/copilot-instructions.md` |
| Agentes | `.claude/agents/` | `.opencode/agents/` (subagent) | `.codex/agents/` + sección en AGENTS.md | `.gemini/agents/` | `.qwen/agents/` | `.github/agents/*.agent.md` |
| Skills | `.claude/skills/` | `.opencode/skills/` (o `.agents/skills/` si Codex está activo) | `.agents/skills/` | `.gemini/skills/` | `.qwen/skills/` | `.github/skills/` (o `.claude/skills/` si Claude está activo) |
| Prompts | `.claude/commands/` | `.opencode/commands/` | skills `prompt-<nombre>` | `.gemini/commands/*.toml` | `.qwen/commands/*.toml` | `.github/prompts/*.prompt.md` |
| MCPs | `.mcp.json` | `opencode.json` | `.codex/config.toml` | `.gemini/settings.json` | `.qwen/settings.json` | `.vscode/mcp.json` y `.copilot/mcp-config.json` |
| Hooks | `.claude/settings.json` | plugin `.opencode/plugins/neco-hooks.js` | no soportado (aviso) | `.gemini/settings.json` | no soportado (aviso) | no soportado (aviso) |
| [Permisos](#permisos-de-los-agentes) | `.claude/settings.json` | `opencode.json` | `.codex/config.toml` | `.gemini/settings.json` | `.qwen/settings.json` | `--allow-tool`/`--deny-tool` al lanzarlo |

Eventos de hook: `session-start`, `pre-tool`, `post-tool`, `prompt-submit`, `stop`. El `matcher` admite alias comunes (`shell`, `edit`, `read`) que se traducen al nombre de herramienta de cada asistente.

## Memoria

```bash
neco memory systems                     # sistemas disponibles
neco memory add karpathy                # una sola memoria por proyecto: crea .necodemicon/memory/wiki
neco memory ingest docs/adr-12.md       # copia una fuente a raw/ (pendiente de ingest)
neco memory note "texto" --title "Reunión"
neco memory status
neco memory lint                   # enlaces rotos, huérfanas, frontmatter, fuentes sin ingest
neco memory search postgres
```

### Versionado
La memoria tiene **su propio repositorio git** en su carpeta (`.necodemicon/memory/<sistema>/`), independiente del del proyecto, que lo ignora. `neco memory note`, `ingest`, `neco decide` y las ediciones del dashboard guardan un commit solos; si el asistente edita ficheros, él (o tú) ejecuta `neco memory commit "qué cambió"`. `neco memory log` lista el historial y `neco memory status` avisa de los cambios sin guardar. Para compartirla con el equipo, añade un remoto dentro de esa carpeta (`git remote add origin …`).

### `karpathy` — LLM Wiki
Basado en el patrón *LLM Wiki* de Andrej Karpathy: el LLM mantiene una wiki markdown en lugar de usar RAG.

- `raw/` — fuentes inmutables · `wiki/{sources,entities,concepts}/` — páginas que escribe el LLM
- `index.md` — catálogo que el LLM lee primero · `log.md` — registro `## [YYYY-MM-DD] op | título`
- `SCHEMA.md` — convenciones y flujos **ingest / query / lint**

Al instalar se generan para cada asistente: instrucciones en `AGENTS.md`, una skill `memory-<nombre>` y los comandos `/<nombre>-ingest`, `/<nombre>-query`, `/<nombre>-lint` y `/<nombre>-save`.

### `notes` — MEMORY.md
Un único fichero con hechos fechados por tema; comando `/<nombre>-remember`.

### Añadir un sistema nuevo
Crea `src/memory/<id>.js` con la interfaz `{ id, name, description, init, pages, raw, status, addSource, lint, instructions, prompts, search }` (`addSource` y `search` pueden ser async; `fields`, opcional, declara los campos extra `{ name, label, placeholder, hint }` que pide el formulario y `neco memory add --campo valor`) y regístralo en `src/memory/index.js`. La CLI, la consola web y los generadores lo usan automáticamente.

## Dashboard

`neco dashboard [--port 8765] [--host 127.0.0.1] [--no-open] [--allowed-origin URL] [-w ws]`. Un solo servidor sirve todos tus proyectos (`/p/<id>/…`), con la piel arcana del Necodemicon original (oscura o clara) y su cultista.

`neco start [carpeta] [--port P] [--no-open] [-w ws]` (o solo `neco` dentro de un proyecto) abre otro servidor solo para un proyecto, en el puerto 4667 o el siguiente libre: la pantalla de proyectos lleva a él y los demás ni se ven ni se abren.

- **Proyectos** (portada): crear un proyecto nuevo (carpeta, plantilla, asistentes, memoria, documentación), abrir una carpeta existente, recientes y favoritos; **Asistentes** del equipo (instalar, actualizar, iniciar sesión, desinstalar); **Marketplaces** para todos los proyectos; **Ajustes** del equipo y **Novedades**.
- **Inicio** del proyecto: primeros pasos, trabajo del planner, salud, asistentes, conocimiento y recursos.
- **Planner** integrado. **Asistentes**: activar, elegir el de por defecto, lanzar (terminal integrada o ventana aparte) y chat web de OpenCode.
- **Recursos** (agentes, skills, reglas, prompts, MCP, hooks, herramientas, componentes) y **Marketplace** con filtros, detalle y añadir o quitar en un clic.
- **Memoria**: páginas con editor y enlaces, fuentes por incorporar, decisiones (sustituir una por otra), **historial** con diff y volver a una versión; revisar (lint) y preguntar a la memoria.
- **Workspace**: el proyecto y sus apps (en `workspace/`), cada una con su README (índice, búsqueda, secciones plegables, copiar código), su CHANGELOG (Keep a Changelog, con filtros y línea de tiempo), su **git** (cambios con diff y commit, historial con gráfico de ramas, cherry-pick, revert, reword, squash, reset, ramas, rebase y conflictos, remotos, apartado), sus TODOs y su documentación. **TODOs**: lo pendiente en el código de todas las apps, para abrirlo en su línea o copiarlo para la IA.
- **Editor** (VS Code web o el de escritorio), **Documentación** (`docs/` con editor y web Docusaurus), **Servicios** (Docker), **Secretos**, **Actividad** (sesiones, uso y coste, pull requests, revisiones y evaluaciones).
- **Ajustes** del proyecto: datos y workspaces, compartir la configuración (sync), manifiesto, ficheros generados, dónde está cada cosa y diagnóstico con arreglos en un clic.

Seguridad: escucha solo en `127.0.0.1`, rechaza cabeceras `Host` no locales (DNS rebinding) y las mutaciones exigen la cabecera `X-Neco` (CSRF).

## Config sync

La configuración del equipo (`.necodemicon/`: manifiestos, recursos locales y memoria) vive en una **rama dedicada del repositorio de la aplicación** (por defecto `neco`). `.necodemicon/` pasa a ser un repo git propio con ese remoto; `cache/` queda ignorado y, si la raíz del proyecto es también un repo git, se añade `.necodemicon/` a su `.gitignore`.

```bash
neco sync setup https://github.com/org/app.git [--branch necodemicon] [--mode push|pull-request]
neco sync                 # estado (hace fetch; --no-fetch para no tocar la red)
neco sync pull            # FETCH AND FAST-FORWARD
neco sync publish -m "…"  # commit + push, o rama necodemicon-update/<fecha> + PR en modo pull-request
neco sync resolve [--strategy merge|ours|theirs]   # integra el remoto cuando hay divergencia
neco sync resolve --continue | --abort             # tras editar los conflictos
neco sync save-branches   # UPDATE SAVED BRANCHES
neco sync diff
```

- **Primera vez**: si la rama no existe en el remoto → **PUBLISH** de la configuración local; si existe → **PULL** (la del equipo sustituye a la local, que se copia a `.necodemicon/cache/pre-sync-*`). El modo definido por el equipo prevalece.
- **Estados**: `IN SYNC`, `AHEAD`, `BEHIND`, `CAMBIOS LOCALES`, `DIVERGED`, `CONFLICTO`, `SIN PUBLICAR`, `SIN CONFIGURAR`.
- En modo `push`, publicar se rechaza si el remoto va por delante. En `pull-request` se usa `gh pr create` si está disponible; si no, se devuelve el enlace de comparación de GitHub.
- **Repository branch backup**: compara la rama guardada (`ref`) de cada repo en cada workspace con la rama actual del runtime; *update saved branches* la guarda en el manifiesto (los repos heredados del root se actualizan desde el root).
- Rama y modo se guardan también en `.necodemicon/.git/config`, así los comandos de sync funcionan aunque el manifiesto tenga marcas de conflicto.
- En la consola web: botón **Config sync** en la cabecera con el estado (CHECKING → IN SYNC/DIVERGED…), y panel con los datos, los cambios locales con diff, un editor de conflictos (continuar/abortar el merge), el backup de ramas y las acciones.

## Herramientas (scripts)

Herramientas con ciclo de vida que el equipo declara una vez: se instalan, se actualizan, tienen health check y exponen *goals* (acciones con nombre e inputs). Son un tipo de recurso más (`tools`): vienen del marketplace, de plantillas o de `.necodemicon/resources/tools/<nombre>/`.

```bash
neco add tool context-size
neco tools                         # estado (INSTALLED/MISSING), health (HEALTHY/UNHEALTHY) y alcance (WORKSPACE/GLOBAL)
neco tools info ripgrep
neco tools install ripgrep         # también update / uninstall
neco tools health git-stats
neco tools goals git-stats
neco tools run git-stats summary days=7
neco tools config git-stats repos=app,api
```

Descriptor `tools/<nombre>/tool.yaml`:

```yaml
description: Búsqueda en código
version: 14.x
scope: global                 # global (una vez por máquina) | workspace
check: rg --version           # exit 0 => INSTALLED (sin check se usa el registro de necodemicon)
install:                      # string o { windows: …, posix: … }
  windows: winget install --id BurntSushi.ripgrep.MSVC -e
  posix: brew install ripgrep
update: …
uninstall: …
health: rg --version          # exit 0 => HEALTHY
config: { repos: all }        # valores por defecto; se sobrescriben en el manifiesto
goals:
  - name: search
    description: Busca un patrón
    inputs:
      - { name: pattern, required: true }
      - { name: path, default: repos, enum: [repos, .] }
    run: rg -n {{input.pattern}} {{input.path}}
```

- Variables: `{{toolDir}}`, `{{root}}`, `{{runtime}}`, `{{workspace}}`, `{{config.X}}`, `{{input.X}}`. Se sustituyen **ya entrecomilladas** (no las pongas entre comillas) y también están en el entorno: `NECO_TOOL_DIR`, `NECO_RUNTIME`, `NECO_CONFIG_X`, `NECO_INPUT_X`… Para valores no fiables es preferible leerlos del entorno.
- Los comandos se ejecutan en el runtime (alcance workspace) o en la carpeta de la herramienta (global). El registro de instalación está en `.necodemicon/cache/tools-<ws>.json` o en `~/.necodemicon/tools.json` (`NECO_HOME` para cambiarlo).
- En el manifiesto se admiten la lista (`tools: [git-stats]`) y el formato mapa con configuración (`tools: { git-stats: { repos: all } }`).
- `neco install` añade a `AGENTS.md` una sección con las herramientas y sus goals para que los asistentes las usen (requiere `neco` en el PATH: `npm link`). **No** ejecuta instaladores: eso siempre lo decides tú con `neco tools install`.
- Marketplace integrado: `context-size` (tokens aproximados del contexto generado por asistente), `git-stats` (actividad de los repos) y `ripgrep` (global, instaladores winget/brew/apt).
- Consola web: sección **Herramientas (scripts)** con estado, health y alcance; instalar/actualizar/desinstalar (muestra el comando y pide confirmación antes de ejecutarlo), goals con formulario de inputs y salida en vivo, detalles y edición de la configuración.

## Terminal integrada

La consola incluye una terminal real (botón **Terminal** del pie): un panel inferior con pestañas, redimensionable y maximizable.

- **+ Runtime** abre una shell en el runtime del workspace; **+ Proyecto**, en la raíz. En Windows es PowerShell; en Linux/macOS, `$SHELL`.
- Lanzar un asistente: el botón **Lanzar ▸** de cada tarjeta lo abre en la terminal integrada; **⌄** permite elegir entre terminal integrada o externa (la elección se recuerda).
- Las sesiones viven en el servidor: si recargas la página, se reconectan con su historial. Al cerrar la consola (`Ctrl+C`) se terminan todas.
- `neco` está disponible en el PATH de estas terminales aunque no hayas hecho `npm link`, así los asistentes lanzados ahí pueden usar `neco tools run …`.
- Doble clic en una pestaña para renombrarla.
- Usa un PTY real (`@lydell/node-pty`, dependencia opcional con binarios precompilados), así que las interfaces a pantalla completa de los asistentes se ven bien. Si no se puede instalar, hay un modo básico con tuberías (avisa en el panel) en el que las TUI no funcionan bien.
- Seguridad: el WebSocket (`/api/terminal/<id>`) solo acepta conexiones con `Host` local, `Origin` de la propia consola (o el de `--allowed-origin`) y un token aleatorio que se genera en cada arranque. Sin esto, cualquier web abierta en tu navegador podría obtener una shell.

## Apps nuevas desde plantillas

`neco create` crea una app a partir de una plantilla (`apps/<nombre>/app.yaml` + `template/` en cualquier marketplace), rellenando `{{neco.variable|filtro}}` en contenidos y rutas. Funciona fuera de un proyecto con los marketplaces globales:

```bash
neco marketplace add ../neco-componentes --global
neco create                          # plantillas disponibles
neco create show web-cv              # descripción y variables
neco create web-cv mi-web nombre="Ana García" dominio=anagarcia.dev --git
```

Detalles (variables, filtros, renombres, cómo hacer una plantilla): `website/docs/guias/plantillas-apps.md`.

## Invocar: `neco summon`

Un solo verbo para traer cualquier cosa de Necodemicon. Traduce a los comandos de siempre, así que todo se puede hacer también a mano.

```bash
neco summon                        # lista de lo que se puede invocar
neco summon planner .              # proyecto con planner en la carpeta (la crea si no existe)
neco summon app --web-viaje .      # app nueva desde una plantilla (= neco summon app web-viaje .)
neco summon service postgres redis # servicios de desarrollo con Docker
neco summon component toast src/ui # componente o snippet de la biblioteca
neco summon agent architect "tarea"
neco summon mcp sentry             # añade un recurso (skill, mcp, rule, hook, tool)
neco summon memory karpathy        # memoria para la IA
neco summon claude                 # abre un harness (claude, opencode, codex, gemini, qwen, copilot)
neco summon code                   # VS Code en el navegador
neco summon secret GITHUB_TOKEN    # guarda un secreto (lo pide sin mostrarlo)
```

## Servicios (Docker)

Bases de datos, colas y observabilidad para desarrollar. Catálogo en `marketplace/services/*.yaml` (postgres, mysql, mongodb, redis, valkey, mailpit, minio, rabbitmq, qdrant, meilisearch, grafana-lgtm, keycloak) o propios en `.necodemicon/resources/services/`.

```bash
neco service catalog
neco service up postgres          # lo añade al manifiesto (services:) y lo arranca
neco service list                 # estado, puertos y cadena de conexión
neco service logs postgres
neco service down                 # para todos (los datos quedan en volúmenes)
```

Se genera `.necodemicon/services/compose.yaml` (versionable: no contiene contraseñas). Las contraseñas son secretos `{{secret:POSTGRES_PASSWORD|valor-de-desarrollo}}`: si no los guardas se usa el valor de desarrollo. Los puertos solo escuchan en `127.0.0.1`. AGENTS.md lista los servicios y cómo conectarse, sin contraseñas.

## Secretos

Claves, tokens y contraseñas cifrados (AES-256-GCM) **fuera del repositorio**, en `~/.necodemicon/secrets/`. La IA ve el nombre, nunca el valor.

```bash
neco secrets set GRAFANA_TOKEN            # lo pide sin eco (o: echo valor | neco secrets set X)
neco secrets set OPENAI_API_KEY --global  # compartido por todos tus proyectos
neco secrets list                         # nombres, nunca valores
neco secrets exec -- npm run deploy       # el comando recibe los secretos como variables de entorno
neco secrets exec --only A,B -- cmd "{{secret:A}}"
neco secrets scan --staged                # busca secretos en lo preparado para commit
neco secrets protect                      # pre-commit en el repo del proyecto y en los de los workspaces
```

- **MCP**: `secrets: [GRAFANA_SERVICE_ACCOUNT_TOKEN]` o `{{secret:X}}` en `args`, `env` o `headers`. `neco install` los lanza con `neco secrets exec --only …`, así el `.mcp.json` generado (que la IA puede leer) no lleva el valor. Los remotos con cabeceras secretas pasan por `mcp-remote`.
- **Para que no se versionen**: `neco init` e `install` añaden `.env`, `.env.*` (salvo `.env.example`) y `*.pem` al `.gitignore`; el pre-commit bloquea claves conocidas (AWS, GitHub, GitLab, Anthropic, OpenAI, Google, Slack, Stripe, JWT, claves privadas, URLs con contraseña), ficheros `.env` y los valores exactos de tus secretos. Falso positivo: `git commit --no-verify`.
- **Para que la IA no los lea**: AGENTS.md le dice cómo trabajar con secretos y Claude Code recibe reglas `deny` para `.env` y el almacén.
- Límite honesto: protege de commits accidentales y de que la IA lea un valor en un fichero; un proceso con tu usuario que lea la clave a propósito podría descifrarlos.

## Código (VS Code web)

`neco code` (o la vista **Código** del dashboard) abre VS Code en el navegador sobre el proyecto: explorador, búsqueda, editor, Git, editor de conflictos y extensiones. Usa `code serve-web`; si el equipo no tiene VS Code, descarga una vez el CLI oficial (~10 MB) en `~/.necodemicon/vscode` y este baja el servidor web la primera vez. En el dashboard se sirve a través del propio servidor (`/code/`), solo en `127.0.0.1` y con token aleatorio.

## Git en el dashboard

Vista **Git**, para el repo del proyecto y los de cada workspace:

- **Cambios**: preparar, quitar, descartar, ver el diff de cada fichero, commit y **amend**, stash.
- **Historial**: diff de cada commit; **reword** de cualquier commit (no solo el último), **squash** hasta HEAD, cherry-pick, revert, reset soft/mixed/hard, crear rama o checkout en un commit.
- **Ramas**: crear, checkout (también de remotas), **renombrar**, merge, **rebase**, borrar (local y remota).
- **Conflictos**: durante un merge, rebase o cherry-pick, por fichero: «Nuestra», «Suya» o «Resuelto» tras editarlo en Código; continuar, saltar o abortar.
- **Remotos**: fetch, pull (merge o rebase), push / publicar rama, force push con `--force-with-lease`, añadir/quitar remotos y **fork** en GitHub (`gh repo fork`).

## IA: harnesses y chat

Vista **IA**: cada harness (Claude Code, OpenCode, Codex CLI, Gemini CLI, Qwen Code, GitHub Copilot) con su versión, instalar/actualizar (npm global, en la terminal integrada), activarlo y abrir su TUI. Muestra qué ficheros de configuración genera Necodemicon para cada uno (agentes, skills, prompts, MCPs y hooks traducidos a su formato).

**Chat web de OpenCode**: arranca `opencode serve` en el runtime del workspace (solo local, con contraseña aleatoria) y lo muestra dentro del dashboard; entra con un enlace de emparejamiento de un solo uso, sin escribir la contraseña. Abre el dashboard en `127.0.0.1` (lo hace solo si entras por `localhost`).

## Hooks

En **Recursos → Hooks**, «Nuevo hook» y «Editar» abren un formulario: cuándo (`session-start`, `prompt-submit`, `pre-tool`, `post-tool`, `stop`), sobre qué herramientas (`edit`, `shell`, `read`… se traducen al nombre de cada harness), comando y timeout. Se guarda en `.necodemicon/resources/hooks/<nombre>.yaml`; editar uno del marketplace crea una copia local que lo sustituye.

## MCP de Necodemicon

Todo proyecto trae el MCP `necodemicon` en sus asistentes: herramientas para leer y buscar en el código, la documentación, la memoria, las decisiones, los servicios, git y el planner (`planner_*`). Cada llamada queda en `.necodemicon/logs/mcp/` y se ve en la página **MCP** (buscar, filtrar, ordenar, ver el detalle y borrar), o con `neco mcp log`. Otras apps del equipo lo usan con `neco mcp serve --dir <proyecto>`; ChatGPT, Claude y Gemini, con el acceso remoto (`neco mcp remote on` y un túnel): cada conexión nueva se aprueba en el dashboard con un código. Guía: `website/docs/guias/mcp-necodemicon.md`.

## Actividad y oficina

Los asistentes con hooks (Claude Code, Gemini CLI, Grok Build y OpenCode) apuntan lo que hacen con `neco-hook` en `.necodemicon/logs/activity/`. La **Oficina** lo enseña en directo (un puesto por sesión: trabajando, te espera o en pausa), **Actividad → Registro** junta sus eventos con los commits y **Actividad → Código** cuenta las líneas de la IA frente a las de personas (exacto con Git AI, estimado sin él). `neco activity off` quita los hooks. Guía: `website/docs/guias/actividad.md`.

## Asistente por defecto

Los proyectos nuevos empiezan con `assistants: [opencode, claude]` y `default: opencode`. `neco assistants default <id>` (o «Hacer por defecto» en el dashboard) lo cambia. Es el que usan `neco work`, `review`, `eval` y los agentes cuando no se indica `--assistant`.

## Del ticket al PR

`neco work TIEN-1` crea (o reutiliza) la rama `tien-1-<título>` en los repos del ticket (su campo «Repos» del planner; si no tiene, la raíz del proyecto). Con `--worktree`, la rama va a `runtimes/<ws>/worktrees/TIEN-1/<repo>` y el asistente trabaja ahí, sin tocar tu copia de trabajo. `--no-branch` trabaja en la rama actual.

`neco pr TIEN-1 [--draft]` sube la rama y abre el PR con `gh` (sin `gh`, da el enlace para abrirlo); comenta el enlace en el ticket y lo pasa a «En revisión». `neco work … --pr` lo hace al cerrar la sesión. `neco pr status` consulta los PRs: si están fusionados, el ticket pasa a «Hecho» y se quitan sus worktrees. Estado en `.necodemicon/work/<TICKET>.json`.

## Uso y coste

Al cerrar una sesión se leen sus tokens (Claude Code: `~/.claude/projects`; OpenCode: `opencode export`; Codex: `~/.codex/sessions`; Gemini, Qwen y Copilot no dejan datos) y se calcula el coste con `marketplace/catalog/pricing.yaml` (o `pricing:` en el manifiesto). Queda en la sesión y en el comentario del ticket. `neco usage [--issue ID] [--since 7d]` da los totales por ticket, asistente y día; en el dashboard, la tarjeta «Uso de IA».

## Revisión con IA

`neco review [TICKET] [--staged] [--base rama] [--assistant id] [--comment-pr]`: reúne el diff (rama del ticket frente a su base, el stage o el último commit), lo pasa al agente `code-reviewer` sin interfaz, guarda el informe en `.necodemicon/reviews/`, lo comenta en el ticket y, con `--comment-pr`, en el PR.

## Permisos de los agentes

```yaml
permissions:
  profile: standard          # strict | standard | open
  allow: [shell:npm test]
  deny: [shell:rm -rf, web, mcp:github]
```

Reglas `herramienta[:patrón]` con `shell`, `edit`, `read`, `web` y `mcp`; `deny` gana a `allow`. Se traducen a cada asistente (tabla de arriba) y se pueden fijar por agente con `permissions:` en su frontmatter. Lo que un asistente no puede expresar se avisa en `neco install`.

## Evaluación de agentes y prompts

`.necodemicon/evals/<nombre>.yaml` con `target: agent:<n>` o `prompt:<n>`, un `fixture` y casos con comprobaciones (`output_contains`, `output_matches`, `run`, `file`/`contains`, `file_absent`). `neco eval run` ejecuta cada caso en una carpeta temporal con el asistente sin interfaz y guarda el resultado con la huella del recurso; `neco eval compare` muestra qué casos cambian entre versiones. `neco eval new <n> --example code-reviewer` parte de un ejemplo.

## Galería de componentes

**Recursos → Componentes**: miniaturas de las vistas previas, filtros (texto, tipo, stack, etiqueta), estado del último test, «Probar todos» y diseño incrustado (Figma, Penpot). `neco component new <n> [--snippet] [--stack a,b] [--design URL]` crea el esqueleto con test y vista previa.

## Install incremental

`neco install` solo escribe los ficheros nuevos o cambiados y lo resume («N nuevos · M actualizados · K sin cambios · R eliminados»). `--dry-run` lista qué cambiaría; `--keep-edited` no pisa los ficheros generados que has editado a mano (sin él, se guarda copia en `runtimes/<ws>/.neco-backup/`).

## Doctor

`neco doctor` revisa además: runtime desactualizado respecto a `.necodemicon/`, versión de cada harness y asistente por defecto, `gh` (para `neco pr`), Docker si hay servicios, pre-commit de secretos, memoria con fuentes por ingerir, worktrees de tickets fusionados y evals que fallan. `--deep` conecta con los MCP y ejecuta los tests de los componentes.

## Versión y novedades

En el dashboard, la versión de la cabecera (o **Necodemicon → Versión y novedades**) abre la versión instalada y un timeline de cambios, de la más reciente a la más antigua, agrupados por versión y día, con filtros (novedades, correcciones, documentación, otros). Sale del historial de Git de Necodemicon (Conventional Commits; una versión se cierra con un tag `vX.Y.Z` o un commit `chore: versión X.Y.Z`); sin Git, de `changelog.json`, que genera `npm run setup`. En la CLI: `neco version --changelog`.

## Automatizaciones (pendiente)

La intención es añadir automatizaciones del proyecto: disparadores (cron, cambios en ficheros, eventos de git, estado de un ticket, fin de una sesión de IA) que lancen acciones (comandos, agentes, prompts, hooks, servicios). Candidatos open source a integrar: Node-RED (Apache-2.0, se puede embeber en el servidor de Necodemicon con nodos propios) o un formato YAML propio versionable; n8n y Activepieces como servicios aparte. Aún no está implementado.

## Marketplace

Cualquier carpeta o repo git con `agents/ rules/ prompts/ skills/<n>/SKILL.md hooks/*.yaml mcps/*.yaml tools/<n>/tool.yaml templates/<t>/template.yaml`. El integrado está en `marketplace/`.

## Pendiente respecto a la especificación
- Automatizaciones del proyecto (ver «Automatizaciones (pendiente)»).

## Tests

```bash
npm test
```
