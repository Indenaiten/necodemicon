---
title: Plantillas y marketplace
description: Reutilizar recursos entre proyectos con plantillas y marketplaces propios.
---

# Plantillas y marketplace

## Buscar en el marketplace

```bash
neco marketplace                     # todo
neco marketplace review              # búsqueda por texto
neco marketplace --kind mcps
neco marketplace show agent code-reviewer   # vista previa del contenido
neco marketplace --refresh           # vuelve a descargar los marketplaces git
```

En la consola web, **Marketplace** (pie de página) ofrece búsqueda, filtro por tipo, vista previa y botón de añadir.

## Marketplace integrado (`builtin`)

| Tipo | Recursos |
|---|---|
| Agentes | `code-reviewer`, `architect` |
| Skills | `conventional-commits`, `write-tests` |
| Reglas | `coding-standards`, `security-basics`, `language-es` |
| Prompts | `review-pr`, `explain-code` |
| Hooks | `git-status-on-stop`, `lint-after-edit` |
| MCPs | `context7` (http), `filesystem` (stdio), `playwright` (stdio) |
| Herramientas | `context-size`, `git-stats`, `ripgrep` |
| Plantillas | `basic`, `fullstack` |

## Plantillas

```bash
neco template list
neco template add basic
neco template add github:org/marketplace-equipo#templates/backend
neco template remove basic
```

- **basic**: reglas `coding-standards` y `security-basics`, skill `conventional-commits`, hook `git-status-on-stop` y memoria `wiki` (karpathy).
- **fullstack**: agentes `code-reviewer` y `architect`, skill `write-tests`, prompt `review-pr`, MCP `context7` y herramientas `context-size` y `git-stats`.

Una plantilla es un `template.yaml` con las mismas listas que el manifiesto:

```yaml
name: backend
description: Servicios Node con Postgres
agents: [code-reviewer]
rules: [coding-standards, security-basics]
mcps: [context7]
memory:
  - { name: wiki, system: karpathy }
tools:
  git-stats: { repos: all }
```

## Marketplaces propios

Un marketplace es cualquier carpeta o repo git con esta estructura (todas las carpetas son opcionales):

```
agents/<n>.md
rules/<n>.md
prompts/<n>.md
skills/<n>/SKILL.md
hooks/<n>.yaml
mcps/<n>.yaml
tools/<n>/tool.yaml
templates/<t>/template.yaml
```

```bash
neco marketplace add ../marketplace-equipo          # carpeta local
neco marketplace add github:org/marketplace-equipo  # repo de GitHub
neco marketplace add https://git.empresa.com/ia/marketplace.git
neco marketplace remove github:org/marketplace-equipo
```

Los repos git se clonan en `.necodemicon/cache/marketplace/` y se actualizan con `--refresh`. El orden en el manifiesto (`marketplace: [...]`) marca la prioridad de búsqueda.
