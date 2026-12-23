---
description: Genera las notas de la versión a partir de los commits
argument-hint: "[desde tag o commit]"
---
Genera las notas de la versión con los commits desde `$ARGUMENTS` (si no se indica, desde el último tag: `git describe --tags --abbrev=0`).

- Agrupa en: ✨ Novedades, 🐛 Correcciones, ⚠️ Cambios que rompen compatibilidad, 🔧 Otros.
- Escribe para usuarios, no para desarrolladores: qué cambia para ellos.
- Omite commits internos (chore, ci, refactor) salvo que afecten al usuario.
- Termina con la versión propuesta según SemVer y por qué.
