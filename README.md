# Necodemicon 2

Framework de desarrollo con IA. Se inicia en la carpeta de un proyecto y lo reúne todo en un solo sitio, tu equipo:
planner, asistentes de IA con sus agentes, skills, MCP y memoria, código, documentación, notas, API, servicios con
Docker, scripts y secretos.

## Instalar con un solo comando

No hace falta nada instalado: trae Node.js y Git si faltan, instala la última versión y abre el dashboard, desde el
que se instala el resto (asistentes, Docker, Java, Python, motores de memoria, servicios…).

```powershell
irm https://raw.githubusercontent.com/Indenaiten/necodemicon/main/scripts/install.ps1 | iex
```

```bash
curl -fsSL https://raw.githubusercontent.com/Indenaiten/necodemicon/main/scripts/install.sh | bash
```

## Instalar la versión compilada a mano

```powershell
pnpm add -g github:Indenaiten/necodemicon#release
```

La rama `release` tiene la última versión publicada, con el planner compilado. Para actualizar: `neco update`
(`neco update --check` solo consulta si hay versión nueva; también se avisa en el dashboard).

## Publicar una versión

Se trabaja en `develop`, que no publica nada: al subir (y en cada pull request) la action
[`tests`](.github/workflows/tests.yml) pasa las pruebas de Necodemicon y del planner y dice qué versión saldría.
Cuando está listo, se mergea en `main` y la action [`release`](.github/workflows/release.yml) hace el resto:

1. Calcula la versión con los commits desde el último tag (Conventional Commits): `tipo!:` o `BREAKING CHANGE`
   sube la mayor, `feat` la menor y cualquier otro cambio el parche. Un pie `Release-As: 3.0.0` en un commit la fija a mano.
2. Pasa los tests, compila el planner y crea el tag `vX.Y.Z`.
3. Publica la rama `release` (lo que se instala) y la release de GitHub con las novedades.

```powershell
git checkout main
git merge develop
git push origin main
```

`node scripts/release.mjs plan` dice qué versión saldría. Si no hay commits nuevos desde el último tag, no se publica nada;
si algo falla a mitad, se relanza la action a mano y retoma el tag ya creado. En el código fuente la versión sale del
último tag (`neco --version` da, por ejemplo, `2.1.0-3-gabc1234`).

## Instalar desde el código fuente

```powershell
npm run setup
```

```powershell
npm link
```

`npm link` sustituye el comando `neco` de Necodemicon 1.x si estaba instalado.

## Usar

Lo más cómodo es el **dashboard**: `neco` lo abre en el navegador. Desde él se crean y abren
proyectos, se instalan y actualizan los asistentes (OpenCode, Claude Code, Codex, Gemini CLI, Qwen Code,
Copilot, Grok Build, Kilo Code, Kiro, Kimi Code, Mistral Vibe, Muse Code y OpenHarness) y las herramientas del
equipo (Git, Docker, Node.js, Java, Maven, Python, uv, Go…), y se maneja todo lo del proyecto: planner, recursos y marketplace, memoria con su
historial, repositorios, Git (cambios, historial con ramas, rebase, conflictos, apartado),
VS Code en el navegador, un catálogo de piezas reutilizables con versiones, documentación, notebook al estilo de Notion,
sitios guardados, capturas y diagramas, especificaciones OpenAPI, servicios con Docker, scripts, secretos (en tu equipo,
cifrados en git o en tu gestor), actividad de la IA
(la oficina en directo, el registro, cuánto código escribe la IA frente a las personas, sesiones, coste, pull
requests, revisiones y evaluaciones), el MCP de Necodemicon con su registro de llamadas y el acceso desde ChatGPT,
Claude o Gemini, sincronización y diagnóstico.
`Ctrl+K` busca y ejecuta cualquier cosa; `Ctrl+J` abre la terminal integrada. **Ayuda** tiene todas las guías, y el **?**
junto al título de cada página abre la suya.

La CLI hace lo mismo desde la terminal:

