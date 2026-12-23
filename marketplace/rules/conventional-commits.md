---
description: Mensajes de commit con Conventional Commits 1.0.0.
title: Conventional Commits
---
Escribe cada commit con [Conventional Commits 1.0.0](https://www.conventionalcommits.org/es/v1.0.0/):

- Formato: `tipo(ámbito opcional): descripción` en imperativo y sin punto final. El cuerpo, si hace falta, explica el porqué.
- Tipos: `feat` (funcionalidad nueva), `fix` (corrección), `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- Usa como ámbito la clave del ticket o la parte tocada: `feat(TIEN-12): pantalla de pago`, `fix(api): total sin envío`.
- Un cambio incompatible lleva `!` tras el tipo (`feat!:`) o un pie `BREAKING CHANGE: …` que diga qué rompe y cómo migrar.
- Un commit, un cambio: no mezcles una corrección con una refactorización.
