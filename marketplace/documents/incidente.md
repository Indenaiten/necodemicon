---
title: Informe de incidente (postmortem)
description: Qué falló, por qué y qué se cambia para que no se repita. Sin buscar culpables.
version: 1.0.0
tags: [operacion, incidente]
dest: docs/incidentes/{{neco.fecha}}-{{neco.titulo~slug}}.md
variables:
  - { name: gravedad, description: Gravedad, default: Media }
---

# {{neco.titulo}}

- **Fecha**: {{neco.fecha}}
- **Gravedad**: {{neco.gravedad}}
- **Duración**:
- **A quién afectó**:

## Qué pasó

Dos o tres frases que entienda cualquiera.

## Cronología

| Hora | Qué |
| --- | --- |
|  |  |

## Causa

Por qué pasó, y por qué no se detectó antes.

## Qué fue bien

-

## Acciones

- [ ] Qué — quién — cuándo
