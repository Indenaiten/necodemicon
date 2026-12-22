---
title: Formato de recursos
description: Cómo se escribe cada tipo de recurso.
---

# Formato de recursos

Los recursos propios van en `manifest/resources/<tipo>/`; en un marketplace, en `<tipo>/` desde su raíz. `neco new <tipo> <nombre>` crea el esqueleto de cualquiera de ellos.

## Agentes — `agents/<nombre>.md`

```markdown
---
description: Revisa cambios buscando bugs y problemas de seguridad.
tools: Read, Grep, Glob, Bash      # Claude Code
model: sonnet                      # opcional
claude: { color: blue }            # campos extra solo para Claude Code
opencode: { temperature: 0.1 }     # campos extra solo para OpenCode
gemini: {}                         # campos extra solo para Gemini CLI
qwen: {}                           # campos extra solo para Qwen Code
---
Eres un revisor de código senior…
```

El cuerpo es el prompt del agente. `description` es obligatoria: los asistentes la usan para decidir cuándo delegar. En OpenCode se generan en modo `subagent` salvo que indiques otro `mode`.

## Skills — `skills/<nombre>/SKILL.md`

```markdown
---
name: conventional-commits
description: Redacta mensajes de commit siguiendo Conventional Commits. Úsala cuando el usuario pida hacer un commit.
---
# Conventional Commits
…
```

La carpeta se copia entera, así que puede incluir scripts o ficheros de referencia junto a `SKILL.md`.

## Reglas — `rules/<nombre>.md`

```markdown
---
description: Responder y documentar en español.
title: Idioma
---
Responde al usuario en español…
```

Todas las reglas se concatenan en `AGENTS.md`, cada una bajo un encabezado con su `title` (o su nombre).

## Prompts — `prompts/<nombre>.md`

```markdown
---
description: Revisa los cambios pendientes de la branch actual
argument-hint: "[branch base]"
---
Revisa los cambios de la branch actual respecto a `$ARGUMENTS` (por defecto `main`).
```

Se convierten en comandos de barra (`/review-pr`). `$ARGUMENTS` es lo que escribe el usuario tras el comando; en Gemini se traduce a `{{args}}`.

## Hooks — `hooks/<nombre>.yaml`

```yaml
description: Ejecuta el linter tras editar ficheros.
event: post-tool            # session-start | pre-tool | post-tool | prompt-submit | stop
matcher: edit               # opcional: alias o nombre de herramienta (regex)
command: npm run lint --if-present --silent
commands:                   # opcional: comando distinto por asistente
  opencode: npm run lint --silent
timeout: 60                 # segundos
```

Alias de `matcher` que se traducen al nombre de herramienta de cada asistente: `shell`, `edit`, `read`. Un hook `pre-tool` que termina con error bloquea la herramienta. No todos los asistentes admiten hooks: ver [Asistentes](../guias/asistentes.md#qué-genera-cada-uno).

## MCPs — `mcps/<nombre>.yaml`

```yaml
description: Documentación de librerías
transport: http             # stdio | http | sse
url: https://mcp.context7.com/mcp
headers: {}                 # solo http/sse
```

```yaml
transport: stdio
command: npx
args: ["-y", "@playwright/mcp@latest"]
env: {}                     # con {{secret:NOMBRE}} para lo que no debe verse
```

## Herramientas — `tools/<nombre>/tool.yaml`

Ver el formato completo en [Herramientas](../guias/herramientas.md#crear-una-herramienta).

## Componentes — `components/<nombre>/component.yaml`

Ver [Catálogo](../guias/catalogo.md#los-ficheros).

## Servicios — `services/<nombre>.yaml`

Solo en un marketplace. Ver [Servicios](../guias/servicios.md#un-servicio-tuyo-en-un-marketplace).

## Plantillas — `templates/<nombre>/template.yaml`

Mismas listas que el manifiesto (`agents`, `skills`, `rules`, `hooks`, `prompts`, `mcps`, `tools`, `components`, `memory`) más `name` y `description`. Ver [Plantillas y marketplace](../guias/plantillas-marketplace.md#plantillas).
