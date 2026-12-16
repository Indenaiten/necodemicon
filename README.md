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
| `neco dashboard` | Dashboard web |
| `neco planner` | Abre el planner; `neco planner help` para sus comandos |
| `neco planner import <carpeta>` | Trae un tablero de Necodemicon 1.x sin tocar el original |
| `neco add mcp planner` | Da a los agentes acceso a los tickets |
| `neco clone <url>` | Clona un repositorio dentro del proyecto |
| `neco add agent architect`, `neco install` | Añade recursos y genera la configuración de cada asistente |
| `neco agent run architect "tarea"` | Invoca un agente |
| `neco docs init`, `neco docs start` | Documentación con Docusaurus |

Guía del resto de comandos: [USO.md](USO.md).

## Qué se guarda en el proyecto

```
.necodemicon/   manifest.yaml, resources/, memory/, planner/, docs/
runtimes/       generado por `neco install`; no se versiona
```

## Estructura de este repositorio

`src/` núcleo y CLI · `web/` dashboard · `planner/` planner (TypeScript y React) ·
`marketplace/` recursos incluidos · `website/` documentación · `test/` pruebas.

Asistentes: Claude Code, OpenCode, Codex CLI y Gemini CLI. GitHub Copilot aún no.
