---
title: Ficheros generados
description: Qué escribe Necodemicon en workspace/main para que cada asistente trabaje a su manera.
---

# Ficheros generados

A partir del manifiesto, Necodemicon escribe en `workspace/main/` lo que cada asistente espera encontrar. Es lo que hace `neco install`, y el dashboard solo cada vez que cambias algo.

Un proyecto con OpenCode, Claude Code, Codex y Gemini, la plantilla `basic` y el MCP `context7`:

```text
workspace/main/
├── AGENTS.md                      apps, reglas, memoria y herramientas (común a todos)
├── CLAUDE.md                      @AGENTS.md
├── GEMINI.md                      @./AGENTS.md
├── .mcp.json                      MCP de Claude Code
├── opencode.json                  MCP y permisos de OpenCode
├── .neco-generated.json           qué se ha generado, para saber qué ha cambiado
├── .claude/
│   ├── settings.json              hooks, permisos y acceso a la memoria
│   ├── skills/                    conventional-commits, memory-hechos, necodemicon
│   └── commands/hechos-remember.md
├── .opencode/
│   ├── plugins/neco-hooks.js
│   ├── skills/
│   └── commands/hechos-remember.md
├── .codex/config.toml             MCP y permisos de Codex
├── .agents/skills/                skills de Codex, y sus prompts como prompt-<nombre>
├── .gemini/
│   ├── settings.json              MCP y hooks de Gemini
│   ├── skills/
│   └── commands/hechos-remember.toml
├── .memory/hechos  →  .necodemicon/memory/hechos      un enlace
└── web/  api/ …                   las apps, cada una con su git
```

Lo que genera cada asistente está en [Asistentes](../guias/asistentes.md#qué-genera-cada-uno).

## Contenido de AGENTS.md

Es el fichero común: unos asistentes lo leen directamente y otros lo importan desde el suyo. Lleva, por este orden:

1. Las **apps** del workspace y dónde están.
2. Las **reglas**, cada una con su título.
3. La **memoria**: dónde está y cómo usarla.
4. Las **herramientas**, los servicios, el catálogo y los tickets, si los hay.
5. Con asistentes que no tienen agentes propios, la lista de **agentes**.

## Verlo antes y después

```bash
neco install --dry-run       # qué cambiaría, sin escribir nada
neco install                 # «3 nuevos · 2 actualizados · 9 sin cambios · 1 eliminado»
```

En el dashboard, **Ajustes → Ficheros generados** los lista con su contenido.

:::caution[No los edites a mano]
La siguiente instalación los sobrescribe y borra los que ya no correspondan. Cambia el manifiesto o los recursos. Si aun así has tocado alguno, Ajustes lo avisa, y `neco install --keep-edited` lo respeta.
:::

No van en git: se vuelven a generar en cualquier ordenador desde el manifiesto.
