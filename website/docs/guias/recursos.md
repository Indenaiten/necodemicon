---
title: Recursos
description: Añadir, crear y quitar agentes, skills, reglas, hooks, prompts, MCPs y herramientas.
---

# Recursos

Los tipos son `agents`, `skills`, `rules`, `hooks`, `prompts`, `mcps` y `tools`. En los comandos se aceptan en singular o plural (`rule` o `rules`).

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

Se crea una plantilla del recurso en `.necodemicon/resources/<tipo>/` y se añade al manifiesto. Edítalo y ejecuta `neco install`. Los recursos locales **tienen prioridad** sobre los del marketplace con el mismo nombre, así que también sirven para sobrescribir uno.

Los formatos están en [Formato de recursos](../referencia/formato-recursos.md).

## Quitar

```bash
neco remove rule language-es
```

Un recurso que viene de una plantilla no se puede quitar suelto: quita la plantilla o crea un recurso local que lo sustituya.

## Aplicar los cambios

Cualquier cambio en recursos requiere `neco install` para regenerar el runtime (en la consola web, botón **Instalar configuración** del pie).
