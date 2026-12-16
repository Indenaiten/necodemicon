---
name: conventional-commits
description: Redacta mensajes de commit siguiendo Conventional Commits. Úsala cuando el usuario pida hacer o redactar un commit.
---
# Conventional Commits

Formato: `<tipo>(<ámbito opcional>): <descripción en imperativo>`

Tipos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `build`, `ci`.

1. Revisa `git diff --staged` para entender el cambio.
2. Elige el tipo que mejor lo describe; si hay ruptura de compatibilidad añade `!` y un pie `BREAKING CHANGE:`.
3. Descripción ≤ 72 caracteres, sin punto final. Cuerpo opcional explicando el porqué.
