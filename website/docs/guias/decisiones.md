---
title: Registro de decisiones
description: Decisiones de arquitectura (ADR) que los asistentes consultan y respetan.
---

# Registro de decisiones

El sistema de memoria **decisions** guarda las decisiones del proyecto como ficheros `decisions/NNNN-titulo.md` con estado (`propuesta`, `vigente`, `sustituida`, `descartada`), contexto, decisión y consecuencias. `INDEX.md` lista las vigentes y la IA las tiene en cuenta antes de proponer cambios.

```bash
neco memory add decisions                 # se llama «decisiones»
neco decide "Usar Vite" "Migramos de webpack a Vite" --why "Builds lentos" --repos web
neco decide "Usar Rspack" "…" --supersedes 0001   # marca la 0001 como sustituida
neco memory search decisiones vite
```

Los asistentes tienen el prompt `decisiones-decide` para registrar una decisión desde la conversación. En el dashboard, la sección **Memoria** tiene un formulario para hacerlo.
