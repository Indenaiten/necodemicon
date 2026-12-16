# 01 · Conceptos

## Manifiesto
YAML que es la fuente de verdad. Dos tipos:
- **Root manifest**: `.aicontext/manifest.yaml`, configuración compartida del equipo.
- **Workspace manifest**: `.aicontext/workspaces/<ws>/manifest.yaml`, hereda del root y lo extiende/sobrescribe.
- `manifest.lock`: versiones resueltas (commits).

Ejemplo:
```yaml
name: checkout-platform
version: 1.0.0
description: AI context for the checkout team
assistants: [copilot, claude, opencode]
link_mode: symlink          # cómo se enlazan los recursos
gitignore: auto
sync-mode: pull-request     # o push
marketplace:
  - github:org/marketplace-repo
templates:
  - "github:org/marketplace-repo#templates/itx-coding"
repos:
  - name: spa-checkout
    source: github:org/spa-checkout@main
packages:
  - name: local-guidance
    source: github:org/checkout-ai-context
    select: { rules: { items: [checkout-boundaries] } }
tools:
  git-ai: { repos: all }
```

## Workspace y runtime
- **Workspace**: configuración con nombre para una línea de trabajo (repos y recursos concretos). El por defecto es `root`.
- **Runtime**: carpeta de ejecución generada al instalar (`runtimes/<ws>/`) con `.aicontext/` resuelto, `repos/`, `AGENTS.md`, `.opencode/`, `.github/`, `.mcp.json`…
- Objetivo: dar al asistente solo el contexto necesario (menos tokens, más precisión).

## Recursos
| Tipo | Para qué |
|---|---|
| Agents | Agentes especializados (`*.agent`) |
| Skills | Conocimiento/procedimientos (SKILL.md) |
| Rules | Instrucciones obligatorias |
| Hooks | Acciones automáticas en eventos |
| Prompts | Prompts reutilizables |
| MCPs | Servidores Model Context Protocol (stdio/remoto) |
| Tools (scripts) | Herramientas con ciclo de vida install/update/health/goals |
| Memory | Memoria/instrucciones persistentes |

**Plantillas (templates)**: agrupan varios recursos; se referencian como `repo#templates/<nombre>`. Los recursos traídos por una plantilla se marcan con etiqueta **TEMPLATE** y su origen es el nombre de la plantilla.

## Marketplace
Repositorio Git con carpetas `agents/ hooks/ skills/ rules/ prompts/ mcps/ tools/ templates/<t>/template.yaml`. Hay uno por defecto y pueden añadirse otros. Añadir desde el marketplace solo cambia la configuración; se activa al instalar.

Mapeo por asistente al instalar (ejemplo Copilot: `.github/prompts/`, `.github/instructions/`, `.github/agents/`, `.github/skills/`…; OpenCode: `.opencode/…`; Claude: `.claude/…`).

## Config sync
La configuración del equipo vive en una **rama dedicada (`aicontext`) del repositorio de la aplicación**. Modos `push` o `pull-request`. Primera vez: PUBLISH; si ya existe: PULL.
