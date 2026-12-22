# snap

Contexto de IA de snap

> Generado por **necodemicon** (workspace `main`). No lo edites a mano: cambia `manifest/` y ejecuta `neco install`.

## Carpeta del proyecto

Arrancas en una carpeta generada que solo contiene tu configuración. **El proyecto está en `../../`**: lee, busca, edita y ejecuta sus comandos allí, y no dejes ficheros del proyecto en esta carpeta.

## Reglas

### Conventional Commits

Escribe cada commit con [Conventional Commits 1.0.0](https://www.conventionalcommits.org/es/v1.0.0/):

- Formato: `tipo(ámbito opcional): descripción` en imperativo y sin punto final. El cuerpo, si hace falta, explica el porqué.
- Tipos: `feat` (funcionalidad nueva), `fix` (corrección), `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- Usa como ámbito la clave del ticket o la parte tocada: `feat(TIEN-12): pantalla de pago`, `fix(api): total sin envío`.
- Un cambio incompatible lleva `!` tras el tipo (`feat!:`) o un pie `BREAKING CHANGE: …` que diga qué rompe y cómo migrar.
- Un commit, un cambio: no mezcles una corrección con una refactorización.

### Conventional Branch

Nombra las ramas con [Conventional Branch](https://conventionalbranch.org/): `tipo/descripcion`.

- Tipos: `feature/` (funcionalidad), `bugfix/` (corrección), `hotfix/` (urgente en producción), `release/` (preparar versión, p. ej. `release/v1.2.0`) y `chore/` (mantenimiento, dependencias, documentación).
- Solo minúsculas, números y guiones (puntos solo en las versiones de `release/`); sin espacios, sin guiones al principio o al final ni dobles.
- Con ticket, la clave va delante de la descripción: `feature/tien-12-pantalla-de-pago`. `neco work` ya la crea así.
- `main` (y `develop` si se usa) no llevan prefijo y no se trabaja directamente en ellas.

### Keep a Changelog

Cada app lleva un `CHANGELOG.md` con [Keep a Changelog 1.1.0](https://keepachangelog.com/es-ES/1.1.0/):

- Apunta cada cambio que note quien usa la app en `## [Unreleased]`, en su grupo: `### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed` o `### Security`.
- Frases cortas para personas, no la lista de commits. Los cambios internos (refactorizaciones, pruebas) no se apuntan.
- Al publicar, `## [Unreleased]` pasa a `## [1.2.0] - AAAA-MM-DD` (fecha ISO) y se abre uno nuevo vacío. Una versión retirada lleva `[YANKED]`.
- Al final, los enlaces de comparación: `[Unreleased]: …/compare/v1.2.0...HEAD`, `[1.2.0]: …/compare/v1.1.0...v1.2.0`.
- Si la app no tiene CHANGELOG.md, créalo con la cabecera del formato antes de apuntar nada.

### SemVer

Las versiones siguen [Versionado Semántico 2.0.0](https://semver.org/lang/es/): `MAYOR.MENOR.PARCHE`.

- MAYOR cuando cambias la API de forma incompatible (un `feat!` o `BREAKING CHANGE`); MENOR con funcionalidad nueva compatible (`feat`); PARCHE con correcciones compatibles (`fix`, `perf`).
- Al subir una cifra, las de su derecha vuelven a 0. En `0.y.z` todo puede cambiar: la `1.0.0` marca la API estable.
- Prelanzamientos y metadatos van detrás: `2.0.0-beta.1`, `1.4.0+20261222`.
- Una versión publicada no se cambia: se corrige con otra nueva. Las etiquetas de git son `v` + versión (`v1.2.0`) y coinciden con el CHANGELOG.

### Tests

- Todo cambio de comportamiento lleva su test; todo bug arreglado, su test de regresión.
- Ejecuta los tests afectados antes de dar una tarea por terminada y enseña el resultado real.
- Un test falla por una sola razón y su nombre dice qué comprueba.
- Nada de `skip`, `only` ni tests desactivados en lo que se entrega.
- No hagas pasar un test cambiando la aserción sin explicar por qué la anterior era incorrecta.

## La persona con la que trabajas

Al empezar, lee `user_memory` (MCP `necodemicon`): quién es, cómo quiere que le hables y qué prefiere. Vale para todos sus proyectos y es privado: no lo copies en la memoria del proyecto, en ficheros, en commits ni en tickets. Si descubres algo duradero sobre ella, apúntalo ahí con `user_remember`; lo que sea del proyecto va en la memoria del proyecto.

## Decisiones

Si existe `../../docs/decisions/INDEX.md`, léelo al empezar: es corto. Abre una decisión solo si afecta a tu tarea y no contradigas una vigente sin decírselo al usuario. Cuando se tome una que condicione el futuro del proyecto, regístrala: `neco decide "título" "decisión" --why "por qué"`.

## Secretos

Las claves, tokens y contraseñas los guarda Necodemicon fuera del repositorio (`neco secrets`). No los pidas, no los imprimas y no los escribas en ficheros: en configuración usa `{{secret:NOMBRE}}` o variables de entorno, y ejecuta lo que los necesite con `neco secrets exec -- <comando>`. Nunca crees ni edites ficheros `.env` con valores reales.

## MCP de Necodemicon

El MCP `necodemicon` te da el proyecto entero. Empieza con `project_overview`; busca con `search_code` y `memory_search` antes de abrir ficheros enteros; la documentación está en `docs_list` y `docs_read`, y las decisiones en `decisions_list`. Los secretos solo se ven por su nombre (`secrets_list`). Si algo no funciona, `project_health` dice qué es y cómo se arregla. Para crear o configurar cosas (apps, servicios, documentos, recursos) está el comando `neco`: la skill `necodemicon` dice cuál. Cada llamada queda registrada.

## Agentes especializados

Si tu herramienta no soporta subagentes, lee el fichero del rol y adóptalo cuando la tarea encaje:

- **architect** (`.codex/agents/architect.md`): Diseña planes de implementación y evalúa decisiones de arquitectura antes de escribir código.
