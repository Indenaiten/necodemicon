# Necodemicon 2

Framework de desarrollo con IA. Se inicia en la carpeta de un proyecto y reúne planner,
agentes, skills, MCPs, prompts, memoria, repositorios y documentación.

## Instalar la versión compilada

```powershell
npm install -g github:Indenaiten/necodemicon#release
# o
pnpm add -g github:Indenaiten/necodemicon#release
```

La rama `release` incluye el planner compilado y las dependencias se instalan
con el gestor de paquetes.

## Instalar desde el código fuente

```powershell
npm run setup
```

```powershell
npm link
```

`npm link` sustituye el comando `neco` de Necodemicon 1.x si estaba instalado.

## Usar (en la carpeta de tu proyecto)

| Comando | Qué hace |
|---|---|
| `neco init` | Crea `.necodemicon/` (manifiesto y planner) |
| `neco summon <qué> …` | Invoca cualquier cosa: `planner .`, `app --web-viaje .`, `service postgres`, `component toast`, `claude`, `code`… |
| `neco` o `neco dashboard` | Dashboard web |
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
| `neco component use toast src/ui`, `neco component new x` | Copia un componente probado o crea uno |
| `neco create web-viaje mi-viaje nombre=…` | Crea una app nueva desde una plantilla (también fuera de un proyecto) |
| `neco decide "Usar Vite"` | Registra una decisión |
| `neco doctor [--deep]` | Comprueba el equipo y el proyecto |
| `neco version --changelog` | Versión y novedades (también en el dashboard) |
| `neco docs init`, `neco docs start` | Documentación con Docusaurus |
| `neco service up postgres` | Servicios de desarrollo con Docker (sin contraseñas en el compose) |
| `neco secrets set TOKEN`, `neco secrets protect` | Secretos cifrados fuera del repo; pre-commit que impide versionarlos |
| `neco code` | VS Code en el navegador (no hace falta tenerlo instalado) |

El dashboard tiene además vistas de **Código** (VS Code web), **Git** (commits, amend, reword, squash, ramas, rebase, conflictos, stash, push/pull, fork), **IA** (instalar y configurar harnesses, chat web de OpenCode), **Servicios** y **Secretos**, una terminal integrada y editor de hooks.

**Pendiente**: automatizaciones del proyecto (disparadores → acciones), probablemente con Node-RED embebido o un formato YAML propio. Ver [USO.md](USO.md#automatizaciones-pendiente).

Guía del resto de comandos: [USO.md](USO.md) y la documentación en `website/` (`npm run docs`).

## Qué se guarda en el proyecto

```
.necodemicon/   manifest.yaml, resources/, memory/, planner/, docs/ (sessions/ no se versiona)
runtimes/       generado por `neco install`; no se versiona
```

## Estructura de este repositorio

`src/` núcleo y CLI · `web/` dashboard · `planner/` planner (TypeScript y React) ·
`marketplace/` recursos incluidos · `website/` documentación · `test/` pruebas.

Asistentes: Claude Code, OpenCode, Codex CLI, Gemini CLI y GitHub Copilot.
