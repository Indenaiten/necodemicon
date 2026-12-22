---
name: prompt-review-pr
description: Revisa los cambios pendientes de la rama actual
user-invocable: true
---

Revisa los cambios de la rama actual respecto a `(lo que indique el usuario)` (por defecto `main`).
Usa `git diff` para obtenerlos y aplica los criterios del agente code-reviewer. Resume los hallazgos ordenados por severidad.
