# Necodemicon 2

Framework de desarrollo con IA. Se inicia en la carpeta de un proyecto y reúne planner,
agentes, skills, MCPs, prompts, memoria, repositorios y documentación.

## Instalar (desde esta carpeta)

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
| `neco` o `neco dashboard` | Dashboard web |
| `neco planner` | Abre el planner; `neco planner help` para sus comandos |
| `neco planner import <carpeta>` | Trae un tablero de Necodemicon 1.x sin tocar el original |
| `neco add mcp planner` | Da a los agentes acceso a los tickets |
| `neco clone <url>` | Clona un repositorio dentro del proyecto |
| `neco add agent architect`, `neco install` | Añade recursos y genera la configuración de cada asistente |
| `neco work TIEN-1` | La IA trabaja en un ticket: lo pasa a «en curso» y deja en él tiempo y commits |
| `neco agent run architect "tarea"` | Invoca un agente |
| `neco component use toast src/ui` | Copia un componente probado |
| `neco create web-viaje mi-viaje nombre=…` | Crea una app nueva desde una plantilla (también fuera de un proyecto) |
| `neco decide "Usar Vite"` | Registra una decisión |
| `neco doctor` | Comprueba el equipo y el proyecto |
| `neco docs init`, `neco docs start` | Documentación con Docusaurus |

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
