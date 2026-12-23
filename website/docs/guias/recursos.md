---
title: Recursos
description: Añadir, crear y quitar agentes, skills, reglas, hooks, prompts, MCPs y herramientas.
---

# Recursos

Un **recurso** es algo que se le da a la IA para que trabaje mejor. Lo pones una vez y Necodemicon lo prepara para cada asistente.

| Tipo | Qué es | Ejemplo |
|---|---|---|
| **Agentes** (`agents`) | Un especialista al que delegar | Un revisor de código |
| **Skills** (`skills`) | Cómo se hace algo, paso a paso. Se lee solo cuando hace falta | Escribir tests |
| **Reglas** (`rules`) | Lo que se cumple siempre | Commits convencionales |
| **Prompts** (`prompts`) | Un encargo con nombre, para no reescribirlo | `/review-pr` |
| **Hooks** (`hooks`) | Un comando que se ejecuta solo en un momento | Pasar el linter después de editar |
| **MCP** (`mcps`) | Conexión con otra herramienta | GitHub, Figma, una base de datos |
| **Herramientas** (`tools`) | Un script con acciones que la IA puede lanzar | Contar tokens del contexto |
| **Componentes** (`components`) | Código probado para reutilizar | Una tabla de datos |

En el dashboard están en **Recursos**, con buscador, filtro por origen y orden, y se añaden desde el [Marketplace](plantillas-marketplace.md). En los comandos, los tipos se aceptan en singular o plural (`rule` o `rules`).

## Ver los recursos activos

```bash
neco list            # todos, agrupados por tipo
neco list skills
```

```
SKILLS
  conventional-commits [TEMPLATE] · basic  Redacta mensajes de commit siguiendo Conventional Commits…
RULES
  coding-standards [TEMPLATE] · basic  Convenciones generales de código del equipo.
MCPS
  context7 · builtin  Documentación actualizada de librerías y frameworks (Context7).
```

`[TEMPLATE]` indica que el recurso viene de una plantilla; después del punto se muestra su origen.

## Añadir desde el marketplace

```bash
neco add agent code-reviewer
neco add prompt review-pr
neco add mcp playwright --from github:org/marketplace-equipo
```

`--from` fija el marketplace del que se toma el recurso; sin él se busca en los recursos locales y después en los marketplaces por orden.

## Crear un recurso propio

```bash
neco new rule convenciones-api --description "Convenciones de la API REST"
neco new skill migraciones-bd
neco new tool informe
```

Se crea una plantilla del recurso en `manifest/resources/<tipo>/` y se añade al manifiesto. Edítalo y ejecuta `neco install`. Los recursos locales **tienen prioridad** sobre los del marketplace con el mismo nombre, así que también sirven para sobrescribir uno: en el dashboard, **⋯ → Hacer una copia propia**.

Para tener varios juntos y usarlos en más proyectos, crea una [colección](plantillas-marketplace.md#colecciones-propias).

Los formatos están en [Formato de recursos](../referencia/formato-recursos.md).

## Quitar

```bash
neco remove rule language-es
```

Un recurso que viene de una plantilla no se puede quitar suelto: quita la plantilla o crea un recurso local que lo sustituya.

## Aplicar los cambios

El dashboard los aplica al momento. Desde la terminal, `neco install`. Los asistentes que tengas abiertos los verán al volver a abrirse.
