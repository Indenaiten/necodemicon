---
description: Propone el mensaje de commit (Conventional Commits) para los cambios en el stage
argument-hint: "[clave del ticket]"
---
Lee los cambios del stage con `git diff --staged` (si está vacío, `git diff`).
Propón un mensaje de commit en formato Conventional Commits, en español:

- Primera línea: `tipo(ámbito): resumen` en imperativo, máximo 72 caracteres. Si se indica un ticket (`$ARGUMENTS`), úsalo como ámbito.
- Cuerpo opcional con el porqué y viñetas de lo importante.
- `BREAKING CHANGE:` si rompe compatibilidad.

No hagas el commit: muestra el mensaje para que lo revise.
