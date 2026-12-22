---
description: Flujo de Git del equipo - ramas, commits y PRs.
title: Flujo de Git
---
- Una rama por ticket con Conventional Branch (`feature/tien-12-descripcion`, `bugfix/…`; la crea `neco work`); nunca trabajes directamente en `main`.
- Commits pequeños con Conventional Commits y la clave del ticket como ámbito: `feat(TIEN-12): …`.
- Lo que note quien usa la app va al `CHANGELOG.md` (Keep a Changelog) y la versión sigue SemVer.
- No reescribas historia publicada (`push --force`) salvo en tu propia rama y avisando.
- No hagas commit de secretos, ficheros generados ni dependencias (`node_modules`, `dist`, `.env`).
- El PR explica qué y por qué, enlaza el ticket y dice cómo se ha probado.
