---
title: Ficheros generados
description: Qué escribe neco install en el runtime.
---

# Ficheros generados

Ejemplo real: proyecto con los cuatro asistentes, la plantilla `basic` (2 reglas, 1 skill, 1 hook, memoria `wiki`) y el MCP `context7`. `neco install` genera 31 ficheros en `runtimes/root/`:

```
AGENTS.md                       reglas, memoria, repos y herramientas (común a todos)
CLAUDE.md                       @AGENTS.md
GEMINI.md                       @./AGENTS.md
.mcp.json                       MCPs de Claude Code
opencode.json                   MCPs de OpenCode
.neco-generated.json          lista de ficheros generados (para limpiar los obsoletos)

.claude/settings.json           hooks, MCPs activados, permisos de la memoria
.claude/skills/conventional-commits/SKILL.md
.claude/skills/memory-wiki/SKILL.md
.claude/commands/wiki-{ingest,query,save,lint}.md

.opencode/plugins/neco-hooks.js
.opencode/commands/wiki-{ingest,query,save,lint}.md

.agents/skills/conventional-commits/SKILL.md      Codex (y OpenCode cuando Codex está activo)
.agents/skills/memory-wiki/SKILL.md
.agents/skills/prompt-wiki-{ingest,query,save,lint}/SKILL.md
.codex/config.toml              MCPs de Codex

.gemini/settings.json           MCPs y hooks de Gemini
.gemini/skills/conventional-commits/SKILL.md
.gemini/skills/memory-wiki/SKILL.md
.gemini/commands/wiki-{ingest,query,save,lint}.toml

.memory/wiki  →  ../../.necodemicon/memory/wiki          enlace (junction en Windows)
repos/<repo>/                                        si hay repositorios
```

## Contenido de AGENTS.md

`AGENTS.md` es el fichero común que leen los cuatro asistentes (directamente o importado desde `CLAUDE.md`/`GEMINI.md`). Contiene, por este orden:

1. Los **repositorios** del workspace y dónde están.
2. Las **reglas**, cada una con su título.
3. Las **memorias**: dónde están y cómo usarlas.
4. Las **herramientas** del proyecto y cómo ejecutar sus goals.
5. Con Codex activo, la lista de **agentes**.

## Ver lo generado

```bash
neco install --dry-run       # lo que se generaría, sin escribir
```

En la consola web, **Ficheros generados** (pie de página) lista los ficheros del runtime con su contenido.

:::note
No edites el runtime a mano: la siguiente instalación sobrescribe los ficheros y borra los que ya no correspondan. Cambia el manifiesto o los recursos y vuelve a instalar.
:::
