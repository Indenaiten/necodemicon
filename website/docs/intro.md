---
title: ¿Qué es Necodemicon?
description: Framework de desarrollo con IA para Claude Code, OpenCode, Codex CLI, Gemini CLI, Qwen Code, GitHub Copilot, Grok Build, Kilo Code, Kiro CLI, Kimi Code, Mistral Vibe, Muse Code y OpenHarness, con planner, componentes y dashboard.
---

# ¿Qué es Necodemicon?

**Necodemicon** es un framework de desarrollo con IA. Lo inicias en una carpeta y desde ahí organizas todo el trabajo de un proyecto (aunque abarque varios repositorios):

- **Contexto de IA declarativo**: agentes, skills, reglas, hooks, prompts y MCPs se declaran una vez y se generan en el formato nativo de **Claude Code**, **OpenCode**, **Codex CLI**, **Gemini CLI**, **Qwen Code**, **GitHub Copilot**, **Grok Build**, **Kilo Code**, **Kiro CLI**, **Kimi Code**, **Mistral Vibe**, **Muse Code** y **OpenHarness**.
- **[Planner](guias/planner.md)**: tablero, sprints y tickets en Markdown dentro del propio proyecto.
- **[Sesiones de IA enlazadas a tickets](guias/sesiones-ia.md)**: `neco work TIEN-12` abre el asistente con el ticket y deja en él el tiempo y los commits de la sesión.
- **[Agentes y prompts invocables](guias/agentes-prompts.md)** desde la CLI o el dashboard, con el asistente que elijas.
- **[Componentes y snippets probados](guias/componentes.md)** que la IA reutiliza en vez de reescribir.
- **[Memoria](guias/memoria.md)** y **[registro de decisiones](guias/decisiones.md)** que sobreviven entre sesiones.
- **[Documentación con Docusaurus](guias/documentacion.md)** y un **[dashboard](guias/consola-web.md)** local que lo reúne todo.

## Cómo funciona

```
proyecto/
├─ .necodemicon/
│  ├─ manifest.yaml      ← asistentes, recursos, repos y memoria (fuente de verdad)
│  ├─ planner/           ← tickets, sprints y tablero (Markdown, versionado)
│  ├─ resources/         ← agentes, skills, componentes… propios
│  ├─ docs/              ← sitio Docusaurus (opcional)
│  └─ sessions/          ← sesiones de IA (local, no se versiona)
└─ runtimes/<workspace>/ ← lo que genera `neco install`; aquí trabaja el asistente
   AGENTS.md  CLAUDE.md  GEMINI.md  .claude/  .opencode/  .codex/  .github/  repos/
```

1. **Inicias** el proyecto: `neco init` crea `.necodemicon/` con su planner.
2. **Declaras** asistentes, recursos, repositorios y memoria, desde la CLI o el dashboard.
3. **Instalas**: `neco install` genera un runtime por workspace con la configuración de cada asistente.
4. **Trabajas**: `neco` abre el dashboard; `neco work <ticket>` lanza la IA sobre un ticket.

## Siguientes pasos

- [Instalación](instalacion.mdx)
- [Primeros pasos](primeros-pasos.md)
- [Conceptos](conceptos.md)
