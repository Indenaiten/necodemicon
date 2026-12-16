---
title: ¿Qué es necodemicon?
description: Contexto de IA declarativo para Claude Code, OpenCode, Codex CLI y Gemini CLI.
---

# ¿Qué es necodemicon?

**necodemicon** es una CLI y una consola web local para **declarar una vez el contexto de IA de un proyecto** y generarlo en el formato nativo de cada asistente de programación:

- **Claude Code**
- **OpenCode**
- **Codex CLI**
- **Gemini CLI**

En lugar de mantener a mano `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.mcp.json`, `opencode.json`, `.codex/config.toml`, carpetas de skills, comandos y hooks para cada herramienta, describes lo que quieres en un **manifiesto YAML** y ejecutas `neco install`.

## Qué resuelve

| Problema | Cómo lo resuelve necodemicon |
|---|---|
| Cada asistente usa ficheros y formatos distintos | Un manifiesto común y un generador por asistente |
| El equipo copia reglas y prompts de proyecto en proyecto | Marketplace y plantillas reutilizables (locales o en git) |
| El asistente "olvida" entre sesiones | [Memoria persistente](guias/memoria.md) con sistemas enchufables |
| El contexto de varios repos está disperso | [Workspaces](guias/workspaces-repos.md) que montan los repos en un runtime aislado |
| Cada persona tiene una configuración distinta | [Config sync](guias/config-sync.md) en una rama del repo de la aplicación |
| Scripts de apoyo sin documentar | [Herramientas](guias/herramientas.md) con instalación, health check y goals |

## Cómo funciona, en una imagen

```
.necodemicon/manifest.yaml  ──►  neco install  ──►  runtimes/<workspace>/
  (fuente de verdad)                              AGENTS.md  CLAUDE.md  GEMINI.md
  plantillas, recursos,                           .claude/  .opencode/  .codex/  .gemini/
  repos, memoria, tools                           .memory/<nombre>  repos/<repo>
                                                        ▲
                                         aquí lanzas el asistente (neco run claude)
```

1. **Declaras** en `.necodemicon/` qué asistentes usas, qué recursos (agentes, skills, reglas, hooks, prompts, MCPs, herramientas), qué repositorios y qué memoria.
2. **Instalas**: neco resuelve plantillas y marketplaces y genera un **runtime** por workspace.
3. **Trabajas** lanzando el asistente dentro del runtime, desde la terminal o desde la [consola web](guias/consola-web.md).

## Siguientes pasos

- [Instalación](instalacion.mdx)
- [Primeros pasos](primeros-pasos.md): un proyecto funcionando en 5 minutos
- [Conceptos](conceptos.md): manifiesto, workspaces, runtime, recursos
