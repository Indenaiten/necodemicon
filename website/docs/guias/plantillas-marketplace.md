---
title: Plantillas y marketplace
description: Recursos listos para añadir, plantillas que los traen de golpe y colecciones propias para compartirlos con tu equipo o entre proyectos.
---

# Plantillas y marketplace

El **Marketplace** es donde está lo que se puede añadir a un proyecto: agentes, skills, reglas, prompts, hooks, conexiones MCP, herramientas y componentes. Todo se busca, se filtra por tipo, categoría y colección, y se ve por dentro antes de añadirlo.

![El Marketplace](/img/guias/marketplace.webp)

```bash
neco marketplace                            # todo
neco marketplace review                     # búsqueda
neco marketplace --kind mcps
neco marketplace show agent code-reviewer   # su contenido
neco add agent code-reviewer
```

## Lo que trae Necodemicon

| Tipo | Recursos |
|---|---|
| **Agentes** | `architect`, `code-reviewer`, `debugger`, `docs-writer`, `refactorer`, `security-auditor`, `test-writer`, `ticket-groomer` |
| **Skills** | `accessibility`, `api-design`, `cli-ux`, `conventional-commits`, `debugging`, `docs-writing`, `frontend-design`, `react-patterns`, `write-tests` |
| **Reglas** | `accessibility`, `coding-standards`, `conventional-branch`, `conventional-commits`, `git-workflow`, `keep-a-changelog`, `language-es`, `security-basics`, `semver`, `testing` |
| **Prompts** | `bug-to-ticket`, `commit-message`, `explain-code`, `explain-error`, `release-notes`, `review-pr`, `write-adr` |
| **Hooks** | `git-status-on-stop`, `lint-after-edit` |
| **MCP** | Más de 70: `context7`, `github`, `linear`, `playwright`, `sentry`, `supabase`, `drawio`… |
| **Herramientas** | `context-size`, `git-stats`, `ripgrep`, `k6`, `bruno`, `duckdb`, `pandoc`, `ollama`, `oxlint`, `react-doctor`… |
| **Componentes** | Los de [Catálogo](catalogo.md#lo-que-trae-necodemicon) |

## Plantillas

Una plantilla añade de golpe lo que pide un tipo de proyecto. Si se actualiza, tu proyecto también.

| Plantilla | Para | Trae |
|---|---|---|
| `basic` | Cualquiera | Estilo de código, seguridad, commits convencionales y memoria de agente |
| `fullstack` | Web con servidor | Revisor, arquitecto, tests y documentación de librerías |
| `api-node` | API en Node.js | Diseño de API, tests, auditor de seguridad, k6 y Bruno |
| `react-spa` | Web en React | Patrones de React, accesibilidad, componentes, Playwright y Chrome DevTools |
| `cli` | Herramienta de terminal | Diseño de CLI, tests, documentación y notas de versión |
| `docs` | Documentación | Redacción técnica, ADR, Pandoc, Quarto y memoria de wiki |

```bash
neco template list
neco template add react-spa
neco template add github:org/marketplace-equipo#templates/backend
neco template remove react-spa
```

Se eligen también al crear el proyecto. Por dentro, una plantilla es un `template.yaml` con las mismas listas que el [manifiesto](../referencia/manifiesto.md):

```yaml title="templates/backend/template.yaml"
name: backend
description: Servicios Node con Postgres
agents: [code-reviewer]
rules: [coding-standards, security-basics]
mcps: [context7]
memory:
  - { name: hechos, system: facts }
tools:
  git-stats: { repos: all }
```

## Colecciones propias

Una **colección** es un marketplace tuyo. En **Marketplace → Colecciones → Nueva colección** creas una para el proyecto, y le añades recursos nuevos o los que ya tengas en él. Va en `manifest/collections/<nombre>/`, así que la tiene todo el equipo, y sus recursos salen en el Marketplace como los demás.

```bash
neco collection new "Equipo de pagos" --description "Lo que usamos en todos los servicios de pagos"
neco collection add equipo-de-pagos agent revisor-de-contratos
neco collection                       # todas las que usa el proyecto
```

**Usar en todos mis proyectos** la añade a los demás de este ordenador.

## Compartirla entre proyectos

Cualquier carpeta o repositorio con esta estructura vale como marketplace. Todas las carpetas son opcionales:

```text
marketplace.yaml               nombre y descripción (opcional)
agents/<n>.md
rules/<n>.md
prompts/<n>.md
skills/<n>/SKILL.md
hooks/<n>.yaml
mcps/<n>.yaml
tools/<n>/tool.yaml
components/<n>/component.yaml
services/<n>.yaml              aparecen en el catálogo de Servicios
apps/<n>/app.yaml              plantillas de apps
documents/<n>.md               plantillas de documentos
templates/<t>/template.yaml
```

Se añade con **Añadir una que ya existe** o con:

```bash
neco marketplace add ../marketplace-equipo             # una carpeta
neco marketplace add github:org/marketplace-equipo     # un repositorio
neco marketplace add github:org/marketplace-equipo --global   # para todos tus proyectos
neco marketplace remove github:org/marketplace-equipo
```

Los de un repositorio se descargan una sola vez para todos los proyectos, y `neco marketplace --refresh` los actualiza. Si dos tienen un recurso con el mismo nombre, gana el que esté antes en `marketplace:`; y lo que tengas en el proyecto (`manifest/resources`) gana a todos.

El formato de cada recurso está en [Formato de recursos](../referencia/formato-recursos.md).
