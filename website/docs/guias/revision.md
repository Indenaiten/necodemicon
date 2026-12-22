---
title: Revisión con IA
description: neco review revisa el diff de un ticket, del stage o del último commit con el agente code-reviewer.
---

# Revisión con IA

```bash
neco review TIEN-1                  # la branch del ticket frente a su base
neco review --staged                # lo que tienes en el stage
neco review                         # el último commit
neco review TIEN-1 --base develop --assistant claude
neco review TIEN-1 --comment-pr     # y lo publica en el PR
```

Necodemicon reúne el diff (de todos los repos del ticket), lanza el asistente **sin interfaz** con el agente `code-reviewer` (el del proyecto si lo tienes; si no, el del marketplace) y:

1. Guarda el informe en `manifest/reviews/<fecha>-<ticket>.md`.
2. Lo comenta en el ticket.
3. Con `--comment-pr`, lo publica en el PR con `gh pr comment`.

El asistente solo lee: no se le permite editar. Los diffs muy grandes se recortan (150 000 caracteres) y se avisa en el informe.

En el dashboard están en **Actividad → Revisiones**. **Nueva revisión** pregunta qué mirar (tus cambios, lo preparado para el commit o la branch de un ticket) y si se comenta en su pull request.
