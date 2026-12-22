---
description: Versiones con Versionado Semántico 2.0.0.
title: SemVer
---
Las versiones siguen [Versionado Semántico 2.0.0](https://semver.org/lang/es/): `MAYOR.MENOR.PARCHE`.

- MAYOR cuando cambias la API de forma incompatible (un `feat!` o `BREAKING CHANGE`); MENOR con funcionalidad nueva compatible (`feat`); PARCHE con correcciones compatibles (`fix`, `perf`).
- Al subir una cifra, las de su derecha vuelven a 0. En `0.y.z` todo puede cambiar: la `1.0.0` marca la API estable.
- Prelanzamientos y metadatos van detrás: `2.0.0-beta.1`, `1.4.0+20261222`.
- Una versión publicada no se cambia: se corrige con otra nueva. Las etiquetas de git son `v` + versión (`v1.2.0`) y coinciden con el CHANGELOG.