| Comando | Qué hace |
|---|---|
| `neco init <nombre> [--folder carpeta]` | Crea la carpeta (con el nombre del proyecto, o la de `--folder`) y el proyecto dentro, con los valores por defecto; sin nombre, usa la carpeta actual |
| `neco init -i` | Lo mismo, preguntando los ajustes iniciales: asistentes, memoria, planner, docs, permisos y repositorio remoto |
| `neco update [--check]` | Actualiza Necodemicon a la última versión publicada |
| `neco summon <qué> …` | Invoca cualquier cosa: `app api-node apps/api`, `service postgres`, `component toast`, `doc rfc "Pagos"`, `ticket "…"`, `claude`… |
| `neco dashboard` | Dashboard web de todos los proyectos de este equipo |
| `neco start [carpeta]` | Dashboard solo de un proyecto: el de la carpeta en la que estás o el que indiques (`neco` a secas hace lo mismo dentro de un proyecto) |
| `neco planner` | Abre el planner; `neco planner help` para sus comandos |
| `neco planner import <carpeta>` | Trae un tablero de Necodemicon 1.x sin tocar el original |
| `neco add mcp planner` | Da a los agentes acceso a los tickets |
| `neco clone <url>` | Clona un repositorio dentro del proyecto |
| `neco add agent architect`, `neco install` | Añade recursos y genera la configuración de cada asistente |
| `neco work TIEN-1 [--worktree] [--pr]` | La IA trabaja en un ticket, en su rama: lo pasa a «en curso» y deja en él tiempo, commits y coste |
| `neco pr TIEN-1`, `neco pr status` | Abre el PR del ticket; cuando se fusiona, el ticket pasa a «Hecho» |
| `neco review TIEN-1` | Revisión con IA del diff del ticket (o `--staged`) |
| `neco usage --since 7d` | Tokens y coste de la IA por ticket y asistente |
| `neco eval run rev` | Evalúa un agente o prompt con casos y comprobaciones |
| `neco assistants default claude` | Asistente por defecto (OpenCode en los proyectos nuevos) |
| `neco agent run architect "tarea"` | Invoca un agente |
| `neco catalog`, `neco catalog use toast src/ui` | Piezas probadas para reutilizar: interfaz, snippets, apps base y plantillas de documentos |
| `neco create web-viaje mi-viaje nombre=…` | Crea una app nueva desde una plantilla (también fuera de un proyecto) |
| `neco decide "Usar Vite"` | Registra una decisión |
| `neco doctor [--deep]` | Comprueba el equipo y el proyecto |
| `neco version --changelog` | Versión y novedades (también en el dashboard) |
| `neco docs init`, `neco docs start` | Documentación con Docusaurus |
| `neco service up postgres` | Servicios de desarrollo con Docker (sin contraseñas en el compose) |
| `neco scripts`, `neco scripts run dev --app web` | Los comandos de cada app (`package.json`, `Makefile`, `justfile`…) |
| `neco secrets set TOKEN`, `neco secrets protect` | Secretos cifrados fuera del repo (o con SOPS, pass, Infisical u OpenBao); pre-commit que impide versionarlos |
| `neco notebook`, `neco doc`, `neco pocket`, `neco api` | Notas, páginas de documentación, sitios guardados y especificaciones OpenAPI |
| `neco remote connect notebook usuario/repo` | Sincroniza notebook, pocket, catálogo o memoria con su repositorio |
| `neco code` | VS Code en el navegador (no hace falta tenerlo instalado) |
| `neco mcp log`, `neco mcp remote on` | Las llamadas de las IA al MCP de Necodemicon y el acceso remoto con OAuth |
| `neco activity`, `neco activity live`, `neco activity code` | Lo que hacen los asistentes y cuánto código escribe la IA |

El resto, en [la referencia de la CLI](website/docs/referencia/cli.md) y en las guías de [`website/docs`](website/docs), que son las
mismas que enseña el dashboard en **Ayuda** (`npm run docs` las abre como web).

## Dónde se guarda cada cosa

| Dónde | Qué | Por qué |
|---|---|---|
| Raíz del proyecto | `docs/` (documentación) y `docs/decisions/` (decisiones, si no hay memoria de decisiones), `media/`, `diagrams/`, `service/` (servicios propios) | Lo lee cualquiera en el repositorio, sin Necodemicon, y se versiona con el código |
| Raíz del proyecto, con su propio git | `notebook/`, `pocket/`, `catalog/` y las apps creadas en `workspace/` | Se sincronizan cada una con su repositorio, sin mezclarse con el del proyecto |
| `.necodemicon/` | `manifest.yaml`, `workspaces/`, `resources/`, `planner/`, `evals/`, `reviews/`, `services/` | La configuración de la IA del proyecto: se comparte con git o con `neco sync` |
| `.necodemicon/memory/` | La memoria (una por proyecto) | Tiene **su propio git**: historial, ver cambios y volver a una versión desde el dashboard |
| `.necodemicon/logs/` | Registros de las llamadas al MCP y de la actividad de los asistentes | Solo de este equipo; no se versionan y los viejos se borran |
| `runtimes/<ws>/` | Lo que leen los asistentes y los repositorios descargados | Se genera desde `.necodemicon/`; no se versiona |
| `~/.necodemicon/` (este equipo) | Secretos cifrados, lista de proyectos, preferencias, colecciones del marketplace para todos los proyectos, cachés y VS Code web | No debe salir del equipo o no es de ningún proyecto. `NECO_HOME` cambia la carpeta |

El dashboard lo enseña en *Ajustes → Dónde está cada cosa*.

## Estructura de este repositorio

`src/` núcleo y CLI · `web/` dashboard · `planner/` planner (TypeScript y React) ·
`marketplace/` recursos incluidos · `website/` documentación · `test/` pruebas.

Los logos de productos son de [Simple Icons](https://simpleicons.org) (CC0); las marcas son de sus dueños.
