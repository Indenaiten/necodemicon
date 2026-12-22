---
title: Registro de decisiones
description: Qué se decidió y por qué, para que ni el equipo ni la IA vuelvan a proponer lo descartado.
---

# Registro de decisiones

Cada decisión importante se guarda en un fichero, con su contexto, lo que se decidió y sus consecuencias. Es lo que se conoce como **ADR**. Los asistentes las consultan antes de proponer cambios.

Van en `docs/decisions/NNNN-titulo.md`, junto a la documentación y en su git. Cada una tiene un estado: `propuesta`, `vigente`, `sustituida` o `descartada`.

## Apuntar una

Desde el dashboard, en **Memoria → Decisiones → Nueva decisión**. Desde la terminal:

```bash
neco decide "Usar Vite" "Migramos de webpack a Vite" --why "Los builds tardan 4 minutos" --repos web
neco decide "Usar Rspack" "…" --supersedes 0001     # la 0001 pasa a sustituida
neco decide list
```

La IA también puede hacerlo, con `decision_add` del [MCP de Necodemicon](mcp-necodemicon.md). Pídeselo cuando acordéis algo: «apunta esta decisión».

## Cambiar de opinión

No edites la antigua: **Sustituir** crea una nueva enlazada a ella. La anterior queda en el histórico, bajo *Ya no se aplican*, y así se entiende por qué cambió.

## Como memoria del proyecto

Si quieres que las decisiones sean **toda** la memoria del proyecto, elige el sistema `decisions` al crearla (`neco memory add decisions`). Entonces se guardan en la memoria, con su propio historial, y los asistentes tienen además el comando `/<nombre>-decide`. Ver [Memoria](memoria.md#decisions-solo-decisiones).
