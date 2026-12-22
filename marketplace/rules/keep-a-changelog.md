---
description: CHANGELOG.md de cada app con Keep a Changelog 1.1.0.
title: Keep a Changelog
---
Cada app lleva un `CHANGELOG.md` con [Keep a Changelog 1.1.0](https://keepachangelog.com/es-ES/1.1.0/):

- Apunta cada cambio que note quien usa la app en `## [Unreleased]`, en su grupo: `### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed` o `### Security`.
- Frases cortas para personas, no la lista de commits. Los cambios internos (refactorizaciones, pruebas) no se apuntan.
- Al publicar, `## [Unreleased]` pasa a `## [1.2.0] - AAAA-MM-DD` (fecha ISO) y se abre uno nuevo vacío. Una versión retirada lleva `[YANKED]`.
- Al final, los enlaces de comparación: `[Unreleased]: …/compare/v1.2.0...HEAD`, `[1.2.0]: …/compare/v1.1.0...v1.2.0`.
- Si la app no tiene CHANGELOG.md, créalo con la cabecera del formato antes de apuntar nada.
